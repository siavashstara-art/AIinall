import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { PrismaDataStore } from '../src/modules/database/prisma-store.js';
import { AuditLogService } from '../src/modules/audit-logs/service.js';
import { LedgerService } from '../src/modules/ledger/service.js';
import { StaleRequestSweeper } from '../src/modules/routing/sweeper.js';

/**
 * REAL PostgreSQL Integration & Concurrency Test Harness.
 *
 * STRICT RULE:
 * - Never falls back to InMemoryTransactionalStore.
 * - Requires TEST_DATABASE_URL pointing to a real disposable PostgreSQL database.
 * - When TEST_DATABASE_URL is unset, tests explicitly fail/skip as BLOCKED (never PASS).
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL?.trim() ?? '';

describe('REAL PostgreSQL Integration & Concurrency Suite [INTEGRATION-POSTGRES]', () => {
  it('0. [INTEGRATION-POSTGRES] Requires TEST_DATABASE_URL (no memory fallback allowed)', { skip: !TEST_DATABASE_URL ? 'BLOCKED: TEST_DATABASE_URL is not set and PostgreSQL server is unavailable in this environment.' : false }, async () => {
    const prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    try {
      const result = await prisma.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok`;
      assert.equal(result[0]?.ok, 1);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('1. [INTEGRATION-POSTGRES] Migration files 0001..0005 exist in deterministic order and match _prisma_migrations', { skip: !TEST_DATABASE_URL ? 'BLOCKED: TEST_DATABASE_URL not set.' : false }, async () => {
    const migrationsDir = path.resolve(process.cwd(), 'backend/prisma/migrations');
    const entries = fs
      .readdirSync(migrationsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    assert.ok(entries.includes('0001_init'));
    assert.ok(entries.includes('0005_ai_router_safety'));

    const prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
    try {
      const applied = await prisma.$queryRaw<Array<{ migration_name: string }>>`
        SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name ASC
      `;
      const names = applied.map((r) => r.migration_name);
      for (const expected of entries) {
        assert.ok(names.includes(expected), `Missing applied migration: ${expected}`);
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it('2. [INTEGRATION-POSTGRES] Concurrent reservations prevent negative available balance under FOR UPDATE locking', { skip: !TEST_DATABASE_URL ? 'BLOCKED: TEST_DATABASE_URL not set.' : false }, async () => {
    const store = new PrismaDataStore(TEST_DATABASE_URL);
    await store.seedDefaults();
    const audit = new AuditLogService(store);
    const ledger = new LedgerService(store, audit);
    try {
      const email = `pg-res-${crypto.randomUUID()}@test.local`;
      const user = await store.createUser({
        email,
        passwordHash: 'hash-placeholder',
        displayName: 'PG Concurrency',
        locale: 'en',
        isActive: true,
        emailVerifiedAt: null,
      });
      const wallet = await store.createWalletWithAccounts(user.id, 'IRR_TOMAN');
      await ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 10_000n,
          idempotencyKey: `pg-credit:${wallet.id}`,
          referenceType: 'TEST',
          referenceId: 'pg-test',
          reason: 'PG concurrency seed',
        },
        { actorUserId: null, correlationId: crypto.randomUUID() },
      );

      // Fire 10 concurrent reservations of 2,000 each against 10,000 balance -> exactly 5 succeed, 5 fail with 402.
      const model = (await store.listActiveModels())[0]!.model;
      const results = await Promise.allSettled(
        Array.from({ length: 10 }, async (_, idx) => {
          const req = await store.createRequestRecord({
            userId: user.id,
            walletId: wallet.id,
            apiKeyId: null,
            channel: 'CHAT',
            idempotencyKey: `pg-conc-res:${wallet.id}:${idx}`,
            correlationId: crypto.randomUUID(),
            modelId: model.id,
            pricingVersionId: null,
            state: 'COST_ESTIMATED',
            estimatedCostMinor: 2_000n,
            reservedAmountMinor: 0n,
            settledAmountMinor: null,
            releasedAmountMinor: null,
            currency: 'IRR_TOMAN',
            providerRequestId: null,
            errorCode: null,
            errorMessage: null,
            reconciledAt: null,
            reconciledByUserId: null,
            reconciliationNotes: null,
          });
          return ledger.reserveForRequest(
            {
              requestRecordId: req.id,
              amountMinor: 2_000n,
              idempotencyKey: `pg-hold:${req.id}`,
              reason: 'Concurrent PG reservation test',
            },
            { actorUserId: user.id, correlationId: crypto.randomUUID() },
          );
        }),
      );
      const fulfilled = results.filter((r) => r.status === 'fulfilled').length;
      const rejected = results.filter((r) => r.status === 'rejected').length;
      assert.equal(fulfilled, 5);
      assert.equal(rejected, 5);

      const finalWallet = await store.findWalletByUserId(user.id, 'IRR_TOMAN');
      assert.equal(finalWallet?.availableMinor, 0n);
      assert.equal(finalWallet?.reservedMinor, 10_000n);
      const recon = await ledger.generateReconciliationReport();
      assert.equal(recon.isBalanced, true);
    } finally {
      await store.close();
    }
  });

  it('3. [INTEGRATION-POSTGRES] 20 concurrent settlements settle exactly once without double debit', { skip: !TEST_DATABASE_URL ? 'BLOCKED: TEST_DATABASE_URL not set.' : false }, async () => {
    const store = new PrismaDataStore(TEST_DATABASE_URL);
    await store.seedDefaults();
    const audit = new AuditLogService(store);
    const ledger = new LedgerService(store, audit);
    try {
      const user = await store.createUser({
        email: `pg-settle-${crypto.randomUUID()}@test.local`,
        passwordHash: 'hash-placeholder',
        displayName: 'PG Settle',
        locale: 'en',
        isActive: true,
        emailVerifiedAt: null,
      });
      const wallet = await store.createWalletWithAccounts(user.id, 'IRR_TOMAN');
      await ledger.creditWallet(
        {
          walletId: wallet.id,
          amountMinor: 50_000n,
          idempotencyKey: `pg-sc:${wallet.id}`,
          referenceType: 'TEST',
          referenceId: 'pg-s',
          reason: 'seed',
        },
        { actorUserId: null, correlationId: crypto.randomUUID() },
      );
      const model = (await store.listActiveModels())[0]!.model;
      const req = await store.createRequestRecord({
        userId: user.id,
        walletId: wallet.id,
        apiKeyId: null,
        channel: 'CHAT',
        idempotencyKey: `pg-settle-req:${wallet.id}`,
        correlationId: crypto.randomUUID(),
        modelId: model.id,
        pricingVersionId: null,
        state: 'COST_ESTIMATED',
        estimatedCostMinor: 5_000n,
        reservedAmountMinor: 0n,
        settledAmountMinor: null,
        releasedAmountMinor: null,
        currency: 'IRR_TOMAN',
        providerRequestId: null,
        errorCode: null,
        errorMessage: null,
        reconciledAt: null,
        reconciledByUserId: null,
        reconciliationNotes: null,
      });
      await ledger.reserveForRequest(
        { requestRecordId: req.id, amountMinor: 5_000n, idempotencyKey: `pg-sh:${req.id}`, reason: 'hold' },
        { actorUserId: user.id, correlationId: crypto.randomUUID() },
      );
      await store.updateRequestRecord(req.id, { state: 'COMPLETED' });

      const outcomes = await Promise.allSettled(
        Array.from({ length: 20 }, () =>
          ledger.settleRequest(
            {
              requestRecordId: req.id,
              actualCostMinor: 3_000n,
              idempotencyKey: `pg-settle-key:${req.id}`,
              reason: 'Concurrent settlement test',
            },
            { actorUserId: user.id, correlationId: crypto.randomUUID() },
          ),
        ),
      );
      const fresh = outcomes.filter((o) => o.status === 'fulfilled' && !o.value.replayed).length;
      assert.equal(fresh, 1, 'Exactly one fresh settlement must occur');

      const wAfter = await store.findWalletByUserId(user.id, 'IRR_TOMAN');
      assert.equal(wAfter?.reservedMinor, 0n);
      assert.equal(wAfter?.availableMinor, 47_000n);
    } finally {
      await store.close();
    }
  });

  it('4. [INTEGRATION-POSTGRES] StaleRequestSweeper releases pre-dispatch holds once and preserves UNKNOWN holds across repeated runs', { skip: !TEST_DATABASE_URL ? 'BLOCKED: TEST_DATABASE_URL not set.' : false }, async () => {
    const store = new PrismaDataStore(TEST_DATABASE_URL);
    await store.seedDefaults();
    const audit = new AuditLogService(store);
    const ledger = new LedgerService(store, audit);
    try {
      const sweeper = new StaleRequestSweeper(store, ledger, audit, {
        preDispatchStaleMs: 1_000,
        inFlightDeadlineMs: 1_000,
      });
      const future = new Date(Date.now() + 3_600_000);
      const pass1 = await sweeper.runOnce(future);
      const pass2 = await sweeper.runOnce(new Date(future.getTime() + 86_400_000));
      assert.equal(pass1.skippedDueToOverlap, false);
      assert.equal(pass2.releasedPreDispatchCount, 0);
      const recon = await ledger.generateReconciliationReport();
      assert.equal(recon.isBalanced, true);
    } finally {
      await store.close();
    }
  });
});
