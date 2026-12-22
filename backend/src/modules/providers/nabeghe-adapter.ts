import crypto from 'node:crypto';
import { AppError } from '../configuration/errors.js';
import type { MeteringStatus } from '../database/types.js';
import {
  NormalizedProviderErrorInstance,
  classifyProviderError,
  isPlaceholderSecret,
  parseRetryAfterMs,
  redactSecrets,
  type ChatCompletionRequest,
  type ChatCompletionResponse,
  type ProviderAdapter,
  type ProviderConfigStatus,
  type ProviderHealthReport,
  type ProviderMessage,
  type ProviderUsageMetadata,
  type StreamingChatChunk,
} from './contracts.js';

export interface NabegheAdapterOptions {
  apiKey: string;
  baseUrl?: string;
  defaultModel?: string;
  supportedModelMap?: Readonly<Record<string, string>>;
  timeoutMs?: number;
  enabled?: boolean;
  supportsVision?: boolean;
  supportsStreaming?: boolean;
  requireHttps?: boolean;
  fetchImpl?: typeof fetch;
}

export interface NabegheConfigValidationInput {
  enabled?: boolean;
  apiKey?: string | undefined;
  baseUrl?: string | undefined;
  defaultModel?: string | undefined;
  requireHttps?: boolean;
}

export interface NabegheQuoteRequest {
  modality: 'text' | 'image' | 'video' | 'voice';
  modelId: string;
  promptLength?: number;
  dimension?: string;
  durationSeconds?: number;
}

export interface NabegheQuoteResponse {
  modelId: string;
  /** Exact Rial integer string, or null when unverified/unavailable (never fabricated as 0). */
  estimatedCostRial: string | null;
  /** Floor Toman integer string (rial / 10), or null when unverified/unavailable. */
  estimatedCostToman: string | null;
  currency: 'IRR' | 'IRR_TOMAN';
  costStatus: 'QUOTED' | 'UNKNOWN';
  available: boolean;
  validForSeconds: number | null;
  reason?: string;
}

function validateNabegheBaseUrl(
  rawUrl: string | undefined,
  requireHttps: boolean,
): { valid: boolean; normalizedUrl: string | null; issue: string | null } {
  const trimmed = (rawUrl?.trim() || 'https://nabegheapi.ir/v1').replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalizedUrl: null, issue: 'NABEGHE_BASE_URL is not a valid URL.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, normalizedUrl: null, issue: 'NABEGHE_BASE_URL must not embed credentials.' };
  }
  if (requireHttps && parsed.protocol !== 'https:') {
    return { valid: false, normalizedUrl: null, issue: 'NABEGHE_BASE_URL must use HTTPS in production.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, normalizedUrl: null, issue: 'NABEGHE_BASE_URL must use http:// or https://.' };
  }
  return { valid: true, normalizedUrl: parsed.toString().replace(/\/+$/, ''), issue: null };
}

export function getNabegheConfigStatus(input: NabegheConfigValidationInput): ProviderConfigStatus {
  const enabled = Boolean(input.enabled);
  const missingFields: string[] = [];
  const issues: string[] = [];
  const urlCheck = validateNabegheBaseUrl(input.baseUrl, Boolean(input.requireHttps));
  const rawKey = input.apiKey?.trim();
  const hasRealKey = Boolean(rawKey && !isPlaceholderSecret(rawKey));

  if (!rawKey) {
    missingFields.push('NABEGHE_API_KEY');
  } else if (!hasRealKey) {
    issues.push('NABEGHE_API_KEY is a placeholder or too short.');
  }

  if (!urlCheck.valid && urlCheck.issue) {
    issues.push(urlCheck.issue);
  }

  const configured = hasRealKey && urlCheck.valid;
  const ready = enabled && configured && missingFields.length === 0 && issues.length === 0;

  return {
    providerCode: 'nabeghe',
    displayName: 'Nabeghe API (Iranian Gateway)',
    providerType: 'openai-compatible',
    enabled,
    configured,
    ready,
    defaultModel: input.defaultModel?.trim() || 'gpt-4o-mini',
    hasBaseUrl: urlCheck.valid,
    missingFields,
    issues,
  };
}

/**
 * Independent Nabeghe API Gateway adapter behind AIinALL's central Smart Router.
 * Status: CODE_ONLY until verified live credentials are supplied in NABEGHE_API_KEY.
 * Preserves exact `_nabeghe.cost_rial` metadata without coercing unknown costs to zero.
 */
export class NabegheProviderAdapter implements ProviderAdapter {
  public readonly providerCode = 'nabeghe';
  public readonly displayName = 'Nabeghe API (Iranian Gateway)';
  public readonly enabled: boolean;
  public readonly ready: boolean;
  public readonly defaultModel: string;
  public readonly supportsVision: boolean;
  public readonly supportsStreaming: boolean;
  public readonly supportedModelMap: Readonly<Record<string, string>>;

  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: NabegheAdapterOptions) {
    const urlCheck = validateNabegheBaseUrl(options.baseUrl, Boolean(options.requireHttps));
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      throw new AppError(400, 'VALIDATION_ERROR', urlCheck.issue ?? 'Invalid Nabeghe baseUrl.');
    }
    this.apiKey = options.apiKey.trim();
    this.baseUrl = urlCheck.normalizedUrl;
    this.defaultModel = (options.defaultModel?.trim() || 'gpt-4o-mini');
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.enabled = options.enabled ?? true;
    this.ready = this.enabled && !isPlaceholderSecret(this.apiKey);
    this.supportsVision = options.supportsVision ?? false;
    this.supportsStreaming = options.supportsStreaming ?? true;
    this.supportedModelMap = options.supportedModelMap ?? {
      'nabeghe/gpt-4o-mini': 'gpt-4o-mini',
      'gpt-4o-mini': 'gpt-4o-mini',
      'nabeghe/auto': 'auto',
    };
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  public listSupportedModels(): readonly string[] {
    return Object.keys(this.supportedModelMap);
  }

  public supportsModel(modelId: string): boolean {
    if (!modelId) return false;
    if (modelId in this.supportedModelMap) return true;
    if (Object.values(this.supportedModelMap).includes(modelId)) return true;
    return modelId.startsWith('nabeghe/') || modelId === this.defaultModel;
  }

  private resolveUpstreamModel(modelId: string): string {
    return this.supportedModelMap[modelId] ?? (modelId.startsWith('nabeghe/') ? modelId.slice('nabeghe/'.length) : modelId || this.defaultModel);
  }

  private assertUsable(): void {
    if (!this.enabled || !this.ready) {
      throw new NormalizedProviderErrorInstance({
        code: 'PROVIDER_NOT_CONNECTED',
        retryable: false,
        fallbackEligible: true,
        outcomeUncertain: false,
        isCustomerAuth: false,
        dispatched: false,
        httpStatus: 501,
        message: 'Nabeghe API provider is disabled or missing valid NABEGHE_API_KEY.',
        providerCode: this.providerCode,
        upstreamModelId: null,
        providerRequestId: null,
        retryAfterMs: null,
      });
    }
  }

  public async chatComplete(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    this.assertUsable();
    const upstreamModel = this.resolveUpstreamModel(request.upstreamModelId);
    const startMs = Date.now();
    const url = `${this.baseUrl}/chat/completions`;
    const body = {
      model: upstreamModel,
      messages: this.formatMessages(request.messages),
      max_tokens: request.maxOutputTokens,
      stream: false,
    };

    let response: Response;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const signal = request.signal ? combineAbortSignals([request.signal, controller.signal]) : controller.signal;

    try {
      response = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
          'X-Caller-Platform': 'AIinALL',
          'X-Correlation-Id': request.correlationId,
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      throw classifyProviderError(err, this.providerCode, [this.apiKey], {
        upstreamModelId: upstreamModel,
        dispatched: true,
      });
    } finally {
      clearTimeout(timer);
    }

    const totalLatencyMs = Date.now() - startMs;
    const reportedId = response.headers.get('x-request-id') ?? response.headers.get('request-id') ?? null;

    if (!response.ok) {
      const errorText = await safeReadText(response);
      throw this.createHttpError(
        response.status,
        errorText,
        upstreamModel,
        reportedId,
        parseRetryAfterMs(response.headers.get('retry-after')),
      );
    }

    let json: Record<string, any>;
    try {
      json = (await response.json()) as Record<string, any>;
    } catch {
      throw new NormalizedProviderErrorInstance({
        code: 'UPSTREAM_NETWORK_UNCERTAIN',
        retryable: false,
        fallbackEligible: false,
        outcomeUncertain: true,
        isCustomerAuth: false,
        dispatched: true,
        httpStatus: 502,
        message: 'Nabeghe returned malformed JSON after dispatch; outcome preserved for reconciliation.',
        providerCode: this.providerCode,
        upstreamModelId: upstreamModel,
        providerRequestId: reportedId,
        retryAfterMs: null,
      });
    }

    const choice = Array.isArray(json.choices) ? json.choices[0] : undefined;
    const outputText = typeof choice?.message?.content === 'string' ? choice.message.content : '';
    const resolvedModel =
      typeof json.usage?._nabeghe?.resolved_model === 'string'
        ? json.usage._nabeghe.resolved_model
        : typeof json.model === 'string'
          ? json.model
          : upstreamModel;

    return {
      providerRequestId: reportedId ?? `nabeghe-${crypto.randomUUID()}`,
      providerRequestIdReported: reportedId,
      upstreamModelId: resolvedModel,
      outputText,
      finishReason: mapFinishReason(choice?.finish_reason),
      usage: extractNabegheUsage(json.usage, response.headers),
      ttftMs: totalLatencyMs,
      totalLatencyMs,
    };
  }

  public async *chatStream(request: ChatCompletionRequest): AsyncIterable<StreamingChatChunk> {
    this.assertUsable();
    const upstreamModel = this.resolveUpstreamModel(request.upstreamModelId);
    const url = `${this.baseUrl}/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const signal = request.signal ? combineAbortSignals([request.signal, controller.signal]) : controller.signal;

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
          'X-Caller-Platform': 'AIinALL',
          'X-Correlation-Id': request.correlationId,
        },
        body: JSON.stringify({
          model: upstreamModel,
          messages: this.formatMessages(request.messages),
          max_tokens: request.maxOutputTokens,
          stream: true,
        }),
        signal,
      });
    } catch (err) {
      clearTimeout(timer);
      throw classifyProviderError(err, this.providerCode, [this.apiKey], {
        upstreamModelId: upstreamModel,
        dispatched: true,
      });
    }

    const reportedId = response.headers.get('x-request-id') ?? response.headers.get('request-id') ?? null;
    if (!response.ok) {
      clearTimeout(timer);
      const errorText = await safeReadText(response);
      throw this.createHttpError(
        response.status,
        errorText,
        upstreamModel,
        reportedId,
        parseRetryAfterMs(response.headers.get('retry-after')),
      );
    }

    if (!response.body) {
      clearTimeout(timer);
      throw new NormalizedProviderErrorInstance({
        code: 'UPSTREAM_NETWORK_UNCERTAIN',
        retryable: false,
        fallbackEligible: false,
        outcomeUncertain: true,
        isCustomerAuth: false,
        dispatched: true,
        httpStatus: 502,
        message: 'Nabeghe returned empty streaming body.',
        providerCode: this.providerCode,
        upstreamModelId: upstreamModel,
        providerRequestId: reportedId,
        retryAfterMs: null,
      });
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let completed = false;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || line.startsWith(':')) continue;
          if (!line.startsWith('data:')) continue;
          const dataStr = line.slice(5).trim();
          if (dataStr === '[DONE]') {
            completed = true;
            yield {
              eventType: 'completed',
              providerRequestId: reportedId ?? undefined,
              finishReason: 'stop',
            };
            return;
          }
          try {
            const parsed = JSON.parse(dataStr) as Record<string, any>;
            const delta = parsed.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta.length > 0) {
              yield { eventType: 'delta', textDelta: delta };
            }
            if (parsed.usage) {
              yield {
                eventType: 'usage',
                usage: extractNabegheUsage(parsed.usage, response.headers),
              };
            }
          } catch {
            // Skip malformed SSE event line cleanly
          }
        }
      }
      if (!completed) {
        yield {
          eventType: 'completed',
          providerRequestId: reportedId ?? undefined,
          finishReason: 'unknown',
        };
      }
    } catch (err) {
      throw classifyProviderError(err, this.providerCode, [this.apiKey], {
        upstreamModelId: upstreamModel,
        providerRequestId: reportedId,
        dispatched: true,
      });
    } finally {
      clearTimeout(timer);
      reader.releaseLock();
    }
  }

  public async getQuote(request: NabegheQuoteRequest): Promise<NabegheQuoteResponse> {
    this.assertUsable();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      const response = await this.fetchImpl(`${this.baseUrl}/quote`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(request),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!response.ok) {
        return {
          modelId: request.modelId,
          estimatedCostRial: null,
          estimatedCostToman: null,
          currency: 'IRR_TOMAN',
          costStatus: 'UNKNOWN',
          available: false,
          validForSeconds: null,
          reason: `Quote endpoint returned HTTP ${response.status}`,
        };
      }

      const json = (await response.json()) as Record<string, any>;
      const rial = parsePositiveIntegerString(json.cost_rial);
      if (rial === null) {
        return {
          modelId: request.modelId,
          estimatedCostRial: null,
          estimatedCostToman: null,
          currency: 'IRR_TOMAN',
          costStatus: 'UNKNOWN',
          available: Boolean(json.available ?? false),
          validForSeconds: null,
          reason: 'Quote response did not include a valid integer cost_rial.',
        };
      }

      return {
        modelId: request.modelId,
        estimatedCostRial: rial.toString(),
        estimatedCostToman: (rial / 10n).toString(),
        currency: 'IRR_TOMAN',
        costStatus: 'QUOTED',
        available: Boolean(json.available ?? true),
        validForSeconds: typeof json.valid_for_seconds === 'number' ? json.valid_for_seconds : 300,
      };
    } catch {
      // Never invent a 0-Rial quote when the quote endpoint fails
      return {
        modelId: request.modelId,
        estimatedCostRial: null,
        estimatedCostToman: null,
        currency: 'IRR_TOMAN',
        costStatus: 'UNKNOWN',
        available: false,
        validForSeconds: null,
        reason: 'Quote endpoint unreachable; cost remains UNKNOWN.',
      };
    }
  }

  public async healthCheck(): Promise<ProviderHealthReport> {
    if (!this.enabled || !this.ready) {
      return {
        providerCode: this.providerCode,
        status: 'UNCONFIGURED',
        checkedAt: new Date().toISOString(),
        latencyMs: null,
        message: 'Nabeghe API credentials are not configured (NABEGHE_API_KEY).',
      };
    }

    const start = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      const res = await this.fetchImpl(`${this.baseUrl}/models`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${this.apiKey}` },
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      const latencyMs = Date.now() - start;
      if (res.ok) {
        return {
          providerCode: this.providerCode,
          status: 'HEALTHY',
          checkedAt: new Date().toISOString(),
          latencyMs,
          message: 'Nabeghe API models endpoint responded cleanly.',
        };
      }
      return {
        providerCode: this.providerCode,
        status: res.status === 401 || res.status === 403 ? 'DEGRADED' : 'DOWN',
        checkedAt: new Date().toISOString(),
        latencyMs,
        message: `Nabeghe API models check returned HTTP ${res.status}.`,
      };
    } catch (err) {
      return {
        providerCode: this.providerCode,
        status: 'DOWN',
        checkedAt: new Date().toISOString(),
        latencyMs: Date.now() - start,
        message: `Nabeghe health check failed: ${redactSecrets(err instanceof Error ? err.message : String(err), [this.apiKey])}`,
      };
    }
  }

  private formatMessages(messages: ProviderMessage[]): Array<{ role: string; content: string }> {
    return messages.map((m) => ({
      role: m.role,
      content: m.content
        .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
        .map((b) => b.text)
        .join('\n'),
    }));
  }

  private createHttpError(
    status: number,
    errorBody: string,
    upstreamModelId: string,
    providerRequestId: string | null,
    retryAfterMs: number | null,
  ): NormalizedProviderErrorInstance {
    const safeBody = redactSecrets(errorBody.slice(0, 400), [this.apiKey]);
    if (status === 401 || status === 403) {
      return new NormalizedProviderErrorInstance({
        code: 'UPSTREAM_AUTH_ERROR',
        retryable: false,
        fallbackEligible: false,
        outcomeUncertain: false,
        isCustomerAuth: false,
        dispatched: true,
        httpStatus: status,
        message: `Nabeghe authentication failed (HTTP ${status}).`,
        providerCode: this.providerCode,
        upstreamModelId,
        providerRequestId,
        retryAfterMs: null,
      });
    }
    if (status === 429) {
      return new NormalizedProviderErrorInstance({
        code: 'UPSTREAM_RATE_LIMITED',
        retryable: true,
        fallbackEligible: true,
        outcomeUncertain: false,
        isCustomerAuth: false,
        dispatched: true,
        httpStatus: 429,
        message: `Nabeghe rate limit reached (HTTP 429).`,
        providerCode: this.providerCode,
        upstreamModelId,
        providerRequestId,
        retryAfterMs,
      });
    }
    if (status === 408 || status === 504) {
      return new NormalizedProviderErrorInstance({
        code: 'UPSTREAM_TIMEOUT',
        retryable: false,
        fallbackEligible: false,
        outcomeUncertain: true,
        isCustomerAuth: false,
        dispatched: true,
        httpStatus: status,
        message: `Nabeghe timed out after dispatch (HTTP ${status}).`,
        providerCode: this.providerCode,
        upstreamModelId,
        providerRequestId,
        retryAfterMs: null,
      });
    }
    if (status >= 500) {
      return new NormalizedProviderErrorInstance({
        code: 'UPSTREAM_SERVER_ERROR',
        retryable: true,
        fallbackEligible: true,
        outcomeUncertain: false,
        isCustomerAuth: false,
        dispatched: true,
        httpStatus: status,
        message: `Nabeghe upstream error (HTTP ${status}): ${safeBody || 'server error'}`,
        providerCode: this.providerCode,
        upstreamModelId,
        providerRequestId,
        retryAfterMs: null,
      });
    }
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_BAD_REQUEST',
      retryable: false,
      fallbackEligible: false,
      outcomeUncertain: false,
      isCustomerAuth: false,
      dispatched: true,
      httpStatus: status,
      message: `Nabeghe rejected request (HTTP ${status}): ${safeBody || 'bad request'}`,
      providerCode: this.providerCode,
      upstreamModelId,
      providerRequestId,
      retryAfterMs: null,
    });
  }
}

export function parsePositiveIntegerString(value: unknown): bigint | null {
  if (typeof value === 'bigint') return value >= 0n ? value : null;
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return BigInt(value);
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return BigInt(value.trim());
  return null;
}

function extractNabegheUsage(rawUsage: Record<string, any> | undefined, headers?: Headers): ProviderUsageMetadata {
  const inputTokens = Math.max(0, Math.floor(Number(rawUsage?.prompt_tokens ?? 0) || 0));
  const outputTokens = Math.max(0, Math.floor(Number(rawUsage?.completion_tokens ?? 0) || 0));
  const totalTokens = Math.max(inputTokens + outputTokens, Math.floor(Number(rawUsage?.total_tokens ?? 0) || 0));

  const rawRial =
    parsePositiveIntegerString(rawUsage?._nabeghe?.cost_rial) ??
    parsePositiveIntegerString(headers?.get('x-nabeghe-cost-rial'));

  const meteringStatus: MeteringStatus =
    inputTokens > 0 || outputTokens > 0 ? 'EXACT' : 'ESTIMATED';

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    meteringStatus,
    reportedCostUsd: rawRial !== null ? `IRR:${rawRial.toString()}` : null,
    isByok: false,
  };
}

function mapFinishReason(raw: unknown): ChatCompletionResponse['finishReason'] {
  if (raw === 'stop') return 'stop';
  if (raw === 'length') return 'length';
  if (raw === 'content_filter') return 'content_filter';
  return 'unknown';
}

async function safeReadText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return '';
  }
}

function combineAbortSignals(signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();
  for (const sig of signals) {
    if (sig.aborted) {
      controller.abort();
      return controller.signal;
    }
    sig.addEventListener('abort', () => controller.abort(), { once: true });
  }
  return controller.signal;
}
