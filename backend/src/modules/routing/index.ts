import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { AuditLogService } from '../audit-logs/service.js';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type {
  DataStore,
  RequestChannel,
  RequestLifecycleState,
  RequestRecordEntity,
  RoutingProfile,
} from '../database/types.js';
import { assertValidStateTransition } from '../ledger/lifecycle.js';
import type { LedgerService } from '../ledger/service.js';
import type { ModelsService } from '../models/index.js';
import type { ProviderRegistry } from '../providers/contracts.js';

const chatInputSchema = z.object({
  idempotencyKey: z.string().min(8).max(128).optional(),
  profile: z.enum(['ECONOMY', 'BALANCED', 'QUALITY']).optional(),
  modelCode: z.string().min(2).max(100).optional(),
  maxOutputTokens: z.number().int().min(16).max(8192).default(1024),
  stream: z.boolean().default(false),
  messages: z
    .array(
      z.object({
        role: z.enum(['system', 'user', 'assistant']),
        text: z.string().min(1).max(32000),
        hasImage: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(50),
});

const compareInputSchema = z.object({
  idempotencyKey: z.string().min(8).max(128).optional(),
  modelCodes: z.tuple([z.string().min(2).max(100), z.string().min(2).max(100)]),
  maxOutputTokens: z.number().int().min(16).max(4096).default(1024),
  prompt: z.string().min(1).max(16000),
});

export function estimateInputTokensDeterministic(texts: string[], imageCount: number): number {
  const charCount = texts.reduce((acc, t) => acc + t.length, 0);
  const textTokens = Math.max(8, Math.ceil(charCount / 3.2));
  return textTokens + imageCount * 320;
}

export function prepareSseHeaders(reply: FastifyReply, correlationId: string): void {
  reply.raw.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  reply.raw.setHeader('Cache-Control', 'no-cache, no-transform');
  reply.raw.setHeader('Connection', 'keep-alive');
  reply.raw.setHeader('X-Accel-Buffering', 'no');
  reply.raw.setHeader('x-correlation-id', correlationId);
}

export class RoutingOrchestratorService {
  constructor(
    private readonly store: DataStore,
    private readonly models: ModelsService,
    private readonly ledger: LedgerService,
    private readonly providers: ProviderRegistry,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Create a RequestRecord and advance it cleanly through:
   * CREATED -> VALIDATED -> COST_ESTIMATED -> FUNDS_RESERVED.
   * Deduplicates cleanly by idempotencyKey.
   */
  public async createAndReserveRequest(input: {
    userId: string;
    apiKeyId?: string | null;
    channel: RequestChannel;
    idempotencyKey: string;
    correlationId: string;
    profile?: RoutingProfile;
    modelCode?: string;
    estimatedInputTokens: number;
    maxOutputTokens: number;
    requiresVision?: boolean;
  }): Promise<{ request: RequestRecordEntity; replayed: boolean }> {
    const existing = await this.store.findRequestRecordByIdempotencyKey(input.idempotencyKey);
    if (existing) {
      if (existing.userId !== input.userId) {
        throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key belongs to another scope.');
      }
      return { request: existing, replayed: true };
    }

    const wallet = await this.store.findWalletByUserId(input.userId, 'IRR_TOMAN');
    if (!wallet) throw new AppError(404, 'NOT_FOUND', 'User wallet not found.');

    const { model, pricing } = await this.models.resolveModelAndPricing({
      modelCode: input.modelCode,
      profile: input.profile,
      requiresVision: input.requiresVision,
    });

    const estimatedCostMinor = this.models.estimateWorstCaseCostMinor({
      inputTokens: input.estimatedInputTokens,
      maxOutputTokens: input.maxOutputTokens,
      pricing,
    });
    const reserveAmount = estimatedCostMinor > 0n ? estimatedCostMinor : 1n;

    const created = await this.store.runTransaction(async (tx) => {
      const rec = await tx.createRequestRecord({
        userId: input.userId,
        walletId: wallet.id,
        apiKeyId: input.apiKeyId ?? null,
        modelId: model.id,
        pricingVersionId: pricing.id,
        idempotencyKey: input.idempotencyKey,
        correlationId: input.correlationId,
        channel: input.channel,
        state: 'CREATED',
        currency: 'IRR_TOMAN',
        estimatedCostMinor: reserveAmount,
        reservedAmountMinor: 0n,
        settledAmountMinor: null,
        releasedAmountMinor: null,
        providerRequestId: null,
        errorCode: null,
        errorMessage: null,
        reconciledAt: null,
        reconciledByUserId: null,
        reconciliationNotes: null,
      });

      assertValidStateTransition(rec.state, 'VALIDATED');
      const validated = await tx.updateRequestRecord(rec.id, { state: 'VALIDATED' });
      assertValidStateTransition(validated.state, 'COST_ESTIMATED');
      return tx.updateRequestRecord(rec.id, {
        state: 'COST_ESTIMATED',
        estimatedCostMinor: reserveAmount,
      });
    });

    const reserved = await this.ledger.reserveForRequest(
      {
        requestRecordId: created.id,
        amountMinor: reserveAmount,
        idempotencyKey: `hold:${input.idempotencyKey}`,
        reason: `Pre-execution budget reservation for ${model.code}`,
      },
      {
        actorUserId: input.userId,
        correlationId: input.correlationId,
      },
    );

    return { request: reserved.request, replayed: false };
  }

  /**
   * Explicitly transition a RequestRecord to a valid next lifecycle state.
   */
  public async transitionRequestState(
    requestRecordId: string,
    targetState: RequestLifecycleState,
    details?: {
      providerRequestId?: string;
      errorCode?: string;
      errorMessage?: string;
    },
  ): Promise<RequestRecordEntity> {
    return this.store.runTransaction(async (tx) => {
      const current = await tx.findRequestRecordById(requestRecordId);
      if (!current) throw new AppError(404, 'NOT_FOUND', 'Request record not found.');
      assertValidStateTransition(current.state, targetState);
      return tx.updateRequestRecord(requestRecordId, {
        state: targetState,
        ...(details?.providerRequestId !== undefined
          ? { providerRequestId: details.providerRequestId }
          : {}),
        ...(details?.errorCode !== undefined ? { errorCode: details.errorCode } : {}),
        ...(details?.errorMessage !== undefined ? { errorMessage: details.errorMessage } : {}),
      });
    });
  }

  /**
   * Record an uncertain network disconnect during PROVIDER_SUBMITTED or STREAMING.
   * Explicitly transitions to UNKNOWN_REQUIRES_RECONCILIATION — NEVER auto-refunds.
   */
  public async markProviderOutcomeUnknown(
    requestRecordId: string,
    reason: string,
    meta: { actorUserId: string | null; correlationId: string },
  ): Promise<RequestRecordEntity> {
    const updated = await this.transitionRequestState(
      requestRecordId,
      'UNKNOWN_REQUIRES_RECONCILIATION',
      {
        errorCode: 'UPSTREAM_NETWORK_UNCERTAIN',
        errorMessage: reason,
      },
    );
    await this.audit.record({
      actorUserId: meta.actorUserId,
      action: 'routing.request.unknown_outcome',
      resourceType: 'request_record',
      resourceId: requestRecordId,
      correlationId: meta.correlationId,
      outcome: 'FAILURE',
      metadata: { reason, state: updated.state },
    });
    return updated;
  }

  public getProviderRegistry(): ProviderRegistry {
    return this.providers;
  }
}

export function registerRoutingRoutes(
  app: FastifyInstance,
  orchestrator: RoutingOrchestratorService,
  modelsService: ModelsService,
  authService: AuthenticationService,
  authzService: AuthorizationService,
): void {
  // Chat endpoint: validates schema, resolves routing + integer cost estimate,
  // and explicitly returns 501 PROVIDER_NOT_CONNECTED without inventing fake AI output.
  app.post(
    '/api/v1/chat',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_DEBIT),
      ],
    },
    async (req, reply) => {
      const parsed = chatInputSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid chat request payload.', {
          issues: parsed.error.issues,
        });
      }

      const data = parsed.data;
      const imageCount = data.messages.filter((m) => m.hasImage).length;
      const estimatedInputTokens = estimateInputTokensDeterministic(
        data.messages.map((m) => m.text),
        imageCount,
      );

      const { model, pricing } = await modelsService.resolveModelAndPricing({
        modelCode: data.modelCode,
        profile: data.profile,
        requiresVision: imageCount > 0,
      });

      const estimatedCostMinor = modelsService.estimateWorstCaseCostMinor({
        inputTokens: estimatedInputTokens,
        maxOutputTokens: data.maxOutputTokens,
        pricing,
      });

      if (!orchestrator.getProviderRegistry().hasConnectedProviders()) {
        return reply.status(501).send({
          error: {
            code: 'PROVIDER_NOT_CONNECTED',
            message:
              'Upstream AI provider adapters are not connected in Script 02. Routing resolution and pre-request cost estimation succeeded without debiting your wallet.',
            correlationId: req.correlationId,
            preflight: {
              resolvedModelCode: model.code,
              routingProfile: model.routingProfile,
              pricingVersionId: pricing.id,
              estimatedInputTokens,
              maxOutputTokens: data.maxOutputTokens,
              estimatedWorstCaseMinor: estimatedCostMinor.toString(),
              currency: pricing.currency,
              sseSupported: model.supportsStreaming,
            },
          },
        });
      }

      const idemKey =
        (req.headers['idempotency-key'] as string | undefined) ??
        data.idempotencyKey ??
        crypto.randomUUID();
      const { request } = await orchestrator.createAndReserveRequest({
        userId: req.auth!.userId,
        channel: 'CHAT',
        idempotencyKey: idemKey,
        correlationId: req.correlationId,
        profile: data.profile,
        modelCode: data.modelCode,
        estimatedInputTokens,
        maxOutputTokens: data.maxOutputTokens,
        requiresVision: imageCount > 0,
      });

      return reply.status(202).send({ requestId: request.id, state: request.state });
    },
  );

  // Two-model comparison endpoint: validates both models, returns preflight estimates,
  // and honestly reports 501 PROVIDER_NOT_CONNECTED without fabricating comparison output.
  app.post(
    '/api/v1/compare',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_DEBIT),
      ],
    },
    async (req, reply) => {
      const parsed = compareInputSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid compare request payload.', {
          issues: parsed.error.issues,
        });
      }
      const { modelCodes, maxOutputTokens, prompt } = parsed.data;
      if (modelCodes[0] === modelCodes[1]) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Choose two distinct models for comparison.');
      }

      const estimatedInputTokens = estimateInputTokensDeterministic([prompt], 0);
      const [left, right] = await Promise.all([
        modelsService.resolveModelAndPricing({ modelCode: modelCodes[0] }),
        modelsService.resolveModelAndPricing({ modelCode: modelCodes[1] }),
      ]);

      const leftCost = modelsService.estimateWorstCaseCostMinor({
        inputTokens: estimatedInputTokens,
        maxOutputTokens,
        pricing: left.pricing,
      });
      const rightCost = modelsService.estimateWorstCaseCostMinor({
        inputTokens: estimatedInputTokens,
        maxOutputTokens,
        pricing: right.pricing,
      });

      if (!orchestrator.getProviderRegistry().hasConnectedProviders()) {
        return reply.status(501).send({
          error: {
            code: 'PROVIDER_NOT_CONNECTED',
            message:
              'Upstream AI provider adapters are not connected in Script 02. Both comparison candidates were validated and cost-estimated without debiting your wallet.',
            correlationId: req.correlationId,
            preflight: {
              estimatedInputTokens,
              maxOutputTokens,
              totalEstimatedWorstCaseMinor: (leftCost + rightCost).toString(),
              currency: 'IRR_TOMAN',
              candidates: [
                {
                  modelCode: left.model.code,
                  estimatedWorstCaseMinor: leftCost.toString(),
                },
                {
                  modelCode: right.model.code,
                  estimatedWorstCaseMinor: rightCost.toString(),
                },
              ],
            },
          },
        });
      }

      return reply.status(501).send({
        error: {
          code: 'PROVIDER_NOT_CONNECTED',
          message: 'Compare execution pipeline awaits provider integration stage.',
          correlationId: req.correlationId,
        },
      });
    },
  );
}
