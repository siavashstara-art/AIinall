import type { FastifyInstance } from 'fastify';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type { DataStore, MeteringStatus, UsageRecordEntity } from '../database/types.js';

export class UsageService {
  constructor(private readonly store: DataStore) {}

  public async recordUsage(input: {
    requestRecordId: string;
    userId: string;
    apiKeyId?: string | null;
    modelId: string;
    pricingVersionId: string;
    inputTokens: number;
    outputTokens: number;
    ttftMs?: number | null;
    totalLatencyMs?: number | null;
    meteringStatus: MeteringStatus;
    billedAmountMinor: bigint;
  }): Promise<UsageRecordEntity> {
    return this.store.createUsageRecord({
      requestRecordId: input.requestRecordId,
      userId: input.userId,
      apiKeyId: input.apiKeyId ?? null,
      modelId: input.modelId,
      pricingVersionId: input.pricingVersionId,
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
      totalTokens: input.inputTokens + input.outputTokens,
      ttftMs: input.ttftMs ?? null,
      totalLatencyMs: input.totalLatencyMs ?? null,
      meteringStatus: input.meteringStatus,
      currency: 'IRR_TOMAN',
      billedAmountMinor: input.billedAmountMinor,
    });
  }

  public async getUserUsageSummary(userId: string, limit = 50) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const records = await this.store.listUsageRecordsByUser(userId, safeLimit);
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalBilledMinor = 0n;
    for (const r of records) {
      totalInputTokens += r.inputTokens;
      totalOutputTokens += r.outputTokens;
      totalBilledMinor += r.billedAmountMinor;
    }

    return {
      summary: {
        recordCount: records.length,
        totalInputTokens,
        totalOutputTokens,
        totalTokens: totalInputTokens + totalOutputTokens,
        totalBilledMinor: totalBilledMinor.toString(),
        currency: 'IRR_TOMAN',
      },
      records: records.map((r) => ({
        id: r.id,
        requestRecordId: r.requestRecordId,
        apiKeyId: r.apiKeyId,
        modelId: r.modelId,
        pricingVersionId: r.pricingVersionId,
        inputTokens: r.inputTokens,
        outputTokens: r.outputTokens,
        totalTokens: r.totalTokens,
        ttftMs: r.ttftMs,
        totalLatencyMs: r.totalLatencyMs,
        meteringStatus: r.meteringStatus,
        billedAmountMinor: r.billedAmountMinor.toString(),
        currency: r.currency,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }
}

export function registerUsageRoutes(
  app: FastifyInstance,
  usageService: UsageService,
  authService: AuthenticationService,
  authzService: AuthorizationService,
): void {
  app.get(
    '/api/v1/usage',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.USAGE_READ),
      ],
    },
    async (req) => {
      const query = req.query as { limit?: string };
      const limit = query.limit ? Number.parseInt(query.limit, 10) : 50;
      return usageService.getUserUsageSummary(
        req.auth!.userId,
        Number.isFinite(limit) ? limit : 50,
      );
    },
  );
}
