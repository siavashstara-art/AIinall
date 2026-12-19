import type { AuditLogEntity, AuditOutcome, DataStore, StorageTx } from '../database/types.js';

export interface RecordAuditInput {
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  correlationId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  outcome: AuditOutcome;
  metadata?: Record<string, unknown> | null;
}

const SENSITIVE_KEY_PATTERN =
  /(password|secret|token|api[-_]?key|authorization|cookie|hash|credential|private[-_]?key|keystore|bearer)/i;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function sanitizeMetadata(meta?: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!meta) return null;
  return sanitizeValue(meta, 0) as Record<string, unknown>;
}

export class AuditLogService {
  constructor(private readonly store: DataStore) {}

  public async record(input: RecordAuditInput, tx?: StorageTx): Promise<AuditLogEntity> {
    const target = tx ?? this.store;
    return target.createAuditLog({
      actorUserId: input.actorUserId,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      correlationId: input.correlationId,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      outcome: input.outcome,
      metadata: sanitizeMetadata(input.metadata),
    });
  }

  public async listRecent(limit = 50): Promise<AuditLogEntity[]> {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    return this.store.listAuditLogs(safeLimit);
  }
}
