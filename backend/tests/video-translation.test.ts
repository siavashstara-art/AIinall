import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import type { ProviderAdapter } from '../src/modules/providers/contracts.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    BACKEND_STORAGE_DRIVER: 'memory',
    SESSION_SECRET: 'video-translation-test-secret-min-32!!',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    GEMINI_ENABLED: 'false',
    OPENROUTER_ENABLED: 'false',
    NABEGHE_ENABLED: 'false',
    TELEGRAM_ENABLED: 'false',
  });
}

function createFakeTranslationAdapter(): ProviderAdapter {
  return {
    providerCode: 'test-translator',
    displayName: 'Test Translator Adapter',
    enabled: true,
    ready: true,
    defaultModel: 'test-translate-model',
    supportsVision: false,
    supportsStreaming: false,
    supportedModelMap: { 'test-translate-model': 'test-translate-model' },
    listSupportedModels: () => ['test-translate-model'],
    supportsModel: (m) => m === 'test-translate-model',
    async chatComplete() {
      return {
        providerRequestId: 'req_test_translate_1',
        providerRequestIdReported: 'req_test_translate_1',
        upstreamModelId: 'test-translate-model',
        outputText: 'Artificial intelligence is the future of technology.',
        finishReason: 'stop',
        usage: {
          inputTokens: 12,
          outputTokens: 9,
          totalTokens: 21,
          meteringStatus: 'EXACT',
        },
        ttftMs: 5,
        totalLatencyMs: 12,
      };
    },
    async *chatStream() {
      yield { eventType: 'completed', finishReason: 'stop', providerRequestId: 'req_test_translate_1' };
    },
    async healthCheck() {
      return {
        providerCode: 'test-translator',
        status: 'HEALTHY',
        checkedAt: new Date().toISOString(),
        latencyMs: 12,
        message: 'Healthy test adapter',
      };
    },
  };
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

test('Script 24: Bilingual AI Video Translation & Subtitle Studio: offline honesty, provider execution, quotas, SRT/VTT editing', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store, services } = container;

  try {
    const free = await registerUser(app, 'vid-free@example.com', 'Video Free');
    const plus = await registerUser(app, 'vid-plus@example.com', 'Video Plus');
    const pro = await registerUser(app, 'vid-pro@example.com', 'Video Pro');

    await setTier(store, plus.userId, 'PLUS');
    await setTier(store, pro.userId, 'PRO');

    // 1. Overview & Quotas
    const ovRes = await app.inject({
      method: 'GET',
      url: '/api/v1/video-translation/overview',
    });
    assert.equal(ovRes.statusCode, 200);
    const ov = JSON.parse(ovRes.body);
    assert.equal(ov.quotas.plusMonthlyMinutes, 120);
    assert.equal(ov.quotas.proMonthlyMinutes, 300);
    assert.equal(ov.mediaEngineConnected, false);

    // 2. Free User Quota Rejection
    const freeJob = await app.inject({
      method: 'POST',
      url: '/api/v1/video-translation/jobs',
      headers: { authorization: `Bearer ${free.token}` },
      payload: { mediaTitle: 'Free Test Video', mediaDurationMinutes: 10, direction: 'FA_TO_EN' },
    });
    assert.equal(freeJob.statusCode, 403);

    // 3. Offline honesty: when no provider is configured, job is QUEUED (not COMPLETED) and quota is NOT deducted
    const offlineJob = await app.inject({
      method: 'POST',
      url: '/api/v1/video-translation/jobs',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: {
        mediaTitle: 'Offline Lecture',
        mediaDurationMinutes: 15,
        direction: 'FA_TO_EN',
        sourceTextSample: 'هوش مصنوعی آینده فناوری است.',
      },
    });
    assert.equal(offlineJob.statusCode, 201);
    const offBody = JSON.parse(offlineJob.body);
    assert.equal(offBody.job.status, 'QUEUED');
    assert.equal(offBody.job.providerStatus, 'SIMULATED_OFFLINE');
    assert.equal(offBody.job.translatedTranscript, '');

    const ovOffline = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/video-translation/overview',
          headers: { authorization: `Bearer ${plus.token}` },
        })
      ).body,
    );
    assert.equal(ovOffline.quotas.usedMinutes, 0);

    // 4. Register test adapter -> real adapter execution completes job, generates SRT/VTT, tracks usage, deducts quota
    services.providers.register(createFakeTranslationAdapter());

    const liveJob = await app.inject({
      method: 'POST',
      url: '/api/v1/video-translation/jobs',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: {
        mediaTitle: 'Tech Lecture',
        mediaDurationMinutes: 15,
        direction: 'FA_TO_EN',
        sourceTextSample: 'هوش مصنوعی آینده فناوری است.',
      },
    });
    assert.equal(liveJob.statusCode, 201);
    const jBody = JSON.parse(liveJob.body);
    const jobId = jBody.job.id;
    assert.equal(jBody.job.status, 'COMPLETED');
    assert.equal(jBody.job.providerStatus, 'LIVE');
    assert.equal(jBody.job.usage.totalTokens, 21);
    assert.ok(jBody.job.srtContent.includes('Artificial intelligence is the future'));
    assert.ok(jBody.job.vttContent.startsWith('WEBVTT'));

    const ovPlus = JSON.parse(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/video-translation/overview',
          headers: { authorization: `Bearer ${plus.token}` },
        })
      ).body,
    );
    assert.equal(ovPlus.quotas.usedMinutes, 15);
    assert.equal(ovPlus.quotas.remainingMinutes, 105);

    // 5. Subtitle Editing persists to DataStore
    const editRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/video-translation/jobs/${jobId}/subtitles`,
      headers: { authorization: `Bearer ${plus.token}` },
      payload: {
        segments: [
          {
            index: 1,
            startTime: '00:00:01,000',
            endTime: '00:00:06,000',
            originalText: 'هوش مصنوعی آینده فناوری است.',
            translatedText: 'Artificial intelligence is the future of technology (Edited).',
          },
        ],
      },
    });
    assert.equal(editRes.statusCode, 200);
    const editedBody = JSON.parse(editRes.body);
    assert.ok(editedBody.job.srtContent.includes('(Edited)'));

    // 6. Pro user without sample stays QUEUED (no fake media transcription)
    const proJob = await app.inject({
      method: 'POST',
      url: '/api/v1/video-translation/jobs',
      headers: { authorization: `Bearer ${pro.token}` },
      payload: { mediaTitle: 'Pro Cinematic Masterclass', mediaDurationMinutes: 60, direction: 'EN_TO_FA' },
    });
    assert.equal(proJob.statusCode, 201);
    const proBody = JSON.parse(proJob.body);
    assert.equal(proBody.job.status, 'QUEUED');
    assert.equal(proBody.job.mediaEngineConnected, false);
  } finally {
    await app.close();
  }
});
