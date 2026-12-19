import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { AppError } from '../src/modules/configuration/errors.js';
import { InMemoryTransactionalStore } from '../src/modules/database/memory-store.js';
import {
  classifyProviderError,
  isPlaceholderSecret,
  redactSecrets,
  type ChatCompletionRequest,
  type ChatCompletionResponse,
  type ProviderAdapter,
  type ProviderHealthReport,
  type StreamingChatChunk,
} from '../src/modules/providers/contracts.js';
import {
  GeminiProviderAdapter,
  createGeminiProviderIfConfigured,
  getGeminiConfigStatus,
} from '../src/modules/providers/gemini-adapter.js';
import {
  OpenAICompatibleProviderAdapter,
  createOpenAICompatibleProviderIfConfigured,
  getOpenAICompatibleConfigStatus,
  validateOpenAICompatibleBaseUrl,
} from '../src/modules/providers/openai-compatible-adapter.js';
import type { RouterExecutionTelemetry } from '../src/modules/routing/index.js';

function createTestConfig(extraEnv: NodeJS.ProcessEnv = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    PORT: '4010',
    HOST: '127.0.0.1',
    LOG_LEVEL: 'silent',
    SESSION_SECRET: 'test-session-secret-must-be-at-least-32-chars-long',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    RATE_LIMIT_MAX_PER_MIN: '500',
    BACKEND_STORAGE_DRIVER: 'memory',
    ...extraEnv,
  });
}

async function createRouterTestContext(extraEnv: NodeJS.ProcessEnv = {}) {
  const config = createTestConfig(extraEnv);
  const store = new InMemoryTransactionalStore();
  return buildBackendApp({ config, store, seedDefaults: true });
}

class MockProviderAdapter implements ProviderAdapter {
  public readonly supportsVision = true;
  public readonly supportsStreaming = true;
  public callCount = 0;
  public lastModel: string | null = null;

  constructor(
    public readonly providerCode: string,
    public readonly defaultModel: string,
    private readonly handler: (req: ChatCompletionRequest, callIndex: number) => Promise<ChatCompletionResponse>,
    public readonly enabled = true,
    public readonly ready = true,
  ) {}

  public async chatComplete(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    this.callCount += 1;
    this.lastModel = request.upstreamModelId;
    return this.handler(request, this.callCount);
  }

  public async *chatStream(_request: ChatCompletionRequest): AsyncIterable<StreamingChatChunk> {
    yield { eventType: 'completed', finishReason: 'stop' };
  }

  public async healthCheck(): Promise<ProviderHealthReport> {
    return {
      providerCode: this.providerCode,
      status: this.ready && this.enabled ? 'DEGRADED' : 'UNCONFIGURED',
      checkedAt: new Date().toISOString(),
      latencyMs: null,
      message: '[MOCK NETWORK] synthetic test adapter',
    };
  }
}

function makeMockResponse(providerCode: string, model: string, text: string, inputTokens = 100, outputTokens = 50): ChatCompletionResponse {
  return {
    providerRequestId: `${providerCode}-req-${crypto.randomUUID()}`,
    upstreamModelId: model,
    outputText: text,
    finishReason: 'stop',
    usage: {
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      meteringStatus: 'EXACT',
    },
    ttftMs: 12,
    totalLatencyMs: 25,
  };
}

const fastSleep = async () => {};

describe('AI Router — Script 2: Provider Management, Fallback, Security & Metering ([MOCK NETWORK] unless labeled LIVE)', () => {
  it('1. [MOCK NETWORK] Independent provider config: Gemini and OpenAI-compatible stay separate; disabled or incomplete never mark ready', () => {
    // Gemini missing key -> not ready
    const geminiMissing = getGeminiConfigStatus({ enabled: true, apiKey: '' });
    assert.equal(geminiMissing.ready, false);
    assert.equal(geminiMissing.configured, false);
    assert.ok(geminiMissing.missingFields.includes('GEMINI_API_KEY'));

    // Gemini placeholder key -> rejected
    const geminiPlaceholder = getGeminiConfigStatus({ enabled: true, apiKey: 'MY_GEMINI_API_KEY' });
    assert.equal(geminiPlaceholder.ready, false);
    assert.ok(geminiPlaceholder.issues.length > 0);
    assert.equal(createGeminiProviderIfConfigured({ GEMINI_API_KEY: 'MY_GEMINI_API_KEY' }), null);

    // Gemini valid key but disabled -> NOT ready
    const geminiDisabled = getGeminiConfigStatus({
      enabled: false,
      apiKey: 'AIzaSyFakeTestValue1234567890abcdef',
    });
    assert.equal(geminiDisabled.configured, true);
    assert.equal(geminiDisabled.ready, false);
    assert.equal(
      createGeminiProviderIfConfigured({
        GEMINI_ENABLED: 'false',
        GEMINI_API_KEY: 'AIzaSyFakeTestValue1234567890abcdef',
      }),
      null,
    );

    // OpenAI-compatible missing baseUrl/model -> not ready even when Gemini is configured
    const openAiIncomplete = getOpenAICompatibleConfigStatus({
      enabled: true,
      baseUrl: undefined,
      apiKey: 'sk-validlookingtestkey1234567890',
      defaultModel: undefined,
    });
    assert.equal(openAiIncomplete.ready, false);
    assert.ok(openAiIncomplete.missingFields.includes('OPENAI_COMPAT_BASE_URL'));
    assert.ok(openAiIncomplete.missingFields.includes('OPENAI_COMPAT_MODEL'));

    // Production requires HTTPS on OpenAI-compatible Base URL
    const httpInProd = validateOpenAICompatibleBaseUrl('http://api.internal.local/v1', {
      requireHttps: true,
    });
    assert.equal(httpInProd.valid, false);
    const credsInUrl = validateOpenAICompatibleBaseUrl('https://user:pass@api.vendor.invalid/v1', {
      requireHttps: true,
    });
    assert.equal(credsInUrl.valid, false);
    const placeholderUrl = validateOpenAICompatibleBaseUrl('https://api.example.com/v1', {
      requireHttps: true,
    });
    assert.equal(placeholderUrl.valid, false);

    assert.equal(
      createOpenAICompatibleProviderIfConfigured({
        NODE_ENV: 'production',
        OPENAI_COMPAT_ENABLED: 'true',
        OPENAI_COMPAT_BASE_URL: 'http://insecure.vendor.invalid/v1',
        OPENAI_COMPAT_API_KEY: 'sk-validlookingtestkey1234567890',
        OPENAI_COMPAT_MODEL: 'gpt-4o-mini',
      }),
      null,
    );
  });

  it('2. [MOCK NETWORK] Placeholder secrets rejected & healthCheck never lies HEALTHY before real upstream verification', async () => {
    assert.equal(isPlaceholderSecret(''), true);
    assert.equal(isPlaceholderSecret('short'), true);
    assert.equal(isPlaceholderSecret('MY_GEMINI_API_KEY'), true);
    assert.equal(isPlaceholderSecret('your-api-key-here'), true);
    assert.equal(isPlaceholderSecret('sk-real-looking-test-value-9876543210'), false);

    assert.throws(() => new GeminiProviderAdapter('MY_GEMINI_API_KEY'));
    assert.throws(
      () =>
        new OpenAICompatibleProviderAdapter({
          baseUrl: 'https://api.vendor.invalid/v1',
          apiKey: 'placeholder-secret-12345',
          defaultModel: 'gpt-4o-mini',
        }),
    );

    const openAi = new OpenAICompatibleProviderAdapter({
      baseUrl: 'https://api.vendor.invalid/v1',
      apiKey: 'sk-real-looking-test-value-9876543210',
      defaultModel: 'gpt-4o-mini',
      fetchImpl: async () => new Response('{}', { status: 200 }),
    });
    const report = await openAi.healthCheck();
    assert.equal(report.status, 'DEGRADED', 'Unverified configured adapter must not claim HEALTHY');
    assert.match(report.message, /not been verified/i);
  });

  it('3. [MOCK NETWORK] Provider selection, model selection, and primary send succeed cleanly via OpenAI-compatible HTTP adapter', async () => {
    const ctx = await createRouterTestContext();
    try {
      let capturedUrl = '';
      let capturedAuth = '';
      let capturedModel = '';

      const mockFetch: typeof fetch = async (input, init) => {
        capturedUrl = String(input);
        const headers = init?.headers as Record<string, string>;
        capturedAuth = headers.Authorization ?? '';
        const body = JSON.parse(String(init?.body)) as { model: string };
        capturedModel = body.model;
        return new Response(
          JSON.stringify({
            id: 'chatcmpl-mock-1',
            model: body.model,
            choices: [
              {
                message: { content: 'Mock primary completion succeeded.' },
                finish_reason: 'stop',
              },
            ],
            usage: { prompt_tokens: 120, completion_tokens: 80 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      };

      const openAiAdapter = new OpenAICompatibleProviderAdapter({
        providerCode: 'openai-compat-primary',
        baseUrl: 'https://api.vendor.invalid/v1/',
        apiKey: 'sk-mock-secret-value-1234567890',
        defaultModel: 'gpt-4o-mini',
        supportedModelMap: { 'custom-alias': 'gpt-4.1-mini' },
        fetchImpl: mockFetch,
      });

      const unusedGemini = new MockProviderAdapter('google-gemini', 'gemini-4-hydrogen', async () => {
        throw new Error('Should not be called when primary succeeds');
      });

      ctx.services.providers.register(openAiAdapter);
      ctx.services.providers.register(unusedGemini);

      const telemetryEvents: RouterExecutionTelemetry[] = [];
      const result = await ctx.services.routing.executeWithRoutingAndFallback({
        requestId: 'req-primary-1',
        correlationId: 'corr-primary-1',
        preferredProviderCode: 'openai-compat-primary',
        modelCode: 'custom-alias',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
        maxOutputTokens: 256,
        pricingByProvider: {
          'openai-compat-primary': {
            inputPricePer1MMinor: 100_000n,
            outputPricePer1MMinor: 200_000n,
            overheadPerReqMinor: 5n,
          },
        },
        sleepFn: fastSleep,
        onTelemetry: (t) => {
          telemetryEvents.push(t);
        },
      });

      assert.equal(capturedUrl, 'https://api.vendor.invalid/v1/chat/completions');
      assert.equal(capturedAuth, 'Bearer sk-mock-secret-value-1234567890');
      assert.equal(capturedModel, 'gpt-4.1-mini');
      assert.equal(result.providerCode, 'openai-compat-primary');
      assert.equal(result.fallbackUsed, false);
      assert.equal(result.response.outputText, 'Mock primary completion succeeded.');
      assert.equal(unusedGemini.callCount, 0);
      assert.equal(telemetryEvents.length, 1);
      assert.equal(telemetryEvents[0]?.costStatus, 'ESTIMATED');
      // (120*100000 + 80*200000) / 1_000_000 = 28 + 5 overhead = 33n
      assert.equal(telemetryEvents[0]?.estimatedCostMinor, 33n);
    } finally {
      await ctx.app.close();
    }
  });

  it('4. [MOCK NETWORK] Fallback transfers cleanly to a distinct independent provider on primary failure', async () => {
    const ctx = await createRouterTestContext();
    try {
      const primary = new MockProviderAdapter('primary-a', 'model-a', async () => {
        const err = new Error('HTTP 503 Service Unavailable') as Error & { status: number };
        err.status = 503;
        throw err;
      });
      const secondary = new MockProviderAdapter('secondary-b', 'model-b', async () =>
        makeMockResponse('secondary-b', 'model-b', 'Served by independent fallback', 50, 25),
      );

      ctx.services.providers.register(primary);
      ctx.services.providers.register(secondary);

      const res = await ctx.services.routing.executeWithRoutingAndFallback({
        requestId: 'req-fallback-1',
        correlationId: 'corr-fallback-1',
        preferredProviderCode: 'primary-a',
        fallbackProviderCode: 'secondary-b',
        maxRetries: 1,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'fallback please' }] }],
        maxOutputTokens: 256,
        sleepFn: fastSleep,
      });

      assert.equal(primary.callCount, 2); // 1 initial + 1 retry
      assert.equal(secondary.callCount, 1);
      assert.equal(res.providerCode, 'secondary-b');
      assert.equal(res.fallbackUsed, true);
      assert.equal(res.fallbackFromProvider, 'primary-a');
      assert.equal(res.response.outputText, 'Served by independent fallback');
      // No pricing supplied for secondary-b -> MUST be null (UNKNOWN), NOT 0n
      assert.equal(res.telemetry.costStatus, 'UNKNOWN');
      assert.equal(res.telemetry.estimatedCostMinor, null);
    } finally {
      await ctx.app.close();
    }
  });

  it('5. [MOCK NETWORK] Self-fallback is forbidden on eligible errors; HTTP 500 halts retry/fallback as uncertain outcome (Phase 1 tightened expectation)', async () => {
    const ctx = await createRouterTestContext();
    try {
      // Phase 1 Rule C: 503 is fallback-eligible; test self-fallback rejection & missing-fallback error with 503.
      const solo503 = new MockProviderAdapter('solo-provider', 'solo-model', async () => {
        const err = new Error('HTTP 503 Service Unavailable') as Error & { status: number };
        err.status = 503;
        throw err;
      });
      ctx.services.providers.register(solo503);

      // Attempt explicit self-fallback
      await assert.rejects(
        () =>
          ctx.services.routing.executeWithRoutingAndFallback({
            requestId: 'req-self-fb',
            correlationId: 'corr-self-fb',
            preferredProviderCode: 'solo-provider',
            fallbackProviderCode: 'solo-provider',
            maxRetries: 0,
            messages: [{ role: 'user', content: [{ type: 'text', text: 'test' }] }],
            maxOutputTokens: 128,
            sleepFn: fastSleep,
          }),
        (err: unknown) =>
          err instanceof AppError &&
          err.code === 'FALLBACK_NOT_CONFIGURED' &&
          err.message.includes('self-fallback'),
      );
      assert.equal(solo503.callCount, 1, 'Self-fallback must never re-invoke the same provider');

      // Missing fallback with no second provider registered
      await assert.rejects(
        () =>
          ctx.services.routing.executeWithRoutingAndFallback({
            requestId: 'req-no-fb',
            correlationId: 'corr-no-fb',
            preferredProviderCode: 'solo-provider',
            maxRetries: 0,
            messages: [{ role: 'user', content: [{ type: 'text', text: 'test' }] }],
            maxOutputTokens: 128,
            sleepFn: fastSleep,
          }),
        (err: unknown) =>
          err instanceof AppError &&
          err.code === 'FALLBACK_NOT_CONFIGURED' &&
          err.details?.fallbackConfigured === false,
      );

      // Phase 1 Rule F: HTTP 500 is ambiguous/uncertain — MUST stop without fallback or retry.
      const solo500 = new MockProviderAdapter('solo-500', 'solo-model', async () => {
        const err = new Error('HTTP 500 internal error') as Error & { status: number };
        err.status = 500;
        throw err;
      });
      const secondary = new MockProviderAdapter('unused-fallback', 'fb-model', async () =>
        makeMockResponse('unused-fallback', 'fb-model', 'Must never be called after 500'),
      );
      ctx.services.providers.register(solo500);
      ctx.services.providers.register(secondary);

      await assert.rejects(
        () =>
          ctx.services.routing.executeWithRoutingAndFallback({
            requestId: 'req-500-halt',
            correlationId: 'corr-500-halt',
            preferredProviderCode: 'solo-500',
            fallbackProviderCode: 'unused-fallback',
            maxRetries: 2,
            messages: [{ role: 'user', content: [{ type: 'text', text: 'test' }] }],
            maxOutputTokens: 128,
            sleepFn: fastSleep,
          }),
        (err: unknown) =>
          err instanceof AppError &&
          err.code === 'UPSTREAM_SERVER_ERROR' &&
          err.details?.outcomeUncertain === true,
      );
      assert.equal(solo500.callCount, 1, 'HTTP 500 must not be retried');
      assert.equal(secondary.callCount, 0, 'HTTP 500 must not trigger automatic fallback');
    } finally {
      await ctx.app.close();
    }
  });

  it('6. [MOCK NETWORK] Auth errors (401/403) are classified UPSTREAM_AUTH_ERROR and NEVER retried', async () => {
    const ctx = await createRouterTestContext();
    try {
      const secretKey = 'sk-super-secret-auth-key-abcdef1234';
      const adapter = new OpenAICompatibleProviderAdapter({
        providerCode: 'auth-fail-provider',
        baseUrl: 'https://api.vendor.invalid/v1',
        apiKey: secretKey,
        defaultModel: 'gpt-4o-mini',
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              error: { message: `Invalid API key provided: ${secretKey}` },
            }),
            { status: 401, headers: { 'content-type': 'application/json' } },
          ),
      });
      ctx.services.providers.register(adapter);

      let caughtError: AppError | null = null;
      try {
        await ctx.services.routing.executeWithRoutingAndFallback({
          requestId: 'req-auth-fail',
          correlationId: 'corr-auth-fail',
          preferredProviderCode: 'auth-fail-provider',
          allowCrossProviderFallback: false,
          maxRetries: 3,
          messages: [{ role: 'user', content: [{ type: 'text', text: 'secret prompt text' }] }],
          maxOutputTokens: 128,
          sleepFn: fastSleep,
        });
      } catch (err) {
        caughtError = err as AppError;
      }

      assert.ok(caughtError instanceof AppError);
      assert.equal(caughtError.code, 'UPSTREAM_AUTH_ERROR');
      assert.equal(caughtError.details?.attemptCount, 1, 'Auth error MUST NOT be retried');
      assert.ok(!caughtError.message.includes(secretKey), 'Error message must redact API key');

      const audits = await ctx.services.audit.listRecent(10);
      const serializedAudits = JSON.stringify(audits);
      assert.ok(!serializedAudits.includes(secretKey), 'Audit logs must never leak API keys');
      assert.ok(!serializedAudits.includes('secret prompt text'), 'Audit logs must never leak user prompts');
    } finally {
      await ctx.app.close();
    }
  });

  it('7. [MOCK NETWORK] Rate limit (429) performs bounded retries (no infinite loop) then transfers to fallback', async () => {
    const ctx = await createRouterTestContext();
    try {
      const rateLimited = new OpenAICompatibleProviderAdapter({
        providerCode: 'rate-limit-primary',
        baseUrl: 'https://api.vendor.invalid/v1',
        apiKey: 'sk-rate-limit-key-1234567890',
        defaultModel: 'gpt-4o-mini',
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: { message: 'Too many requests' } }), {
            status: 429,
            headers: { 'content-type': 'application/json' },
          }),
      });
      let fallbackCalls = 0;
      const fallback = new MockProviderAdapter('healthy-fallback', 'fallback-model', async () => {
        fallbackCalls += 1;
        return makeMockResponse('healthy-fallback', 'fallback-model', 'Recovered from 429');
      });

      ctx.services.providers.register(rateLimited);
      ctx.services.providers.register(fallback);

      // Request maxRetries=99 -> must be hard-capped at 3 retries (4 primary attempts + 1 fallback = 5)
      const res = await ctx.services.routing.executeWithRoutingAndFallback({
        requestId: 'req-429-1',
        correlationId: 'corr-429-1',
        preferredProviderCode: 'rate-limit-primary',
        fallbackProviderCode: 'healthy-fallback',
        maxRetries: 99,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'ping' }] }],
        maxOutputTokens: 64,
        sleepFn: fastSleep,
      });

      assert.equal(res.attemptCount, 5, 'Retries must be strictly capped at MAX_BOUNDED_RETRIES=3');
      assert.equal(fallbackCalls, 1);
      assert.equal(res.providerCode, 'healthy-fallback');
      assert.equal(res.fallbackUsed, true);
    } finally {
      await ctx.app.close();
    }
  });

  it('8. [MOCK NETWORK] Timeout (AbortError) and network failure are classified accurately without fabricating output', async () => {
    const ctx = await createRouterTestContext();
    try {
      const slowAdapter = new OpenAICompatibleProviderAdapter({
        providerCode: 'timeout-provider',
        baseUrl: 'https://api.vendor.invalid/v1',
        apiKey: 'sk-timeout-key-1234567890',
        defaultModel: 'gpt-4o-mini',
        timeoutMs: 30,
        fetchImpl: async (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const abortErr = new Error('The operation was aborted.');
              abortErr.name = 'AbortError';
              reject(abortErr);
            });
          }),
      });
      ctx.services.providers.register(slowAdapter);

      await assert.rejects(
        () =>
          ctx.services.routing.executeWithRoutingAndFallback({
            requestId: 'req-timeout-1',
            correlationId: 'corr-timeout-1',
            preferredProviderCode: 'timeout-provider',
            allowCrossProviderFallback: false,
            maxRetries: 0,
            messages: [{ role: 'user', content: [{ type: 'text', text: 'hang' }] }],
            maxOutputTokens: 64,
            sleepFn: fastSleep,
          }),
        (err: unknown) =>
          err instanceof AppError &&
          err.code === 'UPSTREAM_TIMEOUT' &&
          err.details?.outcomeUncertain === true,
      );

      // Network failure classification (Phase 1 tightened expectations):
      // ECONNREFUSED is proven pre-dispatch -> retryable=true, outcomeUncertain=false
      const preDispatchErr = classifyProviderError(new Error('fetch failed: ECONNREFUSED 10.0.0.1'), 'net-prov');
      assert.equal(preDispatchErr.code, 'UPSTREAM_NETWORK_ERROR');
      assert.equal(preDispatchErr.retryable, true);
      assert.equal(preDispatchErr.outcomeUncertain, false);

      // Post-dispatch socket reset (ECONNRESET) -> retryable=false, fallbackEligible=false, outcomeUncertain=true
      const postDispatchErr = classifyProviderError(new Error('fetch failed: ECONNRESET'), 'net-prov', [], {
        dispatched: true,
      });
      assert.equal(postDispatchErr.code, 'UPSTREAM_NETWORK_ERROR');
      assert.equal(postDispatchErr.retryable, false);
      assert.equal(postDispatchErr.fallbackEligible, false);
      assert.equal(postDispatchErr.outcomeUncertain, true);

      const redacted = redactSecrets(
        'Authorization: Bearer sk-abc1234567890xyz url=https://x.invalid?key=AIzaSySecretKey123456',
      );
      assert.ok(!redacted.includes('sk-abc1234567890xyz'));
      assert.ok(!redacted.includes('AIzaSySecretKey123456'));
      assert.ok(redacted.includes('[REDACTED]'));
    } finally {
      await ctx.app.close();
    }
  });

  it('9. [MOCK NETWORK] Disabled adapter in ProviderRegistry is never selected or reported ready via /api/v1/providers/status', async () => {
    const ctx = await createRouterTestContext();
    try {
      const disabled = new MockProviderAdapter(
        'disabled-prov',
        'disabled-model',
        async () => makeMockResponse('disabled-prov', 'disabled-model', 'Must never run'),
        false,
        false,
      );
      ctx.services.providers.register(disabled);
      assert.equal(ctx.services.providers.hasConnectedProviders(), false);

      const user = await ctx.services.auth.register(
        { email: 'router-status@tavana.ai', password: 'RouterStatusPass#2026', displayName: 'Router Status' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );

      const statusRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/providers/status',
        headers: { authorization: `Bearer ${user.sessionToken}` },
      });
      assert.equal(statusRes.statusCode, 200);
      const body = statusRes.json();
      assert.equal(body.readyCount, 0);
      assert.equal(body.readyAdapters.length, 0);
      for (const p of body.providers as Array<{ ready: boolean }>) {
        assert.equal(p.ready, false);
      }

      await assert.rejects(
        () =>
          ctx.services.routing.executeWithRoutingAndFallback({
            requestId: 'req-disabled-1',
            correlationId: 'corr-disabled-1',
            preferredProviderCode: 'disabled-prov',
            messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
            maxOutputTokens: 64,
          }),
        (err: unknown) => err instanceof AppError && err.code === 'PROVIDER_NOT_CONNECTED',
      );
      assert.equal(disabled.callCount, 0);
    } finally {
      await ctx.app.close();
    }
  });

  it(
    '10. [LIVE API] Real Gemini / OpenAI-compatible connectivity check (skipped when live keys are absent)',
    {
      skip:
        isPlaceholderSecret(process.env.GEMINI_API_KEY) &&
        isPlaceholderSecret(process.env.OPENAI_COMPAT_API_KEY)
          ? 'NOT RUN: No live GEMINI_API_KEY or OPENAI_COMPAT_API_KEY configured in environment.'
          : false,
    },
    async () => {
      const gemini = createGeminiProviderIfConfigured(process.env);
      const openAi = createOpenAICompatibleProviderIfConfigured(process.env);
      const adapter = gemini ?? openAi;
      assert.ok(adapter, 'Expected at least one configured live adapter');
      const res = await adapter.chatComplete({
        requestId: `live-${crypto.randomUUID()}`,
        correlationId: `live-corr-${crypto.randomUUID()}`,
        upstreamModelId: adapter.defaultModel ?? 'gemini-3.5-flash-lite',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'Reply with OK only.' }] }],
        maxOutputTokens: 16,
        stream: false,
      });
      assert.ok(res.outputText.length > 0);
    },
  );
});
