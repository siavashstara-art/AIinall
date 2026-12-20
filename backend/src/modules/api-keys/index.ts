import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuditLogService } from '../audit-logs/service.js';
import { hashSecretToken } from '../authentication/crypto.js';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import type { AppConfig } from '../configuration/env.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type { ApiKeyEntity, DataStore } from '../database/types.js';

const createApiKeySchema = z.object({
  name: z.string().min(2).max(80),
  rateLimitRpm: z.number().int().min(1).max(600).default(30),
  spendCapMinor: z
    .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
    .transform((v) => BigInt(v)),
});

const updateApiKeySchema = z.object({
  status: z.enum(['ACTIVE', 'PAUSED', 'REVOKED']).optional(),
  rateLimitRpm: z.number().int().min(1).max(600).optional(),
  spendCapMinor: z
    .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
    .transform((v) => BigInt(v))
    .optional(),
});

/**
 * Single-instance in-memory sliding-window RPM limiter for API keys.
 * LIMITATION: Enforces limits per Node.js process only (no Redis / distributed store).
 * Multi-instance deployments require an external shared limiter or sticky routing.
 */
export class ApiKeyRateLimiter {
  private readonly hitsByKeyId = new Map<string, number[]>();

  constructor(private readonly windowMs = 60_000) {}

  public checkAndConsume(apiKeyId: string, limitRpm: number, nowMs = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterMs: number;
  } {
    const safeLimit = Math.max(1, limitRpm);
    const cutoff = nowMs - this.windowMs;
    const prev = this.hitsByKeyId.get(apiKeyId) ?? [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= safeLimit) {
      const oldest = active[0] ?? nowMs;
      const retryAfterMs = Math.max(0, oldest + this.windowMs - nowMs);
      this.hitsByKeyId.set(apiKeyId, active);
      return { allowed: false, remaining: 0, retryAfterMs };
    }

    active.push(nowMs);
    this.hitsByKeyId.set(apiKeyId, active);
    return { allowed: true, remaining: Math.max(0, safeLimit - active.length), retryAfterMs: 0 };
  }

  public reset(apiKeyId?: string): void {
    if (apiKeyId) {
      this.hitsByKeyId.delete(apiKeyId);
    } else {
      this.hitsByKeyId.clear();
    }
  }
}

export class ApiKeysService {
  constructor(
    private readonly store: DataStore,
    private readonly audit: AuditLogService,
    private readonly config: AppConfig,
  ) {}

  public async createKey(
    userId: string,
    input: { name: string; rateLimitRpm: number; spendCapMinor: bigint },
    meta: {
      correlationId: string;
      ipAddress: string | null;
      userAgent: string | null;
      idempotencyKey?: string;
    },
  ) {
    const scopedIdemKey = meta.idempotencyKey
      ? `api-key-create:${userId}:${meta.idempotencyKey.trim()}`
      : null;

    if (scopedIdemKey) {
      const existingIdem = await this.store.findIdempotencyRecord(scopedIdemKey);
      if (existingIdem) {
        throw new AppError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'An API key creation request with this Idempotency-Key was already processed. Raw secret keys are returned only once at creation.',
        );
      }
    }

    const rawSecret = `tvn_live_${crypto.randomBytes(24).toString('base64url')}`;
    const keyPrefix = `${rawSecret.slice(0, 14)}••••${rawSecret.slice(-4)}`;
    const keyHash = hashSecretToken(rawSecret, this.config.sessionSecret);

    const created = await this.store.runTransaction(async (tx) => {
      if (scopedIdemKey) {
        const raced = await tx.findIdempotencyRecord(scopedIdemKey);
        if (raced) {
          throw new AppError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'An API key creation request with this Idempotency-Key was already processed.',
          );
        }
        const requestHash = crypto
          .createHash('sha256')
          .update(`${userId}:${input.name.trim()}:${input.rateLimitRpm}:${input.spendCapMinor.toString()}`)
          .digest('hex');
        await tx.createIdempotencyRecord({
          key: scopedIdemKey,
          userId,
          scope: 'api_keys.create',
          requestHash,
          status: 'COMPLETED',
          responseStatusCode: 201,
          // Never persist raw secretKeyOnce inside idempotency records.
          responseBody: { keyPrefix },
          lockedUntil: null,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });
      }

      const entity = await tx.createApiKey({
        userId,
        name: input.name.trim(),
        keyPrefix,
        keyHash,
        status: 'ACTIVE',
        rateLimitRpm: input.rateLimitRpm,
        spendCapMinor: input.spendCapMinor,
        spentMinor: 0n,
        currency: 'IRR_TOMAN',
        lastUsedAt: null,
        expiresAt: null,
        revokedAt: null,
      });
      await this.audit.record(
        {
          actorUserId: userId,
          action: 'api_keys.create',
          resourceType: 'api_key',
          resourceId: entity.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          outcome: 'SUCCESS',
          metadata: {
            keyPrefix,
            rateLimitRpm: input.rateLimitRpm,
            spendCapMinor: input.spendCapMinor.toString(),
          },
        },
        tx,
      );
      return entity;
    });

    return {
      apiKey: this.toPublicKey(created),
      // Returned strictly once at creation time; only the HMAC-SHA256 hash is persisted.
      secretKeyOnce: rawSecret,
    };
  }

  public async listKeys(userId: string) {
    const keys = await this.store.listApiKeysByUser(userId);
    return keys.map((k) => this.toPublicKey(k));
  }

  public async updateKey(
    userId: string,
    keyId: string,
    patch: { status?: 'ACTIVE' | 'PAUSED' | 'REVOKED'; rateLimitRpm?: number; spendCapMinor?: bigint },
    meta: { correlationId: string; ipAddress: string | null; userAgent: string | null },
  ) {
    const existing = await this.store.findApiKeyById(keyId);
    if (!existing || existing.userId !== userId) {
      throw new AppError(404, 'NOT_FOUND', 'API key not found.');
    }
    if (existing.status === 'REVOKED' && patch.status && patch.status !== 'REVOKED') {
      throw new AppError(409, 'CONFLICT', 'A revoked API key cannot be re-activated.');
    }

    const updated = await this.store.runTransaction(async (tx) => {
      const next = await tx.updateApiKey(keyId, {
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.status === 'REVOKED' ? { revokedAt: new Date() } : {}),
        ...(patch.rateLimitRpm !== undefined ? { rateLimitRpm: patch.rateLimitRpm } : {}),
        ...(patch.spendCapMinor !== undefined ? { spendCapMinor: patch.spendCapMinor } : {}),
      });
      await this.audit.record(
        {
          actorUserId: userId,
          action: patch.status === 'REVOKED' ? 'api_keys.revoke' : 'api_keys.update',
          resourceType: 'api_key',
          resourceId: keyId,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          outcome: 'SUCCESS',
          metadata: { status: next.status, rateLimitRpm: next.rateLimitRpm },
        },
        tx,
      );
      return next;
    });

    return this.toPublicKey(updated);
  }

  private toPublicKey(k: ApiKeyEntity) {
    return {
      id: k.id,
      name: k.name,
      keyPrefix: k.keyPrefix,
      status: k.status,
      rateLimitRpm: k.rateLimitRpm,
      spendCapMinor: k.spendCapMinor.toString(),
      spentMinor: k.spentMinor.toString(),
      currency: k.currency,
      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
      revokedAt: k.revokedAt?.toISOString() ?? null,
      createdAt: k.createdAt.toISOString(),
    };
  }
}

export function registerApiKeysRoutes(
  app: FastifyInstance,
  apiKeysService: ApiKeysService,
  authService: AuthenticationService,
  authzService: AuthorizationService,
): void {
  const preHandler = [
    authService.authenticate,
    authzService.requirePermission(PERMISSION_CODES.API_KEYS_MANAGE),
  ];

  app.get('/api/v1/api-keys', { preHandler }, async (req) => {
    const keys = await apiKeysService.listKeys(req.auth!.userId);
    return { apiKeys: keys };
  });

  app.post('/api/v1/api-keys', { preHandler }, async (req, reply) => {
    const parsed = createApiKeySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid API key payload.', {
        issues: parsed.error.issues,
      });
    }
    const rawIdemHeader = req.headers['idempotency-key'];
    const idempotencyKey =
      typeof rawIdemHeader === 'string' && rawIdemHeader.trim().length > 0
        ? rawIdemHeader.trim()
        : undefined;
    if (idempotencyKey && (idempotencyKey.length < 8 || idempotencyKey.length > 128)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Idempotency-Key header must be between 8 and 128 characters.',
      );
    }
    const result = await apiKeysService.createKey(req.auth!.userId, parsed.data, {
      correlationId: req.correlationId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] ?? null,
      idempotencyKey,
    });
    return reply.status(201).send(result);
  });

  app.patch('/api/v1/api-keys/:id', { preHandler }, async (req) => {
    const params = req.params as { id: string };
    const parsed = updateApiKeySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid API key update payload.', {
        issues: parsed.error.issues,
      });
    }
    const apiKey = await apiKeysService.updateKey(req.auth!.userId, params.id, parsed.data, {
      correlationId: req.correlationId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return { apiKey };
  });
}
