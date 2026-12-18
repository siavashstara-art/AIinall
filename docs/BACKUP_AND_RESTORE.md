# TAVANA AI — PostgreSQL Backup & Restore Runbook

Target host: Single Germany VPS (4 vCPU, 8 GB RAM, 80 GB NVMe).
All timestamps are stored and archived in UTC.

## 1. Automated Daily Logical Backup

Run via cron or systemd timer as a dedicated non-root backup user with `0600` `.pgpass` permissions (never pass passwords on the CLI):

```bash
#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="/var/backups/tavana-ai/postgres"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/tavana_ai_${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"
docker exec tavana-postgres pg_dump \
  --format=custom \
  --compress=6 \
  --no-owner \
  --no-privileges \
  --username="${POSTGRES_USER:-tavana}" \
  "${POSTGRES_DB:-tavana_ai}" > "${OUT_FILE}"

sha256sum "${OUT_FILE}" > "${OUT_FILE}.sha256"

# Retain 14 days locally to protect 80 GB NVMe capacity
find "${BACKUP_DIR}" -type f -name "tavana_ai_*.dump*" -mtime +14 -delete
```

Encrypt and sync daily backups off-host (e.g., encrypted S3/Backblaze/Hetzner Storage Box via `restic` or `rclone crypt`).

## 2. Restore & Verification Procedure

Always verify backup integrity before restoring:

```bash
sha256sum -c /var/backups/tavana-ai/postgres/tavana_ai_<TIMESTAMP>.dump.sha256
```

Restore into a clean verification database first before touching production:

```bash
docker exec -i tavana-postgres createdb -U tavana tavana_ai_verify
docker exec -i tavana-postgres pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --single-transaction \
  -U tavana \
  -d tavana_ai_verify < /var/backups/tavana-ai/postgres/tavana_ai_<TIMESTAMP>.dump
```

## 3. Post-Restore Financial Integrity Checks

After every restore drill, verify double-entry ledger balance and wallet reconciliation:

```sql
-- 1. Every ledger transaction must balance (sum(DEBIT) = sum(CREDIT))
SELECT transaction_id
FROM ledger_entries
GROUP BY transaction_id
HAVING
  SUM(CASE WHEN direction = 'DEBIT' THEN amount_minor ELSE 0 END) <>
  SUM(CASE WHEN direction = 'CREDIT' THEN amount_minor ELSE 0 END);

-- 2. Check for any unresolved provider outcomes requiring manual reconciliation
SELECT id, user_id, reserved_amount_minor, created_at
FROM request_records
WHERE state = 'UNKNOWN_REQUIRES_RECONCILIATION'
ORDER BY created_at ASC;
```

## 4. Database Migration Process

1. Take a pre-migration backup (`pg_dump --format=custom`).
2. Inspect pending SQL migrations in `backend/prisma/migrations/`.
3. Apply migrations using:
   ```bash
   npx prisma migrate deploy --schema=backend/prisma/schema.prisma
   ```
4. Never run `prisma migrate reset` or `prisma db push --force-reset` against production.
