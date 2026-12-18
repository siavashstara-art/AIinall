import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type { SubscriptionTierCode } from '../database/types.js';
import type { MediaEntitlementService } from './service.js';

const tierCodeSchema = z.enum(['FREE', 'BASIC_GO', 'PLUS', 'PRO']);
const mediaTypeSchema = z.enum(['IMAGE', 'VIDEO']);

const preflightBodySchema = z.object({
  mediaType: mediaTypeSchema,
  modelCode: z.string().min(2).max(80).optional(),
});

const reserveBodySchema = z.object({
  mediaType: mediaTypeSchema,
  modelCode: z.string().min(2).max(80).optional(),
  allowPaidOverage: z.boolean().default(false),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

const completeBodySchema = z.object({
  outcome: z.enum(['SUCCEEDED', 'FAILED', 'INTERRUPTED']),
  idempotencyKey: z.string().min(8).max(128),
  providerJobId: z.string().min(1).max(128).optional(),
  providerCostMinor: z
    .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
    .transform((v) => BigInt(v))
    .optional(),
  failureReason: z.string().min(1).max(240).optional(),
});

const reconcileBodySchema = z.object({
  decision: z.enum(['CONSUMED', 'RELEASED']),
  providerJobId: z.string().min(1).max(128).optional(),
  providerCostMinor: z
    .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
    .transform((v) => BigInt(v))
    .optional(),
  notes: z.string().min(3).max(500),
});

const updateMediaPolicyBodySchema = z
  .object({
    imageEnabled: z.boolean().optional(),
    imageQuotaLimit: z.number().int().min(0).max(10_000).optional(),
    imageResetPeriodHours: z.number().int().min(1).max(8_760).optional(),
    imageOveragePriceMinor: z
      .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
      .transform((v) => BigInt(v))
      .optional(),
    imageAllowPaidOverage: z.boolean().optional(),
    videoEnabled: z.boolean().optional(),
    videoQuotaLimit: z.number().int().min(0).max(10_000).optional(),
    videoResetPeriodHours: z.number().int().min(1).max(8_760).optional(),
    videoOveragePriceMinor: z
      .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
      .transform((v) => BigInt(v))
      .optional(),
    videoAllowPaidOverage: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one media policy field must be provided.',
  });

export function registerMediaEntitlementRoutes(
  app: FastifyInstance,
  mediaEntitlements: MediaEntitlementService,
  authService: AuthenticationService,
  authzService: AuthorizationService,
): void {
  // ---- Authenticated User Media Entitlements & Subscription Snapshots ----

  app.get(
    '/api/v1/media/entitlement',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_READ),
      ],
    },
    async (req) => {
      return mediaEntitlements.getUserEntitlement(req.auth!.userId);
    },
  );

  app.get(
    '/api/v1/subscriptions/history',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_READ),
      ],
    },
    async (req) => {
      const snapshots = await mediaEntitlements.getUserSubscriptionHistory(req.auth!.userId, 50);
      return { snapshots };
    },
  );

  app.post(
    '/api/v1/media/generations/preflight',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_READ),
      ],
    },
    async (req) => {
      const parsed = preflightBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid media preflight payload.', {
          issues: parsed.error.issues,
        });
      }
      return mediaEntitlements.preflightGeneration({
        userId: req.auth!.userId,
        mediaType: parsed.data.mediaType,
        modelCode: parsed.data.modelCode,
      });
    },
  );

  app.post(
    '/api/v1/media/generations/reserve',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_DEBIT),
      ],
    },
    async (req, reply) => {
      const parsed = reserveBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid media generation reservation payload.', {
          issues: parsed.error.issues,
        });
      }

      const headerIdem = req.headers['idempotency-key'];
      const idempotencyKey =
        parsed.data.idempotencyKey ??
        (typeof headerIdem === 'string' && headerIdem.length >= 8
          ? headerIdem
          : `media-${crypto.randomUUID()}`);

      const res = await mediaEntitlements.reserveGeneration(
        {
          userId: req.auth!.userId,
          mediaType: parsed.data.mediaType,
          modelCode: parsed.data.modelCode,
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
        jobId: res.job.id,
        mediaType: res.job.mediaType,
        status: res.job.status,
        providerCode: res.job.providerCode,
        modelCode: res.job.modelCode,
        isPaidOverage: res.job.isPaidOverage,
        reservedQuotaUnits: res.job.reservedQuotaUnits,
        reservedOverageMinor: res.job.reservedOverageMinor.toString(),
        currency: res.job.currency,
        reservationExpiresAt: res.job.reservationExpiresAt.toISOString(),
        windowExpiresAt: res.job.windowExpiresAt.toISOString(),
        replayed: res.replayed,
      });
    },
  );

  app.post(
    '/api/v1/media/generations/:id/complete',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_DEBIT),
      ],
    },
    async (req) => {
      const params = req.params as { id: string };
      const parsed = completeBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid media completion payload.', {
          issues: parsed.error.issues,
        });
      }

      const res = await mediaEntitlements.completeGeneration(
        {
          jobId: params.id,
          userId: req.auth!.userId,
          outcome: parsed.data.outcome,
          idempotencyKey: parsed.data.idempotencyKey,
          providerJobId: parsed.data.providerJobId,
          providerCostMinor: parsed.data.providerCostMinor,
          failureReason: parsed.data.failureReason,
        },
        {
          actorUserId: req.auth!.userId,
          correlationId: req.correlationId,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'] ?? null,
        },
      );

      return {
        jobId: res.job.id,
        mediaType: res.job.mediaType,
        status: res.job.status,
        consumedQuotaUnits: res.job.consumedQuotaUnits,
        billedOverageMinor: res.job.billedOverageMinor.toString(),
        providerCostMinor: res.job.providerCostMinor.toString(),
        currency: res.job.currency,
        replayed: res.replayed,
      };
    },
  );

  // ---- Administrator Media Entitlement Policies & Reconciliation ----

  app.get(
    '/api/v1/admin/media/policies',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_MEDIA_MANAGE),
      ],
    },
    async () => {
      return mediaEntitlements.listPoliciesForAdmin();
    },
  );

  app.patch(
    '/api/v1/admin/media/policies/:tierCode',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_MEDIA_MANAGE),
      ],
    },
    async (req) => {
      const params = req.params as { tierCode: string };
      const tierParsed = tierCodeSchema.safeParse(params.tierCode);
      if (!tierParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subscription tierCode.');
      }

      const bodyParsed = updateMediaPolicyBodySchema.safeParse(req.body);
      if (!bodyParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid media tier policy payload.', {
          issues: bodyParsed.error.issues,
        });
      }

      const policy = await mediaEntitlements.updateTierPolicy(
        tierParsed.data as SubscriptionTierCode,
        bodyParsed.data,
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

  app.get(
    '/api/v1/admin/media/reconciliations',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_MEDIA_MANAGE),
      ],
    },
    async () => {
      const pending = await mediaEntitlements.listPendingReconciliations(50);
      return { pending };
    },
  );

  app.post(
    '/api/v1/admin/media/jobs/:id/reconcile',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_MEDIA_MANAGE),
      ],
    },
    async (req) => {
      const params = req.params as { id: string };
      const parsed = reconcileBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid media reconciliation payload.', {
          issues: parsed.error.issues,
        });
      }

      const job = await mediaEntitlements.reconcileGeneration(
        {
          jobId: params.id,
          decision: parsed.data.decision,
          providerJobId: parsed.data.providerJobId,
          providerCostMinor: parsed.data.providerCostMinor,
          notes: parsed.data.notes,
        },
        {
          actorUserId: req.auth!.userId,
          correlationId: req.correlationId,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'] ?? null,
        },
      );

      return {
        jobId: job.id,
        status: job.status,
        consumedQuotaUnits: job.consumedQuotaUnits,
        billedOverageMinor: job.billedOverageMinor.toString(),
        providerCostMinor: job.providerCostMinor.toString(),
        reconciledAt: job.reconciledAt?.toISOString() ?? null,
      };
    },
  );
}
