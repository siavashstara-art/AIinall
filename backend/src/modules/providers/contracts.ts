import { AppError } from '../configuration/errors.js';
import type { MeteringStatus, ProviderHealthStatus } from '../database/types.js';

export interface ImageInputBlock {
  type: 'image';
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64Data: string;
}

export interface TextInputBlock {
  type: 'text';
  text: string;
}

export type ProviderContentBlock = TextInputBlock | ImageInputBlock;

export interface ProviderMessage {
  role: 'system' | 'user' | 'assistant';
  content: ProviderContentBlock[];
}

export interface ChatCompletionRequest {
  requestId: string;
  correlationId: string;
  upstreamModelId: string;
  messages: ProviderMessage[];
  maxOutputTokens: number;
  stream: boolean;
  signal?: AbortSignal;
}

export interface ProviderUsageMetadata {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  meteringStatus: MeteringStatus;
  /** Optional provider-reported cost string in USD (exact decimal, never invented). */
  reportedCostUsd?: string | null;
  /** True when gateway routed through caller's BYOK upstream credential. */
  isByok?: boolean;
  /** Optional upstream inference cost string in USD reported by gateway. */
  upstreamInferenceCostUsd?: string | null;
  /** Optional cached prompt tokens reported by upstream provider. */
  cachedTokens?: number | null;
  /** Optional reasoning tokens reported by upstream provider. */
  reasoningTokens?: number | null;
}

export interface ChatCompletionResponse {
  providerRequestId: string;
  /** True upstream request ID reported by provider, or null if upstream omitted it (never fabricated). */
  providerRequestIdReported?: string | null;
  upstreamModelId: string;
  outputText: string;
  finishReason: 'stop' | 'length' | 'content_filter' | 'unknown';
  usage: ProviderUsageMetadata;
  ttftMs: number | null;
  totalLatencyMs: number;
}

export interface StreamingChatChunk {
  eventType: 'delta' | 'usage' | 'completed';
  textDelta?: string;
  usage?: ProviderUsageMetadata;
  providerRequestId?: string;
  finishReason?: ChatCompletionResponse['finishReason'];
}

export interface ProviderHealthReport {
  providerCode: string;
  status: ProviderHealthStatus;
  checkedAt: string;
  latencyMs: number | null;
  message: string;
}

export type NormalizedProviderErrorCode =
  | 'PROVIDER_NOT_CONNECTED'
  | 'UPSTREAM_AUTH_ERROR'
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_RATE_LIMITED'
  | 'UPSTREAM_SERVER_ERROR'
  | 'UPSTREAM_NETWORK_ERROR'
  | 'UPSTREAM_UNAVAILABLE'
  | 'UPSTREAM_BAD_REQUEST'
  | 'UPSTREAM_NETWORK_UNCERTAIN'
  | 'FALLBACK_NOT_CONFIGURED';

export interface NormalizedProviderError {
  code: NormalizedProviderErrorCode;
  retryable: boolean;
  fallbackEligible: boolean;
  outcomeUncertain: boolean;
  isCustomerAuth: boolean;
  dispatched: boolean;
  httpStatus: number;
  message: string;
  providerCode: string;
  upstreamModelId: string | null;
  providerRequestId: string | null;
  retryAfterMs: number | null;
}

export class NormalizedProviderErrorInstance extends Error implements NormalizedProviderError {
  public readonly code: NormalizedProviderErrorCode;
  public readonly retryable: boolean;
  public readonly fallbackEligible: boolean;
  public readonly outcomeUncertain: boolean;
  public readonly isCustomerAuth: boolean;
  public readonly dispatched: boolean;
  public readonly httpStatus: number;
  public readonly providerCode: string;
  public readonly upstreamModelId: string | null;
  public readonly providerRequestId: string | null;
  public readonly retryAfterMs: number | null;

  constructor(details: NormalizedProviderError) {
    super(details.message);
    this.name = 'NormalizedProviderError';
    this.code = details.code;
    this.retryable = details.retryable;
    this.fallbackEligible = details.fallbackEligible;
    this.outcomeUncertain = details.outcomeUncertain;
    this.isCustomerAuth = details.isCustomerAuth;
    this.dispatched = details.dispatched;
    this.httpStatus = details.httpStatus;
    this.providerCode = details.providerCode;
    this.upstreamModelId = details.upstreamModelId;
    this.providerRequestId = details.providerRequestId;
    this.retryAfterMs = details.retryAfterMs;
  }
}

export function isNormalizedProviderError(err: unknown): err is NormalizedProviderErrorInstance {
  return err instanceof NormalizedProviderErrorInstance;
}

export interface ClassifyProviderErrorContext {
  upstreamModelId?: string | null;
  providerRequestId?: string | null;
  retryAfterMs?: number | null;
  /** Whether the request had already left the process / may have reached upstream. Defaults to true (fail-safe). */
  dispatched?: boolean;
  /** True when the error originated from customer API-key/session auth (never fallback!). */
  isCustomerAuth?: boolean;
}

export function parseRetryAfterMs(headerValue: string | null | undefined, nowMs = Date.now()): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(Math.round(seconds * 1000), 60_000);
    }
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - nowMs;
    return delta > 0 ? Math.min(delta, 60_000) : 0;
  }
  return null;
}

const PLACEHOLDER_SECRET_PATTERNS = [
  'my_gemini_api_key',
  'your_api_key',
  'your-api-key',
  'placeholder',
  'changeme',
  'replace_me',
  'replace-me',
  'insert_key',
  'example_key',
  'demo_key',
  'test_key_placeholder',
  'todo',
];

export function isPlaceholderSecret(value: string | undefined | null): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (trimmed.length < 10) return true;
  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_SECRET_PATTERNS.some((p) => lower.includes(p))) return true;
  if (/^x{6,}$/i.test(trimmed) || /^\*{6,}$/.test(trimmed)) return true;
  return false;
}

export function redactSecrets(input: string, extraSecrets: Array<string | undefined | null> = []): string {
  let out = input;
  for (const secret of extraSecrets) {
    if (secret && secret.trim().length >= 6) {
      out = out.split(secret.trim()).join('[REDACTED]');
    }
  }
  out = out
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/\bAIza[0-9A-Za-z_-]{10,}\b/g, '[REDACTED]')
    .replace(/\bsk-or-(?:v1-)?[0-9A-Za-z_-]{10,}\b/g, '[REDACTED]')
    .replace(/\bsk-[0-9A-Za-z_-]{10,}\b/g, '[REDACTED]')
    .replace(/\btvn_live_[0-9A-Za-z_-]+\b/g, '[REDACTED]')
    .replace(/\btvns_[0-9A-Za-z_-]+\b/g, '[REDACTED]')
    .replace(/([?&](?:api_?key|key|token|access_token)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/(["']?(?:api[-_]?key|authorization|x-api-key|secret|password)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[REDACTED]');
  return out;
}

function extractHttpStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const candidate = err as {
    status?: unknown;
    statusCode?: unknown;
    httpStatus?: unknown;
    response?: { status?: unknown };
  };
  const raw = candidate.httpStatus ?? candidate.status ?? candidate.statusCode ?? candidate.response?.status;
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
}

function isProvenPreDispatchNetworkError(rawMsg: string): boolean {
  const lower = rawMsg.toLowerCase();
  return /\b(econnrefused|enotfound|eai_again|ehostunreach|enetunreach)\b/.test(lower);
}

export function classifyProviderError(
  err: unknown,
  providerCode: string,
  extraSecrets: Array<string | undefined | null> = [],
  context: ClassifyProviderErrorContext = {},
): NormalizedProviderErrorInstance {
  if (isNormalizedProviderError(err)) {
    return new NormalizedProviderErrorInstance({
      ...err,
      message: redactSecrets(err.message, extraSecrets),
      providerCode: err.providerCode || providerCode,
      upstreamModelId: err.upstreamModelId ?? context.upstreamModelId ?? null,
      providerRequestId: err.providerRequestId ?? context.providerRequestId ?? null,
      retryAfterMs: err.retryAfterMs ?? context.retryAfterMs ?? null,
      isCustomerAuth: err.isCustomerAuth || Boolean(context.isCustomerAuth),
    });
  }

  const rawMsg = err instanceof Error ? err.message : String(err ?? 'Unknown provider error');
  const safeMsg = redactSecrets(rawMsg, extraSecrets).slice(0, 400);
  const lower = rawMsg.toLowerCase();
  const errName = err instanceof Error ? err.name : '';
  const status = extractHttpStatus(err);
  const upstreamModelId = context.upstreamModelId ?? null;
  const providerRequestId = context.providerRequestId ?? null;
  const retryAfterMs = context.retryAfterMs ?? null;
  const dispatched = context.dispatched !== false;

  // Rule A: Customer authentication errors — NEVER retry, NEVER fallback.
  if (context.isCustomerAuth) {
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_AUTH_ERROR',
      retryable: false,
      fallbackEligible: false,
      outcomeUncertain: false,
      isCustomerAuth: true,
      dispatched: false,
      httpStatus: status ?? 401,
      message: safeMsg || 'Customer authentication failed.',
      providerCode,
      upstreamModelId,
      providerRequestId,
      retryAfterMs: null,
    });
  }

  // Rule B: Provider authentication / configuration errors — NO retry, fallback eligible when outcome is known provider-side rejection.
  if (
    status === 401 ||
    status === 403 ||
    /\b(unauthorized|forbidden|invalid api key|api key not valid|authentication failed|permission_denied|unauthenticated)\b/.test(
      lower,
    )
  ) {
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_AUTH_ERROR',
      retryable: false,
      fallbackEligible: true,
      outcomeUncertain: false,
      isCustomerAuth: false,
      dispatched,
      httpStatus: status ?? 401,
      message: safeMsg || 'Upstream provider authentication failed.',
      providerCode,
      upstreamModelId,
      providerRequestId,
      retryAfterMs: null,
    });
  }

  // Rule C: Provider rate limit (429) — outcome known (rejected by rate limiter), eligible for fallback/bounded retry honoring Retry-After.
  if (status === 429 || /\b(rate limit|too many requests|quota exceeded|resource_exhausted)\b/.test(lower)) {
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_RATE_LIMITED',
      retryable: true,
      fallbackEligible: true,
      outcomeUncertain: false,
      isCustomerAuth: false,
      dispatched,
      httpStatus: 429,
      message: safeMsg || 'Upstream provider rate limit exceeded.',
      providerCode,
      upstreamModelId,
      providerRequestId,
      retryAfterMs,
    });
  }

  // Rule F: Provider bad request / unsupported model — NO retry, NO fallback.
  if (status === 400 || status === 404 || status === 422) {
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_BAD_REQUEST',
      retryable: false,
      fallbackEligible: false,
      outcomeUncertain: false,
      isCustomerAuth: false,
      dispatched,
      httpStatus: status,
      message: safeMsg || 'Upstream provider rejected request parameters.',
      providerCode,
      upstreamModelId,
      providerRequestId,
      retryAfterMs: null,
    });
  }

  // Rule E: Timeout or abort after dispatch — outcome UNCERTAIN, NO retry, NO fallback.
  if (
    errName === 'AbortError' ||
    errName === 'TimeoutError' ||
    errName === 'ContinuationInterruptedError' ||
    /\b(timeout|timed out|deadline exceeded|etimedout|aborted)\b/.test(lower)
  ) {
    const preDispatch = context.dispatched === false;
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_TIMEOUT',
      retryable: preDispatch,
      fallbackEligible: preDispatch,
      outcomeUncertain: !preDispatch,
      isCustomerAuth: false,
      dispatched: !preDispatch,
      httpStatus: 504,
      message: safeMsg || 'Upstream provider request timed out.',
      providerCode,
      upstreamModelId,
      providerRequestId,
      retryAfterMs: null,
    });
  }

  // Rule D: Provider network error — retry/fallback ONLY if proven not submitted/processed.
  if (
    /\b(fetch failed|econnrefused|econnreset|enotfound|eai_again|ehostunreach|enetunreach|socket hang up|network error|dns)\b/.test(
      lower,
    )
  ) {
    const provenNotDispatched =
      context.dispatched === false || isProvenPreDispatchNetworkError(rawMsg);
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_NETWORK_ERROR',
      retryable: provenNotDispatched,
      fallbackEligible: provenNotDispatched,
      outcomeUncertain: !provenNotDispatched,
      isCustomerAuth: false,
      dispatched: !provenNotDispatched,
      httpStatus: 503,
      message: safeMsg || 'Network failure while communicating with upstream provider.',
      providerCode,
      upstreamModelId,
      providerRequestId,
      retryAfterMs: null,
    });
  }

  // Rule E (ambiguous 502/504) vs explicit unavailable (503)
  if (status === 503) {
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_SERVER_ERROR',
      retryable: true,
      fallbackEligible: true,
      outcomeUncertain: false,
      isCustomerAuth: false,
      dispatched,
      httpStatus: 503,
      message: safeMsg || 'Upstream provider returned 503 Service Unavailable.',
      providerCode,
      upstreamModelId,
      providerRequestId,
      retryAfterMs,
    });
  }

  if (status !== null && status >= 500 && status <= 599) {
    // 500/502/504: outcome may be uncertain on upstream side — fail safe, no auto retry/fallback.
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_SERVER_ERROR',
      retryable: false,
      fallbackEligible: false,
      outcomeUncertain: true,
      isCustomerAuth: false,
      dispatched,
      httpStatus: status,
      message: safeMsg || 'Upstream provider returned an ambiguous server error.',
      providerCode,
      upstreamModelId,
      providerRequestId,
      retryAfterMs: null,
    });
  }

  return new NormalizedProviderErrorInstance({
    code: 'UPSTREAM_UNAVAILABLE',
    retryable: false,
    fallbackEligible: false,
    outcomeUncertain: true,
    isCustomerAuth: false,
    dispatched,
    httpStatus: status && status >= 400 ? status : 502,
    message: safeMsg || 'Upstream provider outcome is unknown.',
    providerCode,
    upstreamModelId,
    providerRequestId,
    retryAfterMs: null,
  });
}

export interface ProviderConfigStatus {
  providerCode: string;
  displayName: string;
  providerType: 'gemini' | 'openai-compatible' | 'openrouter' | 'custom';
  enabled: boolean;
  configured: boolean;
  ready: boolean;
  defaultModel: string | null;
  hasBaseUrl: boolean;
  missingFields: string[];
  issues: string[];
}

export interface TechnicalResearchCitation {
  title: string;
  url: string;
}

export interface TechnicalResearchRequest {
  query: string;
  technologyStack?: string[];
  locale?: string;
  upstreamModelId?: string;
}

export interface TechnicalResearchResponse {
  providerCode: string;
  upstreamModelId: string;
  answer: string;
  citations: TechnicalResearchCitation[];
  usage: ProviderUsageMetadata;
  totalLatencyMs: number;
}

export interface ProviderAdapter {
  readonly providerCode: string;
  readonly displayName?: string;
  readonly enabled?: boolean;
  readonly ready?: boolean;
  readonly defaultModel?: string;
  readonly supportsVision: boolean;
  readonly supportsStreaming: boolean;
  readonly supportsWebSearch?: boolean;
  readonly supportedModelMap?: Readonly<Record<string, string>>;
  listSupportedModels?(): readonly string[];
  supportsModel?(modelId: string): boolean;
  chatComplete(request: ChatCompletionRequest): Promise<ChatCompletionResponse>;
  chatStream(request: ChatCompletionRequest): AsyncIterable<StreamingChatChunk>;
  researchDocs?(request: TechnicalResearchRequest): Promise<TechnicalResearchResponse>;
  healthCheck(): Promise<ProviderHealthReport>;
}

/**
 * Checks whether an adapter explicitly supports a requested model code or upstream model ID.
 * If an adapter declares neither supportsModel() nor supportedModelMap nor defaultModel, returns false (fail-closed).
 */
export function adapterSupportsModel(adapter: ProviderAdapter, modelId: string): boolean {
  if (typeof adapter.supportsModel === 'function') {
    return adapter.supportsModel(modelId);
  }
  if (adapter.supportedModelMap) {
    if (modelId in adapter.supportedModelMap) return true;
    return Object.values(adapter.supportedModelMap).includes(modelId);
  }
  if (adapter.defaultModel && adapter.defaultModel === modelId) {
    return true;
  }
  return false;
}

export interface VoiceProviderSessionUsage {
  providerSessionId: string;
  audioInputSeconds: number;
  audioOutputSeconds: number;
  providerCostMinor: bigint;
}

export interface VoiceProviderAdapter {
  readonly providerCode: string;
  readonly isVerified: boolean;
  readonly supportedUpstreamModels: readonly string[];
  healthCheck(): Promise<ProviderHealthReport>;
}

export interface MediaProviderAdapter {
  readonly providerCode: string;
  readonly mediaType: 'IMAGE' | 'VIDEO';
  readonly isVerified: boolean;
  readonly supportedModels: readonly string[];
  healthCheck(): Promise<ProviderHealthReport>;
}

function isAdapterReady(adapter: ProviderAdapter): boolean {
  return adapter.enabled !== false && adapter.ready !== false;
}

/**
 * Explicit provider registry: defines typed adapter contracts and guarantees
 * zero fake/simulated text, voice, image, or video generations until real provider adapters are verified.
 */
export class ProviderRegistry {
  private readonly adapters = new Map<string, ProviderAdapter>();
  private readonly configStatuses = new Map<string, ProviderConfigStatus>();
  private readonly voiceAdapters = new Map<string, VoiceProviderAdapter>();
  private readonly mediaAdapters = new Map<string, MediaProviderAdapter>();

  public register(adapter: ProviderAdapter): void {
    this.adapters.set(adapter.providerCode, adapter);
  }

  public unregister(providerCode: string): void {
    this.adapters.delete(providerCode);
  }

  public registerConfigStatus(status: ProviderConfigStatus): void {
    const safeStatus: ProviderConfigStatus = {
      ...status,
      // Incomplete or disabled providers MUST NEVER report ready=true
      ready: status.enabled && status.configured && status.missingFields.length === 0 && status.issues.length === 0,
    };
    this.configStatuses.set(status.providerCode, safeStatus);
  }

  public getConfigStatuses(): ProviderConfigStatus[] {
    return [...this.configStatuses.values()];
  }

  public getAdapter(providerCode: string): ProviderAdapter | undefined {
    return this.adapters.get(providerCode);
  }

  public getReadyAdapter(providerCode: string): ProviderAdapter | undefined {
    const adapter = this.adapters.get(providerCode);
    if (!adapter || !isAdapterReady(adapter)) return undefined;
    return adapter;
  }

  public hasConnectedProviders(): boolean {
    return this.listReadyAdapters().length > 0;
  }

  public listConnectedAdapters(): ProviderAdapter[] {
    return [...this.adapters.values()];
  }

  public listReadyAdapters(): ProviderAdapter[] {
    return [...this.adapters.values()].filter(isAdapterReady);
  }

  public findResearchAdapter(): ProviderAdapter | undefined {
    return this.listReadyAdapters().find(
      (adapter) => adapter.supportsWebSearch && typeof adapter.researchDocs === 'function',
    );
  }

  public registerVoiceAdapter(adapter: VoiceProviderAdapter): void {
    this.voiceAdapters.set(adapter.providerCode, adapter);
  }

  public unregisterVoiceAdapter(providerCode: string): void {
    this.voiceAdapters.delete(providerCode);
  }

  public getVoiceAdapter(providerCode: string): VoiceProviderAdapter | undefined {
    return this.voiceAdapters.get(providerCode);
  }

  public isVoiceModelProviderVerified(providerCode: string, upstreamModelId: string): boolean {
    const adapter = this.voiceAdapters.get(providerCode);
    if (!adapter || !adapter.isVerified) return false;
    return adapter.supportedUpstreamModels.includes(upstreamModelId);
  }

  public registerMediaAdapter(adapter: MediaProviderAdapter): void {
    this.mediaAdapters.set(`${adapter.mediaType}:${adapter.providerCode}`, adapter);
  }

  public unregisterMediaAdapter(mediaType: 'IMAGE' | 'VIDEO', providerCode: string): void {
    this.mediaAdapters.delete(`${mediaType}:${providerCode}`);
  }

  public listVerifiedMediaAdapters(mediaType: 'IMAGE' | 'VIDEO'): MediaProviderAdapter[] {
    return [...this.mediaAdapters.values()].filter(
      (a) => a.mediaType === mediaType && a.isVerified,
    );
  }

  public findVerifiedMediaAdapter(
    mediaType: 'IMAGE' | 'VIDEO',
    modelCode?: string,
  ): MediaProviderAdapter | undefined {
    const candidates = this.listVerifiedMediaAdapters(mediaType);
    if (!modelCode) return candidates[0];
    return candidates.find((a) => a.supportedModels.includes(modelCode));
  }

  public async getHealthReports(): Promise<ProviderHealthReport[]> {
    const reports: ProviderHealthReport[] = [];
    if (this.adapters.size === 0) {
      reports.push({
        providerCode: 'none',
        status: 'UNCONFIGURED',
        checkedAt: new Date().toISOString(),
        latencyMs: null,
        message:
          'No upstream AI text provider adapter is connected yet. Configure GEMINI_API_KEY or OPENAI_COMPAT_* environment variables on the server.',
      });
    } else {
      reports.push(...(await Promise.all([...this.adapters.values()].map((adapter) => adapter.healthCheck()))));
    }

    if (this.voiceAdapters.size === 0) {
      reports.push({
        providerCode: 'voice-upstream-unconfigured',
        status: 'UNCONFIGURED',
        checkedAt: new Date().toISOString(),
        latencyMs: null,
        message:
          'No verified upstream voice provider adapter is configured yet. Voice quota entitlements and overage accounting are ready; live voice execution requires a verified adapter.',
      });
    } else {
      reports.push(
        ...(await Promise.all([...this.voiceAdapters.values()].map((adapter) => adapter.healthCheck()))),
      );
    }

    const imageAdapters = this.listVerifiedMediaAdapters('IMAGE');
    if (imageAdapters.length === 0) {
      reports.push({
        providerCode: 'image-engine-unconfigured',
        status: 'UNCONFIGURED',
        checkedAt: new Date().toISOString(),
        latencyMs: null,
        message:
          'No verified image generation engine adapter is connected yet. Image quotas and paid wallet overage accounting are ready; fabricated generations are strictly disabled.',
      });
    } else {
      reports.push(...(await Promise.all(imageAdapters.map((a) => a.healthCheck()))));
    }

    const videoAdapters = this.listVerifiedMediaAdapters('VIDEO');
    if (videoAdapters.length === 0) {
      reports.push({
        providerCode: 'video-engine-unconfigured',
        status: 'UNCONFIGURED',
        checkedAt: new Date().toISOString(),
        latencyMs: null,
        message:
          'No verified video generation engine adapter is connected yet. Video quotas and paid wallet overage accounting are ready; fabricated generations are strictly disabled.',
      });
    } else {
      reports.push(...(await Promise.all(videoAdapters.map((a) => a.healthCheck()))));
    }

    return reports;
  }

  public assertProviderAvailable(): ProviderAdapter {
    const first = this.listReadyAdapters()[0];
    if (!first) {
      throw new AppError(
        501,
        'PROVIDER_NOT_CONNECTED',
        'No upstream AI provider is connected and ready. Request validation and ledger reservation paths are ready; upstream execution awaits provider integration.',
      );
    }
    return first;
  }
}

