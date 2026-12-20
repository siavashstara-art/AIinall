import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { AppError } from '../src/modules/configuration/errors.js';
import { InMemoryTransactionalStore } from '../src/modules/database/memory-store.js';
import {
  classifyProviderError,
  type ChatCompletionRequest,
  type ChatCompletionResponse,
  type ProviderAdapter,
  type ProviderHealthReport,
  type StreamingChatChunk,
} from '../src/modules/providers/contracts.js';
import { ProviderCircuitBreaker } from '../src/modules/routing/circuit-breaker.js';
import { StaleRequestSweeper } from '../src/modules/routing/sweeper.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    PORT: '4032',
    HOST: '127.0.0.1',
    LOG_LEVEL: 'silent',
    SESSION_SECRET: 'test-session-secret-must-be-at-least-32-chars-long',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    RATE_LIMIT_MAX_PER_MIN: '500',
    BACKEND_STORAGE_DRIVER: 'memory',
    SWEEPER_INTERVAL_MS: '15000',
  });
}

class ControlledAdapter implements ProviderAdapter {
  public readonly supportsVision = true;
  public readonly supportsStreaming = false;
  public callCount = 0;

  constructor(
    public readonly providerCode: string,
    public readonly defaultModel: string,
    public readonly supportedModelMap: Readonly<Record<string, string>>,
    private readonly handler: (req: ChatCompletionRequest, idx: number) => Promise<ChatCompletionResponse>,
  ) {}

  supportsModel(modelId: string): boolean {
    return (
      modelId in this.supportedModelMap ||
      Object.values(this.supportedModelMap).includes(modelId)
    );
  }

  async chatComplete(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    this.callCount += 1;
    return this.handler(request, this.callCount);
  }

  async *chatStream(): AsyncIterable<StreamingChatChunk> {
    yield { eventType: 'completed', finishReason: 'stop' };
  }

  async healthCheck(): Promise<ProviderHealthReport> {
    return {
      providerCode: this.providerCode,
      status: 'HEALTHY',
      checkedAt: new Date().toISOString(),
      latencyMs: 5,
      message: '[MOCK] controlled',
    };
  }
}

function okResponse(providerCode: string, model: string, text: string): ChatCompletionResponse {
  return {
    providerRequestId: `req-${crypto.randomUUID()}`,
    providerRequestIdReported: `up-${crypto.randomUUID()}`,
    upstreamModelId: model,
    outputText: text,
    finishReason: 'stop',
    usage: { inputTokens: 30, outputTokens: 15, totalTokens: 45, meteringStatus: 'EXACT' },
    ttftMs: 5,
    totalLatencyMs: 12,
  };
}

async function setupUser(ctx: Awaited<ReturnType<typeof buildBackendApp>>, email: string, balance = 500_000n) {
  const reg = await ctx.services.auth.register(
    { email, password: 'RelTestPassword#2026', displayName: 'Rel Tester' },
    { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
  );
  const wallet = await ctx.store.findWalletByUserId(reg.user.id, 'IRR_TOMAN');
  assert.ok(wallet);
  await ctx.services.ledger.creditWallet(
    {
      walletId: wallet.id,
      amountMinor: balance,
      idempotencyKey: `seed:${reg.user.id}:${crypto.randomUUID()}`,
      referenceType: 'TEST_SEED',
      referenceId: 'seed-rel',
      reason: 'Seed reliability balance',
    },
    { actorUserId: null, correlationId: crypto.randomUUID() },
  );
  return { user: reg.user, sessionToken: reg.sessionToken, wallet };
}

describe('SCRIPT 02 — Router Reliability & Financial Integrity Suite', () => {
  it('1. [MOCK] Circuit breaker CLOSED -> OPEN -> HALF_OPEN single trial -> CLOSED recovery & concurrency guard', () => {
    let now = 10_000;
    const transitions: string[] = [];
    const breaker = new ProviderCircuitBreaker({
      failureThreshold: 3,
      recoveryIntervalMs: 5_000,
      halfOpenMaxInFlight: 1,
      nowMs: () => now,
      onTransition: (e) => transitions.push(`${e.from}->${e.to}`),
    });

    const serverErr = classifyProviderError(Object.assign(new Error('503'), { status: 503 }), 'p1');
    const badReqErr = classifyProviderError(Object.assign(new Error('400'), { status: 400 }), 'p1');
    const custAuthErr = classifyProviderError(new Error('bad user key'), 'p1', [], { isCustomerAuth: true });

    // Non-availability errors must NOT trip circuit
    breaker.recordFailure('p1', badReqErr);
    breaker.recordFailure('p1', custAuthErr);
    assert.equal(breaker.getSnapshot('p1').state, 'CLOSED');
    assert.equal(breaker.getSnapshot('p1').consecutiveFailures, 0);

    // 3 availability failures trip CLOSED -> OPEN
    breaker.recordFailure('p1', serverErr);
    breaker.recordFailure('p1', serverErr);
    assert.equal(breaker.getSnapshot('p1').state, 'CLOSED');
    breaker.recordFailure('p1', serverErr);
    assert.equal(breaker.getSnapshot('p1').state, 'OPEN');

    // Blocked during cooldown
    const blocked = breaker.beforeRequest('p1');
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.state, 'OPEN');
    assert.ok(blocked.retryAfterMs > 0);

    // Advance past recovery interval -> single HALF_OPEN trial permitted, concurrent 2nd blocked
    now += 5_000;
    const trial1 = breaker.beforeRequest('p1');
    assert.equal(trial1.allowed, true);
    assert.equal(trial1.state, 'HALF_OPEN');
    assert.equal(trial1.isTrial, true);

    const trial2 = breaker.beforeRequest('p1');
    assert.equal(trial2.allowed, false);
    assert.equal(trial2.state, 'HALF_OPEN');

    // Trial fails -> immediately re-opens OPEN
    breaker.recordFailure('p1', serverErr, { isTrial: true });
    assert.equal(breaker.getSnapshot('p1').state, 'OPEN');

    // Next recovery interval -> trial succeeds -> CLOSED
    now += 5_000;
    const trial3 = breaker.beforeRequest('p1');
    assert.equal(trial3.allowed, true);
    assert.equal(trial3.state, 'HALF_OPEN');
    breaker.recordSuccess('p1');
    assert.equal(breaker.getSnapshot('p1').state, 'CLOSED');
    assert.deepEqual(transitions, ['CLOSED->OPEN', 'OPEN->HALF_OPEN', 'HALF_OPEN->OPEN', 'OPEN->HALF_OPEN', 'HALF_OPEN->CLOSED']);
  });

  it('2. [INTEGRATION-MEMORY] Open circuit breaker actually prevents calling unhealthy primary and fails over to healthy fallback', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const primary = new ControlledAdapter('p-unhealthy', 'm1', { m1: 'm1' }, async () => {
        throw Object.assign(new Error('503 outage'), { status: 503 });
      });
      const fallback = new ControlledAdapter('p-healthy', 'm1', { m1: 'm1' }, async () =>
        okResponse('p-healthy', 'm1', 'served-by-fallback'),
      );
      ctx.services.providers.register(primary);
      ctx.services.providers.register(fallback);

      // Trip primary circuit with threshold=2
      for (let i = 0; i < 2; i += 1) {
        const res = await ctx.services.routing.executeWithRoutingAndFallback({
          requestId: `req-trip-${i}`,
          correlationId: `corr-trip-${i}`,
          preferredProviderCode: 'p-unhealthy',
          fallbackProviderCode: 'p-healthy',
          modelCode: 'm1',
          maxRetries: 0,
          circuitBreakerThreshold: 2,
          messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
          maxOutputTokens: 64,
        });
        assert.equal(res.providerCode, 'p-healthy');
        assert.equal(res.fallbackUsed, true);
      }

      const callsAfterTrip = primary.callCount;
      assert.equal(callsAfterTrip, 2);
      assert.equal(ctx.services.routing.getCircuitBreaker().getSnapshot('p-unhealthy').state, 'OPEN');

      // Next request must NOT invoke primary at all (callCount remains 2!)
      const resWhileOpen = await ctx.services.routing.executeWithRoutingAndFallback({
        requestId: 'req-while-open',
        correlationId: 'corr-while-open',
        preferredProviderCode: 'p-unhealthy',
        fallbackProviderCode: 'p-healthy',
        modelCode: 'm1',
        maxRetries: 1,
        circuitBreakerThreshold: 2,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'hi again' }] }],
        maxOutputTokens: 64,
      });
      assert.equal(primary.callCount, callsAfterTrip, 'Circuit OPEN must block calls to unhealthy primary');
      assert.equal(resWhileOpen.providerCode, 'p-healthy');
    } finally {
      await ctx.app.close();
    }
  });

  it('3. [INTEGRATION-MEMORY] Shared store circuit snapshot hydration propagates OPEN state across instances', async () => {
    const store = new InMemoryTransactionalStore();
    const b1 = new ProviderCircuitBreaker({ failureThreshold: 1, recoveryIntervalMs: 30_000, sharedStore: store });
    const err = classifyProviderError(Object.assign(new Error('503'), { status: 503 }), 'shared-prov');
    b1.recordFailure('shared-prov', err);
    // Allow fire-and-forget microtask to persist to system_configs
    await new Promise((r) => setTimeout(r, 15));

    const b2 = new ProviderCircuitBreaker({ failureThreshold: 1, recoveryIntervalMs: 30_000, sharedStore: store });
    await b2.syncFromSharedStore();
    assert.equal(b2.getSnapshot('shared-prov').state, 'OPEN');
    assert.equal(b2.beforeRequest('shared-prov').allowed, false);
  });

  it('4. [INTEGRATION-MEMORY] Post-dispatch timeout halts retry & fallback, marks outcomeUncertain, and keeps reservation held', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { user, sessionToken, wallet } = await setupUser(ctx, 'timeout@aiinall.test', 200_000n);
      const model = (await store.listActiveModels())[0]!.model;
      const slowPrimary = new ControlledAdapter('p-timeout', model.code, { [model.code]: model.code }, async () => {
        throw Object.assign(new Error('Upstream timed out after dispatch'), { name: 'TimeoutError' });
      });
      const fb = new ControlledAdapter('p-fb-never', model.code, { [model.code]: model.code }, async () =>
        okResponse('p-fb-never', model.code, 'should-never-run'),
      );
      ctx.services.providers.register(slowPrimary);
      ctx.services.providers.register(fb);
      for (const [p, prio] of [['p-timeout', 1], ['p-fb-never', 2]] as const) {
        await store.upsertModelRoute({
          modelId: model.id,
          providerCode: p,
          upstreamModelId: model.code,
          priority: prio,
          enabled: true,
          providerInputCost: null,
          providerOutputCost: null,
          providerCostCurrency: null,
          visibleToCustomers: true,
          executable: true,
          commerciallyApprovedAt: new Date(),
        });
      }

      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: { authorization: `Bearer ${sessionToken}`, 'idempotency-key': 'idem-timeout-uncertain-1' },
        payload: { modelCode: model.code, messages: [{ role: 'user', text: 'timeout test' }] },
      });
      assert.equal(res.statusCode, 504);
      assert.equal(slowPrimary.callCount, 1, 'Uncertain timeout must NOT auto-retry');
      assert.equal(fb.callCount, 0, 'Uncertain timeout must NOT auto-fallback');

      const wAfter = await store.findWalletByUserId(user.id, 'IRR_TOMAN');
      assert.ok(wAfter!.reservedMinor > 0n, 'Hold must remain locked pending reconciliation');
      assert.equal(wAfter!.availableMinor + wAfter!.reservedMinor, wallet.availableMinor + 200_000n - wallet.availableMinor);
      const unresolved = await store.listUnresolvedRequests();
      assert.equal(unresolved.length, 1);
      assert.equal(unresolved[0]?.state, 'UNKNOWN_REQUIRES_RECONCILIATION');

      // Reconcile report remains balanced
      const recon = await ctx.services.ledger.generateReconciliationReport();
      assert.equal(recon.isBalanced, true);
      assert.equal(recon.unresolvedRequestCount, 1);
    } finally {
      await ctx.app.close();
    }
  });

  it('5. [INTEGRATION-MEMORY] Rate limit (429) retries within budget & falls back to independent provider with attempt trace', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const p429 = new ControlledAdapter('p-429', 'm1', { m1: 'm1' }, async () => {
        throw Object.assign(new Error('429 rate limited'), { status: 429 });
      });
      const pOk = new ControlledAdapter('p-ok', 'm1', { m1: 'm1' }, async () =>
        okResponse('p-ok', 'm1', 'fallback-after-429'),
      );
      ctx.services.providers.register(p429);
      ctx.services.providers.register(pOk);

      const res = await ctx.services.routing.executeWithRoutingAndFallback({
        requestId: 'req-429-fb',
        correlationId: 'corr-429-fb',
        preferredProviderCode: 'p-429',
        fallbackProviderCode: 'p-ok',
        modelCode: 'm1',
        maxRetries: 1,
        sleepFn: async () => undefined,
        messages: [{ role: 'user', content: [{ type: 'text', text: 'test 429' }] }],
        maxOutputTokens: 64,
      });
      assert.equal(res.providerCode, 'p-ok');
      assert.equal(res.fallbackUsed, true);
      assert.equal(p429.callCount, 2); // 1 initial + 1 retry
      assert.equal(pOk.callCount, 1);
    } finally {
      await ctx.app.close();
    }
  });

  it('6. [INTEGRATION-MEMORY] StaleRequestSweeper starts, tracks status, prevents overlap, and drains gracefully on app.close()', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    const logs: string[] = [];
    const customSweeper = new StaleRequestSweeper(store, ctx.services.ledger, ctx.services.audit, {
      preDispatchStaleMs: 1_000,
      inFlightDeadlineMs: 1_000,
      onLogInfo: (m) => logs.push(m),
    });

    customSweeper.start(10_000);
    assert.equal(customSweeper.isStarted(), true);
    assert.equal(customSweeper.getStatus().intervalMs, 10_000);

    // Overlap guard: run two concurrent passes
    const [p1, p2] = await Promise.all([
      customSweeper.runOnce(),
      customSweeper.runOnce(),
    ]);
    assert.equal(p1.skippedDueToOverlap || p2.skippedDueToOverlap, true);
    assert.equal(customSweeper.getStatus().totalRuns, 1);

    await customSweeper.stopAndDrain();
    assert.equal(customSweeper.isStarted(), false);
    assert.equal(customSweeper.isRunning(), false);
    assert.ok(logs.some((l) => l.includes('started')));
    assert.ok(logs.some((l) => l.includes('stopped')));

    await ctx.app.close();
  });

  it('7. [INTEGRATION-MEMORY] Ledger idempotency rejects conflicting credit/adjustment amounts and stays balanced after refund', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { user, wallet } = await setupUser(ctx, 'ledger-int@aiinall.test', 100_000n);
      const model = (await store.listActiveModels())[0]!.model;

      // Conflicting credit reuse with same idempotencyKey -> 409 IDEMPOTENCY_CONFLICT
      await ctx.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 5_000n,
          idempotencyKey: 'credit-fixed-key',
          referenceType: 'TOPUP',
          referenceId: 'ref-1',
          reason: 'Initial topup',
        },
        { actorUserId: null, correlationId: crypto.randomUUID() },
      );
      await assert.rejects(
        () =>
          ctx.services.ledger.creditWallet(
            {
              walletId: wallet.id,
              amountMinor: 9_999n,
              idempotencyKey: 'credit-fixed-key',
              referenceType: 'TOPUP',
              referenceId: 'ref-1',
              reason: 'Conflicting amount replay',
            },
            { actorUserId: null, correlationId: crypto.randomUUID() },
          ),
        (err: unknown) => err instanceof AppError && err.code === 'IDEMPOTENCY_CONFLICT',
      );

      // Failed execution refund cycle preserves exact double-entry balance
      const { request } = await ctx.services.routing.createAndReserveRequest({
        userId: user.id,
        channel: 'CHAT',
        idempotencyKey: 'idem-refund-check',
        correlationId: crypto.randomUUID(),
        modelCode: model.code,
        estimatedInputTokens: 30,
        maxOutputTokens: 64,
      });
      await ctx.services.routing.transitionRequestState(request.id, 'PROVIDER_SUBMITTED');
      await ctx.services.routing.transitionRequestState(request.id, 'FAILED');
      await ctx.services.ledger.releaseReservation(
        {
          requestRecordId: request.id,
          idempotencyKey: 'release:idem-refund-check',
          reason: 'Provider failed pre-billing',
        },
        { actorUserId: user.id, correlationId: crypto.randomUUID() },
      );

      const recon = await ctx.services.ledger.generateReconciliationReport();
      assert.equal(recon.isBalanced, true);
      assert.equal(recon.unbalancedTransactionIds.length, 0);
      assert.equal(recon.walletDiscrepancies.length, 0);

      const wAfter = await store.findWalletByUserId(user.id, 'IRR_TOMAN');
      assert.equal(wAfter?.reservedMinor, 0n);
      assert.equal(wAfter?.availableMinor, 105_000n);
    } finally {
      await ctx.app.close();
    }
  });

  it('8. [MOCK] Circuit breaker excludes auth (401/403) and validation (400) errors from failure counts and releases HALF_OPEN trial slot', () => {
    let clock = 1_000;
    const breaker = new ProviderCircuitBreaker({
      failureThreshold: 2,
      recoveryIntervalMs: 5_000,
      halfOpenMaxInFlight: 1,
      nowMs: () => clock,
    });

    const authErr = classifyProviderError(Object.assign(new Error('401 bad key'), { status: 401 }), 'p-auth');
    const badReqErr = classifyProviderError(Object.assign(new Error('400 invalid'), { status: 400 }), 'p-auth');
    assert.equal(authErr.code, 'UPSTREAM_AUTH_ERROR');
    assert.equal(badReqErr.code, 'UPSTREAM_BAD_REQUEST');

    // Repeated auth & validation errors must never trip CLOSED -> OPEN
    for (let i = 0; i < 5; i += 1) {
      breaker.recordFailure('p-auth', authErr);
      breaker.recordFailure('p-auth', badReqErr);
    }
    assert.equal(breaker.getSnapshot('p-auth').state, 'CLOSED');
    assert.equal(breaker.getSnapshot('p-auth').consecutiveFailures, 0);

    // Trip via real 503 availability errors, advance to HALF_OPEN, then verify auth error releases trial slot
    const serverErr = classifyProviderError(Object.assign(new Error('503 down'), { status: 503 }), 'p-auth');
    breaker.recordFailure('p-auth', serverErr);
    breaker.recordFailure('p-auth', serverErr);
    assert.equal(breaker.getSnapshot('p-auth').state, 'OPEN');

    clock += 5_001;
    const trial = breaker.beforeRequest('p-auth');
    assert.equal(trial.allowed, true);
    assert.equal(trial.state, 'HALF_OPEN');
    assert.equal(trial.isTrial, true);

    breaker.recordFailure('p-auth', authErr, { isTrial: true });
    assert.equal(breaker.getSnapshot('p-auth').state, 'HALF_OPEN');
    assert.equal(breaker.getSnapshot('p-auth').halfOpenInFlight, 0);
  });

  it('9. [INTEGRATION-MEMORY] GET /api/v1/providers/status exposes routeAvailability and circuitStates with zero secrets or internal costs', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { sessionToken } = await setupUser(ctx, 'status@aiinall.test', 10_000n);
      const model = (await store.listActiveModels())[0]!.model;
      await store.upsertModelRoute({
        modelId: model.id,
        providerCode: 'status-prov',
        upstreamModelId: 'secret-cost-check',
        priority: 1,
        enabled: true,
        providerInputCost: 1234n,
        providerOutputCost: 5678n,
        providerCostCurrency: 'USD',
        visibleToCustomers: true,
        executable: true,
        commerciallyApprovedAt: new Date(),
      });

      const res = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/providers/status',
        headers: { authorization: `Bearer ${sessionToken}` },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.ok(body.routeAvailability);
      assert.ok(body.routeAvailability.totalRoutes >= 1);
      assert.ok(body.routeAvailability.approvedRoutes >= 1);
      assert.ok(Array.isArray(body.routeAvailability.byProvider));
      assert.ok(Array.isArray(body.circuitStates));

      const raw = JSON.stringify(body);
      assert.equal(raw.includes('providerInputCost'), false);
      assert.equal(raw.includes('providerOutputCost'), false);
      assert.equal(raw.includes('apiKey'), false);
      assert.equal(raw.includes('secret'), false);
    } finally {
      await ctx.app.close();
    }
  });
});
