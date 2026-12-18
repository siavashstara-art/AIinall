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

const SENSITIVE_KEY_PATTERN = /(password|secret|token|apikey|authorization|cookie|hash)/i;

function sanitizeMetadata(meta?: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!meta) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'bigint') {
      out[k] = v.toString();
    } else {
      out[k] = v;
    }
  }
  return out;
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
