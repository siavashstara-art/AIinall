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
}

export interface ChatCompletionResponse {
  providerRequestId: string;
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
  outcomeUncertain: boolean;
  httpStatus: number;
  message: string;
  providerCode: string;
}

export class NormalizedProviderErrorInstance extends Error implements NormalizedProviderError {
  public readonly code: NormalizedProviderErrorCode;
  public readonly retryable: boolean;
  public readonly outcomeUncertain: boolean;
  public readonly httpStatus: number;
  public readonly providerCode: string;

  constructor(details: NormalizedProviderError) {
    super(details.message);
    this.name = 'NormalizedProviderError';
    this.code = details.code;
    this.retryable = details.retryable;
    this.outcomeUncertain = details.outcomeUncertain;
    this.httpStatus = details.httpStatus;
    this.providerCode = details.providerCode;
  }
}

export function isNormalizedProviderError(err: unknown): err is NormalizedProviderErrorInstance {
  return err instanceof NormalizedProviderErrorInstance;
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

export function classifyProviderError(
  err: unknown,
  providerCode: string,
  extraSecrets: Array<string | undefined | null> = [],
): NormalizedProviderErrorInstance {
  if (isNormalizedProviderError(err)) {
    return new NormalizedProviderErrorInstance({
      ...err,
      message: redactSecrets(err.message, extraSecrets),
      providerCode: err.providerCode || providerCode,
    });
  }

  const rawMsg = err instanceof Error ? err.message : String(err ?? 'Unknown provider error');
  const safeMsg = redactSecrets(rawMsg, extraSecrets).slice(0, 400);
  const lower = rawMsg.toLowerCase();
  const errName = err instanceof Error ? err.name : '';
  const status = extractHttpStatus(err);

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
      outcomeUncertain: false,
      httpStatus: status ?? 401,
      message: safeMsg || 'Upstream provider authentication failed.',
      providerCode,
    });
  }

  if (status === 429 || /\b(rate limit|too many requests|quota exceeded|resource_exhausted)\b/.test(lower)) {
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_RATE_LIMITED',
      retryable: true,
      outcomeUncertain: false,
      httpStatus: 429,
      message: safeMsg || 'Upstream provider rate limit exceeded.',
      providerCode,
    });
  }

  if (
    errName === 'AbortError' ||
    errName === 'TimeoutError' ||
    /\b(timeout|timed out|deadline exceeded|etimedout|aborted)\b/.test(lower)
  ) {
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_TIMEOUT',
      retryable: true,
      outcomeUncertain: true,
      httpStatus: 504,
      message: safeMsg || 'Upstream provider request timed out.',
      providerCode,
    });
  }

  if (
    /\b(fetch failed|econnrefused|econnreset|enotfound|ehostunreach|enetunreach|socket hang up|network error|dns)\b/.test(
      lower,
    )
  ) {
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_NETWORK_ERROR',
      retryable: true,
      outcomeUncertain: true,
      httpStatus: 503,
      message: safeMsg || 'Network failure while communicating with upstream provider.',
      providerCode,
    });
  }

  if (status === 400 || status === 404 || status === 422) {
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_BAD_REQUEST',
      retryable: false,
      outcomeUncertain: false,
      httpStatus: status,
      message: safeMsg || 'Upstream provider rejected request parameters.',
      providerCode,
    });
  }

  if (status !== null && status >= 500 && status <= 599) {
    return new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_SERVER_ERROR',
      retryable: true,
      outcomeUncertain: status === 502 || status === 504,
      httpStatus: status,
      message: safeMsg || 'Upstream provider returned a server error.',
      providerCode,
    });
  }

  return new NormalizedProviderErrorInstance({
    code: 'UPSTREAM_UNAVAILABLE',
    retryable: true,
    outcomeUncertain: true,
    httpStatus: status && status >= 400 ? status : 502,
    message: safeMsg || 'Upstream provider is currently unavailable.',
    providerCode,
  });
}

export interface ProviderConfigStatus {
  providerCode: string;
  displayName: string;
  providerType: 'gemini' | 'openai-compatible' | 'custom';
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
  chatComplete(request: ChatCompletionRequest): Promise<ChatCompletionResponse>;
  chatStream(request: ChatCompletionRequest): AsyncIterable<StreamingChatChunk>;
  researchDocs?(request: TechnicalResearchRequest): Promise<TechnicalResearchResponse>;
  healthCheck(): Promise<ProviderHealthReport>;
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

