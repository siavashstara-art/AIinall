export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INSUFFICIENT_FUNDS'
  | 'SPEND_CAP_EXCEEDED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'INVALID_STATE_TRANSITION'
  | 'DUPLICATE_SETTLEMENT'
  | 'DUPLICATE_RELEASE'
  | 'UNRESOLVED_RECONCILIATION'
  | 'LEDGER_IMBALANCE'
  | 'CURRENCY_MISMATCH'
  | 'PROVIDER_NOT_CONNECTED'
  | 'PROVIDER_NOT_APPROVED'
  | 'VOICE_QUOTA_EXCEEDED'
  | 'MEDIA_QUOTA_EXCEEDED'
  | 'MEDIA_GENERATION_DISABLED'
  | 'MODEL_NOT_ALLOWED_FOR_TIER'
  | 'SESSION_DURATION_EXCEEDED'
  | 'CODE_STUDIO_TIER_REQUIRED'
  | 'CODE_STUDIO_QUOTA_EXCEEDED'
  | 'COMMAND_NOT_ALLOWED'
  | 'PATH_OUTSIDE_WORKSPACE'
  | 'GITHUB_NOT_CONNECTED'
  | 'SEARCH_SERVICE_NOT_CONNECTED'
  | 'UPSTREAM_UNAVAILABLE'
  | 'UPSTREAM_AUTH_ERROR'
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_SERVER_ERROR'
  | 'UPSTREAM_NETWORK_ERROR'
  | 'UPSTREAM_BAD_REQUEST'
  | 'FALLBACK_NOT_CONFIGURED'
  | 'DURATION_EXCEEDS_TIER_LIMIT'
  | 'CAMPAIGN_QUOTA_EXHAUSTED'
  | 'WATERMARK_REMOVAL_NOT_PERMITTED'
  | 'EXPLICIT_CONFIRMATION_REQUIRED'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}
