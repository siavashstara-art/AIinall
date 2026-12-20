import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { Prisma } from '@prisma/client';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { AppError } from '../src/modules/configuration/errors.js';
import { InMemoryTransactionalStore } from '../src/modules/database/memory-store.js';
import {
  isPrismaSerializationError,
  withSerializationRetry,
} from '../src/modules/database/prisma-store.js';
import { PERMISSION_CODES, ROLE_CODES } from '../src/modules/database/seeds.js';
import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  ProviderAdapter,
  ProviderHealthReport,
  StreamingChatChunk,
} from '../src/modules/providers/contracts.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    PORT: '4031',
    HOST: '127.0.0.1',
    LOG_LEVEL: 'silent',
    SESSION_SECRET: 'test-session-secret-must-be-at-least-32-chars-long',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    RATE_LIMIT_MAX_PER_MIN: '500',
    BACKEND_STORAGE_DRIVER: 'memory',
  });
}

class MockProviderAdapter implements ProviderAdapter {
  public readonly supportsVision = true;
  public readonly supportsStreaming = false;
  public callCount = 0;

  constructor(
    public readonly providerCode: string,
    public readonly defaultModel: string,
    public readonly supportedModelMap: Readonly<Record<string, string>>,
    private readonly handler: (req: ChatCompletionRequest) => Promise<ChatCompletionResponse>,
  ) {}

  supportsModel(modelId: string): boolean {
    return (
      modelId in this.supportedModelMap ||
      Object.values(this.supportedModelMap).includes(modelId)
    );
  }

  async chatComplete(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    this.callCount += 1;
    return this.handler(request);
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
      message: '[MOCK] ok',
    };
  }
}

function makeOkResponse(providerCode: string, model: string, text = 'ok'): ChatCompletionResponse {
  return {
    providerRequestId: `req-${crypto.randomUUID()}`,
    providerRequestIdReported: `up-${crypto.randomUUID()}`,
    upstreamModelId: model,
    outputText: text,
    finishReason: 'stop',
    usage: { inputTokens: 20, outputTokens: 10, totalTokens: 30, meteringStatus: 'EXACT' },
    ttftMs: 5,
    totalLatencyMs: 10,
  };
}

async function createUserWithFunds(
  ctx: Awaited<ReturnType<typeof buildBackendApp>>,
  email: string,
  amountMinor = 500_000n,
) {
  const registered = await ctx.services.auth.register(
    { email, password: 'SecTestPassword#2026', displayName: 'Sec Tester' },
    { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
  );
  const wallet = await ctx.store.findWalletByUserId(registered.user.id, 'IRR_TOMAN');
  assert.ok(wallet);
  await ctx.services.ledger.creditWallet(
    {
      walletId: wallet.id,
      amountMinor,
      idempotencyKey: `credit:${registered.user.id}:${crypto.randomUUID()}`,
      referenceType: 'TEST_SEED',
      referenceId: 'seed-1',
      reason: 'Seed test balance',
    },
    { actorUserId: null, correlationId: crypto.randomUUID() },
  );
  return { user: registered.user, sessionToken: registered.sessionToken, wallet };
}

describe('SCRIPT 01 — Security Hardening Regression Suite', () => {
  it('1. [INTEGRATION-MEMORY] Fail-closed commercial approval blocks unapproved provider routes with 403 PROVIDER_NOT_APPROVED', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { sessionToken } = await createUserWithFunds(ctx, 'unapproved@aiinall.test');
      const model = (await store.listActiveModels())[0]!.model;
      const adapter = new MockProviderAdapter(
        'mock-unapproved',
        model.code,
        { [model.code]: model.code },
        async () => makeOkResponse('mock-unapproved', model.code),
      );
      ctx.services.providers.register(adapter);

      // No model_routes row -> MUST fail closed with 403 PROVIDER_NOT_APPROVED and 0 upstream calls
      const resNoRoute = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: { authorization: `Bearer ${sessionToken}` },
        payload: { modelCode: model.code, messages: [{ role: 'user', text: 'hello' }] },
      });
      assert.equal(resNoRoute.statusCode, 403);
      assert.equal(resNoRoute.json().error.code, 'PROVIDER_NOT_APPROVED');
      assert.equal(adapter.callCount, 0);

      // Route exists with executable=true but commerciallyApprovedAt=null -> STILL 403
      await store.upsertModelRoute({
        modelId: model.id,
        providerCode: 'mock-unapproved',
        upstreamModelId: model.code,
        priority: 1,
        enabled: true,
        providerInputCost: null,
        providerOutputCost: null,
        providerCostCurrency: null,
        visibleToCustomers: true,
        executable: true,
        commerciallyApprovedAt: null,
      });
      const resNotApproved = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: { authorization: `Bearer ${sessionToken}` },
        payload: { modelCode: model.code, messages: [{ role: 'user', text: 'hello' }] },
      });
      assert.equal(resNotApproved.statusCode, 403);
      assert.equal(resNotApproved.json().error.code, 'PROVIDER_NOT_APPROVED');
      assert.equal(adapter.callCount, 0);
    } finally {
      await ctx.app.close();
    }
  });

  it('2. [INTEGRATION-MEMORY] PATCH /api/v1/admin/models/:modelId/routes/approval enforces RBAC and enables approved route', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const regular = await createUserWithFunds(ctx, 'regular@aiinall.test');
      const admin = await createUserWithFunds(ctx, 'admin@aiinall.test');
      await store.replaceUserRoles(admin.user.id, [ROLE_CODES.SUPER_ADMIN]);

      const model = (await store.listActiveModels())[0]!.model;
      const adapter = new MockProviderAdapter(
        'mock-approved',
        model.code,
        { [model.code]: model.code },
        async () => makeOkResponse('mock-approved', model.code, 'approved-reply'),
      );
      ctx.services.providers.register(adapter);

      // Regular user denied 403
      const deniedRes = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/models/${model.id}/routes/approval`,
        headers: { authorization: `Bearer ${regular.sessionToken}` },
        payload: {
          providerCode: 'mock-approved',
          upstreamModelId: model.code,
          enabled: true,
          executable: true,
          commerciallyApproved: true,
        },
      });
      assert.equal(deniedRes.statusCode, 403);

      // Admin approves route -> 200 and audit recorded
      const approveRes = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/models/${model.id}/routes/approval`,
        headers: { authorization: `Bearer ${admin.sessionToken}` },
        payload: {
          providerCode: 'mock-approved',
          upstreamModelId: model.code,
          enabled: true,
          executable: true,
          visibleToCustomers: true,
          commerciallyApproved: true,
        },
      });
      assert.equal(approveRes.statusCode, 200);
      assert.equal(approveRes.json().route.commerciallyApproved, true);

      const audits = await store.listAuditLogs(50);
      assert.ok(
        audits.some((a) => a.action === 'admin.model_route.approval_updated' && a.outcome === 'SUCCESS'),
      );

      // Now chat succeeds
      const chatRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: { authorization: `Bearer ${regular.sessionToken}` },
        payload: { modelCode: model.code, messages: [{ role: 'user', text: 'hello' }] },
      });
      assert.equal(chatRes.statusCode, 200);
      assert.equal(chatRes.json().outputText, 'approved-reply');
      assert.equal(adapter.callCount, 1);
    } finally {
      await ctx.app.close();
    }
  });

  it('3. [INTEGRATION-MEMORY] POST /api/v1/chat rejects stream=true with 501 before reserving funds or calling providers', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { user, sessionToken, wallet } = await createUserWithFunds(ctx, 'stream@aiinall.test', 100_000n);
      const model = (await store.listActiveModels())[0]!.model;
      const adapter = new MockProviderAdapter(
        'mock-stream',
        model.code,
        { [model.code]: model.code },
        async () => makeOkResponse('mock-stream', model.code),
      );
      ctx.services.providers.register(adapter);
      await store.upsertModelRoute({
        modelId: model.id,
        providerCode: 'mock-stream',
        upstreamModelId: model.code,
        priority: 1,
        enabled: true,
        providerInputCost: null,
        providerOutputCost: null,
        providerCostCurrency: null,
        visibleToCustomers: true,
        executable: true,
        commerciallyApprovedAt: new Date(),
      });

      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: { authorization: `Bearer ${sessionToken}` },
        payload: {
          modelCode: model.code,
          stream: true,
          messages: [{ role: 'user', text: 'stream test' }],
        },
      });
      assert.equal(res.statusCode, 501);
      assert.equal(adapter.callCount, 0);
      const wAfter = await store.findWalletByUserId(user.id, 'IRR_TOMAN');
      assert.equal(wAfter?.reservedMinor, 0n);
      assert.equal(wAfter?.availableMinor, 100_000n);
      assert.ok(wallet.id);
    } finally {
      await ctx.app.close();
    }
  });

  it('4. [INTEGRATION-MEMORY] Duplicate replay in FUNDS_RESERVED state returns 409 IDEMPOTENCY_CONFLICT without re-dispatch', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { user, sessionToken } = await createUserWithFunds(ctx, 'race@aiinall.test');
      const model = (await store.listActiveModels())[0]!.model;
      const adapter = new MockProviderAdapter(
        'mock-race',
        model.code,
        { [model.code]: model.code },
        async () => makeOkResponse('mock-race', model.code),
      );
      ctx.services.providers.register(adapter);
      await store.upsertModelRoute({
        modelId: model.id,
        providerCode: 'mock-race',
        upstreamModelId: model.code,
        priority: 1,
        enabled: true,
        providerInputCost: null,
        providerOutputCost: null,
        providerCostCurrency: null,
        visibleToCustomers: true,
        executable: true,
        commerciallyApprovedAt: new Date(),
      });

      // Seed an existing FUNDS_RESERVED request with the same idempotencyKey
      const idemKey = 'idem-funds-reserved-race';
      await ctx.services.routing.createAndReserveRequest({
        userId: user.id,
        channel: 'CHAT',
        idempotencyKey: idemKey,
        correlationId: crypto.randomUUID(),
        modelCode: model.code,
        estimatedInputTokens: 20,
        maxOutputTokens: 64,
      });

      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/chat',
        headers: {
          authorization: `Bearer ${sessionToken}`,
          'idempotency-key': idemKey,
        },
        payload: { modelCode: model.code, messages: [{ role: 'user', text: 'duplicate' }] },
      });
      assert.equal(res.statusCode, 409);
      assert.equal(res.json().error.code, 'IDEMPOTENCY_CONFLICT');
      assert.equal(adapter.callCount, 0);
    } finally {
      await ctx.app.close();
    }
  });

  it('5. [INTEGRATION-MEMORY] POST /api/v1/api-keys enforces Idempotency-Key replay 409 and never stores secretKeyOnce in idempotency record', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { sessionToken } = await createUserWithFunds(ctx, 'keyidem@aiinall.test');
      const key = 'create-key-idem-0001';

      const first = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/api-keys',
        headers: { authorization: `Bearer ${sessionToken}`, 'idempotency-key': key },
        payload: { name: 'Primary Dev Key', rateLimitRpm: 10, spendCapMinor: '50000' },
      });
      assert.equal(first.statusCode, 201);
      const secret = first.json().secretKeyOnce as string;
      assert.ok(secret.startsWith('tvn_live_'));

      // Replay -> 409 conflict
      const replay = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/api-keys',
        headers: { authorization: `Bearer ${sessionToken}`, 'idempotency-key': key },
        payload: { name: 'Primary Dev Key', rateLimitRpm: 10, spendCapMinor: '50000' },
      });
      assert.equal(replay.statusCode, 409);
      assert.equal(replay.json().error.code, 'IDEMPOTENCY_CONFLICT');

      // Check stored idempotency record does NOT contain plaintext secret
      const user = await store.findUserByEmail('keyidem@aiinall.test');
      const idemRec = await store.findIdempotencyRecord(`api-key-create:${user!.id}:${key}`);
      assert.ok(idemRec);
      const serialized = JSON.stringify(idemRec.responseBody ?? {});
      assert.equal(serialized.includes(secret), false, 'Plaintext API key secret must never persist in idempotency store');
      assert.equal(serialized.includes('secretKeyOnce'), false);
    } finally {
      await ctx.app.close();
    }
  });

  it('6. [INTEGRATION-MEMORY] Revoked API key is rejected inside reserveForRequestInTx with 401 UNAUTHORIZED', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { user } = await createUserWithFunds(ctx, 'revokedtx@aiinall.test');
      const created = await ctx.services.apiKeys.createKey(
        user.id,
        { name: 'Soon Revoked', rateLimitRpm: 20, spendCapMinor: 500_000n },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      await ctx.services.apiKeys.updateKey(
        user.id,
        created.apiKey.id,
        { status: 'REVOKED' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );

      const model = (await store.listActiveModels())[0]!.model;
      await assert.rejects(
        () =>
          ctx.services.routing.createAndReserveRequest({
            userId: user.id,
            apiKeyId: created.apiKey.id,
            channel: 'DEVELOPER_API',
            idempotencyKey: 'idem-revoked-in-tx',
            correlationId: crypto.randomUUID(),
            modelCode: model.code,
            estimatedInputTokens: 20,
            maxOutputTokens: 64,
          }),
        (err: unknown) => err instanceof AppError && err.statusCode === 401 && err.code === 'UNAUTHORIZED',
      );
    } finally {
      await ctx.app.close();
    }
  });

  it('7. [INTEGRATION-MEMORY] Unauthenticated and non-owner wallet/admin access is blocked (401/403)', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const u1 = await createUserWithFunds(ctx, 'owner1@aiinall.test');
      const resUnauth = await ctx.app.inject({ method: 'GET', url: '/api/v1/wallet' });
      assert.equal(resUnauth.statusCode, 401);

      const resAdminDenied = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/admin/finance/summary',
        headers: { authorization: `Bearer ${u1.sessionToken}` },
      });
      assert.equal(resAdminDenied.statusCode, 403);

      const hasFinance = await ctx.services.authz.hasPermission(
        u1.user.id,
        PERMISSION_CODES.ADMIN_FINANCE_READ,
      );
      assert.equal(hasFinance, false);
    } finally {
      await ctx.app.close();
    }
  });

  it('8. [MOCK] withSerializationRetry retries Prisma P2034 and returns 409 CONFLICT when exhausted', async () => {
    const makeP2034 = () =>
      new Prisma.PrismaClientKnownRequestError('Write conflict', {
        code: 'P2034',
        clientVersion: '6.6.0',
      });
    assert.equal(isPrismaSerializationError(makeP2034()), true);
    assert.equal(isPrismaSerializationError(new Error('other')), false);

    let attempts = 0;
    const ok = await withSerializationRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) throw makeP2034();
        return 'recovered';
      },
      { maxAttempts: 3, baseDelayMs: 1 },
    );
    assert.equal(ok, 'recovered');
    assert.equal(attempts, 3);

    await assert.rejects(
      () =>
        withSerializationRetry(
          async () => {
            throw makeP2034();
          },
          { maxAttempts: 2, baseDelayMs: 1 },
        ),
      (err: unknown) => err instanceof AppError && err.statusCode === 409 && err.code === 'CONFLICT',
    );
  });

  it('9. [INTEGRATION-MEMORY] CORS allows X-API-Key header for preflight requests', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const res = await ctx.app.inject({
        method: 'OPTIONS',
        url: '/api/v1/chat',
        headers: {
          origin: 'http://localhost:3000',
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'X-API-Key,Idempotency-Key',
        },
      });
      const allowHeaders = String(res.headers['access-control-allow-headers'] ?? '');
      assert.ok(allowHeaders.toLowerCase().includes('x-api-key'));
    } finally {
      await ctx.app.close();
    }
  });

  it('10. [INTEGRATION-MEMORY] Expired API key is rejected inside reserveForRequestInTx with 401 UNAUTHORIZED', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { user } = await createUserWithFunds(ctx, 'expiredtx@aiinall.test');
      const expiredKey = await store.createApiKey({
        userId: user.id,
        name: 'Expired Key',
        keyPrefix: 'tvn_live_exp',
        keyHash: crypto.createHash('sha256').update('expired-key-test').digest('hex'),
        status: 'ACTIVE',
        rateLimitRpm: 20,
        spendCapMinor: 500_000n,
        spentMinor: 0n,
        currency: 'IRR_TOMAN',
        lastUsedAt: null,
        expiresAt: new Date(Date.now() - 60_000),
        revokedAt: null,
      });

      const model = (await store.listActiveModels())[0]!.model;
      await assert.rejects(
        () =>
          ctx.services.routing.createAndReserveRequest({
            userId: user.id,
            apiKeyId: expiredKey.id,
            channel: 'DEVELOPER_API',
            idempotencyKey: 'idem-expired-in-tx',
            correlationId: crypto.randomUUID(),
            modelCode: model.code,
            estimatedInputTokens: 20,
            maxOutputTokens: 64,
          }),
        (err: unknown) => err instanceof AppError && err.statusCode === 401 && err.code === 'UNAUTHORIZED',
      );
    } finally {
      await ctx.app.close();
    }
  });

  it('11. [INTEGRATION-MEMORY] Conflicting reserveForRequest and releaseReservation idempotency-key reuse returns 409 IDEMPOTENCY_CONFLICT', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const { user } = await createUserWithFunds(ctx, 'idemconflict@aiinall.test');
      const model = (await store.listActiveModels())[0]!.model;
      const meta = { actorUserId: user.id, correlationId: crypto.randomUUID() };

      const first = await ctx.services.routing.createAndReserveRequest({
        userId: user.id,
        channel: 'CHAT',
        idempotencyKey: 'idem-conflict-req-1',
        correlationId: crypto.randomUUID(),
        modelCode: model.code,
        estimatedInputTokens: 20,
        maxOutputTokens: 64,
      });

      // Same idempotency key with a different amount must fail with 409 IDEMPOTENCY_CONFLICT
      await assert.rejects(
        () =>
          ctx.services.ledger.reserveForRequest(
            {
              requestRecordId: first.request.id,
              amountMinor: first.request.reservedAmountMinor + 1_000n,
              idempotencyKey: `hold:${first.request.idempotencyKey}`,
              reason: 'Conflicting reserve amount',
            },
            meta,
          ),
        (err: unknown) => err instanceof AppError && err.statusCode === 409 && err.code === 'IDEMPOTENCY_CONFLICT',
      );

      // Release the first request legitimately
      await ctx.services.routing.transitionRequestState(first.request.id, 'FAILED');
      await ctx.services.ledger.releaseReservation(
        {
          requestRecordId: first.request.id,
          idempotencyKey: 'release:conflict-check-key',
          reason: 'Initial release',
        },
        meta,
      );

      // Create a second request and attempt to reuse the first request's release idempotency key
      const second = await ctx.services.routing.createAndReserveRequest({
        userId: user.id,
        channel: 'CHAT',
        idempotencyKey: 'idem-conflict-req-2',
        correlationId: crypto.randomUUID(),
        modelCode: model.code,
        estimatedInputTokens: 20,
        maxOutputTokens: 64,
      });
      await ctx.services.routing.transitionRequestState(second.request.id, 'FAILED');
      await assert.rejects(
        () =>
          ctx.services.ledger.releaseReservation(
            {
              requestRecordId: second.request.id,
              idempotencyKey: 'release:conflict-check-key',
              reason: 'Conflicting release reuse',
            },
            meta,
          ),
        (err: unknown) => err instanceof AppError && err.statusCode === 409 && err.code === 'IDEMPOTENCY_CONFLICT',
      );
    } finally {
      await ctx.app.close();
    }
  });
});
