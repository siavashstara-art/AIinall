# AIinALL — Request Recovery Report (Execution Package 02 / Script 03)

**Status:** `PASS` (Lifecycle, Startup Recovery & Sweeper Verified in Memory) | `BLOCKED` (Real PostgreSQL Multi-Instance Verification)
**Date:** 2026-12-19

## 1. Request Lifecycle Recovery Guarantees

| Failure / Outcome Class | State Transition | Financial Action | Verification | Status |
|---|---|---|---|---|
| Definitely failed before provider dispatch (`FUNDS_RESERVED` older than `preDispatchStaleMs`) | `FUNDS_RESERVED -> FAILED -> RELEASED` | Releases reserved hold exactly once (`sweeper-release:<requestId>`) | `npm run recovery:test` #1, #5; `ai-router-safety.test.ts` #9 | `PASS` |
| Definitely succeeded | `PROVIDER_SUBMITTED -> SETTLED` | Exact single settlement debit | `npm run backend:test` #5 | `PASS` |
| Definitely failed after validation / provider non-uncertain error | `-> FAILED -> RELEASED` | Releases hold once; duplicate release rejected | `npm run backend:test` #6; `npm run reliability:test` #7 | `PASS` |
| Unknown / ambiguous in-flight timeout or disconnect | `PROVIDER_SUBMITTED / STREAMING -> UNKNOWN_REQUIRES_RECONCILIATION` | **Preserves** reserved hold; never auto-refunds or auto-retries | `npm run reliability:test` #4; `npm run recovery:test` #1, #5 | `PASS` |
| Existing `UNKNOWN_REQUIRES_RECONCILIATION` across repeated sweeper runs | Unchanged | Never auto-released regardless of age | `npm run recovery:test` #5 | `PASS` |

## 2. Startup Recovery & StaleRequestSweeper Verification
- **Startup pass (`backend/src/server.ts`):** After `app.listen(...)`, starts `services.sweeper.start(config.sweeper.intervalMs)` and triggers a non-blocking `void services.sweeper.runOnce()` recovery pass with structured Pino logging (does not block readiness unnecessarily).
- **Concurrency & Graceful Shutdown (`backend/src/modules/routing/sweeper.ts` & `backend/src/app.ts`):**
  - Overlap guard (`skippedDueToOverlap: true`) verified (`npm run reliability:test` #6).
  - Transactional state checks + deterministic idempotency keys prevent duplicate recovery (`npm run recovery:test` #5).
  - `await sweeper.stopAndDrain()` wired into Fastify `onClose` hook (`backend/src/app.ts` line 240).
  - Audit trail recorded per swept request (`routing.sweeper.released_pre_dispatch`, `routing.sweeper.marked_unknown_in_flight`).
  - Non-secret `workers.staleRequestSweeper` telemetry exposed on `GET /api/v1/health` (`backend/src/modules/health-checks/index.ts`, verified by `npm run recovery:test` #8).

## 3. Executed Commands & Exit Codes
- `npm run recovery:test` — Exit `0` (`8/8 PASS`)
- `npm run reliability:test` — Exit `0` (`9/9 PASS`)
- `npx tsx --test backend/tests/ai-router-safety.test.ts` — Exit `0` (`10/10 PASS`)
- `npm run postgres:test` — Exit `0` (`0 PASS / 0 FAIL / 5 SKIPPED — BLOCKED`)

## 4. Remaining Blocker
- Multi-process PostgreSQL locking (`FOR UPDATE`) and crash-recovery replay on real PostgreSQL remain **`BLOCKED`** pending `TEST_DATABASE_URL`.
