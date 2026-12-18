import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type {
  CurrencyUnit,
  DataStore,
  MediaGenerationRecordEntity,
  MediaGenerationType,
  MediaTierPolicyEntity,
  StorageTx,
  SubscriptionEntitlementSnapshotEntity,
  SubscriptionTierCode,
} from '../database/types.js';
import type { LedgerAuditMeta, LedgerService } from '../ledger/service.js';
import type { ProviderRegistry } from '../providers/contracts.js';

export interface MediaQuotaBucketDto {
  mediaType: MediaGenerationType;
  enabled: boolean;
  quotaLimit: number;
  usedUnits: number;
  reservedUnits: number;
  pendingReconciliationUnits: number;
  remainingUnits: number;
  usedPaidOverageUnits: number;
  resetPeriodHours: number;
  nextResetAt: string | null;
  allowPaidOverage: boolean;
  overagePriceMinor: string;
  currency: CurrencyUnit;
  engineAvailable: boolean;
  availableEngines: Array<{
    providerCode: string;
    supportedModels: string[];
  }>;
}

export interface MediaEntitlementSummaryDto {
  tierCode: SubscriptionTierCode;
  walletAvailableMinor: string;
  currency: CurrencyUnit;
  image: MediaQuotaBucketDto;
  video: MediaQuotaBucketDto;
  recentGenerations: Array<{
    id: string;
    mediaType: MediaGenerationType;
    tierCodeAtReservation: SubscriptionTierCode;
    providerCode: string;
    modelCode: string;
    status: MediaGenerationRecordEntity['status'];
    isPaidOverage: boolean;
    consumedQuotaUnits: number;
    billedOverageMinor: string;
    providerJobId: string | null;
    providerCostMinor: string;
    currency: CurrencyUnit;
    startedAt: string;
    windowExpiresAt: string;
    completedAt: string | null;
    reconciledAt: string | null;
    failureReason: string | null;
  }>;
}

export interface MediaPreflightDto {
  tierCode: SubscriptionTierCode;
  mediaType: MediaGenerationType;
  enabledForTier: boolean;
  engineAvailable: boolean;
  quotaLimit: number;
  remainingIncludedUnits: number;
  willUseIncludedUnit: boolean;
  requiresPaidOverage: boolean;
  allowPaidOverage: boolean;
  overagePriceMinor: string;
  currency: CurrencyUnit;
  walletAvailableMinor: string;
  walletSufficientForOverage: boolean;
  resetPeriodHours: number;
  nextResetAt: string | null;
}

export interface SubscriptionSnapshotDto {
  id: string;
  previousTierCode: SubscriptionTierCode | null;
  tierCode: SubscriptionTierCode;
  reason: string;
  purchaseAmountMinor: string;
  currency: CurrencyUnit;
  ledgerTransactionId: string | null;
  voiceIncludedSeconds: number;
  voiceRollingWindowHours: number;
  imageEnabled: boolean;
  imageQuotaLimit: number;
  imageResetPeriodHours: number;
  videoEnabled: boolean;
  videoQuotaLimit: number;
  videoResetPeriodHours: number;
  policySnapshotJson: Record<string, unknown>;
  effectiveFrom: string;
  createdAt: string;
}

const DEFAULT_MEDIA_RESERVATION_TTL_MS = 15 * 60 * 1000; // 15 minutes

export class MediaEntitlementService {
  private nowProvider: () => Date;

  constructor(
    private readonly store: DataStore,
    private readonly ledger: LedgerService,
    private readonly providers: ProviderRegistry,
    private readonly audit: AuditLogService,
    options?: { nowProvider?: () => Date },
  ) {
    this.nowProvider = options?.nowProvider ?? (() => new Date());
  }

  public setClock(nowProvider: () => Date): void {
    this.nowProvider = nowProvider;
  }

  private now(): Date {
    return this.nowProvider();
  }

  private async getUserTierAndPolicy(
    tx: StorageTx,
    userId: string,
  ): Promise<{ tierCode: SubscriptionTierCode; policy: MediaTierPolicyEntity }> {
    const sub = await tx.findUserSubscription(userId);
    const tierCode: SubscriptionTierCode = sub?.tierCode ?? 'FREE';
    const policy = await tx.findMediaTierPolicy(tierCode);
    if (!policy) {
      throw new AppError(500, 'INTERNAL_ERROR', `Media tier policy not configured for ${tierCode}.`);
    }
    return { tierCode, policy };
  }

  private async expireStaleReservationsInTx(
    tx: StorageTx,
    userId: string,
    now: Date,
    meta?: LedgerAuditMeta,
  ): Promise<void> {
    const records = await tx.listMediaGenerationsByUser(userId);
    for (const rec of records) {
      if (rec.status === 'RESERVED' && rec.reservationExpiresAt.getTime() <= now.getTime()) {
        if (rec.requestRecordId && rec.reservedOverageMinor > 0n) {
          await this.ledger.releaseReservationInTx(
            tx,
            {
              requestRecordId: rec.requestRecordId,
              idempotencyKey: `media-expire-release:${rec.id}`,
              reason: `Auto-expired stale ${rec.mediaType.toLowerCase()} generation reservation ${rec.id}`,
            },
            meta ?? {
              actorUserId: userId,
              correlationId: `media-expire-${rec.id}`,
              ipAddress: null,
              userAgent: null,
            },
          );
        }
        await tx.updateMediaGenerationRecord(rec.id, {
          status: 'EXPIRED',
          consumedQuotaUnits: 0,
          billedOverageMinor: 0n,
          completedAt: now,
          failureReason: 'Reservation expired before completion',
        });
      }
    }
  }

  private computeBucketFromRecords(
    mediaType: MediaGenerationType,
    policy: MediaTierPolicyEntity,
    records: MediaGenerationRecordEntity[],
    now: Date,
  ): MediaQuotaBucketDto {
    const enabled = mediaType === 'IMAGE' ? policy.imageEnabled : policy.videoEnabled;
    const quotaLimit = mediaType === 'IMAGE' ? policy.imageQuotaLimit : policy.videoQuotaLimit;
    const resetPeriodHours =
      mediaType === 'IMAGE' ? policy.imageResetPeriodHours : policy.videoResetPeriodHours;
    const allowPaidOverage =
      mediaType === 'IMAGE' ? policy.imageAllowPaidOverage : policy.videoAllowPaidOverage;
    const overagePriceMinor =
      mediaType === 'IMAGE' ? policy.imageOveragePriceMinor : policy.videoOveragePriceMinor;

    const nowMs = now.getTime();
    let usedUnits = 0;
    let reservedUnits = 0;
    let pendingReconciliationUnits = 0;
    let usedPaidOverageUnits = 0;
    let earliestExpiryMs: number | null = null;

    for (const rec of records) {
      if (rec.mediaType !== mediaType) continue;
      const inWindow = rec.windowExpiresAt.getTime() > nowMs;
      if (!inWindow) continue;

      if (rec.status === 'SUCCEEDED' || rec.status === 'RECONCILED_CONSUMED') {
        if (rec.isPaidOverage) {
          usedPaidOverageUnits += 1;
        } else if (rec.consumedQuotaUnits > 0) {
          usedUnits += rec.consumedQuotaUnits;
          const exp = rec.windowExpiresAt.getTime();
          if (earliestExpiryMs === null || exp < earliestExpiryMs) {
            earliestExpiryMs = exp;
          }
        }
      } else if (rec.status === 'RESERVED') {
        if (!rec.isPaidOverage && rec.reservedQuotaUnits > 0) {
          reservedUnits += rec.reservedQuotaUnits;
          const exp = rec.windowExpiresAt.getTime();
          if (earliestExpiryMs === null || exp < earliestExpiryMs) {
            earliestExpiryMs = exp;
          }
        }
      } else if (rec.status === 'INTERRUPTED_PENDING_RECONCILIATION') {
        if (!rec.isPaidOverage && rec.reservedQuotaUnits > 0) {
          pendingReconciliationUnits += rec.reservedQuotaUnits;
          const exp = rec.windowExpiresAt.getTime();
          if (earliestExpiryMs === null || exp < earliestExpiryMs) {
            earliestExpiryMs = exp;
          }
        }
      }
      // FAILED, RECONCILED_RELEASED, EXPIRED consume 0 quota units.
    }

    const totalHeld = usedUnits + reservedUnits + pendingReconciliationUnits;
    const remainingUnits = enabled ? Math.max(0, quotaLimit - totalHeld) : 0;

    const adapters = this.providers.listVerifiedMediaAdapters(mediaType);

    return {
      mediaType,
      enabled,
      quotaLimit,
      usedUnits,
      reservedUnits,
      pendingReconciliationUnits,
      remainingUnits,
      usedPaidOverageUnits,
      resetPeriodHours,
      nextResetAt: earliestExpiryMs !== null ? new Date(earliestExpiryMs).toISOString() : null,
      allowPaidOverage,
      overagePriceMinor: overagePriceMinor.toString(),
      currency: policy.currency,
      engineAvailable: adapters.length > 0,
      availableEngines: adapters.map((a) => ({
        providerCode: a.providerCode,
        supportedModels: [...a.supportedModels],
      })),
    };
  }

  public async getUserEntitlement(userId: string): Promise<MediaEntitlementSummaryDto> {
    const now = this.now();
    return this.store.runTransaction(async (tx) => {
      await this.expireStaleReservationsInTx(tx, userId, now);
      const { tierCode, policy } = await this.getUserTierAndPolicy(tx, userId);
      const wallet = await tx.findWalletByUserId(userId, 'IRR_TOMAN');
      const allRecords = await tx.listMediaGenerationsByUser(userId);

      const image = this.computeBucketFromRecords('IMAGE', policy, allRecords, now);
      const video = this.computeBucketFromRecords('VIDEO', policy, allRecords, now);

      return {
        tierCode,
        walletAvailableMinor: (wallet?.availableMinor ?? 0n).toString(),
        currency: policy.currency,
        image,
        video,
        recentGenerations: allRecords.slice(0, 20).map((r) => ({
          id: r.id,
          mediaType: r.mediaType,
          tierCodeAtReservation: r.tierCodeAtReservation,
          providerCode: r.providerCode,
          modelCode: r.modelCode,
          status: r.status,
          isPaidOverage: r.isPaidOverage,
          consumedQuotaUnits: r.consumedQuotaUnits,
          billedOverageMinor: r.billedOverageMinor.toString(),
          providerJobId: r.providerJobId,
          providerCostMinor: r.providerCostMinor.toString(),
          currency: r.currency,
          startedAt: r.startedAt.toISOString(),
          windowExpiresAt: r.windowExpiresAt.toISOString(),
          completedAt: r.completedAt ? r.completedAt.toISOString() : null,
          reconciledAt: r.reconciledAt ? r.reconciledAt.toISOString() : null,
          failureReason: r.failureReason,
        })),
      };
    });
  }

  public async preflightGeneration(input: {
    userId: string;
    mediaType: MediaGenerationType;
    modelCode?: string;
  }): Promise<MediaPreflightDto> {
    const now = this.now();
    return this.store.runTransaction(async (tx) => {
      await this.expireStaleReservationsInTx(tx, input.userId, now);
      const { tierCode, policy } = await this.getUserTierAndPolicy(tx, input.userId);
      const wallet = await tx.findWalletByUserId(input.userId, 'IRR_TOMAN');
      const walletAvailable = wallet?.availableMinor ?? 0n;
      const allRecords = await tx.listMediaGenerationsByUser(input.userId, input.mediaType);

      const bucket = this.computeBucketFromRecords(input.mediaType, policy, allRecords, now);
      const adapter = this.providers.findVerifiedMediaAdapter(input.mediaType, input.modelCode);
      const willUseIncludedUnit = bucket.enabled && bucket.remainingUnits >= 1;
      const requiresPaidOverage = !willUseIncludedUnit;
      const overageMinor = BigInt(bucket.overagePriceMinor);

      return {
        tierCode,
        mediaType: input.mediaType,
        enabledForTier: bucket.enabled,
        engineAvailable: Boolean(adapter),
        quotaLimit: bucket.quotaLimit,
        remainingIncludedUnits: bucket.remainingUnits,
        willUseIncludedUnit,
        requiresPaidOverage,
        allowPaidOverage: bucket.allowPaidOverage,
        overagePriceMinor: bucket.overagePriceMinor,
        currency: bucket.currency,
        walletAvailableMinor: walletAvailable.toString(),
        walletSufficientForOverage: !requiresPaidOverage || walletAvailable >= overageMinor,
        resetPeriodHours: bucket.resetPeriodHours,
        nextResetAt: bucket.nextResetAt,
      };
    });
  }

  public async reserveGeneration(
    input: {
      userId: string;
      mediaType: MediaGenerationType;
      modelCode?: string;
      allowPaidOverage: boolean;
      idempotencyKey: string;
      reservationTtlMs?: number;
    },
    meta: LedgerAuditMeta,
  ): Promise<{
    job: MediaGenerationRecordEntity;
    replayed: boolean;
  }> {
    const now = this.now();
    const ttlMs = input.reservationTtlMs ?? DEFAULT_MEDIA_RESERVATION_TTL_MS;

    return this.store.runTransaction(async (tx) => {
      const existing = await tx.findMediaGenerationByReservationKey(input.idempotencyKey);
      if (existing) {
        if (existing.userId !== input.userId || existing.mediaType !== input.mediaType) {
          throw new AppError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Reservation idempotency key belongs to a different request.',
          );
        }
        return { job: existing, replayed: true };
      }

      await this.expireStaleReservationsInTx(tx, input.userId, now, meta);
      const { tierCode, policy } = await this.getUserTierAndPolicy(tx, input.userId);
      const allRecords = await tx.listMediaGenerationsByUser(input.userId, input.mediaType);
      const bucket = this.computeBucketFromRecords(input.mediaType, policy, allRecords, now);

      const useIncludedUnit = bucket.enabled && bucket.remainingUnits >= 1;
      const overageMinor = BigInt(bucket.overagePriceMinor);

      if (!useIncludedUnit) {
        if (!bucket.enabled && !bucket.allowPaidOverage) {
          throw new AppError(
            403,
            'MEDIA_GENERATION_DISABLED',
            `${input.mediaType} generation is disabled for the ${tierCode} subscription tier.`,
            {
              tierCode,
              mediaType: input.mediaType,
              enabled: false,
            },
          );
        }
        if (!bucket.allowPaidOverage || !input.allowPaidOverage) {
          throw new AppError(
            403,
            'MEDIA_QUOTA_EXCEEDED',
            `${input.mediaType} generation quota is exhausted (${bucket.usedUnits}/${bucket.quotaLimit} used, ${bucket.reservedUnits} reserved). Enable paid wallet overage or wait for quota reset.`,
            {
              tierCode,
              mediaType: input.mediaType,
              quotaLimit: bucket.quotaLimit,
              remainingUnits: bucket.remainingUnits,
              allowPaidOverage: bucket.allowPaidOverage,
              overagePriceMinor: bucket.overagePriceMinor,
              nextResetAt: bucket.nextResetAt,
            },
          );
        }
      }

      // Honest generation engine check — NEVER fabricate successful image or video generation!
      const adapter = this.providers.findVerifiedMediaAdapter(input.mediaType, input.modelCode);
      if (!adapter) {
        throw new AppError(
          501,
          'PROVIDER_NOT_CONNECTED',
          `No verified ${input.mediaType.toLowerCase()} generation engine is connected. Zero quota or wallet funds were consumed.`,
          {
            mediaType: input.mediaType,
            tierCode,
            willUseIncludedUnit: useIncludedUnit,
            estimatedOverageMinor: useIncludedUnit ? '0' : overageMinor.toString(),
          },
        );
      }

      const resolvedModelCode = input.modelCode ?? adapter.supportedModels[0] ?? `${input.mediaType.toLowerCase()}-default`;

      let requestRecordId: string | null = null;
      const reservedOverageMinor = useIncludedUnit ? 0n : overageMinor;

      if (reservedOverageMinor > 0n) {
        const wallet = await tx.findWalletByUserId(input.userId, 'IRR_TOMAN');
        if (!wallet) {
          throw new AppError(404, 'NOT_FOUND', 'User wallet not found.');
        }

        const reqRecord = await tx.createRequestRecord({
          userId: input.userId,
          walletId: wallet.id,
          apiKeyId: null,
          modelId: null,
          pricingVersionId: null,
          idempotencyKey: `media-req:${input.idempotencyKey}`,
          correlationId: meta.correlationId,
          channel: input.mediaType === 'IMAGE' ? 'IMAGE_GEN' : 'VIDEO_GEN',
          state: 'COST_ESTIMATED',
          currency: 'IRR_TOMAN',
          estimatedCostMinor: reservedOverageMinor,
          reservedAmountMinor: 0n,
          settledAmountMinor: null,
          releasedAmountMinor: null,
          providerRequestId: null,
          errorCode: null,
          errorMessage: null,
          reconciledAt: null,
          reconciledByUserId: null,
          reconciliationNotes: null,
        });

        await this.ledger.reserveForRequestInTx(
          tx,
          {
            requestRecordId: reqRecord.id,
            amountMinor: reservedOverageMinor,
            idempotencyKey: `media-hold:${input.idempotencyKey}`,
            reason: `Paid ${input.mediaType.toLowerCase()} generation overage hold (${resolvedModelCode})`,
          },
          meta,
        );
        requestRecordId = reqRecord.id;
      }

      const reservationExpiresAt = new Date(now.getTime() + ttlMs);
      const windowExpiresAt = new Date(now.getTime() + bucket.resetPeriodHours * 3_600_000);

      const job = await tx.createMediaGenerationRecord({
        userId: input.userId,
        requestRecordId,
        mediaType: input.mediaType,
        tierCodeAtReservation: tierCode,
        providerCode: adapter.providerCode,
        modelCode: resolvedModelCode,
        status: 'RESERVED',
        isPaidOverage: !useIncludedUnit,
        reservedQuotaUnits: useIncludedUnit ? 1 : 0,
        consumedQuotaUnits: 0,
        reservedOverageMinor,
        billedOverageMinor: 0n,
        providerJobId: null,
        providerCostMinor: 0n,
        currency: 'IRR_TOMAN',
        reservationIdempotencyKey: input.idempotencyKey,
        settlementIdempotencyKey: null,
        reservationExpiresAt,
        windowExpiresAt,
        startedAt: now,
        completedAt: null,
        reconciledAt: null,
        reconciledByUserId: null,
        failureReason: null,
        reconciliationNotes: null,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'media.generation.reserve',
          resourceType: 'media_generation',
          resourceId: job.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            mediaType: input.mediaType,
            tierCode,
            isPaidOverage: job.isPaidOverage,
            reservedQuotaUnits: job.reservedQuotaUnits,
            reservedOverageMinor: job.reservedOverageMinor.toString(),
          },
        },
        tx,
      );

      return { job, replayed: false };
    });
  }

  public async completeGeneration(
    input: {
      jobId: string;
      userId: string;
      outcome: 'SUCCEEDED' | 'FAILED' | 'INTERRUPTED';
      idempotencyKey: string;
      providerJobId?: string;
      providerCostMinor?: bigint;
      failureReason?: string;
    },
    meta: LedgerAuditMeta,
  ): Promise<{
    job: MediaGenerationRecordEntity;
    replayed: boolean;
  }> {
    const now = this.now();

    return this.store.runTransaction(async (tx) => {
      const job = await tx.findMediaGenerationById(input.jobId);
      if (!job) {
        throw new AppError(404, 'NOT_FOUND', 'Media generation record not found.');
      }
      if (job.userId !== input.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You cannot modify another user’s media generation job.');
      }

      if (job.settlementIdempotencyKey && job.settlementIdempotencyKey === input.idempotencyKey) {
        return { job, replayed: true };
      }

      if (job.status !== 'RESERVED') {
        throw new AppError(
          409,
          'DUPLICATE_SETTLEMENT',
          `Media generation job is already in terminal or pending state "${job.status}".`,
        );
      }

      const providerCost = input.providerCostMinor ?? 0n;
      if (providerCost < 0n) {
        throw new AppError(400, 'VALIDATION_ERROR', 'providerCostMinor cannot be negative.');
      }

      if (input.outcome === 'SUCCEEDED') {
        if (job.requestRecordId && job.reservedOverageMinor > 0n) {
          await tx.updateRequestRecord(job.requestRecordId, { state: 'PROVIDER_SUBMITTED' });
          await tx.updateRequestRecord(job.requestRecordId, {
            state: 'COMPLETED',
            providerRequestId: input.providerJobId ?? null,
          });
          await this.ledger.settleRequestInTx(
            tx,
            {
              requestRecordId: job.requestRecordId,
              actualCostMinor: job.reservedOverageMinor,
              idempotencyKey: `media-settle:${input.idempotencyKey}`,
              reason: `Settled paid ${job.mediaType.toLowerCase()} generation (${job.modelCode})`,
            },
            meta,
          );
        }

        const updated = await tx.updateMediaGenerationRecord(job.id, {
          status: 'SUCCEEDED',
          consumedQuotaUnits: job.reservedQuotaUnits,
          billedOverageMinor: job.reservedOverageMinor,
          providerJobId: input.providerJobId ?? null,
          providerCostMinor: providerCost,
          settlementIdempotencyKey: input.idempotencyKey,
          completedAt: now,
        });

        await this.audit.record(
          {
            actorUserId: meta.actorUserId,
            action: 'media.generation.succeeded',
            resourceType: 'media_generation',
            resourceId: updated.id,
            correlationId: meta.correlationId,
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
            outcome: 'SUCCESS',
            metadata: {
              mediaType: updated.mediaType,
              consumedQuotaUnits: updated.consumedQuotaUnits,
              billedOverageMinor: updated.billedOverageMinor.toString(),
              providerCostMinor: updated.providerCostMinor.toString(),
            },
          },
          tx,
        );

        return { job: updated, replayed: false };
      }

      if (input.outcome === 'FAILED') {
        if (job.requestRecordId && job.reservedOverageMinor > 0n) {
          await tx.updateRequestRecord(job.requestRecordId, {
            state: 'FAILED',
            errorCode: 'MEDIA_GENERATION_FAILED',
            errorMessage: input.failureReason ?? 'Generation failed at provider',
          });
          await this.ledger.releaseReservationInTx(
            tx,
            {
              requestRecordId: job.requestRecordId,
              idempotencyKey: `media-release:${input.idempotencyKey}`,
              reason: `Released hold for failed ${job.mediaType.toLowerCase()} generation (${job.id})`,
            },
            meta,
          );
        }

        const updated = await tx.updateMediaGenerationRecord(job.id, {
          status: 'FAILED',
          consumedQuotaUnits: 0,
          billedOverageMinor: 0n,
          providerJobId: input.providerJobId ?? null,
          providerCostMinor: providerCost,
          settlementIdempotencyKey: input.idempotencyKey,
          failureReason: input.failureReason ?? 'Generation failed at provider',
          completedAt: now,
        });

        await this.audit.record(
          {
            actorUserId: meta.actorUserId,
            action: 'media.generation.failed',
            resourceType: 'media_generation',
            resourceId: updated.id,
            correlationId: meta.correlationId,
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
            outcome: 'FAILURE',
            metadata: {
              mediaType: updated.mediaType,
              consumedQuotaUnits: 0,
              releasedOverageMinor: job.reservedOverageMinor.toString(),
              failureReason: updated.failureReason,
            },
          },
          tx,
        );

        return { job: updated, replayed: false };
      }

      // INTERRUPTED — preserve hold safely pending authoritative reconciliation
      if (job.requestRecordId) {
        await tx.updateRequestRecord(job.requestRecordId, { state: 'PROVIDER_SUBMITTED' });
        await tx.updateRequestRecord(job.requestRecordId, {
          state: 'UNKNOWN_REQUIRES_RECONCILIATION',
          providerRequestId: input.providerJobId ?? null,
          errorCode: 'UPSTREAM_NETWORK_UNCERTAIN',
          errorMessage: input.failureReason ?? 'Media generation interrupted; awaiting reconciliation.',
        });
      }

      const updated = await tx.updateMediaGenerationRecord(job.id, {
        status: 'INTERRUPTED_PENDING_RECONCILIATION',
        consumedQuotaUnits: 0,
        billedOverageMinor: 0n,
        providerJobId: input.providerJobId ?? null,
        providerCostMinor: providerCost,
        settlementIdempotencyKey: input.idempotencyKey,
        failureReason: input.failureReason ?? 'Generation interrupted mid-execution',
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'media.generation.interrupted',
          resourceType: 'media_generation',
          resourceId: updated.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'FAILURE',
          metadata: {
            mediaType: updated.mediaType,
            status: updated.status,
          },
        },
        tx,
      );

      return { job: updated, replayed: false };
    });
  }

  public async reconcileGeneration(
    input: {
      jobId: string;
      decision: 'CONSUMED' | 'RELEASED';
      providerJobId?: string;
      providerCostMinor?: bigint;
      notes: string;
    },
    meta: LedgerAuditMeta,
  ): Promise<MediaGenerationRecordEntity> {
    const now = this.now();

    return this.store.runTransaction(async (tx) => {
      const job = await tx.findMediaGenerationById(input.jobId);
      if (!job) {
        throw new AppError(404, 'NOT_FOUND', 'Media generation job not found.');
      }
      if (job.status !== 'INTERRUPTED_PENDING_RECONCILIATION') {
        throw new AppError(
          409,
          'INVALID_STATE_TRANSITION',
          `Cannot reconcile media generation in state "${job.status}". Only INTERRUPTED_PENDING_RECONCILIATION jobs can be reconciled.`,
        );
      }

      const providerCost = input.providerCostMinor ?? job.providerCostMinor;
      if (providerCost < 0n) {
        throw new AppError(400, 'VALIDATION_ERROR', 'providerCostMinor cannot be negative.');
      }

      if (input.decision === 'CONSUMED') {
        if (job.requestRecordId && job.reservedOverageMinor > 0n) {
          await this.ledger.settleRequestInTx(
            tx,
            {
              requestRecordId: job.requestRecordId,
              actualCostMinor: job.reservedOverageMinor,
              idempotencyKey: `media-reconcile-settle:${job.id}`,
              reason: `Reconciled interrupted ${job.mediaType.toLowerCase()} generation as CONSUMED: ${input.notes}`,
            },
            meta,
          );
          await tx.updateRequestRecord(job.requestRecordId, {
            reconciledAt: now,
            reconciledByUserId: meta.actorUserId,
            reconciliationNotes: input.notes,
          });
        }

        const updated = await tx.updateMediaGenerationRecord(job.id, {
          status: 'RECONCILED_CONSUMED',
          consumedQuotaUnits: job.reservedQuotaUnits,
          billedOverageMinor: job.reservedOverageMinor,
          providerJobId: input.providerJobId ?? job.providerJobId,
          providerCostMinor: providerCost,
          completedAt: now,
          reconciledAt: now,
          reconciledByUserId: meta.actorUserId,
          reconciliationNotes: input.notes,
        });

        await this.audit.record(
          {
            actorUserId: meta.actorUserId,
            action: 'admin.media_generation.reconcile',
            resourceType: 'media_generation',
            resourceId: updated.id,
            correlationId: meta.correlationId,
            ipAddress: meta.ipAddress ?? null,
            userAgent: meta.userAgent ?? null,
            outcome: 'SUCCESS',
            metadata: {
              decision: 'CONSUMED',
              consumedQuotaUnits: updated.consumedQuotaUnits,
              billedOverageMinor: updated.billedOverageMinor.toString(),
              providerCostMinor: updated.providerCostMinor.toString(),
              notes: input.notes,
            },
          },
          tx,
        );

        return updated;
      }

      // RELEASED — provider confirmed output was never delivered
      if (job.requestRecordId && job.reservedOverageMinor > 0n) {
        await this.ledger.releaseReservationInTx(
          tx,
          {
            requestRecordId: job.requestRecordId,
            idempotencyKey: `media-reconcile-release:${job.id}`,
            reason: `Reconciled interrupted ${job.mediaType.toLowerCase()} generation as RELEASED: ${input.notes}`,
          },
          meta,
        );
        await tx.updateRequestRecord(job.requestRecordId, {
          reconciledAt: now,
          reconciledByUserId: meta.actorUserId,
          reconciliationNotes: input.notes,
        });
      }

      const updated = await tx.updateMediaGenerationRecord(job.id, {
        status: 'RECONCILED_RELEASED',
        consumedQuotaUnits: 0,
        billedOverageMinor: 0n,
        providerJobId: input.providerJobId ?? job.providerJobId,
        providerCostMinor: providerCost,
        completedAt: now,
        reconciledAt: now,
        reconciledByUserId: meta.actorUserId,
        reconciliationNotes: input.notes,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.media_generation.reconcile',
          resourceType: 'media_generation',
          resourceId: updated.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            decision: 'RELEASED',
            consumedQuotaUnits: 0,
            releasedOverageMinor: job.reservedOverageMinor.toString(),
            notes: input.notes,
          },
        },
        tx,
      );

      return updated;
    });
  }

  public async listPoliciesForAdmin() {
    const policies = await this.store.listMediaTierPolicies();
    return {
      policies: policies.map((p) => this.toPolicyDto(p)),
      engines: {
        image: this.providers.listVerifiedMediaAdapters('IMAGE').map((a) => ({
          providerCode: a.providerCode,
          supportedModels: [...a.supportedModels],
        })),
        video: this.providers.listVerifiedMediaAdapters('VIDEO').map((a) => ({
          providerCode: a.providerCode,
          supportedModels: [...a.supportedModels],
        })),
      },
    };
  }

  public async updateTierPolicy(
    tierCode: SubscriptionTierCode,
    patch: {
      imageEnabled?: boolean;
      imageQuotaLimit?: number;
      imageResetPeriodHours?: number;
      imageOveragePriceMinor?: bigint;
      imageAllowPaidOverage?: boolean;
      videoEnabled?: boolean;
      videoQuotaLimit?: number;
      videoResetPeriodHours?: number;
      videoOveragePriceMinor?: bigint;
      videoAllowPaidOverage?: boolean;
    },
    meta: LedgerAuditMeta,
  ) {
    return this.store.runTransaction(async (tx) => {
      const updated = await tx.updateMediaTierPolicy(tierCode, {
        ...patch,
        updatedByUserId: meta.actorUserId,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.media_policy.update',
          resourceType: 'media_tier_policy',
          resourceId: updated.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            tierCode,
            imageEnabled: updated.imageEnabled,
            imageQuotaLimit: updated.imageQuotaLimit,
            imageResetPeriodHours: updated.imageResetPeriodHours,
            imageOveragePriceMinor: updated.imageOveragePriceMinor.toString(),
            imageAllowPaidOverage: updated.imageAllowPaidOverage,
            videoEnabled: updated.videoEnabled,
            videoQuotaLimit: updated.videoQuotaLimit,
            videoResetPeriodHours: updated.videoResetPeriodHours,
            videoOveragePriceMinor: updated.videoOveragePriceMinor.toString(),
            videoAllowPaidOverage: updated.videoAllowPaidOverage,
          },
        },
        tx,
      );

      return this.toPolicyDto(updated);
    });
  }

  public async listPendingReconciliations(limit = 50) {
    const jobs = await this.store.listPendingReconciliationMediaGenerations(limit);
    return jobs.map((j) => ({
      id: j.id,
      userId: j.userId,
      mediaType: j.mediaType,
      tierCodeAtReservation: j.tierCodeAtReservation,
      providerCode: j.providerCode,
      modelCode: j.modelCode,
      isPaidOverage: j.isPaidOverage,
      reservedQuotaUnits: j.reservedQuotaUnits,
      reservedOverageMinor: j.reservedOverageMinor.toString(),
      providerJobId: j.providerJobId,
      startedAt: j.startedAt.toISOString(),
      failureReason: j.failureReason,
    }));
  }

  public async getUserSubscriptionHistory(userId: string, limit = 50): Promise<SubscriptionSnapshotDto[]> {
    const snapshots = await this.store.listSubscriptionEntitlementSnapshotsByUser(userId, limit);
    return snapshots.map((s) => this.toSnapshotDto(s));
  }

  private toPolicyDto(p: MediaTierPolicyEntity) {
    return {
      id: p.id,
      tierCode: p.tierCode,
      imageEnabled: p.imageEnabled,
      imageQuotaLimit: p.imageQuotaLimit,
      imageResetPeriodHours: p.imageResetPeriodHours,
      imageOveragePriceMinor: p.imageOveragePriceMinor.toString(),
      imageAllowPaidOverage: p.imageAllowPaidOverage,
      videoEnabled: p.videoEnabled,
      videoQuotaLimit: p.videoQuotaLimit,
      videoResetPeriodHours: p.videoResetPeriodHours,
      videoOveragePriceMinor: p.videoOveragePriceMinor.toString(),
      videoAllowPaidOverage: p.videoAllowPaidOverage,
      currency: p.currency,
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  private toSnapshotDto(s: SubscriptionEntitlementSnapshotEntity): SubscriptionSnapshotDto {
    return {
      id: s.id,
      previousTierCode: s.previousTierCode,
      tierCode: s.tierCode,
      reason: s.reason,
      purchaseAmountMinor: s.purchaseAmountMinor.toString(),
      currency: s.currency,
      ledgerTransactionId: s.ledgerTransactionId,
      voiceIncludedSeconds: s.voiceIncludedSeconds,
      voiceRollingWindowHours: s.voiceRollingWindowHours,
      imageEnabled: s.imageEnabled,
      imageQuotaLimit: s.imageQuotaLimit,
      imageResetPeriodHours: s.imageResetPeriodHours,
      videoEnabled: s.videoEnabled,
      videoQuotaLimit: s.videoQuotaLimit,
      videoResetPeriodHours: s.videoResetPeriodHours,
      policySnapshotJson: s.policySnapshotJson,
      effectiveFrom: s.effectiveFrom.toISOString(),
      createdAt: s.createdAt.toISOString(),
    };
  }
}
