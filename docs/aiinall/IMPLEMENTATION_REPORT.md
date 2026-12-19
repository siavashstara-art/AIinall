# AIinALL — Script 1 Implementation Report (AI Router Safety Repair)

**Final Status:** `IMPLEMENTATION COMPLETE — AWAITING SCRIPT 2 VERIFICATION`

> Note: Per Script 1 rules, this report intentionally does **not** claim `READY`, `PRODUCTION READY`, or `RELEASE READY`. Verification against real PostgreSQL (`[INTEGRATION-POSTGRES]`) and live upstream provider completion (`[LIVE]`) remains required in Script 2.

---

## 1. Exact Changed & Created Files

### Created
- `docs/aiinall/IMPLEMENTATION_BASELINE.md`
- `backend/prisma/migrations/0005_ai_router_safety/migration.sql`
- `backend/src/modules/routing/sweeper.ts`
- `backend/src/scripts/provider-diagnostics.ts`
- `backend/tests/ai-router-safety.test.ts`
- `docs/aiinall/IMPLEMENTATION_REPORT.md`

### Modified
- `backend/prisma/schema.prisma` — Added `RequestAttemptOutcome` enum, `ModelRoute` (`model_routes`) and `RequestAttempt` (`request_attempts`) models, plus relations on `Model` and `RequestRecord`.
- `backend/src/modules/configuration/errors.ts` — Added `CURRENCY_MISMATCH` to `ErrorCode`.
- `backend/src/modules/providers/contracts.ts` — Added `fallbackEligible`, `isCustomerAuth`, `dispatched`, `upstreamModelId`, `providerRequestId`, `retryAfterMs`, `ClassifyProviderErrorContext`, `parseRetryAfterMs`, `isProvenPreDispatchNetworkError`, strict Phase 1 Rules A–F in `classifyProviderError`, nullable `providerRequestIdReported` on `ChatCompletionResponse`, optional `supportsModel`/`listSupportedModels` on `ProviderAdapter`, and `adapterSupportsModel`.
- `backend/src/modules/providers/gemini-adapter.ts` — Removed `Promise.race`; added strict `resolveUpstreamModel` (rejects unknown models instead of silent default fallback), pre-dispatch abort check, `automatic_continuation: false`, `retries: { strategy: 'none' }`, `timeout_ms` + `signal`, and truthful `providerRequestIdReported`.
- `backend/src/modules/providers/openai-compatible-adapter.ts` — Added `parseRetryAfterMs`, `listSupportedModels`/`supportsModel`, strict `resolveUpstreamModel`, pre-dispatch abort checks in `chatComplete`/`chatStream`, updated disabled-guard error fields, and truthful `providerRequestIdReported`.
- `backend/src/modules/database/types.ts` — Added `RequestAttemptOutcome`, `ModelRouteEntity`, `RequestAttemptEntity`, and `StorageTx` methods (`listModelRoutes`, `listRoutesByModelId`, `upsertModelRoute`, `updateModelRoute`, `createRequestAttempt`, `updateRequestAttempt`, `listRequestAttemptsByRequestId`, `listStaleRequests`).
- `backend/src/modules/database/memory-store.ts` — Implemented all new `StorageTx` methods and delegators with unique/non-negative CHECK validation.
- `backend/src/modules/database/prisma-store.ts` — Mapped Prisma `P2002` on `createRequestRecord` to `409 IDEMPOTENCY_CONFLICT`; implemented all new `StorageTx` methods and delegators.
- `backend/src/modules/ledger/service.ts` — Re-read `RequestRecord` **after** `tx.lockWalletById()` in `reserveForRequestInTx`, `settleRequestInTx`, and `releaseReservationInTx`; enforced currency match; added atomic `UsageRecord` creation on settlement with null `modelId`/`pricingVersionId` guard; added explicit `ledger.request.overage_detected` audit logging and optional `allowOverage?: boolean` capping.
- `backend/src/modules/authorization/service.ts` — Extended `AuthContext` with optional `authType?: 'session' | 'api_key'` and `apiKeyId?: string | null`.
- `backend/src/modules/api-keys/index.ts` — Added single-instance sliding-window `ApiKeyRateLimiter` (explicitly documented as in-process only, no Redis).
- `backend/src/modules/authentication/service.ts` — Added `tvn_live_` API-key authentication (`Bearer` and `x-api-key` headers) checking HMAC-SHA256 hash, `ACTIVE` status, non-revoked/non-expired state, owner `isActive`, and per-key RPM (`429 RATE_LIMITED`).
- `backend/src/modules/routing/index.ts` — Removed customer-supplied `providerCode` from `chatInputSchema`; added `totalDeadlineMs`, `onLogError`, `providerAcquisitionCosts`; added `resolveExecutableRoutesForModel`; recorded `request_attempts` per attempt (`IN_FLIGHT` -> outcome, never fabricating `providerRequestId` or coercing unknown acquisition costs to `0n`); halted retries/fallback on `isCustomerAuth` and `outcomeUncertain`; wrapped telemetry/audit writes in visible non-fatal `try/catch`; required `Idempotency-Key` for API-key callers; enforced single-flight `409 IDEMPOTENCY_CONFLICT` on replayed in-flight/completed requests; preserved and returned successful provider responses with `financialState: 'RECONCILIATION_REQUIRED'` if internal settlement fails; used `pricing.currency` / `request.currency`.
- `backend/src/modules/models/index.ts` — Accepted optional `ProviderRegistry` and exposed separate `visibleToCustomers`, `executable`, and `commerciallyApproved` flags without advertising unconfigured streaming/media capabilities as live.
- `backend/src/app.ts` — Passed `ProviderRegistry` into `ModelsService`, instantiated `StaleRequestSweeper` on `services.sweeper`, and registered `onClose` cleanup.
- `backend/tests/ai-router.test.ts` — Updated tests 5 and 8 for tightened Phase 1 safety expectations (documented below).
- `package.json` — Added `"providers:diagnose": "tsx backend/src/scripts/provider-diagnostics.ts"`.

---

## 2. `git diff --stat`

Unavailable in this environment: `.git` directory is absent (`fatal: not a git repository (or any of the parent directories): .git`) and `gh` CLI is not installed.

---

## 3. Migrations Created

- `backend/prisma/migrations/0005_ai_router_safety/migration.sql`
  - Adds enum `RequestAttemptOutcome` (`IN_FLIGHT`, `SUCCESS`, `FAILED`, `UNCERTAIN`, `ABORTED`).
  - Creates `model_routes` with UUID PK, FK to `models`, `UNIQUE (model_id, provider_code, upstream_model_id)`, indexes, and non-negative cost/priority CHECK constraints.
  - Creates `request_attempts` with UUID PK, FK to `request_records` (`ON DELETE RESTRICT`), `UNIQUE (request_record_id, attempt_number)`, indexes, and non-negative token/cost/latency + HTTP status range CHECK constraints.
  - **Not applied to a live DB here:** `DATABASE_URL` is unset in this container. `npm run prisma:generate` succeeded against Prisma `6.6.0`.

---

## 4. Documented Test Expectation Changes

Two assertions in `backend/tests/ai-router.test.ts` changed strictly because Phase 1 tightened safety:
1. **Test 5 (`HTTP 500` handling):** Previously expected `HTTP 500` to trigger `FALLBACK_NOT_CONFIGURED` as a fallback-eligible error. Under Phase 1 Rule F, ambiguous `HTTP 500` may already have executed/billed upstream, so it now classifies as `UPSTREAM_SERVER_ERROR` with `outcomeUncertain: true, retryable: false, fallbackEligible: false` and halts retry/fallback. Self-fallback and missing-fallback checks remain intact using `HTTP 503` (Rule C).
2. **Test 8 (`ECONNREFUSED` vs `ECONNRESET`):** Previously asserted `ECONNREFUSED` had `outcomeUncertain: true`. Under Phase 1 Rule D, `ECONNREFUSED` is a proven pre-dispatch TCP failure (`retryable: true, outcomeUncertain: false`), while post-dispatch `ECONNRESET` is strictly asserted as `UPSTREAM_NETWORK_ERROR` with `retryable: false, fallbackEligible: false, outcomeUncertain: true`.

---

## 5. Commands Executed & Test Results

| Command | Tag | Result |
| --- | --- | --- |
| `npm run prisma:generate` | Schema / Codegen | PASS (`Generated Prisma Client (v6.6.0)`) |
| `npm run backend:build` | Build | PASS (`exit 0`) |
| `npm run lint` | Typecheck | PASS (`tsc --noEmit`, `exit 0`) |
| `compile_applet` (Vite build) | Frontend Build | PASS |
| `lint_applet` (`tsc --noEmit`) | Lint | PASS |
| `npx tsx --test backend/tests/ai-router-safety.test.ts` | `[MOCK]` / `[INTEGRATION-MEMORY]` | **PASS (10/10)** |
| `npm run router:test` | `[MOCK NETWORK]` (1–9), `[LIVE API]` (10) | **9/9 MOCK PASS, 1 LIVE UPSTREAM 503** (Gemini `gemini-4-hydrogen` high demand in 183ms) |
| `npm run backend:test` | `[INTEGRATION-MEMORY]` | **PASS (13/13)** |
| `npm run voice:test` | `[INTEGRATION-MEMORY]` | **PASS (7/7)** |
| `npm run media:test` | `[INTEGRATION-MEMORY]` | **PASS (6/6)** |
| `npm run i18n:test` | `[INTEGRATION-MEMORY]` / Unit | **PASS (6/6)** |
| `npm run android:test` | Unit / Script Validation | **PASS (6/6)** |
| `npm run providers:diagnose` | Offline Diagnostic | **PASS (`exit 0`, zero external calls, zero secrets printed)** |

### Actual Last Output Lines — `ai-router-safety.test.ts`
```text
    # Subtest: 9. [INTEGRATION-MEMORY] StaleRequestSweeper releases pre-dispatch holds once, marks in-flight UNKNOWN, NEVER auto-releases UNKNOWN, prevents overlap
    ok 9 - 9. [INTEGRATION-MEMORY] StaleRequestSweeper releases pre-dispatch holds once, marks in-flight UNKNOWN, NEVER auto-releases UNKNOWN, prevents overlap
      ---
      duration_ms: 85.296215
      type: 'test'
      ...
    # Subtest: 10. [INTEGRATION-MEMORY] Capability honesty exposes visibleToCustomers, executable, and commerciallyApproved separately
    ok 10 - 10. [INTEGRATION-MEMORY] Capability honesty exposes visibleToCustomers, executable, and commerciallyApproved separately
      ---
      duration_ms: 30.47176
      type: 'test'
      ...
    1..10
ok 1 - AI Router Safety Repair — Script 1 Verification Suite
  ---
  duration_ms: 1160.478845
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
# duration_ms 2652.608509
```

### Actual Last Output Lines — `npm run router:test`
```text
    # Subtest: 9. [MOCK NETWORK] Disabled adapter in ProviderRegistry is never selected or reported ready via /api/v1/providers/status
    ok 9 - 9. [MOCK NETWORK] Disabled adapter in ProviderRegistry is never selected or reported ready via /api/v1/providers/status
      ---
      duration_ms: 135.227295
      type: 'test'
      ...
    # Subtest: 10. [LIVE API] Real Gemini / OpenAI-compatible connectivity check (skipped when live keys are absent)
    not ok 10 - 10. [LIVE API] Real Gemini / OpenAI-compatible connectivity check (skipped when live keys are absent)
      ---
      duration_ms: 183.225058
      type: 'test'
      location: '/app/applet/backend/tests/ai-router.test.ts:612:3'
      failureType: 'testCodeFailure'
      error: '503 gemini-4-hydrogen is currently experiencing high demand, spikes in demand are usually temporary. Please try again later.'
      code: 'UPSTREAM_SERVER_ERROR'
      name: 'NormalizedProviderError'
      stack: |-
        classifyProviderError (/app/applet/backend/src/modules/providers/contracts.ts:372:12)
        GeminiProviderAdapter.chatComplete (/app/applet/backend/src/modules/providers/gemini-adapter.ts:269:13)
        process.processTicksAndRejections (node:internal/process/task_queues:103:5)
        async TestContext.<anonymous> (/app/applet/backend/tests/ai-router.test.ts:626:19)
        async Test.run (node:internal/test_runner/test:1054:7)
        async Suite.processPendingSubtests (node:internal/test_runner/test:744:7)
      ...
    1..10
not ok 1 - AI Router — Script 2: Provider Management, Fallback, Security & Metering ([MOCK NETWORK] unless labeled LIVE)
  ---
  duration_ms: 964.696133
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
# duration_ms 2425.781645
```

---

## 6. Tests Not Run & Why

- **`[INTEGRATION-POSTGRES]` tests & `prisma migrate deploy`**: `DATABASE_URL` is unset and no PostgreSQL server is running in this container.
- **`[LIVE]` OpenAI-compatible provider tests**: `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_API_KEY`, and `OPENAI_COMPAT_MODEL` are unset.
- **Android Gradle builds**: Out of scope for Script 1; JDK/Android SDK are absent in this container.
- **Git diff / branch / push verification**: `.git` and `gh` CLI are absent.

---

## 7. Known Limitations

- `ApiKeyRateLimiter` and `StaleRequestSweeper` overlap guard are **single-instance in-memory** mechanisms (no Redis/external queue per Script 1 rules). Multi-instance deployments rely on DB transaction locks and idempotency keys in `LedgerService` for financial correctness; rate limiting would require a shared store or sticky routing.
- `StaleRequestSweeper.start()` is wired into `app.addHook('onClose', ...)` but is not auto-started inside `buildBackendApp()` so tests and serverless-style boots stay deterministic; production `server.ts` entrypoint should start it explicitly when desired.
- Client-side `AbortSignal` / `timeout_ms` on `@google/genai@2.32.0` cancels local transport only and does **not** guarantee cancellation of upstream server-side generation or billing.

---

## 8. Confirmed SDK Capabilities (`@google/genai@2.32.0`)

Verified directly against `node_modules/@google/genai/dist/genai.d.ts`:
- `HttpOptions` supports `baseUrl`, `apiVersion`, `headers`, `timeout`, `retryOptions`, and `fetch`.
- `interactions.create(params, options)` supports `automatic_continuation?: boolean` (set to `false` in `gemini-adapter.ts` to prevent hidden re-prefill billing hops), `timeout_ms`, `retries: { strategy: 'none' }`, and `signal?: AbortSignal`.
- `interactions.cancel(id, params, options)` exists only after an interaction ID is known.
- SDK docstring explicitly confirms client-side `AbortSignal` does not guarantee cancellation of server-side billing/execution.

---

## 9. Remaining Financial & Legal Decisions

- Commercial approval (`commerciallyApprovedAt`) and acquisition cost population (`providerInputCost`, `providerOutputCost`, `providerCostCurrency`) in `model_routes` remain unset (`null`) pending actual vendor invoices/contracts.
- Final overage policy (`allowOverage: true` debiting available balance vs `allowOverage: false` capping to reserved amount) requires product/finance sign-off per channel; both behaviors now emit `ledger.request.overage_detected` audit records.
- SLA/expiry resolution procedure for requests stuck in `UNKNOWN_REQUIRES_RECONCILIATION` (never auto-released by sweeper) requires an operational finance playbook.

---

## 10. Provider Live-Test Status

| Provider | Configured | Credential Present | Live Test Status |
| --- | --- | --- | --- |
| `google-gemini` | `true` (`gemini-4-hydrogen`, `gemini-3.5-flash-lite`) | `true` (value never printed) | **REACHED UPSTREAM — HTTP 503** (`gemini-4-hydrogen is currently experiencing high demand`, 183ms) |
| `openai-compatible` | `false` (missing `BASE_URL`, `API_KEY`, `MODEL`) | `false` | **NOT RUN** (unconfigured) |

---

## 11. Incomplete Tasks (Required in Script 2)

1. Execute `prisma migrate deploy` and `[INTEGRATION-POSTGRES]` tests against a real PostgreSQL instance (including concurrent wallet lock contention and unique constraint verification for `model_routes`, `request_attempts`, and `P2002 -> IDEMPOTENCY_CONFLICT`).
2. Re-run live Gemini connectivity check once upstream demand clears (or verify against `gemini-3.5-flash-lite` via `npm run providers:diagnose -- --live --max-spend-minor=<N> --model=gemini-3.5-flash-lite`).
3. Configure and live-test `OPENAI_COMPAT_*` if an independent OpenAI-compatible provider is intended for production fallback.
4. Confirm `.git` repository / CI execution outside this isolated container.
5. Sign off on acquisition cost entries, commercial approvals, and overage settlement policy before enabling production traffic.

---

## 12. Final Status

**`IMPLEMENTATION COMPLETE — AWAITING SCRIPT 2 VERIFICATION`**
