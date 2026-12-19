# AIinALL — Independent Verification, Financial Integrity & Release Readiness Report (SCRIPT 2 OF 2)

**Verification Date**: 2026-12-19  
**Mode**: STRICTLY VERIFICATION-ONLY (zero application source files modified, zero features added, zero deployments executed)  
**Final Release Decision**: **`NOT READY`**

---

## A. Executive Summary

Independent verification of the Script 1 AI Router safety repairs was executed directly against the actual codebase in `/app/applet`. All offline TypeScript builds, unit tests, and `[INTEGRATION-MEMORY]` concurrency/financial checks passed. A single bounded live Gemini probe (`gemini-3.5-flash-lite`) succeeded in 608ms with exact usage metadata (`8` input / `1` output tokens, `providerRequestId: null`). However, the existing live router test (`npm run router:test` test 10 against `gemini-4-hydrogen`) **failed** with `UPSTREAM_TIMEOUT` after `30017.6ms` (exit code `1`), and critical production-readiness gates remain missing or unverifiable in this environment.

Because **no PostgreSQL database** (`DATABASE_URL` unset; `psql`/`postgres`/`docker` absent), **no runtime circuit breaker**, **no runtime canary or commercial-approval enforcement**, **no `StaleRequestSweeper` startup in `server.ts`**, **no DB backup/restore automation**, **no `package-lock.json` for `backend/Dockerfile`**, **no provider env passthrough in `docker-compose.yml`**, **no `P2034` serialization retry/mapping for `SERIALIZABLE` transactions**, **no `OpenAI-compatible` live credentials**, and **no Git repository (`.git` absent)** exist, release is explicitly blocked as **`NOT READY`**.

| Summary Metric | Result |
|---|---|
| Release Decision | **`NOT READY`** |
| Test Suites Passed | 6 suites + 1 bounded live diagnostic + 1 memory concurrency suite + 2 builds |
| Test Suites Failed | 1 suite (`npm run router:test` — test 10 `[LIVE API]` `UPSTREAM_TIMEOUT`, exit 1) |
| `[INTEGRATION-POSTGRES]` Status | **`[NOT RUN]`** (`DATABASE_URL` unset; `psql`/`postgres`/`docker` missing) |
| Live Gemini Status | **Partial** — `gemini-3.5-flash-lite` PASS (608ms, `EXACT` usage); `gemini-4-hydrogen` FAIL (`UPSTREAM_TIMEOUT` 30s) |
| Live OpenAI-Compatible Status | **`[NOT RUN]`** (missing `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY`, `OPENAI_COMPAT_MODEL`) |
| Commercial Approval Status | **NOT ENFORCED / NOT APPROVED** (no admin approval endpoint, not gated in `/api/v1/chat`) |
| Backup & Restore Status | **MISSING / `[NOT RUN]`** (zero `pg_dump`/`pg_restore` scripts or runbooks) |
| Critical / High Defects Found | **1 Critical**, **7 High**, **6 Medium**, **3 Low** |

---

## B. Repository & Environment Audit

- **Runtime**: `/app/applet`, Node.js `v22.24.0`, npm `10.9.9`.
- **Lockfile**: `bun.lock` only (no `package-lock.json`, `yarn.lock`, or `pnpm-lock.yaml`).
- **Missing Host Binaries**: `psql`, `postgres`, `pg_dump`, `pg_restore`, `docker`, `gh` are all absent.
- **Git Metadata**: `.git` directory is absent (`git status --short` exits `128`).
- **Environment Variable Presence** (values intentionally never printed):
  - `DATABASE_URL`: `false`
  - `GEMINI_API_KEY`: `true`
  - `OPENAI_COMPAT_BASE_URL`: `false`
  - `OPENAI_COMPAT_API_KEY`: `false`
  - `OPENAI_COMPAT_MODEL`: `false`
  - `NODE_ENV`: `true`
  - `SESSION_SECRET`: `false`
- **Inspected Core Files**:
  - `backend/src/server.ts`, `backend/src/app.ts`, `backend/src/modules/configuration/env.ts`
  - `backend/src/modules/routing/index.ts`, `backend/src/modules/routing/sweeper.ts`
  - `backend/src/modules/models/index.ts`, `backend/src/modules/health-checks/index.ts`
  - `backend/src/modules/api-keys/index.ts`, `backend/src/modules/authentication/service.ts`
  - `backend/src/modules/administration/index.ts`
  - `backend/src/modules/ledger/service.ts`, `backend/src/modules/ledger/lifecycle.ts`, `backend/src/modules/ledger/money.ts`
  - `backend/src/modules/providers/contracts.ts`, `backend/src/modules/providers/gemini-adapter.ts`, `backend/src/modules/providers/openai-compatible-adapter.ts`
  - `backend/src/modules/database/prisma-store.ts`, `backend/src/modules/database/seeds.ts`
  - `backend/prisma/schema.prisma`, `backend/prisma/migrations/0005_ai_router_safety/migration.sql`
  - `backend/Dockerfile`, `docker-compose.yml`
- **Frontend Secret Scan**: Verified **zero** real API keys or `SESSION_SECRET`/`GEMINI_API_KEY`/`OPENAI_COMPAT_API_KEY` leaks in `src/`. Only documentation placeholder `tvn_live_REPLACE_WITH_YOUR_KEY` in `src/screens/DeveloperApiScreen.tsx:107`.
- **Source Secret Scan**: `grep -rnIE 'AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{20,}|tvn_live_[A-Za-z0-9_-]{16,}' src backend/src backend/tests docs` matched **only** synthetic test fixtures inside `backend/tests/ai-router.test.ts` and `backend/tests/ai-router-safety.test.ts`, plus the placeholder in `DeveloperApiScreen.tsx:107`. Zero production secrets found in code or docs.

### Script 1 Claim Verification

| Script 1 Claim | Independent Verdict | Evidence |
|---|---|---|
| Additive migration `0005_ai_router_safety` defines `model_routes` and `request_attempts` with constraints | **CONFIRMED** (SQL/schema match; DB deploy **`[NOT RUN]`**) | `migration.sql:1-69` matches `schema.prisma:1009-1043` |
| `StaleRequestSweeper` releases pre-dispatch holds once, marks in-flight `UNKNOWN`, never auto-releases `UNKNOWN` | **PARTIAL** — logic verified, **NOT started in `server.ts`** | `sweeper.ts:104-233` correct; `server.ts:1-34` never calls `services.sweeper.start()` |
| `resolveExecutableRoutesForModel` checks capability & never silently maps unknown model IDs | **CONFIRMED** (but ignores `executable` & `commerciallyApprovedAt`) | `routing/index.ts:1103-1151`, `gemini-adapter.ts:192-201`, `openai-compatible-adapter.ts:333-352` |
| `gemini-adapter.ts` sets `store: false`, `automatic_continuation: false`, `retries: { strategy: 'none' }` | **CONFIRMED** | `gemini-adapter.ts:243-249` |
| `models/index.ts` surfaces `visibleToCustomers`, `executable`, `commerciallyApproved` independently | **CONFIRMED** (read-side only; NOT enforced on execution path) | `models/index.ts:29-76` |
| `POST /api/v1/chat` enforces `Idempotency-Key` for API-key auth & rejects customer `providerCode` | **CONFIRMED** (optional for session auth; not on `POST /api/v1/api-keys`) | `routing/index.ts:36,1255-1262`, `api-keys/index.ts:209-222` |
| Non-fatal telemetry/audit failure never drops response or repeats provider call | **CONFIRMED** | `routing/index.ts:305-350` |
| `provider-diagnostics.ts` runs offline & bounded live without exposing secrets | **CONFIRMED** | Both offline and `--live --max-spend-minor=10` succeeded cleanly |
| `npm run router:test` test 10 live Gemini | **FAIL in current run** (was HTTP 503 in Script 1, now `UPSTREAM_TIMEOUT` 30017.6ms on `gemini-4-hydrogen`) | Exit code `1` |

---

## C. Test Evidence Table & Exact Final 40 Lines

### Test Summary Matrix

| # | Test / Check | Evidence Tag | Exact Command | Exit Code | Status | Key Output / Defects |
|---|---|---|---|---|---|---|
| 1 | Backend TypeScript Build | `[MOCK]` / Build | `npm run backend:build` | `0` | **PASS** | `tsc -p backend/tsconfig.json` clean |
| 2 | Root TypeScript Lint | `[MOCK]` / Static | `npm run lint` | `0` | **PASS** | `tsc --noEmit` clean |
| 3 | Offline Provider Diagnostics | `[MOCK]` / Config | `npm run providers:diagnose` | `0` | **PASS** | Gemini configured (`gemini-4-hydrogen`, `gemini-3.5-flash-lite`); OpenAI-compat missing 3 vars |
| 4 | AI Router Safety Suite (10 tests) | `[MOCK]` / `[INTEGRATION-MEMORY]` | `npx tsx --test backend/tests/ai-router-safety.test.ts` | `0` | **PASS** | `10 pass, 0 fail, 0 skipped` |
| 5 | AI Router Suite (tests 1–9) | `[MOCK]` | `npm run router:test` (subtests 1–9) | `1` (suite) | **PASS** (1–9) | Tests 1–9 passed (`[MOCK NETWORK]`) |
| 6 | AI Router Suite (test 10 live) | `[LIVE]` | `npm run router:test` (subtest 10) | `1` | **FAIL** | `UPSTREAM_TIMEOUT` after `30017.6ms` on `gemini-4-hydrogen` |
| 7 | Backend Acceptance Suite (13 tests) | `[INTEGRATION-MEMORY]` | `npm run backend:test` | `0` | **PASS** | `13 pass, 0 fail, 0 skipped` |
| 8 | Voice Quotas Suite (7 tests) | `[INTEGRATION-MEMORY]` | `npm run voice:test` | `0` | **PASS** | `7 pass, 0 fail, 0 skipped` |
| 9 | Media Entitlements Suite (6 tests) | `[INTEGRATION-MEMORY]` | `npm run media:test` | `0` | **PASS** | `6 pass, 0 fail, 0 skipped` |
| 10 | 5-Language i18n Suite (6 tests) | `[INTEGRATION-MEMORY]` | `npm run i18n:test` | `0` | **PASS** | `6 pass, 0 fail, 0 skipped` |
| 11 | Android Release Automation (6 tests) | `[MOCK]` / Static | `npm run android:test` | `0` | **PASS** | `6 pass, 0 fail, 0 skipped` |
| 12 | Bounded Live Gemini Probe (`gemini-3.5-flash-lite`) | `[LIVE]` | `npm run providers:diagnose -- --live --max-spend-minor=10 --model=gemini-3.5-flash-lite` | `0` | **PASS** | `succeeded: true`, `608ms`, `8 in / 1 out` (`EXACT`), `providerRequestId: null` |
| 13 | Bounded Live OpenAI-Compatible Probe | `[NOT RUN]` | (missing `OPENAI_COMPAT_*` env vars) | N/A | **NOT RUN** | Missing `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY`, `OPENAI_COMPAT_MODEL` |
| 14 | 20-Concurrent Settlement + 10-Same-Idem + Rollback + Reconciliation + 1000-Call Micro-Bench | `[INTEGRATION-MEMORY]` | `npx tsx -e '...'` (inline probe) | `0` | **PASS** | 1 settle / 19 `DUPLICATE_SETTLEMENT`; 1 fresh / 9 `IDEMPOTENCY_CONFLICT`; rollback clean; `isBalanced: true` |
| 15 | Production Fail-Closed Config Check | `[MOCK]` | `NODE_ENV=production npx tsx -e 'loadConfig()'` | `0` | **PASS** | Throws `SESSION_SECRET must be set to at least 32 characters in production.` |
| 16 | Source/Docs Secret Pattern Scan | `[MOCK]` / Static | `grep -rnIE 'AIza...\|sk-...\|tvn_live_...' src backend/src backend/tests docs` | `0` | **PASS** | Only test fixtures & `DeveloperApiScreen.tsx:107` placeholder |
| 17 | Prisma `migrate deploy` + PostgreSQL Row Locks (`FOR UPDATE`) + `P2002` + `P2034` + PG Rollback + PG 20-Concurrent Settlements | `[INTEGRATION-POSTGRES]` | (no PG server / `DATABASE_URL` unset) | N/A | **NOT RUN** | Environment lacks `DATABASE_URL`, `psql`, `postgres`, `docker` |
| 18 | Docker Build & Compose Up | `[NOT RUN]` | (no `docker` binary) | N/A | **NOT RUN** | Static audit found **2 High defects** (`backend/Dockerfile`, `docker-compose.yml`) |
| 19 | DB Backup (`pg_dump`) & Restore Verification | `[NOT RUN]` | (no scripts, no `pg_dump`/`pg_restore`) | N/A | **NOT RUN** | Zero backup/restore automation exists |

### Exact Final Lines of Critical Test Runs

#### 1. `npx tsx --test backend/tests/ai-router-safety.test.ts` (exit `0`)
```text
    # Subtest: 5. [INTEGRATION-MEMORY] request_attempts recorded with truthful nullable IDs & costs, unique(requestRecordId, attemptNumber)
    ok 5 - 5. [INTEGRATION-MEMORY] request_attempts recorded with truthful nullable IDs & costs, unique(requestRecordId, attemptNumber)
      ---
      duration_ms: 129.894235
      type: 'test'
      ...
    # Subtest: 6. [INTEGRATION-MEMORY] API key auth, status check, RPM limit, required Idempotency-Key, duplicate dispatch 409, and providerCode disallowed
    ok 6 - 6. [INTEGRATION-MEMORY] API key auth, status check, RPM limit, required Idempotency-Key, duplicate dispatch 409, and providerCode disallowed
      ---
      duration_ms: 176.370698
      type: 'test'
      ...
    # Subtest: 7. [INTEGRATION-MEMORY] Non-fatal audit failure preserves successful provider response & never repeats call
    ok 7 - 7. [INTEGRATION-MEMORY] Non-fatal audit failure preserves successful provider response & never repeats call
      ---
      duration_ms: 20.305498
      type: 'test'
      ...
    # Subtest: 8. [INTEGRATION-MEMORY] Ledger settlement overage audits explicitly; capping option prevents silent extra debit
    ok 8 - 8. [INTEGRATION-MEMORY] Ledger settlement overage audits explicitly; capping option prevents silent extra debit
      ---
      duration_ms: 119.446021
      type: 'test'
      ...
    # Subtest: 9. [INTEGRATION-MEMORY] StaleRequestSweeper releases pre-dispatch holds once, marks in-flight UNKNOWN, NEVER auto-releases UNKNOWN, prevents overlap
    ok 9 - 9. [INTEGRATION-MEMORY] StaleRequestSweeper releases pre-dispatch holds once, marks in-flight UNKNOWN, NEVER auto-releases UNKNOWN, prevents overlap
      ---
      duration_ms: 110.271785
      type: 'test'
      ...
    # Subtest: 10. [INTEGRATION-MEMORY] Capability honesty exposes visibleToCustomers, executable, and commerciallyApproved separately
    ok 10 - 10. [INTEGRATION-MEMORY] Capability honesty exposes visibleToCustomers, executable, and commerciallyApproved separately
      ---
      duration_ms: 25.846864
      type: 'test'
      ...
    1..10
ok 1 - AI Router Safety Repair — Script 1 Verification Suite
  ---
  duration_ms: 1268.489643
  type: 'suite'
  ...
1..1
# tests 10
# suites 1
# pass 10
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 3398.931558
```

#### 2. `npm run router:test` (exit `1`)
```text
    # Subtest: 8. [MOCK NETWORK] Timeout (AbortError) and network failure are classified accurately without fabricating output
    ok 8 - 8. [MOCK NETWORK] Timeout (AbortError) and network failure are classified accurately without fabricating output
      ---
      duration_ms: 106.009967
      type: 'test'
      ...
    # Subtest: 9. [MOCK NETWORK] Disabled adapter in ProviderRegistry is never selected or reported ready via /api/v1/providers/status
    ok 9 - 9. [MOCK NETWORK] Disabled adapter in ProviderRegistry is never selected or reported ready via /api/v1/providers/status
      ---
      duration_ms: 423.635497
      type: 'test'
      ...
    # Subtest: 10. [LIVE API] Real Gemini / OpenAI-compatible connectivity check (skipped when live keys are absent)
    not ok 10 - 10. [LIVE API] Real Gemini / OpenAI-compatible connectivity check (skipped when live keys are absent)
      ---
      duration_ms: 30017.622812
      type: 'test'
      location: '/app/applet/backend/tests/ai-router.test.ts:612:3'
      failureType: 'testCodeFailure'
      error: 'Request timed out: TimeoutError: The operation was aborted due to timeout'
      code: 'UPSTREAM_TIMEOUT'
      name: 'NormalizedProviderError'
      stack: |-
        classifyProviderError (/app/applet/backend/src/modules/providers/contracts.ts:330:12)
        GeminiProviderAdapter.chatComplete (/app/applet/backend/src/modules/providers/gemini-adapter.ts:269:13)
        process.processTicksAndRejections (node:internal/process/task_queues:103:5)
        async TestContext.<anonymous> (/app/applet/backend/tests/ai-router.test.ts:626:19)
        async Test.run (node:internal/test_runner/test:1054:7)
        async Suite.processPendingSubtests (node:internal/test_runner/test:744:7)
      ...
    1..10
not ok 1 - AI Router — Script 2: Provider Management, Fallback, Security & Metering ([MOCK NETWORK] unless labeled LIVE)
  ---
  duration_ms: 33151.709473
  type: 'suite'
  location: '/app/applet/backend/tests/ai-router.test.ts:105:1'
  failureType: 'subtestsFailed'
  error: '1 subtest failed'
  code: 'ERR_TEST_FAILURE'
  ...
1..1
# tests 10
# suites 1
# pass 9
# fail 1
# cancelled 0
# skipped 0
# todo 0
# duration_ms 39485.944497
```

#### 3. `npm run backend:test` (exit `0`)
```text
    # Subtest: 10. SECURITY: Every protected API route strictly rejects unauthenticated requests with 401
    ok 10 - 10. SECURITY: Every protected API route strictly rejects unauthenticated requests with 401
      ---
      duration_ms: 108.91015
      type: 'test'
      ...
    # Subtest: 11. SECURITY OWNERSHIP: Cross-user isolation prevents reading or mutating another user wallet, transactions, or API keys
    ok 11 - 11. SECURITY OWNERSHIP: Cross-user isolation prevents reading or mutating another user wallet, transactions, or API keys
      ---
      duration_ms: 270.156349
      type: 'test'
      ...
    # Subtest: 12. SECURITY SESSION: Expired session token is strictly rejected with 401
    ok 12 - 12. SECURITY SESSION: Expired session token is strictly rejected with 401
      ---
      duration_ms: 135.147074
      type: 'test'
      ...
    # Subtest: 13. SECURITY REDACTION & HEALTH: API responses never expose hashes/secrets and report non-authoritative memory driver honestly
    ok 13 - 13. SECURITY REDACTION & HEALTH: API responses never expose hashes/secrets and report non-authoritative memory driver honestly
      ---
      duration_ms: 202.930543
      type: 'test'
      ...
    1..13
ok 1 - TAVANA AI Backend Foundation — Acceptance & Security Tests
  ---
  duration_ms: 5230.449444
  type: 'suite'
  ...
1..1
# tests 13
# suites 1
# pass 13
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 11500.999568
```

#### 4. `npm run providers:diagnose -- --live --max-spend-minor=10 --model=gemini-3.5-flash-lite` (exit `0`)
```json
{
  "mode": "LIVE",
  "maxSpendMinor": "10",
  "checkedAt": "2026-12-19T20:06:13.724Z",
  "providers": [
    {
      "adapterType": "gemini",
      "providerCode": "google-gemini",
      "configuredHost": "https://generativelanguage.googleapis.com",
      "credentialPresent": true,
      "supportedModelIds": ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
      "selectedUpstreamModel": "gemini-3.5-flash-lite",
      "liveTestExecuted": true,
      "succeeded": true,
      "providerRequestId": null,
      "usage": {
        "inputTokens": 8,
        "outputTokens": 1,
        "totalTokens": 9,
        "meteringStatus": "EXACT"
      },
      "latencyMs": 608,
      "outcomeUncertain": false,
      "maxSpendGuardMinor": "10"
    },
    {
      "adapterType": "openai-compatible",
      "providerCode": null,
      "configuredHost": null,
      "credentialPresent": false,
      "configReady": false,
      "missingFields": ["OPENAI_COMPAT_BASE_URL", "OPENAI_COMPAT_API_KEY", "OPENAI_COMPAT_MODEL"],
      "issues": [],
      "supportedModelIds": [],
      "selectedUpstreamModel": "gemini-3.5-flash-lite",
      "liveTestExecuted": false,
      "succeeded": false,
      "errorCode": "PROVIDER_NOT_CONNECTED",
      "outcomeUncertain": false
    }
  ]
}
```

#### 5. `[INTEGRATION-MEMORY]` Inline Concurrency, Rollback, Reconciliation & Micro-Benchmark Probe (exit `0`)
```json
{
  "tag": "[INTEGRATION-MEMORY]",
  "concurrent20Settlements": {
    "fulfilled": 1,
    "duplicateSettlementRejected": 19,
    "otherErrors": 0,
    "settleTxCountForRequest": 1,
    "usageRecordsForRequest": 1,
    "walletAvailableAfter": "9999990",
    "walletReservedAfter": "0"
  },
  "concurrent10SameIdempotencyKey": {
    "fresh": 1,
    "replayed": 0,
    "idempotencyConflict": 9,
    "otherErrors": 0
  },
  "transactionRollback": {
    "errorCaught": true,
    "walletUnchanged": true,
    "ledgerTxCountUnchanged": true,
    "txCountBeforeRb": 5,
    "txCountAfterRb": 5
  },
  "reconciliation": {
    "generatedAt": "2026-12-19T20:06:14.362Z",
    "currency": "IRR_TOMAN",
    "totalTransactionsChecked": 5,
    "unbalancedTransactionIds": [],
    "walletDiscrepancies": [],
    "unresolvedRequestCount": 0,
    "unresolvedRequestIds": [],
    "isBalanced": true
  },
  "microBenchmark": {
    "note": "Local in-memory router overhead only; NOT PostgreSQL or live-provider throughput.",
    "requests": 1000,
    "concurrency": 50,
    "totalMs": 240.3,
    "rps": 4161.4,
    "errors": 0,
    "p50Ms": 6.093,
    "p95Ms": 15.86,
    "p99Ms": 23.71,
    "heapDeltaMB": -0.34
  }
}
```

---

## D. Model-Routing & Outcome Decision Matrices

### Model-Routing Test Matrix

| Model / Request | Configured Provider | Route / Support Check | Result | Evidence Tag |
|---|---|---|---|---|
| `tavana-fast-lite` -> `gemini-3.5-flash-lite` | `google-gemini` | Mapped in `GEMINI_MODEL_ROUTING_MAP` | **PASS** (608ms, `8 in / 1 out` `EXACT`) | `[LIVE]` |
| `tavana-balanced-core` -> `gemini-4-hydrogen` | `google-gemini` | Mapped in `GEMINI_MODEL_ROUTING_MAP` | **FAIL** (`UPSTREAM_TIMEOUT` 30017.6ms) | `[LIVE]` |
| Unknown model ID | `google-gemini` / `openai-compatible` | Strictly rejected (`UPSTREAM_BAD_REQUEST`), never substituted | **PASS** | `[MOCK]` |
| Fallback model check in `executeWithRoutingAndFallback` | Direct caller | Missing `adapterSupportsModel()` guard before `tryStartAttempt` (adapter throws before HTTP) | **DEFECT (DEF-011)** | Static audit |
| Unapproved route (`commerciallyApprovedAt === null`, `executable === false`) | `model_routes` | **NOT blocked** by `resolveExecutableRoutesForModel` / `POST /api/v1/chat` | **DEFECT (DEF-002)** | Static audit |
| OpenAI-compatible default model | `openai-compatible` | Env vars missing | **`[NOT RUN]`** | Env check |

### Provider Outcome Decision Table (Verified in `backend/src/modules/providers/contracts.ts`)

| Outcome / Error | `retryable` | `fallbackEligible` | `outcomeUncertain` | Financial Action | Verified? |
|---|---|---|---|---|---|
| Customer auth error (`isCustomerAuth`) | `false` | `false` | `false` | Reject / no dispatch | `[MOCK]` PASS |
| Provider `401` / `403` | `false` | `true` | `false` | Release hold if all fail | `[MOCK]` PASS |
| Provider `429` (rate limit) | `true` (bounded, honors `Retry-After`) | `true` | `false` | Release hold if all fail | `[MOCK]` PASS |
| Provider `400` / `404` / `422` | `false` | `false` | `false` | Release hold | `[MOCK]` PASS |
| Provider `503` | `true` | `true` | `false` | Release hold if all fail | `[MOCK]` PASS |
| Provider `500` / `502` / `504` | `false` | `false` | `true` | Hold kept -> `UNKNOWN_REQUIRES_RECONCILIATION` | `[MOCK]` PASS |
| Timeout / Abort after dispatch | `false` | `false` | `true` | Hold kept -> `UNKNOWN_REQUIRES_RECONCILIATION` | `[MOCK]` PASS |
| `ECONNREFUSED` / `ENOTFOUND` / `EAI_AGAIN` | `true` | `true` | `false` | Release hold if all fail | `[MOCK]` PASS |
| `ECONNRESET` / `socket hang up` / `fetch failed` (dispatched) | `false` | `false` | `true` | Hold kept -> `UNKNOWN_REQUIRES_RECONCILIATION` | Static audit |
| Missing pricing after provider success | N/A | N/A | N/A | Leaves state `COMPLETED` (not `UNKNOWN_REQUIRES_RECONCILIATION`), invisible to `listUnresolvedRequests()` | **DEFECT (DEF-012)** |

---

## E. Financial Integrity Verification

- **Integer Arithmetic**: `backend/src/modules/ledger/money.ts` uses pure `BigInt` ceiling integer division (`(totalTokenNumerator + 1_000_000n - 1n) / 1_000_000n`). Zero floating-point math in billing.
- **Double-Entry Balance**: Every transaction enforces `entries.length >= 2 && debitSum === creditSum` (`prisma-store.ts:564-576`).
- **20-Concurrent Settlements (`[INTEGRATION-MEMORY]`)**: Exactly `1` succeeded, `19` rejected with `DUPLICATE_SETTLEMENT`, exactly `1` `SETTLE_CHARGE` transaction, `1` `UsageRecord`, wallet `availableMinor: 9999990`, `reservedMinor: 0`, reconciliation `isBalanced: true`.
- **10-Concurrent Same Idempotency Key (`[INTEGRATION-MEMORY]`)**: Exactly `1` fresh reservation created, `9` rejected with `IDEMPOTENCY_CONFLICT`.
- **Transaction Rollback (`[INTEGRATION-MEMORY]`)**: Simulated failure mid-tx left wallet balance/version and ledger transaction count completely unchanged (`5 -> 5`).
- **`UNKNOWN_REQUIRES_RECONCILIATION` Preservation**: `sweeper.ts:232` and `lifecycle.ts:26` strictly prohibit auto-release; only explicit admin settlement/release resolves it.
- **PostgreSQL Locking (`[INTEGRATION-POSTGRES]` `[NOT RUN]`)**: Code review confirmed `SELECT id FROM "wallets" WHERE id = $1::uuid FOR UPDATE` (`prisma-store.ts:514`) and `Prisma.TransactionIsolationLevel.Serializable` (`prisma-store.ts:1422`), **but** `mapPrismaError` (`prisma-store.ts:64-75`) does **NOT** handle `P2034` serialization failures (maps to `500 INTERNAL_ERROR` with no retry). Real PostgreSQL tests were **`[NOT RUN]`**.
- **API Key Spend Cap Race**: `settleRequestInTx` (`ledger/service.ts:632-640`) increments `apiKey.spentMinor` without checking in-flight holds at reservation or capping at settlement when overage occurs.

---

## F. Security Verification

- **Fail-Closed Production Startup**: Verified `NODE_ENV=production` without `SESSION_SECRET` exits non-zero (`SESSION_SECRET must be set to at least 32 characters in production.`).
- **Authentication & Authorization**: `backend/tests/backend.acceptance.test.ts` (tests 1, 2, 10, 11, 12, 13) PASS (`[INTEGRATION-MEMORY]`) — scrypt password hashing, HMAC-SHA256 session/API-key hashing, RBAC denial auditing, unauthenticated `401`, cross-user isolation, expired session rejection, secret redaction.
- **Secret Handling**: Zero production secrets leaked in frontend `src/`, backend `src/`, or docs. `redactSecrets()` masks `Bearer`, `AIza...`, `sk-...`, `tvn_live_...`, `tvns_...`, query params, and key/value patterns (`contracts.ts:181-197`).
- **CORS Gap**: `backend/src/app.ts:121` allows `['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Correlation-Id']` — **missing `X-API-Key`**, even though `authentication/service.ts:255` supports `x-api-key`.
- **API Key Creation Idempotency Gap**: `POST /api/v1/api-keys` (`api-keys/index.ts:209-222`) does not accept or enforce `Idempotency-Key`; retried calls create duplicate active API keys.
- **OpenAI-Compatible HTTPS Guard**: Production enforces `https://` (`openai-compatible-adapter.ts:85-92,709`).

---

## G. Live Integration Status

- **Google Gemini (`google-gemini`)**:
  - `gemini-3.5-flash-lite`: **`[LIVE]` PASS** — 608ms, `8 in / 1 out` (`EXACT`), `providerRequestId: null` (honestly reported, never fabricated).
  - `gemini-4-hydrogen` (default model in `gemini-adapter.ts:115,385`): **`[LIVE]` FAIL** — `UPSTREAM_TIMEOUT` after `30017.6ms` (earlier Script 1 run returned HTTP 503 high demand).
- **OpenAI-Compatible (`openai-compatible`)**: **`[NOT RUN]`** — `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY`, `OPENAI_COMPAT_MODEL` are unset.
- **Voice / Image / Video Providers**: Unconfigured (honestly report `501` / `UNCONFIGURED`).
- **Commercial Approval**: Not verified or enforced for any route or provider.

---

## H. Performance Verification

- **Local Router Overhead Micro-Benchmark (`[INTEGRATION-MEMORY]`)**: 1,000 calls (50 concurrent × 20 batches) against mock adapter:
  - Total time: `240.3ms` (`4,161.4 rps`), Errors: `0`
  - Latency: `p50 = 6.093ms`, `p95 = 15.86ms`, `p99 = 23.71ms`
  - Heap delta: `-0.34 MB`
- **Explicit Limitation**: This measures **in-memory Node.js router orchestration only**. It does **NOT** represent PostgreSQL transaction contention, `SERIALIZABLE` retry latency, network I/O, or upstream AI provider throughput. Production load testing is **`[NOT RUN]`**.

---

## I. Deployment, Backup & Recovery Verification

- **Docker Build (`backend/Dockerfile`)**: **BROKEN (static audit)** — lines 4–5 run `npm ci --ignore-scripts` with `COPY package.json package-lock.json* ./`, but the repo has only `bun.lock` and **no `package-lock.json`**. Actual `docker build` was **`[NOT RUN]`** (no `docker` binary).
- **Docker Compose (`docker-compose.yml`)**: **INCOMPLETE (static audit)** — lines 51–59 omit `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_ENABLED`, and all `OPENAI_COMPAT_*` env vars. Actual `docker compose up` was **`[NOT RUN]`**.
- **Health Endpoints**: `/api/v1/health/live` (liveness) and `/api/v1/health/ready` (DB health -> `503` when unhealthy, exposes `authoritative: store.driverName === 'prisma'`) are properly separated (`health-checks/index.ts:10-31`).
- **Background Sweeper**: `server.ts` **never calls `services.sweeper.start(...)`**, so stale `FUNDS_RESERVED` / `PROVIDER_SUBMITTED` / `STREAMING` records are never automatically swept in production.
- **Database Backup & Restore**: **MISSING / `[NOT RUN]`** — zero `pg_dump`, `pg_restore`, scheduled backup configs, or restore runbooks exist anywhere in `ops/`, `scripts/`, or `docker-compose.yml`. (`ops/` contains only `logrotate.conf`; `scripts/` contains only Android release scripts.)

---

## J. Defect Register

| ID | Severity | Location | Defect & Root Cause | Impact | Smallest Safe Correction |
|---|---|---|---|---|---|
| **DEF-001** | **Critical** | `backend/src/modules/routing/index.ts` | **No runtime circuit breaker** scoped to `(providerCode, upstreamModelId)`. `circuitBreakerThreshold` exists in DB/config only. | Sustained upstream outage/timeout (e.g., `gemini-4-hydrogen`) wastes deadline & latency on every request. | Add bounded per-`(providerCode, upstreamModelId)` closed/open/half-open circuit breaker honoring `policy.circuitBreakerThreshold`. |
| **DEF-002** | **High** | `backend/src/modules/routing/index.ts:1103-1151`, `administration/index.ts` | **Commercial approval & `executable` gates not enforced**, no admin approval/canary endpoints. `resolveExecutableRoutesForModel()` ignores `route.executable` and `route.commerciallyApprovedAt`; empty `model_routes` still dispatches with `commerciallyApproved: false`. | Unapproved routes can serve live billable traffic without canary or commercial sign-off. | Filter routes by `executable && commerciallyApprovedAt !== null` (fail-closed) and add RBAC-protected admin approval endpoints with audit logs. |
| **DEF-003** | **High** | `backend/src/server.ts:4-28` | **`StaleRequestSweeper` is never started** in `server.ts` (only instantiated and stopped on `onClose` in `app.ts:233-236`). | Stale `FUNDS_RESERVED` / in-flight requests remain stuck indefinitely without manual intervention. | Call `services.sweeper.start()` in `server.ts` after `app.listen()`. |
| **DEF-004** | **High** | Environment / `backend/prisma/` | **PostgreSQL integration & migration deploy `[NOT RUN]`** (`DATABASE_URL` unset, no `psql`/`postgres`/`docker`). | Real `FOR UPDATE`, `P2002`, rollback, and 20-concurrent PG settlements remain unverified. | Provision isolated staging PostgreSQL, run `prisma migrate deploy`, and execute `[INTEGRATION-POSTGRES]` test suite. |
| **DEF-005** | **High** | `backend/Dockerfile:4-5` | Runs `npm ci --ignore-scripts` without a `package-lock.json` (repo uses `bun.lock`). | Container build fails deterministically in CI/production. | Generate and commit `package-lock.json` or update Dockerfile to install with Bun / frozen lockfile. |
| **DEF-006** | **High** | `docker-compose.yml:51-59` | Backend service omits `GEMINI_*` and `OPENAI_COMPAT_*` env vars. | Compose deployments boot with zero connected upstream AI providers. | Pass through required provider env vars (no hardcoded secrets) in `docker-compose.yml`. |
| **DEF-007** | **High** | `ops/`, `scripts/`, `docker-compose.yml` | **No DB backup/restore scripts or runbooks** (`pg_dump`/`pg_restore`). | Financial ledger cannot be recovered after corruption or disaster. | Add automated encrypted `pg_dump` script, retention policy, and verified `pg_restore` drill runbook. |
| **DEF-008** | **High** | `backend/tests/ai-router.test.ts:612` (`gemini-4-hydrogen`) | **Live Gemini default model timed out** (`UPSTREAM_TIMEOUT`, `30017.6ms`), while `gemini-3.5-flash-lite` succeeded in `608ms`. | Default model causes `router:test` failure and poor availability without circuit breaker/fallback. | Verify upstream SLA/quota for `gemini-4-hydrogen` or configure verified fallback route (`gemini-3.5-flash-lite`). |
| **DEF-009** | **Medium** | `backend/src/modules/database/prisma-store.ts:64-75,1419-1424` | `SERIALIZABLE` transactions do **not** retry or map Prisma `P2034` serialization failures. | Concurrent PostgreSQL writes return `500 INTERNAL_ERROR` instead of clean retry or `409`. | Add bounded jittered retry loop for `P2034` in `runTransaction()` and map exhausted retries to `409 CONFLICT`. |
| **DEF-010** | **Medium** | `backend/src/app.ts:121` | CORS `allowedHeaders` omits `X-API-Key` despite `authentication/service.ts:255` accepting it. | Browser-based API-key clients fail CORS preflight. | Add `'X-API-Key'` to `allowedHeaders` in `app.ts`. |
| **DEF-011** | **Medium** | `backend/src/modules/routing/index.ts:725-747` | Direct `executeWithRoutingAndFallback` fallback path does not verify `adapterSupportsModel()` before `tryStartAttempt()`. | Records an extra failed `request_attempts` row before adapter rejects unsupported fallback model. | Check `adapterSupportsModel(fallbackAdapter, fallbackModel)` before starting fallback attempt. |
| **DEF-012** | **Medium** | `backend/src/modules/routing/index.ts:138-140` (tail) | When pricing is missing after provider success, request stays in `COMPLETED` (not `UNKNOWN_REQUIRES_RECONCILIATION`). | Invisible to `listUnresolvedRequests()` and never swept. | Transition missing-pricing post-success requests to `UNKNOWN_REQUIRES_RECONCILIATION` (keeping hold). |
| **DEF-013** | **Medium** | `backend/src/modules/providers/gemini-adapter.ts:253`, `openai-compatible-adapter.ts:597-651` | Gemini adapter accepts empty `output_text` (`''`) without throwing; OpenAI-compatible `chatStream` emits `completed` even if stream truncates without `[DONE]`/`finish_reason`. | Risk of billing empty/truncated completions. | Throw uncertain/empty completion error in Gemini (matching OpenAI-compatible) and mark truncated streams uncertain. |
| **DEF-014** | **Medium** | `backend/src/modules/routing/index.ts:38,1205` & `api-keys/index.ts:209` | `POST /api/v1/chat` accepts `stream: true` but ignores it (returns JSON); `POST /api/v1/api-keys` lacks `Idempotency-Key` support. | Misleading streaming contract; retried API-key creation produces duplicate active keys. | Reject `stream: true` with `501` until SSE is wired; accept/enforce `Idempotency-Key` on API-key creation. |
| **DEF-015** | **Low** | `backend/src/modules/routing/index.ts:1036-1037` | Hardcoded fallback routing policy (`gpt-4o-mini` / `gemini-2.5-flash` / `deepseek-v3`) disagrees with `seeds.ts:249` (`tavana-balanced-core` / `tavana-fast-lite`). | Unseeded DB boots with unmapped default model codes. | Align fallback constant with `DEFAULT_ROUTING_POLICY` from `seeds.ts`. |
| **DEF-016** | **Low** | `backend/src/modules/ledger/service.ts:355-360,632-640` | API-key `spendCapMinor` check ignores concurrent in-flight reservations and does not re-check on overage settlement. | Concurrent requests can slightly overshoot API key spend cap. | Track/sum active holds or enforce atomic cap check on settlement. |
| **DEF-017** | **Low** | `backend/src/modules/routing/index.ts:251` (tail) | `POST /api/v1/compare` still returns `501` even when providers are connected. | Incomplete endpoint (honestly signaled). | Wire or explicitly document as out of scope for beta. |

---

## K. Git Evidence & Files Changed During Script 2

- **`git status --short`** — exit code `128`: `fatal: not a git repository (or any of the parent directories): .git`
- **`git diff --stat` / `git diff --check` / Commit IDs**: **`[NOT RUN]`** (no `.git` directory present in workspace).
- **Files Changed During Script 2**:
  - **Created**: `docs/aiinall/VERIFICATION_REPORT.md` (this report).
  - **Application / Test / Schema / Infra Files Modified**: **NONE** (strict verification-only compliance).

---

## Final Release Decision: **`NOT READY`**

**Mandatory blockers to clear before reconsidering `READY FOR LIMITED PRIVATE BETA`:**
1. Provision an isolated PostgreSQL instance, run `prisma migrate deploy`, add `P2034` retry/mapping, and pass real **`[INTEGRATION-POSTGRES]`** concurrency/rollback/20-settlement tests (**DEF-004**, **DEF-009**).
2. Implement runtime circuit breaker scoped to `(providerCode, upstreamModelId)` (**DEF-001**), enforce `executable` + `commerciallyApprovedAt` gates with admin approval endpoints (**DEF-002**), and start `StaleRequestSweeper` in `server.ts` (**DEF-003**).
3. Fix `backend/Dockerfile` (`package-lock.json` / Bun) (**DEF-005**), pass provider env vars in `docker-compose.yml` (**DEF-006**), and add tested `pg_dump`/`pg_restore` backup automation (**DEF-007**).
4. Resolve `gemini-4-hydrogen` live timeout / configure independent fallback provider and re-run `npm run router:test` + bounded live OpenAI-compatible diagnostics (**DEF-008**).
5. Address Medium defects **DEF-010** through **DEF-014** (`X-API-Key` CORS, `stream` honesty, `COMPLETED` missing-pricing state, empty/truncated completions, API-key creation idempotency).
