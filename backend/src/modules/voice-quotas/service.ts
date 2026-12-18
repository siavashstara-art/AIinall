import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type {
  CurrencyUnit,
  DataStore,
  StorageTx,
  SubscriptionTierCode,
  VoiceModelConfigEntity,
  VoiceTierPolicyEntity,
  VoiceUsageRecordEntity,
} from '../database/types.js';
import type { LedgerAuditMeta, LedgerService } from '../ledger/service.js';
import type { ProviderRegistry, VoiceProviderSessionUsage } from '../providers/contracts.js';

export interface VoiceModelAvailabilityDto {
  code: string;
  displayName: string;
  qualityTier: 'ECONOMY' | 'STANDARD' | 'HIGH';
  providerCode: string;
  allowedForTier: boolean;
  isEnabled: boolean;
  adapterConfigured: boolean;
  available: boolean;
}

export interface VoiceEntitlementSummary {
  tierCode: SubscriptionTierCode;
  tierDisplayName: string;
  rollingWindowHours: number;
  includedSeconds: number;
  includedMinutes: number;
  usedIncludedSeconds: number;
  usedIncludedMinutes: number;
  reservedIncludedSeconds: number;
  reservedIncludedMinutes: number;
  remainingIncludedSeconds: number;
  remainingIncludedMinutes: number;
  usedOverageSeconds: number;
  usedOverageMinutes: number;
  maxSessionSeconds: number;
  maxSessionMinutes: number;
  allowPaidOverage: boolean;
  overagePricePerMinuteMinor: string;
  currency: CurrencyUnit;
  walletAvailableMinor: string;
  nextResetAt: string | null;
  secondsUntilNextReset: number | null;
  models: VoiceModelAvailabilityDto[];
  recentUsage: Array<{
    id: string;
    voiceModelCode: string;
    tierCodeAtReservation: SubscriptionTierCode;
    status: VoiceUsageRecordEntity['status'];
    reservedIncludedSeconds: number;
    reservedOverageSeconds: number;
    consumedIncludedSeconds: number;
    consumedOverageSeconds: number;
    billedOverageMinor: string;
    providerAudioInputSeconds: number;
    providerAudioOutputSeconds: number;
    providerCostMinor: string;
    currency: CurrencyUnit;
    startedAt: string;
    windowExpiresAt: string;
    settledAt: string | null;
  }>;
}

export interface VoicePreflightResult {
  tierCode: SubscriptionTierCode;
  voiceModelCode: string;
  modelAllowedForTier: boolean;
  providerAdapterVerified: boolean;
  requestedSeconds: number;
  includedSecondsToUse: number;
  overageSecondsToUse: number;
  estimatedOverageCostMinor: string;
  currency: CurrencyUnit;
  walletAvailableMinor: string;
  walletSufficientForOverage: boolean;
  remainingIncludedBeforeSeconds: number;
  maxSessionSeconds: number;
  nextResetAt: string | null;
}

/**
 * Pure integer overage billing arithmetic: ceil(overageSeconds / 60) * pricePerMinuteMinor.
 * Never uses floating-point arithmetic.
 */
export function computeVoiceOverageCostMinor(
  overageSeconds: number,
  pricePerMinuteMinor: bigint,
): bigint {
  if (!Number.isInteger(overageSeconds) || overageSeconds < 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'overageSeconds must be a non-negative integer.');
  }
  if (overageSeconds === 0 || pricePerMinuteMinor === 0n) {
    return 0n;
  }
  const billableMinutes = (BigInt(overageSeconds) + 59n) / 60n;
  return billableMinutes * pricePerMinuteMinor;
}

function toMinutesRounded(seconds: number): number {
  return Math.round((seconds / 60) * 100) / 100;
}

export class VoiceQuotaService {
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

  /**
   * Allows deterministic clock control in automated tests.
   */
  public setClock(nowProvider: () => Date): void {
    this.nowProvider = nowProvider;
  }

  private now(): Date {
    return this.nowProvider();
  }

  private async getUserTierAndPolicy(
    tx: StorageTx,
    userId: string,
  ): Promise<{ tierCode: SubscriptionTierCode; policy: VoiceTierPolicyEntity }> {
    const sub = await tx.findUserSubscription(userId);
    const tierCode: SubscriptionTierCode = sub?.tierCode ?? 'FREE';
    const policy = await tx.findVoiceTierPolicy(tierCode);
    if (!policy) {
      throw new AppError(500, 'INTERNAL_ERROR', `Voice tier policy not configured for ${tierCode}.`);
    }
    return { tierCode, policy };
  }

  private mapModelsWithAvailability(
    models: VoiceModelConfigEntity[],
    policy: VoiceTierPolicyEntity,
  ): VoiceModelAvailabilityDto[] {
    return models.map((m) => {
      const allowedForTier = policy.allowedVoiceModelCodes.includes(m.code);
      const adapterConfigured = this.providers.isVoiceModelProviderVerified(
        m.providerCode,
        m.upstreamModelId,
      );
      return {
        code: m.code,
        displayName: m.displayName,
        qualityTier: m.qualityTier,
        providerCode: m.providerCode,
        allowedForTier,
        isEnabled: m.isEnabled,
        adapterConfigured,
        // Never claim a model is available unless its provider adapter is actually configured & verified
        available: m.isEnabled && allowedForTier && adapterConfigured,
      };
    });
  }

  /**
   * Automatically expires stale RESERVED holds whose reservationExpiresAt <= now,
   * releasing any linked wallet overage hold cleanly through the existing LedgerService.
   */
  private async expireStaleReservationsInTx(
    tx: StorageTx,
    records: VoiceUsageRecordEntity[],
    now: Date,
    meta: LedgerAuditMeta,
  ): Promise<VoiceUsageRecordEntity[]> {
    const updatedRecords: VoiceUsageRecordEntity[] = [];
    for (const rec of records) {
      if (
        (rec.status === 'RESERVED' || rec.status === 'ACTIVE') &&
        rec.reservationExpiresAt.getTime() <= now.getTime()
      ) {
        if (rec.requestRecordId) {
          const reqRec = await tx.findRequestRecordById(rec.requestRecordId);
          if (reqRec && (reqRec.state === 'FUNDS_RESERVED' || reqRec.state === 'FAILED')) {
            if (reqRec.state === 'FUNDS_RESERVED') {
              await tx.updateRequestRecord(reqRec.id, {
                state: 'FAILED',
                errorCode: 'VOICE_RESERVATION_EXPIRED',
                errorMessage: 'Voice session reservation expired before settlement.',
              });
            }
            await this.ledger.releaseReservationInTx(
              tx,
              {
                requestRecordId: reqRec.id,
                idempotencyKey: `voice-expire-release:${rec.id}`,
                reason: 'Automatic release of expired voice overage reservation',
              },
              meta,
            );
          }
        }
        const expired = await tx.updateVoiceUsageRecord(rec.id, {
          status: 'EXPIRED',
          endedAt: now,
        });
        updatedRecords.push(expired);
      } else {
        updatedRecords.push(rec);
      }
    }
    return updatedRecords;
  }

  private computeRollingWindowMetrics(
    records: VoiceUsageRecordEntity[],
    policy: VoiceTierPolicyEntity,
    now: Date,
  ): {
    usedIncludedSeconds: number;
    usedOverageSeconds: number;
    reservedIncludedSeconds: number;
    reservedOverageSeconds: number;
    remainingIncludedSeconds: number;
    nextResetAt: Date | null;
    secondsUntilNextReset: number | null;
  } {
    const windowMs = policy.rollingWindowHours * 3600 * 1000;
    const windowStartMs = now.getTime() - windowMs;

    let usedIncludedSeconds = 0;
    let usedOverageSeconds = 0;
    let reservedIncludedSeconds = 0;
    let reservedOverageSeconds = 0;
    let earliestActiveStartMs: number | null = null;

    for (const rec of records) {
      const startedMs = rec.startedAt.getTime();
      if (startedMs <= windowStartMs) {
        // Automatically outside the rolling window
        continue;
      }

      if (rec.status === 'SETTLED' || rec.status === 'INTERRUPTED_SETTLED') {
        usedIncludedSeconds += rec.consumedIncludedSeconds;
        usedOverageSeconds += rec.consumedOverageSeconds;
        if (rec.consumedIncludedSeconds > 0) {
          if (earliestActiveStartMs === null || startedMs < earliestActiveStartMs) {
            earliestActiveStartMs = startedMs;
          }
        }
      } else if (rec.status === 'RESERVED' || rec.status === 'ACTIVE') {
        if (rec.reservationExpiresAt.getTime() > now.getTime()) {
          reservedIncludedSeconds += rec.reservedIncludedSeconds;
          reservedOverageSeconds += rec.reservedOverageSeconds;
          if (rec.reservedIncludedSeconds > 0) {
            if (earliestActiveStartMs === null || startedMs < earliestActiveStartMs) {
              earliestActiveStartMs = startedMs;
            }
          }
        }
      }
    }

    const totalClaimedIncluded = usedIncludedSeconds + reservedIncludedSeconds;
    const remainingIncludedSeconds = Math.max(0, policy.includedSeconds - totalClaimedIncluded);
    const nextResetAt =
      earliestActiveStartMs !== null ? new Date(earliestActiveStartMs + windowMs) : null;
    const secondsUntilNextReset =
      nextResetAt !== null ? Math.max(0, Math.ceil((nextResetAt.getTime() - now.getTime()) / 1000)) : null;

    return {
      usedIncludedSeconds,
      usedOverageSeconds,
      reservedIncludedSeconds,
      reservedOverageSeconds,
      remainingIncludedSeconds,
      nextResetAt,
      secondsUntilNextReset,
    };
  }

  public async getUserEntitlement(userId: string): Promise<VoiceEntitlementSummary> {
    const now = this.now();
    return this.store.runTransaction(async (tx) => {
      const { tierCode, policy } = await this.getUserTierAndPolicy(tx, userId);
      const rawRecords = await tx.listVoiceUsageRecordsByUser(userId);
      const records = await this.expireStaleReservationsInTx(tx, rawRecords, now, {
        actorUserId: userId,
        correlationId: crypto.randomUUID(),
      });
      const metrics = this.computeRollingWindowMetrics(records, policy, now);
      const wallet = await tx.findWalletByUserId(userId, 'IRR_TOMAN');
      const models = await tx.listVoiceModels();

      return {
        tierCode,
        tierDisplayName: policy.displayName,
        rollingWindowHours: policy.rollingWindowHours,
        includedSeconds: policy.includedSeconds,
        includedMinutes: toMinutesRounded(policy.includedSeconds),
        usedIncludedSeconds: metrics.usedIncludedSeconds,
        usedIncludedMinutes: toMinutesRounded(metrics.usedIncludedSeconds),
        reservedIncludedSeconds: metrics.reservedIncludedSeconds,
        reservedIncludedMinutes: toMinutesRounded(metrics.reservedIncludedSeconds),
        remainingIncludedSeconds: metrics.remainingIncludedSeconds,
        remainingIncludedMinutes: toMinutesRounded(metrics.remainingIncludedSeconds),
        usedOverageSeconds: metrics.usedOverageSeconds,
        usedOverageMinutes: toMinutesRounded(metrics.usedOverageSeconds),
        maxSessionSeconds: policy.maxSessionSeconds,
        maxSessionMinutes: toMinutesRounded(policy.maxSessionSeconds),
        allowPaidOverage: policy.allowPaidOverage,
        overagePricePerMinuteMinor: policy.overagePricePerMinuteMinor.toString(),
        currency: policy.currency,
        walletAvailableMinor: (wallet?.availableMinor ?? 0n).toString(),
        nextResetAt: metrics.nextResetAt ? metrics.nextResetAt.toISOString() : null,
        secondsUntilNextReset: metrics.secondsUntilNextReset,
        models: this.mapModelsWithAvailability(models, policy),
        recentUsage: records.slice(0, 20).map((r) => ({
          id: r.id,
          voiceModelCode: r.voiceModelCode,
          tierCodeAtReservation: r.tierCodeAtReservation,
          status: r.status,
          reservedIncludedSeconds: r.reservedIncludedSeconds,
          reservedOverageSeconds: r.reservedOverageSeconds,
          consumedIncludedSeconds: r.consumedIncludedSeconds,
          consumedOverageSeconds: r.consumedOverageSeconds,
          billedOverageMinor: r.billedOverageMinor.toString(),
          providerAudioInputSeconds: r.providerAudioInputSeconds,
          providerAudioOutputSeconds: r.providerAudioOutputSeconds,
          providerCostMinor: r.providerCostMinor.toString(),
          currency: r.currency,
          startedAt: r.startedAt.toISOString(),
          windowExpiresAt: r.windowExpiresAt.toISOString(),
          settledAt: r.settledAt ? r.settledAt.toISOString() : null,
        })),
      };
    });
  }

  public async preflightVoiceSession(input: {
    userId: string;
    voiceModelCode: string;
    requestedSeconds: number;
  }): Promise<VoicePreflightResult> {
    if (!Number.isInteger(input.requestedSeconds) || input.requestedSeconds <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'requestedSeconds must be a positive integer.');
    }

    const now = this.now();
    return this.store.runTransaction(async (tx) => {
      const { tierCode, policy } = await this.getUserTierAndPolicy(tx, input.userId);
      const model = await tx.findVoiceModelByCode(input.voiceModelCode);
      if (!model || !model.isEnabled) {
        throw new AppError(404, 'NOT_FOUND', `Voice model "${input.voiceModelCode}" not found or disabled.`);
      }

      const rawRecords = await tx.listVoiceUsageRecordsByUser(input.userId);
      const records = await this.expireStaleReservationsInTx(tx, rawRecords, now, {
        actorUserId: input.userId,
        correlationId: crypto.randomUUID(),
      });
      const metrics = this.computeRollingWindowMetrics(records, policy, now);
      const wallet = await tx.findWalletByUserId(input.userId, 'IRR_TOMAN');
      const walletAvailable = wallet?.availableMinor ?? 0n;

      const includedSecondsToUse = Math.min(input.requestedSeconds, metrics.remainingIncludedSeconds);
      const overageSecondsToUse = Math.max(0, input.requestedSeconds - includedSecondsToUse);
      const estimatedOverageCost = computeVoiceOverageCostMinor(
        overageSecondsToUse,
        policy.overagePricePerMinuteMinor,
      );

      return {
        tierCode,
        voiceModelCode: model.code,
        modelAllowedForTier: policy.allowedVoiceModelCodes.includes(model.code),
        providerAdapterVerified: this.providers.isVoiceModelProviderVerified(
          model.providerCode,
          model.upstreamModelId,
        ),
        requestedSeconds: input.requestedSeconds,
        includedSecondsToUse,
        overageSecondsToUse,
        estimatedOverageCostMinor: estimatedOverageCost.toString(),
        currency: policy.currency,
        walletAvailableMinor: walletAvailable.toString(),
        walletSufficientForOverage: walletAvailable >= estimatedOverageCost,
        remainingIncludedBeforeSeconds: metrics.remainingIncludedSeconds,
        maxSessionSeconds: policy.maxSessionSeconds,
        nextResetAt: metrics.nextResetAt ? metrics.nextResetAt.toISOString() : null,
      };
    });
  }

  /**
   * Atomically reserves voice quota (included rolling-window minutes + optional paid wallet overage hold).
   * Enforces:
   * - Tier model access policy
   * - Verified provider adapter requirement (unless explicitly bypassed by unit tests with registered adapter)
   * - Configurable maximum session duration
   * - Rolling-window concurrent reservation limit
   * - Existing Wallet/Ledger hold for paid overage (never creates a separate wallet)
   */
  public async reserveVoiceSession(
    input: {
      userId: string;
      voiceModelCode: string;
      requestedSeconds: number;
      allowPaidOverage: boolean;
      idempotencyKey: string;
      reservationTtlSeconds?: number;
    },
    meta: LedgerAuditMeta,
  ): Promise<{
    session: VoiceUsageRecordEntity;
    estimatedOverageCostMinor: bigint;
    replayed: boolean;
  }> {
    if (!Number.isInteger(input.requestedSeconds) || input.requestedSeconds <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'requestedSeconds must be a positive integer.');
    }

    const now = this.now();
    return this.store.runTransaction(async (tx) => {
      const existing = await tx.findVoiceUsageRecordByIdempotencyKey(input.idempotencyKey);
      if (existing) {
        if (existing.userId !== input.userId) {
          throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key belongs to another user.');
        }
        return {
          session: existing,
          estimatedOverageCostMinor: computeVoiceOverageCostMinor(
            existing.reservedOverageSeconds,
            existing.overagePricePerMinuteMinor,
          ),
          replayed: true,
        };
      }

      const { tierCode, policy } = await this.getUserTierAndPolicy(tx, input.userId);
      const model = await tx.findVoiceModelByCode(input.voiceModelCode);
      if (!model || !model.isEnabled) {
        throw new AppError(404, 'NOT_FOUND', `Voice model "${input.voiceModelCode}" not found or disabled.`);
      }

      if (!policy.allowedVoiceModelCodes.includes(model.code)) {
        throw new AppError(
          403,
          'MODEL_NOT_ALLOWED_FOR_TIER',
          `Voice model "${model.code}" is not enabled for subscription tier ${tierCode}.`,
          { tierCode, voiceModelCode: model.code, allowedModels: policy.allowedVoiceModelCodes },
        );
      }

      if (input.requestedSeconds > policy.maxSessionSeconds) {
        throw new AppError(
          400,
          'SESSION_DURATION_EXCEEDED',
          `Requested session duration (${input.requestedSeconds}s) exceeds maximum allowed (${policy.maxSessionSeconds}s) for tier ${tierCode}.`,
          { maxSessionSeconds: policy.maxSessionSeconds, requestedSeconds: input.requestedSeconds },
        );
      }

      const rawRecords = await tx.listVoiceUsageRecordsByUser(input.userId);
      const records = await this.expireStaleReservationsInTx(tx, rawRecords, now, meta);
      const metrics = this.computeRollingWindowMetrics(records, policy, now);

      const includedToReserve = Math.min(input.requestedSeconds, metrics.remainingIncludedSeconds);
      const overageToReserve = input.requestedSeconds - includedToReserve;
      const estimatedOverageCost = computeVoiceOverageCostMinor(
        overageToReserve,
        policy.overagePricePerMinuteMinor,
      );

      // Verify provider adapter availability before mutating quota or wallet
      if (!this.providers.isVoiceModelProviderVerified(model.providerCode, model.upstreamModelId)) {
        throw new AppError(
          501,
          'PROVIDER_NOT_CONNECTED',
          `Voice provider adapter "${model.providerCode}" for model "${model.code}" is not configured or verified yet. Zero quota or wallet balance was deducted.`,
          {
            preflight: {
              tierCode,
              voiceModelCode: model.code,
              requestedSeconds: input.requestedSeconds,
              includedSecondsToUse: includedToReserve,
              overageSecondsToUse: overageToReserve,
              estimatedOverageCostMinor: estimatedOverageCost.toString(),
              currency: policy.currency,
              remainingIncludedBeforeSeconds: metrics.remainingIncludedSeconds,
              nextResetAt: metrics.nextResetAt ? metrics.nextResetAt.toISOString() : null,
            },
          },
        );
      }

      if (overageToReserve > 0) {
        if (!policy.allowPaidOverage || !input.allowPaidOverage) {
          throw new AppError(
            429,
            'VOICE_QUOTA_EXCEEDED',
            'Rolling voice quota exceeded and paid overage is not enabled for this request.',
            {
              tierCode,
              remainingIncludedSeconds: metrics.remainingIncludedSeconds,
              requestedSeconds: input.requestedSeconds,
              overageSecondsRequired: overageToReserve,
              overagePricePerMinuteMinor: policy.overagePricePerMinuteMinor.toString(),
              estimatedOverageCostMinor: estimatedOverageCost.toString(),
              nextResetAt: metrics.nextResetAt ? metrics.nextResetAt.toISOString() : null,
            },
          );
        }
      }

      let requestRecordId: string | null = null;
      if (overageToReserve > 0 && estimatedOverageCost > 0n) {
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
          idempotencyKey: `voice-req:${input.idempotencyKey}`,
          correlationId: meta.correlationId,
          channel: 'VOICE',
          state: 'COST_ESTIMATED',
          currency: 'IRR_TOMAN',
          estimatedCostMinor: estimatedOverageCost,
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
            amountMinor: estimatedOverageCost,
            idempotencyKey: `voice-hold:${input.idempotencyKey}`,
            reason: `Voice paid overage reservation (${overageToReserve}s on ${model.code})`,
          },
          meta,
        );
        requestRecordId = reqRecord.id;
      }

      const ttlSeconds = input.reservationTtlSeconds ?? policy.maxSessionSeconds + 300;
      const windowMs = policy.rollingWindowHours * 3600 * 1000;
      const session = await tx.createVoiceUsageRecord({
        userId: input.userId,
        idempotencyKey: input.idempotencyKey,
        settlementIdempotencyKey: null,
        tierCodeAtReservation: tierCode,
        voiceModelCode: model.code,
        status: 'RESERVED',
        reservedIncludedSeconds: includedToReserve,
        reservedOverageSeconds: overageToReserve,
        consumedIncludedSeconds: 0,
        consumedOverageSeconds: 0,
        overagePricePerMinuteMinor: policy.overagePricePerMinuteMinor,
        billedOverageMinor: 0n,
        providerSessionId: null,
        providerAudioInputSeconds: 0,
        providerAudioOutputSeconds: 0,
        providerCostMinor: 0n,
        currency: policy.currency,
        requestRecordId,
        startedAt: now,
        reservationExpiresAt: new Date(now.getTime() + ttlSeconds * 1000),
        windowExpiresAt: new Date(now.getTime() + windowMs),
        endedAt: null,
        settledAt: null,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'voice.session.reserve',
          resourceType: 'voice_usage_record',
          resourceId: session.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            tierCode,
            voiceModelCode: model.code,
            reservedIncludedSeconds: includedToReserve,
            reservedOverageSeconds: overageToReserve,
            estimatedOverageCostMinor: estimatedOverageCost.toString(),
          },
        },
        tx,
      );

      return { session, estimatedOverageCostMinor: estimatedOverageCost, replayed: false };
    });
  }

  /**
   * Settles a completed or mid-session interrupted voice call.
   * - Idempotent on identical settlement idempotencyKey.
   * - Strictly rejects duplicate settlement with a different idempotencyKey (409 DUPLICATE_SETTLEMENT).
   * - Charges only actual consumed overage minutes via the existing Wallet/Ledger and releases unused wallet holds.
   * - Records real provider audio duration & provider cost.
   */
  public async settleVoiceSession(
    input: {
      sessionId: string;
      userId: string;
      actualDurationSeconds: number;
      interrupted: boolean;
      idempotencyKey: string;
      providerUsage?: VoiceProviderSessionUsage;
    },
    meta: LedgerAuditMeta,
  ): Promise<{ session: VoiceUsageRecordEntity; billedOverageMinor: bigint; replayed: boolean }> {
    if (!Number.isInteger(input.actualDurationSeconds) || input.actualDurationSeconds < 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'actualDurationSeconds must be a non-negative integer.');
    }

    const now = this.now();
    return this.store.runTransaction(async (tx) => {
      const existing = await tx.findVoiceUsageRecordById(input.sessionId);
      if (!existing || existing.userId !== input.userId) {
        throw new AppError(404, 'NOT_FOUND', 'Voice usage session not found.');
      }

      if (existing.status === 'SETTLED' || existing.status === 'INTERRUPTED_SETTLED') {
        if (existing.settlementIdempotencyKey === input.idempotencyKey) {
          return {
            session: existing,
            billedOverageMinor: existing.billedOverageMinor,
            replayed: true,
          };
        }
        throw new AppError(
          409,
          'DUPLICATE_SETTLEMENT',
          'Voice session has already been settled; duplicate settlement is prohibited.',
        );
      }

      if (existing.status === 'RELEASED' || existing.status === 'EXPIRED') {
        throw new AppError(
          409,
          'INVALID_STATE_TRANSITION',
          `Cannot settle voice session in terminal state ${existing.status}.`,
        );
      }

      const maxReservedTotal = existing.reservedIncludedSeconds + existing.reservedOverageSeconds;
      const boundedDuration = Math.min(input.actualDurationSeconds, maxReservedTotal);
      const consumedIncludedSeconds = Math.min(boundedDuration, existing.reservedIncludedSeconds);
      const consumedOverageSeconds = Math.max(0, boundedDuration - consumedIncludedSeconds);
      const actualOverageMinor = computeVoiceOverageCostMinor(
        consumedOverageSeconds,
        existing.overagePricePerMinuteMinor,
      );

      if (existing.requestRecordId) {
        const reqRecord = await tx.findRequestRecordById(existing.requestRecordId);
        if (!reqRecord) {
          throw new AppError(404, 'NOT_FOUND', 'Linked voice request record not found.');
        }

        if (actualOverageMinor === 0n && consumedOverageSeconds === 0) {
          // Session stopped within included minutes -> release entire wallet overage hold!
          await tx.updateRequestRecord(reqRecord.id, {
            state: 'FAILED',
            errorCode: 'NO_OVERAGE_CONSUMED',
            errorMessage: 'Session completed within included quota; releasing overage hold.',
          });
          await this.ledger.releaseReservationInTx(
            tx,
            {
              requestRecordId: reqRecord.id,
              idempotencyKey: `voice-settle-release:${input.idempotencyKey}`,
              reason: 'Voice session finished within included allowance; full overage hold released',
            },
            meta,
          );
        } else {
          await tx.updateRequestRecord(reqRecord.id, { state: 'PROVIDER_SUBMITTED' });
          await tx.updateRequestRecord(reqRecord.id, { state: 'STREAMING' });
          await tx.updateRequestRecord(reqRecord.id, {
            state: 'COMPLETED',
            providerRequestId: input.providerUsage?.providerSessionId ?? null,
          });
          await this.ledger.settleRequestInTx(
            tx,
            {
              requestRecordId: reqRecord.id,
              actualCostMinor: actualOverageMinor,
              idempotencyKey: `voice-settle:${input.idempotencyKey}`,
              reason: input.interrupted
                ? `Interrupted voice overage settlement (${consumedOverageSeconds}s)`
                : `Voice overage settlement (${consumedOverageSeconds}s)`,
            },
            meta,
          );
        }
      }

      const settled = await tx.updateVoiceUsageRecord(existing.id, {
        status: input.interrupted ? 'INTERRUPTED_SETTLED' : 'SETTLED',
        settlementIdempotencyKey: input.idempotencyKey,
        consumedIncludedSeconds,
        consumedOverageSeconds,
        billedOverageMinor: actualOverageMinor,
        providerSessionId: input.providerUsage?.providerSessionId ?? existing.providerSessionId,
        providerAudioInputSeconds: input.providerUsage?.audioInputSeconds ?? 0,
        providerAudioOutputSeconds: input.providerUsage?.audioOutputSeconds ?? 0,
        providerCostMinor: input.providerUsage?.providerCostMinor ?? 0n,
        endedAt: now,
        settledAt: now,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: input.interrupted ? 'voice.session.interrupted_settle' : 'voice.session.settle',
          resourceType: 'voice_usage_record',
          resourceId: settled.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            consumedIncludedSeconds,
            consumedOverageSeconds,
            billedOverageMinor: actualOverageMinor.toString(),
            providerCostMinor: (input.providerUsage?.providerCostMinor ?? 0n).toString(),
          },
        },
        tx,
      );

      return { session: settled, billedOverageMinor: actualOverageMinor, replayed: false };
    });
  }

  /**
   * Releases a pre-execution/failed voice reservation cleanly (0 consumed seconds + full wallet hold release).
   */
  public async releaseVoiceSession(
    input: {
      sessionId: string;
      userId: string;
      idempotencyKey: string;
      reason: string;
    },
    meta: LedgerAuditMeta,
  ): Promise<{ session: VoiceUsageRecordEntity; replayed: boolean }> {
    const now = this.now();
    return this.store.runTransaction(async (tx) => {
      const existing = await tx.findVoiceUsageRecordById(input.sessionId);
      if (!existing || existing.userId !== input.userId) {
        throw new AppError(404, 'NOT_FOUND', 'Voice usage session not found.');
      }

      if (existing.status === 'RELEASED') {
        if (existing.settlementIdempotencyKey === input.idempotencyKey) {
          return { session: existing, replayed: true };
        }
        throw new AppError(409, 'DUPLICATE_RELEASE', 'Voice session reservation already released.');
      }

      if (existing.status === 'SETTLED' || existing.status === 'INTERRUPTED_SETTLED') {
        throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Settled voice session cannot be released.');
      }

      if (existing.requestRecordId) {
        const reqRecord = await tx.findRequestRecordById(existing.requestRecordId);
        if (reqRecord && reqRecord.state === 'FUNDS_RESERVED') {
          await tx.updateRequestRecord(reqRecord.id, {
            state: 'FAILED',
            errorCode: 'VOICE_SESSION_CANCELLED',
            errorMessage: input.reason,
          });
        }
        if (reqRecord && reqRecord.state !== 'RELEASED') {
          await this.ledger.releaseReservationInTx(
            tx,
            {
              requestRecordId: reqRecord.id,
              idempotencyKey: `voice-release:${input.idempotencyKey}`,
              reason: input.reason,
            },
            meta,
          );
        }
      }

      const released = await tx.updateVoiceUsageRecord(existing.id, {
        status: 'RELEASED',
        settlementIdempotencyKey: input.idempotencyKey,
        consumedIncludedSeconds: 0,
        consumedOverageSeconds: 0,
        billedOverageMinor: 0n,
        endedAt: now,
      });

      return { session: released, replayed: false };
    });
  }

  // ---- Admin Controls ----

  public async listPoliciesForAdmin() {
    const [policies, models] = await Promise.all([
      this.store.listVoiceTierPolicies(),
      this.store.listVoiceModels(),
    ]);
    return {
      policies: policies.map((p) => this.toPolicyDto(p)),
      models: models.map((m) => ({
        code: m.code,
        displayName: m.displayName,
        qualityTier: m.qualityTier,
        providerCode: m.providerCode,
        isEnabled: m.isEnabled,
        adapterConfigured: this.providers.isVoiceModelProviderVerified(
          m.providerCode,
          m.upstreamModelId,
        ),
      })),
    };
  }

  public async updateTierPolicy(
    tierCode: SubscriptionTierCode,
    patch: {
      displayName?: string;
      includedSeconds?: number;
      rollingWindowHours?: number;
      maxSessionSeconds?: number;
      overagePricePerMinuteMinor?: bigint;
      allowPaidOverage?: boolean;
      allowedVoiceModelCodes?: string[];
    },
    meta: LedgerAuditMeta,
  ) {
    return this.store.runTransaction(async (tx) => {
      if (patch.allowedVoiceModelCodes) {
        const allModels = await tx.listVoiceModels();
        const validCodes = new Set(allModels.map((m) => m.code));
        for (const code of patch.allowedVoiceModelCodes) {
          if (!validCodes.has(code)) {
            throw new AppError(400, 'VALIDATION_ERROR', `Unknown voice model code: "${code}".`);
          }
        }
      }

      const updated = await tx.updateVoiceTierPolicy(tierCode, {
        ...patch,
        updatedByUserId: meta.actorUserId,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.voice_policy.update',
          resourceType: 'voice_tier_policy',
          resourceId: updated.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            tierCode,
            includedSeconds: updated.includedSeconds,
            rollingWindowHours: updated.rollingWindowHours,
            maxSessionSeconds: updated.maxSessionSeconds,
            overagePricePerMinuteMinor: updated.overagePricePerMinuteMinor.toString(),
            allowPaidOverage: updated.allowPaidOverage,
            allowedVoiceModelCodes: updated.allowedVoiceModelCodes,
          },
        },
        tx,
      );

      return this.toPolicyDto(updated);
    });
  }

  public async changeUserSubscription(
    targetUserId: string,
    tierCode: SubscriptionTierCode,
    meta: LedgerAuditMeta,
    options?: {
      reason?: string;
      purchaseAmountMinor?: bigint;
      ledgerTransactionId?: string | null;
    },
  ) {
    const now = this.now();
    return this.store.runTransaction(async (tx) => {
      const targetUser = await tx.findUserById(targetUserId);
      if (!targetUser) {
        throw new AppError(404, 'NOT_FOUND', 'Target user not found.');
      }
      const policy = await tx.findVoiceTierPolicy(tierCode);
      if (!policy) {
        throw new AppError(404, 'NOT_FOUND', `Subscription tier ${tierCode} not found.`);
      }
      const mediaPolicy = await tx.findMediaTierPolicy(tierCode);
      if (!mediaPolicy) {
        throw new AppError(404, 'NOT_FOUND', `Media tier policy ${tierCode} not found.`);
      }

      const prevSub = await tx.findUserSubscription(targetUserId);
      const previousTierCode = prevSub?.tierCode ?? 'FREE';
      const updated = await tx.upsertUserSubscription({
        userId: targetUserId,
        tierCode,
        effectiveFrom: now,
        updatedByUserId: meta.actorUserId,
      });

      const purchaseAmountMinor = options?.purchaseAmountMinor ?? 0n;
      const reason = options?.reason ?? `Subscription changed from ${previousTierCode} to ${tierCode}`;

      const snapshot = await tx.createSubscriptionEntitlementSnapshot({
        userId: targetUserId,
        previousTierCode,
        tierCode,
        reason,
        purchaseAmountMinor,
        currency: 'IRR_TOMAN',
        ledgerTransactionId: options?.ledgerTransactionId ?? null,
        voiceIncludedSeconds: policy.includedSeconds,
        voiceRollingWindowHours: policy.rollingWindowHours,
        imageEnabled: mediaPolicy.imageEnabled,
        imageQuotaLimit: mediaPolicy.imageQuotaLimit,
        imageResetPeriodHours: mediaPolicy.imageResetPeriodHours,
        videoEnabled: mediaPolicy.videoEnabled,
        videoQuotaLimit: mediaPolicy.videoQuotaLimit,
        videoResetPeriodHours: mediaPolicy.videoResetPeriodHours,
        policySnapshotJson: {
          voice: {
            includedSeconds: policy.includedSeconds,
            rollingWindowHours: policy.rollingWindowHours,
            maxSessionSeconds: policy.maxSessionSeconds,
            overagePricePerMinuteMinor: policy.overagePricePerMinuteMinor.toString(),
            allowPaidOverage: policy.allowPaidOverage,
            allowedVoiceModelCodes: [...policy.allowedVoiceModelCodes],
          },
          media: {
            imageEnabled: mediaPolicy.imageEnabled,
            imageQuotaLimit: mediaPolicy.imageQuotaLimit,
            imageResetPeriodHours: mediaPolicy.imageResetPeriodHours,
            imageOveragePriceMinor: mediaPolicy.imageOveragePriceMinor.toString(),
            imageAllowPaidOverage: mediaPolicy.imageAllowPaidOverage,
            videoEnabled: mediaPolicy.videoEnabled,
            videoQuotaLimit: mediaPolicy.videoQuotaLimit,
            videoResetPeriodHours: mediaPolicy.videoResetPeriodHours,
            videoOveragePriceMinor: mediaPolicy.videoOveragePriceMinor.toString(),
            videoAllowPaidOverage: mediaPolicy.videoAllowPaidOverage,
          },
        },
        actorUserId: meta.actorUserId,
        effectiveFrom: now,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.user_subscription.update',
          resourceType: 'user_subscription',
          resourceId: updated.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            targetUserId,
            previousTier: previousTierCode,
            newTier: tierCode,
            snapshotId: snapshot.id,
            purchaseAmountMinor: purchaseAmountMinor.toString(),
            reason,
          },
        },
        tx,
      );

      return {
        userId: updated.userId,
        tierCode: updated.tierCode,
        effectiveFrom: updated.effectiveFrom.toISOString(),
        snapshotId: snapshot.id,
      };
    });
  }

  private toPolicyDto(p: VoiceTierPolicyEntity) {
    return {
      id: p.id,
      tierCode: p.tierCode,
      displayName: p.displayName,
      includedSeconds: p.includedSeconds,
      includedMinutes: toMinutesRounded(p.includedSeconds),
      rollingWindowHours: p.rollingWindowHours,
      maxSessionSeconds: p.maxSessionSeconds,
      maxSessionMinutes: toMinutesRounded(p.maxSessionSeconds),
      overagePricePerMinuteMinor: p.overagePricePerMinuteMinor.toString(),
      currency: p.currency,
      allowPaidOverage: p.allowPaidOverage,
      allowedVoiceModelCodes: [...p.allowedVoiceModelCodes],
      updatedAt: p.updatedAt.toISOString(),
    };
  }
}
