# AIinALL — Financial Integrity Report (Execution Package 01 / Script 02)

**Status:** `PASS` (In-Memory Double-Entry, BigInt & Idempotency Verified) | `BLOCKED` (Live PostgreSQL Concurrency Verification)
**Date:** 2026-12-19

## 1. Double-Entry Ledger & Financial Safeguards

| Invariant / Control | Implementation File(s) | Verification Evidence | Status |
|---|---|---|---|
| Pure `BigInt` minor-unit arithmetic (zero floating-point drift) | `backend/src/modules/ledger/service.ts`, `backend/src/modules/routing/economics.ts` | `npm run backend:test` #3; `npm run voice:test` #1; `npm run recovery:test` #3; `npm run i18n:test` #4 | `PASS` |
| Balanced debit/credit entries per transaction | `backend/src/modules/ledger/service.ts` (`generateReconciliationReport`) | `npm run reliability:test` #4, #7; `npm run voice:test` #6 | `PASS` |
| Unauthorized negative balance, non-positive entry & currency-mismatch detection | `backend/src/modules/ledger/service.ts` | `npm run backend:test` #3; `npm run reliability:test` #7 | `PASS` |
| Duplicate settlement protection & refund bounds (exact hold release, duplicate release blocked) | `backend/src/modules/ledger/service.ts` | `npm run backend:test` #5, #6; `npm run reliability:test` #7 | `PASS` |
| **Package 01:** `reserveForRequestInTx` rejects conflicting idempotency-key reuse (`transactionType`, `requestRecordId`, `currency`, `amountMinor` -> `409 IDEMPOTENCY_CONFLICT`) | `backend/src/modules/ledger/service.ts` (lines 356–372) | `npm run security:test` #11 | `PASS` |
| **Package 01:** `releaseReservationInTx` rejects conflicting idempotency-key reuse (`transactionType`, `requestRecordId` -> `409 IDEMPOTENCY_CONFLICT`) | `backend/src/modules/ledger/service.ts` (lines 800–815) | `npm run security:test` #11 | `PASS` |
| **Package 01:** `reserveForRequestInTx` rejects missing, revoked, non-`ACTIVE`, or expired API keys (`401 UNAUTHORIZED`) | `backend/src/modules/ledger/service.ts` (lines 379–391) | `npm run security:test` #6, #10 | `PASS` |
| Conflicting `creditWallet` / `createCompensatingAdjustment` idempotency reuse rejected (`409 IDEMPOTENCY_CONFLICT`) | `backend/src/modules/ledger/service.ts` | `npm run reliability:test` #7 | `PASS` |
| Uncertain provider outcomes preserve `UNKNOWN_REQUIRES_RECONCILIATION` hold (no auto-refund, no double execution) | `backend/src/modules/routing/index.ts`, `backend/src/modules/routing/sweeper.ts` | `npm run reliability:test` #4; `ai-router-safety.test.ts` #9; `npm run recovery:test` #1 | `PASS` |
| Pre-dispatch failures release reserved hold once; failed image/video generations consume zero quota | `backend/src/modules/routing/sweeper.ts`, `backend/tests/media-entitlements.test.ts` | `npm run media:test` #3, #5; `ai-router-safety.test.ts` #9 | `PASS` |
| Concurrent overspend & 20-way duplicate settlement on **real PostgreSQL** | `backend/tests/postgres-integration.test.ts` | `npm run postgres:test` (`0 PASS / 0 FAIL / 5 SKIPPED`) | `BLOCKED` |

## 2. V1 Subscription, Media & Accounting Policy Verification
- `FREE` and `BASIC_GO` image/video policies default to disabled (`imageEnabled: false, videoEnabled: false, imageQuotaLimit: 0, videoQuotaLimit: 0`) in `backend/src/modules/database/seeds.ts` lines 856–882.
- `PLUS` (`8` images / `3` videos) and `PRO` (`12` images / `8` videos) are enabled with configurable quotas and paid overage wired to the wallet & double-entry ledger (`npm run media:test`: `6/6 PASS`).
- Subscription revenue, provider API expenses, and free promotional credits remain tracked separately (`referenceType` / economics tracking in `backend/src/modules/routing/economics.ts`). Missing provider cost data is labeled `UNVERIFIED` rather than assumed zero (`npm run recovery:test` #3).

## 3. Executed Commands & Exit Codes
- `npm run security:test` — Exit code `0` (`11/11 PASS`)
- `npm run reliability:test` — Exit code `0` (`9/9 PASS`)
- `npm run recovery:test` — Exit code `0` (`4/4 PASS`)
- `npm run backend:test` — Exit code `0` (`13/13 PASS`)
- `npm run voice:test` — Exit code `0` (`7/7 PASS`)
- `npm run media:test` — Exit code `0` (`6/6 PASS`)
- `npm run postgres:test` — Exit code `0` (`0 PASS / 0 FAIL / 5 SKIPPED — BLOCKED`)

## 4. Remaining Financial Verification Blockers
- Real PostgreSQL `FOR UPDATE` wallet-row locking, `P2034` serialization retry under contention, and multi-worker duplicate settlement prevention are **`BLOCKED`** until `TEST_DATABASE_URL` is provisioned.
- Payment gateway settlement integration is not yet connected/verified (no real payments processed in this package).
