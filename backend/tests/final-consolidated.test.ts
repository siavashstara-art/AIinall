import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { buildBackendApp } from '../src/app.js';
import { loadConfig } from '../src/modules/configuration/env.js';
import {
  NabegheProviderAdapter,
  getNabegheConfigStatus,
  parsePositiveIntegerString,
} from '../src/modules/providers/nabeghe-adapter.js';
import { IranianAiHubService } from '../src/modules/iranian-ai-hub/service.js';

const TEST_TG_SECRET = 'test-telegram-webhook-secret-99887766';
const TEST_NABEGHE_KEY = 'nbg_unit_mock_9a8b7c6d5e4f3a2b1c';

function createTestConfig(tmpStorageDir: string) {
  return loadConfig({
    NODE_ENV: 'test',
    BACKEND_STORAGE_DRIVER: 'memory',
    SESSION_SECRET: 'test-session-secret-0123456789abcdef',
    CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    TELEGRAM_ENABLED: 'true',
    TELEGRAM_WEBHOOK_SECRET: TEST_TG_SECRET,
    // Deliberately omit TELEGRAM_BOT_TOKEN & TELEGRAM_WEBHOOK_URL so live webhook stays BLOCKED
    STORAGE_DIR: tmpStorageDir,
    STORAGE_MAX_FILE_SIZE_BYTES: '10240',
  });
}

describe('AIinALL Final Consolidated Package (Nabeghe, Hub, Telegram, Storage)', () => {
  it('1. validates Nabeghe adapter config, parses exact _nabeghe.cost_rial, and preserves UNKNOWN quotes', async () => {
    const missing = getNabegheConfigStatus({ enabled: true, apiKey: '', requireHttps: true });
    assert.equal(missing.ready, false);
    assert.ok(missing.missingFields.includes('NABEGHE_API_KEY'));

    const insecure = getNabegheConfigStatus({
      enabled: true,
      apiKey: TEST_NABEGHE_KEY,
      baseUrl: 'http://nabegheapi.ir/v1',
      requireHttps: true,
    });
    assert.equal(insecure.ready, false);

    assert.equal(parsePositiveIntegerString('12500'), 12500n);
    assert.equal(parsePositiveIntegerString('12.5'), null);
    assert.equal(parsePositiveIntegerString(null), null);

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/chat/completions')) {
        return new Response(
          JSON.stringify({
            id: 'chatcmpl-nbg-1',
            model: 'gpt-4o-mini',
            choices: [{ message: { content: 'سلام از دروازه نابغه' }, finish_reason: 'stop' }],
            usage: {
              prompt_tokens: 20,
              completion_tokens: 12,
              total_tokens: 32,
              _nabeghe: { cost_rial: 450, resolved_model: 'gpt-4o-mini-2026' },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json', 'x-request-id': 'nbg-req-1' } },
        );
      }
      if (url.endsWith('/quote')) {
        return new Response('unavailable', { status: 503 });
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    };

    const adapter = new NabegheProviderAdapter({
      apiKey: TEST_NABEGHE_KEY,
      baseUrl: 'https://nabegheapi.ir/v1',
      requireHttps: true,
      fetchImpl: mockFetch,
    });

    const chat = await adapter.chatComplete({
      requestId: 'req-nbg-1',
      correlationId: 'corr-nbg-1',
      upstreamModelId: 'nabeghe/gpt-4o-mini',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'سلام' }] }],
      maxOutputTokens: 100,
      stream: false,
    });
    assert.equal(chat.outputText, 'سلام از دروازه نابغه');
    assert.equal(chat.upstreamModelId, 'gpt-4o-mini-2026');
    assert.equal(chat.usage.reportedCostUsd, 'IRR:450');

    const quote = await adapter.getQuote({ modality: 'image', modelId: 'flux-pro' });
    assert.equal(quote.costStatus, 'UNKNOWN');
    assert.equal(quote.estimatedCostRial, null);
    assert.equal(quote.available, false);
  });

  it('2. enforces Iranian AI Hub verification gates and Free & Open model distinctions', () => {
    const hub = new IranianAiHubService();
    const all = hub.listProviders();
    assert.ok(all.length >= 6);

    // Every unverified / web-only service MUST be rejected from live routing
    for (const provider of all) {
      const elig = hub.checkLiveRoutingEligibility(provider.code);
      assert.equal(elig.eligible, false, `Expected ${provider.code} to stay blocked until live verified`);
    }

    const freeOpen = hub.listOpenModels();
    assert.ok(freeOpen.some((m) => m.accessCategory === 'OPEN_WEIGHT_MODEL'));
    assert.ok(freeOpen.some((m) => m.accessCategory === 'FREE_WEB_INTERFACE' && m.experimentalOnly));
    assert.ok(freeOpen.some((m) => m.accessCategory === 'FREE_HOSTED_INFERENCE' && !m.productionDependencyAllowed));

    const prodOnly = hub.listOpenModels({ productionOnly: true });
    assert.ok(prodOnly.every((m) => m.productionDependencyAllowed && !m.experimentalOnly));
  });

  it('3. enforces Telegram webhook security, replay protection, linking, commands, and shared ledger', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aiinall-tg-test-'));
    const container = await buildBackendApp({ config: createTestConfig(tmpDir) });
    try {
      // Status accurately reports BLOCKED when bot token / HTTPS URL are missing
      const statusRes = await container.app.inject({
        method: 'GET',
        url: '/api/v1/integrations/telegram/status',
      });
      assert.equal(statusRes.statusCode, 200);
      assert.equal(statusRes.json().status, 'BLOCKED');

      // Missing/invalid webhook secret rejected (401)
      const badSecret = await container.app.inject({
        method: 'POST',
        url: '/api/v1/integrations/telegram/webhook',
        headers: { 'x-telegram-bot-api-secret-token': 'wrong-secret' },
        payload: { update_id: 1 },
      });
      assert.equal(badSecret.statusCode, 401);

      // Malformed update rejected (400)
      const malformed = await container.app.inject({
        method: 'POST',
        url: '/api/v1/integrations/telegram/webhook',
        headers: { 'x-telegram-bot-api-secret-token': TEST_TG_SECRET },
        payload: { bad: 'shape' },
      });
      assert.equal(malformed.statusCode, 400);

      // Register a user and credit wallet
      const reg = await container.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { email: 'tguser@aiinall.test', password: 'StrongPassword#2026', displayName: 'TG User', locale: 'fa' },
      });
      assert.equal(reg.statusCode, 201);
      const token = reg.json().sessionToken as string;
      const userId = reg.json().user.id as string;
      const wallet = await container.store.findWalletByUserId(userId, 'IRR_TOMAN');
      assert.ok(wallet);
      await container.services.ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 50_000n,
          idempotencyKey: 'tg-topup-1',
          referenceType: 'test',
          referenceId: userId,
          reason: 'Test credit',
        },
        { actorUserId: userId, correlationId: 'corr-tg-topup' },
      );

      // Generate single-use link token
      const linkTokRes = await container.app.inject({
        method: 'POST',
        url: '/api/v1/integrations/telegram/link-token',
        headers: { authorization: `Bearer ${token}` },
        payload: {},
      });
      assert.equal(linkTokRes.statusCode, 201);
      const linkToken = linkTokRes.json().token as string;

      // Link via webhook /link <token>
      const linkWebhook = await container.app.inject({
        method: 'POST',
        url: '/api/v1/integrations/telegram/webhook',
        headers: { 'x-telegram-bot-api-secret-token': TEST_TG_SECRET },
        payload: {
          update_id: 1001,
          message: {
            message_id: 1,
            chat: { id: 9001, type: 'private' },
            from: { id: 77701, username: 'persian_user', language_code: 'fa' },
            text: `/link ${linkToken}`,
          },
        },
      });
      assert.equal(linkWebhook.statusCode, 200);
      assert.equal(linkWebhook.json().action, 'LINK_SUCCEEDED');

      // Duplicate update_id skipped safely (no replay!)
      const dupWebhook = await container.app.inject({
        method: 'POST',
        url: '/api/v1/integrations/telegram/webhook',
        headers: { 'x-telegram-bot-api-secret-token': TEST_TG_SECRET },
        payload: {
          update_id: 1001,
          message: {
            message_id: 1,
            chat: { id: 9001, type: 'private' },
            from: { id: 77701, username: 'persian_user' },
            text: `/link ${linkToken}`,
          },
        },
      });
      assert.equal(dupWebhook.statusCode, 200);
      assert.equal(dupWebhook.json().duplicate, true);

      // Reusing same single-use token from another Telegram account fails
      const reuseTok = await container.app.inject({
        method: 'POST',
        url: '/api/v1/integrations/telegram/webhook',
        headers: { 'x-telegram-bot-api-secret-token': TEST_TG_SECRET },
        payload: {
          update_id: 1002,
          message: {
            message_id: 2,
            chat: { id: 9002, type: 'private' },
            from: { id: 88802, username: 'attacker' },
            text: `/link ${linkToken}`,
          },
        },
      });
      assert.equal(reuseTok.json().action, 'LINK_INVALID_TOKEN');

      // /balance reads shared AIinALL wallet
      const balRes = await container.app.inject({
        method: 'POST',
        url: '/api/v1/integrations/telegram/webhook',
        headers: { 'x-telegram-bot-api-secret-token': TEST_TG_SECRET },
        payload: {
          update_id: 1003,
          message: {
            message_id: 3,
            chat: { id: 9001, type: 'private' },
            from: { id: 77701 },
            text: '/balance',
          },
        },
      });
      assert.equal(balRes.statusCode, 200);
      assert.ok(String(balRes.json().replyText).includes('50000'));

      // Oversized untrusted document rejected
      const badDoc = await container.app.inject({
        method: 'POST',
        url: '/api/v1/integrations/telegram/webhook',
        headers: { 'x-telegram-bot-api-secret-token': TEST_TG_SECRET },
        payload: {
          update_id: 1004,
          message: {
            message_id: 4,
            chat: { id: 9001, type: 'private' },
            from: { id: 77701 },
            document: { file_id: 'f1', mime_type: 'application/x-msdownload', file_size: 99_999_999 },
          },
        },
      });
      assert.equal(badDoc.json().action, 'MEDIA_REJECTED');

      // Chat message reserves via central Smart Router; releases cleanly when no live provider is configured
      const chatRes = await container.app.inject({
        method: 'POST',
        url: '/api/v1/integrations/telegram/webhook',
        headers: { 'x-telegram-bot-api-secret-token': TEST_TG_SECRET },
        payload: {
          update_id: 1005,
          message: {
            message_id: 5,
            chat: { id: 9001, type: 'private' },
            from: { id: 77701 },
            text: 'سلام هوش مصنوعی',
          },
        },
      });
      assert.equal(chatRes.statusCode, 200);
      assert.ok(chatRes.json().requestId);
      const walletAfter = await container.store.findWalletByUserId(userId, 'IRR_TOMAN');
      assert.ok(walletAfter);
      assert.equal(walletAfter.availableMinor, 50_000n);
      assert.equal(walletAfter.reservedMinor, 0n);

      // Iranian AI Hub public routes respond cleanly
      const hubRes = await container.app.inject({
        method: 'GET',
        url: '/api/v1/iranian-ai-hub/providers',
      });
      assert.equal(hubRes.statusCode, 200);
      assert.ok(hubRes.json().count >= 6);
    } finally {
      await container.app.close();
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('4. enforces Unified Storage ownership, MIME allowlist, size limit, and path confinement', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aiinall-storage-test-'));
    const container = await buildBackendApp({ config: createTestConfig(tmpDir) });
    try {
      const regA = await container.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { email: 'alice@aiinall.test', password: 'StrongPassword#2026', displayName: 'Alice', locale: 'en' },
      });
      const regB = await container.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { email: 'bob@aiinall.test', password: 'StrongPassword#2026', displayName: 'Bob', locale: 'en' },
      });
      const tokenA = regA.json().sessionToken as string;
      const tokenB = regB.json().sessionToken as string;

      // Reject disallowed MIME type
      const badMime = await container.app.inject({
        method: 'POST',
        url: '/api/v1/storage/files',
        headers: { authorization: `Bearer ${tokenA}` },
        payload: {
          category: 'DOCUMENT',
          originalName: 'evil.sh',
          mimeType: 'application/x-sh',
          contentBase64: Buffer.from('echo hi').toString('base64'),
        },
      });
      assert.equal(badMime.statusCode, 400);

      // Reject oversized payload (> 10240 bytes)
      const tooBig = await container.app.inject({
        method: 'POST',
        url: '/api/v1/storage/files',
        headers: { authorization: `Bearer ${tokenA}` },
        payload: {
          category: 'DOCUMENT',
          originalName: 'big.txt',
          mimeType: 'text/plain',
          contentBase64: Buffer.alloc(12_000, 'a').toString('base64'),
        },
      });
      assert.equal(tooBig.statusCode, 400);

      // Upload valid document as Alice
      const payloadText = 'گزارش تستی AIinALL';
      const upload = await container.app.inject({
        method: 'POST',
        url: '/api/v1/storage/files',
        headers: { authorization: `Bearer ${tokenA}` },
        payload: {
          category: 'DOCUMENT',
          originalName: '../nested/report.txt',
          mimeType: 'text/plain',
          contentBase64: Buffer.from(payloadText, 'utf8').toString('base64'),
        },
      });
      assert.equal(upload.statusCode, 201);
      const file = upload.json().file as { id: string; originalName: string; sha256: string };
      assert.equal(file.originalName, 'report.txt');
      assert.ok(file.sha256.length === 64);

      // Bob cannot read or delete Alice's file (403)
      const bobRead = await container.app.inject({
        method: 'GET',
        url: `/api/v1/storage/files/${file.id}/content`,
        headers: { authorization: `Bearer ${tokenB}` },
      });
      assert.equal(bobRead.statusCode, 403);

      const bobDel = await container.app.inject({
        method: 'DELETE',
        url: `/api/v1/storage/files/${file.id}`,
        headers: { authorization: `Bearer ${tokenB}` },
      });
      assert.equal(bobDel.statusCode, 403);

      // Alice downloads with nosniff + SHA-256 integrity header
      const aliceRead = await container.app.inject({
        method: 'GET',
        url: `/api/v1/storage/files/${file.id}/content`,
        headers: { authorization: `Bearer ${tokenA}` },
      });
      assert.equal(aliceRead.statusCode, 200);
      assert.equal(aliceRead.headers['x-content-type-options'], 'nosniff');
      assert.equal(aliceRead.headers['x-file-sha256'], file.sha256);
      assert.equal(aliceRead.body, payloadText);

      // Path traversal id rejected safely (404 / never escapes base dir)
      const traversal = await container.app.inject({
        method: 'GET',
        url: '/api/v1/storage/files/..%2F..%2Fetc%2Fpasswd/content',
        headers: { authorization: `Bearer ${tokenA}` },
      });
      assert.equal(traversal.statusCode, 404);

      // Alice deletes her file cleanly
      const del = await container.app.inject({
        method: 'DELETE',
        url: `/api/v1/storage/files/${file.id}`,
        headers: { authorization: `Bearer ${tokenA}` },
      });
      assert.equal(del.statusCode, 200);
      assert.equal(del.json().deleted, true);
    } finally {
      await container.app.close();
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
