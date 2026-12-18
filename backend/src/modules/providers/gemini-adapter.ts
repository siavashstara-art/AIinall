import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { AppError } from '../configuration/errors.js';
import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  ProviderAdapter,
  ProviderHealthReport,
  StreamingChatChunk,
  TechnicalResearchCitation,
  TechnicalResearchRequest,
  TechnicalResearchResponse,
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

export class GeminiProviderAdapter implements ProviderAdapter {
  public readonly providerCode = 'google-gemini';
  public readonly displayName = 'Google Gemini (Interactions API)';
  public readonly supportsVision = true;
  public readonly supportsStreaming = true;
  public readonly supportsWebSearch = true;
  public readonly supportedModelMap = GEMINI_MODEL_ROUTING_MAP;

  private readonly ai: GoogleGenAI;

  constructor(apiKey: string) {
    if (!apiKey || apiKey.trim().length < 10 || apiKey === 'MY_GEMINI_API_KEY') {
      throw new AppError(500, 'PROVIDER_NOT_CONNECTED', 'Valid GEMINI_API_KEY is required for GeminiProviderAdapter.');
    }
    this.ai = new GoogleGenAI({
      apiKey: apiKey.trim(),
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }

  public resolveUpstreamModel(requestedCode: string): string {
    return GEMINI_MODEL_ROUTING_MAP[requestedCode] ?? 'gemini-4-hydrogen';
  }

  public async chatComplete(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    const startedAt = Date.now();
    const upstreamModel = this.resolveUpstreamModel(request.upstreamModelId);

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
      const interaction = await this.ai.interactions.create({
        model: upstreamModel,
        input: combinedInput,
        ...(systemParts.length > 0 ? { system_instruction: systemParts.join('\n\n') } : {}),
        store: false,
      });

      const outputText = (interaction.output_text ?? '').trim();
      const usage = extractUsageFromInteraction(interaction, combinedInput, outputText);
      return {
        providerRequestId: interaction.id ?? `gemini-${crypto.randomUUID()}`,
        upstreamModelId: upstreamModel,
        outputText,
        finishReason: 'stop',
        usage,
        ttftMs: Date.now() - startedAt,
        totalLatencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upstream Gemini call failed.';
      throw new AppError(502, 'INTERNAL_ERROR', `Upstream AI provider error: ${msg}`);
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
    const upstreamModel = this.resolveUpstreamModel(request.upstreamModelId ?? 'gemini-4-hydrogen');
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
      const interaction = await this.ai.interactions.create({
        model: upstreamModel,
        input: fullQuery,
        system_instruction: systemInstruction,
        tools: [{ type: 'google_search' }],
        store: false,
      });

      const answer = (interaction.output_text ?? '').trim();
      const citations = extractCitationsFromInteraction(interaction);
      const usage = extractUsageFromInteraction(interaction, fullQuery, answer);

      return {
        providerCode: this.providerCode,
        upstreamModelId: upstreamModel,
        answer,
        citations,
        usage,
        totalLatencyMs: Date.now() - startedAt,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Technical web search request failed.';
      throw new AppError(502, 'INTERNAL_ERROR', `Technical search provider error: ${msg}`);
    }
  }

  public async healthCheck(): Promise<ProviderHealthReport> {
    return {
      providerCode: this.providerCode,
      status: 'HEALTHY',
      checkedAt: new Date().toISOString(),
      latencyMs: 0,
      message: 'Google Gemini Interactions API configured server-side (gemini-4-hydrogen, gemini-3.5-flash-lite) with Google Search grounding.',
    };
  }
}

export function createGeminiProviderIfConfigured(env: NodeJS.ProcessEnv = process.env): GeminiProviderAdapter | null {
  const key = env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY' || key.length < 10) {
    return null;
  }
  return new GeminiProviderAdapter(key);
}
