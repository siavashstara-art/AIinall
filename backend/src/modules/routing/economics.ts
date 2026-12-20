import type {
  CurrencyUnit,
  ModelRouteEntity,
  PricingVersionEntity,
} from '../database/types.js';
import { computeTokenCostMinor } from '../ledger/money.js';
import type { CircuitState } from './circuit-breaker.js';

export type ProviderPriceVerificationStatus = 'VERIFIED' | 'UNVERIFIED' | 'CURRENCY_MISMATCH';

export interface RouteEconomicsEvaluation {
  providerCode: string;
  upstreamModelId: string;
  priceStatus: ProviderPriceVerificationStatus;
  currency: CurrencyUnit | null;
  providerInputCostPer1MMinor: string | null;
  providerOutputCostPer1MMinor: string | null;
  customerInputPricePer1MMinor: string;
  customerOutputPricePer1MMinor: string;
  sampleProviderCostMinor: string | null;
  sampleCustomerPriceMinor: string;
  grossMarginMinor: string | null;
  /** Integer basis points (1% = 100 bps). Null when provider cost is UNVERIFIED or currency mismatches. */
  grossMarginBps: number | null;
  negativeMargin: boolean;
  belowMinMargin: boolean;
  eligibleForCommercialAutoApproval: boolean;
}

export interface RouteSelectionCandidate {
  route: ModelRouteEntity;
  pricing: PricingVersionEntity;
  circuitState: CircuitState;
  errorRatePct?: number;
  medianLatencyMs?: number | null;
  qualityScore?: number | null;
}

export interface RankedRouteDecision {
  providerCode: string;
  upstreamModelId: string;
  score: number;
  eligible: boolean;
  rejectionReason: string | null;
  economics: RouteEconomicsEvaluation;
}

const DEFAULT_SAMPLE_INPUT_TOKENS = 1_000;
const DEFAULT_SAMPLE_OUTPUT_TOKENS = 1_000;

/**
 * Evaluates provider cost vs customer price using strictly exact BigInt integer arithmetic.
 * Floating-point arithmetic is NEVER used for monetary calculations.
 *
 * Rules:
 * - Missing provider input/output costs or missing `lastVerifiedAt` => UNVERIFIED (never invented!).
 * - Mismatched currency between provider cost and customer pricing => CURRENCY_MISMATCH.
 * - Unverified or currency-mismatched pricing is NOT eligible for automatic commercial approval.
 */
export function evaluateRouteEconomics(
  route: Pick<
    ModelRouteEntity,
    | 'providerCode'
    | 'upstreamModelId'
    | 'providerInputCost'
    | 'providerOutputCost'
    | 'providerCostCurrency'
    | 'lastVerifiedAt'
  >,
  pricing: Pick<
    PricingVersionEntity,
    'currency' | 'inputPricePer1MMinor' | 'outputPricePer1MMinor' | 'overheadPerReqMinor'
  >,
  options?: {
    sampleInputTokens?: number;
    sampleOutputTokens?: number;
    minMarginBps?: number;
  },
): RouteEconomicsEvaluation {
  const inputTokens = options?.sampleInputTokens ?? DEFAULT_SAMPLE_INPUT_TOKENS;
  const outputTokens = options?.sampleOutputTokens ?? DEFAULT_SAMPLE_OUTPUT_TOKENS;
  const minMarginBps = options?.minMarginBps ?? 0;

  const sampleCustomerPriceMinor = computeTokenCostMinor({
    inputTokens,
    outputTokens,
    inputPricePer1MMinor: pricing.inputPricePer1MMinor,
    outputPricePer1MMinor: pricing.outputPricePer1MMinor,
    overheadPerReqMinor: pricing.overheadPerReqMinor,
  });

  const hasCostNumbers =
    route.providerInputCost !== null &&
    route.providerOutputCost !== null &&
    route.providerCostCurrency !== null;

  if (!hasCostNumbers) {
    return {
      providerCode: route.providerCode,
      upstreamModelId: route.upstreamModelId,
      priceStatus: 'UNVERIFIED',
      currency: null,
      providerInputCostPer1MMinor: null,
      providerOutputCostPer1MMinor: null,
      customerInputPricePer1MMinor: pricing.inputPricePer1MMinor.toString(),
      customerOutputPricePer1MMinor: pricing.outputPricePer1MMinor.toString(),
      sampleProviderCostMinor: null,
      sampleCustomerPriceMinor: sampleCustomerPriceMinor.toString(),
      grossMarginMinor: null,
      grossMarginBps: null,
      negativeMargin: false,
      belowMinMargin: false,
      eligibleForCommercialAutoApproval: false,
    };
  }

  if (route.providerCostCurrency !== pricing.currency) {
    return {
      providerCode: route.providerCode,
      upstreamModelId: route.upstreamModelId,
      priceStatus: 'CURRENCY_MISMATCH',
      currency: route.providerCostCurrency as CurrencyUnit,
      providerInputCostPer1MMinor: route.providerInputCost!.toString(),
      providerOutputCostPer1MMinor: route.providerOutputCost!.toString(),
      customerInputPricePer1MMinor: pricing.inputPricePer1MMinor.toString(),
      customerOutputPricePer1MMinor: pricing.outputPricePer1MMinor.toString(),
      sampleProviderCostMinor: null,
      sampleCustomerPriceMinor: sampleCustomerPriceMinor.toString(),
      grossMarginMinor: null,
      grossMarginBps: null,
      negativeMargin: false,
      belowMinMargin: false,
      eligibleForCommercialAutoApproval: false,
    };
  }

  const verifiedTimestampPresent = route.lastVerifiedAt !== null;
  const sampleProviderCostMinor = computeTokenCostMinor({
    inputTokens,
    outputTokens,
    inputPricePer1MMinor: route.providerInputCost!,
    outputPricePer1MMinor: route.providerOutputCost!,
    overheadPerReqMinor: 0n,
  });

  const grossMarginMinor = sampleCustomerPriceMinor - sampleProviderCostMinor;
  const grossMarginBps =
    sampleCustomerPriceMinor > 0n
      ? Number((grossMarginMinor * 10_000n) / sampleCustomerPriceMinor)
      : grossMarginMinor < 0n
        ? -10_000
        : 0;

  const negativeMargin = grossMarginMinor < 0n;
  const belowMinMargin = grossMarginBps < minMarginBps;

  return {
    providerCode: route.providerCode,
    upstreamModelId: route.upstreamModelId,
    priceStatus: verifiedTimestampPresent ? 'VERIFIED' : 'UNVERIFIED',
    currency: pricing.currency,
    providerInputCostPer1MMinor: route.providerInputCost!.toString(),
    providerOutputCostPer1MMinor: route.providerOutputCost!.toString(),
    customerInputPricePer1MMinor: pricing.inputPricePer1MMinor.toString(),
    customerOutputPricePer1MMinor: pricing.outputPricePer1MMinor.toString(),
    sampleProviderCostMinor: sampleProviderCostMinor.toString(),
    sampleCustomerPriceMinor: sampleCustomerPriceMinor.toString(),
    grossMarginMinor: grossMarginMinor.toString(),
    grossMarginBps,
    negativeMargin,
    belowMinMargin,
    eligibleForCommercialAutoApproval:
      verifiedTimestampPresent && !negativeMargin && !belowMinMargin,
  };
}

/**
 * Multi-factor transparent route selection policy.
 * Evaluates commercial approval, technical circuit state, verified margin protection,
 * reliability/error rate, latency, quality, and priority — NEVER cheapest-only.
 */
export function rankProviderRoutes(
  candidates: RouteSelectionCandidate[],
  options?: {
    allowNegativeMargin?: boolean;
    minMarginBps?: number;
    sampleInputTokens?: number;
    sampleOutputTokens?: number;
  },
): RankedRouteDecision[] {
  const allowNegativeMargin = options?.allowNegativeMargin === true;
  const decisions: RankedRouteDecision[] = [];

  for (const c of candidates) {
    const economics = evaluateRouteEconomics(c.route, c.pricing, {
      sampleInputTokens: options?.sampleInputTokens,
      sampleOutputTokens: options?.sampleOutputTokens,
      minMarginBps: options?.minMarginBps,
    });

    let eligible = true;
    let rejectionReason: string | null = null;

    if (!c.route.enabled || !c.route.executable) {
      eligible = false;
      rejectionReason = 'route_disabled_or_not_executable';
    } else if (c.route.commerciallyApprovedAt === null) {
      eligible = false;
      rejectionReason = 'not_commercially_approved';
    } else if (c.circuitState === 'OPEN') {
      eligible = false;
      rejectionReason = 'circuit_breaker_open';
    } else if (economics.priceStatus === 'CURRENCY_MISMATCH') {
      eligible = false;
      rejectionReason = 'currency_mismatch';
    } else if (economics.negativeMargin && !allowNegativeMargin) {
      eligible = false;
      rejectionReason = 'negative_margin_blocked';
    }

    // Transparent additive score (higher is better):
    // - Priority baseline (lower priority number -> higher score)
    // - Circuit health bonus
    // - Reliability bonus (1 - error rate)
    // - Margin bonus (capped)
    // - Latency & quality adjustments when measured
    let score = 0;
    if (eligible) {
      score += Math.max(0, 1_000 - Math.min(c.route.priority, 1_000)) * 0.25;
      score += c.circuitState === 'CLOSED' ? 300 : 100; // HALF_OPEN deprioritized vs CLOSED
      const errRate = Math.min(Math.max(c.errorRatePct ?? 0, 0), 100);
      score += (100 - errRate) * 2.5;
      if (economics.priceStatus === 'VERIFIED' && economics.grossMarginBps !== null) {
        score += Math.max(-200, Math.min(200, economics.grossMarginBps / 50));
      }
      if (typeof c.medianLatencyMs === 'number' && c.medianLatencyMs >= 0) {
        score += Math.max(0, 100 - Math.min(c.medianLatencyMs, 5_000) / 50);
      }
      if (typeof c.qualityScore === 'number') {
        score += Math.max(0, Math.min(100, c.qualityScore));
      }
    }

    decisions.push({
      providerCode: c.route.providerCode,
      upstreamModelId: c.route.upstreamModelId,
      score: Math.round(score * 100) / 100,
      eligible,
      rejectionReason,
      economics,
    });
  }

  return decisions.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    return b.score - a.score;
  });
}

export type EconomicsOperationType = 'TEXT' | 'IMAGE' | 'VIDEO';

export interface OperationEconomicsInput {
  providerName: string;
  modelId: string;
  operationType: EconomicsOperationType;
  inputTokens?: number | null;
  outputTokens?: number | null;
  imageCount?: number | null;
  imageDimensions?: string | null;
  videoDurationSeconds?: number | null;
  /** Exact direct provider cost in minor units, or null if unknown/unverified (NEVER assume 0!). */
  providerCostMinor: bigint | null;
  providerCostCurrency: string | null;
  customerChargeMinor: bigint;
  customerCurrency: CurrencyUnit;
  /** Explicitly tracks free/promotional credits consumed separately from paid direct cost. */
  freeAllowanceConsumed: boolean;
  pricingSource: string | null;
  pricingVerifiedAt: Date | null;
}

export interface OperationEconomicsRecord {
  providerName: string;
  modelId: string;
  operationType: EconomicsOperationType;
  inputTokens: number | null;
  outputTokens: number | null;
  imageCount: number | null;
  imageDimensions: string | null;
  videoDurationSeconds: number | null;
  currency: CurrencyUnit;
  providerCostCurrency: string | null;
  providerCostMinor: string | null;
  customerChargeMinor: string;
  freeAllowanceConsumed: boolean;
  /** Separate note ensuring promotional credits are never treated as permanent zero cost. */
  promotionalCreditIsTemporary: boolean;
  priceStatus: ProviderPriceVerificationStatus;
  pricingSource: string | null;
  pricingVerifiedAt: string | null;
  grossContributionMinor: string | null;
  /** Integer basis points (1% = 100 bps). Null when unverified or currency mismatches. */
  grossMarginBps: number | null;
  /** Exact integer unit cost (per text request, per image, or per video second). */
  costPerUnitMinor: string | null;
  costUnitLabel: 'per_request' | 'per_image' | 'per_video_second';
  negativeContribution: boolean;
}

/**
 * Pure BigInt accounting for TEXT, IMAGE, and VIDEO operations.
 * Guarantees:
 * - Unknown provider cost stays null / UNVERIFIED (never coerced to 0).
 * - Cross-currency amounts are never subtracted without a verified FX rate.
 * - Promotional/free allowance usage is explicitly separated from paid provider expense.
 */
export function computeOperationEconomics(input: OperationEconomicsInput): OperationEconomicsRecord {
  const costUnitLabel =
    input.operationType === 'IMAGE'
      ? 'per_image'
      : input.operationType === 'VIDEO'
        ? 'per_video_second'
        : 'per_request';

  const unitCount =
    input.operationType === 'IMAGE'
      ? Math.max(0, Math.floor(input.imageCount ?? 0))
      : input.operationType === 'VIDEO'
        ? Math.max(0, Math.floor(input.videoDurationSeconds ?? 0))
        : 1;

  if (input.providerCostMinor === null || input.providerCostCurrency === null) {
    return {
      providerName: input.providerName,
      modelId: input.modelId,
      operationType: input.operationType,
      inputTokens: input.inputTokens ?? null,
      outputTokens: input.outputTokens ?? null,
      imageCount: input.imageCount ?? null,
      imageDimensions: input.imageDimensions ?? null,
      videoDurationSeconds: input.videoDurationSeconds ?? null,
      currency: input.customerCurrency,
      providerCostCurrency: input.providerCostCurrency,
      providerCostMinor: null,
      customerChargeMinor: input.customerChargeMinor.toString(),
      freeAllowanceConsumed: input.freeAllowanceConsumed,
      promotionalCreditIsTemporary: input.freeAllowanceConsumed,
      priceStatus: 'UNVERIFIED',
      pricingSource: input.pricingSource,
      pricingVerifiedAt: input.pricingVerifiedAt ? input.pricingVerifiedAt.toISOString() : null,
      grossContributionMinor: null,
      grossMarginBps: null,
      costPerUnitMinor: null,
      costUnitLabel,
      negativeContribution: false,
    };
  }

  if (input.providerCostCurrency !== input.customerCurrency) {
    return {
      providerName: input.providerName,
      modelId: input.modelId,
      operationType: input.operationType,
      inputTokens: input.inputTokens ?? null,
      outputTokens: input.outputTokens ?? null,
      imageCount: input.imageCount ?? null,
      imageDimensions: input.imageDimensions ?? null,
      videoDurationSeconds: input.videoDurationSeconds ?? null,
      currency: input.customerCurrency,
      providerCostCurrency: input.providerCostCurrency,
      providerCostMinor: input.providerCostMinor.toString(),
      customerChargeMinor: input.customerChargeMinor.toString(),
      freeAllowanceConsumed: input.freeAllowanceConsumed,
      promotionalCreditIsTemporary: input.freeAllowanceConsumed,
      priceStatus: 'CURRENCY_MISMATCH',
      pricingSource: input.pricingSource,
      pricingVerifiedAt: input.pricingVerifiedAt ? input.pricingVerifiedAt.toISOString() : null,
      grossContributionMinor: null,
      grossMarginBps: null,
      costPerUnitMinor: null,
      costUnitLabel,
      negativeContribution: false,
    };
  }

  const verified = input.pricingVerifiedAt !== null && Boolean(input.pricingSource);
  const grossContribution = input.customerChargeMinor - input.providerCostMinor;
  const grossMarginBps =
    input.customerChargeMinor > 0n
      ? Number((grossContribution * 10_000n) / input.customerChargeMinor)
      : grossContribution < 0n
        ? -10_000
        : 0;

  const costPerUnitMinor =
    unitCount > 0 ? ((input.providerCostMinor + BigInt(unitCount - 1)) / BigInt(unitCount)).toString() : null;

  return {
    providerName: input.providerName,
    modelId: input.modelId,
    operationType: input.operationType,
    inputTokens: input.inputTokens ?? null,
    outputTokens: input.outputTokens ?? null,
    imageCount: input.imageCount ?? null,
    imageDimensions: input.imageDimensions ?? null,
    videoDurationSeconds: input.videoDurationSeconds ?? null,
    currency: input.customerCurrency,
    providerCostCurrency: input.providerCostCurrency,
    providerCostMinor: input.providerCostMinor.toString(),
    customerChargeMinor: input.customerChargeMinor.toString(),
    freeAllowanceConsumed: input.freeAllowanceConsumed,
    promotionalCreditIsTemporary: input.freeAllowanceConsumed,
    priceStatus: verified ? 'VERIFIED' : 'UNVERIFIED',
    pricingSource: input.pricingSource,
    pricingVerifiedAt: input.pricingVerifiedAt ? input.pricingVerifiedAt.toISOString() : null,
    grossContributionMinor: grossContribution.toString(),
    grossMarginBps,
    costPerUnitMinor,
    costUnitLabel,
    negativeContribution: grossContribution < 0n,
  };
}

export type ProviderAllowanceStatus = 'AVAILABLE' | 'EXHAUSTED' | 'EXPIRED' | 'UNKNOWN_UNEXPOSED';
export type AllowanceResetCadence = 'DAILY' | 'MONTHLY' | 'NONE' | 'UNKNOWN';

export interface ProviderAllowanceSnapshot {
  providerCode: string;
  exposedByProviderApi: boolean;
  status: ProviderAllowanceStatus;
  unit: string | null;
  remaining: string | null;
  resetCadence: AllowanceResetCadence;
  resetsAt: string | null;
  expiresAt: string | null;
  observedAt: string;
  uncertaintyNote: string | null;
}

/**
 * Normalizes provider free-allowance / trial-credit telemetry without fabricating missing quotas.
 */
export function evaluateProviderAllowance(input: {
  providerCode: string;
  exposedByProviderApi: boolean;
  unit?: string | null;
  remaining?: bigint | null;
  resetCadence?: AllowanceResetCadence;
  resetsAt?: Date | null;
  expiresAt?: Date | null;
  now?: Date;
}): ProviderAllowanceSnapshot {
  const now = input.now ?? new Date();
  if (!input.exposedByProviderApi || input.remaining === undefined || input.remaining === null) {
    return {
      providerCode: input.providerCode,
      exposedByProviderApi: false,
      status: 'UNKNOWN_UNEXPOSED',
      unit: input.unit ?? null,
      remaining: null,
      resetCadence: input.resetCadence ?? 'UNKNOWN',
      resetsAt: input.resetsAt ? input.resetsAt.toISOString() : null,
      expiresAt: input.expiresAt ? input.expiresAt.toISOString() : null,
      observedAt: now.toISOString(),
      uncertaintyNote: 'Provider API does not expose remaining allowance; do not assume quota is available.',
    };
  }

  let status: ProviderAllowanceStatus = 'AVAILABLE';
  if (input.expiresAt && input.expiresAt.getTime() <= now.getTime()) {
    status = 'EXPIRED';
  } else if (input.remaining <= 0n) {
    status = 'EXHAUSTED';
  }

  return {
    providerCode: input.providerCode,
    exposedByProviderApi: true,
    status,
    unit: input.unit ?? null,
    remaining: input.remaining.toString(),
    resetCadence: input.resetCadence ?? 'UNKNOWN',
    resetsAt: input.resetsAt ? input.resetsAt.toISOString() : null,
    expiresAt: input.expiresAt ? input.expiresAt.toISOString() : null,
    observedAt: now.toISOString(),
    uncertaintyNote: null,
  };
}
