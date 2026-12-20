import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type {
  CurrencyUnit,
  DataStore,
  LedgerAccountEntity,
  LedgerTransactionWithEntries,
  RequestRecordEntity,
  StorageTx,
  WalletEntity,
} from '../database/types.js';
import { assertValidStateTransition } from './lifecycle.js';
import { assertNonNegativeMinor, assertPositiveMinor } from './money.js';

export interface LedgerAuditMeta {
  actorUserId: string | null;
  correlationId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface ReconciliationReport {
  generatedAt: string;
  currency: CurrencyUnit;
  totalTransactionsChecked: number;
  unbalancedTransactionIds: string[];
  walletDiscrepancies: Array<{
    walletId: string;
    expectedAvailableMinor: string;
    recordedAvailableMinor: string;
    expectedReservedMinor: string;
    recordedReservedMinor: string;
  }>;
  unresolvedRequestCount: number;
  unresolvedRequestIds: string[];
  isBalanced: boolean;
}

export class LedgerService {
  constructor(
    private readonly store: DataStore,
    private readonly audit: AuditLogService,
  ) {}

  private async getWalletAccounts(
    tx: StorageTx,
    wallet: WalletEntity,
  ): Promise<{ availableAccount: LedgerAccountEntity; reservedAccount: LedgerAccountEntity }> {
    const availableAccount = await tx.findOrCreateLedgerAccount({
      code: `WALLET:${wallet.id}:AVAILABLE`,
      walletId: wallet.id,
      accountType: 'USER_AVAILABLE',
      currency: wallet.currency,
    });
    const reservedAccount = await tx.findOrCreateLedgerAccount({
      code: `WALLET:${wallet.id}:RESERVED`,
      walletId: wallet.id,
      accountType: 'USER_RESERVED',
      currency: wallet.currency,
    });
    return { availableAccount, reservedAccount };
  }

  /**
   * Append-only credit top-up (e.g. verified settlement/admin adjustment).
   * Double-entry: DEBIT PLATFORM_TOPUP_CLEARING, CREDIT USER_AVAILABLE.
   */
  public async creditWallet(
    input: {
      walletId: string;
      amountMinor: bigint;
      idempotencyKey: string;
      referenceType: string;
      referenceId: string;
      reason: string;
    },
    meta: LedgerAuditMeta,
  ): Promise<{ wallet: WalletEntity; transaction: LedgerTransactionWithEntries; replayed: boolean }> {
    assertPositiveMinor(input.amountMinor, 'amountMinor');

    return this.store.runTransaction(async (tx) => {
      const existingTx = await tx.findLedgerTransactionByIdempotencyKey(input.idempotencyKey);
      const wallet = await tx.lockWalletById(input.walletId);
      if (!wallet) throw new AppError(404, 'NOT_FOUND', 'Wallet not found.');

      if (existingTx) {
        const creditEntry = existingTx.entries.find((e) => e.direction === 'CREDIT');
        if (
          existingTx.currency !== wallet.currency ||
          existingTx.referenceId !== input.referenceId ||
          (creditEntry && creditEntry.amountMinor !== input.amountMinor)
        ) {
          throw new AppError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Idempotency key was already used with different credit parameters.',
          );
        }
        return { wallet, transaction: existingTx, replayed: true };
      }

      const { availableAccount } = await this.getWalletAccounts(tx, wallet);
      const clearingAccount = await tx.findOrCreateLedgerAccount({
        code: `PLATFORM:TOPUP_CLEARING:${wallet.currency}`,
        walletId: null,
        accountType: 'PLATFORM_TOPUP_CLEARING',
        currency: wallet.currency,
      });

      const ledgerTx = await tx.createLedgerTransactionWithEntries(
        {
          idempotencyKey: input.idempotencyKey,
          transactionType: 'TOPUP',
          currency: wallet.currency,
          referenceType: input.referenceType,
          referenceId: input.referenceId,
          reason: input.reason,
          requestRecordId: null,
          createdByUserId: meta.actorUserId,
        },
        [
          {
            accountId: clearingAccount.id,
            direction: 'DEBIT',
            amountMinor: input.amountMinor,
            currency: wallet.currency,
          },
          {
            accountId: availableAccount.id,
            direction: 'CREDIT',
            amountMinor: input.amountMinor,
            currency: wallet.currency,
          },
        ],
      );

      const updatedWallet = await tx.updateWalletBalances(wallet.id, {
        availableMinor: wallet.availableMinor + input.amountMinor,
        reservedMinor: wallet.reservedMinor,
        expectedVersion: wallet.version,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'ledger.wallet.credit',
          resourceType: 'wallet',
          resourceId: wallet.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            transactionId: ledgerTx.id,
            amountMinor: input.amountMinor.toString(),
            reason: input.reason,
          },
        },
        tx,
      );

      return { wallet: updatedWallet, transaction: ledgerTx, replayed: false };
    });
  }

  /**
   * Append-only compensating financial adjustment (strictly double-entry, NEVER mutates existing entries).
   * CREDIT_USER: DEBIT PLATFORM_ADJUSTMENT, CREDIT USER_AVAILABLE.
   * DEBIT_USER:  DEBIT USER_AVAILABLE, CREDIT PLATFORM_ADJUSTMENT (checks non-negative balance).
   */
  public async createCompensatingAdjustment(
    input: {
      walletId: string;
      direction: 'CREDIT_USER' | 'DEBIT_USER';
      amountMinor: bigint;
      idempotencyKey: string;
      referenceId: string;
      reason: string;
    },
    meta: LedgerAuditMeta,
  ): Promise<{ wallet: WalletEntity; transaction: LedgerTransactionWithEntries; replayed: boolean }> {
    assertPositiveMinor(input.amountMinor, 'amountMinor');

    return this.store.runTransaction(async (tx) => {
      const existingTx = await tx.findLedgerTransactionByIdempotencyKey(input.idempotencyKey);
      const wallet = await tx.lockWalletById(input.walletId);
      if (!wallet) throw new AppError(404, 'NOT_FOUND', 'Wallet not found.');

      if (existingTx) {
        const matchEntry = existingTx.entries.find((e) => e.direction === 'DEBIT');
        if (
          existingTx.currency !== wallet.currency ||
          existingTx.referenceId !== input.referenceId ||
          (matchEntry && matchEntry.amountMinor !== input.amountMinor)
        ) {
          throw new AppError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Idempotency key was already used with different compensating adjustment parameters.',
          );
        }
        return { wallet, transaction: existingTx, replayed: true };
      }

      if (input.direction === 'DEBIT_USER' && wallet.availableMinor < input.amountMinor) {
        throw new AppError(
          402,
          'INSUFFICIENT_FUNDS',
          'Compensating debit exceeds user available wallet balance.',
          {
            availableMinor: wallet.availableMinor.toString(),
            requestedDebitMinor: input.amountMinor.toString(),
          },
        );
      }

      const { availableAccount } = await this.getWalletAccounts(tx, wallet);
      const adjustmentAccount = await tx.findOrCreateLedgerAccount({
        code: `PLATFORM:ADJUSTMENT:${wallet.currency}`,
        walletId: null,
        accountType: 'PLATFORM_ADJUSTMENT',
        currency: wallet.currency,
      });

      const entries =
        input.direction === 'CREDIT_USER'
          ? [
              {
                accountId: adjustmentAccount.id,
                direction: 'DEBIT' as const,
                amountMinor: input.amountMinor,
                currency: wallet.currency,
              },
              {
                accountId: availableAccount.id,
                direction: 'CREDIT' as const,
                amountMinor: input.amountMinor,
                currency: wallet.currency,
              },
            ]
          : [
              {
                accountId: availableAccount.id,
                direction: 'DEBIT' as const,
                amountMinor: input.amountMinor,
                currency: wallet.currency,
              },
              {
                accountId: adjustmentAccount.id,
                direction: 'CREDIT' as const,
                amountMinor: input.amountMinor,
                currency: wallet.currency,
              },
            ];

      const ledgerTx = await tx.createLedgerTransactionWithEntries(
        {
          idempotencyKey: input.idempotencyKey,
          transactionType: 'RECONCILIATION_ADJUSTMENT',
          currency: wallet.currency,
          referenceType: 'ADMIN_COMPENSATING_ADJUSTMENT',
          referenceId: input.referenceId,
          reason: input.reason,
          requestRecordId: null,
          createdByUserId: meta.actorUserId,
        },
        entries,
      );

      const nextAvailable =
        input.direction === 'CREDIT_USER'
          ? wallet.availableMinor + input.amountMinor
          : wallet.availableMinor - input.amountMinor;

      const updatedWallet = await tx.updateWalletBalances(wallet.id, {
        availableMinor: nextAvailable,
        reservedMinor: wallet.reservedMinor,
        expectedVersion: wallet.version,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.finance.compensating_adjustment',
          resourceType: 'wallet',
          resourceId: wallet.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            transactionId: ledgerTx.id,
            direction: input.direction,
            amountMinor: input.amountMinor.toString(),
            referenceId: input.referenceId,
            reason: input.reason,
          },
        },
        tx,
      );

      return { wallet: updatedWallet, transaction: ledgerTx, replayed: false };
    });
  }

  /**
   * Atomically reserve funds for a billable request.
   * Double-entry: DEBIT USER_AVAILABLE, CREDIT USER_RESERVED.
   * Guarantees zero negative available balance even under concurrent requests.
   */
  public async reserveForRequest(
    input: {
      requestRecordId: string;
      amountMinor: bigint;
      idempotencyKey: string;
      reason: string;
    },
    meta: LedgerAuditMeta,
  ): Promise<{
    wallet: WalletEntity;
    request: RequestRecordEntity;
    transaction: LedgerTransactionWithEntries;
    replayed: boolean;
  }> {
    assertPositiveMinor(input.amountMinor, 'amountMinor');
    return this.store.runTransaction((tx) => this.reserveForRequestInTx(tx, input, meta));
  }

  public async reserveForRequestInTx(
    tx: StorageTx,
    input: {
      requestRecordId: string;
      amountMinor: bigint;
      idempotencyKey: string;
      reason: string;
    },
    meta: LedgerAuditMeta,
  ): Promise<{
    wallet: WalletEntity;
    request: RequestRecordEntity;
    transaction: LedgerTransactionWithEntries;
    replayed: boolean;
  }> {
    assertPositiveMinor(input.amountMinor, 'amountMinor');

    const initialRequest = await tx.findRequestRecordById(input.requestRecordId);
    if (!initialRequest) throw new AppError(404, 'NOT_FOUND', 'Request record not found.');

    const wallet = await tx.lockWalletById(initialRequest.walletId);
    if (!wallet) throw new AppError(404, 'NOT_FOUND', 'Wallet not found.');

    // Re-read request AFTER acquiring the wallet lock to avoid stale state races.
    const request = await tx.findRequestRecordById(input.requestRecordId);
    if (!request) throw new AppError(404, 'NOT_FOUND', 'Request record not found.');

    const existingTx = await tx.findLedgerTransactionByIdempotencyKey(input.idempotencyKey);
    if (existingTx) {
      const existingDebit = existingTx.entries.find((e) => e.direction === 'DEBIT');
      if (
        existingTx.transactionType !== 'RESERVE_HOLD' ||
        existingTx.requestRecordId !== input.requestRecordId ||
        existingTx.currency !== wallet.currency ||
        (existingDebit && existingDebit.amountMinor !== input.amountMinor)
      ) {
        throw new AppError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'Idempotency key has already been used for a different reservation request or amount.',
        );
      }
      return { wallet, request, transaction: existingTx, replayed: true };
    }

    if (request.currency !== wallet.currency) {
      throw new AppError(
        409,
        'CURRENCY_MISMATCH',
        `Request currency (${request.currency}) does not match wallet currency (${wallet.currency}).`,
      );
    }

    assertValidStateTransition(request.state, 'FUNDS_RESERVED');

    if (wallet.availableMinor < input.amountMinor) {
      throw new AppError(402, 'INSUFFICIENT_FUNDS', 'Insufficient available wallet balance.', {
        availableMinor: wallet.availableMinor.toString(),
        requiredMinor: input.amountMinor.toString(),
        currency: wallet.currency,
      });
    }

    if (request.apiKeyId) {
      const apiKey = await tx.findApiKeyById(request.apiKeyId);
      const isExpired =
        apiKey?.expiresAt !== null &&
        apiKey?.expiresAt !== undefined &&
        apiKey.expiresAt.getTime() <= Date.now();
      if (!apiKey || apiKey.status !== 'ACTIVE' || apiKey.revokedAt !== null || isExpired) {
        throw new AppError(401, 'UNAUTHORIZED', 'API key is no longer active.');
      }
      if (apiKey.spentMinor + input.amountMinor > apiKey.spendCapMinor) {
        throw new AppError(402, 'SPEND_CAP_EXCEEDED', 'API key spend cap would be exceeded.');
      }
    }

    const { availableAccount, reservedAccount } = await this.getWalletAccounts(tx, wallet);

    const ledgerTx = await tx.createLedgerTransactionWithEntries(
      {
        idempotencyKey: input.idempotencyKey,
        transactionType: 'RESERVE_HOLD',
        currency: wallet.currency,
        referenceType: 'REQUEST_RECORD',
        referenceId: request.id,
        reason: input.reason,
        requestRecordId: request.id,
        createdByUserId: meta.actorUserId,
      },
      [
        {
          accountId: availableAccount.id,
          direction: 'DEBIT',
          amountMinor: input.amountMinor,
          currency: wallet.currency,
        },
        {
          accountId: reservedAccount.id,
          direction: 'CREDIT',
          amountMinor: input.amountMinor,
          currency: wallet.currency,
        },
      ],
    );

    const updatedWallet = await tx.updateWalletBalances(wallet.id, {
      availableMinor: wallet.availableMinor - input.amountMinor,
      reservedMinor: wallet.reservedMinor + input.amountMinor,
      expectedVersion: wallet.version,
    });

    const updatedRequest = await tx.updateRequestRecord(request.id, {
      state: 'FUNDS_RESERVED',
      reservedAmountMinor: input.amountMinor,
    });

    return { wallet: updatedWallet, request: updatedRequest, transaction: ledgerTx, replayed: false };
  }

  /**
   * Settle a COMPLETED (or explicitly reconciled UNKNOWN_REQUIRES_RECONCILIATION) request.
   * Prevents duplicate settlement, settles actualCostMinor from USER_RESERVED -> PLATFORM_REVENUE,
   * and atomically releases any unused reservation delta back to USER_AVAILABLE.
   */
  public async settleRequest(
    input: {
      requestRecordId: string;
      actualCostMinor: bigint;
      idempotencyKey: string;
      reason: string;
      reconciliationNotes?: string;
      /** When false, caps settlement at reservedAmountMinor instead of debiting additional available balance. */
      allowOverage?: boolean;
      usage?: {
        inputTokens: number;
        outputTokens: number;
        totalTokens: number;
        ttftMs: number | null;
        totalLatencyMs: number | null;
        meteringStatus: 'EXACT' | 'ESTIMATED' | 'RECONCILED';
      };
    },
    meta: LedgerAuditMeta,
  ): Promise<{
    wallet: WalletEntity;
    request: RequestRecordEntity;
    settlementTx: LedgerTransactionWithEntries | null;
    releaseTx: LedgerTransactionWithEntries | null;
    replayed: boolean;
  }> {
    assertNonNegativeMinor(input.actualCostMinor, 'actualCostMinor');
    return this.store.runTransaction((tx) => this.settleRequestInTx(tx, input, meta));
  }

  public async settleRequestInTx(
    tx: StorageTx,
    input: {
      requestRecordId: string;
      actualCostMinor: bigint;
      idempotencyKey: string;
      reason: string;
      reconciliationNotes?: string;
      allowOverage?: boolean;
      usage?: {
        inputTokens: number;
        outputTokens: number;
        totalTokens: number;
        ttftMs: number | null;
        totalLatencyMs: number | null;
        meteringStatus: 'EXACT' | 'ESTIMATED' | 'RECONCILED';
      };
    },
    meta: LedgerAuditMeta,
  ): Promise<{
    wallet: WalletEntity;
    request: RequestRecordEntity;
    settlementTx: LedgerTransactionWithEntries | null;
    releaseTx: LedgerTransactionWithEntries | null;
    replayed: boolean;
  }> {
    assertNonNegativeMinor(input.actualCostMinor, 'actualCostMinor');

    const initialRequest = await tx.findRequestRecordById(input.requestRecordId);
    if (!initialRequest) throw new AppError(404, 'NOT_FOUND', 'Request record not found.');

    const wallet = await tx.lockWalletById(initialRequest.walletId);
    if (!wallet) throw new AppError(404, 'NOT_FOUND', 'Wallet not found.');

    // Re-read request AFTER acquiring the wallet lock to avoid stale state races.
    const request = await tx.findRequestRecordById(input.requestRecordId);
    if (!request) throw new AppError(404, 'NOT_FOUND', 'Request record not found.');

    const existingSettlement = await tx.findLedgerTransactionByIdempotencyKey(input.idempotencyKey);
    if (existingSettlement && request.state === 'SETTLED') {
      return {
        wallet,
        request,
        settlementTx: existingSettlement,
        releaseTx: null,
        replayed: true,
      };
    }

    if (request.state === 'SETTLED') {
      throw new AppError(
        409,
        'DUPLICATE_SETTLEMENT',
        'Request has already been settled; duplicate settlement is prohibited.',
      );
    }
    if (request.state === 'RELEASED') {
      throw new AppError(
        409,
        'INVALID_STATE_TRANSITION',
        'Request reservation was already released and cannot be settled.',
      );
    }

    if (request.currency !== wallet.currency) {
      throw new AppError(
        409,
        'CURRENCY_MISMATCH',
        `Request currency (${request.currency}) does not match wallet currency (${wallet.currency}).`,
      );
    }

    if (input.usage && (!request.modelId || !request.pricingVersionId)) {
      throw new AppError(
        409,
        'INVALID_STATE_TRANSITION',
        'Cannot settle usage record without modelId and pricingVersionId on the request record.',
      );
    }

    assertValidStateTransition(request.state, 'SETTLED');

    const reserved = request.reservedAmountMinor;
    const allowOverage = input.allowOverage !== false;
    const rawOverage = input.actualCostMinor > reserved ? input.actualCostMinor - reserved : 0n;
    const effectiveCostMinor =
      rawOverage > 0n && !allowOverage ? reserved : input.actualCostMinor;
    const chargeFromReserved = effectiveCostMinor <= reserved ? effectiveCostMinor : reserved;
    const overageFromAvailable = effectiveCostMinor > reserved ? effectiveCostMinor - reserved : 0n;
    const unusedRelease = reserved > effectiveCostMinor ? reserved - effectiveCostMinor : 0n;

    if (overageFromAvailable > wallet.availableMinor) {
      throw new AppError(
        402,
        'INSUFFICIENT_FUNDS',
        'Actual settlement overage exceeds available wallet balance.',
      );
    }

    const { availableAccount, reservedAccount } = await this.getWalletAccounts(tx, wallet);
    const revenueAccount = await tx.findOrCreateLedgerAccount({
      code: `PLATFORM:REVENUE:${wallet.currency}`,
      walletId: null,
      accountType: 'PLATFORM_REVENUE',
      currency: wallet.currency,
    });

    let settlementTx: LedgerTransactionWithEntries | null = null;
    if (effectiveCostMinor > 0n) {
      const entries: Array<{
        accountId: string;
        direction: 'DEBIT' | 'CREDIT';
        amountMinor: bigint;
        currency: CurrencyUnit;
      }> = [];
      if (chargeFromReserved > 0n) {
        entries.push({
          accountId: reservedAccount.id,
          direction: 'DEBIT',
          amountMinor: chargeFromReserved,
          currency: wallet.currency,
        });
      }
      if (overageFromAvailable > 0n) {
        entries.push({
          accountId: availableAccount.id,
          direction: 'DEBIT',
          amountMinor: overageFromAvailable,
          currency: wallet.currency,
        });
      }
      entries.push({
        accountId: revenueAccount.id,
        direction: 'CREDIT',
        amountMinor: effectiveCostMinor,
        currency: wallet.currency,
      });

      settlementTx = await tx.createLedgerTransactionWithEntries(
        {
          idempotencyKey: input.idempotencyKey,
          transactionType: 'SETTLE_CHARGE',
          currency: wallet.currency,
          referenceType: 'REQUEST_RECORD',
          referenceId: request.id,
          reason: input.reason,
          requestRecordId: request.id,
          createdByUserId: meta.actorUserId,
        },
        entries,
      );
    }

    let releaseTx: LedgerTransactionWithEntries | null = null;
    if (unusedRelease > 0n) {
      releaseTx = await tx.createLedgerTransactionWithEntries(
        {
          idempotencyKey: `${input.idempotencyKey}:release`,
          transactionType: 'RELEASE_HOLD',
          currency: wallet.currency,
          referenceType: 'REQUEST_RECORD',
          referenceId: request.id,
          reason: `${input.reason} (unused reservation release)`,
          requestRecordId: request.id,
          createdByUserId: meta.actorUserId,
        },
        [
          {
            accountId: reservedAccount.id,
            direction: 'DEBIT',
            amountMinor: unusedRelease,
            currency: wallet.currency,
          },
          {
            accountId: availableAccount.id,
            direction: 'CREDIT',
            amountMinor: unusedRelease,
            currency: wallet.currency,
          },
        ],
      );
    }

    const nextAvailable = wallet.availableMinor - overageFromAvailable + unusedRelease;
    const nextReserved = wallet.reservedMinor - reserved;

    const updatedWallet = await tx.updateWalletBalances(wallet.id, {
      availableMinor: nextAvailable,
      reservedMinor: nextReserved,
      expectedVersion: wallet.version,
    });

    if (request.apiKeyId && effectiveCostMinor > 0n) {
      const apiKey = await tx.findApiKeyById(request.apiKeyId);
      if (apiKey) {
        await tx.updateApiKey(apiKey.id, {
          spentMinor: apiKey.spentMinor + effectiveCostMinor,
          lastUsedAt: new Date(),
        });
      }
    }

    if (input.usage && request.modelId && request.pricingVersionId) {
      await tx.createUsageRecord({
        requestRecordId: request.id,
        userId: request.userId,
        apiKeyId: request.apiKeyId,
        modelId: request.modelId,
        pricingVersionId: request.pricingVersionId,
        inputTokens: input.usage.inputTokens,
        outputTokens: input.usage.outputTokens,
        totalTokens: input.usage.totalTokens,
        ttftMs: input.usage.ttftMs,
        totalLatencyMs: input.usage.totalLatencyMs,
        meteringStatus: input.usage.meteringStatus,
        currency: wallet.currency,
        billedAmountMinor: effectiveCostMinor,
      });
    }

    const isReconciliation = request.state === 'UNKNOWN_REQUIRES_RECONCILIATION';
    const updatedRequest = await tx.updateRequestRecord(request.id, {
      state: 'SETTLED',
      settledAmountMinor: effectiveCostMinor,
      releasedAmountMinor: unusedRelease,
      ...(isReconciliation
        ? {
            reconciledAt: new Date(),
            reconciledByUserId: meta.actorUserId,
            reconciliationNotes: input.reconciliationNotes ?? input.reason,
          }
        : {}),
    });

    if (rawOverage > 0n) {
      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'ledger.request.overage_detected',
          resourceType: 'request_record',
          resourceId: request.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            reservedAmountMinor: reserved.toString(),
            uncappedAmountMinor: input.actualCostMinor.toString(),
            settledAmountMinor: effectiveCostMinor.toString(),
            overageMinor: rawOverage.toString(),
            overageDebitedFromAvailableMinor: overageFromAvailable.toString(),
            cappedToReserved: !allowOverage,
            currency: wallet.currency,
          },
        },
        tx,
      );
    }

    await this.audit.record(
      {
        actorUserId: meta.actorUserId,
        action: isReconciliation ? 'ledger.reconciliation.settle' : 'ledger.request.settle',
        resourceType: 'request_record',
        resourceId: request.id,
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        outcome: 'SUCCESS',
        metadata: {
          actualCostMinor: effectiveCostMinor.toString(),
          uncappedAmountMinor: input.actualCostMinor.toString(),
          releasedAmountMinor: unusedRelease.toString(),
          currency: wallet.currency,
        },
      },
      tx,
    );

    return {
      wallet: updatedWallet,
      request: updatedRequest,
      settlementTx,
      releaseTx,
      replayed: false,
    };
  }

  /**
   * Release a full reservation for a FAILED (or pre-submission/reconciled) request.
   * Double-entry: DEBIT USER_RESERVED, CREDIT USER_AVAILABLE.
   * Prevents duplicate release/refund.
   */
  public async releaseReservation(
    input: {
      requestRecordId: string;
      idempotencyKey: string;
      reason: string;
      reconciliationNotes?: string;
    },
    meta: LedgerAuditMeta,
  ): Promise<{
    wallet: WalletEntity;
    request: RequestRecordEntity;
    transaction: LedgerTransactionWithEntries | null;
    replayed: boolean;
  }> {
    return this.store.runTransaction((tx) => this.releaseReservationInTx(tx, input, meta));
  }

  public async releaseReservationInTx(
    tx: StorageTx,
    input: {
      requestRecordId: string;
      idempotencyKey: string;
      reason: string;
      reconciliationNotes?: string;
    },
    meta: LedgerAuditMeta,
  ): Promise<{
    wallet: WalletEntity;
    request: RequestRecordEntity;
    transaction: LedgerTransactionWithEntries | null;
    replayed: boolean;
  }> {
    const initialRequest = await tx.findRequestRecordById(input.requestRecordId);
    if (!initialRequest) throw new AppError(404, 'NOT_FOUND', 'Request record not found.');

    const wallet = await tx.lockWalletById(initialRequest.walletId);
    if (!wallet) throw new AppError(404, 'NOT_FOUND', 'Wallet not found.');

    // Re-read request AFTER acquiring the wallet lock to avoid stale state races.
    const request = await tx.findRequestRecordById(input.requestRecordId);
    if (!request) throw new AppError(404, 'NOT_FOUND', 'Request record not found.');

    const existingRelease = await tx.findLedgerTransactionByIdempotencyKey(input.idempotencyKey);
    if (existingRelease) {
      if (
        existingRelease.transactionType !== 'RELEASE_HOLD' ||
        existingRelease.requestRecordId !== input.requestRecordId
      ) {
        throw new AppError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'Idempotency key has already been used for a different release request.',
        );
      }
      if (request.state === 'RELEASED') {
        return { wallet, request, transaction: existingRelease, replayed: true };
      }
    }

    if (request.state === 'RELEASED') {
      throw new AppError(
        409,
        'DUPLICATE_RELEASE',
        'Reservation has already been released; duplicate refund is prohibited.',
      );
    }

    assertValidStateTransition(request.state, 'RELEASED');

    const reserved = request.reservedAmountMinor;
    let releaseTx: LedgerTransactionWithEntries | null = null;
    let updatedWallet = wallet;

    if (reserved > 0n) {
      const { availableAccount, reservedAccount } = await this.getWalletAccounts(tx, wallet);
      releaseTx = await tx.createLedgerTransactionWithEntries(
        {
          idempotencyKey: input.idempotencyKey,
          transactionType: 'RELEASE_HOLD',
          currency: wallet.currency,
          referenceType: 'REQUEST_RECORD',
          referenceId: request.id,
          reason: input.reason,
          requestRecordId: request.id,
          createdByUserId: meta.actorUserId,
        },
        [
          {
            accountId: reservedAccount.id,
            direction: 'DEBIT',
            amountMinor: reserved,
            currency: wallet.currency,
          },
          {
            accountId: availableAccount.id,
            direction: 'CREDIT',
            amountMinor: reserved,
            currency: wallet.currency,
          },
        ],
      );

      updatedWallet = await tx.updateWalletBalances(wallet.id, {
        availableMinor: wallet.availableMinor + reserved,
        reservedMinor: wallet.reservedMinor - reserved,
        expectedVersion: wallet.version,
      });
    }

    const isReconciliation = request.state === 'UNKNOWN_REQUIRES_RECONCILIATION';
    const updatedRequest = await tx.updateRequestRecord(request.id, {
      state: 'RELEASED',
      settledAmountMinor: 0n,
      releasedAmountMinor: reserved,
      ...(isReconciliation
        ? {
            reconciledAt: new Date(),
            reconciledByUserId: meta.actorUserId,
            reconciliationNotes: input.reconciliationNotes ?? input.reason,
          }
        : {}),
    });

    await this.audit.record(
      {
        actorUserId: meta.actorUserId,
        action: isReconciliation ? 'ledger.reconciliation.release' : 'ledger.request.release',
        resourceType: 'request_record',
        resourceId: request.id,
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        outcome: 'SUCCESS',
        metadata: {
          releasedAmountMinor: reserved.toString(),
          reason: input.reason,
        },
      },
      tx,
    );

    return { wallet: updatedWallet, request: updatedRequest, transaction: releaseTx, replayed: false };
  }

  /**
   * Generate a full ledger reconciliation report verifying:
   * 1. Every LedgerTransaction has SUM(DEBIT) === SUM(CREDIT).
   * 2. Every Wallet's availableMinor and reservedMinor matches the exact sum of its LedgerEntries.
   * 3. All UNKNOWN_REQUIRES_RECONCILIATION requests are explicitly surfaced.
   */
  public async generateReconciliationReport(): Promise<ReconciliationReport> {
    const [transactions, wallets, accounts, unresolved] = await Promise.all([
      this.store.listAllLedgerTransactions(),
      this.store.listAllWallets(),
      this.store.listAllLedgerAccounts(),
      this.store.listUnresolvedRequests(),
    ]);

    const unbalancedTransactionIds: string[] = [];
    const accountNetBalances = new Map<string, bigint>();

    for (const tx of transactions) {
      let debitSum = 0n;
      let creditSum = 0n;
      let txInvalid = false;
      for (const entry of tx.entries) {
        if (entry.amountMinor <= 0n || entry.currency !== tx.currency) {
          txInvalid = true;
        }
        const current = accountNetBalances.get(entry.accountId) ?? 0n;
        if (entry.direction === 'CREDIT') {
          creditSum += entry.amountMinor;
          accountNetBalances.set(entry.accountId, current + entry.amountMinor);
        } else {
          debitSum += entry.amountMinor;
          accountNetBalances.set(entry.accountId, current - entry.amountMinor);
        }
      }
      if (txInvalid || tx.entries.length < 2 || debitSum !== creditSum) {
        unbalancedTransactionIds.push(tx.id);
      }
    }

    const walletDiscrepancies: ReconciliationReport['walletDiscrepancies'] = [];
    for (const wallet of wallets) {
      const availAccount = accounts.find(
        (a) => a.walletId === wallet.id && a.accountType === 'USER_AVAILABLE',
      );
      const resAccount = accounts.find(
        (a) => a.walletId === wallet.id && a.accountType === 'USER_RESERVED',
      );
      const expectedAvail = availAccount ? (accountNetBalances.get(availAccount.id) ?? 0n) : 0n;
      const expectedRes = resAccount ? (accountNetBalances.get(resAccount.id) ?? 0n) : 0n;

      if (
        wallet.availableMinor < 0n ||
        wallet.reservedMinor < 0n ||
        expectedAvail !== wallet.availableMinor ||
        expectedRes !== wallet.reservedMinor
      ) {
        walletDiscrepancies.push({
          walletId: wallet.id,
          expectedAvailableMinor: expectedAvail.toString(),
          recordedAvailableMinor: wallet.availableMinor.toString(),
          expectedReservedMinor: expectedRes.toString(),
          recordedReservedMinor: wallet.reservedMinor.toString(),
        });
      }
    }

    return {
      generatedAt: new Date().toISOString(),
      currency: 'IRR_TOMAN',
      totalTransactionsChecked: transactions.length,
      unbalancedTransactionIds,
      walletDiscrepancies,
      unresolvedRequestCount: unresolved.length,
      unresolvedRequestIds: unresolved.map((r) => r.id),
      isBalanced:
        unbalancedTransactionIds.length === 0 && walletDiscrepancies.length === 0,
    };
  }
}
