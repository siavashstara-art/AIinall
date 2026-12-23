import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    BACKEND_STORAGE_DRIVER: 'memory',
    SESSION_SECRET: 'music-studio-test-secret-min-32!!',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    GEMINI_ENABLED: 'false',
    OPENROUTER_ENABLED: 'false',
    NABEGHE_ENABLED: 'false',
    TELEGRAM_ENABLED: 'false',
  });
}

async function registerUser(app: any, email: string, displayName: string, locale: 'fa' | 'en' = 'fa') {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, password: 'StrongPassword#2026', displayName, locale },
  });
  assert.equal(res.statusCode, 201, res.body);
  const body = JSON.parse(res.body);
  return { userId: body.user.id as string, token: body.sessionToken as string };
}

async function setTier(store: any, userId: string, tierCode: 'FREE' | 'PLUS' | 'PRO') {
  await store.upsertUserSubscription({
    userId,
    tierCode,
    effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
    updatedByUserId: null,
  });
}

test('Script 22: Pro Music Creation Studio: overview, provider registry, plus vocal separation, pro music generation', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store } = container;

  try {
    const free = await registerUser(app, 'mus-free@example.com', 'Music Free');
    const plus = await registerUser(app, 'mus-plus@example.com', 'Music Plus');
    const pro = await registerUser(app, 'mus-pro@example.com', 'Music Pro');

    await setTier(store, plus.userId, 'PLUS');
    await setTier(store, pro.userId, 'PRO');

    // 1. Overview & Provider Strategy Registry
    const ovRes = await app.inject({
      method: 'GET',
      url: '/api/v1/music-studio/overview',
    });
    assert.equal(ovRes.statusCode, 200);
    const ov = JSON.parse(ovRes.body);
    assert.equal(ov.providerRegistry.length >= 3, true);
    assert.ok(ov.providerRegistry.some((p: any) => p.apiAvailability === 'OPEN_SOURCE_SELF_HOST'));

    // 2. Plus Tier Vocal Separation
    const plusSep = await app.inject({
      method: 'POST',
      url: '/api/v1/music-studio/separation',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { audioTitle: 'Persian Acoustic Song', separationMode: 'VOCAL_REMOVAL' },
    });
    assert.equal(plusSep.statusCode, 201);
    const sepBody = JSON.parse(plusSep.body);
    assert.equal(sepBody.separation.status, 'QUEUED');
    assert.equal(sepBody.separation.providerAvailable, false);
    assert.equal(sepBody.separation.extractedStemUrl, null);
    assert.ok(sepBody.separation.errorReason);

    // 3. Pro Tier Music Generation Job Rejection for Plus/Free
    const plusJob = await app.inject({
      method: 'POST',
      url: '/api/v1/music-studio/jobs',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { projectTitle: 'Cinematic Theme', genre: 'CINEMATIC', mood: 'Epic', tempoBpm: 130 },
    });
    assert.equal(plusJob.statusCode, 403); // Pro only

    // 4. Pro Tier Music Generation Job Queued Honestly (No Fabricated Audio URL)
    const proJob = await app.inject({
      method: 'POST',
      url: '/api/v1/music-studio/jobs',
      headers: { authorization: `Bearer ${pro.token}` },
      payload: {
        projectTitle: 'Tehran Night Symphony',
        genre: 'ELECTRONIC',
        mood: 'Atmospheric',
        tempoBpm: 124,
        lyrics: 'در کوچه‌های پر از ستاره تهران...',
      },
    });
    assert.equal(proJob.statusCode, 201);
    const jBody = JSON.parse(proJob.body);
    assert.equal(jBody.job.status, 'QUEUED');
    assert.equal(jBody.job.providerAvailable, false);
    assert.equal(jBody.job.audioUrl, null);
    assert.equal(jBody.job.licensingSummary.userLyricsOwnership, true);
    assert.equal(jBody.job.licensingSummary.commercialExportAllowed, false);
  } finally {
    await app.close();
  }
});
