import crypto from 'node:crypto';
import { AppError } from '../configuration/errors.js';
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
  type ProviderUsageMetadata,
  type StreamingChatChunk,
} from './contracts.js';

export const OPENROUTER_PROVIDER_CODE = 'openrouter';
export const OPENROUTER_DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
export const OPENROUTER_AUTO_MODEL_SLUGS = new Set<string>([
  'openrouter/auto',
  'openrouter/auto-code',
  'openrouter/auto-beta',
]);

export interface OpenRouterProviderRoutingConfig {
  /** Prioritized list of upstream provider slugs (e.g. ["anthropic", "openai"]). */
  order?: string[];
  /** Strict whitelist of upstream provider slugs. */
  only?: string[];
  /** Explicit exclusion list of upstream provider slugs. */
  ignore?: string[];
  /** Allow fallback to backup upstream providers when primary fails. */
  allow_fallbacks?: boolean;
  /** Prompt price ceiling in USD per 1M tokens (official OpenRouter provider.max_price). */
  max_price?: number;
  /** Enforce data collection restriction ("deny" recommended for privacy). */
  data_collection?: 'allow' | 'deny';
  /** Enforce strict Zero Data Retention (ZDR) endpoints only. */
  zdr?: boolean;
}

export interface OpenRouterAutoRouterPluginConfig {
  costTier?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
}

export interface OpenRouterAdapterOptions {
  apiKey: string;
  baseUrl?: string;
  defaultModel?: string;
  timeoutMs?: number;
  enabled?: boolean;
  requireHttps?: boolean;
  httpReferer?: string;
  appTitle?: string;
  /** Policy gate: OpenRouter Auto Router is opt-in and never bypasses AIinALL policy. */
  autoRouterEnabled?: boolean;
  defaultRouting?: OpenRouterProviderRoutingConfig;
  /** Dynamic discovered catalog model IDs allowed by this adapter (no hardcoded permanent list). */
  discoveredModelIds?: readonly string[];
  fetchImpl?: typeof fetch;
}

export interface OpenRouterConfigValidationInput {
  enabled?: boolean;
  apiKey?: string | undefined;
  baseUrl?: string | undefined;
  defaultModel?: string | undefined;
  requireHttps?: boolean;
  zdrRequired?: boolean;
  dataCollection?: 'allow' | 'deny';
}

export interface OpenRouterResponsesRequest {
  requestId: string;
  correlationId: string;
  model: string;
  input: string | Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  maxOutputTokens?: number;
  provider?: OpenRouterProviderRoutingConfig;
  signal?: AbortSignal;
}

export interface OpenRouterResponsesResult {
  providerRequestId: string;
  providerRequestIdReported: string | null;
  upstreamModelId: string;
  outputText: string;
  usage: ProviderUsageMetadata;
  totalLatencyMs: number;
}

export interface OpenRouterRawModelRecord {
  id: string;
  name?: string;
  created?: number;
  description?: string;
  context_length?: number;
  architecture?: {
    modality?: string;
    input_modalities?: string[];
    output_modalities?: string[];
    instruct_type?: string | null;
    tokenizer?: string;
  };
  pricing?: {
    prompt?: string;
    completion?: string;
    image?: string;
    request?: string;
    internal_reasoning?: string;
    input_cache_read?: string;
    input_cache_write?: string;
  };
  supported_parameters?: string[];
  top_provider?: {
    context_length?: number | null;
    max_completion_tokens?: number | null;
    is_moderated?: boolean;
  };
}

export function validateOpenRouterBaseUrl(
  rawUrl: string | undefined,
  options?: { requireHttps?: boolean },
): { valid: boolean; normalizedUrl: string | null; issue: string | null } {
  const candidate = rawUrl?.trim() || OPENROUTER_DEFAULT_BASE_URL;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { valid: false, normalizedUrl: null, issue: 'OPENROUTER_BASE_URL is not a valid URL.' };
  }
  if (parsed.username || parsed.password) {
    return {
      valid: false,
      normalizedUrl: null,
      issue: 'OPENROUTER_BASE_URL must not embed credentials.',
    };
  }
  if (options?.requireHttps && parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalizedUrl: null,
      issue: 'OPENROUTER_BASE_URL must use HTTPS in production.',
    };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      normalizedUrl: null,
      issue: 'OPENROUTER_BASE_URL must use http:// or https://.',
    };
  }
  return {
    valid: true,
    normalizedUrl: parsed.href.replace(/\/+$/, ''),
    issue: null,
  };
}

export function getOpenRouterConfigStatus(
  input: OpenRouterConfigValidationInput,
): ProviderConfigStatus {
  const enabled = Boolean(input.enabled);
  const missingFields: string[] = [];
  const issues: string[] = [];

  const urlCheck = validateOpenRouterBaseUrl(input.baseUrl, {
    requireHttps: input.requireHttps,
  });
  if (!urlCheck.valid && urlCheck.issue) {
    issues.push(urlCheck.issue);
  }

  const trimmedKey = input.apiKey?.trim();
  if (!trimmedKey) {
    missingFields.push('OPENROUTER_API_KEY');
  } else if (isPlaceholderSecret(trimmedKey)) {
    issues.push('OPENROUTER_API_KEY is invalid or uses a placeholder value.');
  }

  const configured = missingFields.length === 0 && issues.length === 0;
  return {
    providerCode: OPENROUTER_PROVIDER_CODE,
    displayName: 'OpenRouter Unified Gateway',
    providerType: 'openrouter',
    enabled,
    configured,
    ready: enabled && configured,
    defaultModel: input.defaultModel?.trim() || null,
    hasBaseUrl: urlCheck.valid,
    missingFields,
    issues,
  };
}

function estimateTokensFallback(text: string): number {
  return Math.max(1, Math.ceil(text.length / 3.5));
}

function toOptionalCostString(raw: unknown): string | null {
  if (typeof raw === 'string' && raw.trim().length > 0 && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw.trim())) {
    return raw.trim();
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw.toString();
  }
  return null;
}

function toOptionalNonNegativeInt(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.round(raw);
  }
  return null;
}

function extractOpenRouterUsage(
  payload: Record<string, unknown>,
  inputText: string,
  outputText: string,
): ProviderUsageMetadata {
  const usage = payload.usage as Record<string, unknown> | undefined;
  if (usage && typeof usage === 'object') {
    const rawIn = Number(usage.prompt_tokens ?? usage.input_tokens ?? NaN);
    const rawOut = Number(usage.completion_tokens ?? usage.output_tokens ?? NaN);
    const reportedCostUsd = toOptionalCostString(usage.cost);
    const isByok = typeof usage.is_byok === 'boolean' ? usage.is_byok : undefined;
    const costDetails = usage.cost_details as Record<string, unknown> | undefined;
    const upstreamInferenceCostUsd = costDetails
      ? toOptionalCostString(costDetails.upstream_inference_cost)
      : null;
    const inputDetails = (usage.prompt_tokens_details ?? usage.input_tokens_details) as
      | Record<string, unknown>
      | undefined;
    const outputDetails = (usage.completion_tokens_details ?? usage.output_tokens_details) as
      | Record<string, unknown>
      | undefined;

    if (Number.isFinite(rawIn) && Number.isFinite(rawOut) && (rawIn > 0 || rawOut > 0)) {
      const inputTokens = Math.max(0, Math.round(rawIn));
      const outputTokens = Math.max(0, Math.round(rawOut));
      return {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
        meteringStatus: 'EXACT',
        reportedCostUsd,
        ...(isByok !== undefined ? { isByok } : {}),
        upstreamInferenceCostUsd,
        cachedTokens: inputDetails ? toOptionalNonNegativeInt(inputDetails.cached_tokens) : null,
        reasoningTokens: outputDetails
          ? toOptionalNonNegativeInt(outputDetails.reasoning_tokens)
          : null,
      };
    }
  }

  const inputTokens = estimateTokensFallback(inputText);
  const outputTokens = estimateTokensFallback(outputText);
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    meteringStatus: 'ESTIMATED',
    reportedCostUsd: null,
    upstreamInferenceCostUsd: null,
    cachedTokens: null,
    reasoningTokens: null,
  };
}

function mapFinishReason(raw: unknown): ChatCompletionResponse['finishReason'] {
  if (raw === 'stop') return 'stop';
  if (raw === 'length') return 'length';
  if (raw === 'content_filter') return 'content_filter';
  return 'unknown';
}

function sanitizeRoutingObject(
  routing?: OpenRouterProviderRoutingConfig,
): Record<string, unknown> | undefined {
  if (!routing) return undefined;
  const out: Record<string, unknown> = {};
  if (routing.order && routing.order.length > 0) out.order = [...new Set(routing.order)];
  if (routing.only && routing.only.length > 0) out.only = [...new Set(routing.only)];
  if (routing.ignore && routing.ignore.length > 0) out.ignore = [...new Set(routing.ignore)];
  if (typeof routing.allow_fallbacks === 'boolean') out.allow_fallbacks = routing.allow_fallbacks;
  if (typeof routing.max_price === 'number' && Number.isFinite(routing.max_price) && routing.max_price >= 0) {
    out.max_price = routing.max_price;
  }
  if (routing.data_collection === 'allow' || routing.data_collection === 'deny') {
    out.data_collection = routing.data_collection;
  }
  if (typeof routing.zdr === 'boolean') {
    out.zdr = routing.zdr;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function createLinkedAbortController(timeoutMs: number, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    const err = new Error(`OpenRouter request timed out after ${timeoutMs}ms.`);
    err.name = 'TimeoutError';
    controller.abort(err);
  }, timeoutMs);

  const onExternalAbort = () => {
    const err = new Error('OpenRouter request aborted by caller.');
    err.name = 'AbortError';
    controller.abort(err);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

function extractHttpError(
  status: number,
  bodyText: string,
  apiKey: string,
  meta: { upstreamModelId?: string | null; providerRequestId?: string | null; retryAfterMs?: number | null } = {},
): NormalizedProviderErrorInstance {
  let detail = bodyText.trim();
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: string }; message?: string };
    if (parsed.error?.message) {
      detail = parsed.error.message;
    } else if (parsed.message) {
      detail = parsed.message;
    }
  } catch {
    // Plain-text upstream error body
  }
  const safeDetail = redactSecrets(detail, [apiKey]).slice(0, 400);
  const err = new Error(safeDetail || `HTTP ${status} from OpenRouter`) as Error & {
    status: number;
  };
  err.status = status;
  return classifyProviderError(err, OPENROUTER_PROVIDER_CODE, [apiKey], {
    upstreamModelId: meta.upstreamModelId ?? null,
    providerRequestId: meta.providerRequestId ?? null,
    retryAfterMs: meta.retryAfterMs ?? null,
    dispatched: true,
  });
}

/**
 * Independent OpenRouter Unified Gateway adapter.
 *
 * Design guarantees:
 * - Does NOT replace AIinALL's Smart Router or duplicate AIinALL's Circuit Breaker.
 * - Uses official OpenRouter endpoints (/models, /chat/completions, /responses, /generation).
 * - Preserves actual upstream model identity returned in responses (critical for openrouter/auto).
 * - Supports dynamic catalog registration rather than hardcoding a fixed model list.
 * - Tracks exact gateway usage, cost, upstream_inference_cost, is_byok, cached & reasoning tokens.
 */
export class OpenRouterProviderAdapter implements ProviderAdapter {
  public readonly providerCode = OPENROUTER_PROVIDER_CODE;
  public readonly displayName = 'OpenRouter Unified Gateway';
  public readonly enabled: boolean;
  public readonly ready: boolean;
  public readonly defaultModel?: string;
  public readonly supportsVision = true;
  public readonly supportsStreaming = true;
  public readonly supportsWebSearch = false;

  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly httpReferer?: string;
  private readonly appTitle?: string;
  private readonly autoRouterEnabled: boolean;
  private readonly defaultRouting: OpenRouterProviderRoutingConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly discoveredModels = new Set<string>();
  private lastVerifiedAt: string | null = null;

  constructor(options: OpenRouterAdapterOptions) {
    const urlCheck = validateOpenRouterBaseUrl(options.baseUrl, {
      requireHttps: options.requireHttps,
    });
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      throw new AppError(
        500,
        'PROVIDER_NOT_CONNECTED',
        urlCheck.issue ?? 'Invalid OPENROUTER_BASE_URL.',
      );
    }
    if (isPlaceholderSecret(options.apiKey)) {
      throw new AppError(
        500,
        'PROVIDER_NOT_CONNECTED',
        'Valid non-placeholder OPENROUTER_API_KEY is required.',
      );
    }

    this.apiKey = options.apiKey.trim();
    this.baseUrl = urlCheck.normalizedUrl;
    this.defaultModel = options.defaultModel?.trim() || undefined;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.enabled = options.enabled !== false;
    this.ready = this.enabled;
    this.httpReferer = options.httpReferer?.trim() || undefined;
    this.appTitle = options.appTitle?.trim() || undefined;
    this.autoRouterEnabled = options.autoRouterEnabled === true;
    this.defaultRouting = {
      data_collection: 'deny',
      allow_fallbacks: true,
      ...options.defaultRouting,
    };
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;

    if (options.discoveredModelIds) {
      for (const id of options.discoveredModelIds) {
        if (id && id.trim()) this.discoveredModels.add(id.trim());
      }
    }
    if (this.defaultModel) {
      this.discoveredModels.add(this.defaultModel);
    }
  }

  public isAutoRouterEnabled(): boolean {
    return this.autoRouterEnabled;
  }

  public updateDiscoveredModels(modelIds: readonly string[]): void {
    this.discoveredModels.clear();
    for (const id of modelIds) {
      if (id && id.trim()) this.discoveredModels.add(id.trim());
    }
    if (this.defaultModel) {
      this.discoveredModels.add(this.defaultModel);
    }
  }

  public listSupportedModels(): readonly string[] {
    const out = new Set<string>(this.discoveredModels);
    if (this.autoRouterEnabled) {
      out.add('openrouter/auto');
    }
    return Object.freeze([...out]);
  }

  /**
   * Fail-closed capability check against dynamically discovered model IDs.
   * Auto Router slugs are permitted strictly when autoRouterEnabled=true by policy.
   */
  public supportsModel(modelId: string): boolean {
    const trimmed = modelId.trim();
    if (!trimmed) return false;
    if (OPENROUTER_AUTO_MODEL_SLUGS.has(trimmed)) {
      return this.autoRouterEnabled;
    }
    return this.discoveredModels.has(trimmed);
  }

  private buildHeaders(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
      ...extra,
    };
    if (this.httpReferer) headers['HTTP-Referer'] = this.httpReferer;
    if (this.appTitle) {
      headers['X-Title'] = this.appTitle;
      headers['X-OpenRouter-Title'] = this.appTitle;
    }
    return headers;
  }

  private assertModelAllowed(modelId: string): string {
    const trimmed = modelId.trim();
    if (OPENROUTER_AUTO_MODEL_SLUGS.has(trimmed) && !this.autoRouterEnabled) {
      throw new NormalizedProviderErrorInstance({
        code: 'UPSTREAM_BAD_REQUEST',
        retryable: false,
        fallbackEligible: false,
        outcomeUncertain: false,
        isCustomerAuth: false,
        dispatched: false,
        httpStatus: 403,
        message: `OpenRouter Auto Router ("${trimmed}") is disabled by AIinALL routing policy.`,
        providerCode: this.providerCode,
        upstreamModelId: trimmed,
        providerRequestId: null,
        retryAfterMs: null,
      });
    }
    if (!this.supportsModel(trimmed)) {
      throw new NormalizedProviderErrorInstance({
        code: 'UPSTREAM_BAD_REQUEST',
        retryable: false,
        fallbackEligible: false,
        outcomeUncertain: false,
        isCustomerAuth: false,
        dispatched: false,
        httpStatus: 400,
        message: `Model "${trimmed}" is not present in the discovered OpenRouter catalog.`,
        providerCode: this.providerCode,
        upstreamModelId: trimmed,
        providerRequestId: null,
        retryAfterMs: null,
      });
    }
    return trimmed;
  }

  private buildMessagesPayload(request: ChatCompletionRequest) {
    return request.messages.map((msg) => {
      const hasImages = msg.content.some((b) => b.type === 'image');
      if (!hasImages) {
        const text = msg.content
          .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
          .map((b) => b.text)
          .join('\n');
        return { role: msg.role, content: text };
      }
      return {
        role: msg.role,
        content: msg.content.map((block) =>
          block.type === 'text'
            ? { type: 'text', text: block.text }
            : {
                type: 'image_url',
                image_url: { url: `data:${block.mimeType};base64,${block.base64Data}` },
              },
        ),
      };
    });
  }

  /**
   * Official model discovery via GET /api/v1/models.
   * Supports query filtering for output_modalities, supported_parameters, and q.
   */
  public async discoverModels(options?: {
    outputModalities?: string;
    supportedParameters?: string;
    query?: string;
    signal?: AbortSignal;
  }): Promise<OpenRouterRawModelRecord[]> {
    const params = new URLSearchParams();
    if (options?.outputModalities) params.set('output_modalities', options.outputModalities);
    if (options?.supportedParameters) params.set('supported_parameters', options.supportedParameters);
    if (options?.query) params.set('q', options.query);
    const qs = params.toString();
    const url = `${this.baseUrl}/models${qs ? `?${qs}` : ''}`;

    const linked = createLinkedAbortController(this.timeoutMs, options?.signal);
    try {
      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers: this.buildHeaders(),
        signal: linked.signal,
      });
      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        const retryAfterMs = parseRetryAfterMs(response.headers?.get?.('retry-after'));
        throw extractHttpError(response.status, bodyText, this.apiKey, {
          providerRequestId: response.headers?.get?.('x-request-id') ?? null,
          retryAfterMs,
        });
      }
      const payload = (await response.json()) as { data?: unknown };
      if (!Array.isArray(payload.data)) {
        throw new NormalizedProviderErrorInstance({
          code: 'UPSTREAM_UNAVAILABLE',
          retryable: false,
          fallbackEligible: false,
          outcomeUncertain: false,
          isCustomerAuth: false,
          dispatched: true,
          httpStatus: 502,
          message: 'OpenRouter /models returned an invalid response shape (missing data array).',
          providerCode: this.providerCode,
          upstreamModelId: null,
          providerRequestId: null,
          retryAfterMs: null,
        });
      }
      const models = payload.data.filter(
        (m): m is OpenRouterRawModelRecord =>
          Boolean(m && typeof m === 'object' && typeof (m as { id?: unknown }).id === 'string'),
      );
      this.lastVerifiedAt = new Date().toISOString();
      return models;
    } catch (err) {
      if (linked.didTimeout()) {
        const timeoutErr = new Error(`OpenRouter model discovery timed out after ${this.timeoutMs}ms.`);
        timeoutErr.name = 'TimeoutError';
        throw classifyProviderError(timeoutErr, this.providerCode, [this.apiKey], { dispatched: true });
      }
      throw classifyProviderError(err, this.providerCode, [this.apiKey], { dispatched: true });
    } finally {
      linked.cleanup();
    }
  }

  public async chatComplete(
    request: ChatCompletionRequest,
    overrides?: {
      provider?: OpenRouterProviderRoutingConfig;
      autoRouterPlugin?: OpenRouterAutoRouterPluginConfig;
    },
  ): Promise<ChatCompletionResponse> {
    if (!this.enabled || !this.ready) {
      throw new NormalizedProviderErrorInstance({
        code: 'PROVIDER_NOT_CONNECTED',
        retryable: false,
        fallbackEligible: false,
        outcomeUncertain: false,
        isCustomerAuth: false,
        dispatched: false,
        httpStatus: 503,
        message: 'OpenRouter provider adapter is disabled or incomplete.',
        providerCode: this.providerCode,
        upstreamModelId: null,
        providerRequestId: null,
        retryAfterMs: null,
      });
    }

    const startedAt = Date.now();
    const requestedModel = this.assertModelAllowed(request.upstreamModelId);
    if (request.signal?.aborted) {
      throw classifyProviderError(
        Object.assign(new Error('Request aborted prior to dispatch.'), { name: 'AbortError' }),
        this.providerCode,
        [this.apiKey],
        { upstreamModelId: requestedModel, dispatched: false },
      );
    }

    const inputText = request.messages
      .flatMap((m) => m.content)
      .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
      .map((b) => b.text)
      .join('\n');

    const body: Record<string, unknown> = {
      model: requestedModel,
      messages: this.buildMessagesPayload(request),
      max_tokens: request.maxOutputTokens,
      stream: false,
    };

    const routingObj = sanitizeRoutingObject({
      ...this.defaultRouting,
      ...overrides?.provider,
    });
    if (routingObj) {
      body.provider = routingObj;
    }
    if (OPENROUTER_AUTO_MODEL_SLUGS.has(requestedModel) && overrides?.autoRouterPlugin?.costTier) {
      body.plugins = [
        {
          id: requestedModel === 'openrouter/auto-beta' ? 'auto-beta-router' : 'auto-router',
          cost_tier: overrides.autoRouterPlugin.costTier,
        },
      ];
    }

    const linked = createLinkedAbortController(this.timeoutMs, request.signal);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.buildHeaders({
          'X-Request-Id': request.requestId,
          'X-Correlation-Id': request.correlationId,
        }),
        body: JSON.stringify(body),
        signal: linked.signal,
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        const retryAfterMs = parseRetryAfterMs(response.headers?.get?.('retry-after'));
        throw extractHttpError(response.status, bodyText, this.apiKey, {
          upstreamModelId: requestedModel,
          providerRequestId: response.headers?.get?.('x-request-id') ?? null,
          retryAfterMs,
        });
      }

      const payload = (await response.json()) as Record<string, unknown>;
      const choices = Array.isArray(payload.choices)
        ? (payload.choices as Array<Record<string, unknown>>)
        : [];
      const firstChoice = choices[0];
      const message = (firstChoice?.message as { content?: unknown } | undefined) ?? undefined;
      const outputText = typeof message?.content === 'string' ? message.content.trim() : '';

      if (!outputText) {
        throw new NormalizedProviderErrorInstance({
          code: 'UPSTREAM_UNAVAILABLE',
          retryable: false,
          fallbackEligible: false,
          outcomeUncertain: true,
          isCustomerAuth: false,
          dispatched: true,
          httpStatus: 502,
          message: 'OpenRouter returned an empty completion.',
          providerCode: this.providerCode,
          upstreamModelId: requestedModel,
          providerRequestId: typeof payload.id === 'string' ? payload.id : null,
          retryAfterMs: null,
        });
      }

      const totalLatencyMs = Date.now() - startedAt;
      const usage = extractOpenRouterUsage(payload, inputText, outputText);
      this.lastVerifiedAt = new Date().toISOString();

      const reportedId =
        typeof payload.id === 'string' && payload.id.trim() ? payload.id.trim() : null;
      const actualModel =
        typeof payload.model === 'string' && payload.model.trim()
          ? payload.model.trim()
          : requestedModel;

      return {
        providerRequestId: reportedId ?? `openrouter-no-id-${crypto.randomUUID()}`,
        providerRequestIdReported: reportedId,
        upstreamModelId: actualModel,
        outputText,
        finishReason: mapFinishReason(firstChoice?.finish_reason),
        usage,
        ttftMs: totalLatencyMs,
        totalLatencyMs,
      };
    } catch (err) {
      if (linked.didTimeout()) {
        const timeoutErr = new Error(`OpenRouter timed out after ${this.timeoutMs}ms.`);
        timeoutErr.name = 'TimeoutError';
        throw classifyProviderError(timeoutErr, this.providerCode, [this.apiKey], {
          upstreamModelId: requestedModel,
          dispatched: true,
        });
      }
      throw classifyProviderError(err, this.providerCode, [this.apiKey], {
        upstreamModelId: requestedModel,
        dispatched: true,
      });
    } finally {
      linked.cleanup();
    }
  }

  public async *chatStream(
    request: ChatCompletionRequest,
    overrides?: { provider?: OpenRouterProviderRoutingConfig },
  ): AsyncIterable<StreamingChatChunk> {
    if (!this.enabled || !this.ready) {
      throw new NormalizedProviderErrorInstance({
        code: 'PROVIDER_NOT_CONNECTED',
        retryable: false,
        fallbackEligible: false,
        outcomeUncertain: false,
        isCustomerAuth: false,
        dispatched: false,
        httpStatus: 503,
        message: 'OpenRouter provider adapter is disabled or incomplete.',
        providerCode: this.providerCode,
        upstreamModelId: null,
        providerRequestId: null,
        retryAfterMs: null,
      });
    }

    const requestedModel = this.assertModelAllowed(request.upstreamModelId);
    if (request.signal?.aborted) {
      throw classifyProviderError(
        Object.assign(new Error('Request aborted prior to dispatch.'), { name: 'AbortError' }),
        this.providerCode,
        [this.apiKey],
        { upstreamModelId: requestedModel, dispatched: false },
      );
    }

    const body: Record<string, unknown> = {
      model: requestedModel,
      messages: this.buildMessagesPayload(request),
      max_tokens: request.maxOutputTokens,
      stream: true,
    };
    const routingObj = sanitizeRoutingObject({
      ...this.defaultRouting,
      ...overrides?.provider,
    });
    if (routingObj) body.provider = routingObj;

    const linked = createLinkedAbortController(this.timeoutMs, request.signal);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.buildHeaders({
          Accept: 'text/event-stream',
          'X-Request-Id': request.requestId,
          'X-Correlation-Id': request.correlationId,
        }),
        body: JSON.stringify(body),
        signal: linked.signal,
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        const retryAfterMs = parseRetryAfterMs(response.headers?.get?.('retry-after'));
        throw extractHttpError(response.status, bodyText, this.apiKey, {
          upstreamModelId: requestedModel,
          providerRequestId: response.headers?.get?.('x-request-id') ?? null,
          retryAfterMs,
        });
      }

      if (!response.body) {
        throw new NormalizedProviderErrorInstance({
          code: 'UPSTREAM_UNAVAILABLE',
          retryable: false,
          fallbackEligible: false,
          outcomeUncertain: true,
          isCustomerAuth: false,
          dispatched: true,
          httpStatus: 502,
          message: 'OpenRouter did not return a stream body.',
          providerCode: this.providerCode,
          upstreamModelId: requestedModel,
          providerRequestId: null,
          retryAfterMs: null,
        });
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let providerRequestId: string | undefined;
      let finishReason: ChatCompletionResponse['finishReason'] = 'unknown';
      let sawDone = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const dataStr = line.slice(5).trim();
          if (!dataStr) continue;
          if (dataStr === '[DONE]') {
            sawDone = true;
            continue;
          }
          let parsed: Record<string, unknown>;
          try {
            parsed = JSON.parse(dataStr) as Record<string, unknown>;
          } catch {
            continue;
          }
          if (typeof parsed.id === 'string') providerRequestId = parsed.id;

          const choices = Array.isArray(parsed.choices)
            ? (parsed.choices as Array<Record<string, unknown>>)
            : [];
          const first = choices[0];
          const delta = (first?.delta as { content?: unknown } | undefined)?.content;
          if (typeof delta === 'string' && delta.length > 0) {
            yield { eventType: 'delta', textDelta: delta, providerRequestId };
          }
          if (first?.finish_reason) {
            finishReason = mapFinishReason(first.finish_reason);
          }
          if (parsed.usage && typeof parsed.usage === 'object') {
            const usage = extractOpenRouterUsage(parsed, '', '');
            if (usage.meteringStatus === 'EXACT') {
              yield { eventType: 'usage', usage, providerRequestId };
            }
          }
        }
      }

      if (!sawDone && finishReason === 'unknown') {
        throw new NormalizedProviderErrorInstance({
          code: 'UPSTREAM_NETWORK_UNCERTAIN',
          retryable: false,
          fallbackEligible: false,
          outcomeUncertain: true,
          isCustomerAuth: false,
          dispatched: true,
          httpStatus: 502,
          message: 'OpenRouter stream terminated prematurely without [DONE] or finish_reason.',
          providerCode: this.providerCode,
          upstreamModelId: requestedModel,
          providerRequestId: providerRequestId ?? null,
          retryAfterMs: null,
        });
      }

      this.lastVerifiedAt = new Date().toISOString();
      yield { eventType: 'completed', finishReason, providerRequestId };
    } catch (err) {
      if (linked.didTimeout()) {
        const timeoutErr = new Error(`OpenRouter stream timed out after ${this.timeoutMs}ms.`);
        timeoutErr.name = 'TimeoutError';
        throw classifyProviderError(timeoutErr, this.providerCode, [this.apiKey], {
          upstreamModelId: requestedModel,
          dispatched: true,
        });
      }
      throw classifyProviderError(err, this.providerCode, [this.apiKey], {
        upstreamModelId: requestedModel,
        dispatched: true,
      });
    } finally {
      linked.cleanup();
    }
  }

  /**
   * Calls OpenRouter's stateless Responses API (POST /api/v1/responses).
   */
  public async responsesCreate(
    request: OpenRouterResponsesRequest,
  ): Promise<OpenRouterResponsesResult> {
    if (!this.enabled || !this.ready) {
      throw new NormalizedProviderErrorInstance({
        code: 'PROVIDER_NOT_CONNECTED',
        retryable: false,
        fallbackEligible: false,
        outcomeUncertain: false,
        isCustomerAuth: false,
        dispatched: false,
        httpStatus: 503,
        message: 'OpenRouter provider adapter is disabled or incomplete.',
        providerCode: this.providerCode,
        upstreamModelId: null,
        providerRequestId: null,
        retryAfterMs: null,
      });
    }

    const startedAt = Date.now();
    const requestedModel = this.assertModelAllowed(request.model);
    const body: Record<string, unknown> = {
      model: requestedModel,
      input: request.input,
      ...(request.maxOutputTokens ? { max_output_tokens: request.maxOutputTokens } : {}),
    };
    const routingObj = sanitizeRoutingObject({
      ...this.defaultRouting,
      ...request.provider,
    });
    if (routingObj) body.provider = routingObj;

    const linked = createLinkedAbortController(this.timeoutMs, request.signal);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/responses`, {
        method: 'POST',
        headers: this.buildHeaders({
          'X-Request-Id': request.requestId,
          'X-Correlation-Id': request.correlationId,
        }),
        body: JSON.stringify(body),
        signal: linked.signal,
      });
      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        const retryAfterMs = parseRetryAfterMs(response.headers?.get?.('retry-after'));
        throw extractHttpError(response.status, bodyText, this.apiKey, {
          upstreamModelId: requestedModel,
          providerRequestId: response.headers?.get?.('x-request-id') ?? null,
          retryAfterMs,
        });
      }
      const payload = (await response.json()) as Record<string, unknown>;
      const outputText =
        typeof payload.output_text === 'string'
          ? payload.output_text.trim()
          : Array.isArray(payload.output)
            ? payload.output
                .flatMap((item) => {
                  const content = (item as { content?: Array<{ type?: string; text?: string }> })?.content;
                  return Array.isArray(content)
                    ? content.filter((c) => c.type === 'output_text' || c.type === 'text').map((c) => c.text ?? '')
                    : [];
                })
                .join('\n')
                .trim()
            : '';

      if (!outputText) {
        throw new NormalizedProviderErrorInstance({
          code: 'UPSTREAM_UNAVAILABLE',
          retryable: false,
          fallbackEligible: false,
          outcomeUncertain: true,
          isCustomerAuth: false,
          dispatched: true,
          httpStatus: 502,
          message: 'OpenRouter /responses returned empty output.',
          providerCode: this.providerCode,
          upstreamModelId: requestedModel,
          providerRequestId: typeof payload.id === 'string' ? payload.id : null,
          retryAfterMs: null,
        });
      }

      const inputText =
        typeof request.input === 'string'
          ? request.input
          : request.input.map((i) => i.content).join('\n');
      const reportedId = typeof payload.id === 'string' && payload.id.trim() ? payload.id.trim() : null;
      const actualModel =
        typeof payload.model === 'string' && payload.model.trim()
          ? payload.model.trim()
          : requestedModel;

      this.lastVerifiedAt = new Date().toISOString();
      return {
        providerRequestId: reportedId ?? `openrouter-resp-no-id-${crypto.randomUUID()}`,
        providerRequestIdReported: reportedId,
        upstreamModelId: actualModel,
        outputText,
        usage: extractOpenRouterUsage(payload, inputText, outputText),
        totalLatencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      if (linked.didTimeout()) {
        const timeoutErr = new Error(`OpenRouter /responses timed out after ${this.timeoutMs}ms.`);
        timeoutErr.name = 'TimeoutError';
        throw classifyProviderError(timeoutErr, this.providerCode, [this.apiKey], {
          upstreamModelId: requestedModel,
          dispatched: true,
        });
      }
      throw classifyProviderError(err, this.providerCode, [this.apiKey], {
        upstreamModelId: requestedModel,
        dispatched: true,
      });
    } finally {
      linked.cleanup();
    }
  }

  public async healthCheck(): Promise<ProviderHealthReport> {
    if (!this.enabled || !this.ready) {
      return {
        providerCode: this.providerCode,
        status: 'UNCONFIGURED',
        checkedAt: new Date().toISOString(),
        latencyMs: null,
        message: 'OpenRouter adapter is disabled or missing OPENROUTER_API_KEY.',
      };
    }
    return {
      providerCode: this.providerCode,
      status: this.lastVerifiedAt ? 'HEALTHY' : 'DEGRADED',
      checkedAt: new Date().toISOString(),
      latencyMs: null,
      message: this.lastVerifiedAt
        ? `OpenRouter gateway configured and last verified at ${this.lastVerifiedAt} (${this.discoveredModels.size} discovered models).`
        : 'OpenRouter gateway is configured server-side; live upstream connectivity has not been verified by a real request yet.',
    };
  }
}
