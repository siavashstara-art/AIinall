import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type { SubscriptionTierCode } from '../database/types.js';
import type { VoiceQuotaService } from './service.js';

const tierCodeSchema = z.enum(['FREE', 'BASIC_GO', 'PLUS', 'PRO']);

const preflightBodySchema = z.object({
  voiceModelCode: z.string().min(2).max(80),
  requestedSeconds: z.number().int().min(1).max(86_400),
});

const reserveBodySchema = z.object({
  voiceModelCode: z.string().min(2).max(80),
  requestedSeconds: z.number().int().min(1).max(86_400),
  allowPaidOverage: z.boolean().default(false),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

const settleBodySchema = z.object({
  actualDurationSeconds: z.number().int().min(0).max(86_400),
  interrupted: z.boolean().default(false),
  idempotencyKey: z.string().min(8).max(128),
  providerUsage: z
    .object({
      providerSessionId: z.string().min(1).max(128),
      audioInputSeconds: z.number().int().min(0),
      audioOutputSeconds: z.number().int().min(0),
      providerCostMinor: z
        .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
        .transform((v) => BigInt(v)),
    })
    .optional(),
});

const updatePolicyBodySchema = z
  .object({
    displayName: z.string().min(2).max(60).optional(),
    includedMinutes: z.number().int().min(0).max(43_200).optional(),
    includedSeconds: z.number().int().min(0).max(2_592_000).optional(),
    rollingWindowHours: z.number().int().min(1).max(720).optional(),
    maxSessionMinutes: z.number().int().min(1).max(1_440).optional(),
    maxSessionSeconds: z.number().int().min(30).max(86_400).optional(),
    overagePricePerMinuteMinor: z
      .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
      .transform((v) => BigInt(v))
      .optional(),
    allowPaidOverage: z.boolean().optional(),
    allowedVoiceModelCodes: z.array(z.string().min(2).max(80)).max(20).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one policy field must be provided.',
  });

const updateSubscriptionBodySchema = z.object({
  tierCode: tierCodeSchema,
  reason: z.string().min(2).max(200).optional(),
  purchaseAmountMinor: z
    .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
    .transform((v) => BigInt(v))
    .optional(),
});

export function registerVoiceQuotaRoutes(
  app: FastifyInstance,
  voiceQuotas: VoiceQuotaService,
  authService: AuthenticationService,
  authzService: AuthorizationService,
): void {
  // ---- Authenticated User Voice Entitlement & Preflight Routes ----

  app.get(
    '/api/v1/voice/entitlement',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_READ),
      ],
    },
    async (req) => {
      return voiceQuotas.getUserEntitlement(req.auth!.userId);
    },
  );

  app.post(
    '/api/v1/voice/sessions/preflight',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_READ),
      ],
    },
    async (req) => {
      const parsed = preflightBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid voice preflight payload.', {
          issues: parsed.error.issues,
        });
      }
      return voiceQuotas.preflightVoiceSession({
        userId: req.auth!.userId,
        voiceModelCode: parsed.data.voiceModelCode,
        requestedSeconds: parsed.data.requestedSeconds,
      });
    },
  );

  app.post(
    '/api/v1/voice/sessions/reserve',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_DEBIT),
      ],
    },
    async (req, reply) => {
      const parsed = reserveBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid voice session reservation payload.', {
          issues: parsed.error.issues,
        });
      }
      const headerIdem = req.headers['idempotency-key'];
      const idempotencyKey =
        parsed.data.idempotencyKey ??
        (typeof headerIdem === 'string' && headerIdem.length >= 8
          ? headerIdem
          : `voice-${crypto.randomUUID()}`);

      const res = await voiceQuotas.reserveVoiceSession(
        {
          userId: req.auth!.userId,
          voiceModelCode: parsed.data.voiceModelCode,
          requestedSeconds: parsed.data.requestedSeconds,
          allowPaidOverage: parsed.data.allowPaidOverage,
          idempotencyKey,
        },
        {
          actorUserId: req.auth!.userId,
          correlationId: req.correlationId,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'] ?? null,
        },
      );

      return reply.status(201).send({
        sessionId: res.session.id,
        status: res.session.status,
        voiceModelCode: res.session.voiceModelCode,
        reservedIncludedSeconds: res.session.reservedIncludedSeconds,
        reservedOverageSeconds: res.session.reservedOverageSeconds,
        estimatedOverageCostMinor: res.estimatedOverageCostMinor.toString(),
        currency: res.session.currency,
        reservationExpiresAt: res.session.reservationExpiresAt.toISOString(),
        replayed: res.replayed,
      });
    },
  );

  app.post(
    '/api/v1/voice/sessions/:id/settle',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_DEBIT),
      ],
    },
    async (req) => {
      const params = req.params as { id: string };
      const parsed = settleBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid voice settlement payload.', {
          issues: parsed.error.issues,
        });
      }
      const res = await voiceQuotas.settleVoiceSession(
        {
          sessionId: params.id,
          userId: req.auth!.userId,
          actualDurationSeconds: parsed.data.actualDurationSeconds,
          interrupted: parsed.data.interrupted,
          idempotencyKey: parsed.data.idempotencyKey,
          providerUsage: parsed.data.providerUsage,
        },
        {
          actorUserId: req.auth!.userId,
          correlationId: req.correlationId,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'] ?? null,
        },
      );

      return {
        sessionId: res.session.id,
        status: res.session.status,
        consumedIncludedSeconds: res.session.consumedIncludedSeconds,
        consumedOverageSeconds: res.session.consumedOverageSeconds,
        billedOverageMinor: res.billedOverageMinor.toString(),
        currency: res.session.currency,
        replayed: res.replayed,
      };
    },
  );

  // ---- Administrator Voice Policy & Subscription Controls ----

  app.get(
    '/api/v1/admin/voice/policies',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_VOICE_MANAGE),
      ],
    },
    async () => {
      return voiceQuotas.listPoliciesForAdmin();
    },
  );

  app.patch(
    '/api/v1/admin/voice/policies/:tierCode',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_VOICE_MANAGE),
      ],
    },
    async (req) => {
      const params = req.params as { tierCode: string };
      const tierParsed = tierCodeSchema.safeParse(params.tierCode);
      if (!tierParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subscription tierCode.');
      }

      const bodyParsed = updatePolicyBodySchema.safeParse(req.body);
      if (!bodyParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid voice tier policy payload.', {
          issues: bodyParsed.error.issues,
        });
      }

      const d = bodyParsed.data;
      const includedSeconds =
        d.includedSeconds !== undefined
          ? d.includedSeconds
          : d.includedMinutes !== undefined
            ? d.includedMinutes * 60
            : undefined;
      const maxSessionSeconds =
        d.maxSessionSeconds !== undefined
          ? d.maxSessionSeconds
          : d.maxSessionMinutes !== undefined
            ? d.maxSessionMinutes * 60
            : undefined;

      const policy = await voiceQuotas.updateTierPolicy(
        tierParsed.data as SubscriptionTierCode,
        {
          ...(d.displayName !== undefined ? { displayName: d.displayName } : {}),
          ...(includedSeconds !== undefined ? { includedSeconds } : {}),
          ...(d.rollingWindowHours !== undefined ? { rollingWindowHours: d.rollingWindowHours } : {}),
          ...(maxSessionSeconds !== undefined ? { maxSessionSeconds } : {}),
          ...(d.overagePricePerMinuteMinor !== undefined
            ? { overagePricePerMinuteMinor: d.overagePricePerMinuteMinor }
            : {}),
          ...(d.allowPaidOverage !== undefined ? { allowPaidOverage: d.allowPaidOverage } : {}),
          ...(d.allowedVoiceModelCodes !== undefined
            ? { allowedVoiceModelCodes: d.allowedVoiceModelCodes }
            : {}),
        },
        {
          actorUserId: req.auth!.userId,
          correlationId: req.correlationId,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'] ?? null,
        },
      );

      return { policy };
    },
  );

  app.patch(
    '/api/v1/admin/users/:userId/subscription',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_VOICE_MANAGE),
      ],
    },
    async (req) => {
      const params = req.params as { userId: string };
      const bodyParsed = updateSubscriptionBodySchema.safeParse(req.body);
      if (!bodyParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subscription tier payload.', {
          issues: bodyParsed.error.issues,
        });
      }

      const subscription = await voiceQuotas.changeUserSubscription(
        params.userId,
        bodyParsed.data.tierCode,
        {
          actorUserId: req.auth!.userId,
          correlationId: req.correlationId,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'] ?? null,
        },
        {
          reason: bodyParsed.data.reason,
          purchaseAmountMinor: bodyParsed.data.purchaseAmountMinor,
        },
      );
      return { subscription };
    },
  );
}
