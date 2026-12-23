import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';

function createTestConfig() {
  return loadConfig({
    NODE_ENV: 'test',
    BACKEND_STORAGE_DRIVER: 'memory',
    SESSION_SECRET: 'engineering-council-test-secret-min-32!!',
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

test('Script 20: Engineering Council (Claude, DeepSeek, ChatGPT): overview, entitlements, workspaces, chat, review, deletion', async () => {
  const container = await buildBackendApp({ config: createTestConfig() });
  const { app, store } = container;

  try {
    const free = await registerUser(app, 'eng-free@example.com', 'Eng Free');
    const plus = await registerUser(app, 'eng-plus@example.com', 'Eng Plus');
    const pro = await registerUser(app, 'eng-pro@example.com', 'Eng Pro');

    await setTier(store, plus.userId, 'PLUS');
    await setTier(store, pro.userId, 'PRO');

    // 1. Public Overview
    const ovRes = await app.inject({
      method: 'GET',
      url: '/api/v1/council/overview',
    });
    assert.equal(ovRes.statusCode, 200);
    const ov = JSON.parse(ovRes.body);
    assert.equal(ov.roles.length, 3);
    assert.ok(ov.roles.some((r: any) => r.code === 'claude'));
    assert.ok(ov.roles.some((r: any) => r.code === 'deepseek'));
    assert.ok(ov.roles.some((r: any) => r.code === 'chatgpt'));

    // 2. Free User Entitlement Rejection
    const freeWsp = await app.inject({
      method: 'POST',
      url: '/api/v1/council/workspaces',
      headers: { authorization: `Bearer ${free.token}` },
      payload: { projectName: 'Test Proj', description: 'Testing free tier limits' },
    });
    assert.equal(freeWsp.statusCode, 403);

    // 3. Plus User Workspace Creation & Claude Chat
    const plusWsp = await app.inject({
      method: 'POST',
      url: '/api/v1/council/workspaces',
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { projectName: 'Plus Microservice', description: 'Building resilient backend microservice', tierRequired: 'PLUS' },
    });
    assert.equal(plusWsp.statusCode, 201);
    const wspBody = JSON.parse(plusWsp.body);
    const wspId = wspBody.workspace.id;
    assert.equal(wspBody.workspace.projectName, 'Plus Microservice');

    // Plus user chats with Claude
    const chatClaude = await app.inject({
      method: 'POST',
      url: `/api/v1/council/workspaces/${wspId}/chat`,
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { roleCode: 'claude', message: 'شرح معماری سرویس را بنویسید' },
    });
    assert.equal(chatClaude.statusCode, 200);
    const chatBody = JSON.parse(chatClaude.body);
    assert.equal(chatBody.workspace.modelContributions.claude >= 1, true);

    // Plus user tries to chat with ChatGPT (PRO only)
    const chatGptFree = await app.inject({
      method: 'POST',
      url: `/api/v1/council/workspaces/${wspId}/chat`,
      headers: { authorization: `Bearer ${plus.token}` },
      payload: { roleCode: 'chatgpt', message: 'ممیزی امنیتی انجام دهید' },
    });
    assert.equal(chatGptFree.statusCode, 403);

    // 4. Pro User Workspace & Multi-Model Council Review
    const proWsp = await app.inject({
      method: 'POST',
      url: '/api/v1/council/workspaces',
      headers: { authorization: `Bearer ${pro.token}` },
      payload: { projectName: 'Pro Fintech Core', description: 'Enterprise high-security ledger core', tierRequired: 'PRO' },
    });
    assert.equal(proWsp.statusCode, 201);
    const proWspId = JSON.parse(proWsp.body).workspace.id;

    const reviewRes = await app.inject({
      method: 'POST',
      url: `/api/v1/council/workspaces/${proWspId}/review`,
      headers: { authorization: `Bearer ${pro.token}` },
    });
    assert.equal(reviewRes.statusCode, 200);
    const revBody = JSON.parse(reviewRes.body);
    assert.equal(revBody.reviewReport.status, 'PENDING_LIVE_REVIEW');
    assert.equal(revBody.reviewReport.providerStatus, 'SIMULATED_OFFLINE');
    assert.equal(revBody.workspace.testResults.length >= 1, true);

    // 5. Deletion / Erasure
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/council/workspaces/${proWspId}`,
      headers: { authorization: `Bearer ${pro.token}` },
    });
    assert.equal(delRes.statusCode, 200);
    assert.equal(JSON.parse(delRes.body).deleted, true);
  } finally {
    await app.close();
  }
});
