import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { AuditLogService } from '../audit-logs/service.js';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError, type ErrorCode } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type {
  DataStore,
  MeteringStatus,
  RequestChannel,
  RequestLifecycleState,
  RequestRecordEntity,
  RoutingProfile,
} from '../database/types.js';
import { assertValidStateTransition } from '../ledger/lifecycle.js';
import { computeTokenCostMinor } from '../ledger/money.js';
import type { LedgerService } from '../ledger/service.js';
import type { ModelsService } from '../models/index.js';
import {
  classifyProviderError,
  redactSecrets,
  type ChatCompletionResponse,
  type NormalizedProviderErrorCode,
  type ProviderAdapter,
  type ProviderMessage,
  type ProviderRegistry,
} from '../providers/contracts.js';

const chatInputSchema = z.object({
  idempotencyKey: z.string().min(8).max(128).optional(),
  profile: z.enum(['ECONOMY', 'BALANCED', 'QUALITY']).optional(),
  modelCode: z.string().min(2).max(100).optional(),
  providerCode: z.string().min(2).max(100).optional(),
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

export interface ProviderPricingRate {
  inputPricePer1MMinor: bigint;
  outputPricePer1MMinor: bigint;
  overheadPerReqMinor?: bigint;
  currency?: string;
}

export interface RouterExecutionTelemetry {
  requestId: string;
  correlationId: string;
  providerCode: string;
  modelCode: string;
  upstreamModelId: string | null;
  latencyMs: number;
  attemptCount: number;
  fallbackUsed: boolean;
  fallbackFromProvider: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  meteringStatus: MeteringStatus | 'UNKNOWN';
  /** Strictly null (UNKNOWN) when pricing is absent or invalid — NEVER coerced to 0n. */
  estimatedCostMinor: bigint | null;
  costStatus: 'ESTIMATED' | 'UNKNOWN';
  errorCode: NormalizedProviderErrorCode | null;
  succeeded: boolean;
  recordedAt: string;
}

export interface RoutedExecutionInput {
  requestId: string;
  correlationId: string;
  actorUserId?: string | null;
  messages: ProviderMessage[];
  maxOutputTokens: number;
  modelCode?: string;
  preferredProviderCode?: string;
  fallbackProviderCode?: string;
  fallbackModelCode?: string;
  allowCrossProviderFallback?: boolean;
  maxRetries?: number;
  signal?: AbortSignal;
  pricing?: ProviderPricingRate | null;
  pricingByProvider?: Readonly<Record<string, ProviderPricingRate | null | undefined>>;
  sleepFn?: (ms: number) => Promise<void>;
  onTelemetry?: (entry: RouterExecutionTelemetry) => void | Promise<void>;
}

export interface RoutedExecutionResult {
  response: ChatCompletionResponse;
  providerCode: string;
  fallbackUsed: boolean;
  fallbackFromProvider: string | null;
  attemptCount: number;
  telemetry: RouterExecutionTelemetry;
}

const MAX_BOUNDED_RETRIES = 3;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isValidPricing(pricing: ProviderPricingRate | null | undefined): pricing is ProviderPricingRate {
  if (!pricing) return false;
  if (typeof pricing.inputPricePer1MMinor !== 'bigint' || pricing.inputPricePer1MMinor < 0n) {
    return false;
  }
  if (typeof pricing.outputPricePer1MMinor !== 'bigint' || pricing.outputPricePer1MMinor < 0n) {
    return false;
  }
  if (
    pricing.overheadPerReqMinor !== undefined &&
    (typeof pricing.overheadPerReqMinor !== 'bigint' || pricing.overheadPerReqMinor < 0n)
  ) {
    return false;
  }
  return true;
}

function computeOptionalCostMinor(params: {
  inputTokens: number;
  outputTokens: number;
  pricing: ProviderPricingRate | null | undefined;
}): { estimatedCostMinor: bigint | null; costStatus: 'ESTIMATED' | 'UNKNOWN' } {
  if (!isValidPricing(params.pricing)) {
    return { estimatedCostMinor: null, costStatus: 'UNKNOWN' };
  }
  const cost = computeTokenCostMinor({
    inputTokens: params.inputTokens,
    outputTokens: params.outputTokens,
    inputPricePer1MMinor: params.pricing.inputPricePer1MMinor,
    outputPricePer1MMinor: params.pricing.outputPricePer1MMinor,
    overheadPerReqMinor: params.pricing.overheadPerReqMinor ?? 0n,
  });
  return { estimatedCostMinor: cost, costStatus: 'ESTIMATED' };
}

function mapNormalizedCodeToErrorCode(code: NormalizedProviderErrorCode): ErrorCode {
  switch (code) {
    case 'UPSTREAM_RATE_LIMITED':
      return 'RATE_LIMITED';
    case 'UPSTREAM_NETWORK_UNCERTAIN':
      return 'UPSTREAM_NETWORK_ERROR';
    default:
      return code;
  }
}

function mapNormalizedCodeToHttpStatus(code: NormalizedProviderErrorCode): number {
  switch (code) {
    case 'UPSTREAM_AUTH_ERROR':
      return 502;
    case 'UPSTREAM_RATE_LIMITED':
      return 429;
    case 'UPSTREAM_TIMEOUT':
      return 504;
    case 'UPSTREAM_BAD_REQUEST':
      return 400;
    case 'PROVIDER_NOT_CONNECTED':
    case 'FALLBACK_NOT_CONFIGURED':
      return 501;
    case 'UPSTREAM_NETWORK_ERROR':
    case 'UPSTREAM_NETWORK_UNCERTAIN':
    case 'UPSTREAM_SERVER_ERROR':
    case 'UPSTREAM_UNAVAILABLE':
    default:
      return 502;
  }
}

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
  private readonly recentTelemetry: RouterExecutionTelemetry[] = [];

  constructor(
    private readonly store: DataStore,
    private readonly models: ModelsService,
    private readonly ledger: LedgerService,
    private readonly providers: ProviderRegistry,
    private readonly audit: AuditLogService,
  ) {}

  public getRecentTelemetry(limit = 50): RouterExecutionTelemetry[] {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    return this.recentTelemetry.slice(-safeLimit);
  }

  private async recordTelemetry(
    entry: RouterExecutionTelemetry,
    actorUserId: string | null,
    onTelemetry?: RoutedExecutionInput['onTelemetry'],
  ): Promise<void> {
    this.recentTelemetry.push(entry);
    if (this.recentTelemetry.length > 500) {
      this.recentTelemetry.splice(0, this.recentTelemetry.length - 500);
    }
    if (onTelemetry) {
      await onTelemetry(entry);
    }
    // Audit metadata strictly excludes user prompts, API keys, and PII
    await this.audit.record({
      actorUserId,
      action: entry.succeeded ? 'routing.execution.succeeded' : 'routing.execution.failed',
      resourceType: 'request_record',
      resourceId: entry.requestId,
      correlationId: entry.correlationId,
      outcome: entry.succeeded ? 'SUCCESS' : 'FAILURE',
      metadata: {
        providerCode: entry.providerCode,
        modelCode: entry.modelCode,
        upstreamModelId: entry.upstreamModelId,
        latencyMs: entry.latencyMs,
        attemptCount: entry.attemptCount,
        fallbackUsed: entry.fallbackUsed,
        fallbackFromProvider: entry.fallbackFromProvider,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        totalTokens: entry.totalTokens,
        meteringStatus: entry.meteringStatus,
        costStatus: entry.costStatus,
        estimatedCostMinor: entry.estimatedCostMinor !== null ? entry.estimatedCostMinor.toString() : null,
        errorCode: entry.errorCode,
      },
    });
  }

  private resolvePrimaryAdapter(preferredProviderCode?: string): ProviderAdapter {
    if (preferredProviderCode) {
      const explicit = this.providers.getReadyAdapter(preferredProviderCode);
      if (!explicit) {
        throw new AppError(
          501,
          'PROVIDER_NOT_CONNECTED',
          `Selected provider "${preferredProviderCode}" is disabled, incomplete, or not configured.`,
        );
      }
      return explicit;
    }

    const ready = this.providers.listReadyAdapters();
    const first = ready[0];
    if (!first) {
      throw new AppError(
        501,
        'PROVIDER_NOT_CONNECTED',
        'No upstream AI provider is connected and ready.',
      );
    }
    return first;
  }

  private resolveDistinctFallbackAdapter(
    primaryProviderCode: string,
    fallbackProviderCode?: string,
  ): ProviderAdapter | null {
    // Strictly forbid self-fallback to the same providerCode
    if (fallbackProviderCode) {
      if (fallbackProviderCode === primaryProviderCode) {
        return null;
      }
      return this.providers.getReadyAdapter(fallbackProviderCode) ?? null;
    }

    const distinctReady = this.providers
      .listReadyAdapters()
      .filter((adapter) => adapter.providerCode !== primaryProviderCode);
    return distinctReady[0] ?? null;
  }

  /**
   * Execute a chat completion request through the existing RoutingOrchestratorService:
   * - Routes strictly to enabled & complete (ready) providers.
   * - Classifies provider errors (auth, rate limit, server, timeout, network, bad request).
   * - Applies bounded retry ONLY for transient retryable errors (NEVER retries auth or bad request).
   * - Falls back strictly to an independent, distinct provider (NEVER self-fallback).
   * - Throws an explicit error when fallback is unconfigured (NEVER fabricates success output).
   * - Records metering with costStatus='UNKNOWN' & estimatedCostMinor=null (NOT 0) when pricing is absent.
   */
  public async executeWithRoutingAndFallback(
    input: RoutedExecutionInput,
  ): Promise<RoutedExecutionResult> {
    const startedAt = Date.now();
    const sleepFn = input.sleepFn ?? defaultSleep;
    const boundedMaxRetries = Math.min(Math.max(input.maxRetries ?? 1, 0), MAX_BOUNDED_RETRIES);
    const allowFallback = input.allowCrossProviderFallback !== false;

    const primary = this.resolvePrimaryAdapter(input.preferredProviderCode);
    const primaryModel = input.modelCode ?? primary.defaultModel ?? 'default';

    let attemptCount = 0;
    let lastError = null as ReturnType<typeof classifyProviderError> | null;

    for (let attempt = 0; attempt <= boundedMaxRetries; attempt += 1) {
      attemptCount += 1;
      try {
        const response = await primary.chatComplete({
          requestId: input.requestId,
          correlationId: input.correlationId,
          upstreamModelId: primaryModel,
          messages: input.messages,
          maxOutputTokens: input.maxOutputTokens,
          stream: false,
          signal: input.signal,
        });

        const pricingForPrimary =
          input.pricingByProvider?.[primary.providerCode] ?? input.pricing ?? null;
        const costInfo = computeOptionalCostMinor({
          inputTokens: response.usage.inputTokens,
          outputTokens: response.usage.outputTokens,
          pricing: pricingForPrimary,
        });

        const telemetry: RouterExecutionTelemetry = {
          requestId: input.requestId,
          correlationId: input.correlationId,
          providerCode: primary.providerCode,
          modelCode: primaryModel,
          upstreamModelId: response.upstreamModelId,
          latencyMs: Date.now() - startedAt,
          attemptCount,
          fallbackUsed: false,
          fallbackFromProvider: null,
          inputTokens: response.usage.inputTokens,
          outputTokens: response.usage.outputTokens,
          totalTokens: response.usage.totalTokens,
          meteringStatus: response.usage.meteringStatus,
          estimatedCostMinor: costInfo.estimatedCostMinor,
          costStatus: costInfo.costStatus,
          errorCode: null,
          succeeded: true,
          recordedAt: new Date().toISOString(),
        };
        await this.recordTelemetry(telemetry, input.actorUserId ?? null, input.onTelemetry);

        return {
          response,
          providerCode: primary.providerCode,
          fallbackUsed: false,
          fallbackFromProvider: null,
          attemptCount,
          telemetry,
        };
      } catch (err) {
        lastError = classifyProviderError(err, primary.providerCode);
        // Never retry auth errors or bad requests
        if (!lastError.retryable || attempt >= boundedMaxRetries) {
          break;
        }
        await sleepFn(Math.min(50 * (attempt + 1), 500));
      }
    }

    // Primary exhausted (or hit non-retryable error). Evaluate independent distinct fallback.
    const primaryErr = lastError!;
    const fallbackAdapter = allowFallback
      ? this.resolveDistinctFallbackAdapter(primary.providerCode, input.fallbackProviderCode)
      : null;

    if (!fallbackAdapter) {
      const explicitCode: NormalizedProviderErrorCode =
        allowFallback && !input.fallbackProviderCode
          ? 'FALLBACK_NOT_CONFIGURED'
          : primaryErr.code;

      const telemetry: RouterExecutionTelemetry = {
        requestId: input.requestId,
        correlationId: input.correlationId,
        providerCode: primary.providerCode,
        modelCode: primaryModel,
        upstreamModelId: null,
        latencyMs: Date.now() - startedAt,
        attemptCount,
        fallbackUsed: false,
        fallbackFromProvider: null,
        inputTokens: null,
        outputTokens: null,
        totalTokens: null,
        meteringStatus: 'UNKNOWN',
        estimatedCostMinor: null,
        costStatus: 'UNKNOWN',
        errorCode: explicitCode,
        succeeded: false,
        recordedAt: new Date().toISOString(),
      };
      await this.recordTelemetry(telemetry, input.actorUserId ?? null, input.onTelemetry);

      const safeReason = redactSecrets(primaryErr.message);
      const isSelfFallbackAttempt =
        input.fallbackProviderCode !== undefined &&
        input.fallbackProviderCode === primary.providerCode;
      const appCode =
        isSelfFallbackAttempt || (allowFallback && !input.fallbackProviderCode && explicitCode === 'FALLBACK_NOT_CONFIGURED')
          ? 'FALLBACK_NOT_CONFIGURED'
          : primaryErr.code === 'UPSTREAM_NETWORK_UNCERTAIN'
            ? 'UPSTREAM_NETWORK_ERROR'
            : primaryErr.code;

      throw new AppError(
        mapNormalizedCodeToHttpStatus(appCode === 'FALLBACK_NOT_CONFIGURED' ? primaryErr.code : appCode),
        mapNormalizedCodeToErrorCode(appCode),
        isSelfFallbackAttempt
          ? `Primary provider "${primary.providerCode}" failed (${primaryErr.code}) and self-fallback to the same provider is forbidden.`
          : `Primary provider "${primary.providerCode}" failed (${primaryErr.code}: ${safeReason}) and no independent fallback provider is configured.`,
        {
          primaryProviderCode: primary.providerCode,
          primaryErrorCode: primaryErr.code,
          retryable: primaryErr.retryable,
          outcomeUncertain: primaryErr.outcomeUncertain,
          attemptCount,
          fallbackConfigured: false,
        },
      );
    }

    // Attempt distinct independent fallback provider (single bounded call — no infinite loop)
    const fallbackModel = input.fallbackModelCode ?? fallbackAdapter.defaultModel ?? primaryModel;
    attemptCount += 1;
    try {
      const response = await fallbackAdapter.chatComplete({
        requestId: input.requestId,
        correlationId: input.correlationId,
        upstreamModelId: fallbackModel,
        messages: input.messages,
        maxOutputTokens: input.maxOutputTokens,
        stream: false,
        signal: input.signal,
      });

      const pricingForFallback =
        input.pricingByProvider?.[fallbackAdapter.providerCode] ?? null;
      const costInfo = computeOptionalCostMinor({
        inputTokens: response.usage.inputTokens,
        outputTokens: response.usage.outputTokens,
        pricing: pricingForFallback,
      });

      const telemetry: RouterExecutionTelemetry = {
        requestId: input.requestId,
        correlationId: input.correlationId,
        providerCode: fallbackAdapter.providerCode,
        modelCode: fallbackModel,
        upstreamModelId: response.upstreamModelId,
        latencyMs: Date.now() - startedAt,
        attemptCount,
        fallbackUsed: true,
        fallbackFromProvider: primary.providerCode,
        inputTokens: response.usage.inputTokens,
        outputTokens: response.usage.outputTokens,
        totalTokens: response.usage.totalTokens,
        meteringStatus: response.usage.meteringStatus,
        estimatedCostMinor: costInfo.estimatedCostMinor,
        costStatus: costInfo.costStatus,
        errorCode: null,
        succeeded: true,
        recordedAt: new Date().toISOString(),
      };
      await this.recordTelemetry(telemetry, input.actorUserId ?? null, input.onTelemetry);

      return {
        response,
        providerCode: fallbackAdapter.providerCode,
        fallbackUsed: true,
        fallbackFromProvider: primary.providerCode,
        attemptCount,
        telemetry,
      };
    } catch (fallbackRawErr) {
      const fallbackErr = classifyProviderError(fallbackRawErr, fallbackAdapter.providerCode);
      const telemetry: RouterExecutionTelemetry = {
        requestId: input.requestId,
        correlationId: input.correlationId,
        providerCode: fallbackAdapter.providerCode,
        modelCode: fallbackModel,
        upstreamModelId: null,
        latencyMs: Date.now() - startedAt,
        attemptCount,
        fallbackUsed: true,
        fallbackFromProvider: primary.providerCode,
        inputTokens: null,
        outputTokens: null,
        totalTokens: null,
        meteringStatus: 'UNKNOWN',
        estimatedCostMinor: null,
        costStatus: 'UNKNOWN',
        errorCode: fallbackErr.code,
        succeeded: false,
        recordedAt: new Date().toISOString(),
      };
      await this.recordTelemetry(telemetry, input.actorUserId ?? null, input.onTelemetry);

      const safeErrCode =
        fallbackErr.code === 'UPSTREAM_NETWORK_UNCERTAIN' ? 'UPSTREAM_NETWORK_ERROR' : fallbackErr.code;

      throw new AppError(
        mapNormalizedCodeToHttpStatus(safeErrCode),
        mapNormalizedCodeToErrorCode(safeErrCode),
        `Primary provider "${primary.providerCode}" failed (${primaryErr.code}) and independent fallback "${fallbackAdapter.providerCode}" also failed (${fallbackErr.code}: ${redactSecrets(fallbackErr.message)}).`,
        {
          primaryProviderCode: primary.providerCode,
          primaryErrorCode: primaryErr.code,
          fallbackProviderCode: fallbackAdapter.providerCode,
          fallbackErrorCode: fallbackErr.code,
          attemptCount,
          outcomeUncertain: primaryErr.outcomeUncertain || fallbackErr.outcomeUncertain,
        },
      );
    }
  }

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
    const safeReason = redactSecrets(reason);
    const updated = await this.transitionRequestState(
      requestRecordId,
      'UNKNOWN_REQUIRES_RECONCILIATION',
      {
        errorCode: 'UPSTREAM_NETWORK_UNCERTAIN',
        errorMessage: safeReason,
      },
    );
    await this.audit.record({
      actorUserId: meta.actorUserId,
      action: 'routing.request.unknown_outcome',
      resourceType: 'request_record',
      resourceId: requestRecordId,
      correlationId: meta.correlationId,
      outcome: 'FAILURE',
      metadata: { reason: safeReason, state: updated.state },
    });
    return updated;
  }

  public getProviderRegistry(): ProviderRegistry {
    return this.providers;
  }

  public getLedgerService(): LedgerService {
    return this.ledger;
  }

  /**
   * Read the authoritative persisted RoutingPolicy (managed via Admin Control Center).
   * Falls back safely to default policy settings if not yet persisted.
   */
  public async getActiveRoutingPolicy() {
    const existing = await this.store.findRoutingPolicy('default');
    if (existing) return existing;
    return this.store.upsertRoutingPolicy({
      code: 'default',
      strategy: 'AVAILABILITY_AWARE',
      primaryModelCode: 'gpt-4o-mini',
      fallbackModelCodes: ['gemini-2.5-flash', 'deepseek-v3'],
      providerPriority: ['openai', 'anthropic', 'google', 'deepseek'],
      timeoutMs: 30000,
      maxRetries: 2,
      circuitBreakerThreshold: 5,
      allowCrossProviderFallback: true,
      updatedByUserId: null,
    });
  }

  /**
   * Resolve primary model + active pricing alongside persisted fallback chain and retry/timeout policy.
   */
  public async resolveRoutingPlan(input: {
    modelCode?: string;
    profile?: RoutingProfile;
    requiresVision?: boolean;
  }) {
    const policy = await this.getActiveRoutingPolicy();
    const effectiveModelCode =
      input.modelCode ?? (!input.profile ? policy.primaryModelCode : undefined);

    let resolved: Awaited<ReturnType<ModelsService['resolveModelAndPricing']>>;
    try {
      resolved = await this.models.resolveModelAndPricing({
        modelCode: effectiveModelCode,
        profile: input.profile,
        requiresVision: input.requiresVision,
      });
    } catch (primaryErr) {
      // If the explicit primary model from policy is disabled, try persisted fallback chain
      if (!input.modelCode && policy.fallbackModelCodes.length > 0) {
        let fallbackResolved: Awaited<ReturnType<ModelsService['resolveModelAndPricing']>> | null =
          null;
        for (const fallbackCode of policy.fallbackModelCodes) {
          try {
            fallbackResolved = await this.models.resolveModelAndPricing({
              modelCode: fallbackCode,
              requiresVision: input.requiresVision,
            });
            break;
          } catch {
            // Try next fallback candidate
          }
        }
        if (fallbackResolved) {
          resolved = fallbackResolved;
        } else {
          throw primaryErr;
        }
      } else {
        throw primaryErr;
      }
    }

    return {
      ...resolved,
      policy,
    };
  }
}

export function registerRoutingRoutes(
  app: FastifyInstance,
  orchestrator: RoutingOrchestratorService,
  modelsService: ModelsService,
  authService: AuthenticationService,
  authzService: AuthorizationService,
): void {
  // Non-secret provider configuration & readiness status endpoint
  app.get(
    '/api/v1/providers/status',
    {
      preHandler: [authService.authenticate],
    },
    async () => {
      const registry = orchestrator.getProviderRegistry();
      const statuses = registry.getConfigStatuses();
      const readyProviders = registry.listReadyAdapters().map((a) => ({
        providerCode: a.providerCode,
        displayName: a.displayName ?? a.providerCode,
        defaultModel: a.defaultModel ?? null,
        supportsVision: a.supportsVision,
        supportsStreaming: a.supportsStreaming,
        ready: true,
      }));
      return {
        readyCount: readyProviders.length,
        providers: statuses,
        readyAdapters: readyProviders,
      };
    },
  );

  // Chat endpoint: validates schema, resolves routing + integer cost estimate,
  // returns honest 501 PROVIDER_NOT_CONNECTED when no ready adapter exists,
  // or executes through executeWithRoutingAndFallback with strict ledger accounting.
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

      const { model, pricing, policy } = await orchestrator.resolveRoutingPlan({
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
              'Upstream AI provider adapters are not connected. Routing resolution and pre-request cost estimation succeeded without debiting your wallet.',
            correlationId: req.correlationId,
            preflight: {
              resolvedModelCode: model.code,
              routingProfile: model.routingProfile,
              routingStrategy: policy.strategy,
              fallbackModelCodes: policy.fallbackModelCodes,
              timeoutMs: policy.timeoutMs,
              maxRetries: policy.maxRetries,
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
        modelCode: data.modelCode ?? model.code,
        estimatedInputTokens,
        maxOutputTokens: data.maxOutputTokens,
        requiresVision: imageCount > 0,
      });

      await orchestrator.transitionRequestState(request.id, 'PROVIDER_SUBMITTED');

      try {
        const result = await orchestrator.executeWithRoutingAndFallback({
          requestId: request.id,
          correlationId: req.correlationId,
          actorUserId: req.auth!.userId,
          messages: data.messages.map((m) => ({
            role: m.role,
            content: [{ type: 'text', text: m.text }],
          })),
          maxOutputTokens: data.maxOutputTokens,
          modelCode: data.modelCode ?? model.code,
          preferredProviderCode: data.providerCode,
          allowCrossProviderFallback: policy.allowCrossProviderFallback,
          maxRetries: policy.maxRetries,
          pricing: {
            inputPricePer1MMinor: pricing.inputPricePer1MMinor,
            outputPricePer1MMinor: pricing.outputPricePer1MMinor,
            overheadPerReqMinor: pricing.overheadPerReqMinor,
            currency: pricing.currency,
          },
        });

        await orchestrator.transitionRequestState(request.id, 'COMPLETED', {
          providerRequestId: result.response.providerRequestId,
        });

        if (result.telemetry.estimatedCostMinor !== null) {
          await orchestrator.getLedgerService().settleRequest(
            {
              requestRecordId: request.id,
              actualCostMinor: result.telemetry.estimatedCostMinor,
              idempotencyKey: `settle:${idemKey}`,
              reason: `Settled via ${result.providerCode}`,
            },
            {
              actorUserId: req.auth!.userId,
              correlationId: req.correlationId,
            },
          );
        }

        return reply.status(200).send({
          requestId: request.id,
          providerCode: result.providerCode,
          modelCode: result.response.upstreamModelId,
          fallbackUsed: result.fallbackUsed,
          fallbackFromProvider: result.fallbackFromProvider,
          attemptCount: result.attemptCount,
          outputText: result.response.outputText,
          finishReason: result.response.finishReason,
          usage: result.response.usage,
          latencyMs: result.telemetry.latencyMs,
          costStatus: result.telemetry.costStatus,
          estimatedCostMinor:
            result.telemetry.estimatedCostMinor !== null
              ? result.telemetry.estimatedCostMinor.toString()
              : null,
          correlationId: req.correlationId,
        });
      } catch (err) {
        const isUncertain =
          err instanceof AppError &&
          err.details?.outcomeUncertain === true;
        if (isUncertain) {
          await orchestrator.markProviderOutcomeUnknown(
            request.id,
            err.message,
            { actorUserId: req.auth!.userId, correlationId: req.correlationId },
          );
        } else {
          await orchestrator.transitionRequestState(request.id, 'FAILED', {
            errorCode: err instanceof AppError ? err.code : 'UPSTREAM_UNAVAILABLE',
            errorMessage: err instanceof Error ? redactSecrets(err.message) : 'Execution failed',
          });
          await orchestrator.getLedgerService().releaseReservation(
            {
              requestRecordId: request.id,
              idempotencyKey: `release:${idemKey}`,
              reason: 'Released after confirmed provider failure prior to billing',
            },
            {
              actorUserId: req.auth!.userId,
              correlationId: req.correlationId,
            },
          );
        }
        throw err;
      }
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
