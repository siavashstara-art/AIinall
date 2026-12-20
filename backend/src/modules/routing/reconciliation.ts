import type { DataStore } from '../database/types.js';
import type { LedgerService, ReconciliationReport } from '../ledger/service.js';

export type DiscrepancySeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface ReconciliationDiscrepancy {
  type:
    | 'UNBALANCED_TRANSACTION'
    | 'WALLET_LEDGER_MISMATCH'
    | 'DUPLICATE_SETTLEMENT'
    | 'DUPLICATE_REFUND'
    | 'ORPHAN_RESERVATION'
    | 'UNKNOWN_OUTCOME_HELD'
    | 'USAGE_AMOUNT_MISMATCH'
    | 'EXCESSIVE_REFUND'
    | 'CURRENCY_MISMATCH'
    | 'INCONSISTENT_REFERENCE';
  severity: DiscrepancySeverity;
  entityType: 'ledger_transaction' | 'wallet' | 'request_record' | 'usage_record';
  entityId: string;
  message: string;
  recommendedAction: string;
  autoCorrectable: false;
}

export interface DeepReconciliationReport {
  generatedAt: string;
  readOnly: true;
  baseReport: ReconciliationReport;
  discrepancyCount: number;
  criticalCount: number;
  discrepancies: ReconciliationDiscrepancy[];
  isHealthy: boolean;
}

const DEFAULT_ORPHAN_THRESHOLD_MS = 60 * 60_000;

/**
 * Read-only, auditable deep financial reconciliation service.
 * NEVER silently mutates or deletes financial history — all discrepancies are surfaced
 * explicitly with severity, entity references, and recommended compensating actions.
 */
export class FinancialReconciliationService {
  constructor(
    private readonly store: DataStore,
    private readonly ledger: LedgerService,
  ) {}

  public async runDeepReconciliation(options?: {
    now?: Date;
    orphanReservationThresholdMs?: number;
  }): Promise<DeepReconciliationReport> {
    const now = options?.now ?? new Date();
    const orphanThresholdMs = options?.orphanReservationThresholdMs ?? DEFAULT_ORPHAN_THRESHOLD_MS;

    const [baseReport, transactions, unresolved] = await Promise.all([
      this.ledger.generateReconciliationReport(),
      this.store.listAllLedgerTransactions(),
      this.store.listUnresolvedRequests(),
    ]);

    const discrepancies: ReconciliationDiscrepancy[] = [];

    for (const txId of baseReport.unbalancedTransactionIds) {
      discrepancies.push({
        type: 'UNBALANCED_TRANSACTION',
        severity: 'CRITICAL',
        entityType: 'ledger_transaction',
        entityId: txId,
        message: 'Ledger transaction violates double-entry balance or positive-entry/currency invariant.',
        recommendedAction:
          'Inspect transaction entries and record an authorized compensating adjustment; never delete ledger history.',
        autoCorrectable: false,
      });
    }

    for (const wd of baseReport.walletDiscrepancies) {
      discrepancies.push({
        type: 'WALLET_LEDGER_MISMATCH',
        severity: 'CRITICAL',
        entityType: 'wallet',
        entityId: wd.walletId,
        message: `Wallet balance mismatch (avail recorded=${wd.recordedAvailableMinor}, expected=${wd.expectedAvailableMinor}; reserved recorded=${wd.recordedReservedMinor}, expected=${wd.expectedReservedMinor}).`,
        recommendedAction:
          'Freeze automated payouts for this wallet, audit all linked ledger transactions, and apply an authorized compensating entry.',
        autoCorrectable: false,
      });
    }

    // Track settlements, holds, and refunds grouped by requestRecordId
    const settlementsByReq = new Map<string, string[]>();
    const refundsByReq = new Map<string, Array<{ txId: string; amountMinor: bigint }>>();
    const holdsByReq = new Map<string, Array<{ txId: string; amountMinor: bigint }>>();
    const txCurrenciesByReq = new Map<string, Set<string>>();

    for (const tx of transactions) {
      // Detect internal entry currency mismatch relative to parent transaction currency
      const mismatchedEntry = tx.entries.find((e) => e.currency !== tx.currency);
      if (mismatchedEntry) {
        discrepancies.push({
          type: 'CURRENCY_MISMATCH',
          severity: 'CRITICAL',
          entityType: 'ledger_transaction',
          entityId: tx.id,
          message: `Ledger entry ${mismatchedEntry.id} currency (${mismatchedEntry.currency}) does not match transaction currency (${tx.currency}).`,
          recommendedAction:
            'Investigate posting bug immediately; post an authorized compensating entry per currency without deleting original records.',
          autoCorrectable: false,
        });
      }

      if (
        (tx.transactionType === 'RESERVE_HOLD' ||
          tx.transactionType === 'SETTLE_CHARGE' ||
          tx.transactionType === 'RELEASE_HOLD') &&
        !tx.requestRecordId
      ) {
        discrepancies.push({
          type: 'INCONSISTENT_REFERENCE',
          severity: 'HIGH',
          entityType: 'ledger_transaction',
          entityId: tx.id,
          message: `${tx.transactionType} transaction is missing required requestRecordId reference.`,
          recommendedAction:
            'Trace referenceType/referenceId in audit logs and verify linkage before issuing any refund or adjustment.',
          autoCorrectable: false,
        });
        continue;
      }

      if (!tx.requestRecordId) continue;

      const curSet = txCurrenciesByReq.get(tx.requestRecordId) ?? new Set<string>();
      curSet.add(tx.currency);
      txCurrenciesByReq.set(tx.requestRecordId, curSet);

      if (tx.transactionType === 'SETTLE_CHARGE') {
        const list = settlementsByReq.get(tx.requestRecordId) ?? [];
        list.push(tx.id);
        settlementsByReq.set(tx.requestRecordId, list);
      } else if (tx.transactionType === 'RELEASE_HOLD') {
        const debitEntry = tx.entries.find((e) => e.direction === 'DEBIT');
        const list = refundsByReq.get(tx.requestRecordId) ?? [];
        list.push({ txId: tx.id, amountMinor: debitEntry?.amountMinor ?? 0n });
        refundsByReq.set(tx.requestRecordId, list);
      } else if (tx.transactionType === 'RESERVE_HOLD') {
        const debitEntry = tx.entries.find((e) => e.direction === 'DEBIT');
        const list = holdsByReq.get(tx.requestRecordId) ?? [];
        list.push({ txId: tx.id, amountMinor: debitEntry?.amountMinor ?? 0n });
        holdsByReq.set(tx.requestRecordId, list);
      }
    }

    // Detect duplicate settlements
    for (const [reqId, txIds] of settlementsByReq.entries()) {
      if (txIds.length > 1) {
        discrepancies.push({
          type: 'DUPLICATE_SETTLEMENT',
          severity: 'CRITICAL',
          entityType: 'request_record',
          entityId: reqId,
          message: `Multiple SETTLE_CHARGE transactions detected (${txIds.length}: ${txIds.join(', ')}).`,
          recommendedAction:
            'Confirm upstream billing for this request and issue an authorized compensating refund entry for the duplicate debit.',
          autoCorrectable: false,
        });
      }
    }

    // Detect excessive or duplicate refunds vs holds
    for (const [reqId, refunds] of refundsByReq.entries()) {
      const totalRefunded = refunds.reduce((acc, r) => acc + r.amountMinor, 0n);
      const totalHeld = (holdsByReq.get(reqId) ?? []).reduce((acc, h) => acc + h.amountMinor, 0n);
      if (totalHeld > 0n && totalRefunded > totalHeld) {
        discrepancies.push({
          type: 'EXCESSIVE_REFUND',
          severity: 'CRITICAL',
          entityType: 'request_record',
          entityId: reqId,
          message: `Total released amount (${totalRefunded.toString()}) exceeds total reserved hold (${totalHeld.toString()}).`,
          recommendedAction:
            'Audit all RELEASE_HOLD entries for this request and record an authorized compensating debit if customer was over-refunded.',
          autoCorrectable: false,
        });
      } else if (refunds.length > 1) {
        discrepancies.push({
          type: 'DUPLICATE_REFUND',
          severity: 'HIGH',
          entityType: 'request_record',
          entityId: reqId,
          message: `Multiple RELEASE_HOLD transactions linked to request (${refunds.length}: ${refunds.map((r) => r.txId).join(', ')}).`,
          recommendedAction:
            'Inspect idempotency keys on each release transaction and verify net released amount equals reserved hold.',
          autoCorrectable: false,
        });
      }
    }

    // Detect cross-currency mismatch between request record and its ledger transactions
    for (const [reqId, currencies] of txCurrenciesByReq.entries()) {
      const req = await this.store.findRequestRecordById(reqId);
      if (req && (currencies.size > 1 || !currencies.has(req.currency))) {
        discrepancies.push({
          type: 'CURRENCY_MISMATCH',
          severity: 'CRITICAL',
          entityType: 'request_record',
          entityId: reqId,
          message: `Request currency (${req.currency}) conflicts with linked transaction currencies (${[...currencies].join(', ')}).`,
          recommendedAction:
            'Halt automatic settlement for this request and reconcile manually with verified FX rates if applicable.',
          autoCorrectable: false,
        });
      }
    }

    // Detect orphan reservations older than threshold (hold created, never settled/released)
    for (const [reqId, holds] of holdsByReq.entries()) {
      if (settlementsByReq.has(reqId) || refundsByReq.has(reqId)) continue;
      const req = await this.store.findRequestRecordById(reqId);
      if (!req) {
        discrepancies.push({
          type: 'ORPHAN_RESERVATION',
          severity: 'HIGH',
          entityType: 'request_record',
          entityId: reqId,
          message: `RESERVE_HOLD exists (${holds.map((h) => h.txId).join(', ')}) but RequestRecord is missing.`,
          recommendedAction:
            'Check audit trail and database integrity; post an authorized compensating release only after confirming no upstream execution.',
          autoCorrectable: false,
        });
        continue;
      }
      if (
        req.state !== 'SETTLED' &&
        req.state !== 'RELEASED' &&
        req.state !== 'UNKNOWN_REQUIRES_RECONCILIATION' &&
        now.getTime() - req.createdAt.getTime() > orphanThresholdMs
      ) {
        discrepancies.push({
          type: 'ORPHAN_RESERVATION',
          severity: 'MEDIUM',
          entityType: 'request_record',
          entityId: req.id,
          message: `Open reservation stuck in state ${req.state} for longer than ${orphanThresholdMs}ms.`,
          recommendedAction:
            'Confirm whether upstream provider received the request; run sweeper only for pre-dispatch FUNDS_RESERVED states.',
          autoCorrectable: false,
        });
      }
    }

    // Surface unresolved UNKNOWN_REQUIRES_RECONCILIATION holds for review
    for (const req of unresolved) {
      discrepancies.push({
        type: 'UNKNOWN_OUTCOME_HELD',
        severity: 'MEDIUM',
        entityType: 'request_record',
        entityId: req.id,
        message: `Held reservation (${req.reservedAmountMinor.toString()} ${req.currency}) awaiting manual reconciliation.`,
        recommendedAction:
          'Verify provider usage logs/dashboard externally, then explicitly settle or release via authorized reconciliation endpoint.',
        autoCorrectable: false,
      });
    }

    const criticalCount = discrepancies.filter((d) => d.severity === 'CRITICAL').length;
    return {
      generatedAt: now.toISOString(),
      readOnly: true,
      baseReport,
      discrepancyCount: discrepancies.length,
      criticalCount,
      discrepancies,
      isHealthy: baseReport.isBalanced && criticalCount === 0,
    };
  }
}
