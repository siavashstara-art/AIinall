import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { InMemoryTransactionalStore } from '../src/modules/database/memory-store.js';
import { ROLE_CODES } from '../src/modules/database/seeds.js';
import { redactSecrets } from '../src/modules/providers/contracts.js';
import {
  OpenRouterProviderAdapter,
  getOpenRouterConfigStatus,
  validateOpenRouterBaseUrl,
  type OpenRouterRawModelRecord,
} from '../src/modules/providers/openrouter-adapter.js';
import {
  OpenRouterCatalogService,
  normalizeOpenRouterModel,
  parseUsdPerTokenToMicroUsdPer1M,
} from '../src/modules/providers/openrouter-catalog.js';
import {
  compareRoutingPathsEconomics,
  decryptByokSecret,
  encryptByokSecret,
  evaluateAutoVsSpecificRouting,
} from '../src/modules/providers/openrouter-economics.js';

const FAKE_TEST_OR_KEY = 'sk-or-v1-test_non_real_key_1234567890abcdef';

const SAMPLE_RAW_MODELS: OpenRouterRawModelRecord[] = [
  {
    id: 'openai/gpt-4o-mini',
    name: 'OpenAI GPT-4o Mini',
    description: 'Fast multilingual general conversation and coding assistant.',
    context_length: 128000,
    architecture: {
      modality: 'text+image->text',
      input_modalities: ['text', 'image'],
      output_modalities: ['text'],
      tokenizer: 'GPT',
    },
    pricing: {
      prompt: '0.00000015',
      completion: '0.0000006',
    },
    supported_parameters: ['temperature', 'top_p', 'max_tokens', 'tools'],
  },
  {
    id: 'deepseek/deepseek-r1',
    name: 'DeepSeek R1',
    description: 'Advanced reasoning model for complex math and software problems.',
    context_length: 64000,
    architecture: {
      modality: 'text->text',
      input_modalities: ['text'],
      output_modalities: ['text'],
    },
    pricing: {
      prompt: '0.00000055',
      completion: '0.00000219',
    },
    supported_parameters: ['max_tokens', 'reasoning', 'include_reasoning'],
  },
  {
    id: 'openrouter/auto',
    name: 'Auto Router',
    description: 'Dynamic routing across eligible models.',
    context_length: 200000,
    architecture: {
      modality: 'text->text',
      input_modalities: ['text'],
      output_modalities: ['text'],
    },
    pricing: {
      prompt: '-1',
      completion: '-1',
    },
    supported_parameters: ['max_tokens', 'temperature'],
  },
  {
    id: 'example/unpriced-image-gen',
    name: 'Unpriced Image Model',
    description: 'Generates images from text prompts.',
    context_length: 4096,
    architecture: {
      modality: 'text->image',
      input_modalities: ['text'],
      output_modalities: ['image'],
    },
    pricing: {},
    supported_parameters: [],
  },
];

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('OpenRouter Strategic Integration (Mock-Transport Unit & Integration Suite)', () => {
  it('1. validates credentials, enforces HTTPS in production, and redacts sk-or-v1 secrets', () => {
    const missing = getOpenRouterConfigStatus({ enabled: true, apiKey: undefined });
    assert.equal(missing.configured, false);
    assert.equal(missing.ready, false);
    assert.ok(missing.missingFields.includes('OPENROUTER_API_KEY'));

    const placeholder = getOpenRouterConfigStatus({ enabled: true, apiKey: 'your_api_key_placeholder' });
    assert.equal(placeholder.configured, false);
    assert.equal(placeholder.ready, false);

    const httpProd = validateOpenRouterBaseUrl('http://openrouter.ai/api/v1', { requireHttps: true });
    assert.equal(httpProd.valid, false);

    const redacted = redactSecrets(`Failed auth with ${FAKE_TEST_OR_KEY} and Bearer ${FAKE_TEST_OR_KEY}`);
    assert.equal(redacted.includes(FAKE_TEST_OR_KEY), false);
    assert.ok(redacted.includes('[REDACTED]'));
  });

  it('2. parses exact USD/token strings to BigInt micro-USD/1M and never coerces unknown prices to zero', () => {
    assert.equal(parseUsdPerTokenToMicroUsdPer1M('0.00000015'), 150_000n);
    assert.equal(parseUsdPerTokenToMicroUsdPer1M('0.0000006'), 600_000n);
    assert.equal(parseUsdPerTokenToMicroUsdPer1M('1.5e-7'), 150_000n);
    assert.equal(parseUsdPerTokenToMicroUsdPer1M('-1'), null);
    assert.equal(parseUsdPerTokenToMicroUsdPer1M(''), null);
    assert.equal(parseUsdPerTokenToMicroUsdPer1M(undefined), null);
    assert.equal(parseUsdPerTokenToMicroUsdPer1M('invalid'), null);

    const autoModel = normalizeOpenRouterModel(SAMPLE_RAW_MODELS[2]!);
    assert.equal(autoModel.pricingStatus, 'DYNAMIC_AUTO');
    assert.equal(autoModel.promptMicroUsdPer1M, null);
    assert.equal(autoModel.isAutoRouter, true);

    const unpricedImg = normalizeOpenRouterModel(SAMPLE_RAW_MODELS[3]!);
    assert.equal(unpricedImg.pricingStatus, 'UNVERIFIED');
    assert.equal(unpricedImg.promptMicroUsdPer1M, null);
    assert.equal(unpricedImg.isFreeModel, false);

    // Must never assert verified Persian performance from description alone
    const gptMini = normalizeOpenRouterModel(SAMPLE_RAW_MODELS[0]!);
    assert.equal(gptMini.persianPerformanceStatus, 'UNVERIFIED');
    assert.ok(gptMini.capabilities.includes('image_understanding'));
    assert.ok(gptMini.capabilities.includes('coding'));
    assert.ok(gptMini.capabilities.includes('persian_language_unverified'));
  });

  it('3. discovers models from GET /models, syncs fail-closed without mutating historical usage', async () => {
    let calledUrl = '';
    const adapter = new OpenRouterProviderAdapter({
      apiKey: FAKE_TEST_OR_KEY,
      fetchImpl: async (url) => {
        calledUrl = String(url);
        return jsonResponse({ data: SAMPLE_RAW_MODELS });
      },
    });

    const catalog = new OpenRouterCatalogService({ cacheTtlMs: 60_000 });
    const snapshot = await catalog.refreshFromAdapter(adapter, { outputModalities: 'text' });
    assert.ok(calledUrl.includes('/models?output_modalities=text'));
    assert.equal(snapshot.source, 'LIVE_API');
    assert.equal(snapshot.modelCount, 4);
    assert.equal(adapter.supportsModel('openai/gpt-4o-mini'), true);
    assert.equal(adapter.supportsModel('unknown/nonexistent'), false);

    // Syncing into store leaves routes unapproved & preserves prior usage history
    const store = new InMemoryTransactionalStore();
    await store.seedDefaults();
    const user = await store.createUser({
      email: 'or-hist@example.com',
      passwordHash: 'hash',
      displayName: 'Hist User',
      locale: 'fa',
      isActive: true,
      emailVerifiedAt: new Date(),
    });
    const wallet = await store.createWalletWithAccounts(user.id, 'IRR_TOMAN');
    const { model, activePricing: pv } = await store.createModelWithPricing({
      code: 'openai/gpt-4o-mini',
      displayName: 'GPT-4o Mini',
      routingProfile: 'ECONOMY',
      contextWindow: 128000,
      supportsVision: true,
      supportsStreaming: true,
      isActive: true,
      pricing: {
        inputPricePer1MMinor: 500n,
        outputPricePer1MMinor: 1500n,
        overheadPerReqMinor: 0n,
      },
    });
    const req = await store.createRequestRecord({
      userId: user.id,
      walletId: wallet.id,
      apiKeyId: null,
      modelId: model.id,
      pricingVersionId: pv.id,
      idempotencyKey: 'or-hist-req-1',
      correlationId: 'corr-hist-1',
      channel: 'CHAT',
      state: 'SETTLED',
      currency: 'IRR_TOMAN',
      estimatedCostMinor: 100n,
      reservedAmountMinor: 100n,
      settledAmountMinor: 80n,
      releasedAmountMinor: 20n,
      providerRequestId: 'gen-old',
      errorCode: null,
      errorMessage: null,
      reconciledAt: null,
      reconciledByUserId: null,
      reconciliationNotes: null,
    });
    await store.createUsageRecord({
      requestRecordId: req.id,
      userId: user.id,
      apiKeyId: null,
      modelId: model.id,
      pricingVersionId: pv.id,
      inputTokens: 100,
      outputTokens: 50,
      totalTokens: 150,
      meteringStatus: 'EXACT',
      billedAmountMinor: 80n,
      currency: 'IRR_TOMAN',
      ttftMs: 120,
      totalLatencyMs: 300,
    });

    const sync = await catalog.syncRoutesToStore(store);
    assert.equal(sync.discoveredCount, 1);
    assert.equal(sync.autoApprovedCount, 0);
    assert.equal(sync.historicalUsageModified, false);

    const routes = await store.listRoutesByModelId(model.id);
    assert.equal(routes.length, 1);
    assert.equal(routes[0]!.executable, false);
    assert.equal(routes[0]!.commerciallyApprovedAt, null);
    assert.equal(routes[0]!.providerInputCost, 150_000n);
    assert.ok(routes[0]!.lastVerifiedAt !== null);

    // Pricing change update must not touch historical usage record
    const updatedRaw: OpenRouterRawModelRecord = {
      ...SAMPLE_RAW_MODELS[0]!,
      pricing: { prompt: '0.00000020', completion: '0.0000008' },
    };
    catalog.loadSnapshot([updatedRaw], 'INJECTED');
    await catalog.syncRoutesToStore(store);
    const updatedRoutes = await store.listRoutesByModelId(model.id);
    assert.equal(updatedRoutes[0]!.providerInputCost, 200_000n);
    const usage = await store.listUsageRecordsByUser(user.id, 10);
    assert.equal(usage[0]!.billedAmountMinor, 80n);
  });

  it('4. executes non-streaming chat completion with Persian text, routing controls, headers & exact BYOK cost metadata', async () => {
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: Record<string, unknown> = {};

    const adapter = new OpenRouterProviderAdapter({
      apiKey: FAKE_TEST_OR_KEY,
      httpReferer: 'https://aiinall.ai',
      appTitle: 'AIinALL',
      discoveredModelIds: ['openai/gpt-4o-mini'],
      defaultRouting: {
        order: ['openai', 'azure'],
        ignore: ['deepinfra'],
        allow_fallbacks: true,
        data_collection: 'deny',
        zdr: true,
      },
      fetchImpl: async (_url, init) => {
        capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
        capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return jsonResponse({
          id: 'gen-or-123',
          model: 'openai/gpt-4o-mini-2024-07-18',
          choices: [
            {
              message: { content: 'سلام! پاسخ فارسی از طریق درگاه OpenRouter.' },
              finish_reason: 'stop',
            },
          ],
          usage: {
            prompt_tokens: 24,
            completion_tokens: 18,
            total_tokens: 42,
            cost: 0.0000144,
            is_byok: true,
            cost_details: { upstream_inference_cost: 0.0000137 },
            prompt_tokens_details: { cached_tokens: 10 },
            completion_tokens_details: { reasoning_tokens: 0 },
          },
        });
      },
    });

    const result = await adapter.chatComplete(
      {
        requestId: 'req-fa-1',
        correlationId: 'corr-fa-1',
        upstreamModelId: 'openai/gpt-4o-mini',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'سلام، خودت را معرفی کن.' }] }],
        maxOutputTokens: 256,
        stream: false,
      },
      { provider: { max_price: 0.5 } },
    );

    assert.equal(capturedHeaders['HTTP-Referer'], 'https://aiinall.ai');
    assert.equal(capturedHeaders['X-Title'], 'AIinALL');
    const prov = capturedBody.provider as Record<string, unknown>;
    assert.deepEqual(prov.order, ['openai', 'azure']);
    assert.deepEqual(prov.ignore, ['deepinfra']);
    assert.equal(prov.zdr, true);
    assert.equal(prov.data_collection, 'deny');
    assert.equal(prov.max_price, 0.5);

    assert.equal(result.providerRequestIdReported, 'gen-or-123');
    assert.equal(result.upstreamModelId, 'openai/gpt-4o-mini-2024-07-18');
    assert.ok(result.outputText.includes('پاسخ فارسی'));
    assert.equal(result.usage.meteringStatus, 'EXACT');
    assert.equal(result.usage.reportedCostUsd, '0.0000144');
    assert.equal(result.usage.isByok, true);
    assert.equal(result.usage.upstreamInferenceCostUsd, '0.0000137');
    assert.equal(result.usage.cachedTokens, 10);
  });

  it('5. gates OpenRouter Auto Router behind policy and preserves resolved model identity', async () => {
    const disabledAdapter = new OpenRouterProviderAdapter({
      apiKey: FAKE_TEST_OR_KEY,
      autoRouterEnabled: false,
      fetchImpl: async () => jsonResponse({}),
    });
    assert.equal(disabledAdapter.supportsModel('openrouter/auto'), false);
    await assert.rejects(
      () =>
        disabledAdapter.chatComplete({
          requestId: 'r-auto-deny',
          correlationId: 'c-auto-deny',
          upstreamModelId: 'openrouter/auto',
          messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
          maxOutputTokens: 64,
          stream: false,
        }),
      (err: { httpStatus?: number }) => err.httpStatus === 403,
    );

    let capturedPlugins: unknown = null;
    const enabledAdapter = new OpenRouterProviderAdapter({
      apiKey: FAKE_TEST_OR_KEY,
      autoRouterEnabled: true,
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as { plugins?: unknown };
        capturedPlugins = body.plugins;
        return jsonResponse({
          id: 'gen-auto-1',
          model: 'anthropic/claude-3.5-haiku',
          choices: [{ message: { content: 'Auto selected response' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: 0.00002 },
        });
      },
    });
    const res = await enabledAdapter.chatComplete(
      {
        requestId: 'r-auto-ok',
        correlationId: 'c-auto-ok',
        upstreamModelId: 'openrouter/auto',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
        maxOutputTokens: 64,
        stream: false,
      },
      { autoRouterPlugin: { costTier: 'low' } },
    );
    assert.equal(res.upstreamModelId, 'anthropic/claude-3.5-haiku');
    assert.deepEqual(capturedPlugins, [{ id: 'auto-router', cost_tier: 'low' }]);
  });

  it('6. handles streaming SSE, terminal usage, Responses API, premature stream drop, rate limits & timeouts', async () => {
    // Streaming happy path
    const encoder = new TextEncoder();
    const streamBody = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"id":"str-1","choices":[{"delta":{"content":"Hel"}}]}\n\n'));
        controller.enqueue(encoder.encode('data: {"id":"str-1","choices":[{"delta":{"content":"lo"},"finish_reason":"stop"}],"usage":{"prompt_tokens":5,"completion_tokens":2,"cost":0.00001}}\n\n'));
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });

    const streamAdapter = new OpenRouterProviderAdapter({
      apiKey: FAKE_TEST_OR_KEY,
      discoveredModelIds: ['openai/gpt-4o-mini'],
      fetchImpl: async () => new Response(streamBody, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    });

    let fullText = '';
    let sawCost: string | null | undefined = null;
    let sawDone = false;
    for await (const chunk of streamAdapter.chatStream({
      requestId: 'rs-1',
      correlationId: 'cs-1',
      upstreamModelId: 'openai/gpt-4o-mini',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'say hello' }] }],
      maxOutputTokens: 32,
      stream: true,
    })) {
      if (chunk.eventType === 'delta') fullText += chunk.textDelta ?? '';
      if (chunk.eventType === 'usage') sawCost = chunk.usage?.reportedCostUsd;
      if (chunk.eventType === 'completed') sawDone = true;
    }
    assert.equal(fullText, 'Hello');
    assert.equal(sawCost, '0.00001');
    assert.equal(sawDone, true);

    // Premature termination -> uncertain outcome
    const brokenStream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"id":"str-broken","choices":[{"delta":{"content":"partial"}}]}\n\n'));
        controller.close();
      },
    });
    const brokenAdapter = new OpenRouterProviderAdapter({
      apiKey: FAKE_TEST_OR_KEY,
      discoveredModelIds: ['openai/gpt-4o-mini'],
      fetchImpl: async () => new Response(brokenStream, { status: 200 }),
    });
    await assert.rejects(
      async () => {
        for await (const _chunk of brokenAdapter.chatStream({
          requestId: 'rs-2',
          correlationId: 'cs-2',
          upstreamModelId: 'openai/gpt-4o-mini',
          messages: [{ role: 'user', content: [{ type: 'text', text: 'cut off' }] }],
          maxOutputTokens: 32,
          stream: true,
        })) {
          // consume
        }
      },
      (err: { outcomeUncertain?: boolean; code?: string }) =>
        err.outcomeUncertain === true && err.code === 'UPSTREAM_NETWORK_UNCERTAIN',
    );

    // Responses API
    const responsesAdapter = new OpenRouterProviderAdapter({
      apiKey: FAKE_TEST_OR_KEY,
      discoveredModelIds: ['openai/gpt-4o-mini'],
      fetchImpl: async () =>
        jsonResponse({
          id: 'resp-1',
          model: 'openai/gpt-4o-mini',
          output_text: 'Responses API output',
          usage: { input_tokens: 12, output_tokens: 4, cost: 0.0000042 },
        }),
    });
    const resp = await responsesAdapter.responsesCreate({
      requestId: 'rr-1',
      correlationId: 'cr-1',
      model: 'openai/gpt-4o-mini',
      input: 'Explain routing',
    });
    assert.equal(resp.outputText, 'Responses API output');
    assert.equal(resp.usage.reportedCostUsd, '0.0000042');

    // Rate limit 429 honoring Retry-After
    const rlAdapter = new OpenRouterProviderAdapter({
      apiKey: FAKE_TEST_OR_KEY,
      discoveredModelIds: ['openai/gpt-4o-mini'],
      fetchImpl: async () =>
        jsonResponse({ error: { message: 'Rate limited' } }, 429, { 'retry-after': '2' }),
    });
    await assert.rejects(
      () =>
        rlAdapter.chatComplete({
          requestId: 'r-429',
          correlationId: 'c-429',
          upstreamModelId: 'openai/gpt-4o-mini',
          messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
          maxOutputTokens: 16,
          stream: false,
        }),
      (err: { code?: string; retryAfterMs?: number }) =>
        err.code === 'UPSTREAM_RATE_LIMITED' && err.retryAfterMs === 2000,
    );

    // Timeout preserves uncertain outcome
    const slowAdapter = new OpenRouterProviderAdapter({
      apiKey: FAKE_TEST_OR_KEY,
      timeoutMs: 30,
      discoveredModelIds: ['openai/gpt-4o-mini'],
      fetchImpl: async (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    });
    await assert.rejects(
      () =>
        slowAdapter.chatComplete({
          requestId: 'r-timeout',
          correlationId: 'c-timeout',
          upstreamModelId: 'openai/gpt-4o-mini',
          messages: [{ role: 'user', content: [{ type: 'text', text: 'slow' }] }],
          maxOutputTokens: 16,
          stream: false,
        }),
      (err: { code?: string; outcomeUncertain?: boolean }) =>
        err.code === 'UPSTREAM_TIMEOUT' && err.outcomeUncertain === true,
    );
  });

  it('7. compares Direct API vs OpenRouter Credits vs BYOK with pure BigInt margin guard and AES-256-GCM BYOK encryption', () => {
    const cmp = compareRoutingPathsEconomics({
      currency: 'IRR_TOMAN',
      sampleInputTokens: 100_000,
      sampleOutputTokens: 50_000,
      customerChargeMinor: 10_000n,
      candidates: [
        {
          path: 'DIRECT_PROVIDER_API',
          available: true,
          inputCostPer1MMinor: 40_000n,
          outputCostPer1MMinor: 80_000n,
          fxOverheadBps: 200,
          dataPolicy: 'ZDR_ENFORCED',
          reliabilityScore: 98,
        },
        {
          path: 'OPENROUTER_CREDITS',
          available: true,
          inputCostPer1MMinor: 50_000n,
          outputCostPer1MMinor: 100_000n,
          fxOverheadBps: 300,
          dataPolicy: 'NO_DATA_COLLECTION',
          reliabilityScore: 99,
        },
        {
          path: 'OPENROUTER_BYOK',
          available: true,
          inputCostPer1MMinor: 40_000n,
          outputCostPer1MMinor: 80_000n,
          byokRemainingFreeAllowanceMinor: 0n,
          byokFeeBps: 500, // 5% fee when free allowance exhausted
          fxOverheadBps: 200,
          dataPolicy: 'STANDARD',
          reliabilityScore: 99,
        },
      ],
    });
    assert.equal(cmp.recommendedPath, 'DIRECT_PROVIDER_API');
    const byok = cmp.paths.find((p) => p.path === 'OPENROUTER_BYOK')!;
    assert.equal(byok.openRouterFeeMinor, '400'); // 5% of 8000 = 400
    assert.equal(byok.negativeMargin, false);

    // Unknown FX/costs stay UNVERIFIED
    const unverified = compareRoutingPathsEconomics({
      currency: 'IRR_TOMAN',
      sampleInputTokens: 1_000,
      sampleOutputTokens: 1_000,
      customerChargeMinor: 500n,
      candidates: [
        {
          path: 'OPENROUTER_BYOK',
          available: true,
          inputCostPer1MMinor: 10_000n,
          outputCostPer1MMinor: 20_000n,
          byokRemainingFreeAllowanceMinor: null,
          byokFeeBps: null,
          fxOverheadBps: null,
        },
      ],
    });
    assert.equal(unverified.recommendedPath, null);
    assert.equal(unverified.paths[0]!.costStatus, 'UNVERIFIED');

    // Negative margin blocked by default
    const neg = compareRoutingPathsEconomics({
      currency: 'IRR_TOMAN',
      sampleInputTokens: 1_000_000,
      sampleOutputTokens: 0,
      customerChargeMinor: 100n,
      candidates: [
        {
          path: 'OPENROUTER_CREDITS',
          available: true,
          inputCostPer1MMinor: 500n,
          outputCostPer1MMinor: 0n,
          fxOverheadBps: 0,
        },
      ],
    });
    assert.equal(neg.paths[0]!.negativeMargin, true);
    assert.equal(neg.paths[0]!.eligibleForRouting, false);
    assert.equal(neg.paths[0]!.rejectionReason, 'negative_margin_blocked');

    // Auto vs Specific keeps Smart Router authoritative when insufficient data
    const insufficient = evaluateAutoVsSpecificRouting({
      specific: { mode: 'AIINALL_SMART_ROUTER_SPECIFIC', sampleCount: 2, avgCostMinor: 100n, avgQualityScore: 80, avgLatencyMs: 500, reliabilityPct: 99, avgTotalTokens: 200, taskSuccessRatePct: 95 },
      auto: { mode: 'OPENROUTER_AUTO_ROUTER', sampleCount: 2, avgCostMinor: 80n, avgQualityScore: 85, avgLatencyMs: 400, reliabilityPct: 99, avgTotalTokens: 190, taskSuccessRatePct: 96 },
      autoRouterPolicyEnabled: true,
    });
    assert.equal(insufficient.winner, 'INSUFFICIENT_DATA');
    assert.equal(insufficient.allowOpenRouterAuto, false);

    // AES-256-GCM BYOK encryption roundtrip & tamper detection
    const secret = 'test-master-encryption-secret-32chars!';
    const envelope = encryptByokSecret('sk-upstream-secret-key-999', secret);
    assert.ok(envelope.startsWith('v1:'));
    assert.equal(envelope.includes('sk-upstream-secret-key-999'), false);
    assert.equal(decryptByokSecret(envelope, secret), 'sk-upstream-secret-key-999');
    assert.throws(() => decryptByokSecret(envelope, 'wrong-master-encryption-secret-32!'));
  });

  it('8. enforces API security, Free/Plus/Pro entitlements, and central Telegram routing via shared wallet/ledger', async () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      BACKEND_STORAGE_DRIVER: 'memory',
      OPENROUTER_ENABLED: 'true',
      OPENROUTER_API_KEY: FAKE_TEST_OR_KEY,
      OPENROUTER_DEFAULT_MODEL: 'openai/gpt-4o-mini',
      OPENROUTER_AUTO_ROUTER_ENABLED: 'false',
    });
    const container = await buildBackendApp({ config });
    try {
      // Load sample catalog snapshot (image + text models)
      container.services.openrouterCatalog.loadSnapshot(SAMPLE_RAW_MODELS, 'INJECTED');

      // Replace adapter with mock transport
      const mockAdapter = new OpenRouterProviderAdapter({
        apiKey: FAKE_TEST_OR_KEY,
        defaultModel: 'openai/gpt-4o-mini',
        discoveredModelIds: ['openai/gpt-4o-mini'],
        fetchImpl: async () =>
          jsonResponse({
            id: 'gen-tg-1',
            model: 'openai/gpt-4o-mini',
            choices: [{ message: { content: 'پاسخ مشترک وب و تلگرام' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 15, completion_tokens: 10, total_tokens: 25, cost: 0.00001 },
          }),
      });
      container.services.providers.register(mockAdapter);

      // Register customer (FREE tier) and top up wallet
      const reg = await container.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'or-user@example.com',
          password: 'StrongPassword#123',
          displayName: 'OR Customer',
          locale: 'fa',
        },
      });
      assert.equal(reg.statusCode, 201);
      const token = reg.json().sessionToken as string;
      const userId = reg.json().user.id as string;

      // Status endpoint exposes zero secrets
      const statusRes = await container.app.inject({
        method: 'GET',
        url: '/api/v1/openrouter/status',
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(statusRes.statusCode, 200);
      assert.equal(statusRes.body.includes(FAKE_TEST_OR_KEY), false);
      assert.equal(statusRes.json().ready, true);
      assert.equal(statusRes.json().policy.autoRouterEnabled, false);

      // FREE user cannot access image-generation OpenRouter models
      const freeModelsRes = await container.app.inject({
        method: 'GET',
        url: '/api/v1/openrouter/models',
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(freeModelsRes.statusCode, 200);
      const freeImg = (freeModelsRes.json().models as Array<{ id: string; entitledForUser: boolean }>).find(
        (m) => m.id === 'example/unpriced-image-gen',
      );
      assert.equal(freeImg?.entitledForUser, false);

      // Regular user denied admin refresh endpoint
      const deniedRefresh = await container.app.inject({
        method: 'POST',
        url: '/api/v1/openrouter/models/refresh',
        headers: { authorization: `Bearer ${token}` },
        payload: { force: true },
      });
      assert.equal(deniedRefresh.statusCode, 403);

      // Upgrade user to PLUS -> image-generation model entitlement unlocked
      await container.store.upsertUserSubscription({
        userId,
        tierCode: 'PLUS',
        effectiveFrom: new Date(),
        updatedByUserId: userId,
      });
      const plusModelsRes = await container.app.inject({
        method: 'GET',
        url: '/api/v1/openrouter/models',
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(plusModelsRes.statusCode, 200);
      const plusImg = (plusModelsRes.json().models as Array<{ id: string; entitledForUser: boolean }>).find(
        (m) => m.id === 'example/unpriced-image-gen',
      );
      assert.equal(plusImg?.entitledForUser, true);

      // Telegram compatibility: route through central /api/v1/chat using shared API key, wallet & ledger
      await container.store.assignRoleToUser(userId, ROLE_CODES.DEVELOPER);
      const wallet = await container.store.findWalletByUserId(userId, 'IRR_TOMAN');
      assert.ok(wallet);
      await container.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 50_000n,
          idempotencyKey: 'topup-or-tg-1',
          referenceType: 'test_topup',
          referenceId: userId,
          reason: 'Test topup for Telegram + OpenRouter routing',
        },
        { actorUserId: userId, correlationId: 'corr-topup-or' },
      );

      const { model: orModel } = await container.store.createModelWithPricing({
        code: 'openai/gpt-4o-mini',
        displayName: 'OpenAI GPT-4o Mini',
        routingProfile: 'ECONOMY',
        contextWindow: 128000,
        supportsVision: true,
        supportsStreaming: true,
        isActive: true,
        pricing: {
          inputPricePer1MMinor: 1000n,
          outputPricePer1MMinor: 2000n,
          overheadPerReqMinor: 10n,
        },
      });
      await container.store.upsertModelRoute({
        modelId: orModel.id,
        providerCode: 'openrouter',
        upstreamModelId: 'openai/gpt-4o-mini',
        priority: 10,
        enabled: true,
        providerInputCost: 150_000n,
        providerOutputCost: 600_000n,
        providerCostCurrency: 'USD_MICRO',
        lastVerifiedAt: new Date(),
        lastVerifiedStatus: 'VERIFIED',
        visibleToCustomers: true,
        executable: true,
        commerciallyApprovedAt: new Date(),
      });

      const apiKeyCreated = await container.services.apiKeys.createKey(
        userId,
        {
          name: 'Telegram Bot Shared Key',
          rateLimitRpm: 60,
          spendCapMinor: 20_000n,
        },
        {
          correlationId: 'corr-key-tg',
          ipAddress: null,
          userAgent: null,
        },
      );

      const tgChatRes = await container.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: {
          'x-api-key': apiKeyCreated.secretKeyOnce,
          'idempotency-key': 'tg-idem-key-0001',
        },
        payload: {
          modelCode: 'openai/gpt-4o-mini',
          maxOutputTokens: 64,
          messages: [{ role: 'user', text: 'سلام از ربات تلگرام AIinALL' }],
        },
      });
      assert.equal(tgChatRes.statusCode, 200);
      assert.equal(tgChatRes.json().providerCode, 'openrouter');

      // Duplicate dispatch protection on replayed idempotency key
      const dupRes = await container.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: {
          'x-api-key': apiKeyCreated.secretKeyOnce,
          'idempotency-key': 'tg-idem-key-0001',
        },
        payload: {
          modelCode: 'openai/gpt-4o-mini',
          maxOutputTokens: 64,
          messages: [{ role: 'user', text: 'سلام از ربات تلگرام AIinALL' }],
        },
      });
      assert.equal(dupRes.statusCode, 409);
      assert.equal(dupRes.json().error.code, 'IDEMPOTENCY_CONFLICT');
    } finally {
      await container.app.close();
    }
  });
});
