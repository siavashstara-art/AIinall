# AIinALL — Production Readiness Report (Script 04/04)

**Git Commit:** `N/A` (`git status --short` exited `128`: `fatal: not a git repository`)  
**Status:** **`BLOCKED`**

## Build & Deployment Consistency

| Check | Command | Exit Code | Status |
|---|---|---|---|
| Backend TypeScript build | `npm run backend:build` | `0` | **PASS** |
| Workspace type check / lint | `npm run lint` | `0` | **PASS** |
| Frontend Vite production build | `npm run build` | `0` | **PASS** (`dist/index.html`, PWA SW generated in 2.26s) |
| Applet compile & lint | `compile_applet` + `lint_applet` | `0` | **PASS** |
| Prisma schema validate (placeholder URL) | `DATABASE_URL=... npx prisma validate` | `0` | **PASS** |
| Docker container build (`backend/Dockerfile`) | *not executed — `docker` binary missing* | `N/A` | **BLOCKED** |
| Package manager & lockfile | `bun.lock` aligned with `oven/bun:1-alpine` in `backend/Dockerfile` | N/A | **PASS (static)** |
| Provider env passthrough | `docker-compose.yml` passes `GEMINI_*` & `OPENAI_COMPAT_*` (empty defaults, no secrets) | N/A | **PASS (static)** |
| Graceful shutdown | Fastify `onClose` awaits `sweeper.stopAndDrain()`, then `store.close()` | N/A | **PASS (code + memory test)** |
| Health & readiness endpoints | `/health`, `/ready`, `/api/v1/providers/status` (includes `circuitStates`) | N/A | **PASS (code + tests)** |
| Backup script syntax | `bash -n backend/scripts/backup-restore-verify.sh` | `0` | **PASS** |
| Backup/restore live drill | *missing `pg_dump`, `pg_restore`, `psql`, `DATABASE_URL`* | `N/A` | **BLOCKED** |

## Production Environment Separation & Secret Guards

- Production startup in `backend/src/modules/configuration/env.ts` strictly enforces:
  - `SESSION_SECRET` >= 32 characters
  - `DATABASE_URL` required when `BACKEND_STORAGE_DRIVER=prisma`
  - Wildcard `*` CORS origins forbidden
  - HTTPS enforced for `OPENAI_COMPAT_BASE_URL` in production
- Currently present env vars (values never printed): `GEMINI_API_KEY`, `NODE_ENV`.
- Currently absent required prod env vars: `DATABASE_URL`, `TEST_DATABASE_URL`, `SESSION_SECRET`, `OPENAI_COMPAT_*`.
