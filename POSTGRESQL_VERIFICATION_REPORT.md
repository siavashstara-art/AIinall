# AIinALL — PostgreSQL Verification Report (Script 01/04)

**Status:** `BLOCKED`  
**Git Commit:** `N/A` (`git status --short` exited `128`: `fatal: not a git repository`)

## Environment Blockers (Actual Evidence)

| Dependency | Status |
|---|---|
| `psql`, `postgres`, `pg_isready`, `pg_dump`, `pg_restore` | **MISSING** |
| `docker` | **MISSING** |
| `DATABASE_URL` | **UNSET** |
| `TEST_DATABASE_URL` | **UNSET** |

No real PostgreSQL server is reachable in this sandbox, and in-memory tests are **never** substituted for real PostgreSQL verification.

## Schema & Migration Audit

| Check | Command | Exit Code | Result |
|---|---|---|---|
| Prisma validate (no env) | `npx prisma validate --schema=backend/prisma/schema.prisma` | `1` | `P1012: Environment variable not found: DATABASE_URL` |
| Prisma validate (placeholder URL) | `DATABASE_URL=postgresql://placeholder:placeholder@127.0.0.1:5432/placeholder npx prisma validate --schema=backend/prisma/schema.prisma` | `0` | `The schema at backend/prisma/schema.prisma is valid` |

Migration inventory (`provider = "postgresql"` in `backend/prisma/migrations/migration_lock.toml`):
1. `0001_init/migration.sql` (19,335 bytes)
2. `0002_voice_quotas/migration.sql` (5,413 bytes)
3. `0003_media_entitlements/migration.sql` (6,024 bytes)
4. `0004_code_studio/migration.sql` (4,377 bytes)
5. `0005_ai_router_safety/migration.sql` (3,187 bytes)

Total `CREATE TABLE` / `UNIQUE` / `CHECK` / `FOREIGN KEY` constraints across migrations: `146`.

## Real PostgreSQL Test Harness (`npm run postgres:test`)

Created `backend/tests/postgres-integration.test.ts` strictly gated on `TEST_DATABASE_URL` (no memory fallback). Executed result:

- Command: `npm run postgres:test`
- Exit Code: `0` (all 5 tests explicitly **SKIPPED** with `BLOCKED: TEST_DATABASE_URL is not set`)
- `0 pass / 0 fail / 5 skipped (BLOCKED)`:
  - `0.` Connectivity (`SELECT 1`) — **BLOCKED**
  - `1.` Migration ordering `0001..0005` vs `_prisma_migrations` — **BLOCKED**
  - `2.` 10 concurrent reservations under `SELECT ... FOR UPDATE` — **BLOCKED**
  - `3.` 20 concurrent settlements settle exactly once — **BLOCKED**
  - `4.` `StaleRequestSweeper` recovery preserving `UNKNOWN_REQUIRES_RECONCILIATION` — **BLOCKED**

## Reproducible Command Once PostgreSQL Is Provisioned

```bash
export TEST_DATABASE_URL="postgresql://user:pass@host:5432/aiinall_test"
npx prisma migrate deploy --schema=backend/prisma/schema.prisma
npm run postgres:test
```
