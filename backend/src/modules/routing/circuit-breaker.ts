import type { DataStore } from '../database/types.js';
import type { NormalizedProviderError } from '../providers/contracts.js';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface ProviderCircuitSnapshot {
  providerCode: string;
  state: CircuitState;
  consecutiveFailures: number;
  failureThreshold: number;
  recoveryIntervalMs: number;
  openedAtMs: number | null;
  lastFailureAtMs: number | null;
  lastFailureCode: string | null;
  lastSuccessAtMs: number | null;
  halfOpenInFlight: number;
  totalTrips: number;
}

export interface CircuitBeforeRequestResult {
  allowed: boolean;
  state: CircuitState;
  isTrial: boolean;
  retryAfterMs: number;
}

export interface ProviderCircuitBreakerOptions {
  /** Number of consecutive provider-availability failures required to trip CLOSED -> OPEN. */
  failureThreshold?: number;
  /** Cooldown interval (ms) in OPEN before transitioning to HALF_OPEN for a trial request. */
  recoveryIntervalMs?: number;
  /** Maximum concurrent trial requests permitted in HALF_OPEN (default: 1). */
  halfOpenMaxInFlight?: number;
  /** Optional clock override for deterministic tests. */
  nowMs?: () => number;
  /** Optional DataStore-backed shared state persistence (system_configs key, zero Redis needed). */
  sharedStore?: DataStore;
  /** Optional structured logger for state transitions. */
  onTransition?: (event: {
    providerCode: string;
    from: CircuitState;
    to: CircuitState;
    reason: string;
    consecutiveFailures: number;
  }) => void;
}

interface InternalCircuitEntry {
  state: CircuitState;
  consecutiveFailures: number;
  openedAtMs: number | null;
  lastFailureAtMs: number | null;
  lastFailureCode: string | null;
  lastSuccessAtMs: number | null;
  halfOpenInFlight: number;
  totalTrips: number;
}

const SHARED_CONFIG_KEY = 'routing.circuit_breaker.state';

const NON_TRIPPING_ERROR_CODES = new Set<string>([
  'UPSTREAM_BAD_REQUEST',
  'UPSTREAM_AUTH_ERROR',
]);

export function isCircuitTrippingError(error: Pick<NormalizedProviderError, 'code' | 'isCustomerAuth'>): boolean {
  if (error.isCustomerAuth) return false;
  if (NON_TRIPPING_ERROR_CODES.has(error.code)) return false;
  return true;
}

/**
 * Production Circuit Breaker controlling real provider execution.
 *
 * State machine:
 *   CLOSED --(consecutiveFailures >= failureThreshold)--> OPEN
 *   OPEN   --(now >= openedAt + recoveryIntervalMs)------> HALF_OPEN (single controlled trial)
 *   HALF_OPEN --(trial succeeds)-------------------------> CLOSED
 *   HALF_OPEN --(trial fails)----------------------------> OPEN
 *
 * Multi-instance coordination:
 *   When `sharedStore` is provided, state transitions are also persisted asynchronously to
 *   `system_configs` (`routing.circuit_breaker.state`) and can be hydrated via `syncFromSharedStore()`.
 *   No Redis or extra infrastructure is introduced.
 */
export class ProviderCircuitBreaker {
  private readonly entries = new Map<string, InternalCircuitEntry>();
  private readonly defaultFailureThreshold: number;
  private readonly recoveryIntervalMs: number;
  private readonly halfOpenMaxInFlight: number;
  private readonly nowMs: () => number;
  private readonly sharedStore?: DataStore;
  private readonly onTransition?: ProviderCircuitBreakerOptions['onTransition'];

  constructor(options?: ProviderCircuitBreakerOptions) {
    this.defaultFailureThreshold = Math.min(Math.max(options?.failureThreshold ?? 5, 1), 50);
    this.recoveryIntervalMs = Math.max(50, options?.recoveryIntervalMs ?? 30_000);
    this.halfOpenMaxInFlight = Math.min(Math.max(options?.halfOpenMaxInFlight ?? 1, 1), 5);
    this.nowMs = options?.nowMs ?? (() => Date.now());
    this.sharedStore = options?.sharedStore;
    this.onTransition = options?.onTransition;
  }

  private getOrCreate(providerCode: string): InternalCircuitEntry {
    let entry = this.entries.get(providerCode);
    if (!entry) {
      entry = {
        state: 'CLOSED',
        consecutiveFailures: 0,
        openedAtMs: null,
        lastFailureAtMs: null,
        lastFailureCode: null,
        lastSuccessAtMs: null,
        halfOpenInFlight: 0,
        totalTrips: 0,
      };
      this.entries.set(providerCode, entry);
    }
    return entry;
  }

  private transition(
    providerCode: string,
    entry: InternalCircuitEntry,
    next: CircuitState,
    reason: string,
  ): void {
    const prev = entry.state;
    if (prev === next) return;
    entry.state = next;
    this.onTransition?.({
      providerCode,
      from: prev,
      to: next,
      reason,
      consecutiveFailures: entry.consecutiveFailures,
    });
  }

  private persistSnapshotBestEffort(): void {
    if (!this.sharedStore) return;
    const payload = this.getAllSnapshots();
    void this.sharedStore
      .upsertSystemConfig({
        key: SHARED_CONFIG_KEY,
        category: 'ROUTING',
        valueJson: payload,
        description: 'Persisted provider circuit breaker snapshots for multi-instance visibility.',
        isSensitive: false,
        updatedByUserId: null,
      })
      .catch(() => {
        // Non-fatal: never block routing execution if snapshot persistence fails.
      });
  }

  /**
   * Hydrate breaker snapshots from shared `system_configs` storage (optional multi-instance startup sync).
   */
  public async syncFromSharedStore(): Promise<void> {
    if (!this.sharedStore) return;
    const record = await this.sharedStore.findSystemConfig(SHARED_CONFIG_KEY).catch(() => null);
    if (!record || !Array.isArray(record.valueJson)) return;
    for (const raw of record.valueJson) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Partial<ProviderCircuitSnapshot>;
      if (typeof item.providerCode !== 'string' || !item.providerCode) continue;
      if (item.state !== 'CLOSED' && item.state !== 'OPEN' && item.state !== 'HALF_OPEN') continue;
      const existing = this.getOrCreate(item.providerCode);
      const remoteOpened = typeof item.openedAtMs === 'number' ? item.openedAtMs : null;
      if (item.state === 'OPEN' && remoteOpened !== null) {
        if (existing.state !== 'OPEN' || (existing.openedAtMs ?? 0) < remoteOpened) {
          existing.state = 'OPEN';
          existing.openedAtMs = remoteOpened;
          existing.consecutiveFailures = Math.max(
            existing.consecutiveFailures,
            typeof item.consecutiveFailures === 'number' ? item.consecutiveFailures : 0,
          );
          existing.lastFailureAtMs =
            typeof item.lastFailureAtMs === 'number' ? item.lastFailureAtMs : remoteOpened;
          existing.lastFailureCode =
            typeof item.lastFailureCode === 'string' ? item.lastFailureCode : null;
          existing.halfOpenInFlight = 0;
        }
      }
    }
  }

  /**
   * Check whether a call to `providerCode` is permitted right now.
   * Atomically promotes OPEN -> HALF_OPEN when the recovery interval elapses and enforces
   * `halfOpenMaxInFlight` so concurrent callers cannot stampede a recovering provider.
   */
  public beforeRequest(
    providerCode: string,
    overrideNowMs?: number,
  ): CircuitBeforeRequestResult {
    const now = overrideNowMs ?? this.nowMs();
    const entry = this.getOrCreate(providerCode);

    if (entry.state === 'CLOSED') {
      return { allowed: true, state: 'CLOSED', isTrial: false, retryAfterMs: 0 };
    }

    if (entry.state === 'OPEN') {
      const openedAt = entry.openedAtMs ?? now;
      const elapsed = now - openedAt;
      if (elapsed >= this.recoveryIntervalMs) {
        this.transition(providerCode, entry, 'HALF_OPEN', 'recovery_interval_elapsed');
        entry.halfOpenInFlight = 1;
        this.persistSnapshotBestEffort();
        return { allowed: true, state: 'HALF_OPEN', isTrial: true, retryAfterMs: 0 };
      }
      return {
        allowed: false,
        state: 'OPEN',
        isTrial: false,
        retryAfterMs: Math.max(0, this.recoveryIntervalMs - elapsed),
      };
    }

    // HALF_OPEN: strict concurrency guard for controlled trial request(s).
    if (entry.halfOpenInFlight < this.halfOpenMaxInFlight) {
      entry.halfOpenInFlight += 1;
      return { allowed: true, state: 'HALF_OPEN', isTrial: true, retryAfterMs: 0 };
    }
    return {
      allowed: false,
      state: 'HALF_OPEN',
      isTrial: false,
      retryAfterMs: this.recoveryIntervalMs,
    };
  }

  /**
   * Record a successful provider response (or close a HALF_OPEN trial back to CLOSED).
   */
  public recordSuccess(providerCode: string, overrideNowMs?: number): void {
    const now = overrideNowMs ?? this.nowMs();
    const entry = this.getOrCreate(providerCode);
    const wasNonClosed = entry.state !== 'CLOSED' || entry.consecutiveFailures > 0;
    entry.consecutiveFailures = 0;
    entry.halfOpenInFlight = 0;
    entry.openedAtMs = null;
    entry.lastSuccessAtMs = now;
    this.transition(providerCode, entry, 'CLOSED', 'provider_call_succeeded');
    if (wasNonClosed) {
      this.persistSnapshotBestEffort();
    }
  }

  /**
   * Record a provider failure. Customer auth errors and client 4xx bad requests do NOT trip the circuit.
   */
  public recordFailure(
    providerCode: string,
    error: Pick<NormalizedProviderError, 'code' | 'isCustomerAuth'>,
    options?: { threshold?: number; isTrial?: boolean; nowMs?: number },
  ): void {
    const now = options?.nowMs ?? this.nowMs();
    const threshold = Math.min(Math.max(options?.threshold ?? this.defaultFailureThreshold, 1), 50);
    const entry = this.getOrCreate(providerCode);

    if (!isCircuitTrippingError(error)) {
      if (options?.isTrial && entry.halfOpenInFlight > 0) {
        entry.halfOpenInFlight -= 1;
      }
      return;
    }

    entry.consecutiveFailures += 1;
    entry.lastFailureAtMs = now;
    entry.lastFailureCode = error.code;

    if (entry.state === 'HALF_OPEN' || options?.isTrial) {
      entry.halfOpenInFlight = 0;
      entry.openedAtMs = now;
      entry.totalTrips += 1;
      this.transition(providerCode, entry, 'OPEN', `half_open_trial_failed:${error.code}`);
      this.persistSnapshotBestEffort();
      return;
    }

    if (entry.state === 'CLOSED' && entry.consecutiveFailures >= threshold) {
      entry.halfOpenInFlight = 0;
      entry.openedAtMs = now;
      entry.totalTrips += 1;
      this.transition(providerCode, entry, 'OPEN', `failure_threshold_reached:${error.code}`);
      this.persistSnapshotBestEffort();
    }
  }

  /**
   * Release a HALF_OPEN trial slot without recording a failure (e.g., cancelled before dispatch).
   */
  public releaseTrialSlot(providerCode: string): void {
    const entry = this.entries.get(providerCode);
    if (!entry) return;
    if (entry.halfOpenInFlight > 0) {
      entry.halfOpenInFlight -= 1;
    }
  }

  public getSnapshot(providerCode: string, thresholdOverride?: number): ProviderCircuitSnapshot {
    const entry = this.getOrCreate(providerCode);
    return {
      providerCode,
      state: entry.state,
      consecutiveFailures: entry.consecutiveFailures,
      failureThreshold: thresholdOverride ?? this.defaultFailureThreshold,
      recoveryIntervalMs: this.recoveryIntervalMs,
      openedAtMs: entry.openedAtMs,
      lastFailureAtMs: entry.lastFailureAtMs,
      lastFailureCode: entry.lastFailureCode,
      lastSuccessAtMs: entry.lastSuccessAtMs,
      halfOpenInFlight: entry.halfOpenInFlight,
      totalTrips: entry.totalTrips,
    };
  }

  public getAllSnapshots(): ProviderCircuitSnapshot[] {
    return [...this.entries.keys()].map((code) => this.getSnapshot(code));
  }

  public reset(providerCode?: string): void {
    if (providerCode) {
      this.entries.delete(providerCode);
    } else {
      this.entries.clear();
    }
  }
}
