import type { AuditLogService } from '../audit-logs/service.js';
import { redactSecrets } from '../providers/contracts.js';
import type { DataStore } from '../database/types.js';
import { assertValidStateTransition } from '../ledger/lifecycle.js';
import type { LedgerService } from '../ledger/service.js';

export interface StaleRequestSweeperOptions {
  /** Age after which a pre-dispatch FUNDS_RESERVED request is assumed abandoned and safely released. */
  preDispatchStaleMs?: number;
  /** Age after which an in-flight PROVIDER_SUBMITTED/STREAMING request is marked UNKNOWN_REQUIRES_RECONCILIATION. */
  inFlightDeadlineMs?: number;
  /** Max rows processed per sweep pass. */
  batchLimit?: number;
  /** Optional structured info logger for lifecycle and sweep summaries. */
  onLogInfo?: (message: string, meta?: Record<string, unknown>) => void;
  /** Optional error logger (defaults to console.error). */
  onLogError?: (message: string, meta?: Record<string, unknown>) => void;
}

export interface StaleSweepSummary {
  skippedDueToOverlap: boolean;
  releasedPreDispatchCount: number;
  markedUnknownInFlightCount: number;
  errors: Array<{ requestId: string; message: string }>;
}

export interface StaleSweeperStatus {
  started: boolean;
  running: boolean;
  intervalMs: number | null;
  lastRunAt: string | null;
  lastSummary: StaleSweepSummary | null;
  totalRuns: number;
}

const DEFAULT_PRE_DISPATCH_STALE_MS = 5 * 60_000;
const DEFAULT_IN_FLIGHT_DEADLINE_MS = 2 * 60_000;
const DEFAULT_BATCH_LIMIT = 100;

/**
 * Overlap-guarded stale request sweeper with graceful drain shutdown.
 *
 * Financial safety invariants:
 * - Pre-dispatch FUNDS_RESERVED (never submitted to upstream): safely transitions to FAILED and releases hold once.
 * - In-flight PROVIDER_SUBMITTED / STREAMING past deadline: marks UNKNOWN_REQUIRES_RECONCILIATION (keeps hold!).
 * - UNKNOWN_REQUIRES_RECONCILIATION: NEVER auto-released regardless of age; requires explicit human/financial reconciliation.
 *
 * Multi-instance safety:
 * - Every request transition executes atomically inside `store.runTransaction(...)` checking current state,
 *   paired with deterministic idempotency keys (`sweeper-release:${requestId}`) in LedgerService and
 *   PostgreSQL row-level `FOR UPDATE` wallet locking.
 */
export class StaleRequestSweeper {
  private readonly preDispatchStaleMs: number;
  private readonly inFlightDeadlineMs: number;
  private readonly batchLimit: number;
  private readonly onLogInfo: (message: string, meta?: Record<string, unknown>) => void;
  private readonly onLogError: (message: string, meta?: Record<string, unknown>) => void;
  private inProgress = false;
  private timer: NodeJS.Timeout | null = null;
  private intervalMs: number | null = null;
  private activeRunPromise: Promise<StaleSweepSummary> | null = null;
  private lastRunAt: string | null = null;
  private lastSummary: StaleSweepSummary | null = null;
  private totalRuns = 0;

  constructor(
    private readonly store: DataStore,
    private readonly ledger: LedgerService,
    private readonly audit: AuditLogService,
    options?: StaleRequestSweeperOptions,
  ) {
    this.preDispatchStaleMs = Math.max(1_000, options?.preDispatchStaleMs ?? DEFAULT_PRE_DISPATCH_STALE_MS);
    this.inFlightDeadlineMs = Math.max(1_000, options?.inFlightDeadlineMs ?? DEFAULT_IN_FLIGHT_DEADLINE_MS);
    this.batchLimit = Math.min(Math.max(1, options?.batchLimit ?? DEFAULT_BATCH_LIMIT), 500);
    this.onLogInfo = options?.onLogInfo ?? (() => undefined);
    this.onLogError =
      options?.onLogError ?? ((msg, meta) => console.error(`[stale-sweeper] ${msg}`, meta ?? {}));
  }

  public isRunning(): boolean {
    return this.inProgress;
  }

  public isStarted(): boolean {
    return this.timer !== null;
  }

  public getStatus(): StaleSweeperStatus {
    return {
      started: this.timer !== null,
      running: this.inProgress,
      intervalMs: this.intervalMs,
      lastRunAt: this.lastRunAt,
      lastSummary: this.lastSummary,
      totalRuns: this.totalRuns,
    };
  }

  public start(intervalMs = 60_000): void {
    if (this.timer) return;
    const safeInterval = Math.max(5_000, intervalMs);
    this.intervalMs = safeInterval;
    this.timer = setInterval(() => {
      void this.runOnce().catch((err) => {
        this.onLogError('Scheduled sweep failed', {
          error: err instanceof Error ? redactSecrets(err.message) : 'unknown_error',
        });
      });
    }, safeInterval);
    this.timer.unref?.();
    this.onLogInfo('StaleRequestSweeper started', {
      intervalMs: safeInterval,
      preDispatchStaleMs: this.preDispatchStaleMs,
      inFlightDeadlineMs: this.inFlightDeadlineMs,
      batchLimit: this.batchLimit,
    });
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.onLogInfo('StaleRequestSweeper stopped', { totalRuns: this.totalRuns });
    }
  }

  public async stopAndDrain(): Promise<void> {
    this.stop();
    if (this.activeRunPromise) {
      await this.activeRunPromise.catch(() => undefined);
    }
  }

  public async runOnce(now: Date = new Date()): Promise<StaleSweepSummary> {
    if (this.inProgress) {
      return {
        skippedDueToOverlap: true,
        releasedPreDispatchCount: 0,
        markedUnknownInFlightCount: 0,
        errors: [],
      };
    }

    this.inProgress = true;
    const runPromise = this.executeSweepPass(now);
    this.activeRunPromise = runPromise;
    try {
      const summary = await runPromise;
      this.lastRunAt = now.toISOString();
      this.lastSummary = summary;
      this.totalRuns += 1;
      if (
        summary.releasedPreDispatchCount > 0 ||
        summary.markedUnknownInFlightCount > 0 ||
        summary.errors.length > 0
      ) {
        this.onLogInfo('StaleRequestSweeper pass completed', {
          releasedPreDispatchCount: summary.releasedPreDispatchCount,
          markedUnknownInFlightCount: summary.markedUnknownInFlightCount,
          errorCount: summary.errors.length,
        });
      }
      return summary;
    } finally {
      this.activeRunPromise = null;
      this.inProgress = false;
    }
  }

  private async executeSweepPass(now: Date): Promise<StaleSweepSummary> {
    const summary: StaleSweepSummary = {
      skippedDueToOverlap: false,
      releasedPreDispatchCount: 0,
      markedUnknownInFlightCount: 0,
      errors: [],
    };

    {
      // Rule A: Pre-dispatch FUNDS_RESERVED older than preDispatchStaleMs -> FAILED -> RELEASED once.
      const preDispatchCutoff = new Date(now.getTime() - this.preDispatchStaleMs);
      const staleReserved = await this.store.listStaleRequests({
        states: ['FUNDS_RESERVED'],
        olderThan: preDispatchCutoff,
        limit: this.batchLimit,
      });

      for (const req of staleReserved) {
        try {
          const transitioned = await this.store.runTransaction(async (tx) => {
            const current = await tx.findRequestRecordById(req.id);
            if (!current || current.state !== 'FUNDS_RESERVED') return false;
            assertValidStateTransition(current.state, 'FAILED');
            await tx.updateRequestRecord(current.id, {
              state: 'FAILED',
              errorCode: 'PRE_DISPATCH_EXPIRED',
              errorMessage: 'Pre-dispatch reservation expired before upstream provider submission.',
            });
            return true;
          });

          if (!transitioned) continue;

          await this.ledger.releaseReservation(
            {
              requestRecordId: req.id,
              idempotencyKey: `sweeper-release:${req.id}`,
              reason: 'Stale pre-dispatch FUNDS_RESERVED reservation released by sweeper',
            },
            {
              actorUserId: null,
              correlationId: req.correlationId,
            },
          );

          await this.audit
            .record({
              actorUserId: null,
              action: 'routing.sweeper.released_pre_dispatch',
              resourceType: 'request_record',
              resourceId: req.id,
              correlationId: req.correlationId,
              outcome: 'SUCCESS',
              metadata: {
                previousState: 'FUNDS_RESERVED',
                reservedAmountMinor: req.reservedAmountMinor.toString(),
                currency: req.currency,
              },
            })
            .catch((auditErr) => {
              this.onLogError('Non-fatal sweeper audit failure (pre-dispatch release)', {
                requestId: req.id,
                error: auditErr instanceof Error ? redactSecrets(auditErr.message) : 'unknown_error',
              });
            });

          summary.releasedPreDispatchCount += 1;
        } catch (err) {
          const message = err instanceof Error ? redactSecrets(err.message) : 'unknown_error';
          summary.errors.push({ requestId: req.id, message });
          this.onLogError('Failed to release stale pre-dispatch request', {
            requestId: req.id,
            error: message,
          });
        }
      }

      // Rule B: In-flight PROVIDER_SUBMITTED or STREAMING older than inFlightDeadlineMs
      //         -> UNKNOWN_REQUIRES_RECONCILIATION (NEVER auto-release!).
      const inFlightCutoff = new Date(now.getTime() - this.inFlightDeadlineMs);
      const staleInFlight = await this.store.listStaleRequests({
        states: ['PROVIDER_SUBMITTED', 'STREAMING'],
        olderThan: inFlightCutoff,
        limit: this.batchLimit,
      });

      for (const req of staleInFlight) {
        try {
          const marked = await this.store.runTransaction(async (tx) => {
            const current = await tx.findRequestRecordById(req.id);
            if (!current || (current.state !== 'PROVIDER_SUBMITTED' && current.state !== 'STREAMING')) {
              return null;
            }
            assertValidStateTransition(current.state, 'UNKNOWN_REQUIRES_RECONCILIATION');
            const updated = await tx.updateRequestRecord(current.id, {
              state: 'UNKNOWN_REQUIRES_RECONCILIATION',
              errorCode: 'UPSTREAM_NETWORK_UNCERTAIN',
              errorMessage: 'In-flight request exceeded deadline; held for manual reconciliation.',
            });
            return { previousState: current.state, updated };
          });

          if (!marked) continue;

          await this.audit
            .record({
              actorUserId: null,
              action: 'routing.sweeper.marked_unknown_in_flight',
              resourceType: 'request_record',
              resourceId: req.id,
              correlationId: req.correlationId,
              outcome: 'FAILURE',
              metadata: {
                previousState: marked.previousState,
                nextState: marked.updated.state,
                reservedAmountMinor: req.reservedAmountMinor.toString(),
                currency: req.currency,
              },
            })
            .catch((auditErr) => {
              this.onLogError('Non-fatal sweeper audit failure (in-flight unknown)', {
                requestId: req.id,
                error: auditErr instanceof Error ? redactSecrets(auditErr.message) : 'unknown_error',
              });
            });

          summary.markedUnknownInFlightCount += 1;
        } catch (err) {
          const message = err instanceof Error ? redactSecrets(err.message) : 'unknown_error';
          summary.errors.push({ requestId: req.id, message });
          this.onLogError('Failed to mark stale in-flight request unknown', {
            requestId: req.id,
            error: message,
          });
        }
      }

      // Rule C: UNKNOWN_REQUIRES_RECONCILIATION is intentionally NEVER touched or auto-released.
      return summary;
    }
  }
}
