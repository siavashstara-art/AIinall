import type { DataStore } from './types.js';

/**
 * Persists per-user module collections through the existing authoritative DataStore
 * (`system_configs` table in PostgreSQL when `DATABASE_URL` is configured, or
 * `InMemoryTransactionalStore` during preview/tests).
 *
 * Keeps strict per-user key isolation without duplicating database authorities.
 */
export async function loadUserCollection<T>(
  store: DataStore,
  namespace: string,
  userId: string,
  fallback: T,
): Promise<T> {
  const key = buildKey(namespace, userId);
  const existing = await store.findSystemConfig(key);
  if (!existing || existing.valueJson === null || existing.valueJson === undefined) {
    return fallback;
  }
  return existing.valueJson as T;
}

export async function saveUserCollection<T>(
  store: DataStore,
  namespace: string,
  userId: string,
  value: T,
  description: string,
): Promise<void> {
  const key = buildKey(namespace, userId);
  await store.upsertSystemConfig({
    key,
    category: 'OPERATIONS',
    valueJson: value,
    description,
    isSensitive: false,
    updatedByUserId: isUuid(userId) ? userId : null,
  });
}

function buildKey(namespace: string, userId: string): string {
  const safeNs = namespace.replace(/[^a-z0-9_.-]/gi, '_').slice(0, 48);
  const safeUser = userId.replace(/[^a-z0-9_.-]/gi, '_').slice(0, 64);
  return `lab_store.${safeNs}.${safeUser}`;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
