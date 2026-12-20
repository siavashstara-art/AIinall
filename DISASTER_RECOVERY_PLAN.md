# AIinALL — Disaster Recovery Plan (Execution Package 02 / Script 04)

**Status:** Documented (Targets defined; **Achieved RPO/RTO: `UNMEASURED — BLOCKED` until live restore drill executes**)
**Date:** 2026-12-19

## 1. Objectives — Targets vs Measured Values

| Metric | Initial Commercial Target | Measured Value | Status |
|---|---|---|---|
| Automated Backup Frequency | Every 24h full encrypted logical dump (`pg_dump`), plus WAL archiving/PITR once managed Postgres is provisioned | Not scheduled in runtime | `NOT RUN` |
| Recovery Point Objective (RPO) | Target: `<= 24h` (logical daily) / `<= 15 min` (with managed WAL/PITR) | **Unmeasured** | `BLOCKED` |
| Recovery Time Objective (RTO) | Target: `<= 60 min` (isolated restore + integrity checks + smoke test) | **Unmeasured** | `BLOCKED` |
| Backup Retention | Target: 14 days local/staging (`BACKUP_RETENTION_DAYS=14`), 30+ days encrypted off-site object storage | Policy coded in script | `PASS` (script) / `NOT RUN` (off-site) |

*(Measured RPO and RTO must NOT be claimed until a timed restore drill runs against a real PostgreSQL backup of realistic size.)*

## 2. Required Credentials & Secret Handling
- `DATABASE_URL` — read-only backup or primary DB connection (stored in secret manager / CI secrets, never in Git).
- `RESTORE_TEST_DATABASE_URL` — isolated disposable database (MUST differ from `DATABASE_URL`; script aborts if equal).
- `BACKUP_ENCRYPTION_KEY` — high-entropy external secret passed via env (`-pass env:BACKUP_ENCRYPTION_KEY`), rotated quarterly with prior key retained until encrypted backups expire.
- `BACKUP_DIR` — restricted directory (`chmod 700`), off-site synced to encrypted object storage with versioning enabled.

## 3. Standard Restore Procedure (Isolated First)
1. Provision a clean isolated PostgreSQL 16+ target database (`RESTORE_TEST_DATABASE_URL`).
2. Verify SHA-256 checksum of the encrypted archive (`sha256sum -c <file>.enc.sha256`).
3. Decrypt using `openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_ENCRYPTION_KEY`.
4. Run `pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$RESTORE_TEST_DATABASE_URL" <file>.dump`.
5. Run post-restore integrity verification:
   - Confirm public schema table list matches expected Prisma schema.
   - Confirm `_prisma_migrations` contains all expected migrations (`0001..0005`).
   - Verify **zero** unbalanced `ledger_transactions` (debit vs credit sum = 0).
   - Verify **zero** negative `wallets.available_minor` or `wallets.reserved_minor` balances.
   - Run `GET /api/v1/admin/reconciliation/deep` after connecting the backend to the restored DB.
6. Only after all integrity checks pass and incident lead signs off, cut over DNS/app `DATABASE_URL` and start `StaleRequestSweeper`.

## 4. Failure Escalation
- **Backup failure / checksum mismatch:** Alert on-call ops immediately; do not prune previous known-good backup until a fresh verified backup completes.
- **Unbalanced ledger or wallet discrepancy post-restore:** Keep customer billing paused (`503`/maintenance mode), preserve forensic dump copy, run deep reconciliation, and resolve strictly via authorized compensating entries.
- **Database outage during in-flight AI requests:** Preserve `UNKNOWN_REQUIRES_RECONCILIATION` holds after recovery; never auto-refund uncertain provider executions.
