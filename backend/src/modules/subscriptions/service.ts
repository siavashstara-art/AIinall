import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type { LedgerService } from '../ledger/service.js';
import type {
  CurrencyUnit,
  DataStore,
  SubscriptionPlanConfigEntity,
  SubscriptionTierCode,
} from '../database/types.js';
import type {
  PaymentGatewayAdapter,
  PaymentInitiateResponse,
  PaymentRefundResponse,
  SubscriptionPlanView,
  SubscriptionStatus,
  UserSubscriptionDetails,
} from './contracts.js';

export interface PendingPaymentState {
  paymentId: string;
  userId: string;
  tierCode: 'PLUS' | 'PRO';
  amountMinor: bigint;
  currency: CurrencyUnit;
  gatewayCode: string;
  authority: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'EXPIRED' | 'REFUNDED';
  paymentRef: string | null;
  idempotencyKey: string;
  createdAt: Date;
  expiresAt: Date;
}

export class SubscriptionService {
  private readonly gateways = new Map<string, PaymentGatewayAdapter>();
  private readonly pendingPayments = new Map<string, PendingPaymentState>();
  private readonly paymentsByAuthority = new Map<string, string>();
  private readonly userSubscriptionStates = new Map<
    string,
    {
      status: SubscriptionStatus;
      expiresAt: Date | null;
      autoRenew: boolean;
      lastPaymentRef: string | null;
    }
  >();

  constructor(
    private readonly store: DataStore,
    private readonly ledger: LedgerService,
    private readonly audit: AuditLogService,
    gateways?: PaymentGatewayAdapter[],
  ) {
    if (gateways) {
      for (const g of gateways) {
        this.gateways.set(g.gatewayCode, g);
      }
    }
  }

  public registerGateway(adapter: PaymentGatewayAdapter): void {
    this.gateways.set(adapter.gatewayCode, adapter);
  }

  public getGateway(gatewayCode: string): PaymentGatewayAdapter | undefined {
    return this.gateways.get(gatewayCode);
  }

  public listGateways(): Array<{ gatewayCode: string; displayName: string; isSandbox: boolean }> {
    return [...this.gateways.values()].map((g) => ({
      gatewayCode: g.gatewayCode,
      displayName: g.displayName,
      isSandbox: g.isSandbox,
    }));
  }

  /**
   * Lists all subscription plans (FREE, PLUS, PRO) merging database pricing and tier policies.
   */
  public async listPlans(): Promise<SubscriptionPlanView[]> {
    const configs = await this.store.listSubscriptionPlanConfigs();
    const plans: SubscriptionPlanView[] = [];

    const order: SubscriptionTierCode[] = ['FREE', 'PLUS', 'PRO'];
    for (const tierCode of order) {
      const cfg = configs.find((c) => c.tierCode === tierCode);
      const mediaPolicy = await this.store.findMediaTierPolicy(tierCode);
      const voicePolicy = await this.store.findVoiceTierPolicy(tierCode);

      plans.push({
        tierCode,
        displayName: cfg?.displayName ?? (tierCode === 'FREE' ? 'Free Plan' : `${tierCode} Plan`),
        description:
          cfg?.description ??
          (tierCode === 'FREE'
            ? 'Free tier for Persian text chat'
            : `Paid ${tierCode} plan with image and video generation`),
        priceIrrMinor: (cfg?.priceIrrMinor ?? 0n).toString(),
        currency: 'IRR_TOMAN',
        durationDays: cfg?.durationDays ?? 30,
        isPaid: tierCode !== 'FREE',
        isActive: cfg?.isActive ?? true,
        capabilities: {
          textEnabled: true,
          imageEnabled: mediaPolicy?.imageEnabled ?? false,
          videoEnabled: mediaPolicy?.videoEnabled ?? false,
          imageQuotaLimit: mediaPolicy?.imageQuotaLimit ?? 0,
          videoQuotaLimit: mediaPolicy?.videoQuotaLimit ?? 0,
          voiceMinutesLimit: Math.floor((voicePolicy?.includedSeconds ?? 0) / 60),
          codeStudioEnabled: cfg?.codeStudioEnabled ?? (tierCode !== 'FREE'),
          marketingEnabled: cfg?.marketingEnabled ?? (tierCode !== 'FREE'),
          allowedModelCodes: cfg?.allowedModelCodes ?? [],
          features: cfg?.features ?? [],
        },
      });
    }

    return plans;
  }

  /**
   * Retrieves full subscription details and active entitlements for a user.
   */
  public async getUserSubscriptionDetails(userId: string): Promise<UserSubscriptionDetails> {
    const sub = await this.store.findUserSubscription(userId);
    const tierCode: SubscriptionTierCode = sub?.tierCode ?? 'FREE';
    const plans = await this.listPlans();
    const plan = plans.find((p) => p.tierCode === tierCode) ?? plans[0]!;

    const stateRecord = this.userSubscriptionStates.get(userId);
    const now = new Date();

    let status: SubscriptionStatus = stateRecord?.status ?? 'ACTIVE';
    let expiresAt = stateRecord?.expiresAt ?? null;

    if (tierCode !== 'FREE' && expiresAt && expiresAt.getTime() <= now.getTime()) {
      status = 'EXPIRED';
    }

    const mediaPolicy = await this.store.findMediaTierPolicy(tierCode);
    const voicePolicy = await this.store.findVoiceTierPolicy(tierCode);

    return {
      id: sub?.id ?? `sub_${userId}`,
      userId,
      tierCode,
      status,
      effectiveFrom: (sub?.effectiveFrom ?? now).toISOString(),
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
      autoRenew: stateRecord?.autoRenew ?? (tierCode !== 'FREE'),
      pendingPaymentId: null,
      lastPaymentRef: stateRecord?.lastPaymentRef ?? null,
      plan,
      entitlements: {
        imageQuotaLimit: mediaPolicy?.imageQuotaLimit ?? 0,
        videoQuotaLimit: mediaPolicy?.videoQuotaLimit ?? 0,
        voiceMinutesLimit: Math.floor((voicePolicy?.includedSeconds ?? 0) / 60),
        imageEnabled: mediaPolicy?.imageEnabled ?? false,
        videoEnabled: mediaPolicy?.videoEnabled ?? false,
      },
    };
  }

  /**
   * Initiates a payment for PLUS or PRO subscription upgrade.
   */
  public async checkoutSubscription(input: {
    userId: string;
    userEmail: string;
    tierCode: 'PLUS' | 'PRO';
    gatewayCode?: string;
    callbackUrl: string;
    idempotencyKey: string;
    correlationId: string;
  }): Promise<PaymentInitiateResponse> {
    const plans = await this.listPlans();
    const plan = plans.find((p) => p.tierCode === input.tierCode);
    if (!plan || !plan.isActive) {
      throw new AppError(400, 'VALIDATION_ERROR', `Subscription plan ${input.tierCode} is not available.`);
    }

    const priceMinor = BigInt(plan.priceIrrMinor);
    if (priceMinor <= 0n) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Paid subscription ${input.tierCode} does not have a configured price. Free activation is disallowed.`,
      );
    }

    const gatewayCode = input.gatewayCode ?? [...this.gateways.keys()][0];
    if (!gatewayCode) {
      throw new AppError(501, 'PROVIDER_NOT_CONNECTED', 'No payment gateway is configured.');
    }

    const gateway = this.gateways.get(gatewayCode);
    if (!gateway) {
      throw new AppError(404, 'NOT_FOUND', `Payment gateway ${gatewayCode} not found.`);
    }

    // Check existing pending payment with same idempotencyKey
    for (const p of this.pendingPayments.values()) {
      if (p.idempotencyKey === input.idempotencyKey && p.userId === input.userId) {
        if (p.status === 'PENDING') {
          return {
            paymentId: p.paymentId,
            gatewayCode: p.gatewayCode,
            authority: p.authority,
            checkoutUrl:
              p.gatewayCode.includes('sandbox')
                ? `https://sandbox.zarinpal.com/pg/StartPay/${p.authority}`
                : `https://payment.zarinpal.com/pg/StartPay/${p.authority}`,
            amountMinor: p.amountMinor.toString(),
            currency: p.currency,
            expiresAt: p.expiresAt.toISOString(),
          };
        }
        if (p.status === 'SUCCEEDED') {
          throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Subscription payment has already succeeded.');
        }
      }
    }

    const initRes = await gateway.initiatePayment({
      userId: input.userId,
      userEmail: input.userEmail,
      tierCode: input.tierCode,
      amountMinor: priceMinor,
      currency: 'IRR_TOMAN',
      callbackUrl: input.callbackUrl,
      description: `AIinALL ${plan.displayName} subscription (30 days)`,
      idempotencyKey: input.idempotencyKey,
    });

    const pendingState: PendingPaymentState = {
      paymentId: initRes.paymentId,
      userId: input.userId,
      tierCode: input.tierCode,
      amountMinor: priceMinor,
      currency: 'IRR_TOMAN',
      gatewayCode,
      authority: initRes.authority,
      status: 'PENDING',
      paymentRef: null,
      idempotencyKey: input.idempotencyKey,
      createdAt: new Date(),
      expiresAt: new Date(initRes.expiresAt),
    };

    this.pendingPayments.set(initRes.paymentId, pendingState);
    this.paymentsByAuthority.set(initRes.authority, initRes.paymentId);

    await this.audit.record({
      actorUserId: input.userId,
      action: 'subscription.payment.initiated',
      resourceType: 'subscription_payment',
      resourceId: initRes.paymentId,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: {
        tierCode: input.tierCode,
        amountMinor: priceMinor.toString(),
        gatewayCode,
        authority: initRes.authority,
      },
    });

    return initRes;
  }

  /**
   * Verifies payment callback, posts subscription revenue to double-entry ledger,
   * updates UserSubscription to paid tier, captures entitlement snapshot, and audits.
   */
  public async handlePaymentCallback(input: {
    gatewayCode: string;
    payload: Record<string, unknown>;
    headers?: Record<string, string | string[] | undefined>;
    idempotencyKey?: string;
    correlationId: string;
  }): Promise<{
    success: boolean;
    tierCode: SubscriptionTierCode;
    expiresAt: string;
    paymentRef: string;
    transactionId: string;
    replayed: boolean;
  }> {
    const gateway = this.gateways.get(input.gatewayCode);
    if (!gateway) {
      throw new AppError(404, 'NOT_FOUND', `Payment gateway ${input.gatewayCode} not found.`);
    }

    const cbResult = await gateway.verifyCallback(input.payload, input.headers);
    if (!cbResult.valid || !cbResult.authority) {
      throw new AppError(400, 'VALIDATION_ERROR', cbResult.error ?? 'Callback signature or payload is invalid.');
    }

    const paymentId = this.paymentsByAuthority.get(cbResult.authority);
    const payment = paymentId ? this.pendingPayments.get(paymentId) : null;
    if (!payment) {
      throw new AppError(404, 'NOT_FOUND', 'Payment record corresponding to authority not found.');
    }

    // Replay / Duplicate Check
    if (payment.status === 'SUCCEEDED') {
      const details = await this.getUserSubscriptionDetails(payment.userId);
      return {
        success: true,
        tierCode: payment.tierCode,
        expiresAt: details.expiresAt ?? new Date().toISOString(),
        paymentRef: payment.paymentRef ?? 'already_settled',
        transactionId: `tx_replayed_${payment.paymentId}`,
        replayed: true,
      };
    }

    if (cbResult.status !== 'PAID') {
      payment.status = 'FAILED';
      throw new AppError(400, 'VALIDATION_ERROR', `Payment was not completed by user: ${cbResult.status}`);
    }

    // Upstream gateway verification
    const verifyRes = await gateway.verifyPayment({
      paymentId: payment.paymentId,
      authority: payment.authority,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
    });

    if (!verifyRes.verified) {
      payment.status = 'FAILED';
      throw new AppError(400, 'VALIDATION_ERROR', verifyRes.message);
    }

    payment.status = 'SUCCEEDED';
    payment.paymentRef = verifyRes.paymentRef;

    const durationDays = 30;
    const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60_000);

    // Atomic Ledger & Subscription State Transition inside runTransaction
    const txResult = await this.store.runTransaction(async (tx) => {
      // 1. Post double-entry subscription revenue transaction
      const clearingAcct = await tx.findOrCreateLedgerAccount({
        code: `PLATFORM:TOPUP_CLEARING:${payment.currency}`,
        walletId: null,
        accountType: 'PLATFORM_TOPUP_CLEARING',
        currency: payment.currency,
      });

      const revenueAcct = await tx.findOrCreateLedgerAccount({
        code: `PLATFORM:REVENUE:${payment.currency}`,
        walletId: null,
        accountType: 'PLATFORM_REVENUE',
        currency: payment.currency,
      });

      const ledgerTx = await tx.createLedgerTransactionWithEntries(
        {
          idempotencyKey: `sub-payment:${payment.paymentId}`,
          transactionType: 'TOPUP',
          currency: payment.currency,
          referenceType: 'SUBSCRIPTION',
          referenceId: payment.paymentId,
          reason: `Subscription activation for ${payment.tierCode} via ${gateway.gatewayCode}`,
          requestRecordId: null,
          createdByUserId: payment.userId,
        },
        [
          {
            accountId: clearingAcct.id,
            direction: 'DEBIT',
            amountMinor: payment.amountMinor,
            currency: payment.currency,
          },
          {
            accountId: revenueAcct.id,
            direction: 'CREDIT',
            amountMinor: payment.amountMinor,
            currency: payment.currency,
          },
        ],
      );

      // 2. Upgrade UserSubscription
      const previousSub = await tx.findUserSubscription(payment.userId);
      const previousTier = previousSub?.tierCode ?? 'FREE';

      await tx.upsertUserSubscription({
        userId: payment.userId,
        tierCode: payment.tierCode,
        effectiveFrom: new Date(),
        updatedByUserId: payment.userId,
      });

      // 3. Capture Entitlement Snapshot
      const mediaPolicy = await tx.findMediaTierPolicy(payment.tierCode);
      const voicePolicy = await tx.findVoiceTierPolicy(payment.tierCode);

      await tx.createSubscriptionEntitlementSnapshot({
        userId: payment.userId,
        previousTierCode: previousTier,
        tierCode: payment.tierCode,
        reason: `Paid subscription activation via ${gateway.gatewayCode} (ref: ${verifyRes.paymentRef})`,
        purchaseAmountMinor: payment.amountMinor,
        currency: payment.currency,
        ledgerTransactionId: ledgerTx.id,
        voiceIncludedSeconds: voicePolicy?.includedSeconds ?? 0,
        voiceRollingWindowHours: voicePolicy?.rollingWindowHours ?? 24,
        imageEnabled: mediaPolicy?.imageEnabled ?? false,
        imageQuotaLimit: mediaPolicy?.imageQuotaLimit ?? 0,
        imageResetPeriodHours: mediaPolicy?.imageResetPeriodHours ?? 720,
        videoEnabled: mediaPolicy?.videoEnabled ?? false,
        videoQuotaLimit: mediaPolicy?.videoQuotaLimit ?? 0,
        videoResetPeriodHours: mediaPolicy?.videoResetPeriodHours ?? 720,
        policySnapshotJson: {
          paymentId: payment.paymentId,
          paymentRef: verifyRes.paymentRef,
          amountMinor: payment.amountMinor.toString(),
          currency: payment.currency,
        },
        actorUserId: payment.userId,
        effectiveFrom: new Date(),
      });

      return ledgerTx;
    });

    this.userSubscriptionStates.set(payment.userId, {
      status: 'ACTIVE',
      expiresAt,
      autoRenew: true,
      lastPaymentRef: verifyRes.paymentRef,
    });

    await this.audit.record({
      actorUserId: payment.userId,
      action: 'subscription.activated',
      resourceType: 'user_subscription',
      resourceId: payment.userId,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: {
        tierCode: payment.tierCode,
        paymentId: payment.paymentId,
        paymentRef: verifyRes.paymentRef,
        amountMinor: payment.amountMinor.toString(),
        currency: payment.currency,
        expiresAt: expiresAt.toISOString(),
      },
    });

    return {
      success: true,
      tierCode: payment.tierCode,
      expiresAt: expiresAt.toISOString(),
      paymentRef: verifyRes.paymentRef,
      transactionId: txResult.id,
      replayed: false,
    };
  }

  /**
   * Cancels active renewal; customer maintains access until expiration.
   */
  public async cancelSubscription(userId: string, correlationId: string): Promise<{ success: boolean; expiresAt: string | null }> {
    const details = await this.getUserSubscriptionDetails(userId);
    if (details.tierCode === 'FREE') {
      throw new AppError(400, 'VALIDATION_ERROR', 'Free tier accounts cannot be cancelled.');
    }

    const state = this.userSubscriptionStates.get(userId);
    if (state) {
      state.autoRenew = false;
      state.status = 'CANCELLED';
    }

    await this.audit.record({
      actorUserId: userId,
      action: 'subscription.cancelled',
      resourceType: 'user_subscription',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: {
        tierCode: details.tierCode,
        expiresAt: details.expiresAt,
      },
    });

    return { success: true, expiresAt: details.expiresAt };
  }

  /**
   * Reverts expired subscription back to FREE tier and captures entitlement snapshot.
   */
  public async expireSubscription(userId: string, correlationId: string): Promise<{ success: boolean; tierCode: 'FREE' }> {
    const currentSub = await this.store.findUserSubscription(userId);
    const prevTier = currentSub?.tierCode ?? 'FREE';

    await this.store.runTransaction(async (tx) => {
      await tx.upsertUserSubscription({
        userId,
        tierCode: 'FREE',
        effectiveFrom: new Date(),
        updatedByUserId: null,
      });

      const voicePolicy = await tx.findVoiceTierPolicy('FREE');
      const mediaPolicy = await tx.findMediaTierPolicy('FREE');

      await tx.createSubscriptionEntitlementSnapshot({
        userId,
        previousTierCode: prevTier,
        tierCode: 'FREE',
        reason: 'Subscription period expired; reverted to Free tier',
        purchaseAmountMinor: 0n,
        currency: 'IRR_TOMAN',
        ledgerTransactionId: null,
        voiceIncludedSeconds: voicePolicy?.includedSeconds ?? 0,
        voiceRollingWindowHours: voicePolicy?.rollingWindowHours ?? 24,
        imageEnabled: mediaPolicy?.imageEnabled ?? false,
        imageQuotaLimit: mediaPolicy?.imageQuotaLimit ?? 0,
        imageResetPeriodHours: mediaPolicy?.imageResetPeriodHours ?? 720,
        videoEnabled: mediaPolicy?.videoEnabled ?? false,
        videoQuotaLimit: mediaPolicy?.videoQuotaLimit ?? 0,
        videoResetPeriodHours: mediaPolicy?.videoResetPeriodHours ?? 720,
        policySnapshotJson: { expiredAt: new Date().toISOString() },
        actorUserId: null,
        effectiveFrom: new Date(),
      });
    });

    this.userSubscriptionStates.set(userId, {
      status: 'EXPIRED',
      expiresAt: null,
      autoRenew: false,
      lastPaymentRef: null,
    });

    await this.audit.record({
      actorUserId: null,
      action: 'subscription.expired',
      resourceType: 'user_subscription',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { previousTier: prevTier, newTier: 'FREE' },
    });

    return { success: true, tierCode: 'FREE' };
  }

  /**
   * Admin-authorized refund: posts compensating revenue debit, reverts user to FREE, audits.
   */
  public async refundSubscription(input: {
    adminUserId: string;
    targetUserId: string;
    paymentId: string;
    reason: string;
    correlationId: string;
  }): Promise<PaymentRefundResponse> {
    const payment = this.pendingPayments.get(input.paymentId);
    if (!payment || payment.userId !== input.targetUserId) {
      throw new AppError(404, 'NOT_FOUND', 'Payment record not found for user.');
    }

    if (payment.status !== 'SUCCEEDED') {
      throw new AppError(409, 'CONFLICT', `Payment status is ${payment.status}; only SUCCEEDED payments can be refunded.`);
    }

    const gateway = this.gateways.get(payment.gatewayCode);
    if (!gateway) {
      throw new AppError(501, 'PROVIDER_NOT_CONNECTED', 'Payment gateway is not available.');
    }

    const refundRes = await gateway.refundPayment(
      payment.paymentRef ?? payment.paymentId,
      payment.amountMinor,
      payment.currency,
      input.reason,
    );

    // Compensating double-entry ledger adjustment
    await this.store.runTransaction(async (tx) => {
      const revenueAcct = await tx.findOrCreateLedgerAccount({
        code: `PLATFORM:REVENUE:${payment.currency}`,
        walletId: null,
        accountType: 'PLATFORM_REVENUE',
        currency: payment.currency,
      });

      const clearingAcct = await tx.findOrCreateLedgerAccount({
        code: `PLATFORM:TOPUP_CLEARING:${payment.currency}`,
        walletId: null,
        accountType: 'PLATFORM_TOPUP_CLEARING',
        currency: payment.currency,
      });

      await tx.createLedgerTransactionWithEntries(
        {
          idempotencyKey: `sub-refund:${payment.paymentId}`,
          transactionType: 'RECONCILIATION_ADJUSTMENT',
          currency: payment.currency,
          referenceType: 'SUBSCRIPTION',
          referenceId: payment.paymentId,
          reason: `Subscription refund: ${input.reason}`,
          requestRecordId: null,
          createdByUserId: input.adminUserId,
        },
        [
          {
            accountId: revenueAcct.id,
            direction: 'DEBIT',
            amountMinor: payment.amountMinor,
            currency: payment.currency,
          },
          {
            accountId: clearingAcct.id,
            direction: 'CREDIT',
            amountMinor: payment.amountMinor,
            currency: payment.currency,
          },
        ],
      );

      // Revert user to FREE
      await tx.upsertUserSubscription({
        userId: input.targetUserId,
        tierCode: 'FREE',
        effectiveFrom: new Date(),
        updatedByUserId: input.adminUserId,
      });

      const voicePolicy = await tx.findVoiceTierPolicy('FREE');
      const mediaPolicy = await tx.findMediaTierPolicy('FREE');

      await tx.createSubscriptionEntitlementSnapshot({
        userId: input.targetUserId,
        previousTierCode: payment.tierCode,
        tierCode: 'FREE',
        reason: `Subscription refunded by admin (${refundRes.refundRef}): ${input.reason}`,
        purchaseAmountMinor: payment.amountMinor,
        currency: payment.currency,
        ledgerTransactionId: null,
        voiceIncludedSeconds: voicePolicy?.includedSeconds ?? 0,
        voiceRollingWindowHours: voicePolicy?.rollingWindowHours ?? 24,
        imageEnabled: mediaPolicy?.imageEnabled ?? false,
        imageQuotaLimit: mediaPolicy?.imageQuotaLimit ?? 0,
        imageResetPeriodHours: mediaPolicy?.imageResetPeriodHours ?? 720,
        videoEnabled: mediaPolicy?.videoEnabled ?? false,
        videoQuotaLimit: mediaPolicy?.videoQuotaLimit ?? 0,
        videoResetPeriodHours: mediaPolicy?.videoResetPeriodHours ?? 720,
        policySnapshotJson: { refundRef: refundRes.refundRef, reason: input.reason },
        actorUserId: input.adminUserId,
        effectiveFrom: new Date(),
      });
    });

    payment.status = 'REFUNDED';
    this.userSubscriptionStates.set(input.targetUserId, {
      status: 'CANCELLED',
      expiresAt: null,
      autoRenew: false,
      lastPaymentRef: null,
    });

    await this.audit.record({
      actorUserId: input.adminUserId,
      action: 'subscription.refunded',
      resourceType: 'subscription_payment',
      resourceId: payment.paymentId,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: {
        refundRef: refundRes.refundRef,
        amountMinor: payment.amountMinor.toString(),
        currency: payment.currency,
        reason: input.reason,
      },
    });

    return refundRes;
  }
}
