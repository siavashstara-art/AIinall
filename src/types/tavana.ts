export type ScreenId =
  | 'welcome'
  | 'dashboard'
  | 'chat'
  | 'models'
  | 'compare'
  | 'wallet'
  | 'code-studio'
  | 'settings'
  | 'developer';

export type Locale = 'fa' | 'ar' | 'en' | 'es' | 'fr';

export type RoutingProfile = 'ECONOMY' | 'BALANCED' | 'QUALITY';

export interface LocaleMeta {
  code: Locale;
  nativeLabel: string;
  dir: 'rtl' | 'ltr';
  intlTag: string;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  correlationId?: string;
  details?: Record<string, unknown>;
  preflight?: {
    resolvedModelCode?: string;
    routingProfile?: RoutingProfile;
    pricingVersionId?: string;
    estimatedInputTokens?: number;
    maxOutputTokens?: number;
    estimatedWorstCaseMinor?: string;
    totalEstimatedWorstCaseMinor?: string;
    currency?: string;
    sseSupported?: boolean;
    candidates?: Array<{
      modelCode: string;
      estimatedWorstCaseMinor: string;
    }>;
  };
}

export interface PublicUserDto {
  id: string;
  email: string;
  displayName: string;
  locale: Locale;
  isActive: boolean;
  roles: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthSessionDto {
  userId: string;
  email: string;
  roles: string[];
  permissions: string[];
}

export interface WalletDto {
  id: string;
  currency: 'IRR_TOMAN';
  availableMinor: string;
  reservedMinor: string;
  monthlySpendCapMinor: string | null;
  version?: number;
  updatedAt: string;
}

export interface LedgerEntryDto {
  id: string;
  accountId: string;
  direction: 'DEBIT' | 'CREDIT';
  amountMinor: string;
  currency: 'IRR_TOMAN';
}

export interface LedgerTransactionDto {
  id: string;
  idempotencyKey: string;
  transactionType:
    | 'TOPUP'
    | 'RESERVE_HOLD'
    | 'SETTLE_CHARGE'
    | 'RELEASE_HOLD'
    | 'RECONCILIATION_ADJUSTMENT';
  currency: 'IRR_TOMAN';
  referenceType: string;
  referenceId: string;
  reason: string;
  requestRecordId: string | null;
  createdAt: string;
  entries: LedgerEntryDto[];
}

export interface ModelPricingDto {
  pricingVersionId: string;
  version: number;
  currency: 'IRR_TOMAN';
  inputPricePer1MMinor: string;
  outputPricePer1MMinor: string;
  overheadPerReqMinor: string;
  effectiveFrom: string;
}

export interface BackendModelDto {
  id: string;
  code: string;
  displayName: string;
  routingProfile: RoutingProfile;
  contextWindow: number;
  supportsVision: boolean;
  supportsStreaming: boolean;
  pricing: ModelPricingDto | null;
}

export interface ApiKeyDto {
  id: string;
  name: string;
  keyPrefix: string;
  status: 'ACTIVE' | 'PAUSED' | 'REVOKED';
  rateLimitRpm: number;
  spendCapMinor: string;
  spentMinor: string;
  currency: 'IRR_TOMAN';
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface UsageRecordDto {
  id: string;
  requestRecordId: string;
  apiKeyId: string | null;
  modelId: string;
  pricingVersionId: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  ttftMs: number | null;
  totalLatencyMs: number | null;
  meteringStatus: 'EXACT' | 'ESTIMATED' | 'RECONCILED';
  billedAmountMinor: string;
  currency: 'IRR_TOMAN';
  createdAt: string;
}

export interface UsageSummaryDto {
  summary: {
    recordCount: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalTokens: number;
    totalBilledMinor: string;
    currency: 'IRR_TOMAN';
  };
  records: UsageRecordDto[];
}

export interface HealthDto {
  service: string;
  status: 'healthy' | 'degraded';
  timestamp: string;
  storage: {
    driver: 'prisma' | 'memory';
    authoritative: boolean;
    healthy: boolean;
    latencyMs: number;
  };
  providers: Array<{
    providerCode: string;
    status: 'UNCONFIGURED' | 'HEALTHY' | 'DEGRADED' | 'DOWN';
    checkedAt: string;
    latencyMs: number | null;
    message: string;
  }>;
}

export interface ChatAttachment {
  id: string;
  name: string;
  sizeLabel: string;
  mimeType: string;
  previewUrl: string;
}

export interface ChatTurnItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  modelCode?: string;
  routingProfile?: RoutingProfile;
  timestamp: string;
  status: 'submitted' | 'provider-unavailable' | 'error' | 'aborted';
  correlationId?: string;
  preflight?: ApiErrorPayload['preflight'];
  attachments?: ChatAttachment[];
}

export type SubscriptionTierCode = 'FREE' | 'BASIC_GO' | 'PLUS' | 'PRO';

export type VoiceQualityTier = 'ECONOMY' | 'STANDARD' | 'HIGH';

export interface VoiceModelAvailabilityDto {
  code: string;
  displayName: string;
  qualityTier: VoiceQualityTier;
  providerCode: string;
  allowedForTier: boolean;
  isEnabled: boolean;
  adapterConfigured: boolean;
  available: boolean;
}

export interface VoiceUsageItemDto {
  id: string;
  voiceModelCode: string;
  tierCodeAtReservation: SubscriptionTierCode;
  status:
    | 'RESERVED'
    | 'ACTIVE'
    | 'SETTLED'
    | 'INTERRUPTED_SETTLED'
    | 'RELEASED'
    | 'EXPIRED';
  reservedIncludedSeconds: number;
  reservedOverageSeconds: number;
  consumedIncludedSeconds: number;
  consumedOverageSeconds: number;
  billedOverageMinor: string;
  providerAudioInputSeconds: number;
  providerAudioOutputSeconds: number;
  providerCostMinor: string;
  currency: 'IRR_TOMAN';
  startedAt: string;
  windowExpiresAt: string;
  settledAt: string | null;
}

export interface VoiceEntitlementDto {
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
  currency: 'IRR_TOMAN';
  walletAvailableMinor: string;
  nextResetAt: string | null;
  secondsUntilNextReset: number | null;
  models: VoiceModelAvailabilityDto[];
  recentUsage: VoiceUsageItemDto[];
}

export interface VoicePreflightDto {
  tierCode: SubscriptionTierCode;
  voiceModelCode: string;
  modelAllowedForTier: boolean;
  providerAdapterVerified: boolean;
  requestedSeconds: number;
  includedSecondsToUse: number;
  overageSecondsToUse: number;
  estimatedOverageCostMinor: string;
  currency: 'IRR_TOMAN';
  walletAvailableMinor: string;
  walletSufficientForOverage: boolean;
  remainingIncludedBeforeSeconds: number;
  maxSessionSeconds: number;
  nextResetAt: string | null;
}

export interface VoiceTierPolicyDto {
  id: string;
  tierCode: SubscriptionTierCode;
  displayName: string;
  includedSeconds: number;
  includedMinutes: number;
  rollingWindowHours: number;
  maxSessionSeconds: number;
  maxSessionMinutes: number;
  overagePricePerMinuteMinor: string;
  currency: 'IRR_TOMAN';
  allowPaidOverage: boolean;
  allowedVoiceModelCodes: string[];
  updatedAt: string;
}

export interface AdminVoiceModelDto {
  code: string;
  displayName: string;
  qualityTier: VoiceQualityTier;
  providerCode: string;
  isEnabled: boolean;
  adapterConfigured: boolean;
}

export interface AdminVoicePoliciesResponseDto {
  policies: VoiceTierPolicyDto[];
  models: AdminVoiceModelDto[];
}

export type MediaGenerationType = 'IMAGE' | 'VIDEO';

export interface MediaQuotaBucketDto {
  mediaType: MediaGenerationType;
  enabled: boolean;
  quotaLimit: number;
  usedUnits: number;
  reservedUnits: number;
  pendingReconciliationUnits: number;
  remainingUnits: number;
  usedPaidOverageUnits: number;
  resetPeriodHours: number;
  nextResetAt: string | null;
  allowPaidOverage: boolean;
  overagePriceMinor: string;
  currency: 'IRR_TOMAN';
  engineAvailable: boolean;
  availableEngines: Array<{
    providerCode: string;
    supportedModels: string[];
  }>;
}

export interface MediaEntitlementDto {
  tierCode: SubscriptionTierCode;
  walletAvailableMinor: string;
  currency: 'IRR_TOMAN';
  image: MediaQuotaBucketDto;
  video: MediaQuotaBucketDto;
  recentGenerations: Array<{
    id: string;
    mediaType: MediaGenerationType;
    tierCodeAtReservation: SubscriptionTierCode;
    providerCode: string;
    modelCode: string;
    status: string;
    isPaidOverage: boolean;
    consumedQuotaUnits: number;
    billedOverageMinor: string;
    providerJobId: string | null;
    providerCostMinor: string;
    currency: 'IRR_TOMAN';
    startedAt: string;
    windowExpiresAt: string;
    completedAt: string | null;
    reconciledAt: string | null;
    failureReason: string | null;
  }>;
}

export interface MediaPreflightDto {
  tierCode: SubscriptionTierCode;
  mediaType: MediaGenerationType;
  enabledForTier: boolean;
  engineAvailable: boolean;
  quotaLimit: number;
  remainingIncludedUnits: number;
  willUseIncludedUnit: boolean;
  requiresPaidOverage: boolean;
  allowPaidOverage: boolean;
  overagePriceMinor: string;
  currency: 'IRR_TOMAN';
  walletAvailableMinor: string;
  walletSufficientForOverage: boolean;
  resetPeriodHours: number;
  nextResetAt: string | null;
}

export interface MediaTierPolicyDto {
  id: string;
  tierCode: SubscriptionTierCode;
  imageEnabled: boolean;
  imageQuotaLimit: number;
  imageResetPeriodHours: number;
  imageOveragePriceMinor: string;
  imageAllowPaidOverage: boolean;
  videoEnabled: boolean;
  videoQuotaLimit: number;
  videoResetPeriodHours: number;
  videoOveragePriceMinor: string;
  videoAllowPaidOverage: boolean;
  currency: 'IRR_TOMAN';
  updatedAt: string;
}

export interface AdminMediaPoliciesResponseDto {
  policies: MediaTierPolicyDto[];
  engines: {
    image: Array<{ providerCode: string; supportedModels: string[] }>;
    video: Array<{ providerCode: string; supportedModels: string[] }>;
  };
}

export interface SubscriptionSnapshotDto {
  id: string;
  previousTierCode: SubscriptionTierCode | null;
  tierCode: SubscriptionTierCode;
  reason: string;
  purchaseAmountMinor: string;
  currency: 'IRR_TOMAN';
  ledgerTransactionId: string | null;
  voiceIncludedSeconds: number;
  voiceRollingWindowHours: number;
  imageEnabled: boolean;
  imageQuotaLimit: number;
  imageResetPeriodHours: number;
  videoEnabled: boolean;
  videoQuotaLimit: number;
  videoResetPeriodHours: number;
  effectiveFrom: string;
  createdAt: string;
}

// ---- AIinALL Code Studio DTOs ----

export interface CodeStudioTierPolicyDto {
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
  updatedAt: string;
}

export interface CodeStudioGitHubStatusDto {
  oauthConfigured: boolean;
  connected: boolean;
  login: string | null;
  avatarUrl: string | null;
  scope: string | null;
  connectedAt: string | null;
  callbackUrl: string | null;
}

export interface CodeStudioEntitlementDto {
  tierCode: SubscriptionTierCode;
  enabled: boolean;
  policy: CodeStudioTierPolicyDto;
  usageToday: {
    agentSessionsUsed: number;
    agentSessionsRemaining: number;
    sandboxRunsUsed: number;
    sandboxRunsRemaining: number;
    activeWorkspaces: number;
    workspacesRemaining: number;
  };
  connectedModels: Array<{
    modelCode: string;
    displayName: string;
    providerCode: string;
    upstreamModelId: string;
    allowedForTier: boolean;
    estimatedCostPerSessionMinor: string;
  }>;
  webResearchAvailable: boolean;
  webResearchProvider: string | null;
  github: CodeStudioGitHubStatusDto;
  allowedSandboxCommands: string[];
}

export interface CodeStudioWorkspaceMemoryDto {
  technologies: string[];
  decisions: Array<{ id: string; title: string; detail: string; createdAt: string }>;
  activeTasks: Array<{ id: string; title: string; status: 'OPEN' | 'IN_PROGRESS' | 'DONE'; updatedAt: string }>;
  errorHistory: Array<{
    id: string;
    errorSummary: string;
    rootCause: string;
    attemptedFix: string;
    resolved: boolean;
    timestamp: string;
  }>;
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

export interface CodeStudioWorkspaceDto {
  id: string;
  userId: string;
  name: string;
  description: string;
  primaryLanguage: string;
  sourceType: 'LOCAL' | 'GITHUB';
  githubOwner: string | null;
  githubRepo: string | null;
  githubBaseBranch: string | null;
  githubWorkingBranch: string | null;
  memory: CodeStudioWorkspaceMemoryDto;
  createdAt: string;
  updatedAt: string;
}

export interface CodeStudioTreeNodeDto {
  name: string;
  path: string;
  type: 'file' | 'directory';
  sizeBytes?: number;
  language?: string;
  children?: CodeStudioTreeNodeDto[];
}

export interface CodeStudioDiagnosticDto {
  path: string;
  line: number;
  column: number;
  severity: 'error' | 'warning';
  message: string;
  source: string;
}

export interface CodeStudioRunRecordDto {
  id: string;
  workspaceId: string;
  runType: 'AGENT_ANALYSIS' | 'TECH_RESEARCH' | 'SANDBOX_BUILD' | 'SANDBOX_TEST' | 'SANDBOX_LINT' | 'SANDBOX_CMD';
  status: 'SUCCEEDED' | 'FAILED' | 'BLOCKED' | 'TIMED_OUT';
  command: string | null;
  exitCode: number | null;
  durationMs: number;
  modelCode: string | null;
  providerCode: string | null;
  inputTokens: number;
  outputTokens: number;
  billedMinor: string;
  currency: 'IRR_TOMAN';
  requestRecordId: string | null;
  summary: string;
  createdAt: string;
}

export interface CodeStudioSandboxResultDto {
  command: string;
  argv: string[];
  exitCode: number;
  timedOut: boolean;
  durationMs: number;
  stdout: string;
  stderr: string;
  passed: boolean;
  diagnostics: CodeStudioDiagnosticDto[];
}

export interface CodeStudioProposedEditDto {
  path: string;
  explanation: string;
  beforeContent: string;
  afterContent: string;
  unifiedDiff: string;
}

export interface CodeStudioAgentResultDto {
  runId: string;
  providerCode: string;
  modelCode: string;
  upstreamModelId: string;
  fallbackUsed: boolean;
  rootCause: string;
  analysis: string;
  proposedEdits: CodeStudioProposedEditDto[];
  recommendedCommands: string[];
  alternativeStrategy: string;
  decisionSuggestion: { title: string; detail: string } | null;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    billedMinor: string;
    settledFromWalletMinor: string;
    currency: 'IRR_TOMAN';
    meteringStatus: string;
  };
  latencyMs: number;
}

export interface CodeStudioResearchResultDto {
  runId: string;
  providerCode: string;
  upstreamModelId: string;
  query: string;
  answer: string;
  citations: Array<{ title: string; url: string }>;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    billedMinor: string;
    currency: 'IRR_TOMAN';
  };
  latencyMs: number;
}

export interface CodeStudioGitHubRepoDto {
  id: number;
  fullName: string;
  owner: string;
  name: string;
  private: boolean;
  defaultBranch: string;
  description: string | null;
  language: string | null;
  htmlUrl: string;
  updatedAt: string;
}

export interface CodeStudioGitHubIssueDto {
  number: number;
  title: string;
  state: string;
  isPullRequest: boolean;
  author: string;
  htmlUrl: string;
  updatedAt: string;
  labels: string[];
}
