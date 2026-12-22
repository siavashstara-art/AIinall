import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { AuditLogService } from '../audit-logs/service.js';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError, type ErrorCode } from '../configuration/errors.js';
import { DEFAULT_ROUTING_POLICY, PERMISSION_CODES } from '../database/seeds.js';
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
  adapterSupportsModel,
  classifyProviderError,
  redactSecrets,
  type ChatCompletionResponse,
  type NormalizedProviderErrorCode,
  type ProviderAdapter,
  type ProviderMessage,
  type ProviderRegistry,
} from '../providers/contracts.js';
import { ProviderCircuitBreaker, type ProviderCircuitSnapshot } from './circuit-breaker.js';

const chatInputSchema = z.object({
  idempotencyKey: z.string().min(8).max(128).optional(),
  profile: z.enum(['ECONOMY', 'BALANCED', 'QUALITY']).optional(),
  modelCode: z.string().min(2).max(100).optional(),
  // NOTE: Customer-supplied providerCode intentionally disallowed so callers cannot bypass routing policy.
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
  /** Total wall-clock budget for all attempts (retries + fallback). Defaults to 30000ms. */
  totalDeadlineMs?: number;
  /** Optional circuit breaker threshold override (typically from active RoutingPolicy). */
  circuitBreakerThreshold?: number;
  /** Optional internal logger for non-fatal telemetry/audit bookkeeping failures. */
  onLogError?: (message: string, meta?: Record<string, unknown>) => void;
  /** Optional acquisition cost rates (per 1M tokens) per provider for truthful attempt costing. */
  providerAcquisitionCosts?: Readonly<
    Record<
      string,
      { inputCostPer1MMinor: bigint | null; outputCostPer1MMinor: bigint | null; currency: string | null }
    >
  >;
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
const DEFAULT_TOTAL_DEADLINE_MS = 30_000;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createDeadlineSignal(
  deadlineAt: number,
  parentSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void; expired: () => boolean } {
  const controller = new AbortController();
  const remaining = Math.max(0, deadlineAt - Date.now());
  let didExpire = false;

  const timer = setTimeout(() => {
    didExpire = true;
    controller.abort(new Error(`Router total deadline exceeded.`));
  }, remaining);
  timer.unref?.();

  const onParentAbort = () => {
    controller.abort(parentSignal?.reason ?? new Error('Caller aborted request.'));
  };
  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort(parentSignal.reason ?? new Error('Caller aborted request.'));
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    expired: () => didExpire,
    cleanup: () => {
      clearTimeout(timer);
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    },
  };
}

function computeAcquisitionCostMinor(
  inputTokens: number,
  outputTokens: number,
  rates:
    | { inputCostPer1MMinor: bigint | null; outputCostPer1MMinor: bigint | null; currency: string | null }
    | undefined,
): { costMinor: bigint | null; currency: string | null } {
  if (
    !rates ||
    rates.inputCostPer1MMinor === null ||
    rates.outputCostPer1MMinor === null ||
    rates.inputCostPer1MMinor < 0n ||
    rates.outputCostPer1MMinor < 0n
  ) {
    return { costMinor: null, currency: rates?.currency ?? null };
  }
  const cost = computeTokenCostMinor({
    inputTokens,
    outputTokens,
    inputPricePer1MMinor: rates.inputCostPer1MMinor,
    outputPricePer1MMinor: rates.outputCostPer1MMinor,
    overheadPerReqMinor: 0n,
  });
  return { costMinor: cost, currency: rates.currency ?? null };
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
  private readonly circuitBreaker: ProviderCircuitBreaker;

  constructor(
    private readonly store: DataStore,
    private readonly models: ModelsService,
    private readonly ledger: LedgerService,
    private readonly providers: ProviderRegistry,
    private readonly audit: AuditLogService,
    circuitBreaker?: ProviderCircuitBreaker,
  ) {
    this.circuitBreaker =
      circuitBreaker ?? new ProviderCircuitBreaker({ sharedStore: store });
  }

  public getCircuitBreaker(): ProviderCircuitBreaker {
    return this.circuitBreaker;
  }

  public getCircuitStates(): ProviderCircuitSnapshot[] {
    return this.circuitBreaker.getAllSnapshots();
  }

  public getRecentTelemetry(limit = 50): RouterExecutionTelemetry[] {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    return this.recentTelemetry.slice(-safeLimit);
  }

  private async recordTelemetry(
    entry: RouterExecutionTelemetry,
    actorUserId: string | null,
    onTelemetry?: RoutedExecutionInput['onTelemetry'],
    onLogError?: RoutedExecutionInput['onLogError'],
  ): Promise<void> {
    const logErr = onLogError ?? ((msg, meta) => console.error(`[routing-telemetry] ${msg}`, meta ?? {}));
    this.recentTelemetry.push(entry);
    if (this.recentTelemetry.length > 500) {
      this.recentTelemetry.splice(0, this.recentTelemetry.length - 500);
    }
    if (onTelemetry) {
      try {
        await onTelemetry(entry);
      } catch (err) {
        // Non-fatal: NEVER drop a provider response or repeat a provider call due to telemetry failure.
        logErr('onTelemetry callback failed', {
          requestId: entry.requestId,
          correlationId: entry.correlationId,
          error: err instanceof Error ? redactSecrets(err.message) : 'unknown_error',
        });
      }
    }
    // Audit metadata strictly excludes user prompts, API keys, and PII
    try {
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
    } catch (err) {
      // Non-fatal: NEVER drop a successful provider response or repeat a provider call due to audit write failure.
      logErr('Non-critical routing audit write failed', {
        requestId: entry.requestId,
        correlationId: entry.correlationId,
        error: err instanceof Error ? redactSecrets(err.message) : 'unknown_error',
      });
    }
  }

  private async tryStartAttempt(params: {
    hasRequestRecord: boolean;
    requestRecordId: string;
    attemptNumber: number;
    providerCode: string;
    upstreamModelId: string;
    onLogError?: RoutedExecutionInput['onLogError'];
  }): Promise<string | null> {
    if (!params.hasRequestRecord) return null;
    try {
      const attempt = await this.store.createRequestAttempt({
        requestRecordId: params.requestRecordId,
        attemptNumber: params.attemptNumber,
        providerCode: params.providerCode,
        upstreamModelId: params.upstreamModelId,
        completedAt: null,
        outcome: 'IN_FLIGHT',
        providerRequestId: null,
        inputTokens: null,
        outputTokens: null,
        providerCostMinor: null,
        providerCostCurrency: null,
        errorCode: null,
        httpStatus: null,
        latencyMs: null,
      });
      return attempt.id;
    } catch (err) {
      const logErr = params.onLogError ?? ((msg, meta) => console.error(`[routing-attempt] ${msg}`, meta ?? {}));
      logErr('Failed to create IN_FLIGHT request_attempt record', {
        requestRecordId: params.requestRecordId,
        attemptNumber: params.attemptNumber,
        error: err instanceof Error ? redactSecrets(err.message) : 'unknown_error',
      });
      return null;
    }
  }

  private async tryFinishAttempt(
    attemptId: string | null,
    patch: {
      outcome: 'SUCCESS' | 'FAILED' | 'UNCERTAIN' | 'ABORTED';
      providerRequestId: string | null;
      inputTokens: number | null;
      outputTokens: number | null;
      providerCostMinor: bigint | null;
      providerCostCurrency: string | null;
      errorCode: string | null;
      httpStatus: number | null;
      latencyMs: number;
    },
    onLogError?: RoutedExecutionInput['onLogError'],
  ): Promise<void> {
    if (!attemptId) return;
    try {
      await this.store.updateRequestAttempt(attemptId, {
        ...patch,
        completedAt: new Date(),
      });
    } catch (err) {
      const logErr = onLogError ?? ((msg, meta) => console.error(`[routing-attempt] ${msg}`, meta ?? {}));
      logErr('Failed to finalize request_attempt record', {
        attemptId,
        outcome: patch.outcome,
        error: err instanceof Error ? redactSecrets(err.message) : 'unknown_error',
      });
    }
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
   * - Enforces total wall-clock execution deadline across retries & fallback.
   * - Records per-attempt rows in request_attempts when a matching RequestRecord exists.
   * - Classifies provider errors (auth, customer auth, rate limit, server, timeout, network, bad request).
   * - NEVER retries or falls back on customer auth errors or uncertain upstream outcomes!
   * - Falls back strictly to an independent, distinct provider when eligible.
   * - Telemetry/audit bookkeeping failures are logged visibly and NEVER repeat a provider call.
   */
  public async executeWithRoutingAndFallback(
    input: RoutedExecutionInput,
  ): Promise<RoutedExecutionResult> {
    const startedAt = Date.now();
    const totalDeadlineMs = Math.max(100, input.totalDeadlineMs ?? DEFAULT_TOTAL_DEADLINE_MS);
    const deadlineAt = startedAt + totalDeadlineMs;
    const sleepFn = input.sleepFn ?? defaultSleep;
    const boundedMaxRetries = Math.min(Math.max(input.maxRetries ?? 1, 0), MAX_BOUNDED_RETRIES);
    const allowFallback = input.allowCrossProviderFallback !== false;

    const primary = this.resolvePrimaryAdapter(input.preferredProviderCode);
    const primaryModel = input.modelCode ?? primary.defaultModel ?? '';
    if (!primaryModel) {
      throw new AppError(400, 'UPSTREAM_BAD_REQUEST', 'No model ID specified for routing.');
    }

    const existingRecord = await this.store.findRequestRecordById(input.requestId).catch(() => null);
    const hasRequestRecord = existingRecord !== null;

    let attemptCount = 0;
    let lastError = null as ReturnType<typeof classifyProviderError> | null;

    for (let attempt = 0; attempt <= boundedMaxRetries; attempt += 1) {
      if (Date.now() >= deadlineAt) {
        if (!lastError) {
          lastError = classifyProviderError(
            Object.assign(new Error(`Router deadline (${totalDeadlineMs}ms) exceeded before dispatch.`), {
              name: 'TimeoutError',
            }),
            primary.providerCode,
            [],
            { upstreamModelId: primaryModel, dispatched: false },
          );
        }
        break;
      }

      const primaryGate = this.circuitBreaker.beforeRequest(primary.providerCode);
      if (!primaryGate.allowed) {
        lastError = classifyProviderError(
          new Error(
            `Circuit breaker is ${primaryGate.state} for provider "${primary.providerCode}" (retryAfterMs=${primaryGate.retryAfterMs}).`,
          ),
          primary.providerCode,
          [],
          {
            upstreamModelId: primaryModel,
            dispatched: false,
            retryAfterMs: primaryGate.retryAfterMs,
          },
        );
        // Ensure circuit-open synthetic error is explicitly eligible for independent fallback without retrying closed-out primary.
        Object.assign(lastError, {
          code: 'UPSTREAM_UNAVAILABLE',
          retryable: false,
          fallbackEligible: true,
          outcomeUncertain: false,
          dispatched: false,
          httpStatus: 503,
        });
        break;
      }

      attemptCount += 1;
      const attemptStartedAt = Date.now();
      const attemptId = await this.tryStartAttempt({
        hasRequestRecord,
        requestRecordId: input.requestId,
        attemptNumber: attemptCount,
        providerCode: primary.providerCode,
        upstreamModelId: primaryModel,
        onLogError: input.onLogError,
      });

      const deadlineGuard = createDeadlineSignal(deadlineAt, input.signal);
      try {
        const response = await primary.chatComplete({
          requestId: input.requestId,
          correlationId: input.correlationId,
          upstreamModelId: primaryModel,
          messages: input.messages,
          maxOutputTokens: input.maxOutputTokens,
          stream: false,
          signal: deadlineGuard.signal,
        });
        this.circuitBreaker.recordSuccess(primary.providerCode);

        const acqCost = computeAcquisitionCostMinor(
          response.usage.inputTokens,
          response.usage.outputTokens,
          input.providerAcquisitionCosts?.[primary.providerCode],
        );
        await this.tryFinishAttempt(
          attemptId,
          {
            outcome: 'SUCCESS',
            providerRequestId: response.providerRequestIdReported ?? null,
            inputTokens: response.usage.inputTokens,
            outputTokens: response.usage.outputTokens,
            providerCostMinor: acqCost.costMinor,
            providerCostCurrency: acqCost.currency,
            errorCode: null,
            httpStatus: 200,
            latencyMs: Date.now() - attemptStartedAt,
          },
          input.onLogError,
        );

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
        await this.recordTelemetry(telemetry, input.actorUserId ?? null, input.onTelemetry, input.onLogError);

        return {
          response,
          providerCode: primary.providerCode,
          fallbackUsed: false,
          fallbackFromProvider: null,
          attemptCount,
          telemetry,
        };
      } catch (err) {
        lastError = classifyProviderError(err, primary.providerCode, [], {
          upstreamModelId: primaryModel,
        });
        this.circuitBreaker.recordFailure(primary.providerCode, lastError, {
          threshold: input.circuitBreakerThreshold,
          isTrial: primaryGate.isTrial,
        });
        const attemptOutcome = lastError.outcomeUncertain
          ? 'UNCERTAIN'
          : lastError.dispatched === false && deadlineGuard.expired()
            ? 'ABORTED'
            : 'FAILED';
        await this.tryFinishAttempt(
          attemptId,
          {
            outcome: attemptOutcome,
            providerRequestId: lastError.providerRequestId ?? null,
            inputTokens: null,
            outputTokens: null,
            providerCostMinor: null,
            providerCostCurrency: null,
            errorCode: lastError.code,
            httpStatus: lastError.httpStatus,
            latencyMs: Date.now() - attemptStartedAt,
          },
          input.onLogError,
        );

        // STRICT Phase 1 Rules: NEVER retry customer auth errors, uncertain outcomes, or non-retryable errors.
        if (
          lastError.isCustomerAuth ||
          lastError.outcomeUncertain ||
          !lastError.retryable ||
          attempt >= boundedMaxRetries
        ) {
          break;
        }

        const remainingMs = deadlineAt - Date.now();
        if (remainingMs <= 0) break;

        const baseBackoffMs = Math.min(50 * (attempt + 1), 500);
        const waitMs =
          lastError.retryAfterMs !== null ? lastError.retryAfterMs : baseBackoffMs;
        if (waitMs >= remainingMs) {
          // Do not sleep past total deadline; evaluate fallback (if eligible) or exit cleanly.
          break;
        }
        await sleepFn(waitMs);
      } finally {
        deadlineGuard.cleanup();
      }
    }

    const primaryErr = lastError!;
    const canEvaluateFallback =
      allowFallback &&
      !primaryErr.isCustomerAuth &&
      !primaryErr.outcomeUncertain &&
      primaryErr.fallbackEligible &&
      Date.now() < deadlineAt;

    const fallbackAdapter = canEvaluateFallback
      ? this.resolveDistinctFallbackAdapter(primary.providerCode, input.fallbackProviderCode)
      : null;

    if (!fallbackAdapter) {
      const explicitCode: NormalizedProviderErrorCode =
        canEvaluateFallback && !input.fallbackProviderCode
          ? 'FALLBACK_NOT_CONFIGURED'
          : primaryErr.code;

      const telemetry: RouterExecutionTelemetry = {
        requestId: input.requestId,
        correlationId: input.correlationId,
        providerCode: primary.providerCode,
        modelCode: primaryModel,
        upstreamModelId: primaryErr.upstreamModelId ?? null,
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
      await this.recordTelemetry(telemetry, input.actorUserId ?? null, input.onTelemetry, input.onLogError);

      const safeReason = redactSecrets(primaryErr.message);
      const isSelfFallbackAttempt =
        input.fallbackProviderCode !== undefined &&
        input.fallbackProviderCode === primary.providerCode;
      const appCode =
        isSelfFallbackAttempt ||
        (canEvaluateFallback && !input.fallbackProviderCode && explicitCode === 'FALLBACK_NOT_CONFIGURED')
          ? 'FALLBACK_NOT_CONFIGURED'
          : primaryErr.code === 'UPSTREAM_NETWORK_UNCERTAIN'
            ? 'UPSTREAM_NETWORK_ERROR'
            : primaryErr.code;

      const message = primaryErr.outcomeUncertain
        ? `Primary provider "${primary.providerCode}" ended with uncertain outcome (${primaryErr.code}: ${safeReason}). Automatic retry and fallback were halted to prevent duplicate billing or side effects.`
        : isSelfFallbackAttempt
          ? `Primary provider "${primary.providerCode}" failed (${primaryErr.code}) and self-fallback to the same provider is forbidden.`
          : !primaryErr.fallbackEligible || primaryErr.isCustomerAuth
            ? `Primary provider "${primary.providerCode}" failed (${primaryErr.code}: ${safeReason}). Fallback is not permitted for this error class.`
            : Date.now() >= deadlineAt
              ? `Primary provider "${primary.providerCode}" failed (${primaryErr.code}: ${safeReason}) and total router deadline (${totalDeadlineMs}ms) was exceeded.`
              : `Primary provider "${primary.providerCode}" failed (${primaryErr.code}: ${safeReason}) and no independent fallback provider is configured.`;

      throw new AppError(
        mapNormalizedCodeToHttpStatus(appCode === 'FALLBACK_NOT_CONFIGURED' ? primaryErr.code : appCode),
        mapNormalizedCodeToErrorCode(appCode),
        message,
        {
          primaryProviderCode: primary.providerCode,
          primaryErrorCode: primaryErr.code,
          retryable: primaryErr.retryable,
          fallbackEligible: primaryErr.fallbackEligible,
          outcomeUncertain: primaryErr.outcomeUncertain,
          isCustomerAuth: primaryErr.isCustomerAuth,
          attemptCount,
          fallbackConfigured: false,
        },
      );
    }

    // Attempt distinct independent fallback provider (single bounded call within remaining deadline)
    const fallbackModel = input.fallbackModelCode ?? fallbackAdapter.defaultModel ?? primaryModel;
    if (!adapterSupportsModel(fallbackAdapter, fallbackModel)) {
      const telemetry: RouterExecutionTelemetry = {
        requestId: input.requestId,
        correlationId: input.correlationId,
        providerCode: primary.providerCode,
        modelCode: primaryModel,
        upstreamModelId: primaryErr.upstreamModelId ?? null,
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
        errorCode: 'UPSTREAM_BAD_REQUEST',
        succeeded: false,
        recordedAt: new Date().toISOString(),
      };
      await this.recordTelemetry(telemetry, input.actorUserId ?? null, input.onTelemetry, input.onLogError);
      throw new AppError(
        400,
        'UPSTREAM_BAD_REQUEST',
        `Fallback provider "${fallbackAdapter.providerCode}" does not support model "${fallbackModel}".`,
        {
          primaryProviderCode: primary.providerCode,
          fallbackProviderCode: fallbackAdapter.providerCode,
          fallbackModelCode: fallbackModel,
          attemptCount,
          fallbackConfigured: false,
        },
      );
    }
    const fallbackGate = this.circuitBreaker.beforeRequest(fallbackAdapter.providerCode);
    if (!fallbackGate.allowed) {
      throw new AppError(
        503,
        'UPSTREAM_UNAVAILABLE',
        `Primary provider "${primary.providerCode}" failed (${primaryErr.code}) and fallback "${fallbackAdapter.providerCode}" circuit breaker is ${fallbackGate.state}.`,
        {
          primaryProviderCode: primary.providerCode,
          primaryErrorCode: primaryErr.code,
          fallbackProviderCode: fallbackAdapter.providerCode,
          fallbackCircuitState: fallbackGate.state,
          attemptCount,
          outcomeUncertain: primaryErr.outcomeUncertain,
        },
      );
    }
    attemptCount += 1;
    const fallbackStartedAt = Date.now();
    const fallbackAttemptId = await this.tryStartAttempt({
      hasRequestRecord,
      requestRecordId: input.requestId,
      attemptNumber: attemptCount,
      providerCode: fallbackAdapter.providerCode,
      upstreamModelId: fallbackModel,
      onLogError: input.onLogError,
    });
    const fallbackDeadline = createDeadlineSignal(deadlineAt, input.signal);

    try {
      const response = await fallbackAdapter.chatComplete({
        requestId: input.requestId,
        correlationId: input.correlationId,
        upstreamModelId: fallbackModel,
        messages: input.messages,
        maxOutputTokens: input.maxOutputTokens,
        stream: false,
        signal: fallbackDeadline.signal,
      });
      this.circuitBreaker.recordSuccess(fallbackAdapter.providerCode);

      const acqCost = computeAcquisitionCostMinor(
        response.usage.inputTokens,
        response.usage.outputTokens,
        input.providerAcquisitionCosts?.[fallbackAdapter.providerCode],
      );
      await this.tryFinishAttempt(
        fallbackAttemptId,
        {
          outcome: 'SUCCESS',
          providerRequestId: response.providerRequestIdReported ?? null,
          inputTokens: response.usage.inputTokens,
          outputTokens: response.usage.outputTokens,
          providerCostMinor: acqCost.costMinor,
          providerCostCurrency: acqCost.currency,
          errorCode: null,
          httpStatus: 200,
          latencyMs: Date.now() - fallbackStartedAt,
        },
        input.onLogError,
      );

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
      await this.recordTelemetry(telemetry, input.actorUserId ?? null, input.onTelemetry, input.onLogError);

      return {
        response,
        providerCode: fallbackAdapter.providerCode,
        fallbackUsed: true,
        fallbackFromProvider: primary.providerCode,
        attemptCount,
        telemetry,
      };
    } catch (fallbackRawErr) {
      const fallbackErr = classifyProviderError(fallbackRawErr, fallbackAdapter.providerCode, [], {
        upstreamModelId: fallbackModel,
      });
      this.circuitBreaker.recordFailure(fallbackAdapter.providerCode, fallbackErr, {
        threshold: input.circuitBreakerThreshold,
        isTrial: fallbackGate.isTrial,
      });
      await this.tryFinishAttempt(
        fallbackAttemptId,
        {
          outcome: fallbackErr.outcomeUncertain ? 'UNCERTAIN' : 'FAILED',
          providerRequestId: fallbackErr.providerRequestId ?? null,
          inputTokens: null,
          outputTokens: null,
          providerCostMinor: null,
          providerCostCurrency: null,
          errorCode: fallbackErr.code,
          httpStatus: fallbackErr.httpStatus,
          latencyMs: Date.now() - fallbackStartedAt,
        },
        input.onLogError,
      );

      const telemetry: RouterExecutionTelemetry = {
        requestId: input.requestId,
        correlationId: input.correlationId,
        providerCode: fallbackAdapter.providerCode,
        modelCode: fallbackModel,
        upstreamModelId: fallbackErr.upstreamModelId ?? null,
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
      await this.recordTelemetry(telemetry, input.actorUserId ?? null, input.onTelemetry, input.onLogError);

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
    } finally {
      fallbackDeadline.cleanup();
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

    const { model, pricing } = await this.models.resolveModelAndPricing({
      modelCode: input.modelCode,
      profile: input.profile,
      requiresVision: input.requiresVision,
    });

    const wallet = await this.store.findWalletByUserId(input.userId, pricing.currency);
    if (!wallet) throw new AppError(404, 'NOT_FOUND', 'User wallet not found.');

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
        currency: pricing.currency,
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
      code: DEFAULT_ROUTING_POLICY.code,
      strategy: DEFAULT_ROUTING_POLICY.strategy,
      primaryModelCode: DEFAULT_ROUTING_POLICY.primaryModelCode,
      fallbackModelCodes: [...DEFAULT_ROUTING_POLICY.fallbackModelCodes],
      providerPriority: [...DEFAULT_ROUTING_POLICY.providerPriority],
      timeoutMs: DEFAULT_ROUTING_POLICY.timeoutMs,
      maxRetries: DEFAULT_ROUTING_POLICY.maxRetries,
      circuitBreakerThreshold: DEFAULT_ROUTING_POLICY.circuitBreakerThreshold,
      allowCrossProviderFallback: DEFAULT_ROUTING_POLICY.allowCrossProviderFallback,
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

  /**
   * Resolves route eligibility strictly fail-closed:
   * Only routes in model_routes with enabled=true, executable=true,
   * commerciallyApprovedAt!=null, and a ready adapter supporting upstreamModelId are dispatchable.
   */
  public async resolveRouteEligibilityForModel(
    modelId: string,
    modelCode: string,
  ): Promise<{
    approvedRoutes: Array<{
      providerCode: string;
      upstreamModelId: string;
      priority: number;
      providerInputCost: bigint | null;
      providerOutputCost: bigint | null;
      providerCostCurrency: string | null;
      commerciallyApproved: boolean;
    }>;
    hasReadyUnapprovedRoute: boolean;
  }> {
    const dbRoutes = await this.store.listRoutesByModelId(modelId);
    const approvedRoutes = [];
    let hasReadyUnapprovedRoute = false;

    if (dbRoutes.length > 0) {
      for (const route of dbRoutes) {
        if (!route.enabled) continue;
        const adapter = this.providers.getReadyAdapter(route.providerCode);
        if (!adapter) continue;
        if (!adapterSupportsModel(adapter, route.upstreamModelId)) continue;
        if (!route.executable || route.commerciallyApprovedAt === null) {
          hasReadyUnapprovedRoute = true;
          continue;
        }
        approvedRoutes.push({
          providerCode: route.providerCode,
          upstreamModelId: route.upstreamModelId,
          priority: route.priority,
          providerInputCost: route.providerInputCost,
          providerOutputCost: route.providerOutputCost,
          providerCostCurrency: route.providerCostCurrency,
          commerciallyApproved: true,
        });
      }
      return { approvedRoutes, hasReadyUnapprovedRoute };
    }

    // Fail closed when no explicit model_routes rows exist: never dispatch unapproved routes implicitly.
    const hasReadyAdapter = this.providers
      .listReadyAdapters()
      .some((adapter) => adapterSupportsModel(adapter, modelCode));
    return { approvedRoutes: [], hasReadyUnapprovedRoute: hasReadyAdapter };
  }

  /**
   * Resolves ordered commercially approved executable routes from model_routes,
   * verifying each route has a ready adapter that explicitly supports the upstream model ID.
   */
  public async resolveExecutableRoutesForModel(
    modelId: string,
    modelCode: string,
  ): Promise<
    Array<{
      providerCode: string;
      upstreamModelId: string;
      priority: number;
      providerInputCost: bigint | null;
      providerOutputCost: bigint | null;
      providerCostCurrency: string | null;
      commerciallyApproved: boolean;
    }>
  > {
    const { approvedRoutes } = await this.resolveRouteEligibilityForModel(modelId, modelCode);
    return approvedRoutes;
  }

  /**
   * Returns non-secret route availability metrics across all configured model_routes.
   * Excludes internal provider costs and credentials.
   */
  public async getRouteAvailability(): Promise<{
    totalRoutes: number;
    enabledRoutes: number;
    executableRoutes: number;
    approvedRoutes: number;
    byProvider: Array<{
      providerCode: string;
      totalRoutes: number;
      enabledRoutes: number;
      executableRoutes: number;
      approvedRoutes: number;
    }>;
  }> {
    const routes = await this.store.listModelRoutes();
    const byProviderMap = new Map<
      string,
      {
        providerCode: string;
        totalRoutes: number;
        enabledRoutes: number;
        executableRoutes: number;
        approvedRoutes: number;
      }
    >();
    let enabledRoutes = 0;
    let executableRoutes = 0;
    let approvedRoutes = 0;

    for (const r of routes) {
      let bucket = byProviderMap.get(r.providerCode);
      if (!bucket) {
        bucket = {
          providerCode: r.providerCode,
          totalRoutes: 0,
          enabledRoutes: 0,
          executableRoutes: 0,
          approvedRoutes: 0,
        };
        byProviderMap.set(r.providerCode, bucket);
      }
      bucket.totalRoutes += 1;
      if (r.enabled) {
        enabledRoutes += 1;
        bucket.enabledRoutes += 1;
      }
      if (r.executable) {
        executableRoutes += 1;
        bucket.executableRoutes += 1;
      }
      if (r.enabled && r.executable && r.commerciallyApprovedAt !== null) {
        approvedRoutes += 1;
        bucket.approvedRoutes += 1;
      }
    }

    return {
      totalRoutes: routes.length,
      enabledRoutes,
      executableRoutes,
      approvedRoutes,
      byProvider: [...byProviderMap.values()].sort((a, b) =>
        a.providerCode.localeCompare(b.providerCode),
      ),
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
  // Non-secret provider configuration, readiness, route availability & circuit status endpoint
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
      const routeAvailability = await orchestrator.getRouteAvailability();
      return {
        readyCount: readyProviders.length,
        providers: statuses,
        readyAdapters: readyProviders,
        routeAvailability,
        circuitStates: orchestrator.getCircuitStates(),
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
      if (data.stream === true) {
        throw new AppError(
          501,
          'PROVIDER_NOT_CONNECTED',
          'Streaming SSE responses are not enabled on /api/v1/chat. Retry with stream=false.',
          { streamRequested: true },
        );
      }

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

      const headerIdemKey =
        typeof req.headers['idempotency-key'] === 'string'
          ? req.headers['idempotency-key'].trim()
          : undefined;
      const providedIdemKey = headerIdemKey || data.idempotencyKey;

      // Require Idempotency-Key for API-key authenticated requests to guarantee duplicate-dispatch safety.
      if (req.auth?.authType === 'api_key' && !providedIdemKey) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Idempotency-Key header (or idempotencyKey field) is required for API-key authenticated requests.',
        );
      }

      // Resolve eligible provider routes strictly fail-closed from DB model_routes + commercial approval + adapter capability check.
      const { approvedRoutes: routes, hasReadyUnapprovedRoute } =
        await orchestrator.resolveRouteEligibilityForModel(model.id, model.code);
      const primaryRoute = routes[0];
      if (!primaryRoute) {
        if (hasReadyUnapprovedRoute) {
          throw new AppError(
            403,
            'PROVIDER_NOT_APPROVED',
            `Model "${model.code}" has a connected provider adapter, but no route is commercially approved and enabled for execution.`,
            { modelCode: model.code },
          );
        }
        throw new AppError(
          503,
          'PROVIDER_NOT_CONNECTED',
          `No ready provider route supports model "${model.code}".`,
          { modelCode: model.code },
        );
      }
      const fallbackRoute = routes.find((r) => r.providerCode !== primaryRoute.providerCode);

      const idemKey = providedIdemKey ?? crypto.randomUUID();
      const { request, replayed } = await orchestrator.createAndReserveRequest({
        userId: req.auth!.userId,
        apiKeyId: req.auth!.apiKeyId ?? null,
        channel: req.auth?.authType === 'api_key' ? 'DEVELOPER_API' : 'CHAT',
        idempotencyKey: idemKey,
        correlationId: req.correlationId,
        profile: data.profile,
        modelCode: data.modelCode ?? model.code,
        estimatedInputTokens,
        maxOutputTokens: data.maxOutputTokens,
        requiresVision: imageCount > 0,
      });

      // Single-flight duplicate-dispatch protection: NEVER dispatch a second time for ANY replayed idempotency key (including FUNDS_RESERVED races).
      if (replayed) {
        return reply.status(409).send({
          error: {
            code: 'IDEMPOTENCY_CONFLICT',
            message: `Request for this idempotency key is already in state "${request.state}" and will not be dispatched again.`,
            requestId: request.id,
            state: request.state,
            correlationId: req.correlationId,
          },
        });
      }

      await orchestrator.transitionRequestState(request.id, 'PROVIDER_SUBMITTED');

      let providerResult: RoutedExecutionResult | null = null;
      try {
        providerResult = await orchestrator.executeWithRoutingAndFallback({
          requestId: request.id,
          correlationId: req.correlationId,
          actorUserId: req.auth!.userId,
          messages: data.messages.map((m) => ({
            role: m.role,
            content: [{ type: 'text', text: m.text }],
          })),
          maxOutputTokens: data.maxOutputTokens,
          modelCode: data.modelCode ?? model.code,
          preferredProviderCode: primaryRoute.providerCode,
          fallbackProviderCode: fallbackRoute?.providerCode,
          fallbackModelCode: fallbackRoute?.upstreamModelId,
          allowCrossProviderFallback: policy.allowCrossProviderFallback && Boolean(fallbackRoute),
          maxRetries: policy.maxRetries,
          totalDeadlineMs: policy.timeoutMs,
          circuitBreakerThreshold: policy.circuitBreakerThreshold,
          providerAcquisitionCosts: Object.fromEntries(
            routes.map((r) => [
              r.providerCode,
              {
                inputCostPer1MMinor: r.providerInputCost,
                outputCostPer1MMinor: r.providerOutputCost,
                currency: r.providerCostCurrency,
              },
            ]),
          ),
          pricing: {
            inputPricePer1MMinor: pricing.inputPricePer1MMinor,
            outputPricePer1MMinor: pricing.outputPricePer1MMinor,
            overheadPerReqMinor: pricing.overheadPerReqMinor,
            currency: pricing.currency,
          },
        });
      } catch (err) {
        const isUncertain =
          err instanceof AppError && err.details?.outcomeUncertain === true;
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

      // Provider call SUCCEEDED. From this point onward, NEVER release reservation or repeat the provider call!
      // Preserve and return the successful provider response even if internal bookkeeping/settlement fails.
      let financialState: 'SETTLED' | 'RECONCILIATION_REQUIRED' = 'SETTLED';
      try {
        await orchestrator.transitionRequestState(request.id, 'COMPLETED', {
          providerRequestId: providerResult.response.providerRequestIdReported ?? undefined,
        });

        if (providerResult.telemetry.estimatedCostMinor !== null) {
          await orchestrator.getLedgerService().settleRequest(
            {
              requestRecordId: request.id,
              actualCostMinor: providerResult.telemetry.estimatedCostMinor,
              idempotencyKey: `settle:${idemKey}`,
              reason: `Settled via ${providerResult.providerCode}`,
              usage: {
                inputTokens: providerResult.response.usage.inputTokens,
                outputTokens: providerResult.response.usage.outputTokens,
                totalTokens: providerResult.response.usage.totalTokens,
                ttftMs: providerResult.response.ttftMs,
                totalLatencyMs: providerResult.response.totalLatencyMs,
                meteringStatus: providerResult.response.usage.meteringStatus,
              },
            },
            {
              actorUserId: req.auth!.userId,
              correlationId: req.correlationId,
            },
          );
        } else {
          financialState = 'RECONCILIATION_REQUIRED';
          await orchestrator.markProviderOutcomeUnknown(
            request.id,
            'Provider succeeded but pricing is missing; held for manual reconciliation.',
            { actorUserId: req.auth!.userId, correlationId: req.correlationId },
          );
        }
      } catch (settlementErr) {
        financialState = 'RECONCILIATION_REQUIRED';
        req.log.error(
          {
            requestId: request.id,
            correlationId: req.correlationId,
            error: settlementErr instanceof Error ? redactSecrets(settlementErr.message) : 'settlement_error',
          },
          'Provider succeeded but settlement/bookkeeping failed; marking for reconciliation without dropping response',
        );
        await orchestrator
          .markProviderOutcomeUnknown(
            request.id,
            `Provider succeeded but internal settlement failed: ${settlementErr instanceof Error ? redactSecrets(settlementErr.message) : 'unknown'}`,
            { actorUserId: req.auth!.userId, correlationId: req.correlationId },
          )
          .catch(() => {
            // Keep response intact even if reconciliation transition fails.
          });
      }

      return reply.status(200).send({
        requestId: request.id,
        providerCode: providerResult.providerCode,
        modelCode: providerResult.response.upstreamModelId,
        fallbackUsed: providerResult.fallbackUsed,
        fallbackFromProvider: providerResult.fallbackFromProvider,
        attemptCount: providerResult.attemptCount,
        outputText: providerResult.response.outputText,
        finishReason: providerResult.response.finishReason,
        usage: providerResult.response.usage,
        latencyMs: providerResult.telemetry.latencyMs,
        costStatus: providerResult.telemetry.costStatus,
        financialState,
        estimatedCostMinor:
          providerResult.telemetry.estimatedCostMinor !== null
            ? providerResult.telemetry.estimatedCostMinor.toString()
            : null,
        currency: request.currency,
        correlationId: req.correlationId,
      });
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
              'Upstream AI provider adapters are not configured in this environment. Both comparison candidates were validated and cost-estimated without debiting your wallet.',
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
