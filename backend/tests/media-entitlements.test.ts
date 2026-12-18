import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { ROLE_CODES } from '../src/modules/database/seeds.js';
import { InMemoryTransactionalStore } from '../src/modules/database/memory-store.js';
import type { MediaProviderAdapter } from '../src/modules/providers/contracts.js';

async function createMediaTestContext() {
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '4003',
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

function createVerifiedImageAdapter(): MediaProviderAdapter {
  return {
    providerCode: 'test-image-engine',
    mediaType: 'IMAGE',
    isVerified: true,
    supportedModels: ['tavana-img-v1'],
    async healthCheck() {
      return {
        providerCode: 'test-image-engine',
        status: 'HEALTHY',
        checkedAt: new Date().toISOString(),
        latencyMs: 25,
        message: 'Verified test image engine.',
      };
    },
  };
}

function createVerifiedVideoAdapter(): MediaProviderAdapter {
  return {
    providerCode: 'test-video-engine',
    mediaType: 'VIDEO',
    isVerified: true,
    supportedModels: ['tavana-vid-v1'],
    async healthCheck() {
      return {
        providerCode: 'test-video-engine',
        status: 'HEALTHY',
        checkedAt: new Date().toISOString(),
        latencyMs: 40,
        message: 'Verified test video engine.',
      };
    },
  };
}

describe('TAVANA AI — Section 13 Independent Image & Video Generation Entitlements', () => {
  it('1. Default tier policies: FREE & BASIC_GO disabled until admin configuration; PLUS (8/3) & PRO (12/8)', async () => {
    const ctx = await createMediaTestContext();
    try {
      const user = await ctx.services.auth.register(
        { email: 'media-defaults@tavana.ai', password: 'StrongPassword#2026', displayName: 'Media User' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      const admin = await ctx.services.auth.register(
        { email: 'media-admin@tavana.ai', password: 'StrongPassword#2026', displayName: 'Media Admin' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      await ctx.store.assignRoleToUser(admin.user.id, ROLE_CODES.ADMIN);

      // FREE: both image and video initially disabled
      const freeEnt = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/media/entitlement',
          headers: { authorization: `Bearer ${user.sessionToken}` },
        })
      ).json();
      assert.equal(freeEnt.tierCode, 'FREE');
      assert.equal(freeEnt.image.enabled, false);
      assert.equal(freeEnt.image.quotaLimit, 0);
      assert.equal(freeEnt.video.enabled, false);
      assert.equal(freeEnt.video.quotaLimit, 0);
      assert.equal(freeEnt.image.engineAvailable, false);
      assert.equal(freeEnt.video.engineAvailable, false);

      // Attempting image generation on FREE fails with 403 MEDIA_GENERATION_DISABLED
      const freeAttempt = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/media/generations/reserve',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { mediaType: 'IMAGE' },
      });
      assert.equal(freeAttempt.statusCode, 403);
      assert.equal(freeAttempt.json().error.code, 'MEDIA_GENERATION_DISABLED');

      // BASIC_GO: also initially disabled until admin configuration
      await ctx.services.voiceQuotas.changeUserSubscription(user.user.id, 'BASIC_GO', {
        actorUserId: admin.user.id,
        correlationId: crypto.randomUUID(),
        ipAddress: null,
        userAgent: null,
      });
      const basicEnt = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/media/entitlement',
          headers: { authorization: `Bearer ${user.sessionToken}` },
        })
      ).json();
      assert.equal(basicEnt.image.enabled, false);
      assert.equal(basicEnt.video.enabled, false);

      // PLUS: 8 images, 3 videos
      await ctx.services.voiceQuotas.changeUserSubscription(user.user.id, 'PLUS', {
        actorUserId: admin.user.id,
        correlationId: crypto.randomUUID(),
        ipAddress: null,
        userAgent: null,
      });
      const plusEnt = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/media/entitlement',
          headers: { authorization: `Bearer ${user.sessionToken}` },
        })
      ).json();
      assert.equal(plusEnt.image.enabled, true);
      assert.equal(plusEnt.image.quotaLimit, 8);
      assert.equal(plusEnt.video.enabled, true);
      assert.equal(plusEnt.video.quotaLimit, 3);

      // Without a verified engine registered, reserving on PLUS returns 501 PROVIDER_NOT_CONNECTED (never fabricates)
      const unconfPlus = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/media/generations/reserve',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { mediaType: 'IMAGE' },
      });
      assert.equal(unconfPlus.statusCode, 501);
      assert.equal(unconfPlus.json().error.code, 'PROVIDER_NOT_CONNECTED');

      // PRO: 12 images, 8 videos
      await ctx.services.voiceQuotas.changeUserSubscription(user.user.id, 'PRO', {
        actorUserId: admin.user.id,
        correlationId: crypto.randomUUID(),
        ipAddress: null,
        userAgent: null,
      });
      const proEnt = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/media/entitlement',
          headers: { authorization: `Bearer ${user.sessionToken}` },
        })
      ).json();
      assert.equal(proEnt.image.quotaLimit, 12);
      assert.equal(proEnt.video.quotaLimit, 8);
    } finally {
      await ctx.app.close();
    }
  });

  it('2. Image & Video quotas are strictly independent with independent reset periods (separate from voice window)', async () => {
    const ctx = await createMediaTestContext();
    try {
      ctx.services.providers.registerMediaAdapter(createVerifiedImageAdapter());
      ctx.services.providers.registerMediaAdapter(createVerifiedVideoAdapter());

      let nowMs = Date.parse('2026-07-01T00:00:00.000Z');
      ctx.services.mediaEntitlements.setClock(() => new Date(nowMs));

      const user = await ctx.services.auth.register(
        { email: 'media-indep@tavana.ai', password: 'StrongPassword#2026', displayName: 'Indep User' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      const admin = await ctx.services.auth.register(
        { email: 'media-indep-admin@tavana.ai', password: 'StrongPassword#2026', displayName: 'Admin' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      await ctx.store.assignRoleToUser(admin.user.id, ROLE_CODES.ADMIN);

      // Configure PLUS with independent reset periods: Image = 48h, Video = 168h (7 days) — both distinct from Voice 24h!
      const patchRes = await ctx.app.inject({
        method: 'PATCH',
        url: '/api/v1/admin/media/policies/PLUS',
        headers: { authorization: `Bearer ${admin.sessionToken}` },
        payload: {
          imageResetPeriodHours: 48,
          videoResetPeriodHours: 168,
        },
      });
      assert.equal(patchRes.statusCode, 200);

      await ctx.services.voiceQuotas.changeUserSubscription(user.user.id, 'PLUS', {
        actorUserId: admin.user.id,
        correlationId: crypto.randomUUID(),
        ipAddress: null,
        userAgent: null,
      });

      // Consume ALL 3 videos on PLUS
      for (let i = 1; i <= 3; i++) {
        const r = await ctx.app.inject({
          method: 'POST',
          url: '/api/v1/media/generations/reserve',
          headers: { authorization: `Bearer ${user.sessionToken}` },
          payload: { mediaType: 'VIDEO', idempotencyKey: `vid-res-${i}` },
        });
        assert.equal(r.statusCode, 201);
        const c = await ctx.app.inject({
          method: 'POST',
          url: `/api/v1/media/generations/${r.json().jobId}/complete`,
          headers: { authorization: `Bearer ${user.sessionToken}` },
          payload: {
            outcome: 'SUCCEEDED',
            idempotencyKey: `vid-comp-${i}`,
            providerJobId: `prov-vid-${i}`,
            providerCostMinor: '9200',
          },
        });
        assert.equal(c.statusCode, 200);
        assert.equal(c.json().consumedQuotaUnits, 1);
      }

      // Consume 1 image
      const imgR = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/media/generations/reserve',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { mediaType: 'IMAGE', idempotencyKey: 'img-res-1' },
      });
      assert.equal(imgR.statusCode, 201);
      await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/media/generations/${imgR.json().jobId}/complete`,
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: {
          outcome: 'SUCCEEDED',
          idempotencyKey: 'img-comp-1',
          providerJobId: 'prov-img-1',
          providerCostMinor: '1800',
        },
      });

      // Immediately: Video = 3 used / 0 remaining, Image = 1 used / 7 remaining (unaffected by video exhaustion!)
      const entNow = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/media/entitlement',
          headers: { authorization: `Bearer ${user.sessionToken}` },
        })
      ).json();
      assert.equal(entNow.video.usedUnits, 3);
      assert.equal(entNow.video.remainingUnits, 0);
      assert.equal(entNow.image.usedUnits, 1);
      assert.equal(entNow.image.remainingUnits, 7);

      // Advance clock by 49 hours -> Image window (48h) resets to 0 used / 8 remaining, while Video (168h) stays at 3 used / 0 remaining!
      nowMs += 49 * 3600 * 1000;
      const ent49h = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/media/entitlement',
          headers: { authorization: `Bearer ${user.sessionToken}` },
        })
      ).json();
      assert.equal(ent49h.image.usedUnits, 0);
      assert.equal(ent49h.image.remainingUnits, 8);
      assert.equal(ent49h.video.usedUnits, 3);
      assert.equal(ent49h.video.remainingUnits, 0);
    } finally {
      await ctx.app.close();
    }
  });

  it('3. Failed generations consume ZERO quota; Interrupted generations reconcile accurately (CONSUMED and RELEASED)', async () => {
    const ctx = await createMediaTestContext();
    try {
      ctx.services.providers.registerMediaAdapter(createVerifiedImageAdapter());
      ctx.services.providers.registerMediaAdapter(createVerifiedVideoAdapter());

      const user = await ctx.services.auth.register(
        { email: 'media-fail-int@tavana.ai', password: 'StrongPassword#2026', displayName: 'Reconcile User' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      const admin = await ctx.services.auth.register(
        { email: 'media-recon-admin@tavana.ai', password: 'StrongPassword#2026', displayName: 'Recon Admin' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      await ctx.store.assignRoleToUser(admin.user.id, ROLE_CODES.ADMIN);

      await ctx.services.voiceQuotas.changeUserSubscription(user.user.id, 'PLUS', {
        actorUserId: admin.user.id,
        correlationId: crypto.randomUUID(),
        ipAddress: null,
        userAgent: null,
      });

      // A) Failed generation must NOT consume quota
      const failRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/media/generations/reserve',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { mediaType: 'IMAGE', idempotencyKey: 'img-fail-res' },
      });
      assert.equal(failRes.statusCode, 201);
      const failComp = await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/media/generations/${failRes.json().jobId}/complete`,
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: {
          outcome: 'FAILED',
          idempotencyKey: 'img-fail-comp',
          failureReason: 'Upstream GPU worker OOM',
        },
      });
      assert.equal(failComp.statusCode, 200);
      assert.equal(failComp.json().status, 'FAILED');
      assert.equal(failComp.json().consumedQuotaUnits, 0);

      let ent = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/media/entitlement',
          headers: { authorization: `Bearer ${user.sessionToken}` },
        })
      ).json();
      assert.equal(ent.image.usedUnits, 0);
      assert.equal(ent.image.remainingUnits, 8);

      // B) Two interrupted video generations -> enter INTERRUPTED_PENDING_RECONCILIATION
      const int1Res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/media/generations/reserve',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { mediaType: 'VIDEO', idempotencyKey: 'vid-int-1' },
      });
      const int2Res = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/media/generations/reserve',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { mediaType: 'VIDEO', idempotencyKey: 'vid-int-2' },
      });
      const job1Id = int1Res.json().jobId as string;
      const job2Id = int2Res.json().jobId as string;

      await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/media/generations/${job1Id}/complete`,
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { outcome: 'INTERRUPTED', idempotencyKey: 'vid-int-comp-1', failureReason: 'Network drop' },
      });
      await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/media/generations/${job2Id}/complete`,
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { outcome: 'INTERRUPTED', idempotencyKey: 'vid-int-comp-2', failureReason: 'Worker timeout' },
      });

      // Both hold pending reconciliation slots safely (remaining = 3 - 2 = 1)
      ent = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/media/entitlement',
          headers: { authorization: `Bearer ${user.sessionToken}` },
        })
      ).json();
      assert.equal(ent.video.pendingReconciliationUnits, 2);
      assert.equal(ent.video.remainingUnits, 1);

      // Admin sees both in pending reconciliations
      const pendingList = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/admin/media/reconciliations',
        headers: { authorization: `Bearer ${admin.sessionToken}` },
      });
      assert.equal(pendingList.statusCode, 200);
      assert.equal(pendingList.json().pending.length, 2);

      // Reconcile job1 as CONSUMED (provider did deliver output & charged 11,400)
      const rec1 = await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/admin/media/jobs/${job1Id}/reconcile`,
        headers: { authorization: `Bearer ${admin.sessionToken}` },
        payload: {
          decision: 'CONSUMED',
          providerJobId: 'prov-vid-confirmed-1',
          providerCostMinor: '11400',
          notes: 'Verified completed render artifact on upstream provider.',
        },
      });
      assert.equal(rec1.statusCode, 200);
      assert.equal(rec1.json().status, 'RECONCILED_CONSUMED');
      assert.equal(rec1.json().consumedQuotaUnits, 1);

      // Reconcile job2 as RELEASED (provider confirmed aborted, 0 charge)
      const rec2 = await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/admin/media/jobs/${job2Id}/reconcile`,
        headers: { authorization: `Bearer ${admin.sessionToken}` },
        payload: {
          decision: 'RELEASED',
          notes: 'Provider confirmed render never started; quota released.',
        },
      });
      assert.equal(rec2.statusCode, 200);
      assert.equal(rec2.json().status, 'RECONCILED_RELEASED');
      assert.equal(rec2.json().consumedQuotaUnits, 0);

      // Final entitlement: 1 video consumed, 0 pending, 2 remaining!
      ent = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/media/entitlement',
          headers: { authorization: `Bearer ${user.sessionToken}` },
        })
      ).json();
      assert.equal(ent.video.usedUnits, 1);
      assert.equal(ent.video.pendingReconciliationUnits, 0);
      assert.equal(ent.video.remainingUnits, 2);
    } finally {
      await ctx.app.close();
    }
  });

  it('4. Atomic concurrency prevents bypassing quotas on simultaneous requests', async () => {
    const ctx = await createMediaTestContext();
    try {
      ctx.services.providers.registerMediaAdapter(createVerifiedVideoAdapter());

      const user = await ctx.services.auth.register(
        { email: 'media-conc@tavana.ai', password: 'StrongPassword#2026', displayName: 'Conc Media' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      const admin = await ctx.services.auth.register(
        { email: 'media-conc-admin@tavana.ai', password: 'StrongPassword#2026', displayName: 'Admin' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      await ctx.store.assignRoleToUser(admin.user.id, ROLE_CODES.ADMIN);

      // PLUS has 3 included video units; fire 6 concurrent requests with allowPaidOverage: false
      await ctx.services.voiceQuotas.changeUserSubscription(user.user.id, 'PLUS', {
        actorUserId: admin.user.id,
        correlationId: crypto.randomUUID(),
        ipAddress: null,
        userAgent: null,
      });

      const results = await Promise.all(
        [1, 2, 3, 4, 5, 6].map((idx) =>
          ctx.app.inject({
            method: 'POST',
            url: '/api/v1/media/generations/reserve',
            headers: { authorization: `Bearer ${user.sessionToken}` },
            payload: {
              mediaType: 'VIDEO',
              allowPaidOverage: false,
              idempotencyKey: `conc-vid-${idx}`,
            },
          }),
        ),
      );

      const ok = results.filter((r) => r.statusCode === 201);
      const denied = results.filter((r) => r.statusCode === 403);
      assert.equal(ok.length, 3);
      assert.equal(denied.length, 3);
      for (const r of denied) {
        assert.equal(r.json().error.code, 'MEDIA_QUOTA_EXCEEDED');
      }

      const ent = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/v1/media/entitlement',
          headers: { authorization: `Bearer ${user.sessionToken}` },
        })
      ).json();
      assert.equal(ent.video.reservedUnits, 3);
      assert.equal(ent.video.remainingUnits, 0);
    } finally {
      await ctx.app.close();
    }
  });

  it('5. Paid additional generations use existing Wallet & double-entry Ledger (failed overage releases hold)', async () => {
    const ctx = await createMediaTestContext();
    try {
      ctx.services.providers.registerMediaAdapter(createVerifiedImageAdapter());

      const user = await ctx.services.auth.register(
        { email: 'media-overage@tavana.ai', password: 'StrongPassword#2026', displayName: 'Paid Media' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      const admin = await ctx.services.auth.register(
        { email: 'media-overage-admin@tavana.ai', password: 'StrongPassword#2026', displayName: 'Admin' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      await ctx.store.assignRoleToUser(admin.user.id, ROLE_CODES.ADMIN);

      // Enable FREE tier with 1 included image + paid overage at 8,000 Toman via admin API
      const enableFree = await ctx.app.inject({
        method: 'PATCH',
        url: '/api/v1/admin/media/policies/FREE',
        headers: { authorization: `Bearer ${admin.sessionToken}` },
        payload: {
          imageEnabled: true,
          imageQuotaLimit: 1,
          imageAllowPaidOverage: true,
          imageOveragePriceMinor: '8000',
        },
      });
      assert.equal(enableFree.statusCode, 200);

      // Top up existing user wallet with 20,000 Toman
      const wallet = await ctx.store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
      assert.ok(wallet);
      await ctx.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 20_000n,
          idempotencyKey: 'media-ov-topup',
          referenceType: 'ADMIN_TOPUP',
          referenceId: 'media-ov-ref-1',
          reason: 'Wallet funding for extra images',
        },
        { actorUserId: admin.user.id, correlationId: crypto.randomUUID(), ipAddress: null, userAgent: null },
      );

      // 1st image uses included quota (0 Toman debited)
      const r1 = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/media/generations/reserve',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { mediaType: 'IMAGE', allowPaidOverage: true, idempotencyKey: 'ov-img-1' },
      });
      assert.equal(r1.statusCode, 201);
      assert.equal(r1.json().isPaidOverage, false);
      assert.equal(r1.json().reservedOverageMinor, '0');
      await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/media/generations/${r1.json().jobId}/complete`,
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { outcome: 'SUCCEEDED', idempotencyKey: 'ov-img-comp-1' },
      });

      // 2nd image uses paid wallet overage (8,000 held -> settled on SUCCEEDED)
      const r2 = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/media/generations/reserve',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { mediaType: 'IMAGE', allowPaidOverage: true, idempotencyKey: 'ov-img-2' },
      });
      assert.equal(r2.statusCode, 201);
      assert.equal(r2.json().isPaidOverage, true);
      assert.equal(r2.json().reservedOverageMinor, '8000');

      const c2 = await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/media/generations/${r2.json().jobId}/complete`,
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: {
          outcome: 'SUCCEEDED',
          idempotencyKey: 'ov-img-comp-2',
          providerJobId: 'prov-ov-2',
          providerCostMinor: '2200',
        },
      });
      assert.equal(c2.statusCode, 200);
      assert.equal(c2.json().billedOverageMinor, '8000');

      // 3rd image uses paid wallet overage (8,000 held -> FAILED must release full 8,000 hold!)
      const r3 = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/media/generations/reserve',
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: { mediaType: 'IMAGE', allowPaidOverage: true, idempotencyKey: 'ov-img-3' },
      });
      assert.equal(r3.statusCode, 201);
      const c3 = await ctx.app.inject({
        method: 'POST',
        url: `/api/v1/media/generations/${r3.json().jobId}/complete`,
        headers: { authorization: `Bearer ${user.sessionToken}` },
        payload: {
          outcome: 'FAILED',
          idempotencyKey: 'ov-img-comp-3',
          failureReason: 'Content safety reject before render',
        },
      });
      assert.equal(c3.statusCode, 200);
      assert.equal(c3.json().billedOverageMinor, '0');

      // Final wallet balance: 20,000 - 8,000 = 12,000; reserved = 0; double-entry ledger balanced
      const finalWallet = await ctx.store.findWalletByUserId(user.user.id, 'IRR_TOMAN');
      assert.equal(finalWallet?.availableMinor, 12_000n);
      assert.equal(finalWallet?.reservedMinor, 0n);

      const recon = await ctx.services.ledger.generateReconciliationReport();
      assert.equal(recon.isBalanced, true);
    } finally {
      await ctx.app.close();
    }
  });

  it('6. Immutable Subscription Purchase History & Entitlement Snapshots survive later policy edits + Admin RBAC', async () => {
    const ctx = await createMediaTestContext();
    try {
      const user = await ctx.services.auth.register(
        { email: 'media-history@tavana.ai', password: 'StrongPassword#2026', displayName: 'History User' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      const admin = await ctx.services.auth.register(
        { email: 'media-history-admin@tavana.ai', password: 'StrongPassword#2026', displayName: 'Admin' },
        { correlationId: crypto.randomUUID(), ipAddress: '127.0.0.1', userAgent: 'test' },
      );
      await ctx.store.assignRoleToUser(admin.user.id, ROLE_CODES.ADMIN);

      // Regular user denied admin media routes
      const denied = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/admin/media/policies',
        headers: { authorization: `Bearer ${user.sessionToken}` },
      });
      assert.equal(denied.statusCode, 403);

      // Upgrade user to PLUS (captures 8 images / 3 videos / 180m voice + 350,000 purchase amount)
      const up1 = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/users/${user.user.id}/subscription`,
        headers: { authorization: `Bearer ${admin.sessionToken}` },
        payload: {
          tierCode: 'PLUS',
          reason: 'Monthly PLUS subscription purchase',
          purchaseAmountMinor: '350000',
        },
      });
      assert.equal(up1.statusCode, 200);

      // Admin later modifies PLUS policy to 15 images / 5 videos
      await ctx.app.inject({
        method: 'PATCH',
        url: '/api/v1/admin/media/policies/PLUS',
        headers: { authorization: `Bearer ${admin.sessionToken}` },
        payload: { imageQuotaLimit: 15, videoQuotaLimit: 5 },
      });

      // Upgrade user to PRO (captures 12 images / 8 videos / 900m voice + 980,000 purchase amount)
      const up2 = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/v1/admin/users/${user.user.id}/subscription`,
        headers: { authorization: `Bearer ${admin.sessionToken}` },
        payload: {
          tierCode: 'PRO',
          reason: 'Upgrade to PRO tier',
          purchaseAmountMinor: '980000',
        },
      });
      assert.equal(up2.statusCode, 200);

      // Fetch subscription history: must contain 3 immutable snapshots (PRO, PLUS, initial FREE)
      const histRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/v1/subscriptions/history',
        headers: { authorization: `Bearer ${user.sessionToken}` },
      });
      assert.equal(histRes.statusCode, 200);
      const snapshots = histRes.json().snapshots as Array<{
        tierCode: string;
        previousTierCode: string | null;
        purchaseAmountMinor: string;
        imageQuotaLimit: number;
        videoQuotaLimit: number;
        voiceIncludedSeconds: number;
      }>;
      assert.equal(snapshots.length, 3);

      // Verify historical PLUS snapshot STILL preserves the original 8/3 limits even after admin changed PLUS to 15/5!
      const plusSnap = snapshots.find((s) => s.tierCode === 'PLUS');
      assert.ok(plusSnap);
      assert.equal(plusSnap.previousTierCode, 'FREE');
      assert.equal(plusSnap.purchaseAmountMinor, '350000');
      assert.equal(plusSnap.imageQuotaLimit, 8);
      assert.equal(plusSnap.videoQuotaLimit, 3);
      assert.equal(plusSnap.voiceIncludedSeconds, 180 * 60);

      const proSnap = snapshots.find((s) => s.tierCode === 'PRO');
      assert.ok(proSnap);
      assert.equal(proSnap.previousTierCode, 'PLUS');
      assert.equal(proSnap.purchaseAmountMinor, '980000');
      assert.equal(proSnap.imageQuotaLimit, 12);
      assert.equal(proSnap.videoQuotaLimit, 8);
      assert.equal(proSnap.voiceIncludedSeconds, 900 * 60);

      const freeSnap = snapshots.find((s) => s.tierCode === 'FREE');
      assert.ok(freeSnap);
      assert.equal(freeSnap.previousTierCode, null);
      assert.equal(freeSnap.imageQuotaLimit, 0);
      assert.equal(freeSnap.videoQuotaLimit, 0);
    } finally {
      await ctx.app.close();
    }
  });
});
