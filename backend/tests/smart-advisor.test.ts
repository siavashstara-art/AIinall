import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import {
  IranianMediaConnectorService,
  validateConnectorBaseUrl,
} from '../src/modules/iranian-ai-hub/media-connectors.js';
import {
  SmartAdvisorService,
  estimatePromptTokensTransparent,
} from '../src/modules/advisor/service.js';
import { ZarinpalPaymentAdapter } from '../src/modules/subscriptions/zarinpal-adapter.js';
import { AuditLogService } from '../src/modules/audit-logs/service.js';
import { InMemoryTransactionalStore } from '../src/modules/database/memory-store.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    BACKEND_STORAGE_DRIVER: 'memory',
    SESSION_SECRET: 'smart-advisor-test-session-secret-min-32-chars',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    GEMINI_ENABLED: 'false',
    OPENROUTER_ENABLED: 'false',
    NABEGHE_ENABLED: 'false',
    TELEGRAM_ENABLED: 'false',
  });
}

async function registerUser(app: any, email: string, password: string, displayName: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, password, displayName, locale: 'fa' },
  });
  assert.equal(res.statusCode, 201, res.body);
  const body = JSON.parse(res.body);
  return { userId: body.user.id as string, token: body.sessionToken as string };
}

test('Persian script token estimation detects overhead transparently', () => {
  const fa = estimatePromptTokensTransparent('سلام این یک متن آزمایشی طولانی به زبان فارسی است تا نرخ مصرف توکن بررسی شود.');
  const en = estimatePromptTokensTransparent('Hello this is a sample English sentence used to check baseline token ratio.');

  assert.equal(fa.persianOverheadDetected, true);
  assert.ok(fa.persianCharRatioPct >= 60);
  assert.equal(en.persianOverheadDetected, false);
  assert.equal(en.persianCharRatioPct, 0);
  assert.ok(fa.estimatedInputTokens > en.estimatedInputTokens);
});

test('Advisor workflows, live status, BigInt cost estimator, and Arena leaderboard', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, services, store } = container;

  try {
    // 1. Workflows catalog
    const wfRes = await app.inject({ method: 'GET', url: '/api/v1/advisor/workflows' });
    assert.equal(wfRes.statusCode, 200);
    const wfBody = JSON.parse(wfRes.body);
    assert.equal(wfBody.count, 6);
    assert.ok(wfBody.workflows.every((w: any) => w.titleFa && w.titleEn && w.promptTemplateFa));

    // 2. Transparent live status board (no fabricated uptime)
    const statusRes = await app.inject({ method: 'GET', url: '/api/v1/advisor/status' });
    assert.equal(statusRes.statusCode, 200);
    const statusBody = JSON.parse(statusRes.body);
    assert.ok(Array.isArray(statusBody.providers));
    assert.equal(statusBody.telegram.status, 'NOT_CONFIGURED');
    for (const p of statusBody.providers) {
      if (p.recentSamples === 0) {
        assert.equal(p.recentSuccessRatePct, null);
        assert.equal(p.avgLatencyMs, null);
      }
    }

    // 3. Unauthenticated pre-send cost estimate (cheapest-first BigInt ordering)
    const estAnonRes = await app.inject({
      method: 'POST',
      url: '/api/v1/advisor/estimate',
      payload: {
        prompt: 'لطفاً یک خلاصه کاربردی و کوتاه فارسی درباره معماری نرم‌افزار بنویس.',
        maxOutputTokens: 1024,
      },
    });
    assert.equal(estAnonRes.statusCode, 200);
    const estAnon = JSON.parse(estAnonRes.body);
    assert.equal(estAnon.persianOverheadDetected, true);
    assert.equal(estAnon.userWalletAvailableMinor, null);
    assert.ok(estAnon.estimates.length >= 2);
    const verifiedCosts = estAnon.estimates
      .filter((e: any) => e.estimatedExpectedCostMinor !== null)
      .map((e: any) => BigInt(e.estimatedExpectedCostMinor));
    for (let i = 1; i < verifiedCosts.length; i += 1) {
      assert.ok(verifiedCosts[i] >= verifiedCosts[i - 1], 'Estimates must be sorted cheapest-first');
    }

    // 4. Authenticated cost estimate with wallet affordability check
    const user = await registerUser(app, 'advisor-user@example.com', 'StrongPass#12345', 'Advisor Tester');
    const wallet = await store.findWalletByUserId(user.userId, 'IRR_TOMAN');
    assert.ok(wallet);
    await services.ledger.creditWallet(
      {
        walletId: wallet.id,
        amountMinor: 50000n,
        idempotencyKey: `topup-${crypto.randomUUID()}`,
        referenceType: 'TEST_TOPUP',
        referenceId: 'test-topup',
        reason: 'Seed test balance',
      },
      {
        actorUserId: user.userId,
        correlationId: 'test-corr-advisor-1',
      },
    );

    const estAuthRes = await app.inject({
      method: 'POST',
      url: '/api/v1/advisor/estimate',
      headers: { authorization: `Bearer ${user.token}` },
      payload: {
        prompt: 'Write a short haiku about clean TypeScript.',
        maxOutputTokens: 512,
        selectedModelCode: estAnon.estimates[estAnon.estimates.length - 1].modelCode,
      },
    });
    assert.equal(estAuthRes.statusCode, 200);
    const estAuth = JSON.parse(estAuthRes.body);
    assert.equal(estAuth.userWalletAvailableMinor, '50000');
    assert.equal(estAuth.estimates[0].affordableForUser, true);

    // 5. Arena leaderboard starts completely empty (zero fake seeded votes)
    const lbEmptyRes = await app.inject({ method: 'GET', url: '/api/v1/advisor/arena/leaderboard' });
    assert.equal(lbEmptyRes.statusCode, 200);
    assert.equal(JSON.parse(lbEmptyRes.body).totalVotes, 0);

    // 6. Arena vote enforces auth (401) and distinct models (400)
    const voteUnauth = await app.inject({
      method: 'POST',
      url: '/api/v1/advisor/arena/vote',
      payload: { winnerModelCode: 'm-a', loserModelCode: 'm-b', language: 'fa', taskCategory: 'writing' },
    });
    assert.equal(voteUnauth.statusCode, 401);

    const voteSame = await app.inject({
      method: 'POST',
      url: '/api/v1/advisor/arena/vote',
      headers: { authorization: `Bearer ${user.token}` },
      payload: { winnerModelCode: 'm-a', loserModelCode: 'm-a', language: 'fa', taskCategory: 'writing' },
    });
    assert.equal(voteSame.statusCode, 400);

    const voteOk = await app.inject({
      method: 'POST',
      url: '/api/v1/advisor/arena/vote',
      headers: { authorization: `Bearer ${user.token}` },
      payload: { winnerModelCode: 'model-alpha', loserModelCode: 'model-beta', language: 'fa', taskCategory: 'coding' },
    });
    assert.equal(voteOk.statusCode, 201);

    const lbAfter = JSON.parse(
      (await app.inject({ method: 'GET', url: '/api/v1/advisor/arena/leaderboard' })).body,
    );
    assert.equal(lbAfter.totalVotes, 1);
    assert.equal(lbAfter.leaderboard[0].modelCode, 'model-alpha');
    assert.equal(lbAfter.leaderboard[0].winRatePct, 100);
    assert.equal(lbAfter.leaderboard[0].persianWinRatePct, 100);

    // Ensure unknown pricing model stays null (never coerced to 0)
    const unpricedStoreProxy = Object.create(store);
    unpricedStoreProxy.listActiveModels = async () => [
      {
        model: {
          id: 'm-unpriced',
          code: 'unpriced-model-test',
          displayName: 'Unpriced Test Model',
          routingProfile: 'ECONOMY',
          contextWindow: 4096,
          supportsVision: false,
          supportsStreaming: false,
          isActive: true,
        },
        activePricing: null,
      },
    ];
    const unpricedAdvisor = new SmartAdvisorService(
      unpricedStoreProxy,
      services.providers,
      services.routing,
      services.iranianAiHub,
      services.telegram,
      services.audit,
    );
    const estUnpriced = await unpricedAdvisor.estimateCost({
      prompt: 'hello',
      maxOutputTokens: 128,
    });
    const unpricedRow = estUnpriced.estimates.find((e) => e.modelCode === 'unpriced-model-test');
    assert.ok(unpricedRow);
    assert.equal(unpricedRow.pricingStatus, 'UNKNOWN');
    assert.equal(unpricedRow.estimatedExpectedCostMinor, null);
    assert.equal(unpricedRow.estimatedWorstCaseCostMinor, null);
  } finally {
    await app.close();
  }
});

test('ZarinpalPaymentAdapter is fail-closed in live mode and rejects invalid signatures', async () => {
  const liveUnconfigured = new ZarinpalPaymentAdapter({ isSandbox: false });
  assert.equal(liveUnconfigured.isConfigured(), false);
  await assert.rejects(
    () =>
      liveUnconfigured.initiatePayment({
        userId: 'u1',
        userEmail: 'u1@example.com',
        tierCode: 'PLUS',
        amountMinor: 100000n,
        currency: 'IRR_TOMAN',
        description: 'test',
        callbackUrl: 'https://example.com/cb',
        idempotencyKey: 'zp-test-unconf-1',
      }),
    /ZARINPAL_MERCHANT_ID/,
  );

  const liveConfigured = new ZarinpalPaymentAdapter({
    isSandbox: false,
    merchantId: 'live-merchant-uuid',
    webhookSecret: crypto.randomBytes(32).toString('hex'),
  });
  assert.equal(liveConfigured.isConfigured(), true);
  const init = await liveConfigured.initiatePayment({
    userId: 'u1',
    userEmail: 'u1@example.com',
    tierCode: 'PLUS',
    amountMinor: 100000n,
    currency: 'IRR_TOMAN',
    description: 'test',
    callbackUrl: 'https://example.com/cb',
    idempotencyKey: 'zp-test-conf-1',
  });
  const missingSig = await liveConfigured.verifyCallback({ Authority: init.authority, Status: 'OK' });
  assert.equal(missingSig.valid, false);
});

test('Iranian media editing connectors enforce SSRF guards, RBAC, zero secret echo, and honest 501', async () => {
  // SSRF validation in production mode
  assert.throws(() => validateConnectorBaseUrl('http://media.example.ir', true));
  assert.throws(() => validateConnectorBaseUrl('https://127.0.0.1:7000', true));
  assert.throws(() => validateConnectorBaseUrl('https://169.254.169.254/latest', true));
  assert.throws(() => validateConnectorBaseUrl('https://user:pass@media.example.ir', true));
  assert.equal(
    validateConnectorBaseUrl('https://media.example.ir/v1/', true),
    'https://media.example.ir/v1',
  );

  const store = new InMemoryTransactionalStore();
  await store.seedDefaults();
  const audit = new AuditLogService(store);
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/health')) {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return new Response(
      JSON.stringify({ outputUrl: 'https://media.example.ir/out/1.png', mimeType: 'image/png' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  const connectorSvc = new IranianMediaConnectorService(audit, {
    requireHttps: true,
    fetchImpl: mockFetch,
  });

  // Unconfigured edit returns honest 501 + free open-weight alternatives
  const unconf = await connectorSvc.executeEdit({
    userId: 'u-1',
    operation: 'REMOVE_BG',
    correlationId: 'corr-media-1',
  });
  assert.equal(unconf.executed, false);
  assert.equal(unconf.statusCode, 501);
  assert.ok(unconf.freeAlternatives.some((e) => e.code === 'rembg'));

  // Registering connector never echoes apiKey back
  const reg = await connectorSvc.registerConnector(
    {
      code: 'iran-rembg',
      displayName: 'Iran Rembg Service',
      kind: 'IRANIAN_FREE_API',
      baseUrl: 'https://media.example.ir',
      authMode: 'BEARER',
      apiKey: 'secret_media_tok_98765',
      supportedOperations: ['REMOVE_BG'],
      freeTierNote: 'Free open-weight self-hosted demo',
    },
    'admin-1',
    'corr-media-2',
  );
  assert.equal(reg.hasApiKey, true);
  assert.equal((reg as any).apiKey, undefined);

  const tested = await connectorSvc.testConnectorHealth(reg.id);
  assert.equal(tested.lastHealthStatus, 'HEALTHY');

  const execOk = await connectorSvc.executeEdit({
    userId: 'u-1',
    operation: 'REMOVE_BG',
    connectorId: reg.id,
    correlationId: 'corr-media-3',
  });
  assert.equal(execOk.executed, true);
  assert.equal(execOk.costStatus, 'FREE_TIER_CONNECTOR');
  assert.equal(execOk.result.outputUrl, 'https://media.example.ir/out/1.png');

  // Verify HTTP routes + RBAC
  const container = await buildBackendApp({ config: createTestConfig() });
  try {
    const catRes = await container.app.inject({
      method: 'GET',
      url: '/api/v1/iranian-ai-hub/media-edit/catalog',
    });
    assert.equal(catRes.statusCode, 200);
    const cat = JSON.parse(catRes.body);
    assert.ok(cat.freeOpenEngines.length >= 6);
    assert.ok(cat.iranianMediaProviders.length >= 2);

    const normalUser = await registerUser(container.app, 'normal-media@example.com', 'StrongPass#12345', 'Normal');
    const forbidden = await container.app.inject({
      method: 'POST',
      url: '/api/v1/iranian-ai-hub/media-edit/connectors',
      headers: { authorization: `Bearer ${normalUser.token}` },
      payload: {
        code: 'unauth-conn',
        displayName: 'Unauthorized',
        kind: 'IRANIAN_FREE_API',
        baseUrl: 'https://media.example.ir',
        authMode: 'NONE',
        supportedOperations: ['REMOVE_BG'],
      },
    });
    assert.equal(forbidden.statusCode, 403);
  } finally {
    await container.app.close();
  }
});
