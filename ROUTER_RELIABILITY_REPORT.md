# AIinALL — Router Reliability Report (Execution Package 01 / Script 02)

**Status:** `PASS` (Routing, Fallback, Sweeper & Status Contract Verified in Memory/Mock) | `FAIL` (Live Gemini Upstream Timeout)
**Date:** 2026-12-19

## 1. Routing & Fallback Safety Controls

| Requirement | Implementation | Evidence | Status |
|---|---|---|---|
| Circuit breaker actually gates primary & eligible fallback execution | `backend/src/modules/routing/index.ts`, `backend/src/modules/routing/circuit-breaker.ts` | `npm run reliability:test` #2 | `PASS` |
| Eligible provider errors (e.g., `429` bounded retry) fail over to independent healthy provider with attempt trace | `backend/src/modules/routing/index.ts`, `backend/src/modules/providers/contracts.ts` | `npm run reliability:test` #5; `ai-router.test.ts` #4, #7 | `PASS` |
| Customer auth errors and client `400 UPSTREAM_BAD_REQUEST` **never** retry or fall back | `backend/src/modules/providers/contracts.ts`, `backend/src/modules/routing/index.ts` | `ai-router-safety.test.ts` #1, #2 | `PASS` |
| Policy error `403 PROVIDER_NOT_APPROVED` **never** falls back | `backend/src/modules/routing/index.ts` | `npm run security:test` #1 | `PASS` |
| Post-dispatch timeout / uncertain outcome halts retry & fallback, marks `UNKNOWN_REQUIRES_RECONCILIATION`, preserves hold | `backend/src/modules/routing/index.ts`, `backend/src/modules/providers/gemini-adapter.ts`, `backend/src/modules/providers/openai-compatible-adapter.ts` | `npm run reliability:test` #4; `ai-router-safety.test.ts` #3 | `PASS` |
| Self-fallback prohibited; unknown model ID rejected (never mapped to default) | `backend/src/modules/routing/index.ts` | `ai-router.test.ts` #5; `ai-router-safety.test.ts` #4 | `PASS` |
| `StaleRequestSweeper` overlap guard, structured logging, graceful `stopAndDrain()` on `app.close()` | `backend/src/modules/routing/sweeper.ts`, `backend/src/server.ts`, `backend/src/app.ts` | `npm run reliability:test` #6; `ai-router-safety.test.ts` #9; `npm run recovery:test` #1 | `PASS` |
| `GET /api/v1/providers/status` exposes readiness, `routeAvailability`, and `circuitStates` without secrets/costs | `backend/src/modules/routing/index.ts` | `npm run reliability:test` #9 | `PASS` |
| Live provider upstream connectivity (`GEMINI_API_KEY`) | `backend/tests/ai-router.test.ts` #10 | `npm run router:test` (Exit `1`: `UPSTREAM_TIMEOUT` after 30,067ms) | `FAIL` |

## 2. Package 01 Update: Provider Auth Error Nuance
- **Circuit Breaker:** `UPSTREAM_AUTH_ERROR` (401/403) and `UPSTREAM_BAD_REQUEST` (400) are **excluded** from circuit breaker failure counts so credential or validation errors never trip a provider circuit `OPEN` (`npm run reliability:test` #8).
- **Fallback Behavior:** Customer authentication errors (`isCustomerAuth: true`) and policy errors (`PROVIDER_NOT_APPROVED`, `UPSTREAM_BAD_REQUEST`) never fall back. Provider credential errors (`UPSTREAM_AUTH_ERROR` with `isCustomerAuth: false`) never retry the same provider, preserving existing `ai-router-safety.test.ts` #2 behavior (eligible fallback permitted when a separate provider has valid credentials).

## 3. Executed Test Commands & Exit Codes
- `npm run reliability:test` — Exit code `0` (`9/9 PASS`)
- `npx tsx --test backend/tests/ai-router-safety.test.ts` — Exit code `0` (`10/10 PASS`)
- `npm run recovery:test` — Exit code `0` (`4/4 PASS`)
- `npm run router:test` — Exit code `1` (`9/10 PASS`; Test 10 `[LIVE API]` timed out: `UPSTREAM_TIMEOUT` after 30,067ms)
- `npm run backend:build` — Exit code `0`

## 4. Remaining Risks & Next Steps
1. Re-run `npm run router:test` once upstream Gemini API latency/availability stabilizes, and verify at least one independent secondary provider (e.g., Cloudflare Workers AI or OpenAI-compatible endpoint) before enabling multi-provider commercial routing.
2. Validate multi-instance `StaleRequestSweeper` and `ProviderCircuitBreaker` shared-store sync against real PostgreSQL (`TEST_DATABASE_URL`).
