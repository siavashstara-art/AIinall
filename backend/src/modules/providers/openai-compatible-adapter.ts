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

export interface OpenAICompatibleAdapterOptions {
  providerCode?: string;
  displayName?: string;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  supportedModelMap?: Readonly<Record<string, string>>;
  timeoutMs?: number;
  enabled?: boolean;
  supportsVision?: boolean;
  supportsStreaming?: boolean;
  requireHttps?: boolean;
  fetchImpl?: typeof fetch;
}

export interface OpenAICompatibleConfigValidationInput {
  enabled?: boolean;
  providerCode?: string | undefined;
  displayName?: string | undefined;
  baseUrl?: string | undefined;
  apiKey?: string | undefined;
  defaultModel?: string | undefined;
  requireHttps?: boolean;
}

function estimateTokensFallback(text: string): number {
  return Math.max(1, Math.ceil(text.length / 3.5));
}

function isPlaceholderUrl(rawUrl: string): boolean {
  const lower = rawUrl.toLowerCase();
  return (
    lower.includes('example.com') ||
    lower.includes('your-provider') ||
    lower.includes('placeholder') ||
    lower.includes('changeme')
  );
}

export function validateOpenAICompatibleBaseUrl(
  rawUrl: string | undefined,
  options?: { requireHttps?: boolean },
): { valid: boolean; normalizedUrl: string | null; issue: string | null } {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: null, issue: 'OPENAI_COMPAT_BASE_URL is required.' };
  }
  if (isPlaceholderUrl(trimmed)) {
    return {
      valid: false,
      normalizedUrl: null,
      issue: 'OPENAI_COMPAT_BASE_URL must not use a placeholder domain.',
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalizedUrl: null, issue: 'OPENAI_COMPAT_BASE_URL is not a valid URL.' };
  }
  if (parsed.username || parsed.password) {
    return {
      valid: false,
      normalizedUrl: null,
      issue: 'OPENAI_COMPAT_BASE_URL must not embed credentials.',
    };
  }
  if (options?.requireHttps) {
    if (parsed.protocol !== 'https:') {
      return {
        valid: false,
        normalizedUrl: null,
        issue: 'OPENAI_COMPAT_BASE_URL must use HTTPS in production.',
      };
    }
  } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      normalizedUrl: null,
      issue: 'OPENAI_COMPAT_BASE_URL must use http:// or https://.',
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.href.replace(/\/+$/, ''),
    issue: null,
  };
}

export function getOpenAICompatibleConfigStatus(
  input: OpenAICompatibleConfigValidationInput,
): ProviderConfigStatus {
  const enabled = Boolean(input.enabled);
  const providerCode = input.providerCode?.trim() || 'openai-compatible';
  const displayName = input.displayName?.trim() || 'OpenAI-Compatible Provider';
  const missingFields: string[] = [];
  const issues: string[] = [];

  const urlCheck = validateOpenAICompatibleBaseUrl(input.baseUrl, {
    requireHttps: input.requireHttps,
  });
  if (!input.baseUrl?.trim()) {
    missingFields.push('OPENAI_COMPAT_BASE_URL');
  } else if (!urlCheck.valid && urlCheck.issue) {
    issues.push(urlCheck.issue);
  }

  const trimmedKey = input.apiKey?.trim();
  if (!trimmedKey) {
    missingFields.push('OPENAI_COMPAT_API_KEY');
  } else if (isPlaceholderSecret(trimmedKey)) {
    issues.push('OPENAI_COMPAT_API_KEY is invalid or uses a placeholder value.');
  }

  const defaultModel = input.defaultModel?.trim() || null;
  if (!defaultModel) {
    missingFields.push('OPENAI_COMPAT_MODEL');
  }

  const configured = missingFields.length === 0 && issues.length === 0;
  return {
    providerCode,
    displayName,
    providerType: 'openai-compatible',
    enabled,
    configured,
    ready: enabled && configured,
    defaultModel,
    hasBaseUrl: urlCheck.valid,
    missingFields,
    issues,
  };
}

function mapFinishReason(raw: unknown): ChatCompletionResponse['finishReason'] {
  if (raw === 'stop') return 'stop';
  if (raw === 'length') return 'length';
  if (raw === 'content_filter') return 'content_filter';
  return 'unknown';
}

function extractOpenAIUsage(
  payload: Record<string, unknown>,
  inputText: string,
  outputText: string,
): ProviderUsageMetadata {
  const usage = payload.usage as Record<string, unknown> | undefined;
  if (usage) {
    const rawIn = Number(usage.prompt_tokens ?? usage.input_tokens ?? NaN);
    const rawOut = Number(usage.completion_tokens ?? usage.output_tokens ?? NaN);
    if (Number.isFinite(rawIn) && Number.isFinite(rawOut) && (rawIn > 0 || rawOut > 0)) {
      const inputTokens = Math.max(0, Math.round(rawIn));
      const outputTokens = Math.max(0, Math.round(rawOut));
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

function extractHttpError(
  status: number,
  bodyText: string,
  providerCode: string,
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
  const err = new Error(safeDetail || `HTTP ${status} from ${providerCode}`) as Error & {
    status: number;
  };
  err.status = status;
  return classifyProviderError(err, providerCode, [apiKey], {
    upstreamModelId: meta.upstreamModelId ?? null,
    providerRequestId: meta.providerRequestId ?? null,
    retryAfterMs: meta.retryAfterMs ?? null,
    dispatched: true,
  });
}

function createLinkedAbortController(timeoutMs: number, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    const err = new Error(`Upstream request timed out after ${timeoutMs}ms.`);
    err.name = 'TimeoutError';
    controller.abort(err);
  }, timeoutMs);

  const onExternalAbort = () => {
    const err = new Error('Upstream request aborted by caller.');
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

/**
 * Independent OpenAI-compatible HTTP chat completions adapter.
 * Strictly separate from Gemini configuration and credentials.
 */
export class OpenAICompatibleProviderAdapter implements ProviderAdapter {
  public readonly providerCode: string;
  public readonly displayName: string;
  public readonly enabled: boolean;
  public readonly ready: boolean;
  public readonly defaultModel: string;
  public readonly supportsVision: boolean;
  public readonly supportsStreaming: boolean;
  public readonly supportedModelMap: Readonly<Record<string, string>>;

  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private lastVerifiedAt: string | null = null;

  constructor(options: OpenAICompatibleAdapterOptions) {
    const urlCheck = validateOpenAICompatibleBaseUrl(options.baseUrl, {
      requireHttps: options.requireHttps,
    });
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      throw new AppError(
        500,
        'PROVIDER_NOT_CONNECTED',
        urlCheck.issue ?? 'Invalid OPENAI_COMPAT_BASE_URL.',
      );
    }
    if (isPlaceholderSecret(options.apiKey)) {
      throw new AppError(
        500,
        'PROVIDER_NOT_CONNECTED',
        'Valid non-placeholder OPENAI_COMPAT_API_KEY is required.',
      );
    }
    const defaultModel = options.defaultModel?.trim();
    if (!defaultModel) {
      throw new AppError(
        500,
        'PROVIDER_NOT_CONNECTED',
        'OPENAI_COMPAT_MODEL is required.',
      );
    }

    this.providerCode = options.providerCode?.trim() || 'openai-compatible';
    this.displayName = options.displayName?.trim() || 'OpenAI-Compatible Provider';
    this.enabled = options.enabled !== false;
    this.ready = this.enabled;
    this.baseUrl = urlCheck.normalizedUrl;
    this.apiKey = options.apiKey.trim();
    this.defaultModel = defaultModel;
    this.supportedModelMap = options.supportedModelMap ?? {};
    this.timeoutMs = options.timeoutMs ?? 30000;
    this.supportsVision = Boolean(options.supportsVision);
    this.supportsStreaming = options.supportsStreaming !== false;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  public listSupportedModels(): readonly string[] {
    return Object.freeze([...new Set([this.defaultModel, ...Object.values(this.supportedModelMap)])]);
  }

  public supportsModel(requestedOrUpstreamModel: string): boolean {
    if (requestedOrUpstreamModel === this.defaultModel) return true;
    if (requestedOrUpstreamModel in this.supportedModelMap) return true;
    return Object.values(this.supportedModelMap).includes(requestedOrUpstreamModel);
  }

  /**
   * Resolves a known model code or explicit upstream model ID.
   * NEVER silently falls back unknown model IDs to defaultModel.
   */
  public resolveUpstreamModel(requestedCode: string): string {
    if (requestedCode === this.defaultModel) return this.defaultModel;
    const mapped = this.supportedModelMap[requestedCode];
    if (mapped) return mapped;
    if (Object.values(this.supportedModelMap).includes(requestedCode)) return requestedCode;
    throw new NormalizedProviderErrorInstance({
      code: 'UPSTREAM_BAD_REQUEST',
      retryable: false,
      fallbackEligible: false,
      outcomeUncertain: false,
      isCustomerAuth: false,
      dispatched: false,
      httpStatus: 400,
      message: `Provider "${this.providerCode}" does not support model "${requestedCode}".`,
      providerCode: this.providerCode,
      upstreamModelId: requestedCode,
      providerRequestId: null,
      retryAfterMs: null,
    });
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

  public async chatComplete(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    if (!this.enabled || !this.ready) {
      throw new NormalizedProviderErrorInstance({
        code: 'PROVIDER_NOT_CONNECTED',
        retryable: false,
        fallbackEligible: false,
        outcomeUncertain: false,
        isCustomerAuth: false,
        dispatched: false,
        httpStatus: 503,
        message: `Provider "${this.providerCode}" is disabled or incomplete.`,
        providerCode: this.providerCode,
        upstreamModelId: null,
        providerRequestId: null,
        retryAfterMs: null,
      });
    }

    const startedAt = Date.now();
    const upstreamModel = this.resolveUpstreamModel(request.upstreamModelId);
    if (request.signal?.aborted) {
      throw classifyProviderError(
        Object.assign(new Error('Request aborted prior to dispatch.'), { name: 'AbortError' }),
        this.providerCode,
        [this.apiKey],
        { upstreamModelId: upstreamModel, dispatched: false },
      );
    }
    const messages = this.buildMessagesPayload(request);
    const inputText = request.messages
      .flatMap((m) => m.content)
      .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
      .map((b) => b.text)
      .join('\n');

    const linked = createLinkedAbortController(this.timeoutMs, request.signal);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
          'X-Request-Id': request.requestId,
          'X-Correlation-Id': request.correlationId,
        },
        body: JSON.stringify({
          model: upstreamModel,
          messages,
          max_tokens: request.maxOutputTokens,
          stream: false,
        }),
        signal: linked.signal,
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        const retryAfterMs = parseRetryAfterMs(response.headers?.get?.('retry-after'));
        const reqId = response.headers?.get?.('x-request-id') ?? null;
        throw extractHttpError(response.status, bodyText, this.providerCode, this.apiKey, {
          upstreamModelId: upstreamModel,
          providerRequestId: reqId,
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
          message: `Provider "${this.providerCode}" returned an empty completion.`,
          providerCode: this.providerCode,
          upstreamModelId: upstreamModel,
          providerRequestId: typeof payload.id === 'string' ? payload.id : null,
          retryAfterMs: null,
        });
      }

      const totalLatencyMs = Date.now() - startedAt;
      const usage = extractOpenAIUsage(payload, inputText, outputText);
      this.lastVerifiedAt = new Date().toISOString();

      const reportedId =
        typeof payload.id === 'string' && payload.id.trim() ? payload.id.trim() : null;
      return {
        providerRequestId: reportedId ?? `${this.providerCode}-no-id-${crypto.randomUUID()}`,
        providerRequestIdReported: reportedId,
        upstreamModelId:
          typeof payload.model === 'string' && payload.model.trim()
            ? payload.model.trim()
            : upstreamModel,
        outputText,
        finishReason: mapFinishReason(firstChoice?.finish_reason),
        usage,
        ttftMs: totalLatencyMs,
        totalLatencyMs,
      };
    } catch (err) {
      if (linked.didTimeout()) {
        const timeoutErr = new Error(
          `Provider "${this.providerCode}" timed out after ${this.timeoutMs}ms.`,
        );
        timeoutErr.name = 'TimeoutError';
        throw classifyProviderError(timeoutErr, this.providerCode, [this.apiKey], {
          upstreamModelId: upstreamModel,
          dispatched: true,
        });
      }
      throw classifyProviderError(err, this.providerCode, [this.apiKey], {
        upstreamModelId: upstreamModel,
        dispatched: true,
      });
    } finally {
      linked.cleanup();
    }
  }

  public async *chatStream(request: ChatCompletionRequest): AsyncIterable<StreamingChatChunk> {
    if (!this.enabled || !this.ready) {
      throw new NormalizedProviderErrorInstance({
        code: 'PROVIDER_NOT_CONNECTED',
        retryable: false,
        fallbackEligible: false,
        outcomeUncertain: false,
        isCustomerAuth: false,
        dispatched: false,
        httpStatus: 503,
        message: `Provider "${this.providerCode}" is disabled or incomplete.`,
        providerCode: this.providerCode,
        upstreamModelId: null,
        providerRequestId: null,
        retryAfterMs: null,
      });
    }

    const upstreamModel = this.resolveUpstreamModel(request.upstreamModelId);
    if (request.signal?.aborted) {
      throw classifyProviderError(
        Object.assign(new Error('Request aborted prior to dispatch.'), { name: 'AbortError' }),
        this.providerCode,
        [this.apiKey],
        { upstreamModelId: upstreamModel, dispatched: false },
      );
    }
    const messages = this.buildMessagesPayload(request);
    const linked = createLinkedAbortController(this.timeoutMs, request.signal);

    try {
      const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          Authorization: `Bearer ${this.apiKey}`,
          'X-Request-Id': request.requestId,
          'X-Correlation-Id': request.correlationId,
        },
        body: JSON.stringify({
          model: upstreamModel,
          messages,
          max_tokens: request.maxOutputTokens,
          stream: true,
        }),
        signal: linked.signal,
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        const retryAfterMs = parseRetryAfterMs(response.headers?.get?.('retry-after'));
        const reqId = response.headers?.get?.('x-request-id') ?? null;
        throw extractHttpError(response.status, bodyText, this.providerCode, this.apiKey, {
          upstreamModelId: upstreamModel,
          providerRequestId: reqId,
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
          message: `Provider "${this.providerCode}" did not return a stream body.`,
          providerCode: this.providerCode,
          upstreamModelId: upstreamModel,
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
          if (typeof parsed.id === 'string') {
            providerRequestId = parsed.id;
          }
          const choices = Array.isArray(parsed.choices)
            ? (parsed.choices as Array<Record<string, unknown>>)
            : [];
          const first = choices[0];
          const delta = (first?.delta as { content?: unknown } | undefined)?.content;
          if (typeof delta === 'string' && delta.length > 0) {
            yield {
              eventType: 'delta',
              textDelta: delta,
              providerRequestId,
            };
          }
          if (first?.finish_reason) {
            finishReason = mapFinishReason(first.finish_reason);
          }
          if (parsed.usage && typeof parsed.usage === 'object') {
            const u = parsed.usage as Record<string, unknown>;
            const inTok = Number(u.prompt_tokens ?? u.input_tokens ?? 0);
            const outTok = Number(u.completion_tokens ?? u.output_tokens ?? 0);
            if (Number.isFinite(inTok) && Number.isFinite(outTok) && (inTok > 0 || outTok > 0)) {
              yield {
                eventType: 'usage',
                usage: {
                  inputTokens: Math.max(0, Math.round(inTok)),
                  outputTokens: Math.max(0, Math.round(outTok)),
                  totalTokens: Math.max(0, Math.round(inTok + outTok)),
                  meteringStatus: 'EXACT',
                },
                providerRequestId,
              };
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
          message: `Provider "${this.providerCode}" stream terminated prematurely without [DONE] or finish_reason.`,
          providerCode: this.providerCode,
          upstreamModelId: upstreamModel,
          providerRequestId: providerRequestId ?? null,
          retryAfterMs: null,
        });
      }

      this.lastVerifiedAt = new Date().toISOString();
      yield {
        eventType: 'completed',
        finishReason,
        providerRequestId,
      };
    } catch (err) {
      if (linked.didTimeout()) {
        const timeoutErr = new Error(
          `Provider "${this.providerCode}" stream timed out after ${this.timeoutMs}ms.`,
        );
        timeoutErr.name = 'TimeoutError';
        throw classifyProviderError(timeoutErr, this.providerCode, [this.apiKey], {
          upstreamModelId: upstreamModel,
          dispatched: true,
        });
      }
      throw classifyProviderError(err, this.providerCode, [this.apiKey], {
        upstreamModelId: upstreamModel,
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
        message: `Provider "${this.providerCode}" is disabled or missing required configuration.`,
      };
    }
    return {
      providerCode: this.providerCode,
      status: this.lastVerifiedAt ? 'HEALTHY' : 'DEGRADED',
      checkedAt: new Date().toISOString(),
      latencyMs: null,
      message: this.lastVerifiedAt
        ? `OpenAI-compatible provider "${this.providerCode}" configured and last verified at ${this.lastVerifiedAt}.`
        : `OpenAI-compatible provider "${this.providerCode}" is configured server-side; live upstream connectivity has not been verified by a real request yet.`,
    };
  }
}

export function createOpenAICompatibleProviderIfConfigured(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl?: typeof fetch,
): OpenAICompatibleProviderAdapter | null {
  const rawEnabled = env.OPENAI_COMPAT_ENABLED?.trim().toLowerCase();
  if (rawEnabled === 'false' || rawEnabled === '0' || rawEnabled === 'no') {
    return null;
  }
  const status = getOpenAICompatibleConfigStatus({
    enabled: rawEnabled ? rawEnabled === 'true' || rawEnabled === '1' || rawEnabled === 'yes' : true,
    providerCode: env.OPENAI_COMPAT_PROVIDER_CODE,
    displayName: env.OPENAI_COMPAT_DISPLAY_NAME,
    baseUrl: env.OPENAI_COMPAT_BASE_URL,
    apiKey: env.OPENAI_COMPAT_API_KEY,
    defaultModel: env.OPENAI_COMPAT_MODEL,
    requireHttps: env.NODE_ENV === 'production',
  });
  if (!status.ready || !env.OPENAI_COMPAT_BASE_URL || !env.OPENAI_COMPAT_API_KEY || !env.OPENAI_COMPAT_MODEL) {
    return null;
  }
  const parsedTimeout = env.OPENAI_COMPAT_TIMEOUT_MS
    ? Number.parseInt(env.OPENAI_COMPAT_TIMEOUT_MS, 10)
    : 30000;
  return new OpenAICompatibleProviderAdapter({
    providerCode: status.providerCode,
    displayName: status.displayName,
    baseUrl: env.OPENAI_COMPAT_BASE_URL,
    apiKey: env.OPENAI_COMPAT_API_KEY,
    defaultModel: env.OPENAI_COMPAT_MODEL,
    timeoutMs: Number.isFinite(parsedTimeout) && parsedTimeout >= 1000 ? parsedTimeout : 30000,
    enabled: true,
    requireHttps: env.NODE_ENV === 'production',
    fetchImpl,
  });
}
