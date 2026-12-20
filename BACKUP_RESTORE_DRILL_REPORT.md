# AIinALL — Backup, Encryption & Restore Drill Report (Execution Package 02 / Script 04)

**Status:**
- Backup Script Hardening & Syntax: `PASS`
- Encryption / Checksum / Permissions Round-Trip (synthetic file): `PASS`
- **Live PostgreSQL Backup & Isolated Restore Drill: `BLOCKED`** (`pg_dump`, `pg_restore`, `psql`, `docker` unavailable; `DATABASE_URL` / `TEST_DATABASE_URL` unset)

**Date:** 2026-12-19

## 1. Hardened Backup Script (`backend/scripts/backup-restore-verify.sh`)
Improvements completed in Execution Package 02:
- Enforces `umask 077`, `chmod 700` on temp & backup directories, and `chmod 600` on dump, encrypted artifact, decrypted temp copy, and SHA-256 checksum files.
- Generates UTC timestamped artifacts (`aiinall_backup_YYYYMMDDTHHMMSSZ.dump`).
- Refuses to restore onto `DATABASE_URL` (requires isolated `RESTORE_TEST_DATABASE_URL`).
- Computes and verifies SHA-256 checksum (`sha256sum -c`) before encryption/restore.
- Encrypts backup with **AES-256-CBC + PBKDF2** via `openssl` using external env var `BACKUP_ENCRYPTION_KEY` (never hardcoded, never printed), creates encrypted artifact SHA-256 checksum, and verifies byte-for-byte decryption round-trip (`cmp -s`).
- Supports optional persistent storage (`BACKUP_DIR`) with automated retention pruning (`BACKUP_RETENTION_DAYS`, default `14`).
- Step 4 post-restore checks verify:
  1. Public schema tables exist.
  2. `_prisma_migrations` history table is populated and ordered.
  3. Zero unbalanced double-entry `ledger_transactions`.
  4. Zero negative `wallets.available_minor` or `wallets.reserved_minor` balances.

## 2. Verification Evidence Executed

| Check | Command / Scope | Exit Code | Result |
|---|---|---|---|
| Script syntax validation | `bash -n backend/scripts/backup-restore-verify.sh` | `0` | `PASS` (syntax only — NOT restore proof) |
| Encryption, SHA-256 & `chmod 600` round-trip | Synthetic temp payload via `openssl enc -aes-256-cbc -pbkdf2` + `sha256sum -c` + `cmp -s` + `ls -l` (`-rw-------` confirmed) | `0` | `PASS` (`CRYPTO_ROUNDTRIP_OK` — NOT DB restore proof) |
| Live PostgreSQL backup & isolated restore drill | `pg_dump` / `pg_restore` / `psql` unavailable in environment | — | **`BLOCKED`** |

## 3. Environment Tool Availability
- Present: `/usr/bin/openssl`, `/usr/bin/sha256sum`, `/usr/bin/gpg`, `/usr/local/bin/bun`, `/usr/local/bin/node`
- Missing: `psql`, `pg_dump`, `pg_restore`, `pg_isready`, `postgres`, `docker`

> **Honesty Note:** Shell syntax validation and synthetic encryption round-trips **do not** prove PostgreSQL backup/restore correctness. The actual database restore drill remains strictly **`BLOCKED`** until executed against an isolated PostgreSQL instance.
