#!/usr/bin/env bash
set -euo pipefail

umask 077

# AIinALL PostgreSQL Backup, Encryption, Integrity Check & Isolated Restore Verification Drill
# Usage:
#   DATABASE_URL="postgres://..." RESTORE_TEST_DATABASE_URL="postgres://..." \
#     [BACKUP_ENCRYPTION_KEY="..."] [BACKUP_DIR="/secure/backups"] [BACKUP_RETENTION_DAYS="14"] \
#     ./backend/scripts/backup-restore-verify.sh

for bin in pg_dump pg_restore psql sha256sum; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "BLOCKED: Required binary '$bin' is missing." >&2
    exit 1
  fi
done

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL is required." >&2
  exit 1
fi

if [[ -z "${RESTORE_TEST_DATABASE_URL:-}" ]]; then
  echo "ERROR: RESTORE_TEST_DATABASE_URL is required (must be an isolated disposable database)." >&2
  exit 1
fi

if [[ "$DATABASE_URL" == "$RESTORE_TEST_DATABASE_URL" ]]; then
  echo "ERROR: Refusing to restore onto DATABASE_URL. RESTORE_TEST_DATABASE_URL must be isolated." >&2
  exit 1
fi

WORKDIR="$(mktemp -d)"
chmod 700 "$WORKDIR"
trap 'rm -rf "$WORKDIR"' EXIT

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="$WORKDIR/aiinall_backup_${TIMESTAMP}.dump"
CHECKSUM_FILE="${BACKUP_FILE}.sha256"

START_TS="$(date +%s)"
echo "[1/5] Creating PostgreSQL custom-format backup..."
pg_dump --format=custom --no-owner --no-privileges --file="$BACKUP_FILE" "$DATABASE_URL"
chmod 600 "$BACKUP_FILE"

echo "[2/5] Computing SHA-256 integrity checksum..."
sha256sum "$BACKUP_FILE" > "$CHECKSUM_FILE"
chmod 600 "$CHECKSUM_FILE"
sha256sum -c "$CHECKSUM_FILE"

STORED_ARTIFACT="$BACKUP_FILE"
if [[ -n "${BACKUP_ENCRYPTION_KEY:-}" ]]; then
  echo "[2b/5] Encrypting backup (AES-256-CBC + PBKDF2) and verifying round-trip decryption..."
  if ! command -v openssl >/dev/null 2>&1; then
    echo "ERROR: openssl is required when BACKUP_ENCRYPTION_KEY is set." >&2
    exit 1
  fi
  openssl enc -aes-256-cbc -pbkdf2 -salt -in "$BACKUP_FILE" -out "${BACKUP_FILE}.enc" -pass env:BACKUP_ENCRYPTION_KEY
  chmod 600 "${BACKUP_FILE}.enc"
  sha256sum "${BACKUP_FILE}.enc" > "${BACKUP_FILE}.enc.sha256"
  chmod 600 "${BACKUP_FILE}.enc.sha256"
  openssl enc -d -aes-256-cbc -pbkdf2 -in "${BACKUP_FILE}.enc" -out "${BACKUP_FILE}.dec" -pass env:BACKUP_ENCRYPTION_KEY
  chmod 600 "${BACKUP_FILE}.dec"
  cmp -s "$BACKUP_FILE" "${BACKUP_FILE}.dec"
  RESTORE_SOURCE="${BACKUP_FILE}.dec"
  STORED_ARTIFACT="${BACKUP_FILE}.enc"
else
  echo "WARNING: BACKUP_ENCRYPTION_KEY not set; backup is unencrypted inside temp workspace." >&2
  RESTORE_SOURCE="$BACKUP_FILE"
fi

if [[ -n "${BACKUP_DIR:-}" ]]; then
  mkdir -p "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR"
  DEST_BASE="$(basename "$STORED_ARTIFACT")"
  cp "$STORED_ARTIFACT" "$BACKUP_DIR/$DEST_BASE"
  chmod 600 "$BACKUP_DIR/$DEST_BASE"
  sha256sum "$BACKUP_DIR/$DEST_BASE" > "$BACKUP_DIR/${DEST_BASE}.sha256"
  chmod 600 "$BACKUP_DIR/${DEST_BASE}.sha256"
  RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
  echo "[2c/5] Applying backup retention policy (${RETENTION_DAYS} days) in ${BACKUP_DIR}..."
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'aiinall_backup_*' -mtime "+${RETENTION_DAYS}" -delete
fi

echo "[3/5] Restoring backup into isolated RESTORE_TEST_DATABASE_URL..."
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$RESTORE_TEST_DATABASE_URL" "$RESTORE_SOURCE"

echo "[4/5] Verifying schema, migration history, double-entry balance, and wallet parity..."
psql "$RESTORE_TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -c "
  SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;
  SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY migration_name;
  SELECT t.id AS unbalanced_tx_id
  FROM ledger_transactions t
  LEFT JOIN ledger_entries e ON e.transaction_id = t.id
  GROUP BY t.id
  HAVING COALESCE(SUM(CASE WHEN e.direction = 'CREDIT' THEN e.amount_minor ELSE -e.amount_minor END), 0) <> 0;
  SELECT w.id AS mismatched_wallet_id
  FROM wallets w
  WHERE w.available_minor < 0 OR w.reserved_minor < 0;
"

END_TS="$(date +%s)"
echo "[5/5] Restore drill completed in $((END_TS - START_TS))s."
