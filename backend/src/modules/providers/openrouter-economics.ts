import crypto from 'node:crypto';
import type { CurrencyUnit } from '../database/types.js';
import { computeTokenCostMinor } from '../ledger/money.js';

export type RoutingPathType =
  | 'DIRECT_PROVIDER_API'
  | 'OPENROUTER_CREDITS'
  | 'OPENROUTER_BYOK';

export type ByokBillingOwner =
  | 'UPSTREAM_PROVIDER_DIRECT'
  | 'OPENROUTER_CREDITS'
  | 'HYBRID_BYOK_UPSTREAM_PLUS_OPENROUTER_FEE';

export type DataPolicyPosture = 'ZDR_ENFORCED' | 'NO_DATA_COLLECTION' | 'STANDARD';

export interface RoutePathCostInput {
  path: RoutingPathType;
  available: boolean;
  /** Provider inference rate in minor units per 1M input tokens (null = UNVERIFIED). */
  inputCostPer1MMinor: bigint | null;
  /** Provider inference rate in minor units per 1M output tokens (null = UNVERIFIED). */
  outputCostPer1MMinor: bigint | null;
  /** OpenRouter BYOK monthly free list-price allowance remaining in same currency minor unit. */
  byokRemainingFreeAllowanceMinor?: bigint | null;
  /** OpenRouter BYOK fee in integer basis points (official default: 500 bps = 5% over allowance). */
  byokFeeBps?: number | null;
  /** Explicit FX conversion / payment overhead in integer basis points (null = UNVERIFIED). */
  fxOverheadBps?: number | null;
  /** Optional operational overhead per request in minor units. */
  operationalOverheadMinor?: bigint;
  /** Reliability score 0..100 (optional measured metric). */
  reliabilityScore?: number | null;
  /** Median latency in milliseconds (optional measured metric). */
  medianLatencyMs?: number | null;
  /** Explicit data policy status — BYOK never implicitly guarantees ZDR! */
  dataPolicy?: DataPolicyPosture;
}

export interface RoutePathEvaluation {
  path: RoutingPathType;
  available: boolean;
  billingOwner: ByokBillingOwner;
  currency: CurrencyUnit;
  inferenceCostMinor: string | null;
  openRouterFeeMinor: string | null;
  fxOverheadMinor: string | null;
  operationalOverheadMinor: string;
  totalRouteCostMinor: string | null;
  customerChargeMinor: string;
  grossMarginMinor: string | null;
  grossMarginBps: number | null;
  costStatus: 'VERIFIED' | 'UNVERIFIED';
  negativeMargin: boolean;
  eligibleForRouting: boolean;
  rejectionReason: string | null;
  reliabilityScore: number | null;
  medianLatencyMs: number | null;
  dataPolicy: DataPolicyPosture;
}

export interface ThreePathComparisonResult {
  sampleInputTokens: number;
  sampleOutputTokens: number;
  customerChargeMinor: string;
  currency: CurrencyUnit;
  paths: RoutePathEvaluation[];
  recommendedPath: RoutingPathType | null;
  recommendationReason: string;
}

function ceilBps(amount: bigint, bps: number): bigint {
  if (amount <= 0n || bps <= 0) return 0n;
  return (amount * BigInt(bps) + 9_999n) / 10_000n;
}

function billingOwnerForPath(path: RoutingPathType): ByokBillingOwner {
  if (path === 'DIRECT_PROVIDER_API') return 'UPSTREAM_PROVIDER_DIRECT';
  if (path === 'OPENROUTER_CREDITS') return 'OPENROUTER_CREDITS';
  return 'HYBRID_BYOK_UPSTREAM_PLUS_OPENROUTER_FEE';
}

/**
 * Pure BigInt comparison across:
 * 1. Direct provider API
 * 2. OpenRouter credits
 * 3. OpenRouter BYOK (tracks monthly free allowance & overage fee bps — never assumes permanently free!)
 *
 * Unknown costs or unknown FX/fees remain strictly UNVERIFIED (null), never coerced to zero.
 * Known negative-margin routes are blocked unless explicitly authorized.
 */
export function compareRoutingPathsEconomics(params: {
  currency: CurrencyUnit;
  sampleInputTokens: number;
  sampleOutputTokens: number;
  customerChargeMinor: bigint;
  candidates: RoutePathCostInput[];
  allowNegativeMargin?: boolean;
  requireZdr?: boolean;
}): ThreePathComparisonResult {
  const allowNegativeMargin = params.allowNegativeMargin === true;
  const requireZdr = params.requireZdr === true;
  const paths: RoutePathEvaluation[] = [];

  for (const c of params.candidates) {
    const opOverhead = c.operationalOverheadMinor ?? 0n;
    const dataPolicy: DataPolicyPosture = c.dataPolicy ?? 'STANDARD';
    const hasInferenceRates = c.inputCostPer1MMinor !== null && c.outputCostPer1MMinor !== null;
    const fxKnown = c.fxOverheadBps !== undefined && c.fxOverheadBps !== null;

    let inferenceCost: bigint | null = null;
    let openRouterFee: bigint | null = null;
    let fxOverhead: bigint | null = null;
    let totalCost: bigint | null = null;
    let grossMargin: bigint | null = null;
    let grossMarginBps: number | null = null;
    let negativeMargin = false;
    let costStatus: 'VERIFIED' | 'UNVERIFIED' = 'UNVERIFIED';

    if (hasInferenceRates) {
      inferenceCost = computeTokenCostMinor({
        inputTokens: params.sampleInputTokens,
        outputTokens: params.sampleOutputTokens,
        inputPricePer1MMinor: c.inputCostPer1MMinor!,
        outputPricePer1MMinor: c.outputCostPer1MMinor!,
        overheadPerReqMinor: 0n,
      });

      if (c.path === 'OPENROUTER_BYOK') {
        const feeKnown = c.byokFeeBps !== undefined && c.byokFeeBps !== null;
        const allowanceKnown =
          c.byokRemainingFreeAllowanceMinor !== undefined && c.byokRemainingFreeAllowanceMinor !== null;
        if (feeKnown && allowanceKnown) {
          const billableOverAllowance =
            inferenceCost > c.byokRemainingFreeAllowanceMinor!
              ? inferenceCost - c.byokRemainingFreeAllowanceMinor!
              : 0n;
          openRouterFee = ceilBps(billableOverAllowance, c.byokFeeBps!);
        } else {
          // Do not assume BYOK is free when allowance or fee policy is unknown
          openRouterFee = null;
        }
      } else {
        // Direct API has no OpenRouter fee; OpenRouter credits already embed platform pricing
        openRouterFee = 0n;
      }

      if (fxKnown && openRouterFee !== null) {
        fxOverhead = ceilBps(inferenceCost + openRouterFee, c.fxOverheadBps!);
        totalCost = inferenceCost + openRouterFee + fxOverhead + opOverhead;
        grossMargin = params.customerChargeMinor - totalCost;
        grossMarginBps =
          params.customerChargeMinor > 0n
            ? Number((grossMargin * 10_000n) / params.customerChargeMinor)
            : grossMargin < 0n
              ? -10_000
              : 0;
        negativeMargin = grossMargin < 0n;
        costStatus = 'VERIFIED';
      }
    }

    let eligible = true;
    let rejectionReason: string | null = null;
    if (!c.available) {
      eligible = false;
      rejectionReason = 'route_unavailable';
    } else if (requireZdr && dataPolicy !== 'ZDR_ENFORCED') {
      eligible = false;
      rejectionReason = 'zdr_policy_not_satisfied';
    } else if (costStatus !== 'VERIFIED') {
      eligible = false;
      rejectionReason = 'cost_or_fee_unverified';
    } else if (negativeMargin && !allowNegativeMargin) {
      eligible = false;
      rejectionReason = 'negative_margin_blocked';
    }

    paths.push({
      path: c.path,
      available: c.available,
      billingOwner: billingOwnerForPath(c.path),
      currency: params.currency,
      inferenceCostMinor: inferenceCost !== null ? inferenceCost.toString() : null,
      openRouterFeeMinor: openRouterFee !== null ? openRouterFee.toString() : null,
      fxOverheadMinor: fxOverhead !== null ? fxOverhead.toString() : null,
      operationalOverheadMinor: opOverhead.toString(),
      totalRouteCostMinor: totalCost !== null ? totalCost.toString() : null,
      customerChargeMinor: params.customerChargeMinor.toString(),
      grossMarginMinor: grossMargin !== null ? grossMargin.toString() : null,
      grossMarginBps,
      costStatus,
      negativeMargin,
      eligibleForRouting: eligible,
      rejectionReason,
      reliabilityScore: c.reliabilityScore ?? null,
      medianLatencyMs: c.medianLatencyMs ?? null,
      dataPolicy,
    });
  }

  const eligiblePaths = paths.filter((p) => p.eligibleForRouting && p.grossMarginMinor !== null);
  eligiblePaths.sort((a, b) => {
    const marginDiff = BigInt(b.grossMarginMinor!) - BigInt(a.grossMarginMinor!);
    if (marginDiff !== 0n) return marginDiff > 0n ? 1 : -1;
    const relA = a.reliabilityScore ?? 0;
    const relB = b.reliabilityScore ?? 0;
    if (relB !== relA) return relB - relA;
    const latA = a.medianLatencyMs ?? Number.MAX_SAFE_INTEGER;
    const latB = b.medianLatencyMs ?? Number.MAX_SAFE_INTEGER;
    return latA - latB;
  });

  const best = eligiblePaths[0] ?? null;
  return {
    sampleInputTokens: params.sampleInputTokens,
    sampleOutputTokens: params.sampleOutputTokens,
    customerChargeMinor: params.customerChargeMinor.toString(),
    currency: params.currency,
    paths,
    recommendedPath: best ? best.path : null,
    recommendationReason: best
      ? `Selected ${best.path} with highest verified gross margin (${best.grossMarginMinor} minor units, ${best.grossMarginBps} bps).`
      : 'No eligible route satisfied availability, policy, cost-verification, and non-negative margin requirements.',
  };
}

export interface RoutingModeMetrics {
  mode: 'AIINALL_SMART_ROUTER_SPECIFIC' | 'OPENROUTER_AUTO_ROUTER';
  sampleCount: number;
  avgCostMinor: bigint | null;
  avgQualityScore: number | null;
  avgLatencyMs: number | null;
  reliabilityPct: number | null;
  avgTotalTokens: number | null;
  taskSuccessRatePct: number | null;
}

export interface AutoVsSpecificComparison {
  winner: 'AIINALL_SMART_ROUTER_SPECIFIC' | 'OPENROUTER_AUTO_ROUTER' | 'INSUFFICIENT_DATA';
  allowOpenRouterAuto: boolean;
  reason: string;
  specificScore: number | null;
  autoScore: number | null;
  aiinallPolicyAuthoritative: true;
}

/**
 * Evaluates AIinALL Smart Router (specific model) vs OpenRouter Auto Router using measured evidence.
 * Never assumes OpenRouter Auto is cheaper or better without measured samples.
 */
export function evaluateAutoVsSpecificRouting(params: {
  specific: RoutingModeMetrics;
  auto: RoutingModeMetrics;
  autoRouterPolicyEnabled: boolean;
}): AutoVsSpecificComparison {
  if (
    params.specific.sampleCount < 5 ||
    params.auto.sampleCount < 5 ||
    params.specific.avgCostMinor === null ||
    params.auto.avgCostMinor === null
  ) {
    return {
      winner: 'INSUFFICIENT_DATA',
      allowOpenRouterAuto: false,
      reason:
        'At least 5 measured requests per mode with verified cost data are required before enabling OpenRouter Auto Router over AIinALL Smart Router.',
      specificScore: null,
      autoScore: null,
      aiinallPolicyAuthoritative: true,
    };
  }

  if (!params.autoRouterPolicyEnabled) {
    return {
      winner: 'AIINALL_SMART_ROUTER_SPECIFIC',
      allowOpenRouterAuto: false,
      reason: 'OpenRouter Auto Router is disabled by AIinALL routing policy.',
      specificScore: null,
      autoScore: null,
      aiinallPolicyAuthoritative: true,
    };
  }

  const scoreMode = (m: RoutingModeMetrics, otherCost: bigint): number => {
    const costScore =
      otherCost > 0n && m.avgCostMinor !== null
        ? Math.max(0, Math.min(100, Number((otherCost * 50n) / (m.avgCostMinor > 0n ? m.avgCostMinor : 1n))))
        : 50;
    const quality = m.avgQualityScore ?? 50;
    const reliability = m.reliabilityPct ?? 50;
    const success = m.taskSuccessRatePct ?? 50;
    const latency = m.avgLatencyMs !== null ? Math.max(0, 100 - m.avgLatencyMs / 100) : 50;
    return Math.round((costScore * 0.25 + quality * 0.25 + reliability * 0.2 + success * 0.2 + latency * 0.1) * 100) / 100;
  };

  const specificScore = scoreMode(params.specific, params.auto.avgCostMinor);
  const autoScore = scoreMode(params.auto, params.specific.avgCostMinor);
  const autoWins = autoScore > specificScore;

  return {
    winner: autoWins ? 'OPENROUTER_AUTO_ROUTER' : 'AIINALL_SMART_ROUTER_SPECIFIC',
    allowOpenRouterAuto: autoWins,
    reason: autoWins
      ? `OpenRouter Auto Router outperformed specific routing (${autoScore} vs ${specificScore}) across measured cost, quality, reliability, success rate, and latency.`
      : `AIinALL Smart Router specific selection retained (${specificScore} vs ${autoScore}).`,
    specificScore,
    autoScore,
    aiinallPolicyAuthoritative: true,
  };
}

/**
 * Encrypts a BYOK upstream provider key at rest using AES-256-GCM.
 * Returns a versioned ciphertext envelope (`v1:<iv>:<tag>:<ciphertext>`).
 */
export function encryptByokSecret(plaintext: string, encryptionSecret: string): string {
  if (!plaintext.trim()) {
    throw new Error('BYOK secret plaintext cannot be empty.');
  }
  if (encryptionSecret.length < 16) {
    throw new Error('BYOK encryption secret must be at least 16 characters.');
  }
  const key = crypto.createHash('sha256').update(encryptionSecret).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext.trim(), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts a versioned AES-256-GCM BYOK envelope strictly server-side.
 */
export function decryptByokSecret(envelope: string, encryptionSecret: string): string {
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid BYOK encrypted secret envelope.');
  }
  const key = crypto.createHash('sha256').update(encryptionSecret).digest();
  const iv = Buffer.from(parts[1]!, 'base64');
  const tag = Buffer.from(parts[2]!, 'base64');
  const ciphertext = Buffer.from(parts[3]!, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
