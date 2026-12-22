import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    BACKEND_STORAGE_DRIVER: 'memory',
    SESSION_SECRET: 'creative-council-test-secret-min-32!!',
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

test('Script 21: Creative, Research & Storytelling Council: overview, roles, projects, production, deletion', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store } = container;

  try {
    const free = await registerUser(app, 'cre-free@example.com', 'Creative Free');
    const plus = await registerUser(app, 'cre-plus@example.com', 'Creative Plus');
    const pro = await registerUser(app, 'cre-pro@example.com', 'Creative Pro');

    await setTier(store, plus.userId, 'PLUS');
    await setTier(store, pro.userId, 'PRO');

    // 1. Overview
    const ovRes = await app.inject({
      method: 'GET',
      url: '/api/v1/creative-council/overview',
    });
    assert.equal(ovRes.statusCode, 200);
    const ov = JSON.parse(ovRes.body);
    assert.equal(ov.roles.length, 3);
    assert.ok(ov.roles.some((r: any) => r.code === 'gemini'));
    assert.ok(ov.roles.some((r: any) => r.code === 'claude'));
    assert.ok(ov.roles.some((r: any) => r.code === 'chatgpt'));

    // 2. Free User Rejection
    const freeProj = await app.inject({
      method: 'POST',
      url: '/api/v1/creative-council/projects',
      headers: { authorization: `Bearer ${free.token}` },
      payload: { projectTitle: 'Novel', domain: 'STORYTELLING', brief: 'A sci-fi novel' },
    });
    assert.equal(freeProj.statusCode, 403);

    // 3. Plus User Project Creation & Gemini/Claude Production
    const plusProj = await app.inject({
      method: 'POST',
      url: '/api/v1/creative-council/projects',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { projectTitle: 'Historical Document', domain: 'HISTORICAL', brief: 'Research on Persian silk road', tierRequired: 'PLUS' },
    });
    assert.equal(plusProj.statusCode, 201);
    const pBody = JSON.parse(plusProj.body);
    const pId = pBody.project.id;

    // Produce with Gemini (Lead Researcher)
    const prodGemini = await app.inject({
      method: 'POST',
      url: `/api/v1/creative-council/projects/${pId}/produce`,
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { roleCode: 'gemini', instruction: 'گردآوری منابع مکتوب تاریخی جاده ابریشم' },
    });
    assert.equal(prodGemini.statusCode, 200);
    assert.equal(JSON.parse(prodGemini.body).project.modelContributions.gemini >= 2, true);

    // Plus user tries to produce with ChatGPT (PRO only)
    const chatGptPlus = await app.inject({
      method: 'POST',
      url: `/api/v1/creative-council/projects/${pId}/produce`,
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { roleCode: 'chatgpt', instruction: 'ویراستاری نهایی' },
    });
    assert.equal(chatGptPlus.statusCode, 403);

    // 4. Pro User Project & Production with ChatGPT
    const proProj = await app.inject({
      method: 'POST',
      url: '/api/v1/creative-council/projects',
      headers: { authorization: `Bearer ${pro.token}` },
      payload: { projectTitle: 'Enterprise Screenplay', domain: 'SCREENPLAY', brief: 'Feature film script audit', tierRequired: 'PRO' },
    });
    assert.equal(proProj.statusCode, 201);
    const proPId = JSON.parse(proProj.body).project.id;

    const proProd = await app.inject({
      method: 'POST',
      url: `/api/v1/creative-council/projects/${proPId}/produce`,
      headers: { authorization: `Bearer ${pro.token}` },
      payload: { roleCode: 'chatgpt', instruction: 'ممیزی علمی و ادبی نهایی پروژه' },
    });
    assert.equal(proProd.statusCode, 200);
    assert.equal(JSON.parse(proProd.body).project.modelContributions.chatgpt >= 1, true);

    // 5. Deletion
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/creative-council/projects/${pId}`,
      headers: { authorization: `Bearer ${plus.token}` },
    });
    assert.equal(delRes.statusCode, 200);
    assert.equal(JSON.parse(delRes.body).deleted, true);
  } finally {
    await app.close();
  }
});
