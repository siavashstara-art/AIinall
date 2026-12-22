export type CurrencyUnit = 'IRR_TOMAN';
export type RoutingProfile = 'ECONOMY' | 'BALANCED' | 'QUALITY';
export type ApiKeyStatus = 'ACTIVE' | 'PAUSED' | 'REVOKED';
export type ProviderHealthStatus = 'UNCONFIGURED' | 'HEALTHY' | 'DEGRADED' | 'DOWN';
export type LedgerAccountType =
  | 'USER_AVAILABLE'
  | 'USER_RESERVED'
  | 'PLATFORM_REVENUE'
  | 'PLATFORM_TOPUP_CLEARING'
  | 'PLATFORM_ADJUSTMENT';
export type LedgerTransactionType =
  | 'TOPUP'
  | 'RESERVE_HOLD'
  | 'SETTLE_CHARGE'
  | 'RELEASE_HOLD'
  | 'RECONCILIATION_ADJUSTMENT';
export type LedgerEntryDirection = 'DEBIT' | 'CREDIT';
export type RequestChannel =
  | 'CHAT'
  | 'COMPARE'
  | 'DEVELOPER_API'
  | 'VOICE'
  | 'IMAGE_GEN'
  | 'VIDEO_GEN'
  | 'CODE_STUDIO'
  | 'MARKETING_AGENT'
  | 'TELEGRAM';
export type CodeStudioWorkspaceSource = 'LOCAL' | 'GITHUB';
export type CodeStudioRunType =
  | 'AGENT_ANALYSIS'
  | 'TECH_RESEARCH'
  | 'SANDBOX_BUILD'
  | 'SANDBOX_TEST'
  | 'SANDBOX_LINT'
  | 'SANDBOX_CMD';
export type CodeStudioRunStatus = 'SUCCEEDED' | 'FAILED' | 'BLOCKED' | 'TIMED_OUT';
export type SubscriptionTierCode = 'FREE' | 'BASIC_GO' | 'PLUS' | 'PRO';
export type VoiceQualityTier = 'ECONOMY' | 'STANDARD' | 'HIGH';
export type VoiceSessionStatus =
  | 'RESERVED'
  | 'ACTIVE'
  | 'SETTLED'
  | 'INTERRUPTED_SETTLED'
  | 'RELEASED'
  | 'EXPIRED';
export type MediaGenerationType = 'IMAGE' | 'VIDEO';
export type MediaGenerationStatus =
  | 'RESERVED'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'INTERRUPTED_PENDING_RECONCILIATION'
  | 'RECONCILED_CONSUMED'
  | 'RECONCILED_RELEASED'
  | 'EXPIRED';
export type RequestLifecycleState =
  | 'CREATED'
  | 'VALIDATED'
  | 'COST_ESTIMATED'
  | 'FUNDS_RESERVED'
  | 'PROVIDER_SUBMITTED'
  | 'STREAMING'
  | 'COMPLETED'
  | 'SETTLED'
  | 'FAILED'
  | 'RELEASED'
  | 'UNKNOWN_REQUIRES_RECONCILIATION';
export type MeteringStatus = 'EXACT' | 'ESTIMATED' | 'RECONCILED';
export type IdempotencyStatus = 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
export type AuditOutcome = 'SUCCESS' | 'DENIED' | 'FAILURE';
export type RequestAttemptOutcome =
  | 'IN_FLIGHT'
  | 'SUCCESS'
  | 'FAILED'
  | 'UNCERTAIN'
  | 'ABORTED';

export interface ModelRouteEntity {
  id: string;
  modelId: string;
  providerCode: string;
  upstreamModelId: string;
  priority: number;
  enabled: boolean;
  providerInputCost: bigint | null;
  providerOutputCost: bigint | null;
  providerCostCurrency: string | null;
  lastVerifiedAt: Date | null;
  lastVerifiedStatus: string | null;
  visibleToCustomers: boolean;
  executable: boolean;
  commerciallyApprovedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RequestAttemptEntity {
  id: string;
  requestRecordId: string;
  attemptNumber: number;
  providerCode: string;
  upstreamModelId: string;
  startedAt: Date;
  completedAt: Date | null;
  outcome: RequestAttemptOutcome;
  providerRequestId: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  providerCostMinor: bigint | null;
  providerCostCurrency: string | null;
  errorCode: string | null;
  httpStatus: number | null;
  latencyMs: number | null;
}

export type ModelHubCategory =
  | 'CHAT_REASONING'
  | 'IMAGE_GENERATION'
  | 'VIDEO_GENERATION'
  | 'MUSIC_AUDIO'
  | 'CODE_STUDIO'
  | 'SPECIALIZED';

export type ModelConnectionStatus =
  | 'CONNECTED'
  | 'IN_SETUP'
  | 'REQUIRES_KEY'
  | 'UNAVAILABLE';

export type MarketingAssetType =
  | 'REEL'
  | 'STORY'
  | 'IMAGE_POST'
  | 'VIDEO_AD'
  | 'VOICEOVER';

export type MarketingAssetStatus =
  | 'DRAFT'
  | 'RESERVED'
  | 'GENERATING'
  | 'READY'
  | 'FAILED'
  | 'RECONCILED';

export type WatermarkPlacement =
  | 'BOTTOM_RIGHT'
  | 'BOTTOM_LEFT'
  | 'TOP_RIGHT'
  | 'TOP_LEFT'
  | 'CENTER';

export type WatermarkStyle =
  | 'TEXT_ONLY'
  | 'LOGO_ONLY'
  | 'COMBINED';

export type MarketingCampaignStatus =
  | 'ACTIVE'
  | 'ARCHIVED'
  | 'COMPLETED';

export type RoutingStrategy =
  | 'COST_AWARE'
  | 'QUALITY_AWARE'
  | 'AVAILABILITY_AWARE'
  | 'CAPABILITY_BASED';

export type SystemConfigCategory =
  | 'BRANDING'
  | 'LOCALIZATION'
  | 'FEATURE_FLAGS'
  | 'SUBSCRIPTIONS'
  | 'PRICING'
  | 'ROUTING'
  | 'MAINTENANCE'
  | 'NOTIFICATIONS'
  | 'OPERATIONS'
  | 'SECURITY';

export interface UserEntity {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string;
  locale: string;
  isActive: boolean;
  emailVerifiedAt: Date | null;
  suspendedReason?: string | null;
  suspendedAt?: Date | null;
  restrictionsJson?: Record<string, unknown> | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SessionEntity {
  id: string;
  userId: string;
  tokenHash: string;
  userAgent: string | null;
  ipAddress: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface RoleEntity {
  id: string;
  code: string;
  name: string;
  description: string | null;
  createdAt: Date;
}

export interface PermissionEntity {
  id: string;
  code: string;
  description: string | null;
  createdAt: Date;
}

export interface ApiKeyEntity {
  id: string;
  userId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  status: ApiKeyStatus;
  rateLimitRpm: number;
  spendCapMinor: bigint;
  spentMinor: bigint;
  currency: CurrencyUnit;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProviderEntity {
  id: string;
  code: string;
  displayName: string;
  baseUrl: string | null;
  isEnabled: boolean;
  healthStatus: ProviderHealthStatus;
  lastHealthCheckAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ModelEntity {
  id: string;
  code: string;
  displayName: string;
  routingProfile: RoutingProfile;
  contextWindow: number;
  supportsVision: boolean;
  supportsStreaming: boolean;
  isActive: boolean;
  hubCategory?: ModelHubCategory;
  providerName?: string;
  connectionStatus?: ModelConnectionStatus;
  capabilities?: string[];
  limitations?: string[];
  pointsCost?: number;
  termsOfUse?: string;
  directTestSupported?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProviderModelEntity {
  id: string;
  providerId: string;
  modelId: string;
  upstreamModelId: string;
  priority: number;
  isEnabled: boolean;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PricingVersionEntity {
  id: string;
  modelId: string;
  version: number;
  currency: CurrencyUnit;
  inputPricePer1MMinor: bigint;
  outputPricePer1MMinor: bigint;
  overheadPerReqMinor: bigint;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  isActive: boolean;
  createdAt: Date;
}

export interface WalletEntity {
  id: string;
  userId: string;
  currency: CurrencyUnit;
  availableMinor: bigint;
  reservedMinor: bigint;
  monthlySpendCapMinor: bigint | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface LedgerAccountEntity {
  id: string;
  walletId: string | null;
  code: string;
  accountType: LedgerAccountType;
  currency: CurrencyUnit;
  createdAt: Date;
}

export interface LedgerTransactionEntity {
  id: string;
  idempotencyKey: string;
  transactionType: LedgerTransactionType;
  currency: CurrencyUnit;
  referenceType: string;
  referenceId: string;
  reason: string;
  requestRecordId: string | null;
  createdByUserId: string | null;
  createdAt: Date;
}

export interface LedgerEntryEntity {
  id: string;
  transactionId: string;
  accountId: string;
  direction: LedgerEntryDirection;
  amountMinor: bigint;
  currency: CurrencyUnit;
  createdAt: Date;
}

export interface RequestRecordEntity {
  id: string;
  userId: string;
  walletId: string;
  apiKeyId: string | null;
  modelId: string | null;
  pricingVersionId: string | null;
  idempotencyKey: string;
  correlationId: string;
  channel: RequestChannel;
  state: RequestLifecycleState;
  currency: CurrencyUnit;
  estimatedCostMinor: bigint;
  reservedAmountMinor: bigint;
  settledAmountMinor: bigint | null;
  releasedAmountMinor: bigint | null;
  providerRequestId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  reconciledAt: Date | null;
  reconciledByUserId: string | null;
  reconciliationNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface UsageRecordEntity {
  id: string;
  requestRecordId: string;
  userId: string;
  apiKeyId: string | null;
  modelId: string;
  pricingVersionId: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  ttftMs: number | null;
  totalLatencyMs: number | null;
  meteringStatus: MeteringStatus;
  currency: CurrencyUnit;
  billedAmountMinor: bigint;
  createdAt: Date;
}

export interface IdempotencyRecordEntity {
  id: string;
  key: string;
  scope: string;
  userId: string | null;
  requestHash: string;
  status: IdempotencyStatus;
  responseStatusCode: number | null;
  responseBody: unknown;
  lockedUntil: Date | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuditLogEntity {
  id: string;
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  correlationId: string;
  ipAddress: string | null;
  userAgent: string | null;
  outcome: AuditOutcome;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

export interface VoiceTierPolicyEntity {
  id: string;
  tierCode: SubscriptionTierCode;
  displayName: string;
  includedSeconds: number;
  rollingWindowHours: number;
  maxSessionSeconds: number;
  overagePricePerMinuteMinor: bigint;
  currency: CurrencyUnit;
  allowPaidOverage: boolean;
  allowedVoiceModelCodes: string[];
  updatedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface VoiceModelConfigEntity {
  id: string;
  code: string;
  displayName: string;
  qualityTier: VoiceQualityTier;
  providerCode: string;
  upstreamModelId: string;
  isEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserSubscriptionEntity {
  id: string;
  userId: string;
  tierCode: SubscriptionTierCode;
  effectiveFrom: Date;
  updatedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface VoiceUsageRecordEntity {
  id: string;
  userId: string;
  idempotencyKey: string;
  settlementIdempotencyKey: string | null;
  tierCodeAtReservation: SubscriptionTierCode;
  voiceModelCode: string;
  status: VoiceSessionStatus;
  reservedIncludedSeconds: number;
  reservedOverageSeconds: number;
  consumedIncludedSeconds: number;
  consumedOverageSeconds: number;
  overagePricePerMinuteMinor: bigint;
  billedOverageMinor: bigint;
  providerSessionId: string | null;
  providerAudioInputSeconds: number;
  providerAudioOutputSeconds: number;
  providerCostMinor: bigint;
  currency: CurrencyUnit;
  requestRecordId: string | null;
  startedAt: Date;
  reservationExpiresAt: Date;
  windowExpiresAt: Date;
  endedAt: Date | null;
  settledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MediaTierPolicyEntity {
  id: string;
  tierCode: SubscriptionTierCode;
  imageEnabled: boolean;
  imageQuotaLimit: number;
  imageResetPeriodHours: number;
  imageOveragePriceMinor: bigint;
  imageAllowPaidOverage: boolean;
  videoEnabled: boolean;
  videoQuotaLimit: number;
  videoResetPeriodHours: number;
  videoOveragePriceMinor: bigint;
  videoAllowPaidOverage: boolean;
  currency: CurrencyUnit;
  updatedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MediaGenerationRecordEntity {
  id: string;
  userId: string;
  requestRecordId: string | null;
  mediaType: MediaGenerationType;
  tierCodeAtReservation: SubscriptionTierCode;
  providerCode: string;
  modelCode: string;
  status: MediaGenerationStatus;
  isPaidOverage: boolean;
  reservedQuotaUnits: number;
  consumedQuotaUnits: number;
  reservedOverageMinor: bigint;
  billedOverageMinor: bigint;
  providerJobId: string | null;
  providerCostMinor: bigint;
  currency: CurrencyUnit;
  reservationIdempotencyKey: string;
  settlementIdempotencyKey: string | null;
  reservationExpiresAt: Date;
  windowExpiresAt: Date;
  startedAt: Date;
  completedAt: Date | null;
  reconciledAt: Date | null;
  reconciledByUserId: string | null;
  failureReason: string | null;
  reconciliationNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubscriptionEntitlementSnapshotEntity {
  id: string;
  userId: string;
  previousTierCode: SubscriptionTierCode | null;
  tierCode: SubscriptionTierCode;
  reason: string;
  purchaseAmountMinor: bigint;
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
  actorUserId: string | null;
  effectiveFrom: Date;
  createdAt: Date;
}

export interface CodeStudioTierPolicyEntity {
  id: string;
  tierCode: SubscriptionTierCode;
  enabled: boolean;
  maxWorkspaces: number;
  maxRepoSizeMb: number;
  maxSessionsPerDay: number;
  maxSandboxRunsPerDay: number;
  maxRunTimeoutSec: number;
  maxParallelTasks: number;
  priorityWeight: number;
  webResearchEnabled: boolean;
  githubEnabled: boolean;
  allowedModelCodes: string[];
  updatedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CodeStudioWorkspaceMemory {
  technologies: string[];
  decisions: Array<{ id: string; title: string; detail: string; createdAt: string }>;
  activeTasks: Array<{ id: string; title: string; status: 'OPEN' | 'IN_PROGRESS' | 'DONE'; updatedAt: string }>;
  errorHistory: Array<{ id: string; errorSummary: string; rootCause: string; attemptedFix: string; resolved: boolean; timestamp: string }>;
  changeHistory: Array<{
    id: string;
    summary: string;
    files: Array<{ path: string; previousContent: string | null; newContent: string }>;
    appliedAt: string;
    rolledBackAt?: string | null;
  }>;
  testHistory: Array<{
    id: string;
    command: string;
    exitCode: number;
    passed: boolean;
    durationMs: number;
    summary: string;
    executedAt: string;
  }>;
}

export interface CodeStudioWorkspaceEntity {
  id: string;
  userId: string;
  name: string;
  description: string;
  primaryLanguage: string;
  sourceType: CodeStudioWorkspaceSource;
  githubOwner: string | null;
  githubRepo: string | null;
  githubBaseBranch: string | null;
  githubWorkingBranch: string | null;
  memoryJson: CodeStudioWorkspaceMemory;
  createdAt: Date;
  updatedAt: Date;
}

export interface CodeStudioRunRecordEntity {
  id: string;
  userId: string;
  workspaceId: string;
  runType: CodeStudioRunType;
  status: CodeStudioRunStatus;
  command: string | null;
  exitCode: number | null;
  durationMs: number;
  modelCode: string | null;
  providerCode: string | null;
  inputTokens: number;
  outputTokens: number;
  billedMinor: bigint;
  currency: CurrencyUnit;
  requestRecordId: string | null;
  summary: string;
  createdAt: Date;
}

export interface MarketingTierPolicyEntity {
  id: string;
  tierCode: SubscriptionTierCode;
  displayName: string;
  includedCampaigns: number;
  includedReels: number;
  includedStories: number;
  includedImages: number;
  includedVideoAds: number;
  includedVideoMinutes: number;
  maxSingleVideoDurationSec: number;
  includedVoiceoverOps: number;
  allowPaidOverage: boolean;
  pointsPerImage: number;
  pointsPerStory: number;
  pointsPerReel: number;
  pointsPerVideoMinute: number;
  pricePerPointMinor: bigint;
  currency: CurrencyUnit;
  watermarkRemovalAllowed: boolean;
  updatedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserWatermarkPreferenceEntity {
  id: string;
  userId: string;
  enabled: boolean;
  text: string;
  placement: WatermarkPlacement;
  style: WatermarkStyle;
  opacityPercent: number;
  scalePercent: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface MarketingCampaignScenarioScene {
  sceneNumber: number;
  durationSec: number;
  visualPrompt: string;
  voiceoverText: string;
  cameraMovement?: string;
  soundEffect?: string;
}

export interface MarketingCampaignScenario {
  id: string;
  title: string;
  concept: string;
  goal: string;
  targetFormat: MarketingAssetType;
  scenes: MarketingCampaignScenarioScene[];
  voiceoverFullScript: string;
  caption: string;
  hashtags: string[];
  cta: string;
  estimatedPoints: number;
}

export interface MarketingCampaignEntity {
  id: string;
  userId: string;
  title: string;
  businessName: string;
  businessCategory: string;
  targetAudience: string;
  campaignGoal: string;
  status: MarketingCampaignStatus;
  briefSummary: string;
  conversationMessagesJson: Array<{
    role: 'user' | 'assistant' | 'system';
    content: string;
    createdAt: string;
  }>;
  scenariosJson: MarketingCampaignScenario[];
  totalEstimatedPoints: number;
  totalConsumedPoints: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface MarketingAssetEntity {
  id: string;
  campaignId: string;
  userId: string;
  assetType: MarketingAssetType;
  title: string;
  status: MarketingAssetStatus;
  aspectRatio: string;
  targetDurationSec: number;
  actualDurationSec: number | null;
  scenePrompt: string;
  voiceoverScript: string | null;
  captionText: string | null;
  hashtags: string[];
  ctaText: string | null;
  watermarkEnabled: boolean;
  watermarkPlacement: WatermarkPlacement;
  watermarkStyle: WatermarkStyle;
  mediaUrl: string | null;
  mediaUrlClean: string | null;
  thumbnailUrl: string | null;
  consumedPoints: number;
  consumedQuotaUnit: boolean;
  requestRecordId: string | null;
  providerJobId: string | null;
  providerCostMinor: bigint;
  failureReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubscriptionPlanConfigEntity {
  id: string;
  tierCode: SubscriptionTierCode;
  displayName: string;
  description: string;
  priceIrrMinor: bigint;
  priceUsdCents: number;
  durationDays: number;
  chatDailyLimit: number;
  apiRpmLimit: number;
  marketingEnabled: boolean;
  codeStudioEnabled: boolean;
  allowedModelCodes: string[];
  features: string[];
  effectiveFrom: Date;
  isActive: boolean;
  updatedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RoutingPolicyEntity {
  id: string;
  code: string;
  strategy: RoutingStrategy;
  primaryModelCode: string;
  fallbackModelCodes: string[];
  providerPriority: string[];
  timeoutMs: number;
  maxRetries: number;
  circuitBreakerThreshold: number;
  allowCrossProviderFallback: boolean;
  updatedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SystemConfigEntity {
  id: string;
  key: string;
  category: SystemConfigCategory;
  valueJson: unknown;
  description: string;
  isSensitive: boolean;
  updatedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface LedgerTransactionWithEntries extends LedgerTransactionEntity {
  entries: LedgerEntryEntity[];
}

export interface StorageTx {
  // Users & RBAC
  findUserByEmail(email: string): Promise<UserEntity | null>;
  findUserById(id: string): Promise<UserEntity | null>;
  listUsers(limit: number): Promise<UserEntity[]>;
  createUser(input: Omit<UserEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<UserEntity>;
  updateUser(
    id: string,
    patch: Partial<
      Pick<
        UserEntity,
        'displayName' | 'locale' | 'isActive' | 'suspendedReason' | 'suspendedAt' | 'restrictionsJson'
      >
    >,
  ): Promise<UserEntity>;
  assignRoleToUser(userId: string, roleCode: string): Promise<void>;
  replaceUserRoles(userId: string, roleCodes: string[]): Promise<string[]>;
  getUserRoleCodes(userId: string): Promise<string[]>;
  getUserPermissionCodes(userId: string): Promise<string[]>;
  listRolesWithPermissions(): Promise<Array<{ role: RoleEntity; permissionCodes: string[] }>>;

  // Sessions
  createSession(input: Omit<SessionEntity, 'id' | 'createdAt'>): Promise<SessionEntity>;
  findSessionByTokenHash(tokenHash: string): Promise<SessionEntity | null>;
  revokeSession(id: string, revokedAt: Date): Promise<void>;
  revokeAllUserSessions(userId: string, revokedAt: Date): Promise<number>;

  // API Keys
  createApiKey(input: Omit<ApiKeyEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<ApiKeyEntity>;
  listApiKeysByUser(userId: string): Promise<ApiKeyEntity[]>;
  listAllApiKeys(): Promise<ApiKeyEntity[]>;
  findApiKeyById(id: string): Promise<ApiKeyEntity | null>;
  findApiKeyByHash(keyHash: string): Promise<ApiKeyEntity | null>;
  updateApiKey(id: string, patch: Partial<Pick<ApiKeyEntity, 'status' | 'rateLimitRpm' | 'spendCapMinor' | 'spentMinor' | 'lastUsedAt' | 'revokedAt'>>): Promise<ApiKeyEntity>;

  // Models, Providers & Pricing
  listActiveModels(): Promise<Array<{ model: ModelEntity; activePricing: PricingVersionEntity | null }>>;
  listAllModels(): Promise<Array<{ model: ModelEntity; activePricing: PricingVersionEntity | null }>>;
  findModelByCode(code: string): Promise<ModelEntity | null>;
  findModelById(id: string): Promise<ModelEntity | null>;
  findActivePricingByModelId(modelId: string): Promise<PricingVersionEntity | null>;
  createModelWithPricing(input: {
    code: string;
    displayName: string;
    routingProfile: RoutingProfile;
    contextWindow: number;
    supportsVision: boolean;
    supportsStreaming: boolean;
    isActive: boolean;
    hubCategory?: ModelHubCategory;
    providerName?: string;
    connectionStatus?: ModelConnectionStatus;
    capabilities?: string[];
    limitations?: string[];
    pointsCost?: number;
    termsOfUse?: string;
    directTestSupported?: boolean;
    pricing: {
      inputPricePer1MMinor: bigint;
      outputPricePer1MMinor: bigint;
      overheadPerReqMinor: bigint;
    };
  }): Promise<{ model: ModelEntity; activePricing: PricingVersionEntity }>;
  updateModel(
    id: string,
    patch: Partial<
      Pick<
        ModelEntity,
        | 'displayName'
        | 'routingProfile'
        | 'contextWindow'
        | 'supportsVision'
        | 'supportsStreaming'
        | 'isActive'
        | 'hubCategory'
        | 'providerName'
        | 'connectionStatus'
        | 'capabilities'
        | 'limitations'
        | 'pointsCost'
        | 'termsOfUse'
        | 'directTestSupported'
      >
    >,
  ): Promise<ModelEntity>;
  upsertModelPricing(
    modelId: string,
    pricing: {
      inputPricePer1MMinor: bigint;
      outputPricePer1MMinor: bigint;
      overheadPerReqMinor: bigint;
    },
  ): Promise<PricingVersionEntity>;
  listProviders(): Promise<ProviderEntity[]>;
  findProviderById(id: string): Promise<ProviderEntity | null>;
  findProviderByCode(code: string): Promise<ProviderEntity | null>;
  upsertProvider(input: {
    code: string;
    displayName: string;
    baseUrl: string | null;
    isEnabled: boolean;
    healthStatus: ProviderHealthStatus;
  }): Promise<ProviderEntity>;
  updateProvider(
    id: string,
    patch: Partial<Pick<ProviderEntity, 'displayName' | 'baseUrl' | 'isEnabled' | 'healthStatus' | 'lastHealthCheckAt'>>,
  ): Promise<ProviderEntity>;
  listProviderModels(providerId?: string): Promise<ProviderModelEntity[]>;
  upsertProviderModel(input: {
    providerId: string;
    modelId: string;
    upstreamModelId: string;
    priority: number;
    isEnabled: boolean;
  }): Promise<ProviderModelEntity>;

  // Wallet & Double-Entry Ledger
  createWalletWithAccounts(userId: string, currency: CurrencyUnit): Promise<WalletEntity>;
  findWalletByUserId(userId: string, currency: CurrencyUnit): Promise<WalletEntity | null>;
  lockWalletById(walletId: string): Promise<WalletEntity | null>;
  updateWalletBalances(
    walletId: string,
    patch: { availableMinor: bigint; reservedMinor: bigint; expectedVersion: number },
  ): Promise<WalletEntity>;
  updateWalletSpendCap(walletId: string, monthlySpendCapMinor: bigint | null): Promise<WalletEntity>;
  findOrCreateLedgerAccount(input: {
    code: string;
    walletId: string | null;
    accountType: LedgerAccountType;
    currency: CurrencyUnit;
  }): Promise<LedgerAccountEntity>;
  findLedgerTransactionByIdempotencyKey(idempotencyKey: string): Promise<LedgerTransactionWithEntries | null>;
  createLedgerTransactionWithEntries(
    txData: Omit<LedgerTransactionEntity, 'id' | 'createdAt'>,
    entries: Array<Omit<LedgerEntryEntity, 'id' | 'transactionId' | 'createdAt'>>,
  ): Promise<LedgerTransactionWithEntries>;
  listLedgerTransactionsByWallet(walletId: string, limit: number): Promise<LedgerTransactionWithEntries[]>;
  listAllLedgerTransactions(): Promise<LedgerTransactionWithEntries[]>;
  listAllWallets(): Promise<WalletEntity[]>;
  listAllLedgerAccounts(): Promise<LedgerAccountEntity[]>;

  // Request Lifecycle & Usage
  createRequestRecord(input: Omit<RequestRecordEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<RequestRecordEntity>;
  findRequestRecordById(id: string): Promise<RequestRecordEntity | null>;
  findRequestRecordByIdempotencyKey(idempotencyKey: string): Promise<RequestRecordEntity | null>;
  updateRequestRecord(
    id: string,
    patch: Partial<
      Pick<
        RequestRecordEntity,
        | 'modelId'
        | 'pricingVersionId'
        | 'state'
        | 'estimatedCostMinor'
        | 'reservedAmountMinor'
        | 'settledAmountMinor'
        | 'releasedAmountMinor'
        | 'providerRequestId'
        | 'errorCode'
        | 'errorMessage'
        | 'reconciledAt'
        | 'reconciledByUserId'
        | 'reconciliationNotes'
      >
    >,
  ): Promise<RequestRecordEntity>;
  listUnresolvedRequests(): Promise<RequestRecordEntity[]>;
  createUsageRecord(input: Omit<UsageRecordEntity, 'id' | 'createdAt'>): Promise<UsageRecordEntity>;
  listUsageRecordsByUser(userId: string, limit: number): Promise<UsageRecordEntity[]>;

  // Idempotency
  findIdempotencyRecord(key: string): Promise<IdempotencyRecordEntity | null>;
  createIdempotencyRecord(input: Omit<IdempotencyRecordEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<IdempotencyRecordEntity>;
  updateIdempotencyRecord(
    key: string,
    patch: Partial<Pick<IdempotencyRecordEntity, 'status' | 'responseStatusCode' | 'responseBody' | 'lockedUntil'>>,
  ): Promise<IdempotencyRecordEntity>;

  // Audit Logs (Append-only)
  createAuditLog(input: Omit<AuditLogEntity, 'id' | 'createdAt'>): Promise<AuditLogEntity>;
  listAuditLogs(limit: number): Promise<AuditLogEntity[]>;

  // Voice Quotas, Subscriptions & Models
  listVoiceTierPolicies(): Promise<VoiceTierPolicyEntity[]>;
  findVoiceTierPolicy(tierCode: SubscriptionTierCode): Promise<VoiceTierPolicyEntity | null>;
  updateVoiceTierPolicy(
    tierCode: SubscriptionTierCode,
    patch: Partial<
      Pick<
        VoiceTierPolicyEntity,
        | 'displayName'
        | 'includedSeconds'
        | 'rollingWindowHours'
        | 'maxSessionSeconds'
        | 'overagePricePerMinuteMinor'
        | 'allowPaidOverage'
        | 'allowedVoiceModelCodes'
        | 'updatedByUserId'
      >
    >,
  ): Promise<VoiceTierPolicyEntity>;
  listVoiceModels(): Promise<VoiceModelConfigEntity[]>;
  findVoiceModelByCode(code: string): Promise<VoiceModelConfigEntity | null>;
  findUserSubscription(userId: string): Promise<UserSubscriptionEntity | null>;
  upsertUserSubscription(input: {
    userId: string;
    tierCode: SubscriptionTierCode;
    effectiveFrom: Date;
    updatedByUserId: string | null;
  }): Promise<UserSubscriptionEntity>;
  createVoiceUsageRecord(
    input: Omit<VoiceUsageRecordEntity, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<VoiceUsageRecordEntity>;
  findVoiceUsageRecordById(id: string): Promise<VoiceUsageRecordEntity | null>;
  findVoiceUsageRecordByIdempotencyKey(idempotencyKey: string): Promise<VoiceUsageRecordEntity | null>;
  updateVoiceUsageRecord(
    id: string,
    patch: Partial<
      Pick<
        VoiceUsageRecordEntity,
        | 'status'
        | 'settlementIdempotencyKey'
        | 'consumedIncludedSeconds'
        | 'consumedOverageSeconds'
        | 'billedOverageMinor'
        | 'providerSessionId'
        | 'providerAudioInputSeconds'
        | 'providerAudioOutputSeconds'
        | 'providerCostMinor'
        | 'requestRecordId'
        | 'endedAt'
        | 'settledAt'
      >
    >,
  ): Promise<VoiceUsageRecordEntity>;
  listVoiceUsageRecordsByUser(userId: string, limit?: number): Promise<VoiceUsageRecordEntity[]>;

  // Media Entitlements (Image & Video) & Subscription Snapshots
  listMediaTierPolicies(): Promise<MediaTierPolicyEntity[]>;
  findMediaTierPolicy(tierCode: SubscriptionTierCode): Promise<MediaTierPolicyEntity | null>;
  updateMediaTierPolicy(
    tierCode: SubscriptionTierCode,
    patch: Partial<
      Pick<
        MediaTierPolicyEntity,
        | 'imageEnabled'
        | 'imageQuotaLimit'
        | 'imageResetPeriodHours'
        | 'imageOveragePriceMinor'
        | 'imageAllowPaidOverage'
        | 'videoEnabled'
        | 'videoQuotaLimit'
        | 'videoResetPeriodHours'
        | 'videoOveragePriceMinor'
        | 'videoAllowPaidOverage'
        | 'updatedByUserId'
      >
    >,
  ): Promise<MediaTierPolicyEntity>;
  createMediaGenerationRecord(
    input: Omit<MediaGenerationRecordEntity, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<MediaGenerationRecordEntity>;
  findMediaGenerationById(id: string): Promise<MediaGenerationRecordEntity | null>;
  findMediaGenerationByReservationKey(key: string): Promise<MediaGenerationRecordEntity | null>;
  updateMediaGenerationRecord(
    id: string,
    patch: Partial<
      Pick<
        MediaGenerationRecordEntity,
        | 'status'
        | 'consumedQuotaUnits'
        | 'billedOverageMinor'
        | 'providerJobId'
        | 'providerCostMinor'
        | 'settlementIdempotencyKey'
        | 'requestRecordId'
        | 'completedAt'
        | 'reconciledAt'
        | 'reconciledByUserId'
        | 'failureReason'
        | 'reconciliationNotes'
      >
    >,
  ): Promise<MediaGenerationRecordEntity>;
  listMediaGenerationsByUser(
    userId: string,
    mediaType?: MediaGenerationType,
    limit?: number,
  ): Promise<MediaGenerationRecordEntity[]>;
  listPendingReconciliationMediaGenerations(limit?: number): Promise<MediaGenerationRecordEntity[]>;
  createSubscriptionEntitlementSnapshot(
    input: Omit<SubscriptionEntitlementSnapshotEntity, 'id' | 'createdAt'>,
  ): Promise<SubscriptionEntitlementSnapshotEntity>;
  listSubscriptionEntitlementSnapshotsByUser(
    userId: string,
    limit?: number,
  ): Promise<SubscriptionEntitlementSnapshotEntity[]>;

  // Code Studio Policies, Workspaces, Memory & Run Metering
  listCodeStudioTierPolicies(): Promise<CodeStudioTierPolicyEntity[]>;
  findCodeStudioTierPolicy(tierCode: SubscriptionTierCode): Promise<CodeStudioTierPolicyEntity | null>;
  updateCodeStudioTierPolicy(
    tierCode: SubscriptionTierCode,
    patch: Partial<
      Pick<
        CodeStudioTierPolicyEntity,
        | 'enabled'
        | 'maxWorkspaces'
        | 'maxRepoSizeMb'
        | 'maxSessionsPerDay'
        | 'maxSandboxRunsPerDay'
        | 'maxRunTimeoutSec'
        | 'maxParallelTasks'
        | 'priorityWeight'
        | 'webResearchEnabled'
        | 'githubEnabled'
        | 'allowedModelCodes'
        | 'updatedByUserId'
      >
    >,
  ): Promise<CodeStudioTierPolicyEntity>;
  createCodeStudioWorkspace(
    input: Omit<CodeStudioWorkspaceEntity, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<CodeStudioWorkspaceEntity>;
  findCodeStudioWorkspaceById(id: string): Promise<CodeStudioWorkspaceEntity | null>;
  listCodeStudioWorkspacesByUser(userId: string): Promise<CodeStudioWorkspaceEntity[]>;
  updateCodeStudioWorkspace(
    id: string,
    patch: Partial<
      Pick<
        CodeStudioWorkspaceEntity,
        | 'name'
        | 'description'
        | 'primaryLanguage'
        | 'githubWorkingBranch'
        | 'memoryJson'
      >
    >,
  ): Promise<CodeStudioWorkspaceEntity>;
  deleteCodeStudioWorkspace(id: string): Promise<void>;
  createCodeStudioRunRecord(
    input: Omit<CodeStudioRunRecordEntity, 'id' | 'createdAt'>,
  ): Promise<CodeStudioRunRecordEntity>;
  listCodeStudioRunsByUser(userId: string, since?: Date, limit?: number): Promise<CodeStudioRunRecordEntity[]>;
  listCodeStudioRunsByWorkspace(workspaceId: string, limit?: number): Promise<CodeStudioRunRecordEntity[]>;

  // Marketing Agent Policies, Watermarks, Campaigns & Assets
  listMarketingTierPolicies(): Promise<MarketingTierPolicyEntity[]>;
  findMarketingTierPolicy(tierCode: SubscriptionTierCode): Promise<MarketingTierPolicyEntity | null>;
  updateMarketingTierPolicy(
    tierCode: SubscriptionTierCode,
    patch: Partial<
      Pick<
        MarketingTierPolicyEntity,
        | 'displayName'
        | 'includedCampaigns'
        | 'includedReels'
        | 'includedStories'
        | 'includedImages'
        | 'includedVideoAds'
        | 'includedVideoMinutes'
        | 'maxSingleVideoDurationSec'
        | 'includedVoiceoverOps'
        | 'allowPaidOverage'
        | 'pointsPerImage'
        | 'pointsPerStory'
        | 'pointsPerReel'
        | 'pointsPerVideoMinute'
        | 'pricePerPointMinor'
        | 'watermarkRemovalAllowed'
        | 'updatedByUserId'
      >
    >,
  ): Promise<MarketingTierPolicyEntity>;
  findUserWatermarkPreference(userId: string): Promise<UserWatermarkPreferenceEntity | null>;
  upsertUserWatermarkPreference(
    userId: string,
    patch: Partial<
      Pick<
        UserWatermarkPreferenceEntity,
        'enabled' | 'text' | 'placement' | 'style' | 'opacityPercent' | 'scalePercent'
      >
    >,
  ): Promise<UserWatermarkPreferenceEntity>;
  createMarketingCampaign(
    input: Omit<MarketingCampaignEntity, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<MarketingCampaignEntity>;
  findMarketingCampaignById(id: string): Promise<MarketingCampaignEntity | null>;
  listMarketingCampaignsByUser(userId: string, limit?: number): Promise<MarketingCampaignEntity[]>;
  updateMarketingCampaign(
    id: string,
    patch: Partial<
      Pick<
        MarketingCampaignEntity,
        | 'title'
        | 'businessName'
        | 'businessCategory'
        | 'targetAudience'
        | 'campaignGoal'
        | 'status'
        | 'briefSummary'
        | 'conversationMessagesJson'
        | 'scenariosJson'
        | 'totalEstimatedPoints'
        | 'totalConsumedPoints'
      >
    >,
  ): Promise<MarketingCampaignEntity>;
  deleteMarketingCampaign(id: string): Promise<void>;
  createMarketingAsset(
    input: Omit<MarketingAssetEntity, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<MarketingAssetEntity>;
  findMarketingAssetById(id: string): Promise<MarketingAssetEntity | null>;
  listMarketingAssetsByCampaign(campaignId: string): Promise<MarketingAssetEntity[]>;
  listMarketingAssetsByUser(userId: string, limit?: number): Promise<MarketingAssetEntity[]>;
  updateMarketingAsset(
    id: string,
    patch: Partial<
      Pick<
        MarketingAssetEntity,
        | 'status'
        | 'actualDurationSec'
        | 'voiceoverScript'
        | 'captionText'
        | 'hashtags'
        | 'ctaText'
        | 'watermarkEnabled'
        | 'watermarkPlacement'
        | 'watermarkStyle'
        | 'mediaUrl'
        | 'mediaUrlClean'
        | 'thumbnailUrl'
        | 'consumedPoints'
        | 'consumedQuotaUnit'
        | 'requestRecordId'
        | 'providerJobId'
        | 'providerCostMinor'
        | 'failureReason'
      >
    >,
  ): Promise<MarketingAssetEntity>;

  // Admin Control Center: Platform-wide Aggregations, Plans, Routing Policy & System Config
  listAllRequests(limit?: number): Promise<RequestRecordEntity[]>;
  listAllUsageRecords(limit?: number): Promise<UsageRecordEntity[]>;
  listAllUserSubscriptions(): Promise<UserSubscriptionEntity[]>;
  listAllVoiceUsageRecords(limit?: number): Promise<VoiceUsageRecordEntity[]>;
  listAllMediaGenerations(limit?: number): Promise<MediaGenerationRecordEntity[]>;
  listAllMarketingCampaigns(limit?: number): Promise<MarketingCampaignEntity[]>;
  listAllMarketingAssets(limit?: number): Promise<MarketingAssetEntity[]>;

  listSubscriptionPlanConfigs(): Promise<SubscriptionPlanConfigEntity[]>;
  findSubscriptionPlanConfig(tierCode: SubscriptionTierCode): Promise<SubscriptionPlanConfigEntity | null>;
  updateSubscriptionPlanConfig(
    tierCode: SubscriptionTierCode,
    patch: Partial<
      Pick<
        SubscriptionPlanConfigEntity,
        | 'displayName'
        | 'description'
        | 'priceIrrMinor'
        | 'priceUsdCents'
        | 'durationDays'
        | 'chatDailyLimit'
        | 'apiRpmLimit'
        | 'marketingEnabled'
        | 'codeStudioEnabled'
        | 'allowedModelCodes'
        | 'features'
        | 'effectiveFrom'
        | 'isActive'
        | 'updatedByUserId'
      >
    >,
  ): Promise<SubscriptionPlanConfigEntity>;

  findRoutingPolicy(code: string): Promise<RoutingPolicyEntity | null>;
  upsertRoutingPolicy(input: {
    code: string;
    strategy: RoutingStrategy;
    primaryModelCode: string;
    fallbackModelCodes: string[];
    providerPriority: string[];
    timeoutMs: number;
    maxRetries: number;
    circuitBreakerThreshold: number;
    allowCrossProviderFallback: boolean;
    updatedByUserId: string | null;
  }): Promise<RoutingPolicyEntity>;

  listSystemConfigs(): Promise<SystemConfigEntity[]>;
  findSystemConfig(key: string): Promise<SystemConfigEntity | null>;
  upsertSystemConfig(input: {
    key: string;
    category: SystemConfigCategory;
    valueJson: unknown;
    description: string;
    isSensitive: boolean;
    updatedByUserId: string | null;
  }): Promise<SystemConfigEntity>;

  // AI Router Safety: Model Routes, Request Attempts & Stale Sweeper
  listModelRoutes(filter?: { modelId?: string; providerCode?: string; enabled?: boolean }): Promise<ModelRouteEntity[]>;
  listRoutesByModelId(modelId: string): Promise<ModelRouteEntity[]>;
  upsertModelRoute(input: {
    modelId: string;
    providerCode: string;
    upstreamModelId: string;
    priority: number;
    enabled: boolean;
    providerInputCost: bigint | null;
    providerOutputCost: bigint | null;
    providerCostCurrency: string | null;
    lastVerifiedAt?: Date | null;
    lastVerifiedStatus?: string | null;
    visibleToCustomers?: boolean;
    executable?: boolean;
    commerciallyApprovedAt?: Date | null;
  }): Promise<ModelRouteEntity>;
  updateModelRoute(
    id: string,
    patch: Partial<
      Pick<
        ModelRouteEntity,
        | 'priority'
        | 'enabled'
        | 'providerInputCost'
        | 'providerOutputCost'
        | 'providerCostCurrency'
        | 'lastVerifiedAt'
        | 'lastVerifiedStatus'
        | 'visibleToCustomers'
        | 'executable'
        | 'commerciallyApprovedAt'
      >
    >,
  ): Promise<ModelRouteEntity>;

  createRequestAttempt(
    input: Omit<RequestAttemptEntity, 'id' | 'startedAt'> & { startedAt?: Date },
  ): Promise<RequestAttemptEntity>;
  updateRequestAttempt(
    id: string,
    patch: Partial<
      Pick<
        RequestAttemptEntity,
        | 'completedAt'
        | 'outcome'
        | 'providerRequestId'
        | 'inputTokens'
        | 'outputTokens'
        | 'providerCostMinor'
        | 'providerCostCurrency'
        | 'errorCode'
        | 'httpStatus'
        | 'latencyMs'
      >
    >,
  ): Promise<RequestAttemptEntity>;
  listRequestAttemptsByRequestId(requestRecordId: string): Promise<RequestAttemptEntity[]>;

  listStaleRequests(params: {
    states: RequestLifecycleState[];
    olderThan: Date;
    limit?: number;
  }): Promise<RequestRecordEntity[]>;
}

export interface DataStore extends StorageTx {
  readonly driverName: 'prisma' | 'memory';
  runTransaction<T>(fn: (tx: StorageTx) => Promise<T>, lockKey?: string): Promise<T>;
  seedDefaults(): Promise<void>;
  healthCheck(): Promise<{ healthy: boolean; latencyMs: number; details: string }>;
  close(): Promise<void>;
}
