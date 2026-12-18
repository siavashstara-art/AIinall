import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuditLogService } from '../audit-logs/service.js';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type { DataStore } from '../database/types.js';
import type { LedgerService } from '../ledger/service.js';

const updateCapSchema = z.object({
  monthlySpendCapMinor: z
    .union([z.string().regex(/^\d+$/), z.number().int().nonnegative(), z.null()])
    .transform((v) => (v === null ? null : BigInt(v))),
});

export class WalletService {
  constructor(
    private readonly store: DataStore,
    private readonly ledger: LedgerService,
    private readonly audit: AuditLogService,
  ) {}

  public async getWallet(userId: string) {
    let wallet = await this.store.findWalletByUserId(userId, 'IRR_TOMAN');
    if (!wallet) {
      wallet = await this.store.createWalletWithAccounts(userId, 'IRR_TOMAN');
    }
    return {
      id: wallet.id,
      currency: wallet.currency,
      availableMinor: wallet.availableMinor.toString(),
      reservedMinor: wallet.reservedMinor.toString(),
      monthlySpendCapMinor: wallet.monthlySpendCapMinor?.toString() ?? null,
      version: wallet.version,
      updatedAt: wallet.updatedAt.toISOString(),
    };
  }

  public async updateMonthlySpendCap(
    userId: string,
    monthlySpendCapMinor: bigint | null,
    meta: { correlationId: string; ipAddress: string | null; userAgent: string | null },
  ) {
    const wallet = await this.store.findWalletByUserId(userId, 'IRR_TOMAN');
    if (!wallet) throw new AppError(404, 'NOT_FOUND', 'Wallet not found.');

    const updated = await this.store.runTransaction(async (tx) => {
      const next = await tx.updateWalletSpendCap(wallet.id, monthlySpendCapMinor);
      await this.audit.record(
        {
          actorUserId: userId,
          action: 'wallet.spend_cap.update',
          resourceType: 'wallet',
          resourceId: wallet.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          outcome: 'SUCCESS',
          metadata: { monthlySpendCapMinor: monthlySpendCapMinor?.toString() ?? null },
        },
        tx,
      );
      return next;
    });

    return {
      id: updated.id,
      currency: updated.currency,
      availableMinor: updated.availableMinor.toString(),
      reservedMinor: updated.reservedMinor.toString(),
      monthlySpendCapMinor: updated.monthlySpendCapMinor?.toString() ?? null,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  public async listTransactions(userId: string, limit = 50) {
    const wallet = await this.store.findWalletByUserId(userId, 'IRR_TOMAN');
    if (!wallet) throw new AppError(404, 'NOT_FOUND', 'Wallet not found.');
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const txs = await this.store.listLedgerTransactionsByWallet(wallet.id, safeLimit);
    return txs.map((t) => ({
      id: t.id,
      idempotencyKey: t.idempotencyKey,
      transactionType: t.transactionType,
      currency: t.currency,
      referenceType: t.referenceType,
      referenceId: t.referenceId,
      reason: t.reason,
      requestRecordId: t.requestRecordId,
      createdAt: t.createdAt.toISOString(),
      entries: t.entries.map((e) => ({
        id: e.id,
        accountId: e.accountId,
        direction: e.direction,
        amountMinor: e.amountMinor.toString(),
        currency: e.currency,
      })),
    }));
  }

  public getLedgerService(): LedgerService {
    return this.ledger;
  }
}

export function registerWalletRoutes(
  app: FastifyInstance,
  walletService: WalletService,
  authService: AuthenticationService,
  authzService: AuthorizationService,
): void {
  app.get(
    '/api/v1/wallet',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_READ),
      ],
    },
    async (req) => walletService.getWallet(req.auth!.userId),
  );

  app.patch(
    '/api/v1/wallet/spend-cap',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_READ),
      ],
    },
    async (req) => {
      const parsed = updateCapSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid monthly spend cap value.', {
          issues: parsed.error.issues,
        });
      }
      return walletService.updateMonthlySpendCap(req.auth!.userId, parsed.data.monthlySpendCapMinor, {
        correlationId: req.correlationId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] ?? null,
      });
    },
  );

  app.get(
    '/api/v1/transactions',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_READ),
      ],
    },
    async (req) => {
      const query = req.query as { limit?: string };
      const limit = query.limit ? Number.parseInt(query.limit, 10) : 50;
      const transactions = await walletService.listTransactions(
        req.auth!.userId,
        Number.isFinite(limit) ? limit : 50,
      );
      return { transactions };
    },
  );
}
