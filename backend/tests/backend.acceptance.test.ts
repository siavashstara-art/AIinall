import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { AppError } from '../src/modules/configuration/errors.js';
import { ROLE_CODES } from '../src/modules/database/seeds.js';
import { InMemoryTransactionalStore } from '../src/modules/database/memory-store.js';
import { assertValidStateTransition } from '../src/modules/ledger/lifecycle.js';
import { computeTokenCostMinor } from '../src/modules/ledger/money.js';

async function createTestContext() {
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '4001',
    HOST: '127.0.0.1',
    LOG_LEVEL: 'silent',
    SESSION_SECRET: 'test-session-secret-must-be-at-least-32-chars-long',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    RATE_LIMIT_MAX_PER_MIN: '500',
    BACKEND_STORAGE_DRIVER: 'memory',
  });
  const store = new InMemoryTransactionalStore();
  return buildBackendApp({ config, store, seedDefaults: true });
}

describe('TAVANA AI Backend Foundation — Acceptance & Security Tests', () => {
  it('1. Authentication: registers with scrypt hash (no plaintext), logs in, rejects bad password, revokes session on logout', async () => {
    const ctx = await createTestContext();
    try {
      const regRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'dev@tavana.ai',
          password: 'StrongPassword#2026',
          displayName: 'Siavash Dev',
          locale: 'fa',
        },
      });
      assert.equal(regRes.statusCode, 201);
      const regBody = regRes.json();
      assert.ok(regBody.sessionToken.startsWith('tvns_'));
      assert.ok(regRes.headers['x-correlation-id']);

      // Password stored as scrypt hash, never plaintext
      const storedUser = await ctx.store.findUserByEmail('dev@tavana.ai');
      assert.ok(storedUser);
      assert.notEqual(storedUser.passwordHash, 'StrongPassword#2026');
      assert.ok(storedUser.passwordHash.startsWith('scrypt$'));

      // Wrong password rejected with 401
      const badLogin = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'dev@tavana.ai', password: 'WrongPassword#999' },
      });
      assert.equal(badLogin.statusCode, 401);
      assert.equal(badLogin.json().error.code, 'UNAUTHORIZED');

      // Logout revokes session
      const logoutRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        headers: { authorization: `Bearer ${regBody.sessionToken}` },
      });
      assert.equal(logoutRes.statusCode, 204);

      const postLogout = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/users/me',
        headers: { authorization: `Bearer ${regBody.sessionToken}` },
      });
      assert.equal(postLogout.statusCode, 401);
    } finally {
      await ctx.app.close();
    }
  });

  it('2. Authorization (RBAC): denies non-admin access to /api/v1/admin/* and logs denial in audit log', async () => {
    const ctx = await createTestContext();
    try {
      const reg = await ctx.services.auth.register(
        { email: 'regular@tavana.ai', password: 'RegularPassword#2026', displayName: 'Regular User' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );

      const denied = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/admin/reconciliation',
        headers: { authorization: `Bearer ${reg.sessionToken}` },
      });
      assert.equal(denied.statusCode, 403);
      assert.equal(denied.json().error.code, 'FORBIDDEN');

      // Promote to ADMIN and confirm access succeeds
      await ctx.store.assignRoleToUser(reg.user.id, ROLE_CODES.ADMIN);
      const allowed = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/admin/reconciliation',
        headers: { authorization: `Bearer ${reg.sessionToken}` },
      });
      assert.equal(allowed.statusCode, 200);
      assert.equal(allowed.json().isBalanced, true);

      const auditLogs = await ctx.services.audit.listRecent(20);
      assert.ok(auditLogs.some((l) => l.action === 'authorization.denied' && l.outcome === 'DENIED'));
    } finally {
      await ctx.app.close();
    }
  });

  it('3. Wallet integer arithmetic & database constraints: exact BigInt math, unique email, non-negative guard', async () => {
    const cost = computeTokenCostMinor({
      inputTokens: 1_500,
      outputTokens: 2_500,
      inputPricePer1MMinor: 38_000n,
      outputPricePer1MMinor: 128_000n,
      overheadPerReqMinor: 10n,
    });
    // (1500*38000 + 2500*128000) = 57,000,000 + 320,000,000 = 377,000,000 -> ceil(/1_000_000) = 377 + 10 = 387n
    assert.equal(cost, 387n);

    const ctx = await createTestContext();
    try {
      const user = await ctx.services.auth.register(
        { email: 'uniq@tavana.ai', password: 'PasswordUnique#2026', displayName: 'Uniq User' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );

      // Duplicate email rejected
      await assert.rejects(
        () =>
          ctx.services.auth.register(
            { email: 'UNIQ@tavana.ai', password: 'PasswordUnique#2026', displayName: 'Dup' },
            { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
          ),
        (err: unknown) => err instanceof AppError && err.code === 'CONFLICT',
      );

      // Direct negative wallet balance update blocked by constraint
      const wallet = await ctx.store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
      assert.ok(wallet);
      await assert.rejects(
        () =>
          ctx.store.updateWalletBalances(wallet.id, {
            availableMinor: -1n,
            reservedMinor: 0n,
            expectedVersion: wallet.version,
          }),
        (err: unknown) => err instanceof AppError && err.code === 'INSUFFICIENT_FUNDS',
      );
    } finally {
      await ctx.app.close();
    }
  });

  it('4. CRITICAL ACCEPTANCE: Two concurrent spending requests must NEVER overspend one wallet', async () => {
    const ctx = await createTestContext();
    try {
      const user = await ctx.services.auth.register(
        { email: 'concurrent@tavana.ai', password: 'ConcurrentPass#2026', displayName: 'Concurrent User' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      const wallet = await ctx.store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
      assert.ok(wallet);

      // Fund wallet with exactly 500 minor units
      await ctx.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 500n,
          idempotencyKey: 'topup:concurrent-test-1',
          referenceType: 'TEST_TOPUP',
          referenceId: 'topup-1',
          reason: 'Initial balance for concurrency test',
        },
        { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
      );

      // Create two distinct requests in COST_ESTIMATED state each attempting to reserve 400n
      const makeEstimatedReq = async (key: string) => {
        const rec = await ctx.store.createRequestRecord({
          userId: user.user.id,
          walletId: wallet.id,
          apiKeyId: null,
          modelId: null,
          pricingVersionId: null,
          idempotencyKey: key,
          correlationId: crypto.randomUUID(),
          channel: 'CHAT',
          state: 'COST_ESTIMATED',
          currency: 'IRR_TOMAN',
          estimatedCostMinor: 400n,
          reservedAmountMinor: 0n,
          settledAmountMinor: null,
          releasedAmountMinor: null,
          providerRequestId: null,
          errorCode: null,
          errorMessage: null,
          reconciledAt: null,
          reconciledByUserId: null,
          reconciliationNotes: null,
        });
        return rec;
      };

      const [reqA, reqB] = await Promise.all([
        makeEstimatedReq('req-concurrent-A'),
        makeEstimatedReq('req-concurrent-B'),
      ]);

      // Fire both reservations concurrently
      const outcomes = await Promise.allSettled([
        ctx.services.ledger.reserveForRequest(
          {
            requestRecordId: reqA.id,
            amountMinor: 400n,
            idempotencyKey: 'hold:req-concurrent-A',
            reason: 'Concurrent hold A',
          },
          { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
        ),
        ctx.services.ledger.reserveForRequest(
          {
            requestRecordId: reqB.id,
            amountMinor: 400n,
            idempotencyKey: 'hold:req-concurrent-B',
            reason: 'Concurrent hold B',
          },
          { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
        ),
      ]);

      const succeeded = outcomes.filter((o) => o.status === 'fulfilled');
      const rejected = outcomes.filter((o) => o.status === 'rejected');

      assert.equal(succeeded.length, 1, 'Exactly one concurrent 400-unit hold must succeed on a 500-unit wallet');
      assert.equal(rejected.length, 1, 'Second concurrent hold must fail with INSUFFICIENT_FUNDS');
      assert.equal((rejected[0].reason as AppError).code, 'INSUFFICIENT_FUNDS');

      const finalWallet = await ctx.store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
      assert.equal(finalWallet?.availableMinor, 100n);
      assert.equal(finalWallet?.reservedMinor, 400n);

      const report = await ctx.services.ledger.generateReconciliationReport();
      assert.equal(report.isBalanced, true);
    } finally {
      await ctx.app.close();
    }
  });

  it('5. CRITICAL ACCEPTANCE: Duplicate idempotency & repeated settlement must NEVER charge twice, and unused hold releases accurately', async () => {
    const ctx = await createTestContext();
    try {
      const user = await ctx.services.auth.register(
        { email: 'settle@tavana.ai', password: 'SettlePass#2026', displayName: 'Settle User' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      const wallet = await ctx.store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
      assert.ok(wallet);

      // Duplicate topup idempotency replays safely
      const top1 = await ctx.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 1000n,
          idempotencyKey: 'topup:dup-check',
          referenceType: 'TEST',
          referenceId: 't1',
          reason: 'Credit 1000',
        },
        { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
      );
      const top2 = await ctx.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 1000n,
          idempotencyKey: 'topup:dup-check',
          referenceType: 'TEST',
          referenceId: 't1',
          reason: 'Credit 1000',
        },
        { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
      );
      assert.equal(top1.replayed, false);
      assert.equal(top2.replayed, true);
      assert.equal(top2.wallet.availableMinor, 1000n);

      // Reserve via orchestrator + duplicate idempotency replay
      const res1 = await ctx.services.routing.createAndReserveRequest({
        userId: user.user.id,
        channel: 'CHAT',
        idempotencyKey: 'chat-req-idem-001',
        correlationId: crypto.randomUUID(),
        profile: 'BALANCED',
        estimatedInputTokens: 500,
        maxOutputTokens: 1000,
      });
      const res2 = await ctx.services.routing.createAndReserveRequest({
        userId: user.user.id,
        channel: 'CHAT',
        idempotencyKey: 'chat-req-idem-001',
        correlationId: crypto.randomUUID(),
        profile: 'BALANCED',
        estimatedInputTokens: 500,
        maxOutputTokens: 1000,
      });
      assert.equal(res1.replayed, false);
      assert.equal(res2.replayed, true);
      assert.equal(res1.request.id, res2.request.id);

      const reservedAmount = res1.request.reservedAmountMinor;
      assert.ok(reservedAmount > 0n);

      // Advance lifecycle cleanly to COMPLETED
      await ctx.services.routing.transitionRequestState(res1.request.id, 'PROVIDER_SUBMITTED');
      await ctx.services.routing.transitionRequestState(res1.request.id, 'STREAMING');
      await ctx.services.routing.transitionRequestState(res1.request.id, 'COMPLETED');

      // Settle for smaller actual cost (50n) -> releases (reservedAmount - 50n) back to available
      const settle1 = await ctx.services.ledger.settleRequest(
        {
          requestRecordId: res1.request.id,
          actualCostMinor: 50n,
          idempotencyKey: 'settle:chat-req-idem-001',
          reason: 'Actual token usage settled',
        },
        { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
      );
      assert.equal(settle1.replayed, false);
      assert.equal(settle1.wallet.availableMinor, 950n);
      assert.equal(settle1.wallet.reservedMinor, 0n);

      // Repeated settlement with SAME idempotency key replays without double charge
      const settleReplay = await ctx.services.ledger.settleRequest(
        {
          requestRecordId: res1.request.id,
          actualCostMinor: 50n,
          idempotencyKey: 'settle:chat-req-idem-001',
          reason: 'Retry settlement',
        },
        { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
      );
      assert.equal(settleReplay.replayed, true);
      assert.equal(settleReplay.wallet.availableMinor, 950n);

      // Repeated settlement with a DIFFERENT idempotency key is strictly rejected (DUPLICATE_SETTLEMENT)
      await assert.rejects(
        () =>
          ctx.services.ledger.settleRequest(
            {
              requestRecordId: res1.request.id,
              actualCostMinor: 50n,
              idempotencyKey: 'settle:chat-req-idem-001-SECOND-ATTEMPT',
              reason: 'Malicious/buggy second settlement',
            },
            { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
          ),
        (err: unknown) => err instanceof AppError && err.code === 'DUPLICATE_SETTLEMENT',
      );

      const report = await ctx.services.ledger.generateReconciliationReport();
      assert.equal(report.isBalanced, true);
      assert.equal(report.unbalancedTransactionIds.length, 0);
      assert.equal(report.walletDiscrepancies.length, 0);
    } finally {
      await ctx.app.close();
    }
  });

  it('6. CRITICAL ACCEPTANCE: Failed request releases full reservation, and duplicate release is rejected', async () => {
    const ctx = await createTestContext();
    try {
      const user = await ctx.services.auth.register(
        { email: 'fail@tavana.ai', password: 'FailPass#2026', displayName: 'Fail User' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      const wallet = await ctx.store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
      assert.ok(wallet);

      await ctx.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 800n,
          idempotencyKey: 'topup:fail-test',
          referenceType: 'TEST',
          referenceId: 'f1',
          reason: 'Initial balance',
        },
        { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
      );

      const { request } = await ctx.services.routing.createAndReserveRequest({
        userId: user.user.id,
        channel: 'CHAT',
        idempotencyKey: 'chat-fail-001',
        correlationId: crypto.randomUUID(),
        profile: 'ECONOMY',
        estimatedInputTokens: 200,
        maxOutputTokens: 500,
      });

      await ctx.services.routing.transitionRequestState(request.id, 'PROVIDER_SUBMITTED');
      await ctx.services.routing.transitionRequestState(request.id, 'FAILED', {
        errorCode: 'UPSTREAM_UNAVAILABLE',
        errorMessage: 'Provider returned HTTP 503 prior to token generation',
      });

      const released = await ctx.services.ledger.releaseReservation(
        {
          requestRecordId: request.id,
          idempotencyKey: 'release:chat-fail-001',
          reason: 'Release full hold after confirmed pre-billing failure',
        },
        { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
      );

      assert.equal(released.wallet.availableMinor, 800n);
      assert.equal(released.wallet.reservedMinor, 0n);
      assert.equal(released.request.state, 'RELEASED');

      // Duplicate release with new idempotency key is rejected
      await assert.rejects(
        () =>
          ctx.services.ledger.releaseReservation(
            {
              requestRecordId: request.id,
              idempotencyKey: 'release:chat-fail-001-SECOND',
              reason: 'Duplicate refund attempt',
            },
            { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
          ),
        (err: unknown) => err instanceof AppError && err.code === 'DUPLICATE_RELEASE',
      );
    } finally {
      await ctx.app.close();
    }
  });

  it('7. CRITICAL ACCEPTANCE: Unknown provider disconnect stays UNKNOWN_REQUIRES_RECONCILIATION until explicitly reconciled', async () => {
    const ctx = await createTestContext();
    try {
      const user = await ctx.services.auth.register(
        { email: 'unknown@tavana.ai', password: 'UnknownPass#2026', displayName: 'Unknown User' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      await ctx.store.assignRoleToUser(user.user.id, ROLE_CODES.ADMIN);
      const wallet = await ctx.store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
      assert.ok(wallet);

      await ctx.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 1000n,
          idempotencyKey: 'topup:unknown-test',
          referenceType: 'TEST',
          referenceId: 'u1',
          reason: 'Initial balance',
        },
        { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
      );

      const { request } = await ctx.services.routing.createAndReserveRequest({
        userId: user.user.id,
        channel: 'CHAT',
        idempotencyKey: 'chat-unknown-001',
        correlationId: crypto.randomUUID(),
        profile: 'QUALITY',
        estimatedInputTokens: 300,
        maxOutputTokens: 500,
      });

      await ctx.services.routing.transitionRequestState(request.id, 'PROVIDER_SUBMITTED');
      await ctx.services.routing.transitionRequestState(request.id, 'STREAMING');

      // Network disconnect during streaming -> UNKNOWN_REQUIRES_RECONCILIATION (NOT auto-refunded!)
      const unknownRec = await ctx.services.routing.markProviderOutcomeUnknown(
        request.id,
        'Socket reset mid-stream; upstream billing status unknown',
        { actorUserId: user.user.id, correlationId: crypto.randomUUID() },
      );
      assert.equal(unknownRec.state, 'UNKNOWN_REQUIRES_RECONCILIATION');

      // Funds remain reserved and surfaced in reconciliation report
      const walletWhileUnknown = await ctx.store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
      assert.equal(walletWhileUnknown?.reservedMinor, request.reservedAmountMinor);

      const reportBefore = await ctx.services.ledger.generateReconciliationReport();
      assert.equal(reportBefore.unresolvedRequestCount, 1);
      assert.deepEqual(reportBefore.unresolvedRequestIds, [request.id]);
      assert.equal(reportBefore.isBalanced, true);

      // Admin reconciles explicitly via HTTP endpoint
      const reconRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/admin/requests/${request.id}/reconcile`,
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: {
          resolution: 'SETTLE',
          actualCostMinor: '75',
          notes: 'Verified upstream billing log: 75 Toman charged before disconnect',
          idempotencyKey: 'reconcile:chat-unknown-001',
        },
      });
      assert.equal(reconRes.statusCode, 200);
      assert.equal(reconRes.json().state, 'SETTLED');

      const reportAfter = await ctx.services.ledger.generateReconciliationReport();
      assert.equal(reportAfter.unresolvedRequestCount, 0);
      assert.equal(reportAfter.isBalanced, true);
    } finally {
      await ctx.app.close();
    }
  });

  it('8. Invalid state transitions are strictly rejected by lifecycle finite state machine', () => {
    assert.throws(
      () => assertValidStateTransition('CREATED', 'SETTLED'),
      (err: unknown) => err instanceof AppError && err.code === 'INVALID_STATE_TRANSITION',
    );
    assert.throws(
      () => assertValidStateTransition('SETTLED', 'RELEASED'),
      (err: unknown) => err instanceof AppError && err.code === 'INVALID_STATE_TRANSITION',
    );
    assert.throws(
      () => assertValidStateTransition('RELEASED', 'SETTLED'),
      (err: unknown) => err instanceof AppError && err.code === 'INVALID_STATE_TRANSITION',
    );
    assert.throws(
      () => assertValidStateTransition('FAILED', 'SETTLED'),
      (err: unknown) => err instanceof AppError && err.code === 'INVALID_STATE_TRANSITION',
    );
  });

  it('9. API input validation, API keys hashing, honest 501 on unconnected provider, and health checks', async () => {
    const ctx = await createTestContext();
    try {
      // Health check
      const health = await ctx.app.inject({ method: 'GET', url: '/api/v1/health' });
      assert.equal(health.statusCode, 200);
      assert.equal(health.json().status, 'healthy');
      assert.equal(health.json().providers[0].status, 'UNCONFIGURED');

      // Invalid registration input rejected cleanly with 400 VALIDATION_ERROR
      const badReg = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { email: 'not-an-email', password: 'short', displayName: 'A' },
      });
      assert.equal(badReg.statusCode, 400);
      assert.equal(badReg.json().error.code, 'VALIDATION_ERROR');

      const user = await ctx.services.auth.register(
        { email: 'api@tavana.ai', password: 'ApiStrongPass#2026', displayName: 'API Builder' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );

      // Create API key -> plaintext returned once, hash persisted
      const keyRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/api-keys',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { name: 'Production Bot', rateLimitRpm: 45, spendCapMinor: '100000' },
      });
      assert.equal(keyRes.statusCode, 201);
      const keyBody = keyRes.json();
      assert.ok(keyBody.secretKeyOnce.startsWith('tvn_live_'));
      const storedKey = await ctx.store.findApiKeyById(keyBody.apiKey.id);
      assert.ok(storedKey);
      assert.notEqual(storedKey.keyHash, keyBody.secretKeyOnce);

      // Chat endpoint validates & returns honest 501 PROVIDER_NOT_CONNECTED with preflight cost
      const chatRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: {
          profile: 'BALANCED',
          maxOutputTokens: 512,
          messages: [{ role: 'user', text: 'سلام توانا! این یک تست است.' }],
        },
      });
      assert.equal(chatRes.statusCode, 501);
      assert.equal(chatRes.json().error.code, 'PROVIDER_NOT_CONNECTED');
      assert.equal(chatRes.json().error.preflight.resolvedModelCode, 'tavana-balanced-core');

      // Compare endpoint rejects identical models with 400 VALIDATION_ERROR
      const badCompare = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/compare',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: {
          modelCodes: ['tavana-fast-lite', 'tavana-fast-lite'],
          prompt: 'Compare test',
        },
      });
      assert.equal(badCompare.statusCode, 400);
      assert.equal(badCompare.json().error.code, 'VALIDATION_ERROR');
    } finally {
      await ctx.app.close();
    }
  });

  it('10. SECURITY: Every protected API route strictly rejects unauthenticated requests with 401', async () => {
    const ctx = await createTestContext();
    try {
      const protectedCalls: Array<{
        method: 'GET' | 'POST' | 'PATCH';
        url: string;
        payload?: Record<string, unknown>;
      }> = [
        { method: 'GET', url: '/api/v1/auth/session' },
        { method: 'GET', url: '/api/v1/users/me' },
        { method: 'PATCH', url: '/api/v1/users/me', payload: { displayName: 'Anon' } },
        { method: 'GET', url: '/api/v1/wallet' },
        { method: 'PATCH', url: '/api/v1/wallet/spend-cap', payload: { monthlySpendCapMinor: '1000' } },
        { method: 'GET', url: '/api/v1/transactions' },
        { method: 'GET', url: '/api/v1/api-keys' },
        { method: 'POST', url: '/api/v1/api-keys', payload: { name: 'Unauth Key', rateLimitRpm: 10, spendCapMinor: '100' } },
        { method: 'GET', url: '/api/v1/usage' },
        { method: 'POST', url: '/api/v1/chat', payload: { messages: [{ role: 'user', text: 'Hi' }] } },
        { method: 'POST', url: '/api/v1/compare', payload: { modelCodes: ['tavana-fast-lite', 'tavana-balanced-core'], prompt: 'Hi' } },
        { method: 'GET', url: '/api/v1/admin/reconciliation' },
        { method: 'GET', url: '/api/v1/admin/audit-logs' },
      ];

      for (const call of protectedCalls) {
        const res = await ctx.app.inject({
          method: call.method,
          url: call.url,
          payload: call.payload,
        });
        assert.equal(
          res.statusCode,
          401,
          `Expected 401 on unauthenticated ${call.method} ${call.url}, got ${res.statusCode}`,
        );
        assert.equal(res.json().error.code, 'UNAUTHORIZED');
      }
    } finally {
      await ctx.app.close();
    }
  });

  it('11. SECURITY OWNERSHIP: Cross-user isolation prevents reading or mutating another user wallet, transactions, or API keys', async () => {
    const ctx = await createTestContext();
    try {
      const userA = await ctx.services.auth.register(
        { email: 'owner-a@tavana.ai', password: 'OwnerAPassword#2026', displayName: 'Owner A' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      const userB = await ctx.services.auth.register(
        { email: 'owner-b@tavana.ai', password: 'OwnerBPassword#2026', displayName: 'Owner B' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );

      // Credit User A wallet only
      const walletA = await ctx.store.findWalletByUserId(userA.user.id, 'IRR_TOMAN');
      assert.ok(walletA);
      await ctx.services.ledger.creditWallet(
        {
          walletId: walletA.id,
          amountMinor: 2500n,
          idempotencyKey: 'topup:owner-a-isolation',
          referenceType: 'TEST',
          referenceId: 'iso-1',
          reason: 'Credit Owner A only',
        },
        { actorUserId: userA.user.id, correlationId: crypto.randomUUID() },
      );

      // Create API key owned by User A
      const keyRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/api-keys',
        headers: { authorization: `Bearer ${userA.sessionToken}` },
        payload: { name: 'Owner A Secret Bot', rateLimitRpm: 20, spendCapMinor: '50000' },
      });
      assert.equal(keyRes.statusCode, 201);
      const keyAId = keyRes.json().apiKey.id as string;

      // User B tries to revoke User A's key -> strictly rejected (403 or 404)
      const hijackRes = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/v1/api-keys/${keyAId}`,
        headers: { authorization: `Bearer ${userB.sessionToken}` },
        payload: { status: 'REVOKED' },
      });
      assert.ok(
        hijackRes.statusCode === 403 || hijackRes.statusCode === 404,
        `Expected 403/404 when User B tries to mutate User A key, got ${hijackRes.statusCode}`,
      );

      // Verify User A's key is still ACTIVE
      const stillActive = await ctx.store.findApiKeyById(keyAId);
      assert.equal(stillActive?.status, 'ACTIVE');

      // User B sees 0 keys, 0 balance, and 0 transactions (none of User A's records)
      const [bKeys, bWallet, bTx] = await Promise.all([
        ctx.app.inject({ method: 'GET', url: '/api/v1/api-keys', headers: { authorization: `Bearer ${userB.sessionToken}` } }),
        ctx.app.inject({ method: 'GET', url: '/api/v1/wallet', headers: { authorization: `Bearer ${userB.sessionToken}` } }),
        ctx.app.inject({ method: 'GET', url: '/api/v1/transactions', headers: { authorization: `Bearer ${userB.sessionToken}` } }),
      ]);
      assert.equal(bKeys.statusCode, 200);
      assert.equal(bKeys.json().apiKeys.length, 0);
      assert.equal(bWallet.statusCode, 200);
      assert.equal(bWallet.json().availableMinor, '0');
      assert.equal(bTx.statusCode, 200);
      assert.equal(bTx.json().transactions.length, 0);
    } finally {
      await ctx.app.close();
    }
  });

  it('12. SECURITY SESSION: Expired session token is strictly rejected with 401', async () => {
    const ctx = await createTestContext();
    try {
      const user = await ctx.services.auth.register(
        { email: 'expired@tavana.ai', password: 'ExpiredPass#2026', displayName: 'Expired User' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );

      // Create an already-expired session directly in the store
      const rawExpiredToken = `tvns_${crypto.randomBytes(24).toString('hex')}`;
      const tokenHash = crypto
        .createHmac('sha256', 'test-session-secret-must-be-at-least-32-chars-long')
        .update(rawExpiredToken)
        .digest('hex');

      await ctx.store.createSession({
        userId: user.user.id,
        tokenHash,
        expiresAt: new Date(Date.now() - 60_000),
        revokedAt: null,
        ipAddress: '127.0.0.1',
        userAgent: 'expired-test',
      });

      const res = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/wallet',
        headers: { authorization: `Bearer ${rawExpiredToken}` },
      });
      assert.equal(res.statusCode, 401);
      assert.equal(res.json().error.code, 'UNAUTHORIZED');
    } finally {
      await ctx.app.close();
    }
  });

  it('13. SECURITY REDACTION & HEALTH: API responses never expose hashes/secrets and report non-authoritative memory driver honestly', async () => {
    const ctx = await createTestContext();
    try {
      const user = await ctx.services.auth.register(
        { email: 'redact@tavana.ai', password: 'RedactStrongPass#2026', displayName: 'Redact User' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );

      const createdKeyRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/api-keys',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { name: 'Redact Check Key', rateLimitRpm: 15, spendCapMinor: '10000' },
      });
      assert.equal(createdKeyRes.statusCode, 201);
      const createdSecret = createdKeyRes.json().secretKeyOnce as string;
      const createdPrefix = createdKeyRes.json().apiKey.keyPrefix as string;
      assert.ok(createdPrefix.includes('••••'), 'keyPrefix must mask middle bytes');
      assert.ok(createdSecret.length > createdPrefix.length + 10);

      const [meRes, keysRes, healthRes] = await Promise.all([
        ctx.app.inject({ method: 'GET', url: '/api/v1/users/me', headers: { authorization: `Bearer ${user.sessionToken}` } }),
        ctx.app.inject({ method: 'GET', url: '/api/v1/api-keys', headers: { authorization: `Bearer ${user.sessionToken}` } }),
        ctx.app.inject({ method: 'GET', url: '/api/v1/health' }),
      ]);

      const serialized = `${meRes.body}\n${keysRes.body}\n${healthRes.body}`;
      assert.ok(!serialized.includes('passwordHash'), 'passwordHash must never appear in HTTP responses');
      assert.ok(!serialized.includes('keyHash'), 'keyHash must never appear in HTTP responses');
      assert.ok(!serialized.includes('tokenHash'), 'tokenHash must never appear in HTTP responses');
      assert.ok(!serialized.includes(createdSecret), 'full plaintext API key secret must never be returned by GET /api/v1/api-keys');
      assert.ok(!serialized.includes('test-session-secret'), 'SESSION_SECRET must never leak in responses');

      const healthJson = healthRes.json();
      assert.equal(healthJson.storage.driver, 'memory');
      assert.equal(healthJson.storage.authoritative, false);
    } finally {
      await ctx.app.close();
    }
  });
});

