# AIinALL — Implementation Baseline (Phase 0 Discovery)

## 1. Repository & Environment Facts
- **Repository Root**: `/app/applet` (workspace root `/` in file tools)
- **Git Status / Branch**: `.git` directory is NOT present (`fatal: not a git repository (or any of the parent directories): .git`). Branch, commit history, and `git diff --stat` are unavailable in this container.
- **Runtime**: Node.js `v22.24.0`, npm `10.9.9`
- **Lockfile**: `bun.lock` (no `package-lock.json`, `yarn.lock`, or `pnpm-lock.yaml`)
- **Database Environment**: `DATABASE_URL` is unset in this container; live PostgreSQL integration tests cannot run here.
- **Provider Env Presence** (values never read/logged):
  - `GEMINI_API_KEY`: present (`true`)
  - `OPENAI_COMPAT_BASE_URL`: unset (`false`)
  - `OPENAI_COMPAT_API_KEY`: unset (`false`)
  - `OPENAI_COMPAT_MODEL`: unset (`false`)

## 2. Actual Architecture Discovered
- **Frontend**: React `19.0.1` + Vite `8.3.0` + Tailwind CSS `4.3.3` + Capacitor `7` Android wrapper (`ai.aiinall.app`)
- **Backend**: Fastify `5.12.10` + TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`, `module: NodeNext`) + Zod `4.6.7` + Pino `10.4.0`
- **ORM / DB**: Prisma `6.6.0` / `@prisma/client` `6.6.0` targeting PostgreSQL (`backend/prisma/schema.prisma`)
- **Storage Drivers**:
  - `PrismaDataStore` (`backend/src/modules/database/prisma-store.ts`) — authoritative PostgreSQL store
  - `InMemoryTransactionalStore` (`backend/src/modules/database/memory-store.ts`) — non-authoritative test/memory store
- **Existing Migrations**:
  - `0001_init`
  - `0002_voice_quotas`
  - `0003_media_entitlements`
  - `0004_code_studio`
  - `migration_lock.toml`

## 3. Installed AI SDK Versions & Verified Capabilities
- **`@google/genai`**: declared `^2.4.0`, **installed `2.32.0`**
  - No official `openai` SDK installed; OpenAI-compatible HTTP calls use native `fetch` in `backend/src/modules/providers/openai-compatible-adapter.ts`.
  - **Verified `genai.d.ts` signatures (`@google/genai@2.32.0`)**:
    - `HttpOptions` (line 8669): supports `baseUrl`, `apiVersion`, `headers`, `timeout?: number`, `retryOptions?: HttpRetryOptions`, `fetch?: Fetch`.
    - `interactions.create(params, options?: GoogleGenAIRequestOptions)` (lines 6158–6189):
      - Supports `automatic_continuation?: boolean` (defaults to `true` — note SDK docstring warns each continuation hop re-prefills and bills input tokens separately!).
      - `GoogleGenAIRequestOptions` (line 7690): supports `timeout_ms?: number`, `retries?: RetryConfig`, `retry_codes?: string[]`, `server_url`, `extra_query`, `extra_body`, and extends `Omit<RequestInit, "method" | "body">` (providing `signal?: AbortSignal`).
      - **Cancellation limitation (verified SDK docstring, line 1686)**: Client-side `AbortSignal` aborts the local HTTP request only and does **NOT** guarantee cancellation of server-side billing/processing. `interactions.cancel(id)` exists (line 6196) only after an interaction ID is known.
    - Usage metadata returned on `interaction.usage` (`total_input_tokens`, `total_output_tokens`, `input_tokens`, `output_tokens`, `prompt_token_count`, `candidates_token_count`).

## 4. Existing Relevant Files
- `backend/prisma/schema.prisma` (1010 lines)
- `backend/src/app.ts`
- `backend/src/modules/configuration/{env,errors,logger}.ts`
- `backend/src/modules/authentication/{crypto,routes,service}.ts`
- `backend/src/modules/authorization/service.ts`
- `backend/src/modules/api-keys/index.ts`
- `backend/src/modules/audit-logs/service.ts`
- `backend/src/modules/database/{types,seeds,memory-store,prisma-store}.ts`
- `backend/src/modules/ledger/{lifecycle,money,service}.ts`
- `backend/src/modules/models/index.ts`
- `backend/src/modules/providers/{contracts,gemini-adapter,openai-compatible-adapter}.ts`
- `backend/src/modules/routing/index.ts`
- `backend/src/modules/usage/index.ts`
- `backend/src/modules/health-checks/index.ts`
- `backend/tests/{backend.acceptance,ai-router,voice-quotas,media-entitlements,localization,android-release}.test.ts`

## 5. Existing Database Entities & Constraints
- **`ApiKey`**: `@unique keyHash` (HMAC-SHA256 using `SESSION_SECRET`), `rateLimitRpm @default(30)`, `spendCapMinor BigInt`, `spentMinor BigInt @default(0)`, `currency CurrencyUnit @default(IRR_TOMAN)`, `status ApiKeyStatus`.
- **`Provider`**: `@unique code`, `isEnabled`, `healthStatus`.
- **`Model`**: `@unique code`, `isActive`, `connectionStatus`, `supportsVision`, `supportsStreaming`.
- **`ProviderModel`**: `@@unique([providerId, modelId])`, `upstreamModelId`, `priority`, `isEnabled`. (Lacks acquisition costs, verification timestamps/status, `visibleToCustomers`, `executable`, `commerciallyApprovedAt`.)
- **`PricingVersion`**: `@@unique([modelId, version])`, `currency`, `inputPricePer1MMinor`, `outputPricePer1MMinor`, `overheadPerReqMinor`, `isActive`.
- **`Wallet`**: `@@unique([userId, currency])`, `availableMinor BigInt`, `reservedMinor BigInt`, `version Int`.
- **`LedgerTransaction`**: `@unique idempotencyKey`, double-entry `LedgerEntry[]`.
- **`RequestRecord`**: `@unique idempotencyKey`, `state RequestLifecycleState`, `currency`, `estimatedCostMinor`, `reservedAmountMinor`, `settledAmountMinor`, `releasedAmountMinor`, `providerRequestId`, `errorCode`, `errorMessage`, `reconciledAt`, `reconciledByUserId`, `reconciliationNotes`.
- **`UsageRecord`**: `@unique requestRecordId`, `modelId`, `pricingVersionId`, `inputTokens`, `outputTokens`, `totalTokens`, `meteringStatus`, `currency`, `billedAmountMinor`.
- **`IdempotencyRecord`**: `@unique key`, `scope`, `requestHash`, `status`, `responseStatusCode`, `responseBody`.
- **`AuditLog`**: append-only with recursive key redaction.
- **Missing tables required by Script 1**:
  - `model_routes` (authoritative route source with separate provider acquisition cost, verification state, `visibleToCustomers`, `executable`, `commerciallyApprovedAt`).
  - `request_attempts` (per-attempt accounting with `unique(requestRecordId, attemptNumber)`).

## 6. Confirmed Existing Defects
1. **Provider Call Safety (Phase 1)**:
   - `gemini-adapter.ts` used `Promise.race` for timeout/abort instead of SDK `GoogleGenAIRequestOptions` (`signal`, `timeout_ms`, `retries: { strategy: 'none' }`, `automatic_continuation: false`).
   - `classifyProviderError` lacked explicit `fallbackEligible` / `isCustomerAuth` distinction, and `routing/index.ts` retried/fell back even when `outcomeUncertain === true` (timeout, ambiguous 502/504, post-dispatch network disconnect).
   - `Retry-After` header was not parsed or respected on HTTP 429 responses.
2. **Model Routing (Phase 2)**:
   - `GeminiProviderAdapter.resolveUpstreamModel` and `OpenAICompatibleProviderAdapter.resolveUpstreamModel` silently fell back unknown model IDs to `this.defaultModel`.
   - No centralized `model_routes` table existed to separate provider acquisition cost from customer `PricingVersion`.
   - Adapter model support was not validated before dispatch.
3. **Per-Attempt Accounting (Phase 3)**:
   - No `request_attempts` table existed to record each attempt (`IN_FLIGHT`, `SUCCESS`, `FAILED`, `UNCERTAIN`, `ABORTED`) before/after dispatch.
4. **Duplicate Dispatch Protection (Phase 4)**:
   - `prisma-store.ts` mapped Prisma `P2002` on `createRequestRecord` to generic `CONFLICT` instead of `409 IDEMPOTENCY_CONFLICT`.
   - `POST /api/v1/chat` did not require `Idempotency-Key` for API-key authenticated requests.
   - `POST /api/v1/chat` did not enforce single-flight when a replayed `RequestRecord` was already in `PROVIDER_SUBMITTED`, `STREAMING`, `COMPLETED`, `SETTLED`, or `UNKNOWN_REQUIRES_RECONCILIATION`.
5. **Financial Integrity (Phase 5)**:
   - `ledger/service.ts` (`reserveForRequestInTx`, `settleRequestInTx`, `releaseReservationInTx`) read `RequestRecord` **before** calling `lockWalletById` and never re-read it after acquiring the wallet lock.
   - `settleRequestInTx` silently charged overage beyond `reservedAmountMinor` from `wallet.availableMinor` without recording uncapped vs capped values and an explicit audit event.
   - `POST /api/v1/chat` did not create a `UsageRecord` on settlement, hardcoded `'IRR_TOMAN'` in several places, and did not handle post-provider settlement failure without risking losing the successful response or attempting release.
   - If `modelId` or `pricingVersionId` was null during settlement, it did not roll back and mark for reconciliation.
6. **API Key Auth & Limits (Phase 6)**:
   - `AuthenticationService.authenticate` only validated `tvns_` session tokens; `tvn_live_` API keys were not authenticated.
   - No per-key RPM rate limiter existed.
   - `POST /api/v1/chat` accepted `providerCode` from customer request bodies, allowing routing policy bypass.
7. **Stale Request Sweeper (Phase 7)**:
   - No idempotent, overlap-safe sweeper existed for stale `FUNDS_RESERVED` (never dispatched) or `PROVIDER_SUBMITTED`/`STREAMING` (beyond deadline).
8. **Telemetry & Audit Safety (Phase 8)**:
   - `recordTelemetry` awaited `audit.record` directly inside `executeWithRoutingAndFallback`; an audit write error after a successful provider call would throw and lose the response.
9. **Capability Honesty (Phase 9)**:
   - `ModelsService.listModels()` returned models without verifying an enabled route + adapter support + credentials or separating `visibleToCustomers`, `executable`, and `commerciallyApproved`.
10. **Provider Diagnostics (Phase 10)**:
    - No explicit opt-in diagnostic script existed reporting adapter type, host, credential presence, supported models, latency, usage, providerRequestId, and `outcomeUncertain`.

## 7. Unverified Assumptions & Environment Blockers
- Live PostgreSQL execution (`prisma migrate deploy` / `[INTEGRATION-POSTGRES]`) cannot run in this container because `DATABASE_URL` is unset.
- Git branch/commit/diff stats cannot run in this container because `.git` is absent.
- OpenAI-compatible live testing cannot run because `OPENAI_COMPAT_*` env vars are unset.
- Single-instance in-memory per-key RPM rate limiting is acceptable only for single-instance deployments (documented limitation; no Redis introduced).

## 8. Proposed Minimal Changes
1. Add `model_routes` and `request_attempts` Prisma models + SQL migration `0005_ai_router_safety/migration.sql` (without altering unrelated modules or existing migrations).
2. Extend `DataStore` / `StorageTx` (`types.ts`, `memory-store.ts`, `prisma-store.ts`) with `model_routes`, `request_attempts`, and `P2002` -> `IDEMPOTENCY_CONFLICT` handling on `createRequestRecord`.
3. Repair `providers/contracts.ts`, `gemini-adapter.ts`, and `openai-compatible-adapter.ts` for strict error metadata (`retryable`, `fallbackEligible`, `outcomeUncertain`, `isCustomerAuth`, `retryAfterMs`, `providerRequestId`, `upstreamModelId`), SDK-native cancellation/timeout (`timeout_ms`, `signal`, `automatic_continuation: false`, SDK retries disabled), explicit `supportsModel()`, and no silent default model fallback.
4. Repair `ledger/service.ts` to re-read `RequestRecord` after `lockWalletById`, use record currency (not hardcoded `IRR_TOMAN`), cap/audit overages explicitly, guard null `modelId`/`pricingVersionId`, and keep `UsageRecord` + settlement consistent.
5. Repair `authentication/service.ts` and `api-keys/index.ts` to support `tvn_live_` API-key auth with ownership/status/permission/spendCap/RPM checks (single-instance in-memory limiter documented).
6. Repair `routing/index.ts` with database-backed `model_routes`, `request_attempts` persistence, strict Rule A–G retry/fallback safety, total request deadline, `Idempotency-Key` requirement for API keys, single-flight enforcement, removal of customer `providerCode`, and non-fatal operator-visible telemetry writes.
7. Add `StaleRequestSweeper` (`backend/src/modules/routing/sweeper.ts`) with idempotency, overlap prevention, and clean shutdown hook (never auto-releasing `UNKNOWN_REQUIRES_RECONCILIATION`).
8. Update `models/index.ts` for honest capability flags (`visibleToCustomers`, `executable`, `commerciallyApproved`).
9. Add opt-in diagnostic CLI (`backend/src/scripts/provider-diagnostics.ts`) with spend cap enforcement.
10. Add comprehensive tests tagged `[MOCK]` / `[INTEGRATION-MEMORY]` (honestly noting `[INTEGRATION-POSTGRES]` and `[LIVE]` limits) and write `docs/aiinall/IMPLEMENTATION_REPORT.md`.
