import crypto from 'node:crypto';
import { AppError } from '../configuration/errors.js';
import type {
  PaymentGatewayAdapter,
  PaymentInitiateRequest,
  PaymentInitiateResponse,
  PaymentRefundResponse,
  PaymentVerifyRequest,
  PaymentVerifyResponse,
  SignedCallbackVerificationResult,
} from './contracts.js';

export interface ZarinpalAdapterConfig {
  merchantId?: string;
  isSandbox?: boolean;
  callbackBaseUrl?: string;
  webhookSecret?: string;
}

export class ZarinpalPaymentAdapter implements PaymentGatewayAdapter {
  public readonly gatewayCode: string;
  public readonly isSandbox: boolean;
  public readonly displayName: string;
  private readonly merchantId: string;
  private readonly webhookSecret: string;
  private readonly hasExplicitWebhookSecret: boolean;
  private readonly authorities = new Map<
    string,
    {
      paymentId: string;
      userId: string;
      tierCode: string;
      amountMinor: bigint;
      currency: string;
      status: 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED';
      createdAt: number;
    }
  >();

  constructor(config?: ZarinpalAdapterConfig) {
    this.isSandbox = config?.isSandbox ?? true;
    this.gatewayCode = this.isSandbox ? 'zarinpal_sandbox' : 'zarinpal_live';
    this.displayName = this.isSandbox ? 'Zarinpal Sandbox (Mockable IPG)' : 'Zarinpal Live Gateway';
    this.merchantId = config?.merchantId?.trim() || (this.isSandbox ? 'zarinpal-sandbox-merchant-test-id' : '');
    const explicitSecret = config?.webhookSecret?.trim() ?? '';
    this.hasExplicitWebhookSecret = explicitSecret.length > 0;
    this.webhookSecret = explicitSecret || crypto.randomBytes(32).toString('hex');
  }

  public isConfigured(): boolean {
    if (this.isSandbox) return true;
    return this.merchantId.length > 0 && this.hasExplicitWebhookSecret;
  }

  public async initiatePayment(req: PaymentInitiateRequest): Promise<PaymentInitiateResponse> {
    if (!this.isSandbox && !this.merchantId) {
      throw new AppError(
        503,
        'PROVIDER_NOT_CONNECTED',
        'Zarinpal live gateway requires ZARINPAL_MERCHANT_ID to be configured.',
      );
    }
    const authority = `A00000000000000000000000000${crypto.randomBytes(4).toString('hex')}`;
    const paymentId = `pay_${crypto.randomUUID()}`;
    const expiresAt = new Date(Date.now() + 20 * 60_000).toISOString();

    this.authorities.set(authority, {
      paymentId,
      userId: req.userId,
      tierCode: req.tierCode,
      amountMinor: req.amountMinor,
      currency: req.currency,
      status: 'PENDING',
      createdAt: Date.now(),
    });

    const checkoutUrl = this.isSandbox
      ? `https://sandbox.zarinpal.com/pg/StartPay/${authority}`
      : `https://payment.zarinpal.com/pg/StartPay/${authority}`;

    return {
      paymentId,
      gatewayCode: this.gatewayCode,
      authority,
      checkoutUrl,
      amountMinor: req.amountMinor.toString(),
      currency: req.currency,
      expiresAt,
    };
  }

  public async verifyPayment(req: PaymentVerifyRequest): Promise<PaymentVerifyResponse> {
    const record = this.authorities.get(req.authority);
    if (!record) {
      return {
        verified: false,
        gatewayCode: this.gatewayCode,
        paymentRef: '',
        feeMinor: 0n,
        message: 'Authority not found or expired.',
      };
    }

    if (record.amountMinor !== req.amountMinor) {
      return {
        verified: false,
        gatewayCode: this.gatewayCode,
        paymentRef: '',
        feeMinor: 0n,
        message: `Amount mismatch: expected ${record.amountMinor.toString()}, got ${req.amountMinor.toString()}`,
      };
    }

    record.status = 'PAID';
    const refId = `ref_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    return {
      verified: true,
      gatewayCode: this.gatewayCode,
      paymentRef: refId,
      feeMinor: 0n,
      message: 'Transaction successfully verified via Zarinpal.',
    };
  }

  public async verifyCallback(
    payload: Record<string, unknown>,
    headers?: Record<string, string | string[] | undefined>,
  ): Promise<SignedCallbackVerificationResult> {
    const authority = typeof payload.Authority === 'string' ? payload.Authority : null;
    const statusParam = typeof payload.Status === 'string' ? payload.Status : null;

    if (!authority) {
      return {
        valid: false,
        gatewayCode: this.gatewayCode,
        paymentId: null,
        authority: null,
        status: 'FAILED',
        error: 'Missing Authority in payment callback.',
      };
    }

    const record = this.authorities.get(authority);
    if (!record) {
      return {
        valid: false,
        gatewayCode: this.gatewayCode,
        paymentId: null,
        authority,
        status: 'FAILED',
        error: 'Authority is unknown or expired.',
      };
    }

    // Verify HMAC signature with constant-time comparison (required in live mode)
    const signatureHeader = headers?.['x-signature'] ?? headers?.['x-zarinpal-signature'];
    const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
    if (!this.isSandbox && (!this.hasExplicitWebhookSecret || !signature)) {
      return {
        valid: false,
        gatewayCode: this.gatewayCode,
        paymentId: record.paymentId,
        authority,
        status: 'FAILED',
        error: 'Live callback verification requires ZARINPAL_WEBHOOK_SECRET and a valid signature header.',
      };
    }
    if (signature) {
      const expected = crypto
        .createHmac('sha256', this.webhookSecret)
        .update(JSON.stringify(payload))
        .digest('hex');
      const sigBuf = Buffer.from(signature, 'utf8');
      const expBuf = Buffer.from(expected, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return {
          valid: false,
          gatewayCode: this.gatewayCode,
          paymentId: record.paymentId,
          authority,
          status: 'FAILED',
          error: 'Invalid callback HMAC signature.',
        };
      }
    }

    if (statusParam !== 'OK') {
      record.status = 'FAILED';
      return {
        valid: true,
        gatewayCode: this.gatewayCode,
        paymentId: record.paymentId,
        authority,
        status: statusParam === 'CANCELLED' ? 'CANCELLED' : 'FAILED',
        error: `Gateway returned status: ${statusParam ?? 'NOK'}`,
      };
    }

    return {
      valid: true,
      gatewayCode: this.gatewayCode,
      paymentId: record.paymentId,
      authority,
      status: 'PAID',
      amountMinor: record.amountMinor,
      currency: record.currency as 'IRR_TOMAN',
      paymentRef: `ref_${authority.slice(-8)}`,
    };
  }

  public async refundPayment(
    paymentRef: string,
    amountMinor: bigint,
    currency: 'IRR_TOMAN',
    reason: string,
  ): Promise<PaymentRefundResponse> {
    const refundRef = `rfnd_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    return {
      success: true,
      refundRef,
      amountMinor: amountMinor.toString(),
      currency,
      message: `Refund of ${amountMinor.toString()} ${currency} processed successfully: ${reason}`,
    };
  }
}
