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
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_RATE_LIMITED'
  | 'UPSTREAM_UNAVAILABLE'
  | 'UPSTREAM_BAD_REQUEST'
  | 'UPSTREAM_NETWORK_UNCERTAIN';

export interface NormalizedProviderError {
  code: NormalizedProviderErrorCode;
  retryable: boolean;
  outcomeUncertain: boolean;
  httpStatus: number;
  message: string;
  providerCode: string;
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

/**
 * Explicit provider registry: defines typed adapter contracts and guarantees
 * zero fake/simulated text, voice, image, or video generations until real provider adapters are verified.
 */
export class ProviderRegistry {
  private readonly adapters = new Map<string, ProviderAdapter>();
  private readonly voiceAdapters = new Map<string, VoiceProviderAdapter>();
  private readonly mediaAdapters = new Map<string, MediaProviderAdapter>();

  public register(adapter: ProviderAdapter): void {
    this.adapters.set(adapter.providerCode, adapter);
  }

  public getAdapter(providerCode: string): ProviderAdapter | undefined {
    return this.adapters.get(providerCode);
  }

  public hasConnectedProviders(): boolean {
    return this.adapters.size > 0;
  }

  public listConnectedAdapters(): ProviderAdapter[] {
    return [...this.adapters.values()];
  }

  public findResearchAdapter(): ProviderAdapter | undefined {
    return [...this.adapters.values()].find(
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
          'No upstream AI text provider adapter is connected yet. Provider adapters are implemented in the next integration stage.',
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
    const first = [...this.adapters.values()][0];
    if (!first) {
      throw new AppError(
        501,
        'PROVIDER_NOT_CONNECTED',
        'No upstream AI provider is connected. Request validation and ledger reservation paths are ready; upstream execution awaits provider integration.',
      );
    }
    return first;
  }
}

