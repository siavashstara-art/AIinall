# AIinALL — End-to-End Test Report (Script 04/04)

**Git Commit:** `N/A` (`git status --short` exited `128`: `fatal: not a git repository`)  
**Status:** **`BLOCKED`** (all mock/memory suites pass except live Gemini `503`; real PostgreSQL E2E blocked)

## Complete Test Matrix Executed

| Suite / Command | Exit Code | Evidence Tag | Pass / Fail / Skip |
|---|---|---|---|
| `npm run backend:build` (`tsc -p backend/tsconfig.json`) | `0` | BUILD | PASS |
| `npm run lint` (`tsc --noEmit`) | `0` | STATIC | PASS |
| `npm run build` (`vite build`) | `0` | BUILD | PASS |
| `compile_applet` + `lint_applet` | `0` | BUILD / STATIC | PASS |
| `DATABASE_URL=postgresql://placeholder:placeholder@127.0.0.1:5432/placeholder npx prisma validate --schema=backend/prisma/schema.prisma` | `0` | STATIC | PASS |
| `bash -n backend/scripts/backup-restore-verify.sh` | `0` | STATIC | PASS |
| `npm run backend:test` | `0` | `[INTEGRATION-MEMORY]` | **13 pass / 0 fail** |
| `npm run security:test` | `0` | `[MOCK]` / `[INTEGRATION-MEMORY]` | **9 pass / 0 fail** |
| `npm run reliability:test` | `0` | `[MOCK]` / `[INTEGRATION-MEMORY]` | **7 pass / 0 fail** |
| `npm run recovery:test` | `0` | `[MOCK]` / `[INTEGRATION-MEMORY]` | **4 pass / 0 fail** |
| `npx tsx --test backend/tests/ai-router-safety.test.ts` | `0` | `[MOCK]` / `[INTEGRATION-MEMORY]` | **10 pass / 0 fail** |
| `npm run voice:test` | `0` | `[INTEGRATION-MEMORY]` | **7 pass / 0 fail** |
| `npm run media:test` | `0` | `[INTEGRATION-MEMORY]` | **6 pass / 0 fail** |
| `npm run i18n:test` | `0` | `[INTEGRATION-MEMORY]` | **6 pass / 0 fail** |
| `npm run android:test` | `0` | `[MOCK]` / STATIC | **6 pass / 0 fail** |
| `npm run router:test` | **`1`** | `[MOCK NETWORK]` + `[LIVE API]` | **9 pass / 1 fail** (Test 10 live Gemini returned `503 high demand`) |
| `npm run postgres:test` | `0` | `[INTEGRATION-POSTGRES]` | **0 pass / 0 fail / 5 skipped (`BLOCKED`)** |
| `bun audit` | **`1`** | SECURITY | 26 transitive dev/CLI advisories (21 high, 5 moderate; 0 Fastify/Prisma/Zod/`@google/genai`) |

## Totals

- Automated unit/memory/static tests: **77 pass / 1 live upstream 503 fail / 5 PostgreSQL tests BLOCKED (skipped)**
- Zero tests weakened, zero `|| true`, zero fabricated PASS claims.
