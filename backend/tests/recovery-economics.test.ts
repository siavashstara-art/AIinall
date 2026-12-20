import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { ROLE_CODES } from '../src/modules/database/seeds.js';
import { InMemoryTransactionalStore } from '../src/modules/database/memory-store.js';
import {
  computeOperationEconomics,
  evaluateProviderAllowance,
  evaluateRouteEconomics,
  rankProviderRoutes,
} from '../src/modules/routing/economics.js';
import { FinancialReconciliationService } from '../src/modules/routing/reconciliation.js';
import { StaleRequestSweeper } from '../src/modules/routing/sweeper.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    PORT: '4033',
    HOST: '127.0.0.1',
    LOG_LEVEL: 'silent',
    SESSION_SECRET: 'test-session-secret-must-be-at-least-32-chars-long',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    RATE_LIMIT_MAX_PER_MIN: '500',
    BACKEND_STORAGE_DRIVER: 'memory',
  });
}

describe('SCRIPT 03 — Recovery, Reconciliation & Provider Economics Suite', () => {
  it('1. [INTEGRATION-MEMORY] Restart recovery sweeps interrupted FUNDS_RESERVED and PROVIDER_SUBMITTED requests without releasing UNKNOWN holds', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx1 = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    const reg = await ctx1.services.auth.register(
      { email: 'restart@aiinall.test', password: 'RecTestPassword#2026', displayName: 'Recovery User' },
      { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
    );
    const wallet = await store.findWalletByUserId(reg.user.id, 'IRR_TOMAN');
    assert.ok(wallet);
    await ctx1.services.ledger.creditWallet(
      {
        walletId: wallet.id,
        amountMinor: 200_000n,
        idempotencyKey: 'rec-seed-1',
        referenceType: 'TEST',
        referenceId: 'seed',
        reason: 'seed',
      },
      { actorUserId: null, correlationId: crypto.randomUUID() },
    );
    const model = (await store.listActiveModels())[0]!.model;
    const preDispatch = (
      await ctx1.services.routing.createAndReserveRequest({
        userId: reg.user.id,
        channel: 'CHAT',
        idempotencyKey: 'rec-pre-1',
        correlationId: crypto.randomUUID(),
        modelCode: model.code,
        estimatedInputTokens: 20,
        maxOutputTokens: 32,
      })
    ).request;
    const inFlight = (
      await ctx1.services.routing.createAndReserveRequest({
        userId: reg.user.id,
        channel: 'CHAT',
        idempotencyKey: 'rec-inflight-1',
        correlationId: crypto.randomUUID(),
        modelCode: model.code,
        estimatedInputTokens: 20,
        maxOutputTokens: 32,
      })
    ).request;
    await ctx1.services.routing.transitionRequestState(inFlight.id, 'PROVIDER_SUBMITTED');

    // Simulate backend shutdown & restart on the same persistent store
    await ctx1.app.close();

    const ctx2 = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: false });
    const sweeper = new StaleRequestSweeper(store, ctx2.services.ledger, ctx2.services.audit, {
      preDispatchStaleMs: 1_000,
      inFlightDeadlineMs: 1_000,
    });
    const summary = await sweeper.runOnce(new Date(Date.now() + 120_000));
    assert.equal(summary.releasedPreDispatchCount, 1);
    assert.equal(summary.markedUnknownInFlightCount, 1);

    assert.equal((await store.findRequestRecordById(preDispatch.id))?.state, 'RELEASED');
    assert.equal((await store.findRequestRecordById(inFlight.id))?.state, 'UNKNOWN_REQUIRES_RECONCILIATION');

    const wAfter = await store.findWalletByUserId(reg.user.id, 'IRR_TOMAN');
    assert.equal(wAfter?.reservedMinor, inFlight.reservedAmountMinor);
    await ctx2.app.close();
  });

  it('2. [INTEGRATION-MEMORY] Deep reconciliation detects orphan/held requests and exposes RBAC-protected endpoint', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const user = await ctx.services.auth.register(
        { email: 'recon-user@aiinall.test', password: 'RecTestPassword#2026', displayName: 'Recon User' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      const admin = await ctx.services.auth.register(
        { email: 'recon-admin@aiinall.test', password: 'RecTestPassword#2026', displayName: 'Recon Admin' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      await store.replaceUserRoles(admin.user.id, [ROLE_CODES.SUPER_ADMIN]);

      const wallet = await store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
      assert.ok(wallet);
      await ctx.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 100_000n,
          idempotencyKey: 'deep-seed-1',
          referenceType: 'TEST',
          referenceId: 'seed',
          reason: 'seed',
        },
        { actorUserId: null, correlationId: crypto.randomUUID() },
      );
      const model = (await store.listActiveModels())[0]!.model;
      const req = (
        await ctx.services.routing.createAndReserveRequest({
          userId: user.user.id,
          channel: 'CHAT',
          idempotencyKey: 'deep-orphan-1',
          correlationId: crypto.randomUUID(),
          modelCode: model.code,
          estimatedInputTokens: 20,
          maxOutputTokens: 32,
        })
      ).request;

      const reconService = new FinancialReconciliationService(store, ctx.services.ledger);
      const report = await reconService.runDeepReconciliation({
        now: new Date(Date.now() + 2 * 60 * 60_000),
      });
      assert.equal(report.isHealthy, true);
      assert.ok(report.discrepancies.some((d) => d.type === 'ORPHAN_RESERVATION' && d.entityId === req.id));

      // Non-admin blocked 403
      const denied = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/admin/reconciliation/deep',
        headers: { authorization: `Bearer ${user.sessionToken}` },
      });
      assert.equal(denied.statusCode, 403);

      // Admin allowed 200
      const allowed = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/admin/reconciliation/deep',
        headers: { authorization: `Bearer ${admin.sessionToken}` },
      });
      assert.equal(allowed.statusCode, 200);
      assert.equal(allowed.json().baseReport.isBalanced, true);
    } finally {
      await ctx.app.close();
    }
  });

  it('3. [MOCK] Provider economics marks missing costs UNVERIFIED, flags currency mismatches, and calculates exact BigInt margins', () => {
    const pricing = {
      currency: 'IRR_TOMAN' as const,
      inputPricePer1MMinor: 100_000n,
      outputPricePer1MMinor: 300_000n,
      overheadPerReqMinor: 10n,
    };

    const unverified = evaluateRouteEconomics(
      {
        providerCode: 'prov-a',
        upstreamModelId: 'm1',
        providerInputCost: null,
        providerOutputCost: null,
        providerCostCurrency: null,
        lastVerifiedAt: null,
      },
      pricing,
    );
    assert.equal(unverified.priceStatus, 'UNVERIFIED');
    assert.equal(unverified.eligibleForCommercialAutoApproval, false);
    assert.equal(unverified.grossMarginMinor, null);

    const mismatch = evaluateRouteEconomics(
      {
        providerCode: 'prov-b',
        upstreamModelId: 'm1',
        providerInputCost: 50_000n,
        providerOutputCost: 100_000n,
        providerCostCurrency: 'USD_CENTS',
        lastVerifiedAt: new Date(),
      },
      pricing,
    );
    assert.equal(mismatch.priceStatus, 'CURRENCY_MISMATCH');
    assert.equal(mismatch.eligibleForCommercialAutoApproval, false);

    // Verified profitable: customer = ceil((1000*100k + 1000*300k)/1M)+10 = 400+10 = 410; cost = ceil((1000*50k + 1000*150k)/1M) = 200
    const verified = evaluateRouteEconomics(
      {
        providerCode: 'prov-c',
        upstreamModelId: 'm1',
        providerInputCost: 50_000n,
        providerOutputCost: 150_000n,
        providerCostCurrency: 'IRR_TOMAN',
        lastVerifiedAt: new Date(),
      },
      pricing,
    );
    assert.equal(verified.priceStatus, 'VERIFIED');
    assert.equal(verified.sampleCustomerPriceMinor, '410');
    assert.equal(verified.sampleProviderCostMinor, '200');
    assert.equal(verified.grossMarginMinor, '210');
    assert.equal(verified.negativeMargin, false);
    assert.equal(verified.eligibleForCommercialAutoApproval, true);
    assert.equal(verified.grossMarginBps, 5121);

    // Negative margin detected & blocked from auto approval
    const loss = evaluateRouteEconomics(
      {
        providerCode: 'prov-loss',
        upstreamModelId: 'm1',
        providerInputCost: 500_000n,
        providerOutputCost: 500_000n,
        providerCostCurrency: 'IRR_TOMAN',
        lastVerifiedAt: new Date(),
      },
      pricing,
    );
    assert.equal(loss.negativeMargin, true);
    assert.equal(loss.eligibleForCommercialAutoApproval, false);
  });

  it('4. [MOCK] Multi-factor route selection blocks negative-margin/unapproved/open-circuit routes and prefers reliable quality over cheapest-only', () => {
    const now = new Date();
    const pricing = {
      id: 'pv-1',
      modelId: 'm-1',
      version: 1,
      currency: 'IRR_TOMAN' as const,
      inputPricePer1MMinor: 100_000n,
      outputPricePer1MMinor: 200_000n,
      overheadPerReqMinor: 0n,
      isActive: true,
      effectiveFrom: now,
      effectiveTo: null,
      createdAt: now,
    };
    const mkRoute = (providerCode: string, overrides: Record<string, unknown>) => ({
      id: `r-${providerCode}`,
      modelId: 'm-1',
      providerCode,
      upstreamModelId: 'm1',
      priority: 100,
      enabled: true,
      providerInputCost: 50_000n,
      providerOutputCost: 100_000n,
      providerCostCurrency: 'IRR_TOMAN',
      lastVerifiedAt: now,
      lastVerifiedStatus: 'VERIFIED',
      visibleToCustomers: true,
      executable: true,
      commerciallyApprovedAt: now,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    });

    const ranked = rankProviderRoutes([
      {
        route: mkRoute('cheap-flaky', { providerInputCost: 10_000n, providerOutputCost: 10_000n }),
        pricing,
        circuitState: 'CLOSED',
        errorRatePct: 65,
        medianLatencyMs: 4500,
        qualityScore: 20,
      },
      {
        route: mkRoute('reliable-balanced', { providerInputCost: 50_000n, providerOutputCost: 100_000n }),
        pricing,
        circuitState: 'CLOSED',
        errorRatePct: 1,
        medianLatencyMs: 250,
        qualityScore: 90,
      },
      {
        route: mkRoute('negative-margin', { providerInputCost: 900_000n, providerOutputCost: 900_000n }),
        pricing,
        circuitState: 'CLOSED',
      },
      {
        route: mkRoute('circuit-open', {}),
        pricing,
        circuitState: 'OPEN',
      },
      {
        route: mkRoute('unapproved', { commerciallyApprovedAt: null }),
        pricing,
        circuitState: 'CLOSED',
      },
    ]);

    assert.equal(ranked[0]?.providerCode, 'reliable-balanced');
    assert.equal(ranked.find((r) => r.providerCode === 'negative-margin')?.rejectionReason, 'negative_margin_blocked');
    assert.equal(ranked.find((r) => r.providerCode === 'circuit-open')?.rejectionReason, 'circuit_breaker_open');
    assert.equal(ranked.find((r) => r.providerCode === 'unapproved')?.rejectionReason, 'not_commercially_approved');
  });

  it('5. [INTEGRATION-MEMORY] Duplicate recovery & repeated sweeper runs never double-release or touch UNKNOWN holds', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const reg = await ctx.services.auth.register(
        { email: 'dup-sweep@aiinall.test', password: 'RecTestPassword#2026', displayName: 'Dup Sweep' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      const wallet = await store.findWalletByUserId(reg.user.id, 'IRR_TOMAN');
      assert.ok(wallet);
      await ctx.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 100_000n,
          idempotencyKey: 'dup-sweep-seed',
          referenceType: 'TEST',
          referenceId: 'seed',
          reason: 'seed',
        },
        { actorUserId: null, correlationId: crypto.randomUUID() },
      );
      const model = (await store.listActiveModels())[0]!.model;
      const pre = (
        await ctx.services.routing.createAndReserveRequest({
          userId: reg.user.id,
          channel: 'CHAT',
          idempotencyKey: 'dup-sweep-pre',
          correlationId: crypto.randomUUID(),
          modelCode: model.code,
          estimatedInputTokens: 20,
          maxOutputTokens: 32,
        })
      ).request;
      const unk = (
        await ctx.services.routing.createAndReserveRequest({
          userId: reg.user.id,
          channel: 'CHAT',
          idempotencyKey: 'dup-sweep-unk',
          correlationId: crypto.randomUUID(),
          modelCode: model.code,
          estimatedInputTokens: 20,
          maxOutputTokens: 32,
        })
      ).request;
      await ctx.services.routing.transitionRequestState(unk.id, 'PROVIDER_SUBMITTED');
      await ctx.services.routing.transitionRequestState(unk.id, 'UNKNOWN_REQUIRES_RECONCILIATION');

      const sweeper = new StaleRequestSweeper(store, ctx.services.ledger, ctx.services.audit, {
        preDispatchStaleMs: 1_000,
        inFlightDeadlineMs: 1_000,
      });
      const future = new Date(Date.now() + 24 * 60 * 60_000);
      const run1 = await sweeper.runOnce(future);
      const run2 = await sweeper.runOnce(future);

      assert.equal(run1.releasedPreDispatchCount, 1);
      assert.equal(run2.releasedPreDispatchCount, 0);
      assert.equal(run1.markedUnknownInFlightCount, 0);
      assert.equal(run2.markedUnknownInFlightCount, 0);
      assert.equal((await store.findRequestRecordById(pre.id))?.state, 'RELEASED');
      assert.equal((await store.findRequestRecordById(unk.id))?.state, 'UNKNOWN_REQUIRES_RECONCILIATION');

      const wAfter = await store.findWalletByUserId(reg.user.id, 'IRR_TOMAN');
      assert.equal(wAfter?.reservedMinor, unk.reservedAmountMinor);
      assert.equal(wAfter?.availableMinor, 100_000n - unk.reservedAmountMinor);
    } finally {
      await ctx.app.close();
    }
  });

  it('6. [INTEGRATION-MEMORY] Read-only deep reconciliation detects duplicate settlement, excessive/duplicate refund, currency mismatch, and missing references', async () => {
    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const reg = await ctx.services.auth.register(
        { email: 'deep-disc@aiinall.test', password: 'RecTestPassword#2026', displayName: 'Deep Disc' },
        { correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      const wallet = await store.findWalletByUserId(reg.user.id, 'IRR_TOMAN');
      assert.ok(wallet);
      const availAcct = await store.findOrCreateLedgerAccount({
        code: `user:${wallet.id}:available`,
        walletId: wallet.id,
        accountType: 'USER_AVAILABLE',
        currency: 'IRR_TOMAN',
      });
      const resAcct = await store.findOrCreateLedgerAccount({
        code: `user:${wallet.id}:reserved`,
        walletId: wallet.id,
        accountType: 'USER_RESERVED',
        currency: 'IRR_TOMAN',
      });
      const model = (await store.listActiveModels())[0]!.model;
      await ctx.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 100_000n,
          idempotencyKey: 'deep-disc-seed',
          referenceType: 'TEST',
          referenceId: 'seed',
          reason: 'seed',
        },
        { actorUserId: null, correlationId: crypto.randomUUID() },
      );
      const req = (
        await ctx.services.routing.createAndReserveRequest({
          userId: reg.user.id,
          channel: 'CHAT',
          idempotencyKey: 'deep-disc-req',
          correlationId: crypto.randomUUID(),
          modelCode: model.code,
          estimatedInputTokens: 20,
          maxOutputTokens: 32,
        })
      ).request;

      // Inject synthetic corrupted ledger records to verify detector accuracy (never done in production)
      const pair = (amt: bigint) => [
        { accountId: resAcct.id, direction: 'DEBIT' as const, amountMinor: amt, currency: 'IRR_TOMAN' as const },
        { accountId: availAcct.id, direction: 'CREDIT' as const, amountMinor: amt, currency: 'IRR_TOMAN' as const },
      ];
      await store.createLedgerTransactionWithEntries(
        {
          idempotencyKey: 'synth-settle-1',
          transactionType: 'SETTLE_CHARGE',
          currency: 'IRR_TOMAN',
          referenceType: 'REQUEST_RECORD',
          referenceId: req.id,
          reason: 'synth',
          requestRecordId: req.id,
          createdByUserId: null,
        },
        pair(100n),
      );
      await store.createLedgerTransactionWithEntries(
        {
          idempotencyKey: 'synth-settle-2',
          transactionType: 'SETTLE_CHARGE',
          currency: 'IRR_TOMAN',
          referenceType: 'REQUEST_RECORD',
          referenceId: req.id,
          reason: 'synth dup',
          requestRecordId: req.id,
          createdByUserId: null,
        },
        pair(100n),
      );
      await store.createLedgerTransactionWithEntries(
        {
          idempotencyKey: 'synth-refund-1',
          transactionType: 'RELEASE_HOLD',
          currency: 'IRR_TOMAN',
          referenceType: 'REQUEST_RECORD',
          referenceId: req.id,
          reason: 'synth refund 1',
          requestRecordId: req.id,
          createdByUserId: null,
        },
        pair(req.reservedAmountMinor + 500n),
      );
      await store.createLedgerTransactionWithEntries(
        {
          idempotencyKey: 'synth-cur-mismatch',
          transactionType: 'SETTLE_CHARGE',
          currency: 'USD_CENTS' as 'IRR_TOMAN',
          referenceType: 'REQUEST_RECORD',
          referenceId: req.id,
          reason: 'synth currency',
          requestRecordId: req.id,
          createdByUserId: null,
        },
        pair(10n),
      );
      await store.createLedgerTransactionWithEntries(
        {
          idempotencyKey: 'synth-missing-ref',
          transactionType: 'RELEASE_HOLD',
          currency: 'IRR_TOMAN',
          referenceType: 'MANUAL',
          referenceId: 'none',
          reason: 'synth missing req id',
          requestRecordId: null,
          createdByUserId: null,
        },
        pair(10n),
      );

      const txCountBefore = (await store.listAllLedgerTransactions()).length;
      const recon = new FinancialReconciliationService(store, ctx.services.ledger);
      const report = await recon.runDeepReconciliation();
      const txCountAfter = (await store.listAllLedgerTransactions()).length;

      assert.equal(report.readOnly, true);
      assert.equal(txCountAfter, txCountBefore, 'Read-only reconciliation must never mutate ledger records');
      assert.equal(report.isHealthy, false);
      assert.ok(report.discrepancies.some((d) => d.type === 'DUPLICATE_SETTLEMENT'));
      assert.ok(report.discrepancies.some((d) => d.type === 'EXCESSIVE_REFUND'));
      assert.ok(report.discrepancies.some((d) => d.type === 'CURRENCY_MISMATCH'));
      assert.ok(report.discrepancies.some((d) => d.type === 'INCONSISTENT_REFERENCE'));
      assert.ok(report.discrepancies.every((d) => d.autoCorrectable === false && d.recommendedAction.length > 0));
    } finally {
      await ctx.app.close();
    }
  });

  it('7. [MOCK] computeOperationEconomics handles text/image/video BigInt unit costs, unknown costs, currency mismatch, and temporary free allowance', () => {
    const now = new Date('2026-12-19T12:00:00Z');
    const img = computeOperationEconomics({
      providerName: 'fal.ai',
      modelId: 'flux-candidate',
      operationType: 'IMAGE',
      imageCount: 4,
      imageDimensions: '1024x1024',
      providerCostMinor: 120n,
      providerCostCurrency: 'IRR_TOMAN',
      customerChargeMinor: 200n,
      customerCurrency: 'IRR_TOMAN',
      freeAllowanceConsumed: false,
      pricingSource: 'vendor_sheet_test',
      pricingVerifiedAt: now,
    });
    assert.equal(img.priceStatus, 'VERIFIED');
    assert.equal(img.costUnitLabel, 'per_image');
    assert.equal(img.costPerUnitMinor, '30');
    assert.equal(img.grossContributionMinor, '80');
    assert.equal(img.grossMarginBps, 4000);
    assert.equal(img.negativeContribution, false);

    const vid = computeOperationEconomics({
      providerName: 'replicate',
      modelId: 'video-candidate',
      operationType: 'VIDEO',
      videoDurationSeconds: 5,
      providerCostMinor: 251n,
      providerCostCurrency: 'IRR_TOMAN',
      customerChargeMinor: 200n,
      customerCurrency: 'IRR_TOMAN',
      freeAllowanceConsumed: true,
      pricingSource: 'vendor_sheet_test',
      pricingVerifiedAt: now,
    });
    assert.equal(vid.costUnitLabel, 'per_video_second');
    assert.equal(vid.costPerUnitMinor, '51'); // ceiling(251/5)
    assert.equal(vid.negativeContribution, true);
    assert.equal(vid.promotionalCreditIsTemporary, true);

    const unknownCost = computeOperationEconomics({
      providerName: 'cloudflare-workers-ai',
      modelId: 'llama-candidate',
      operationType: 'TEXT',
      inputTokens: 500,
      outputTokens: 300,
      providerCostMinor: null,
      providerCostCurrency: null,
      customerChargeMinor: 100n,
      customerCurrency: 'IRR_TOMAN',
      freeAllowanceConsumed: true,
      pricingSource: null,
      pricingVerifiedAt: null,
    });
    assert.equal(unknownCost.priceStatus, 'UNVERIFIED');
    assert.equal(unknownCost.providerCostMinor, null);
    assert.equal(unknownCost.grossContributionMinor, null);

    const mismatch = computeOperationEconomics({
      providerName: 'hf',
      modelId: 'm-fx',
      operationType: 'TEXT',
      providerCostMinor: 10n,
      providerCostCurrency: 'USD_CENTS',
      customerChargeMinor: 50_000n,
      customerCurrency: 'IRR_TOMAN',
      freeAllowanceConsumed: false,
      pricingSource: 'vendor_sheet',
      pricingVerifiedAt: now,
    });
    assert.equal(mismatch.priceStatus, 'CURRENCY_MISMATCH');
    assert.equal(mismatch.grossContributionMinor, null);
  });

  it('8. [INTEGRATION-MEMORY] evaluateProviderAllowance never fabricates missing quota and /api/v1/health exposes non-secret sweeper status', async () => {
    const now = new Date('2026-12-19T12:00:00Z');
    const unexposed = evaluateProviderAllowance({ providerCode: 'gemini', exposedByProviderApi: false, now });
    assert.equal(unexposed.status, 'UNKNOWN_UNEXPOSED');
    assert.equal(unexposed.remaining, null);
    assert.ok(unexposed.uncertaintyNote);

    const exhausted = evaluateProviderAllowance({
      providerCode: 'cloudflare-workers-ai',
      exposedByProviderApi: true,
      unit: 'neurons',
      remaining: 0n,
      resetCadence: 'DAILY',
      now,
    });
    assert.equal(exhausted.status, 'EXHAUSTED');

    const expired = evaluateProviderAllowance({
      providerCode: 'trial-provider',
      exposedByProviderApi: true,
      unit: 'credits',
      remaining: 500n,
      expiresAt: new Date('2026-12-01T00:00:00Z'),
      now,
    });
    assert.equal(expired.status, 'EXPIRED');

    const store = new InMemoryTransactionalStore();
    const ctx = await buildBackendApp({ config: createTestConfig(), store, seedDefaults: true });
    try {
      const res = await ctx.app.inject({ method: 'GET', url: '/api/v1/health' });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.ok(body.workers?.staleRequestSweeper);
      assert.equal(body.workers.staleRequestSweeper.started, false);
      assert.equal(body.workers.staleRequestSweeper.running, false);
    } finally {
      await ctx.app.close();
    }
  });
});
