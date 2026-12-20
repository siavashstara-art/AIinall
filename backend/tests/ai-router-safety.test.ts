import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { AppError } from '../src/modules/configuration/errors.js';
import { InMemoryTransactionalStore } from '../src/modules/database/memory-store.js';
import {
  classifyProviderError,
  isNormalizedProviderError,
  type ChatCompletionRequest,
  type ChatCompletionResponse,
  type ProviderAdapter,
  type ProviderHealthReport,
  type StreamingChatChunk,
} from '../src/modules/providers/contracts.js';
import { GeminiProviderAdapter } from '../src/modules/providers/gemini-adapter.js';
import { OpenAICompatibleProviderAdapter } from '../src/modules/providers/openai-compatible-adapter.js';
import { StaleRequestSweeper } from '../src/modules/routing/sweeper.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    PORT: '4020',
    HOST: '127.0.0.1',
    LOG_LEVEL: 'silent',
    SESSION_SECRET: 'test-session-secret-must-be-at-least-32-chars-long',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    RATE_LIMIT_MAX_PER_MIN: '500',
    BACKEND_STORAGE_DRIVER: 'memory',
  });
}

class SyntheticAdapter implements ProviderAdapter {
  public readonly supportsVision = true;
  public readonly supportsStreaming = true;
  public callCount = 0;
  public receivedModels: string[] = [];

  constructor(
    public readonly providerCode: string,
    public readonly defaultModel: string,
    public readonly supportedModelMap: Readonly<Record<string, string>>,
    private readonly handler: (req: ChatCompletionRequest, idx: number) => Promise<ChatCompletionResponse>,
  ) {}

  public supportsModel(modelId: string): boolean {
    return (
      modelId in this.supportedModelMap ||
      Object.values(this.supportedModelMap).includes(modelId)
    );
  }

  public listSupportedModels(): readonly string[] {
    return Object.values(this.supportedModelMap);
  }

  public async chatComplete(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    this.callCount += 1;
    this.receivedModels.push(request.upstreamModelId);
    return this.handler(request, this.callCount);
  }

  public async *chatStream(_request: ChatCompletionRequest): AsyncIterable<StreamingChatChunk> {
    yield { eventType: 'completed', finishReason: 'stop' };
  }

  public async healthCheck(): Promise<ProviderHealthReport> {
    return {
      providerCode: this.providerCode,
      status: 'DEGRADED',
      checkedAt: new Date().toISOString(),
      latencyMs: null,
      message: '[MOCK] synthetic adapter',
    };
  }
}

function makeResponse(
  providerCode: string,
  model: string,
  text: string,
  reportedId: string | null = `${providerCode}-id-${crypto.randomUUID()}`,
  inputTokens = 100,
  outputTokens = 40,
): ChatCompletionResponse {
  return {
    providerRequestId: reportedId ?? `${providerCode}-no-id-${crypto.randomUUID()}`,
    providerRequestIdReported: reportedId,
    upstreamModelId: model,
    outputText: text,
    finishReason: 'stop',
    usage: {
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      meteringStatus: 'EXACT',
    },
    ttftMs: 5,
    totalLatencyMs: 10,
  };
}

async function setupFundedUser(ctx: Awaited<ReturnType<typeof buildBackendApp>>, email: string) {
  const user = await ctx.services.auth.register(
    { email, password: 'SafeRouterPass#2026', displayName: 'Router Tester' },
    { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
  );
  const wallet = await ctx.store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
  assert.ok(wallet);
  const credited = await ctx.services.ledger.creditWallet(
    {
      walletId: wallet.id,
      amountMinor: 500_000n,
      idempotencyKey: `topup:${user.user.id}`,
      referenceType: 'TEST_TOPUP',
      referenceId: user.user.id,
      reason: 'Test top-up',
    },
    { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
  );
  return { user, wallet: credited.wallet };
}

describe('AI Router Safety Repair — Script 1 Verification Suite', () => {
  it('1. [MOCK] Primary 400 BAD_REQUEST -> no retry, no fallback', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const primary = new SyntheticAdapter('p-bad', 'model-x', { 'model-x': 'model-x' }, async () => {
        const err = new Error('Invalid parameter') as Error & { status: number };
        err.status = 400;
        throw err;
      });
      const fallback = new SyntheticAdapter('p-fb', 'model-x', { 'model-x': 'model-x' }, async () =>
        makeResponse('p-fb', 'model-x', 'Must not execute'),
      );
      ctx.services.providers.register(primary);
      ctx.services.providers.register(fallback);

      await assert.rejects(
        () =>
          ctx.services.routing.executeWithRoutingAndFallback({
            requestId: 'req-400',
            correlationId: 'corr-400',
            preferredProviderCode: 'p-bad',
            fallbackProviderCode: 'p-fb',
            maxRetries: 3,
            messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
            maxOutputTokens: 64,
            sleepFn: async () => {},
          }),
        (err: unknown) =>
          err instanceof AppError &&
          err.code === 'UPSTREAM_BAD_REQUEST' &&
          err.details?.fallbackEligible === false,
      );
      assert.equal(primary.callCount, 1);
      assert.equal(fallback.callCount, 0);
    } finally {
      await ctx.app.close();
    }
  });

  it('2. [MOCK] Provider 401/403 -> eligible fallback; Customer auth -> NEVER fallback', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const providerAuthFail = new SyntheticAdapter('p-auth', 'm1', { m1: 'm1' }, async () => {
        const err = new Error('Provider API key forbidden') as Error & { status: number };
        err.status = 403;
        throw err;
      });
      const customerAuthFail = new SyntheticAdapter('p-cust-auth', 'm1', { m1: 'm1' }, async () => {
        throw classifyProviderError(new Error('Customer token revoked'), 'p-cust-auth', [], {
          isCustomerAuth: true,
        });
      });
      const fallback = new SyntheticAdapter('p-ok', 'm1', { m1: 'm1' }, async () =>
        makeResponse('p-ok', 'm1', 'Recovered via independent provider'),
      );
      ctx.services.providers.register(providerAuthFail);
      ctx.services.providers.register(customerAuthFail);
      ctx.services.providers.register(fallback);

      // Provider 403 -> falls back cleanly
      const okRes = await ctx.services.routing.executeWithRoutingAndFallback({
        requestId: 'req-prov-403',
        correlationId: 'corr-prov-403',
        preferredProviderCode: 'p-auth',
        fallbackProviderCode: 'p-ok',
        maxRetries: 2,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
        maxOutputTokens: 64,
        sleepFn: async () => {},
      });
      assert.equal(providerAuthFail.callCount, 1);
      assert.equal(fallback.callCount, 1);
      assert.equal(okRes.fallbackUsed, true);

      // Customer auth -> NEVER falls back
      fallback.callCount = 0;
      await assert.rejects(
        () =>
          ctx.services.routing.executeWithRoutingAndFallback({
            requestId: 'req-cust-401',
            correlationId: 'corr-cust-401',
            preferredProviderCode: 'p-cust-auth',
            fallbackProviderCode: 'p-ok',
            maxRetries: 2,
            messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
            maxOutputTokens: 64,
            sleepFn: async () => {},
          }),
        (err: unknown) =>
          err instanceof AppError &&
          err.code === 'UPSTREAM_AUTH_ERROR' &&
          err.details?.isCustomerAuth === true,
      );
      assert.equal(customerAuthFail.callCount, 1);
      assert.equal(fallback.callCount, 0);
    } finally {
      await ctx.app.close();
    }
  });

  it('3. [MOCK] Timeout after dispatch -> UNCERTAIN, NO retry, NO fallback; Deadline exceeded -> stops further attempts', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const slow = new SyntheticAdapter('p-slow', 'm1', { m1: 'm1' }, async () => {
        const err = new Error('Timed out after dispatch');
        err.name = 'TimeoutError';
        throw err;
      });
      const fb = new SyntheticAdapter('p-fb', 'm1', { m1: 'm1' }, async () =>
        makeResponse('p-fb', 'm1', 'Must not run'),
      );
      ctx.services.providers.register(slow);
      ctx.services.providers.register(fb);

      await assert.rejects(
        () =>
          ctx.services.routing.executeWithRoutingAndFallback({
            requestId: 'req-timeout-uncertain',
            correlationId: 'corr-timeout-uncertain',
            preferredProviderCode: 'p-slow',
            fallbackProviderCode: 'p-fb',
            maxRetries: 3,
            messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
            maxOutputTokens: 64,
            sleepFn: async () => {},
          }),
        (err: unknown) =>
          err instanceof AppError &&
          err.code === 'UPSTREAM_TIMEOUT' &&
          err.details?.outcomeUncertain === true,
      );
      assert.equal(slow.callCount, 1);
      assert.equal(fb.callCount, 0);

      // When Retry-After exceeds remaining deadline, retry MUST be skipped cleanly (no sleep!) and eligible fallback runs if time remains.
      const rateLimited = new SyntheticAdapter('p-429-long', 'm1', { m1: 'm1' }, async () => {
        throw classifyProviderError(
          Object.assign(new Error('429 rate limited'), { status: 429 }),
          'p-429-long',
          [],
          { retryAfterMs: 5_000 },
        );
      });
      ctx.services.providers.register(rateLimited);

      const fbRecovered = await ctx.services.routing.executeWithRoutingAndFallback({
        requestId: 'req-deadline-skip-retry',
        correlationId: 'corr-deadline-skip-retry',
        preferredProviderCode: 'p-429-long',
        fallbackProviderCode: 'p-fb',
        maxRetries: 3,
        totalDeadlineMs: 120,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
        maxOutputTokens: 64,
        sleepFn: async () => {},
      });
      assert.equal(rateLimited.callCount, 1, 'Should not retry when Retry-After exceeds remaining deadline');
      assert.equal(fb.callCount, 1, 'Eligible fallback runs when deadline has not yet expired');
      assert.equal(fbRecovered.fallbackUsed, true);

      // When the primary consumes the entire deadline budget, NO retry AND NO fallback may start.
      const slow429 = new SyntheticAdapter('p-429-expire', 'm1', { m1: 'm1' }, async () => {
        await new Promise((r) => setTimeout(r, 130));
        throw classifyProviderError(
          Object.assign(new Error('429 late'), { status: 429 }),
          'p-429-expire',
        );
      });
      ctx.services.providers.register(slow429);
      fb.callCount = 0;

      await assert.rejects(
        () =>
          ctx.services.routing.executeWithRoutingAndFallback({
            requestId: 'req-deadline-expired',
            correlationId: 'corr-deadline-expired',
            preferredProviderCode: 'p-429-expire',
            fallbackProviderCode: 'p-fb',
            maxRetries: 3,
            totalDeadlineMs: 100,
            messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
            maxOutputTokens: 64,
            sleepFn: async () => {},
          }),
        (err: unknown) => err instanceof AppError,
      );
      assert.equal(slow429.callCount, 1, 'Must not retry after deadline expired');
      assert.equal(fb.callCount, 0, 'Must not start fallback after deadline expired');
    } finally {
      await ctx.app.close();
    }
  });

  it('4. [MOCK] Unknown model ID is strictly rejected (never silently mapped to default model)', async () => {
    const gemini = new GeminiProviderAdapter('AIzaSyFakeTestValue1234567890abcdef');
    assert.throws(
      () => gemini.resolveUpstreamModel('totally-unknown-model-999'),
      (err: unknown) => err instanceof AppError && err.code === 'UPSTREAM_BAD_REQUEST',
    );
    const openAi = new OpenAICompatibleProviderAdapter({
      baseUrl: 'https://api.vendor.invalid/v1',
      apiKey: 'sk-fake-test-value-1234567890abcdef',
      defaultModel: 'gpt-4o-mini',
      fetchImpl: async () => new Response('{}', { status: 200 }),
    });
    assert.throws(
      () => openAi.resolveUpstreamModel('nonexistent-model-xyz'),
      (err: unknown) => isNormalizedProviderError(err) && err.code === 'UPSTREAM_BAD_REQUEST',
    );
  });

  it('5. [INTEGRATION-MEMORY] request_attempts recorded with truthful nullable IDs & costs, unique(requestRecordId, attemptNumber)', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { user } = await setupFundedUser(ctx, 'attempts@tavana.ai');
      const models = await ctx.store.listActiveModels();
      const targetModel = models[0]!;
      const modelCode = targetModel.model.code;

      const primary = new SyntheticAdapter(
        'primary-prov',
        modelCode,
        { [modelCode]: modelCode },
        async () => {
          throw Object.assign(new Error('503 temporary outage'), { status: 503 });
        },
      );
      const secondary = new SyntheticAdapter(
        'secondary-prov',
        modelCode,
        { [modelCode]: modelCode },
        // Deliberately pass null providerRequestIdReported to verify we NEVER fabricate IDs in request_attempts
        async () => makeResponse('secondary-prov', modelCode, 'Attempt 2 succeeded', null, 80, 20),
      );
      ctx.services.providers.register(primary);
      ctx.services.providers.register(secondary);

      await store.upsertModelRoute({
        modelId: targetModel.model.id,
        providerCode: 'primary-prov',
        upstreamModelId: modelCode,
        priority: 10,
        enabled: true,
        providerInputCost: null,
        providerOutputCost: null,
        providerCostCurrency: null,
        executable: true,
      });
      await store.upsertModelRoute({
        modelId: targetModel.model.id,
        providerCode: 'secondary-prov',
        upstreamModelId: modelCode,
        priority: 20,
        enabled: true,
        providerInputCost: null, // Unknown cost MUST remain null, never 0n
        providerOutputCost: null,
        providerCostCurrency: null,
        executable: true,
      });

      const { request } = await ctx.services.routing.createAndReserveRequest({
        userId: user.user.id,
        channel: 'CHAT',
        idempotencyKey: 'idem-attempts-001',
        correlationId: 'corr-attempts-001',
        modelCode,
        estimatedInputTokens: 50,
        maxOutputTokens: 128,
      });
      await ctx.services.routing.transitionRequestState(request.id, 'PROVIDER_SUBMITTED');

      const res = await ctx.services.routing.executeWithRoutingAndFallback({
        requestId: request.id,
        correlationId: 'corr-attempts-001',
        actorUserId: user.user.id,
        modelCode,
        preferredProviderCode: 'primary-prov',
        fallbackProviderCode: 'secondary-prov',
        maxRetries: 0,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
        maxOutputTokens: 128,
        sleepFn: async () => {},
      });
      assert.equal(res.fallbackUsed, true);

      const attempts = await store.listRequestAttemptsByRequestId(request.id);
      assert.equal(attempts.length, 2);
      assert.equal(attempts[0]?.attemptNumber, 1);
      assert.equal(attempts[0]?.outcome, 'FAILED');
      assert.equal(attempts[0]?.httpStatus, 503);
      assert.equal(attempts[1]?.attemptNumber, 2);
      assert.equal(attempts[1]?.outcome, 'SUCCESS');
      assert.equal(attempts[1]?.providerRequestId, null, 'Must NOT fabricate missing providerRequestId');
      assert.equal(attempts[1]?.providerCostMinor, null, 'Unknown acquisition cost must stay null, never 0n');
      assert.equal(attempts[1]?.inputTokens, 80);
      assert.equal(attempts[1]?.outputTokens, 20);

      // Unique constraint enforcement on (requestRecordId, attemptNumber)
      await assert.rejects(
        () =>
          store.createRequestAttempt({
            requestRecordId: request.id,
            attemptNumber: 1,
            providerCode: 'primary-prov',
            upstreamModelId: modelCode,
            completedAt: null,
            outcome: 'IN_FLIGHT',
            providerRequestId: null,
            inputTokens: null,
            outputTokens: null,
            providerCostMinor: null,
            providerCostCurrency: null,
            errorCode: null,
            httpStatus: null,
            latencyMs: null,
          }),
        (err: unknown) => err instanceof AppError && err.code === 'CONFLICT',
      );
    } finally {
      await ctx.app.close();
    }
  });

  it('6. [INTEGRATION-MEMORY] API key auth, status check, RPM limit, required Idempotency-Key, duplicate dispatch 409, and providerCode disallowed', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { user } = await setupFundedUser(ctx, 'apikey@tavana.ai');
      const models = await ctx.store.listActiveModels();
      const targetModel = models[0]!;
      const modelCode = targetModel.model.code;

      const adapter = new SyntheticAdapter(
        'real-like-prov',
        modelCode,
        { [modelCode]: modelCode },
        async () => makeResponse('real-like-prov', modelCode, 'API key response ok', 'up-123', 40, 20),
      );
      ctx.services.providers.register(adapter);
      await store.upsertModelRoute({
        modelId: targetModel.model.id,
        providerCode: 'real-like-prov',
        upstreamModelId: modelCode,
        priority: 1,
        enabled: true,
        providerInputCost: null,
        providerOutputCost: null,
        providerCostCurrency: null,
        visibleToCustomers: true,
        executable: true,
        commerciallyApprovedAt: new Date(),
      });

      const createdKey = await ctx.services.apiKeys.createKey(
        user.user.id,
        { name: 'Test Dev Key', rateLimitRpm: 3, spendCapMinor: 100_000n },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      const rawKey = createdKey.secretKeyOnce;

      // Missing Idempotency-Key for API key request -> 400
      const missingIdemRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: { authorization: `Bearer ${rawKey}` },
        payload: {
          modelCode,
          providerCode: 'forbidden-bypass-attempt', // Must be ignored/stripped!
          messages: [{ role: 'user', text: 'hello via api key' }],
        },
      });
      assert.equal(missingIdemRes.statusCode, 400);

      // Valid request with Idempotency-Key -> 200 and UsageRecord created atomically
      const okRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: {
          authorization: `Bearer ${rawKey}`,
          'idempotency-key': 'idem-apikey-0001',
        },
        payload: {
          modelCode,
          providerCode: 'forbidden-bypass-attempt',
          messages: [{ role: 'user', text: 'hello via api key' }],
        },
      });
      assert.equal(okRes.statusCode, 200);
      const body = okRes.json();
      assert.equal(body.providerCode, 'real-like-prov');
      assert.equal(body.financialState, 'SETTLED');
      assert.equal(adapter.callCount, 1);

      const usage = await store.listUsageRecordsByUser(user.user.id, 10);
      assert.equal(usage.length, 1);
      assert.equal(usage[0]?.apiKeyId, createdKey.apiKey.id);

      // Replay with same Idempotency-Key -> 409 CONFLICT and MUST NOT dispatch again!
      const replayRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: {
          authorization: `Bearer ${rawKey}`,
          'idempotency-key': 'idem-apikey-0001',
        },
        payload: {
          modelCode,
          messages: [{ role: 'user', text: 'hello via api key' }],
        },
      });
      assert.equal(replayRes.statusCode, 409);
      assert.equal(adapter.callCount, 1, 'Duplicate dispatch must NEVER invoke provider twice');

      // 3rd request within 1 minute hits rateLimitRpm=2 -> 429
      const rpmRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: {
          authorization: `Bearer ${rawKey}`,
          'idempotency-key': 'idem-apikey-0002',
        },
        payload: {
          modelCode,
          messages: [{ role: 'user', text: 'third call' }],
        },
      });
      assert.equal(rpmRes.statusCode, 429);

      // Revoked key -> 401
      await ctx.services.apiKeys.updateKey(
        user.user.id,
        createdKey.apiKey.id,
        { status: 'REVOKED' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      const revokedRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: {
          authorization: `Bearer ${rawKey}`,
          'idempotency-key': 'idem-apikey-0003',
        },
        payload: { modelCode, messages: [{ role: 'user', text: 'should fail' }] },
      });
      assert.equal(revokedRes.statusCode, 401);
    } finally {
      await ctx.app.close();
    }
  });

  it('7. [INTEGRATION-MEMORY] Non-fatal audit failure preserves successful provider response & never repeats call', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const adapter = new SyntheticAdapter('p-ok-audit', 'm1', { m1: 'm1' }, async () =>
        makeResponse('p-ok-audit', 'm1', 'Must survive audit failure'),
      );
      ctx.services.providers.register(adapter);

      // Force audit.record to fail temporarily
      const origRecord = ctx.services.audit.record.bind(ctx.services.audit);
      ctx.services.audit.record = async () => {
        throw new Error('Audit DB write failed');
      };
      const loggedErrors: string[] = [];

      const res = await ctx.services.routing.executeWithRoutingAndFallback({
        requestId: 'req-audit-fail',
        correlationId: 'corr-audit-fail',
        preferredProviderCode: 'p-ok-audit',
        modelCode: 'm1',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
        maxOutputTokens: 64,
        onLogError: (msg) => loggedErrors.push(msg),
      });

      ctx.services.audit.record = origRecord;
      assert.equal(res.response.outputText, 'Must survive audit failure');
      assert.equal(adapter.callCount, 1, 'Must never repeat provider call when audit fails');
      assert.ok(loggedErrors.length >= 1, 'Audit failure must be visibly logged');
    } finally {
      await ctx.app.close();
    }
  });

  it('8. [INTEGRATION-MEMORY] Ledger settlement overage audits explicitly; capping option prevents silent extra debit', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { user, wallet } = await setupFundedUser(ctx, 'overage@tavana.ai');
      const models = await ctx.store.listActiveModels();
      const targetModel = models[0]!;

      const { request } = await ctx.services.routing.createAndReserveRequest({
        userId: user.user.id,
        channel: 'CHAT',
        idempotencyKey: 'idem-overage-cap-1',
        correlationId: 'corr-overage-cap-1',
        modelCode: targetModel.model.code,
        estimatedInputTokens: 10,
        maxOutputTokens: 16,
      });
      await ctx.services.routing.transitionRequestState(request.id, 'PROVIDER_SUBMITTED');
      await ctx.services.routing.transitionRequestState(request.id, 'COMPLETED');

      const uncapped = request.reservedAmountMinor + 500n;
      const settled = await ctx.services.ledger.settleRequest(
        {
          requestRecordId: request.id,
          actualCostMinor: uncapped,
          idempotencyKey: 'settle:idem-overage-cap-1',
          reason: 'Settle capped test',
          allowOverage: false,
        },
        { actorUserId: user.user.id, correlationId: 'corr-overage-cap-1' },
      );

      assert.equal(settled.request.settledAmountMinor, request.reservedAmountMinor);
      const afterWallet = await ctx.store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
      assert.equal(afterWallet!.availableMinor, wallet.availableMinor - request.reservedAmountMinor);

      const audits = await store.listAuditLogs(20);
      const overageAudit = audits.find((a) => a.action === 'ledger.request.overage_detected');
      assert.ok(overageAudit, 'Must emit explicit ledger.request.overage_detected audit');
      assert.equal((overageAudit.metadata as Record<string, unknown>).uncappedAmountMinor, uncapped.toString());
      assert.equal((overageAudit.metadata as Record<string, unknown>).cappedToReserved, true);
    } finally {
      await ctx.app.close();
    }
  });

  it('9. [INTEGRATION-MEMORY] StaleRequestSweeper releases pre-dispatch holds once, marks in-flight UNKNOWN, NEVER auto-releases UNKNOWN, prevents overlap', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { user, wallet } = await setupFundedUser(ctx, 'sweeper@tavana.ai');
      const models = await ctx.store.listActiveModels();
      const modelCode = models[0]!.model.code;

      const r1 = (
        await ctx.services.routing.createAndReserveRequest({
          userId: user.user.id,
          channel: 'CHAT',
          idempotencyKey: 'idem-sweep-1',
          correlationId: 'corr-sweep-1',
          modelCode,
          estimatedInputTokens: 20,
          maxOutputTokens: 64,
        })
      ).request;

      const r2 = (
        await ctx.services.routing.createAndReserveRequest({
          userId: user.user.id,
          channel: 'CHAT',
          idempotencyKey: 'idem-sweep-2',
          correlationId: 'corr-sweep-2',
          modelCode,
          estimatedInputTokens: 20,
          maxOutputTokens: 64,
        })
      ).request;
      await ctx.services.routing.transitionRequestState(r2.id, 'PROVIDER_SUBMITTED');

      const r3 = (
        await ctx.services.routing.createAndReserveRequest({
          userId: user.user.id,
          channel: 'CHAT',
          idempotencyKey: 'idem-sweep-3',
          correlationId: 'corr-sweep-3',
          modelCode,
          estimatedInputTokens: 20,
          maxOutputTokens: 64,
        })
      ).request;
      await ctx.services.routing.transitionRequestState(r3.id, 'PROVIDER_SUBMITTED');
      await ctx.services.routing.markProviderOutcomeUnknown(r3.id, 'Earlier timeout', {
        actorUserId: null,
        correlationId: 'corr-sweep-3',
      });

      const sweeper = new StaleRequestSweeper(store, ctx.services.ledger, ctx.services.audit, {
        preDispatchStaleMs: 1_000,
        inFlightDeadlineMs: 1_000,
      });

      // Run sweep "in the future" so all 3 are older than threshold
      const futureNow = new Date(Date.now() + 60_000);
      const pass1 = await sweeper.runOnce(futureNow);
      assert.equal(pass1.releasedPreDispatchCount, 1);
      assert.equal(pass1.markedUnknownInFlightCount, 1);

      const after1 = await store.findRequestRecordById(r1.id);
      const after2 = await store.findRequestRecordById(r2.id);
      const after3 = await store.findRequestRecordById(r3.id);
      assert.equal(after1?.state, 'RELEASED');
      assert.equal(after2?.state, 'UNKNOWN_REQUIRES_RECONCILIATION');
      assert.equal(after3?.state, 'UNKNOWN_REQUIRES_RECONCILIATION');

      // Second pass must be idempotent and NEVER release r2 or r3
      const pass2 = await sweeper.runOnce(new Date(futureNow.getTime() + 86_400_000));
      assert.equal(pass2.releasedPreDispatchCount, 0);
      assert.equal(pass2.markedUnknownInFlightCount, 0);

      // Verify wallet kept r2 and r3 held while releasing r1 exactly once
      const wAfter = await store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
      assert.equal(wAfter!.reservedMinor, r2.reservedAmountMinor + r3.reservedAmountMinor);
      assert.equal(
        wAfter!.availableMinor,
        wallet.availableMinor - r2.reservedAmountMinor - r3.reservedAmountMinor,
      );
    } finally {
      await ctx.app.close();
    }
  });

  it('10. [INTEGRATION-MEMORY] Capability honesty exposes visibleToCustomers, executable, and commerciallyApproved separately', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const modelsBefore = await ctx.services.models.listModels();
      assert.ok(modelsBefore.length > 0);
      for (const m of modelsBefore) {
        assert.equal(m.executable, false, 'With no adapters registered, no model may advertise executable=true');
        assert.equal(m.supportsStreaming, false, 'Non-executable models must not advertise live streaming');
        assert.equal(m.commerciallyApproved, false);
        assert.equal(typeof m.visibleToCustomers, 'boolean');
      }

      const firstModel = modelsBefore[0]!;
      const adapter = new SyntheticAdapter(
        'cap-prov',
        firstModel.code,
        { [firstModel.code]: firstModel.code },
        async () => makeResponse('cap-prov', firstModel.code, 'ok'),
      );
      ctx.services.providers.register(adapter);
      await store.upsertModelRoute({
        modelId: firstModel.id,
        providerCode: 'cap-prov',
        upstreamModelId: firstModel.code,
        priority: 1,
        enabled: true,
        providerInputCost: null,
        providerOutputCost: null,
        providerCostCurrency: null,
        visibleToCustomers: true,
        executable: true,
        commerciallyApprovedAt: null,
      });

      const modelsAfter = await ctx.services.models.listModels();
      const updated = modelsAfter.find((m) => m.id === firstModel.id)!;
      assert.equal(updated.visibleToCustomers, true);
      assert.equal(updated.executable, true);
      assert.equal(updated.commerciallyApproved, false);
    } finally {
      await ctx.app.close();
    }
  });
});
