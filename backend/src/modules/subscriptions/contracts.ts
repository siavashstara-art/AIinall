import type { CurrencyUnit, SubscriptionTierCode } from '../database/types.js';

export type SubscriptionStatus =
  | 'ACTIVE'
  | 'PENDING_PAYMENT'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'SUSPENDED';

export interface SubscriptionPlanView {
  tierCode: SubscriptionTierCode;
  displayName: string;
  description: string;
  priceIrrMinor: string;
  currency: CurrencyUnit;
  durationDays: number;
  isPaid: boolean;
  isActive: boolean;
  capabilities: {
    textEnabled: boolean;
    imageEnabled: boolean;
    videoEnabled: boolean;
    imageQuotaLimit: number;
    videoQuotaLimit: number;
    voiceMinutesLimit: number;
    codeStudioEnabled: boolean;
    marketingEnabled: boolean;
    allowedModelCodes: string[];
    features: string[];
  };
}

export interface UserSubscriptionDetails {
  id: string;
  userId: string;
  tierCode: SubscriptionTierCode;
  status: SubscriptionStatus;
  effectiveFrom: string;
  expiresAt: string | null;
  autoRenew: boolean;
  pendingPaymentId: string | null;
  lastPaymentRef: string | null;
  plan: SubscriptionPlanView;
  entitlements: {
    imageQuotaLimit: number;
    videoQuotaLimit: number;
    voiceMinutesLimit: number;
    imageEnabled: boolean;
    videoEnabled: boolean;
  };
}

export interface PaymentInitiateRequest {
  userId: string;
  userEmail: string;
  tierCode: 'PLUS' | 'PRO';
  amountMinor: bigint;
  currency: CurrencyUnit;
  callbackUrl: string;
  description: string;
  idempotencyKey: string;
}

export interface PaymentInitiateResponse {
  paymentId: string;
  gatewayCode: string;
  authority: string;
  checkoutUrl: string;
  amountMinor: string;
  currency: CurrencyUnit;
  expiresAt: string;
}

export interface PaymentVerifyRequest {
  paymentId: string;
  authority: string;
  amountMinor: bigint;
  currency: CurrencyUnit;
}

export interface PaymentVerifyResponse {
  verified: boolean;
  gatewayCode: string;
  paymentRef: string;
  feeMinor: bigint;
  message: string;
  rawResponse?: Record<string, unknown>;
}

export interface SignedCallbackVerificationResult {
  valid: boolean;
  gatewayCode: string;
  paymentId: string | null;
  authority: string | null;
  status: 'PAID' | 'FAILED' | 'CANCELLED';
  amountMinor?: bigint;
  currency?: CurrencyUnit;
  paymentRef?: string;
  error?: string;
}

export interface PaymentRefundResponse {
  success: boolean;
  refundRef: string;
  amountMinor: string;
  currency: CurrencyUnit;
  message: string;
}

/**
 * Provider-independent payment gateway adapter contract.
 * AIinALL is never vendor-locked into one payment gateway.
 */
export interface PaymentGatewayAdapter {
  readonly gatewayCode: string;
  readonly isSandbox: boolean;
  readonly displayName: string;

  initiatePayment(req: PaymentInitiateRequest): Promise<PaymentInitiateResponse>;
  verifyPayment(req: PaymentVerifyRequest): Promise<PaymentVerifyResponse>;
  verifyCallback(
    payload: Record<string, unknown>,
    headers?: Record<string, string | string[] | undefined>,
  ): Promise<SignedCallbackVerificationResult>;
  refundPayment(
    paymentRef: string,
    amountMinor: bigint,
    currency: CurrencyUnit,
    reason: string,
  ): Promise<PaymentRefundResponse>;
}
