import { AppError } from '../configuration/errors.js';

const ONE_MILLION = 1_000_000n;

/**
 * Pure BigInt integer monetary math (minor unit: 1 Toman = 1n in IRR_TOMAN).
 * Floating-point arithmetic is strictly prohibited in financial calculations.
 */
export function assertPositiveMinor(amount: bigint, fieldName = 'amountMinor'): void {
  if (amount <= 0n) {
    throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} must be a strictly positive integer.`);
  }
}

export function assertNonNegativeMinor(amount: bigint, fieldName = 'amountMinor'): void {
  if (amount < 0n) {
    throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} cannot be negative.`);
  }
}

/**
 * Ceiling integer division for token pricing: ceil((tokens * pricePer1MMinor) / 1_000_000).
 * Ensures platform never loses sub-unit rounding drift while staying 100% integer BigInt.
 */
export function computeTokenCostMinor(params: {
  inputTokens: number;
  outputTokens: number;
  inputPricePer1MMinor: bigint;
  outputPricePer1MMinor: bigint;
  overheadPerReqMinor: bigint;
}): bigint {
  if (!Number.isInteger(params.inputTokens) || params.inputTokens < 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'inputTokens must be a non-negative integer.');
  }
  if (!Number.isInteger(params.outputTokens) || params.outputTokens < 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'outputTokens must be a non-negative integer.');
  }
  assertNonNegativeMinor(params.inputPricePer1MMinor, 'inputPricePer1MMinor');
  assertNonNegativeMinor(params.outputPricePer1MMinor, 'outputPricePer1MMinor');
  assertNonNegativeMinor(params.overheadPerReqMinor, 'overheadPerReqMinor');

  const inputNumerator = BigInt(params.inputTokens) * params.inputPricePer1MMinor;
  const outputNumerator = BigInt(params.outputTokens) * params.outputPricePer1MMinor;
  const totalTokenNumerator = inputNumerator + outputNumerator;

  const tokenCost =
    totalTokenNumerator === 0n
      ? 0n
      : (totalTokenNumerator + ONE_MILLION - 1n) / ONE_MILLION;

  return tokenCost + params.overheadPerReqMinor;
}
