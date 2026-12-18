import { AppError } from '../configuration/errors.js';
import type { RequestLifecycleState } from '../database/types.js';

/**
 * Exhaustive Request Lifecycle State Machine.
 * Every state transition is explicitly validated; illegal transitions are rejected.
 *
 * Key safety invariants:
 * - Network disconnects during PROVIDER_SUBMITTED or STREAMING must transition to
 *   UNKNOWN_REQUIRES_RECONCILIATION rather than automatically assuming FAILED/RELEASED.
 * - SETTLED and RELEASED are terminal states (preventing duplicate settlement or duplicate refund).
 * - UNKNOWN_REQUIRES_RECONCILIATION can ONLY transition to SETTLED or RELEASED via explicit reconciliation.
 */
export const ALLOWED_LIFECYCLE_TRANSITIONS: Record<
  RequestLifecycleState,
  readonly RequestLifecycleState[]
> = {
  CREATED: ['VALIDATED', 'FAILED'],
  VALIDATED: ['COST_ESTIMATED', 'FAILED'],
  COST_ESTIMATED: ['FUNDS_RESERVED', 'FAILED'],
  FUNDS_RESERVED: ['PROVIDER_SUBMITTED', 'FAILED', 'RELEASED'],
  PROVIDER_SUBMITTED: ['STREAMING', 'COMPLETED', 'FAILED', 'UNKNOWN_REQUIRES_RECONCILIATION'],
  STREAMING: ['COMPLETED', 'FAILED', 'UNKNOWN_REQUIRES_RECONCILIATION'],
  COMPLETED: ['SETTLED'],
  FAILED: ['RELEASED'],
  UNKNOWN_REQUIRES_RECONCILIATION: ['SETTLED', 'RELEASED'],
  SETTLED: [],
  RELEASED: [],
};

export function canTransitionState(
  from: RequestLifecycleState,
  to: RequestLifecycleState,
): boolean {
  return ALLOWED_LIFECYCLE_TRANSITIONS[from].includes(to);
}

export function assertValidStateTransition(
  from: RequestLifecycleState,
  to: RequestLifecycleState,
): void {
  if (!canTransitionState(from, to)) {
    throw new AppError(
      409,
      'INVALID_STATE_TRANSITION',
      `Invalid request lifecycle transition from ${from} to ${to}.`,
      { from, to },
    );
  }
}

export function isTerminalLifecycleState(state: RequestLifecycleState): boolean {
  return state === 'SETTLED' || state === 'RELEASED';
}
