import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { ROLE_CODES } from '../src/modules/database/seeds.js';
import { InMemoryTransactionalStore } from '../src/modules/database/memory-store.js';
import type { VoiceProviderAdapter } from '../src/modules/providers/contracts.js';
import { computeVoiceOverageCostMinor } from '../src/modules/voice-quotas/service.js';

async function createVoiceTestContext() {
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '4002',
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

function createTestVerifiedVoiceAdapter(): VoiceProviderAdapter {
  return {
    providerCode: 'voice-upstream-unconfigured',
    isVerified: true,
    supportedUpstreamModels: ['voice-economy-v1', 'voice-standard-v1', 'voice-hd-v1'],
    async healthCheck() {
      return {
        providerCode: 'voice-upstream-unconfigured',
        status: 'HEALTHY',
        checkedAt: new Date().toISOString(),
        latencyMs: 12,
        message: 'Test verified voice provider adapter.',
      };
    },
  };
}

describe('TAVANA AI — Section 12 Tiered Voice Usage & Rolling 24-Hour Quotas', () => {
  it('1. Pure BigInt overage arithmetic: ceiling to whole minutes without floating-point drift', () => {
    assert.equal(computeVoiceOverageCostMinor(0, 1_500n), 0n);
    assert.equal(computeVoiceOverageCostMinor(1, 1_500n), 1_500n);
    assert.equal(computeVoiceOverageCostMinor(60, 1_500n), 1_500n);
    assert.equal(computeVoiceOverageCostMinor(61, 1_500n), 3_000n);
    assert.equal(computeVoiceOverageCostMinor(180, 1_000n), 3_000n);
  });

  it('2. Honest adapter verification & per-tier model access: rejects unconfigured adapter with 501 and disallowed models with 403', async () => {
    const ctx = await createVoiceTestContext();
    try {
      const reg = await ctx.services.auth.register(
        { email: 'voice-honest@tavana.ai', password: 'StrongPassword#2026', displayName: 'Voice User' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );

      // Default entitlement shows FREE tier (15 min / 24h) and models honestly marked available: false
      const entRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/voice/entitlement',
        headers: { authorization: `Bearer ${reg.sessionToken}` },
      });
      assert.equal(entRes.statusCode, 200);
      const ent = entRes.json();
      assert.equal(ent.tierCode, 'FREE');
      assert.equal(ent.includedMinutes, 15);
      assert.equal(ent.rollingWindowHours, 24);
      assert.equal(ent.maxSessionMinutes, 5);
      assert.ok(ent.models.every((m: { available: boolean }) => m.available === false));

      // FREE user requesting HD voice model is rejected with 403 MODEL_NOT_ALLOWED_FOR_TIER
      const hdAttempt = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/voice/sessions/reserve',
        headers: { authorization: `Bearer ${reg.sessionToken}` },
        payload: { voiceModelCode: 'tavana-voice-hd', requestedSeconds: 120 },
      });
      assert.equal(hdAttempt.statusCode, 403);
      assert.equal(hdAttempt.json().error.code, 'MODEL_NOT_ALLOWED_FOR_TIER');

      // FREE user requesting economy model without any verified adapter returns 501 PROVIDER_NOT_CONNECTED (zero deductions)
      const unconfAttempt = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/voice/sessions/reserve',
        headers: { authorization: `Bearer ${reg.sessionToken}` },
        payload: { voiceModelCode: 'tavana-voice-economy', requestedSeconds: 120 },
      });
      assert.equal(unconfAttempt.statusCode, 501);
      assert.equal(unconfAttempt.json().error.code, 'PROVIDER_NOT_CONNECTED');

      // Confirm remaining included seconds are completely untouched
      const afterEnt = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/voice/entitlement',
          headers: { authorization: `Bearer ${reg.sessionToken}` },
        })
      ).json();
      assert.equal(afterEnt.usedIncludedSeconds, 0);
      assert.equal(afterEnt.reservedIncludedSeconds, 0);
      assert.equal(afterEnt.remainingIncludedSeconds, 15 * 60);
    } finally {
      await ctx.app.close();
    }
  });

  it('3. Rolling 24-hour window accounting & automatic expiration outside rolling window', async () => {
    const ctx = await createVoiceTestContext();
    try {
      ctx.services.providers.registerVoiceAdapter(createTestVerifiedVoiceAdapter());
      let nowMs = Date.parse('2026-06-01T10:00:00.000Z');
      ctx.services.voiceQuotas.setClock(() => new Date(nowMs));

      const reg = await ctx.services.auth.register(
        { email: 'rolling@tavana.ai', password: 'StrongPassword#2026', displayName: 'Rolling User' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );

      // Session 1 at T+0h: reserve & settle 5 minutes (300s)
      const res1 = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/voice/sessions/reserve',
        headers: { authorization: `Bearer ${reg.sessionToken}` },
        payload: {
          voiceModelCode: 'tavana-voice-economy',
          requestedSeconds: 300,
          idempotencyKey: 'voice-rolling-res-1',
        },
      });
      assert.equal(res1.statusCode, 201);
      const s1 = res1.json();
      assert.equal(s1.reservedIncludedSeconds, 300);

      const set1 = await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/voice/sessions/${s1.sessionId}/settle`,
        headers: { authorization: `Bearer ${reg.sessionToken}` },
        payload: {
          actualDurationSeconds: 300,
          interrupted: false,
          idempotencyKey: 'voice-rolling-set-1',
          providerUsage: {
            providerSessionId: 'prov-s1',
            audioInputSeconds: 140,
            audioOutputSeconds: 160,
            providerCostMinor: '420',
          },
        },
      });
      assert.equal(set1.statusCode, 200);

      // Advance clock by 10 hours -> Session 2 consumes another 5 minutes (300s)
      nowMs += 10 * 3600 * 1000;
      const res2 = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/voice/sessions/reserve',
        headers: { authorization: `Bearer ${reg.sessionToken}` },
        payload: {
          voiceModelCode: 'tavana-voice-economy',
          requestedSeconds: 300,
          idempotencyKey: 'voice-rolling-res-2',
        },
      });
      assert.equal(res2.statusCode, 201);
      const s2 = res2.json();
      await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/voice/sessions/${s2.sessionId}/settle`,
        headers: { authorization: `Bearer ${reg.sessionToken}` },
        payload: {
          actualDurationSeconds: 300,
          interrupted: false,
          idempotencyKey: 'voice-rolling-set-2',
        },
      });

      // At T+10h: used = 10 min (600s), remaining = 5 min (300s)
      const entAt10h = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/voice/entitlement',
          headers: { authorization: `Bearer ${reg.sessionToken}` },
        })
      ).json();
      assert.equal(entAt10h.usedIncludedSeconds, 600);
      assert.equal(entAt10h.remainingIncludedSeconds, 300);
      assert.equal(entAt10h.nextResetAt, '2026-06-02T10:00:00.000Z');

      // Advance to T+24h + 1s -> Session 1 falls outside rolling 24h window; Session 2 remains inside!
      nowMs = Date.parse('2026-06-02T10:00:01.000Z');
      const entAt24h = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/voice/entitlement',
          headers: { authorization: `Bearer ${reg.sessionToken}` },
        })
      ).json();
      assert.equal(entAt24h.usedIncludedSeconds, 300);
      assert.equal(entAt24h.remainingIncludedSeconds, 600);
      assert.equal(entAt24h.nextResetAt, '2026-06-02T20:00:00.000Z');
    } finally {
      await ctx.app.close();
    }
  });

  it('4. Atomic concurrent reservations prevent quota over-allocation and enforce maxSessionSeconds', async () => {
    const ctx = await createVoiceTestContext();
    try {
      ctx.services.providers.registerVoiceAdapter(createTestVerifiedVoiceAdapter());
      const reg = await ctx.services.auth.register(
        { email: 'concurrent-voice@tavana.ai', password: 'StrongPassword#2026', displayName: 'Conc User' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );

      // Exceeding maxSessionSeconds (300s on FREE) is rejected immediately
      const tooLong = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/voice/sessions/reserve',
        headers: { authorization: `Bearer ${reg.sessionToken}` },
        payload: {
          voiceModelCode: 'tavana-voice-economy',
          requestedSeconds: 301,
          allowPaidOverage: false,
        },
      });
      assert.equal(tooLong.statusCode, 400);
      assert.equal(tooLong.json().error.code, 'SESSION_DURATION_EXCEEDED');

      // FREE has 15 minutes (900s) total. Fire 5 concurrent 5-minute (300s) reservations with allowPaidOverage=false.
      // Exactly 3 must succeed (3 * 300s = 900s) and 2 must fail with 403 VOICE_QUOTA_EXCEEDED.
      const results = await Promise.all(
        [1, 2, 3, 4, 5].map((idx) =>
          ctx.app.inject({
            method: 'POST',
            url: '/api/v1/voice/sessions/reserve',
            headers: { authorization: `Bearer ${reg.sessionToken}` },
            payload: {
              voiceModelCode: 'tavana-voice-economy',
              requestedSeconds: 300,
              allowPaidOverage: false,
              idempotencyKey: `conc-voice-req-${idx}`,
            },
          }),
        ),
      );

      const succeeded = results.filter((r) => r.statusCode === 201);
      const rejected = results.filter((r) => r.statusCode === 429);
      assert.equal(succeeded.length, 3);
      assert.equal(rejected.length, 2);
      for (const r of rejected) {
        assert.equal(r.json().error.code, 'VOICE_QUOTA_EXCEEDED');
      }

      const ent = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/voice/entitlement',
          headers: { authorization: `Bearer ${reg.sessionToken}` },
        })
      ).json();
      assert.equal(ent.reservedIncludedSeconds, 900);
      assert.equal(ent.remainingIncludedSeconds, 0);
    } finally {
      await ctx.app.close();
    }
  });

  it('5. Stale reservation auto-expiration releases quota & wallet hold cleanly', async () => {
    const ctx = await createVoiceTestContext();
    try {
      ctx.services.providers.registerVoiceAdapter(createTestVerifiedVoiceAdapter());
      let nowMs = Date.parse('2026-06-05T08:00:00.000Z');
      ctx.services.voiceQuotas.setClock(() => new Date(nowMs));

      const reg = await ctx.services.auth.register(
        { email: 'stale-voice@tavana.ai', password: 'StrongPassword#2026', displayName: 'Stale User' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );

      // Admin lowers FREE included allowance to 2 min (120s) so 5-min session requires 3-min overage hold
      await ctx.store.assignRoleToUser(reg.user.id, ROLE_CODES.ADMIN);
      await ctx.services.voiceQuotas.updateTierPolicy(
        'FREE',
        { includedSeconds: 120 },
        { actorUserId: reg.user.id, correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );

      // Top up wallet with 20,000 IRR_TOMAN via existing Ledger
      const wallet = await ctx.store.findWalletByUserId(reg.user.id, 'IRR_TOMAN');
      assert.ok(wallet);
      await ctx.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 20_000n,
          idempotencyKey: 'voice-stale-topup',
          referenceType: 'ADMIN_TOPUP',
          referenceId: 'voice-stale-ref-1',
          reason: 'Wallet top-up for voice overage test',
        },
        { actorUserId: reg.user.id, correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );

      // Reserve 300s -> 120s included + 180s overage (3 min * 1500 = 4500 held)
      const reserveRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/voice/sessions/reserve',
        headers: { authorization: `Bearer ${reg.sessionToken}` },
        payload: {
          voiceModelCode: 'tavana-voice-economy',
          requestedSeconds: 300,
          allowPaidOverage: true,
          idempotencyKey: 'voice-stale-reserve',
        },
      });
      assert.equal(reserveRes.statusCode, 201);
      assert.equal(reserveRes.json().estimatedOverageCostMinor, '4500');

      const heldWallet = await ctx.store.findWalletByUserId(reg.user.id, 'IRR_TOMAN');
      assert.equal(heldWallet?.availableMinor, 15_500n);
      assert.equal(heldWallet?.reservedMinor, 4_500n);

      // Advance clock past reservation expiry (maxSessionSeconds 300s + 300s grace + 5s)
      nowMs += (300 + 300 + 5) * 1000;
      const entAfterExpiry = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/voice/entitlement',
          headers: { authorization: `Bearer ${reg.sessionToken}` },
        })
      ).json();
      assert.equal(entAfterExpiry.reservedIncludedSeconds, 0);
      assert.equal(entAfterExpiry.remainingIncludedSeconds, 120);
      assert.equal(entAfterExpiry.walletAvailableMinor, '20000');

      const recon = await ctx.services.ledger.generateReconciliationReport();
      assert.equal(recon.isBalanced, true);
    } finally {
      await ctx.app.close();
    }
  });

  it('6. Paid overage, early interruption refund, duplicate settlement protection & balanced ledger', async () => {
    const ctx = await createVoiceTestContext();
    try {
      ctx.services.providers.registerVoiceAdapter(createTestVerifiedVoiceAdapter());
      const reg = await ctx.services.auth.register(
        { email: 'overage-voice@tavana.ai', password: 'StrongPassword#2026', displayName: 'Overage User' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );

      // Give user 10,000 Toman wallet balance and set FREE includedSeconds to 120s (2 min)
      const wallet = await ctx.store.findWalletByUserId(reg.user.id, 'IRR_TOMAN');
      assert.ok(wallet);
      await ctx.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 10_000n,
          idempotencyKey: 'voice-ov-topup',
          referenceType: 'ADMIN_TOPUP',
          referenceId: 'voice-ov-ref-1',
          reason: 'Initial top-up',
        },
        { actorUserId: reg.user.id, correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );
      await ctx.services.voiceQuotas.updateTierPolicy(
        'FREE',
        { includedSeconds: 120 },
        { actorUserId: reg.user.id, correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );

      // Reserve 300s -> 120s included + 180s overage (4,500 Toman held)
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/voice/sessions/reserve',
        headers: { authorization: `Bearer ${reg.sessionToken}` },
        payload: {
          voiceModelCode: 'tavana-voice-economy',
          requestedSeconds: 300,
          allowPaidOverage: true,
          idempotencyKey: 'voice-ov-reserve-1',
        },
      });
      assert.equal(res.statusCode, 201);
      const sessionId = res.json().sessionId as string;

      // Session interrupted at 150s -> 120s included + 30s overage (= 1 billable minute = 1,500 Toman; 3,000 refunded!)
      const settleRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/voice/sessions/${sessionId}/settle`,
        headers: { authorization: `Bearer ${reg.sessionToken}` },
        payload: {
          actualDurationSeconds: 150,
          interrupted: true,
          idempotencyKey: 'voice-ov-settle-1',
          providerUsage: {
            providerSessionId: 'prov-ov-1',
            audioInputSeconds: 70,
            audioOutputSeconds: 80,
            providerCostMinor: '610',
          },
        },
      });
      assert.equal(settleRes.statusCode, 200);
      const settled = settleRes.json();
      assert.equal(settled.status, 'INTERRUPTED_SETTLED');
      assert.equal(settled.consumedIncludedSeconds, 120);
      assert.equal(settled.consumedOverageSeconds, 30);
      assert.equal(settled.billedOverageMinor, '1500');
      assert.equal(settled.replayed, false);

      // Same settlement idempotency key replays safely without double debit
      const replayRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/voice/sessions/${sessionId}/settle`,
        headers: { authorization: `Bearer ${reg.sessionToken}` },
        payload: {
          actualDurationSeconds: 150,
          interrupted: true,
          idempotencyKey: 'voice-ov-settle-1',
        },
      });
      assert.equal(replayRes.statusCode, 200);
      assert.equal(replayRes.json().replayed, true);

      // Different settlement idempotency key rejected with 409 DUPLICATE_SETTLEMENT
      const dupRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/voice/sessions/${sessionId}/settle`,
        headers: { authorization: `Bearer ${reg.sessionToken}` },
        payload: {
          actualDurationSeconds: 150,
          interrupted: true,
          idempotencyKey: 'voice-ov-settle-different',
        },
      });
      assert.equal(dupRes.statusCode, 409);
      assert.equal(dupRes.json().error.code, 'DUPLICATE_SETTLEMENT');

      // Verify wallet balance is exactly 10,000 - 1,500 = 8,500 and double-entry ledger is balanced
      const updatedWallet = await ctx.store.findWalletByUserId(reg.user.id, 'IRR_TOMAN');
      assert.equal(updatedWallet?.availableMinor, 8_500n);
      assert.equal(updatedWallet?.reservedMinor, 0n);

      const recon = await ctx.services.ledger.generateReconciliationReport();
      assert.equal(recon.isBalanced, true);
    } finally {
      await ctx.app.close();
    }
  });

  it('7. Admin RBAC, runtime policy configuration & tier transitions (FREE -> PLUS -> PRO -> FREE)', async () => {
    const ctx = await createVoiceTestContext();
    try {
      const userReg = await ctx.services.auth.register(
        { email: 'tier-user@tavana.ai', password: 'StrongPassword#2026', displayName: 'Tier User' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      const adminReg = await ctx.services.auth.register(
        { email: 'voice-admin@tavana.ai', password: 'StrongPassword#2026', displayName: 'Voice Admin' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      await ctx.store.assignRoleToUser(adminReg.user.id, ROLE_CODES.ADMIN);

      // Regular user denied admin voice endpoints (403)
      const denied = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/admin/voice/policies',
        headers: { authorization: `Bearer ${userReg.sessionToken}` },
      });
      assert.equal(denied.statusCode, 403);

      // Admin updates PRO policy dynamically (no hardcoded limits)
      const patchRes = await ctx.app.inject({
        method: 'PATCH',
        url: '/api/v1/admin/voice/policies/PRO',
        headers: { authorization: `Bearer ${adminReg.sessionToken}` },
        payload: {
          includedMinutes: 1200,
          rollingWindowHours: 24,
          maxSessionMinutes: 180,
          overagePricePerMinuteMinor: '750',
        },
      });
      assert.equal(patchRes.statusCode, 200);
      assert.equal(patchRes.json().policy.includedMinutes, 1200);

      // Admin upgrades user FREE -> PLUS -> PRO -> FREE
      for (const [tierCode, expectedMin, hdAllowed] of [
        ['PLUS', 180, true],
        ['PRO', 1200, true],
        ['FREE', 15, false],
      ] as const) {
        const subRes = await ctx.app.inject({
          method: 'PATCH',
          url: `/api/v1/admin/users/${userReg.user.id}/subscription`,
          headers: { authorization: `Bearer ${adminReg.sessionToken}` },
          payload: {
            tierCode,
            reason: `Transition to ${tierCode}`,
            purchaseAmountMinor: tierCode === 'FREE' ? '0' : '490000',
          },
        });
        assert.equal(subRes.statusCode, 200);

        const ent = (
          await ctx.app.inject({
            method: 'GET',
            url: '/api/v1/voice/entitlement',
            headers: { authorization: `Bearer ${userReg.sessionToken}` },
          })
        ).json();
        assert.equal(ent.tierCode, tierCode);
        assert.equal(ent.includedMinutes, expectedMin);
        const hdModel = ent.models.find((m: { code: string }) => m.code === 'tavana-voice-hd');
        assert.equal(hdModel.allowedForTier, hdAllowed);
      }
    } finally {
      await ctx.app.close();
    }
  });
});
