# AIinALL — Security Audit Report (Script 01/04)

**Status:** `BLOCKED` (code hardening verified in unit/memory tests; real PostgreSQL concurrency/lock verification blocked)  
**Git Commit:** `N/A` (`git status --short` exited `128`: `fatal: not a git repository`)

## Security Summary

All verified security and financial-protection defects in the AIinALL backend routing, authorization, API-key lifecycle, provider adapters, and transaction retry layers were hardened without schema rewrites or new infrastructure.

| Control Area | Finding Before Hardening | Fix Applied | Verification |
|---|---|---|---|
| Commercial Approval Enforcement | `resolveExecutableRoutesForModel()` allowed implicit unapproved dispatch when `model_routes` was empty or `commerciallyApprovedAt` was null; `CodeStudioService` bypassed `model_routes` completely. | Fail-closed `resolveRouteEligibilityForModel()` in `backend/src/modules/routing/index.ts` returns `403 PROVIDER_NOT_APPROVED` unless `enabled && executable && commerciallyApprovedAt !== null`. Added `assertApprovedModelRoute()` in `backend/src/modules/code-studio/service.ts` before both `chatComplete` and `researchDocs`. | `[INTEGRATION-MEMORY]` PASS (`security:test` #1) |
| RBAC Route Approval | No admin endpoint existed to govern commercial approval explicitly. | Added `PATCH /api/v1/admin/models/:modelId/routes/approval` guarded by `ADMIN_PROVIDERS_MANAGE` with immutable audit log (`admin.model_route.approval_updated`). | `[INTEGRATION-MEMORY]` PASS (`security:test` #2) |
| Streaming Preflight | `stream: true` on `POST /api/v1/chat` was not rejected prior to reservation. | Rejects `stream: true` with `501 PROVIDER_NOT_CONNECTED` before any wallet reservation or provider call. | `[INTEGRATION-MEMORY]` PASS (`security:test` #3) |
| Duplicate Dispatch Race | Replay guard skipped `FUNDS_RESERVED` state. | Rejects **any** `replayed === true` with `409 IDEMPOTENCY_CONFLICT` without re-dispatching upstream. | `[INTEGRATION-MEMORY]` PASS (`security:test` #4) |
| API-Key Creation Idempotency | No `Idempotency-Key` protection on `POST /api/v1/api-keys`. | Added optional `Idempotency-Key` scoped to `api-key-create:${userId}:${key}`; returns `409` on replay; never stores `secretKeyOnce` in `idempotency_records`. | `[INTEGRATION-MEMORY]` PASS (`security:test` #5) |
| Revoked API Key in Tx | `reserveForRequestInTx` checked spend cap but not `status !== 'ACTIVE' || revokedAt !== null`. | Added explicit `401 UNAUTHORIZED` rejection inside `reserveForRequestInTx`. | `[INTEGRATION-MEMORY]` PASS (`security:test` #6) |
| Auth / Ownership / RBAC | Verified existing enforcement across wallet and admin endpoints. | Preserved and regression-tested `401` unauth and `403` non-admin denials. | `[INTEGRATION-MEMORY]` PASS (`security:test` #7, `backend:test` #10–12) |
| Missing Pricing Post-Success | Left `financialState` as `RECONCILIATION_REQUIRED` without transitioning request out of `COMPLETED`. | Calls `orchestrator.markProviderOutcomeUnknown(...)` so hold remains locked for manual reconciliation. | Code inspected + `backend:build` PASS |
| Empty/Truncated Provider Responses | Empty Gemini output or OpenAI-compatible stream ending without `[DONE]` could be silently billed. | Throws `outcomeUncertain: true` (`502` / `UPSTREAM_NETWORK_UNCERTAIN`) in `gemini-adapter.ts` and `openai-compatible-adapter.ts`. | Code inspected + `backend:build` PASS |
| Serialization Retry (`P2034`) | `PrismaDataStore.runTransaction()` did not retry transient PostgreSQL serialization conflicts. | Exported `isPrismaSerializationError` & `withSerializationRetry` (max 3 attempts, bounded jitter, `409 CONFLICT` on exhaustion). | `[MOCK]` PASS (`security:test` #8); real PG `BLOCKED` |
| CORS Header | `X-API-Key` missing from CORS `allowedHeaders`. | Added `X-API-Key` to `backend/src/app.ts`. | `[INTEGRATION-MEMORY]` PASS (`security:test` #9) |
| Container & Compose Consistency | `backend/Dockerfile` used `npm ci` despite repo lockfile being `bun.lock`; `docker-compose.yml` omitted provider env vars. | Switched Dockerfile builder to `oven/bun:1-alpine` (`bun install --frozen-lockfile --ignore-scripts`); passed through `GEMINI_*` and `OPENAI_COMPAT_*` env vars with empty defaults (no secrets). | Code inspected; Docker build `BLOCKED` (no `docker` binary) |

## PoC Verification

| Check | Command | Exit Code | Result |
|---|---|---|---|
| Security regression suite | `npm run security:test` | `0` | 9/9 PASS (`[MOCK]` / `[INTEGRATION-MEMORY]`) |
| Router safety suite | `npx tsx --test backend/tests/ai-router-safety.test.ts` | `0` | 10/10 PASS (`[MOCK]` / `[INTEGRATION-MEMORY]`) |
| Dependency audit (read-only) | `bun audit` | `1` | 26 advisories (21 high, 5 moderate) in transitive dev/CLI packages (`@capacitor/cli > tar`, `@capacitor/cli > rimraf > glob`, `vite-plugin-pwa > workbox-build > glob`, `eslint > minimatch`, `@firebase/eslint-plugin-security-rules > minimatch`). Zero advisories in Fastify, Prisma, Zod, or `@google/genai`. |

## Secret Boundary Verification

- Zero API keys, DB passwords, tokens, or credentials printed in logs, test output, or reports.
- `GEMINI_API_KEY` present in environment (value never inspected or printed). `DATABASE_URL`, `TEST_DATABASE_URL`, `OPENAI_COMPAT_*`, and `SESSION_SECRET` absent.
