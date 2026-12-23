import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import { InMemoryTransactionalStore } from '../src/modules/database/memory-store.js';
import { ROLE_CODES } from '../src/modules/database/seeds.js';
import {
  buildNetworkProfiles,
  STATS_NOT_PUBLISHED_FA,
} from '../src/modules/iranian-ai-hub/network.js';
import { IranianAiHubService } from '../src/modules/iranian-ai-hub/service.js';
import { ProviderRegistry, type ProviderAdapter } from '../src/modules/providers/contracts.js';

function makeTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: '',
    SESSION_SECRET: 'network-test-secret-0123456789abcdef',
    APP_URL: 'http://localhost:3000',
  });
}

test('Iranian AI Network: profiles keep strict honesty and never fabricate stats or partner claims', () => {
  const hub = new IranianAiHubService();
  const { profiles, summary } = hub.listNetworkProfiles();

  assert.ok(profiles.length >= 10, 'Expected verified Iranian and global profiles');
  assert.ok(summary.iranianCount >= 8, 'Expected verified Iranian organizations');
  assert.ok(summary.globalCount >= 2, 'Expected global bridge profiles');

  // Verify zero fabricated live-test or official-partner claims without real verification
  assert.equal(summary.liveTestedCount, 0);
  assert.equal(summary.officialPartnersCount, 0);
  for (const p of profiles) {
    assert.notEqual(p.connectionStatus, 'LIVE_TESTED');
    assert.equal(p.officialPartnerApproved, false);
    assert.equal(p.statsNoticeFa, STATS_NOT_PUBLISHED_FA);
    assert.ok(p.sourceUrls.length >= 1, `Profile ${p.slug} must list sourceUrls`);
    for (const stat of p.stats) {
      assert.equal(stat.value, null, `Profile ${p.slug} must not invent unverified stats`);
    }
  }
});

test('Iranian AI Network: dynamic ProviderRegistry alignment reflects adapter readiness without false LIVE_TESTED', () => {
  const registry = new ProviderRegistry();
  const fakeAdapter = {
    providerCode: 'nabeghe',
    displayName: 'Nabeghe',
    isConfigured: () => true,
  } as unknown as ProviderAdapter;
  registry.register(fakeAdapter);

  const profiles = buildNetworkProfiles(registry);
  const nabeghe = profiles.find((p) => p.slug === 'nabeghe-api');
  assert.ok(nabeghe);
  assert.equal(nabeghe.runtimeConfigured, true);
  assert.equal(nabeghe.connectionStatus, 'TECHNICALLY_CONNECTED');
  assert.notEqual(nabeghe.connectionStatus, 'LIVE_TESTED');
  assert.equal(nabeghe.officialPartnerApproved, false);
});

test('Iranian AI Network: verbatim official Solidarity Manifesto and both Charters are intact', async () => {
  const store = new InMemoryTransactionalStore();
  const backend = await buildBackendApp({ config: makeTestConfig(), store, seedDefaults: true });
  try {
    const res = await backend.app.inject({
      method: 'GET',
      url: '/api/v1/iranian-ai-hub/manifesto',
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.manifesto.sloganFa, 'هوش مصنوعی برای همه جهان و همگان');
    assert.ok(body.manifesto.contentFa.includes('اقیانوس‌های پهناور و کهکشان‌های ناشناخته‌ای'));
    assert.ok(body.manifesto.contentFa.includes('هیچ تیمی مجبور نیست برای رشد خود، مانع رشد دیگری شود.'));
    assert.ok(!body.manifesto.contentFa.includes('ر۸شد'), 'Typo digit should be cleanly normalized');
    assert.equal(body.manifesto.charters.length, 2);
    assert.equal(body.manifesto.charters[0].titleFa, 'منشور دوستی، احترام و هم‌افزایی AIinALL');
    assert.equal(body.manifesto.charters[1].titleFa, 'منشور خدمت و هم‌افزایی AIinALL');
  } finally {
    await backend.app.close();
  }
});

test('Iranian AI Network: filters, URL validation, secret rejection, user isolation, and admin moderation RBAC', async () => {
  const store = new InMemoryTransactionalStore();
  const backend = await buildBackendApp({ config: makeTestConfig(), store, seedDefaults: true });
  try {
    // Public directory filtering
    const irRes = await backend.app.inject({
      method: 'GET',
      url: '/api/v1/iranian-ai-hub/network?country=IRAN&actorType=API_PROVIDER_AGGREGATOR',
    });
    assert.equal(irRes.statusCode, 200);
    const irJson = irRes.json();
    assert.ok(irJson.count >= 4, 'Expected Nabeghe, GapGPT, AvalAI, DeepFA');
    assert.ok(irJson.profiles.every((p: { country: string; actorType: string }) => p.country === 'IRAN' && p.actorType === 'API_PROVIDER_AGGREGATOR'));

    // Single profile dossier
    const detailRes = await backend.app.inject({
      method: 'GET',
      url: '/api/v1/iranian-ai-hub/network/ivira',
    });
    assert.equal(detailRes.statusCode, 200);
    assert.equal(detailRes.json().profile.slug, 'ivira');

    // Unauthenticated request submission rejected
    const unauthRes = await backend.app.inject({
      method: 'POST',
      url: '/api/v1/iranian-ai-hub/network/requests',
      payload: {},
    });
    assert.equal(unauthRes.statusCode, 401);

    // Register normal user A, user B, and admin user
    const regA = await backend.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'network-user-a@example.com',
        password: 'StrongPassword!123',
        displayName: 'User A',
      },
    });
    assert.equal(regA.statusCode, 201);
    const tokenA = regA.json().sessionToken as string;

    const regB = await backend.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'network-user-b@example.com',
        password: 'StrongPassword!123',
        displayName: 'User B',
      },
    });
    assert.equal(regB.statusCode, 201);
    const tokenB = regB.json().sessionToken as string;

    const regAdmin = await backend.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'network-admin@example.com',
        password: 'StrongPassword!123',
        displayName: 'Admin User',
      },
    });
    assert.equal(regAdmin.statusCode, 201);
    const adminUserId = regAdmin.json().user.id as string;
    const tokenAdmin = regAdmin.json().sessionToken as string;
    await store.assignRoleToUser(adminUserId, ROLE_CODES.ADMIN);

    // Reject dangerous javascript: URL
    const badUrlRes = await backend.app.inject({
      method: 'POST',
      url: '/api/v1/iranian-ai-hub/network/requests',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        requestType: 'PLATFORM_INTRODUCTION',
        organizationName: 'Bad Site',
        contactName: 'Test',
        contactEmailOrHandle: 'test@example.com',
        officialWebsite: 'javascript:alert(1)',
        actorType: 'STARTUP_INNOVATOR',
        country: 'IRAN',
        summary: 'Trying an invalid script URL for negative test.',
      },
    });
    assert.equal(badUrlRes.statusCode, 400);

    // Reject accidental secret paste inside summary
    const secretRes = await backend.app.inject({
      method: 'POST',
      url: '/api/v1/iranian-ai-hub/network/requests',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        requestType: 'TECHNICAL_CONNECTION',
        organizationName: 'Secret Leak Org',
        contactName: 'Test',
        contactEmailOrHandle: 'test@example.com',
        officialWebsite: 'https://example.ir',
        actorType: 'API_PROVIDER_AGGREGATOR',
        country: 'IRAN',
        summary: 'Here is our API key sk-1234567890abcdefghijklmnop for testing.',
      },
    });
    assert.equal(secretRes.statusCode, 400);
    assert.equal(secretRes.json().error.code, 'VALIDATION_ERROR');
    assert.match(String(secretRes.json().error.message), /API keys/i);

    // Valid submission defaults to PENDING_REVIEW and does NOT alter public directory
    const submitRes = await backend.app.inject({
      method: 'POST',
      url: '/api/v1/iranian-ai-hub/network/requests',
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: {
        requestType: 'MODEL_OR_API_INTRODUCTION',
        organizationName: 'Persian Research Lab Example',
        contactName: 'Dr. Test',
        contactEmailOrHandle: 'contact@example.ir',
        officialWebsite: 'https://example.ir',
        apiDocsUrl: 'https://docs.example.ir',
        actorType: 'RESEARCH_ACADEMIC_TEAM',
        country: 'IRAN',
        summary: 'Introducing a verified open-weight Persian NLP model for review.',
      },
    });
    assert.equal(submitRes.statusCode, 201);
    const createdReq = submitRes.json().request;
    assert.equal(createdReq.moderationStatus, 'PENDING_REVIEW');

    const publicAfter = await backend.app.inject({
      method: 'GET',
      url: '/api/v1/iranian-ai-hub/network?search=Persian%20Research%20Lab%20Example',
    });
    assert.equal(publicAfter.json().count, 0, 'Unreviewed submission must not appear in public directory');

    // User isolation: user B cannot see user A's submission
    const mineB = await backend.app.inject({
      method: 'GET',
      url: '/api/v1/iranian-ai-hub/network/requests/mine',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(mineB.statusCode, 200);
    assert.equal(mineB.json().count, 0);

    // Non-admin blocked from admin moderation routes
    const forbidList = await backend.app.inject({
      method: 'GET',
      url: '/api/v1/iranian-ai-hub/network/admin/requests',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(forbidList.statusCode, 403);

    const forbidReview = await backend.app.inject({
      method: 'PATCH',
      url: `/api/v1/iranian-ai-hub/network/admin/requests/${createdReq.id}`,
      headers: { Authorization: `Bearer ${tokenA}` },
      payload: { moderationStatus: 'APPROVED_VERIFIED' },
    });
    assert.equal(forbidReview.statusCode, 403);

    // Admin can list and approve/verify submission
    const adminList = await backend.app.inject({
      method: 'GET',
      url: '/api/v1/iranian-ai-hub/network/admin/requests?status=PENDING_REVIEW',
      headers: { Authorization: `Bearer ${tokenAdmin}` },
    });
    assert.equal(adminList.statusCode, 200);
    assert.equal(adminList.json().count, 1);

    const adminPatch = await backend.app.inject({
      method: 'PATCH',
      url: `/api/v1/iranian-ai-hub/network/admin/requests/${createdReq.id}`,
      headers: { Authorization: `Bearer ${tokenAdmin}` },
      payload: {
        moderationStatus: 'APPROVED_VERIFIED',
        adminReviewNote: 'Official website and docs reviewed.',
      },
    });
    assert.equal(adminPatch.statusCode, 200);
    assert.equal(adminPatch.json().request.moderationStatus, 'APPROVED_VERIFIED');
    assert.equal(adminPatch.json().request.reviewedByUserId, adminUserId);
  } finally {
    await backend.app.close();
  }
});
