import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    BACKEND_STORAGE_DRIVER: 'memory',
    SESSION_SECRET: 'ai-marketplace-test-secret-min-32!!',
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

test('Script 23: Domestic & Global AI Ecosystem Marketplace: overview, registry classifications, developer submissions, capability routing', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app } = container;

  try {
    const user = await registerUser(app, 'market-dev@example.com', 'Marketplace Dev');

    // 1. Overview & Registry
    const ovRes = await app.inject({
      method: 'GET',
      url: '/api/v1/ai-marketplace/overview',
    });
    assert.equal(ovRes.statusCode, 200);
    const ov = JSON.parse(ovRes.body);
    assert.equal(ov.providers.length >= 3, true);
    assert.ok(ov.providers.some((p: any) => p.classification === 'ORIGINAL_DOMESTIC'));
    assert.ok(ov.providers.some((p: any) => p.classification === 'INTERNATIONAL_COMMERCIAL'));

    // 2. Developer Model Submission
    const subRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai-marketplace/providers/submit',
      headers: { authorization: `Bearer ${user.token}` },
      payload: {
        providerName: 'Tehran Neural Lab',
        modelName: 'Persian-Embed-v2',
        website: 'https://tehranneural.ir',
        capabilities: ['embedding', 'semantic_search'],
        description: 'High-performance Persian embedding model optimized for local enterprise search.',
      },
    });
    assert.equal(subRes.statusCode, 201);
    const subBody = JSON.parse(subRes.body);
    assert.equal(subBody.submission.status, 'PENDING_REVIEW');
    assert.equal(subBody.submission.providerName, 'Tehran Neural Lab');

    // List submissions
    const listSub = await app.inject({
      method: 'GET',
      url: '/api/v1/ai-marketplace/providers/submissions',
      headers: { authorization: `Bearer ${user.token}` },
    });
    assert.equal(listSub.statusCode, 200);
    assert.equal(JSON.parse(listSub.body).count, 1);

    // 3. Capability Routing Simulation
    const routeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/ai-marketplace/route',
      payload: { capability: 'speech_to_text', preferredOrigin: 'DOMESTIC' },
    });
    assert.equal(routeRes.statusCode, 200);
    const routeBody = JSON.parse(routeRes.body);
    assert.equal(routeBody.selectedProvider, 'KokabTak AI');
    assert.equal(routeBody.isDomestic, true);
  } finally {
    await app.close();
  }
});
