import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { AppError } from '../configuration/errors.js';
import {
  classifyProviderError,
  isPlaceholderSecret,
  type ChatCompletionRequest,
  type ChatCompletionResponse,
  type ProviderAdapter,
  type ProviderConfigStatus,
  type ProviderHealthReport,
  type StreamingChatChunk,
  type TechnicalResearchCitation,
  type TechnicalResearchRequest,
  type TechnicalResearchResponse,
} from './contracts.js';

/**
 * Valid non-deprecated Gemini models mapped to TAVANA AI platform model codes.
 * Uses only free-tier-accessible Interactions API models (`gemini-4-hydrogen` and `gemini-3.5-flash-lite`)
 * unless explicitly overridden by a verified paid deployment.
 */
export const GEMINI_MODEL_ROUTING_MAP: Readonly<Record<string, string>> = {
  'tavana-fast-lite': 'gemini-3.5-flash-lite',
  'tavana-balanced-core': 'gemini-4-hydrogen',
  'tavana-quality-pro': 'gemini-4-hydrogen',
  'gemini-4-hydrogen': 'gemini-4-hydrogen',
  'gemini-3.5-flash-lite': 'gemini-3.5-flash-lite',
};

function estimateTokensFallback(text: string): number {
  return Math.max(1, Math.ceil(text.length / 3.5));
}

function extractUsageFromInteraction(
  interaction: unknown,
  inputText: string,
  outputText: string,
): { inputTokens: number; outputTokens: number; totalTokens: number; meteringStatus: 'EXACT' | 'ESTIMATED' } {
  const usage = (interaction as { usage?: Record<string, unknown> } | null)?.usage;
  if (usage) {
    const rawIn = Number(
      usage.total_input_tokens ?? usage.input_tokens ?? usage.prompt_token_count ?? 0,
    );
    const rawOut = Number(
      usage.total_output_tokens ?? usage.output_tokens ?? usage.candidates_token_count ?? 0,
    );
    if (Number.isFinite(rawIn) && Number.isFinite(rawOut) && (rawIn > 0 || rawOut > 0)) {
      const inputTokens = Math.max(1, Math.round(rawIn));
      const outputTokens = Math.max(1, Math.round(rawOut));
      return {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
        meteringStatus: 'EXACT',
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
  };
}

function extractCitationsFromInteraction(interaction: unknown): TechnicalResearchCitation[] {
  const seen = new Set<string>();
  const citations: TechnicalResearchCitation[] = [];
  const steps = (interaction as { steps?: Array<Record<string, unknown>> } | null)?.steps ?? [];

  for (const step of steps) {
    if (step.type !== 'model_output') continue;
    const content = Array.isArray(step.content) ? (step.content as Array<Record<string, unknown>>) : [];
    for (const block of content) {
      if (block.type !== 'text') continue;
      const annotations = Array.isArray(block.annotations)
        ? (block.annotations as Array<Record<string, unknown>>)
        : [];
      for (const ann of annotations) {
        if (ann.type === 'url_citation' && typeof ann.url === 'string') {
          try {
            const parsed = new URL(ann.url);
            if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
            if (seen.has(parsed.href)) continue;
            seen.add(parsed.href);
            citations.push({
              url: parsed.href,
              title: typeof ann.title === 'string' && ann.title.trim() ? ann.title.trim() : parsed.hostname,
            });
          } catch {
            // Skip malformed citation URLs
          }
        }
      }
    }
  }

  return citations;
}

export interface GeminiConfigValidationInput {
  enabled?: boolean;
  apiKey?: string | undefined;
  defaultModel?: string | undefined;
}

export function getGeminiConfigStatus(input: GeminiConfigValidationInput): ProviderConfigStatus {
  const enabled = Boolean(input.enabled);
  const missingFields: string[] = [];
  const issues: string[] = [];
  const trimmedKey = input.apiKey?.trim();
  const defaultModel = input.defaultModel?.trim() || 'gemini-4-hydrogen';

  if (!trimmedKey) {
    missingFields.push('GEMINI_API_KEY');
  } else if (isPlaceholderSecret(trimmedKey)) {
    issues.push('GEMINI_API_KEY is invalid or uses a placeholder value.');
  }

  const configured = missingFields.length === 0 && issues.length === 0;
  return {
    providerCode: 'google-gemini',
    displayName: 'Google Gemini (Interactions API)',
    providerType: 'gemini',
    enabled,
    configured,
    ready: enabled && configured,
    defaultModel,
    hasBaseUrl: false,
    missingFields,
    issues,
  };
}

export class GeminiProviderAdapter implements ProviderAdapter {
  public readonly providerCode = 'google-gemini';
  public readonly displayName = 'Google Gemini (Interactions API)';
  public readonly enabled: boolean;
  public readonly ready: boolean;
  public readonly defaultModel: string;
  public readonly supportsVision = true;
  public readonly supportsStreaming = true;
  public readonly supportsWebSearch = true;
  public readonly supportedModelMap = GEMINI_MODEL_ROUTING_MAP;

  private readonly apiKey: string;
  private readonly ai: GoogleGenAI;
  private readonly timeoutMs: number;
  private lastVerifiedAt: string | null = null;

  constructor(
    apiKey: string,
    options?: { enabled?: boolean; defaultModel?: string; timeoutMs?: number },
  ) {
    if (isPlaceholderSecret(apiKey)) {
      throw new AppError(
        500,
        'PROVIDER_NOT_CONNECTED',
        'Valid non-placeholder GEMINI_API_KEY is required for GeminiProviderAdapter.',
      );
    }
    this.apiKey = apiKey.trim();
    this.enabled = options?.enabled !== false;
    this.ready = this.enabled;
    this.defaultModel = options?.defaultModel?.trim() || 'gemini-4-hydrogen';
    this.timeoutMs = options?.timeoutMs ?? 30000;
    this.ai = new GoogleGenAI({
      apiKey: this.apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: this.timeoutMs,
      },
    });
  }

  public listSupportedModels(): readonly string[] {
    return Object.freeze([...new Set(Object.values(GEMINI_MODEL_ROUTING_MAP))]);
  }

  public supportsModel(requestedOrUpstreamModel: string): boolean {
    if (requestedOrUpstreamModel in GEMINI_MODEL_ROUTING_MAP) return true;
    return Object.values(GEMINI_MODEL_ROUTING_MAP).includes(requestedOrUpstreamModel);
  }

  /**
   * Resolves a known model code to its verified upstream model ID.
   * NEVER silently maps unknown model IDs to a default model.
   */
  public resolveUpstreamModel(requestedCode: string): string {
    const mapped = GEMINI_MODEL_ROUTING_MAP[requestedCode];
    if (mapped) return mapped;
    throw new AppError(
      400,
      'UPSTREAM_BAD_REQUEST',
      `Gemini adapter does not support model "${requestedCode}".`,
      { providerCode: this.providerCode, requestedModel: requestedCode },
    );
  }

  public async chatComplete(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    const startedAt = Date.now();
    const upstreamModel = this.resolveUpstreamModel(request.upstreamModelId);

    if (request.signal?.aborted) {
      throw classifyProviderError(
        Object.assign(new Error('Request aborted prior to Gemini dispatch.'), { name: 'AbortError' }),
        this.providerCode,
        [this.apiKey],
        { upstreamModelId: upstreamModel, dispatched: false },
      );
    }

    const systemParts: string[] = [];
    const promptLines: string[] = [];

    for (const msg of request.messages) {
      const text = msg.content
        .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
        .map((b) => b.text)
        .join('\n');
      if (msg.role === 'system') {
        if (text.trim()) systemParts.push(text.trim());
      } else {
        promptLines.push(`${msg.role.toUpperCase()}: ${text}`);
      }
    }

    const combinedInput = promptLines.join('\n\n');

    try {
      // Verified @google/genai@2.32.0 options:
      // - automatic_continuation: false avoids hidden re-prefill billing hops
      // - retries: { strategy: 'none' } prevents SDK-hidden retries outside router accounting
      // - timeout_ms + signal abort the local HTTP transport only (server-side billing may continue!)
      const interaction = await this.ai.interactions.create(
        {
          model: upstreamModel,
          input: combinedInput,
          ...(systemParts.length > 0 ? { system_instruction: systemParts.join('\n\n') } : {}),
          store: false,
          automatic_continuation: false,
        },
        {
          timeout_ms: this.timeoutMs,
          retries: { strategy: 'none' },
          ...(request.signal ? { signal: request.signal } : {}),
        },
      );

      const outputText = (interaction.output_text ?? '').trim();
      if (!outputText) {
        const reportedEmptyId =
          typeof interaction.id === 'string' && interaction.id.trim() ? interaction.id.trim() : null;
        throw classifyProviderError(
          Object.assign(new Error(`Provider "${this.providerCode}" returned an empty completion.`), {
            status: 502,
          }),
          this.providerCode,
          [this.apiKey],
          {
            upstreamModelId: upstreamModel,
            providerRequestId: reportedEmptyId,
            dispatched: true,
          },
        );
      }
      const usage = extractUsageFromInteraction(interaction, combinedInput, outputText);
      this.lastVerifiedAt = new Date().toISOString();
      const reportedId =
        typeof interaction.id === 'string' && interaction.id.trim() ? interaction.id.trim() : null;
      return {
        providerRequestId: reportedId ?? `gemini-unknown-id-${crypto.randomUUID()}`,
        providerRequestIdReported: reportedId,
        upstreamModelId: upstreamModel,
        outputText,
        finishReason: 'stop',
        usage,
        ttftMs: Date.now() - startedAt,
        totalLatencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      throw classifyProviderError(err, this.providerCode, [this.apiKey], {
        upstreamModelId: upstreamModel,
        dispatched: true,
      });
    }
  }

  public async *chatStream(request: ChatCompletionRequest): AsyncIterable<StreamingChatChunk> {
    const res = await this.chatComplete(request);
    yield {
      eventType: 'delta',
      textDelta: res.outputText,
      providerRequestId: res.providerRequestId,
    };
    yield {
      eventType: 'usage',
      usage: res.usage,
      providerRequestId: res.providerRequestId,
    };
    yield {
      eventType: 'completed',
      finishReason: res.finishReason,
      providerRequestId: res.providerRequestId,
    };
  }

  public async researchDocs(request: TechnicalResearchRequest): Promise<TechnicalResearchResponse> {
    const startedAt = Date.now();
    const upstreamModel = this.resolveUpstreamModel(request.upstreamModelId ?? this.defaultModel);
    const stackContext =
      request.technologyStack && request.technologyStack.length > 0
        ? `Project technologies: ${request.technologyStack.join(', ')}.`
        : '';

    const systemInstruction = [
      'You are a Principal Software Engineer conducting real-time technical documentation research.',
      'Search official documentation and authoritative engineering references using Google Search.',
      'Always distinguish between library/framework versions and explicitly warn against deprecated or obsolete workarounds.',
      'Cite official docs (Node.js, TypeScript, React, Python, Kotlin, Java, Gradle, Fastify, Prisma, etc.) clearly.',
      request.locale ? `Respond in language code "${request.locale}" while preserving exact code, error messages, and version numbers in English.` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const fullQuery = `${stackContext}\n\nTechnical query / error / stack trace:\n${request.query}`.trim();

    try {
      const interaction = await this.ai.interactions.create(
        {
          model: upstreamModel,
          input: fullQuery,
          system_instruction: systemInstruction,
          tools: [{ type: 'google_search' }],
          store: false,
          automatic_continuation: false,
        },
        {
          timeout_ms: this.timeoutMs,
          retries: { strategy: 'none' },
        },
      );

      const answer = (interaction.output_text ?? '').trim();
      const citations = extractCitationsFromInteraction(interaction);
      const usage = extractUsageFromInteraction(interaction, fullQuery, answer);
      this.lastVerifiedAt = new Date().toISOString();

      return {
        providerCode: this.providerCode,
        upstreamModelId: upstreamModel,
        answer,
        citations,
        usage,
        totalLatencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      throw classifyProviderError(err, this.providerCode, [this.apiKey], {
        upstreamModelId: upstreamModel,
        dispatched: true,
      });
    }
  }

  public async healthCheck(): Promise<ProviderHealthReport> {
    if (!this.enabled || !this.ready) {
      return {
        providerCode: this.providerCode,
        status: 'UNCONFIGURED',
        checkedAt: new Date().toISOString(),
        latencyMs: null,
        message: 'Google Gemini provider is disabled.',
      };
    }
    return {
      providerCode: this.providerCode,
      status: this.lastVerifiedAt ? 'HEALTHY' : 'DEGRADED',
      checkedAt: new Date().toISOString(),
      latencyMs: null,
      message: this.lastVerifiedAt
        ? `Google Gemini configured and last verified at ${this.lastVerifiedAt}.`
        : 'Google Gemini API key is configured server-side; live upstream connectivity has not been verified by a real request yet.',
    };
  }
}

export function createGeminiProviderIfConfigured(env: NodeJS.ProcessEnv = process.env): GeminiProviderAdapter | null {
  const rawEnabled = env.GEMINI_ENABLED?.trim().toLowerCase();
  if (rawEnabled === 'false' || rawEnabled === '0' || rawEnabled === 'no') {
    return null;
  }
  const key = env.GEMINI_API_KEY?.trim();
  if (isPlaceholderSecret(key)) {
    return null;
  }
  return new GeminiProviderAdapter(key!, {
    enabled: true,
    defaultModel: env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen',
  });
}
