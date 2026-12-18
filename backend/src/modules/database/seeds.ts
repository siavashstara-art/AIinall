export const ROLE_CODES = {
  USER: 'USER',
  DEVELOPER: 'DEVELOPER',
  OPERATOR: 'OPERATOR',
  ADMIN: 'ADMIN',
} as const;

export const PERMISSION_CODES = {
  WALLET_READ: 'wallet:read',
  WALLET_DEBIT: 'wallet:debit',
  WALLET_CREDIT: 'wallet:credit',
  WALLET_RECONCILE: 'wallet:reconcile',
  API_KEYS_MANAGE: 'api_keys:manage',
  USAGE_READ: 'usage:read',
  MODELS_READ: 'models:read',
  MODELS_MANAGE: 'models:manage',
  ADMIN_AUDIT_READ: 'admin:audit:read',
  ADMIN_USERS_READ: 'admin:users:read',
  ADMIN_RECONCILE: 'admin:reconcile',
  ADMIN_VOICE_MANAGE: 'admin:voice:manage',
  ADMIN_MEDIA_MANAGE: 'admin:media:manage',
  ADMIN_CODE_STUDIO_MANAGE: 'admin:code_studio:manage',
} as const;

export const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  [ROLE_CODES.USER]: [
    PERMISSION_CODES.WALLET_READ,
    PERMISSION_CODES.WALLET_DEBIT,
    PERMISSION_CODES.USAGE_READ,
    PERMISSION_CODES.MODELS_READ,
  ],
  [ROLE_CODES.DEVELOPER]: [
    PERMISSION_CODES.WALLET_READ,
    PERMISSION_CODES.WALLET_DEBIT,
    PERMISSION_CODES.API_KEYS_MANAGE,
    PERMISSION_CODES.USAGE_READ,
    PERMISSION_CODES.MODELS_READ,
  ],
  [ROLE_CODES.OPERATOR]: [
    PERMISSION_CODES.WALLET_READ,
    PERMISSION_CODES.WALLET_RECONCILE,
    PERMISSION_CODES.USAGE_READ,
    PERMISSION_CODES.MODELS_READ,
    PERMISSION_CODES.ADMIN_AUDIT_READ,
    PERMISSION_CODES.ADMIN_RECONCILE,
  ],
  [ROLE_CODES.ADMIN]: Object.values(PERMISSION_CODES),
};

export const DEFAULT_MODEL_SEEDS = [
  {
    code: 'tavana-fast-lite',
    displayName: 'TAVANA Fast Lite',
    routingProfile: 'ECONOMY' as const,
    contextWindow: 128000,
    supportsVision: true,
    supportsStreaming: true,
    inputPricePer1MMinor: 12_000n,
    outputPricePer1MMinor: 42_000n,
    overheadPerReqMinor: 5n,
  },
  {
    code: 'tavana-balanced-core',
    displayName: 'TAVANA Balanced Core',
    routingProfile: 'BALANCED' as const,
    contextWindow: 256000,
    supportsVision: true,
    supportsStreaming: true,
    inputPricePer1MMinor: 38_000n,
    outputPricePer1MMinor: 128_000n,
    overheadPerReqMinor: 10n,
  },
  {
    code: 'tavana-quality-pro',
    displayName: 'TAVANA Quality Pro',
    routingProfile: 'QUALITY' as const,
    contextWindow: 256000,
    supportsVision: true,
    supportsStreaming: true,
    inputPricePer1MMinor: 96_000n,
    outputPricePer1MMinor: 310_000n,
    overheadPerReqMinor: 20n,
  },
];

/**
 * Initial commercial proposals for voice entitlements (all admin-configurable at runtime).
 */
export const DEFAULT_VOICE_MODEL_SEEDS = [
  {
    code: 'tavana-voice-economy',
    displayName: 'TAVANA Voice Economy',
    qualityTier: 'ECONOMY' as const,
    providerCode: 'voice-upstream-unconfigured',
    upstreamModelId: 'voice-economy-v1',
    isEnabled: true,
  },
  {
    code: 'tavana-voice-standard',
    displayName: 'TAVANA Voice Standard',
    qualityTier: 'STANDARD' as const,
    providerCode: 'voice-upstream-unconfigured',
    upstreamModelId: 'voice-standard-v1',
    isEnabled: true,
  },
  {
    code: 'tavana-voice-hd',
    displayName: 'TAVANA Voice Studio HD',
    qualityTier: 'HIGH' as const,
    providerCode: 'voice-upstream-unconfigured',
    upstreamModelId: 'voice-hd-v1',
    isEnabled: true,
  },
];

export const DEFAULT_VOICE_TIER_POLICIES = [
  {
    tierCode: 'FREE' as const,
    displayName: 'Free',
    includedSeconds: 15 * 60, // Proposed initial configurable free allowance (15 min / 24h)
    rollingWindowHours: 24,
    maxSessionSeconds: 5 * 60, // 5 minutes max per session
    overagePricePerMinuteMinor: 1_500n, // IRR_TOMAN per paid overage minute
    allowPaidOverage: true,
    allowedVoiceModelCodes: ['tavana-voice-economy'],
  },
  {
    tierCode: 'BASIC_GO' as const,
    displayName: 'Basic / Go',
    includedSeconds: 180 * 60, // Proposed initial allowance: 180 min / rolling 24h
    rollingWindowHours: 24,
    maxSessionSeconds: 30 * 60, // 30 minutes max per session
    overagePricePerMinuteMinor: 1_200n,
    allowPaidOverage: true,
    allowedVoiceModelCodes: ['tavana-voice-economy', 'tavana-voice-standard'],
  },
  {
    tierCode: 'PLUS' as const,
    displayName: 'Plus',
    includedSeconds: 180 * 60, // Proposed initial allowance: 180 min / rolling 24h
    rollingWindowHours: 24,
    maxSessionSeconds: 60 * 60, // 60 minutes max per session
    overagePricePerMinuteMinor: 1_000n,
    allowPaidOverage: true,
    allowedVoiceModelCodes: [
      'tavana-voice-economy',
      'tavana-voice-standard',
      'tavana-voice-hd',
    ],
  },
  {
    tierCode: 'PRO' as const,
    displayName: 'Pro',
    includedSeconds: 900 * 60, // Proposed initial allowance: 900 min / rolling 24h
    rollingWindowHours: 24,
    maxSessionSeconds: 120 * 60, // 120 minutes max per session
    overagePricePerMinuteMinor: 800n,
    allowPaidOverage: true,
    allowedVoiceModelCodes: [
      'tavana-voice-economy',
      'tavana-voice-standard',
      'tavana-voice-hd',
    ],
  },
];

/**
 * Initial commercial proposals for independent image & video generation entitlements.
 * All limits, enablement flags, reset periods (independent from voice windows), and
 * paid wallet overage prices are persisted in PostgreSQL and configurable by administrators.
 */
export const DEFAULT_MEDIA_TIER_POLICIES = [
  {
    tierCode: 'FREE' as const,
    imageEnabled: false,
    imageQuotaLimit: 0,
    imageResetPeriodHours: 720, // 30-day default cycle, independently configurable
    imageOveragePriceMinor: 8_000n,
    imageAllowPaidOverage: false,
    videoEnabled: false,
    videoQuotaLimit: 0,
    videoResetPeriodHours: 720,
    videoOveragePriceMinor: 35_000n,
    videoAllowPaidOverage: false,
  },
  {
    tierCode: 'BASIC_GO' as const,
    imageEnabled: false,
    imageQuotaLimit: 0,
    imageResetPeriodHours: 720,
    imageOveragePriceMinor: 7_000n,
    imageAllowPaidOverage: false,
    videoEnabled: false,
    videoQuotaLimit: 0,
    videoResetPeriodHours: 720,
    videoOveragePriceMinor: 30_000n,
    videoAllowPaidOverage: false,
  },
  {
    tierCode: 'PLUS' as const,
    imageEnabled: true,
    imageQuotaLimit: 8, // Proposed initial PLUS image entitlement
    imageResetPeriodHours: 720,
    imageOveragePriceMinor: 6_000n,
    imageAllowPaidOverage: true,
    videoEnabled: true,
    videoQuotaLimit: 3, // Proposed initial PLUS video entitlement
    videoResetPeriodHours: 720,
    videoOveragePriceMinor: 25_000n,
    videoAllowPaidOverage: true,
  },
  {
    tierCode: 'PRO' as const,
    imageEnabled: true,
    imageQuotaLimit: 12, // Proposed initial PRO image entitlement
    imageResetPeriodHours: 720,
    imageOveragePriceMinor: 5_000n,
    imageAllowPaidOverage: true,
    videoEnabled: true,
    videoQuotaLimit: 8, // Proposed initial PRO video entitlement
    videoResetPeriodHours: 720,
    videoOveragePriceMinor: 20_000n,
    videoAllowPaidOverage: true,
  },
];

/**
 * Initial configurable policies for AIinALL Code Studio across subscription tiers.
 * FREE & BASIC_GO are disabled by default; PLUS & PRO have distinct capacities and priority.
 * Administrators can adjust all quotas and limits at runtime without code changes.
 */
export const DEFAULT_CODE_STUDIO_TIER_POLICIES = [
  {
    tierCode: 'FREE' as const,
    enabled: false,
    maxWorkspaces: 0,
    maxRepoSizeMb: 0,
    maxSessionsPerDay: 0,
    maxSandboxRunsPerDay: 0,
    maxRunTimeoutSec: 15,
    maxParallelTasks: 1,
    priorityWeight: 10,
    webResearchEnabled: false,
    githubEnabled: false,
    allowedModelCodes: [] as string[],
  },
  {
    tierCode: 'BASIC_GO' as const,
    enabled: false,
    maxWorkspaces: 0,
    maxRepoSizeMb: 0,
    maxSessionsPerDay: 0,
    maxSandboxRunsPerDay: 0,
    maxRunTimeoutSec: 20,
    maxParallelTasks: 1,
    priorityWeight: 20,
    webResearchEnabled: false,
    githubEnabled: false,
    allowedModelCodes: [] as string[],
  },
  {
    tierCode: 'PLUS' as const,
    enabled: true,
    maxWorkspaces: 5,
    maxRepoSizeMb: 50,
    maxSessionsPerDay: 25,
    maxSandboxRunsPerDay: 40,
    maxRunTimeoutSec: 30,
    maxParallelTasks: 1,
    priorityWeight: 50,
    webResearchEnabled: true,
    githubEnabled: true,
    allowedModelCodes: ['tavana-fast-lite', 'tavana-balanced-core'],
  },
  {
    tierCode: 'PRO' as const,
    enabled: true,
    maxWorkspaces: 25,
    maxRepoSizeMb: 250,
    maxSessionsPerDay: 120,
    maxSandboxRunsPerDay: 250,
    maxRunTimeoutSec: 90,
    maxParallelTasks: 4,
    priorityWeight: 100,
    webResearchEnabled: true,
    githubEnabled: true,
    allowedModelCodes: ['tavana-fast-lite', 'tavana-balanced-core', 'tavana-quality-pro'],
  },
];


