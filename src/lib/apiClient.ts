import type {
  AdminAccessDto,
  AdminAuditLogDto,
  AdminDashboardDto,
  AdminFinanceSummaryDto,
  AdminFinanceTransactionDto,
  AdminMarketingOverviewDto,
  AdminMediaPoliciesResponseDto,
  AdminModelCatalogItemDto,
  AdminOperationalAlertDto,
  AdminPaginationDto,
  AdminProviderItemDto,
  AdminRoleMatrixItemDto,
  AdminRoutingPolicyDto,
  AdminSubscriptionPlanDto,
  AdminSystemConfigItemDto,
  AdminUserDetailDto,
  AdminUserListItemDto,
  AdminVoicePoliciesResponseDto,
  ApiErrorPayload,
  ApiKeyDto,
  AuthSessionDto,
  BackendModelDto,
  ModelHubCategory,
  RoutingStrategy,
  SystemConfigCategory,
  CodeStudioAgentResultDto,
  CodeStudioEntitlementDto,
  CodeStudioGitHubIssueDto,
  CodeStudioGitHubRepoDto,
  CodeStudioGitHubStatusDto,
  CodeStudioResearchResultDto,
  CodeStudioRunRecordDto,
  CodeStudioSandboxResultDto,
  CodeStudioTierPolicyDto,
  CodeStudioTreeNodeDto,
  CodeStudioWorkspaceDto,
  CodeStudioWorkspaceMemoryDto,
  HealthDto,
  LedgerTransactionDto,
  Locale,
  MediaEntitlementDto,
  MediaGenerationType,
  MediaPreflightDto,
  MediaTierPolicyDto,
  PublicUserDto,
  RoutingProfile,
  SubscriptionSnapshotDto,
  SubscriptionTierCode,
  UsageSummaryDto,
  AdvisorStatusBoardDto,
  ArenaLeaderboardDto,
  CostEstimateResultDto,
  TaskWorkflowTemplateDto,
  VoiceEntitlementDto,
  VoicePreflightDto,
  VoiceTierPolicyDto,
  WalletDto,
} from '../types/tavana';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly payload: ApiErrorPayload;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message);
    this.name = 'ApiClientError';
    this.status = status;
    this.payload = payload;
  }
}

type UnauthorizedHandler = () => void;

class TavanaApiClient {
  private sessionToken: string | null = null;
  private onUnauthorized: UnauthorizedHandler | null = null;

  public setSessionToken(token: string | null): void {
    this.sessionToken = token;
  }

  public getSessionToken(): string | null {
    return this.sessionToken;
  }

  public setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
    this.onUnauthorized = handler;
  }

  private async request<T>(
    path: string,
    options: {
      method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
      body?: unknown;
      authenticated?: boolean;
      idempotencyKey?: string;
      signal?: AbortSignal;
    } = {},
  ): Promise<T> {
    const headers = new Headers();
    headers.set('Accept', 'application/json');
    if (options.body !== undefined) {
      headers.set('Content-Type', 'application/json');
    }
    if (options.idempotencyKey) {
      headers.set('Idempotency-Key', options.idempotencyKey);
    }
    if (options.authenticated !== false && this.sessionToken) {
      headers.set('Authorization', `Bearer ${this.sessionToken}`);
    }

    const rawBase =
      typeof import.meta !== 'undefined' &&
      import.meta.env &&
      typeof import.meta.env.VITE_API_BASE_URL === 'string'
        ? import.meta.env.VITE_API_BASE_URL.trim().replace(/\/+$/, '')
        : '';
    const resolvedUrl = path.startsWith('http://') || path.startsWith('https://') ? path : `${rawBase}${path}`;

    const res = await fetch(resolvedUrl, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      credentials: 'include',
      signal: options.signal,
    });

    if (res.status === 204) {
      return undefined as T;
    }

    const contentType = res.headers.get('content-type') ?? '';
    const json = contentType.includes('application/json') ? await res.json() : null;

    if (!res.ok) {
      const payload: ApiErrorPayload =
        json && typeof json === 'object' && 'error' in json && json.error
          ? (json.error as ApiErrorPayload)
          : {
              code: res.status === 401 ? 'UNAUTHORIZED' : 'INTERNAL_ERROR',
              message: `Request failed with HTTP ${res.status}`,
            };

      if (res.status === 401 && options.authenticated !== false && this.sessionToken) {
        this.sessionToken = null;
        this.onUnauthorized?.();
      }
      throw new ApiClientError(res.status, payload);
    }

    return json as T;
  }

  // Health (public)
  public getHealth(): Promise<HealthDto> {
    return this.request<HealthDto>('/api/v1/health', { authenticated: false });
  }

  // Auth
  public register(input: {
    email: string;
    password: string;
    displayName: string;
    locale: Locale;
  }): Promise<{ user: PublicUserDto; sessionToken: string; expiresAt: string }> {
    return this.request('/api/v1/auth/register', {
      method: 'POST',
      body: input,
      authenticated: false,
    });
  }

  public login(input: {
    email: string;
    password: string;
  }): Promise<{ user: PublicUserDto; sessionToken: string; expiresAt: string }> {
    return this.request('/api/v1/auth/login', {
      method: 'POST',
      body: input,
      authenticated: false,
    });
  }

  public logout(): Promise<void> {
    return this.request('/api/v1/auth/logout', { method: 'POST' });
  }

  public getSession(): Promise<AuthSessionDto> {
    return this.request('/api/v1/auth/session');
  }

  // Users
  public getProfile(): Promise<PublicUserDto> {
    return this.request('/api/v1/users/me');
  }

  public updateProfile(patch: { displayName?: string; locale?: Locale }): Promise<PublicUserDto> {
    return this.request('/api/v1/users/me', { method: 'PATCH', body: patch });
  }

  // Models (public)
  public listModels(): Promise<{ models: BackendModelDto[] }> {
    return this.request('/api/v1/models', { authenticated: false });
  }

  // Wallet & Transactions
  public getWallet(): Promise<WalletDto> {
    return this.request('/api/v1/wallet');
  }

  public updateSpendCap(monthlySpendCapMinor: string | null): Promise<WalletDto> {
    return this.request('/api/v1/wallet/spend-cap', {
      method: 'PATCH',
      body: { monthlySpendCapMinor },
    });
  }

  public listTransactions(limit = 50): Promise<{ transactions: LedgerTransactionDto[] }> {
    return this.request(`/api/v1/transactions?limit=${limit}`);
  }

  // Usage
  public getUsage(limit = 50): Promise<UsageSummaryDto> {
    return this.request(`/api/v1/usage?limit=${limit}`);
  }

  // API Keys
  public listApiKeys(): Promise<{ apiKeys: ApiKeyDto[] }> {
    return this.request('/api/v1/api-keys');
  }

  public createApiKey(input: {
    name: string;
    rateLimitRpm: number;
    spendCapMinor: string;
  }): Promise<{ apiKey: ApiKeyDto; secretKeyOnce: string }> {
    return this.request('/api/v1/api-keys', { method: 'POST', body: input });
  }

  public updateApiKey(
    id: string,
    patch: { status?: 'ACTIVE' | 'PAUSED' | 'REVOKED'; rateLimitRpm?: number; spendCapMinor?: string },
  ): Promise<{ apiKey: ApiKeyDto }> {
    return this.request(`/api/v1/api-keys/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: patch,
    });
  }

  // Chat & Compare (real backend routes; returns 501 PROVIDER_NOT_CONNECTED when provider is unconfigured)
  public submitChat(
    input: {
      profile?: RoutingProfile;
      modelCode?: string;
      maxOutputTokens: number;
      stream: boolean;
      messages: Array<{ role: 'system' | 'user' | 'assistant'; text: string; hasImage?: boolean }>;
    },
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<{
    requestId: string;
    providerCode?: string;
    modelCode?: string;
    outputText?: string;
    finishReason?: string;
    latencyMs?: number;
    costStatus?: string;
    financialState?: string;
    estimatedCostMinor?: string | null;
    currency?: string;
    correlationId?: string;
    state?: string;
  }> {
    return this.request('/api/v1/chat', {
      method: 'POST',
      body: { ...input, idempotencyKey },
      idempotencyKey,
      signal,
    });
  }

  public submitCompare(
    input: {
      modelCodes: [string, string];
      maxOutputTokens: number;
      prompt: string;
    },
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<unknown> {
    return this.request('/api/v1/compare', {
      method: 'POST',
      body: { ...input, idempotencyKey },
      idempotencyKey,
      signal,
    });
  }

  // Tiered Voice Quotas & Rolling 24-Hour Entitlement
  public getVoiceEntitlement(): Promise<VoiceEntitlementDto> {
    return this.request('/api/v1/voice/entitlement');
  }

  public preflightVoiceSession(input: {
    voiceModelCode: string;
    requestedSeconds: number;
  }): Promise<VoicePreflightDto> {
    return this.request('/api/v1/voice/sessions/preflight', {
      method: 'POST',
      body: input,
    });
  }

  public reserveVoiceSession(
    input: {
      voiceModelCode: string;
      requestedSeconds: number;
      allowPaidOverage: boolean;
    },
    idempotencyKey: string,
  ): Promise<{
    sessionId: string;
    status: string;
    voiceModelCode: string;
    reservedIncludedSeconds: number;
    reservedOverageSeconds: number;
    estimatedOverageCostMinor: string;
    currency: 'IRR_TOMAN';
    reservationExpiresAt: string;
    replayed: boolean;
  }> {
    return this.request('/api/v1/voice/sessions/reserve', {
      method: 'POST',
      body: { ...input, idempotencyKey },
      idempotencyKey,
    });
  }

  // Admin Voice Policy Controls (requires ADMIN RBAC permission)
  public listAdminVoicePolicies(): Promise<AdminVoicePoliciesResponseDto> {
    return this.request('/api/v1/admin/voice/policies');
  }

  public updateAdminVoicePolicy(
    tierCode: SubscriptionTierCode,
    patch: {
      displayName?: string;
      includedMinutes?: number;
      rollingWindowHours?: number;
      maxSessionMinutes?: number;
      overagePricePerMinuteMinor?: string;
      allowPaidOverage?: boolean;
      allowedVoiceModelCodes?: string[];
    },
  ): Promise<{ policy: VoiceTierPolicyDto }> {
    return this.request(`/api/v1/admin/voice/policies/${encodeURIComponent(tierCode)}`, {
      method: 'PATCH',
      body: patch,
    });
  }

  public updateAdminUserSubscription(
    userId: string,
    tierCode: SubscriptionTierCode,
    options?: { reason?: string; purchaseAmountMinor?: string },
  ): Promise<{
    subscription: {
      userId: string;
      tierCode: SubscriptionTierCode;
      effectiveFrom: string;
      snapshotId: string;
    };
  }> {
    return this.request(`/api/v1/admin/users/${encodeURIComponent(userId)}/subscription`, {
      method: 'PATCH',
      body: { tierCode, ...options },
    });
  }

  // Independent Image & Video Generation Entitlements & Subscription Snapshots
  public getMediaEntitlement(): Promise<MediaEntitlementDto> {
    return this.request('/api/v1/media/entitlement');
  }

  public getSubscriptionHistory(): Promise<{ snapshots: SubscriptionSnapshotDto[] }> {
    return this.request('/api/v1/subscriptions/history');
  }

  public preflightMediaGeneration(input: {
    mediaType: MediaGenerationType;
    modelCode?: string;
  }): Promise<MediaPreflightDto> {
    return this.request('/api/v1/media/generations/preflight', {
      method: 'POST',
      body: input,
    });
  }

  public listAdminMediaPolicies(): Promise<AdminMediaPoliciesResponseDto> {
    return this.request('/api/v1/admin/media/policies');
  }

  public updateAdminMediaPolicy(
    tierCode: SubscriptionTierCode,
    patch: {
      imageEnabled?: boolean;
      imageQuotaLimit?: number;
      imageResetPeriodHours?: number;
      imageOveragePriceMinor?: string;
      imageAllowPaidOverage?: boolean;
      videoEnabled?: boolean;
      videoQuotaLimit?: number;
      videoResetPeriodHours?: number;
      videoOveragePriceMinor?: string;
      videoAllowPaidOverage?: boolean;
    },
  ): Promise<{ policy: MediaTierPolicyDto }> {
    return this.request(`/api/v1/admin/media/policies/${encodeURIComponent(tierCode)}`, {
      method: 'PATCH',
      body: patch,
    });
  }

  // ---- AIinALL Code Studio ----

  public getCodeStudioEntitlement(): Promise<CodeStudioEntitlementDto> {
    return this.request('/api/v1/code-studio/entitlement');
  }

  public listCodeStudioWorkspaces(): Promise<{ workspaces: CodeStudioWorkspaceDto[] }> {
    return this.request('/api/v1/code-studio/workspaces');
  }

  public createCodeStudioWorkspace(input: {
    name: string;
    description?: string;
    primaryLanguage?: string;
    template?: 'node-ts-bugfix' | 'python-unittest' | 'blank';
  }): Promise<{ workspace: CodeStudioWorkspaceDto; tree: CodeStudioTreeNodeDto[] }> {
    return this.request('/api/v1/code-studio/workspaces', {
      method: 'POST',
      body: input,
    });
  }

  public getCodeStudioWorkspaceDetail(workspaceId: string): Promise<{
    workspace: CodeStudioWorkspaceDto;
    tree: CodeStudioTreeNodeDto[];
    runs: CodeStudioRunRecordDto[];
    sizeBytes: number;
  }> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}`);
  }

  public deleteCodeStudioWorkspace(workspaceId: string): Promise<{ deleted: boolean }> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}`, {
      method: 'DELETE',
    });
  }

  public readCodeStudioFile(
    workspaceId: string,
    filePath: string,
  ): Promise<{ path: string; content: string; language: string; sizeBytes: number }> {
    return this.request(
      `/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/file?path=${encodeURIComponent(filePath)}`,
    );
  }

  public saveCodeStudioFile(
    workspaceId: string,
    input: { path: string; content: string; summary?: string },
  ): Promise<{
    path: string;
    sizeBytes: number;
    unifiedDiff: string;
    changeId: string;
    tree: CodeStudioTreeNodeDto[];
    memory: CodeStudioWorkspaceMemoryDto;
  }> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/file`, {
      method: 'POST',
      body: input,
    });
  }

  public createCodeStudioDirectory(
    workspaceId: string,
    dirPath: string,
  ): Promise<{ path: string; tree: CodeStudioTreeNodeDto[] }> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/mkdir`, {
      method: 'POST',
      body: { path: dirPath },
    });
  }

  public deleteCodeStudioPath(
    workspaceId: string,
    relPath: string,
  ): Promise<{ tree: CodeStudioTreeNodeDto[] }> {
    return this.request(
      `/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/path?path=${encodeURIComponent(relPath)}`,
      { method: 'DELETE' },
    );
  }

  public searchCodeStudioWorkspace(
    workspaceId: string,
    q: string,
  ): Promise<{ query: string; matches: Array<{ path: string; line: number; column: number; snippet: string }> }> {
    return this.request(
      `/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/search?q=${encodeURIComponent(q)}`,
    );
  }

  public uploadCodeStudioFiles(
    workspaceId: string,
    files: Array<{ path: string; content: string }>,
  ): Promise<{ uploaded: string[]; tree: CodeStudioTreeNodeDto[]; memory: CodeStudioWorkspaceMemoryDto }> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/upload`, {
      method: 'POST',
      body: { files },
    });
  }

  public exportCodeStudioWorkspace(workspaceId: string): Promise<{
    workspaceName: string;
    exportedAt: string;
    fileCount: number;
    files: Array<{ path: string; content: string; language: string }>;
  }> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/export`);
  }

  public runCodeStudioCommand(
    workspaceId: string,
    command: string,
  ): Promise<{
    run: CodeStudioRunRecordDto;
    result: CodeStudioSandboxResultDto;
    memory: CodeStudioWorkspaceMemoryDto;
  }> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/run`, {
      method: 'POST',
      body: { command },
    });
  }

  public runCodeStudioAgent(
    workspaceId: string,
    input: {
      prompt: string;
      activeFilePath?: string;
      preferredModelCode?: string;
      fallbackModelCode?: string;
      locale?: string;
      latestTerminalOutput?: string;
    },
  ): Promise<CodeStudioAgentResultDto> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/agent`, {
      method: 'POST',
      body: input,
    });
  }

  public applyCodeStudioPatch(
    workspaceId: string,
    input: {
      summary: string;
      approvedByUser: boolean;
      edits: Array<{ path: string; newContent: string }>;
    },
  ): Promise<{
    changeId: string;
    appliedFiles: Array<{ path: string; unifiedDiff: string }>;
    tree: CodeStudioTreeNodeDto[];
    memory: CodeStudioWorkspaceMemoryDto;
  }> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/apply-patch`, {
      method: 'POST',
      body: input,
    });
  }

  public rollbackCodeStudioChange(
    workspaceId: string,
    changeId: string,
  ): Promise<{
    changeId: string;
    restoredPaths: string[];
    tree: CodeStudioTreeNodeDto[];
    memory: CodeStudioWorkspaceMemoryDto;
  }> {
    return this.request(
      `/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/rollback/${encodeURIComponent(changeId)}`,
      { method: 'POST' },
    );
  }

  public researchCodeStudioDocs(
    workspaceId: string,
    input: { query: string; locale?: string },
  ): Promise<CodeStudioResearchResultDto> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/research`, {
      method: 'POST',
      body: input,
    });
  }

  public updateCodeStudioMemory(
    workspaceId: string,
    patch: {
      addDecision?: { title: string; detail: string };
      addTask?: { title: string };
      toggleTaskId?: string;
    },
  ): Promise<{ memory: CodeStudioWorkspaceMemoryDto }> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/memory`, {
      method: 'PATCH',
      body: patch,
    });
  }

  public getCodeStudioGitHubStatus(): Promise<CodeStudioGitHubStatusDto> {
    return this.request('/api/v1/code-studio/github/status');
  }

  public getCodeStudioGitHubAuthUrl(): Promise<{ url: string; redirectUri: string }> {
    return this.request('/api/v1/code-studio/github/auth-url');
  }

  public disconnectCodeStudioGitHub(): Promise<{ connected: boolean }> {
    return this.request('/api/v1/code-studio/github/disconnect', { method: 'POST' });
  }

  public listCodeStudioGitHubRepos(): Promise<{ repos: CodeStudioGitHubRepoDto[] }> {
    return this.request('/api/v1/code-studio/github/repos');
  }

  public importCodeStudioGitHubRepo(input: {
    owner: string;
    repo: string;
    branch?: string;
  }): Promise<{ workspace: CodeStudioWorkspaceDto; tree: CodeStudioTreeNodeDto[]; importedFiles: number }> {
    return this.request('/api/v1/code-studio/github/import', {
      method: 'POST',
      body: input,
    });
  }

  public listCodeStudioGitHubIssues(
    workspaceId: string,
  ): Promise<{ owner: string; repo: string; items: CodeStudioGitHubIssueDto[] }> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/github/issues`);
  }

  public pushCodeStudioGitHubBranch(
    workspaceId: string,
    input: {
      workingBranch?: string;
      commitMessage: string;
      filePaths: string[];
      confirmCreatePr: boolean;
      prTitle?: string;
      prBody?: string;
    },
  ): Promise<{
    workingBranch: string;
    baseBranch: string;
    committedFiles: string[];
    pullRequest: { number: number; htmlUrl: string; title: string } | null;
  }> {
    return this.request(`/api/v1/code-studio/workspaces/${encodeURIComponent(workspaceId)}/github/push-pr`, {
      method: 'POST',
      body: input,
    });
  }

  public listAdminCodeStudioPolicies(): Promise<{ policies: CodeStudioTierPolicyDto[] }> {
    return this.request('/api/v1/admin/code-studio/policies');
  }

  public updateAdminCodeStudioPolicy(
    tierCode: SubscriptionTierCode,
    patch: Partial<{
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
    }>,
  ): Promise<{ policy: CodeStudioTierPolicyDto }> {
    return this.request(`/api/v1/admin/code-studio/policies/${encodeURIComponent(tierCode)}`, {
      method: 'PATCH',
      body: patch,
    });
  }

  // ---- Admin Control Center APIs ----

  public getAdminAccess(): Promise<AdminAccessDto> {
    return this.request('/api/v1/admin/access');
  }

  public getAdminDashboard(): Promise<AdminDashboardDto> {
    return this.request('/api/v1/admin/dashboard');
  }

  public listAdminAlerts(): Promise<{ generatedAt: string; alerts: AdminOperationalAlertDto[] }> {
    return this.request('/api/v1/admin/alerts');
  }

  public listAdminUsers(params?: {
    search?: string;
    status?: 'active' | 'suspended' | 'all';
    role?: string;
    tier?: SubscriptionTierCode;
    page?: number;
    pageSize?: number;
  }): Promise<{ users: AdminUserListItemDto[]; pagination: AdminPaginationDto }> {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.status && params.status !== 'all') q.set('status', params.status);
    if (params?.role) q.set('role', params.role);
    if (params?.tier) q.set('tier', params.tier);
    if (params?.page) q.set('page', String(params.page));
    if (params?.pageSize) q.set('pageSize', String(params.pageSize));
    const qs = q.toString();
    return this.request(`/api/v1/admin/users${qs ? `?${qs}` : ''}`);
  }

  public getAdminUserDetail(userId: string): Promise<AdminUserDetailDto> {
    return this.request(`/api/v1/admin/users/${encodeURIComponent(userId)}`);
  }

  public updateAdminUserStatus(
    userId: string,
    input: { isActive: boolean; reason?: string; restrictions?: Record<string, unknown> | null },
  ): Promise<{ user: AdminUserDetailDto['user']; revokedSessions: number }> {
    return this.request(`/api/v1/admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      body: input,
    });
  }

  public replaceAdminUserRoles(
    userId: string,
    roles: string[],
  ): Promise<{ userId: string; previousRoles: string[]; roles: string[] }> {
    return this.request(`/api/v1/admin/users/${encodeURIComponent(userId)}/roles`, {
      method: 'PUT',
      body: { roles },
    });
  }

  public listAdminRoles(): Promise<{ roles: AdminRoleMatrixItemDto[] }> {
    return this.request('/api/v1/admin/roles');
  }

  public listAdminSubscriptionPlans(): Promise<{ plans: AdminSubscriptionPlanDto[] }> {
    return this.request('/api/v1/admin/subscriptions/plans');
  }

  public updateAdminSubscriptionPlan(
    tierCode: SubscriptionTierCode,
    patch: Partial<{
      displayName: string;
      description: string;
      priceIrrMinor: string;
      priceUsdCents: number;
      durationDays: number;
      chatDailyLimit: number;
      apiRpmLimit: number;
      marketingEnabled: boolean;
      codeStudioEnabled: boolean;
      allowedModelCodes: string[];
      features: string[];
      effectiveFrom: string;
      isActive: boolean;
    }>,
  ): Promise<{ plan: AdminSubscriptionPlanDto; historicalSnapshotsPreserved: boolean }> {
    return this.request(`/api/v1/admin/subscriptions/plans/${encodeURIComponent(tierCode)}`, {
      method: 'PATCH',
      body: patch,
    });
  }

  public listAdminModels(): Promise<{ models: AdminModelCatalogItemDto[] }> {
    return this.request('/api/v1/admin/models');
  }

  public createAdminModel(input: {
    code: string;
    displayName: string;
    routingProfile: RoutingProfile;
    contextWindow: number;
    supportsVision: boolean;
    supportsStreaming: boolean;
    isActive: boolean;
    hubCategory: ModelHubCategory;
    providerName: string;
    pointsCost: number;
    inputPricePer1MMinor: string;
    outputPricePer1MMinor: string;
    overheadPerReqMinor: string;
  }): Promise<{ model: AdminModelCatalogItemDto }> {
    return this.request('/api/v1/admin/models', { method: 'POST', body: input });
  }

  public updateAdminModel(
    modelId: string,
    patch: Partial<{
      displayName: string;
      routingProfile: RoutingProfile;
      contextWindow: number;
      supportsVision: boolean;
      supportsStreaming: boolean;
      isActive: boolean;
      hubCategory: ModelHubCategory;
      providerName: string;
      pointsCost: number;
      pricing: {
        inputPricePer1MMinor: string;
        outputPricePer1MMinor: string;
        overheadPerReqMinor: string;
      };
    }>,
  ): Promise<{ model: AdminModelCatalogItemDto }> {
    return this.request(`/api/v1/admin/models/${encodeURIComponent(modelId)}`, {
      method: 'PATCH',
      body: patch,
    });
  }

  public listAdminProviders(): Promise<{
    providers: AdminProviderItemDto[];
    runtimeHealthReports: AdminDashboardDto['providers']['healthReports'];
    recordedVoiceProviderCostMinor: string;
  }> {
    return this.request('/api/v1/admin/providers');
  }

  public upsertAdminProvider(input: {
    code: string;
    displayName: string;
    baseUrl: string | null;
    isEnabled: boolean;
  }): Promise<{ provider: AdminProviderItemDto }> {
    return this.request('/api/v1/admin/providers', { method: 'POST', body: input });
  }

  public updateAdminProvider(
    providerId: string,
    patch: Partial<{ displayName: string; baseUrl: string | null; isEnabled: boolean }>,
  ): Promise<{ provider: AdminProviderItemDto }> {
    return this.request(`/api/v1/admin/providers/${encodeURIComponent(providerId)}`, {
      method: 'PATCH',
      body: patch,
    });
  }

  public getAdminRoutingPolicy(): Promise<{ policy: AdminRoutingPolicyDto }> {
    return this.request('/api/v1/admin/routing/policy');
  }

  public updateAdminRoutingPolicy(input: {
    strategy: RoutingStrategy;
    primaryModelCode: string;
    fallbackModelCodes: string[];
    providerPriority: string[];
    timeoutMs: number;
    maxRetries: number;
    circuitBreakerThreshold: number;
    allowCrossProviderFallback: boolean;
  }): Promise<{ policy: AdminRoutingPolicyDto }> {
    return this.request('/api/v1/admin/routing/policy', { method: 'PATCH', body: input });
  }

  public getAdminFinanceSummary(): Promise<AdminFinanceSummaryDto> {
    return this.request('/api/v1/admin/finance/summary');
  }

  public listAdminFinanceTransactions(params?: {
    transactionType?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ transactions: AdminFinanceTransactionDto[]; pagination: AdminPaginationDto }> {
    const q = new URLSearchParams();
    if (params?.transactionType) q.set('transactionType', params.transactionType);
    if (params?.page) q.set('page', String(params.page));
    if (params?.pageSize) q.set('pageSize', String(params.pageSize));
    const qs = q.toString();
    return this.request(`/api/v1/admin/finance/transactions${qs ? `?${qs}` : ''}`);
  }

  public createAdminCompensatingAdjustment(input: {
    userId: string;
    direction: 'CREDIT_USER' | 'DEBIT_USER';
    amountMinor: string;
    idempotencyKey: string;
    referenceId: string;
    reason: string;
  }): Promise<{
    replayed: boolean;
    wallet: { id: string; userId: string; availableMinor: string; reservedMinor: string };
    transaction: { id: string; idempotencyKey: string; referenceId: string };
  }> {
    return this.request('/api/v1/admin/finance/adjustments', { method: 'POST', body: input });
  }

  public listAdminUnresolvedRequests(): Promise<{
    requests: Array<{
      id: string;
      userId: string;
      walletId: string;
      state: string;
      reservedAmountMinor: string;
      currency: 'IRR_TOMAN';
      errorCode: string | null;
      errorMessage: string | null;
      createdAt: string;
    }>;
  }> {
    return this.request('/api/v1/admin/requests/unresolved');
  }

  public reconcileAdminRequest(
    requestId: string,
    input:
      | { resolution: 'SETTLE'; actualCostMinor: string; notes: string; idempotencyKey: string }
      | { resolution: 'RELEASE'; notes: string; idempotencyKey: string },
  ): Promise<{ requestId: string; state: string; replayed: boolean }> {
    return this.request(`/api/v1/admin/requests/${encodeURIComponent(requestId)}/reconcile`, {
      method: 'POST',
      body: input,
    });
  }

  public getAdminMarketingOverview(): Promise<AdminMarketingOverviewDto> {
    return this.request('/api/v1/admin/marketing/overview');
  }

  public updateAdminMarketingPolicy(
    tierCode: SubscriptionTierCode,
    patch: Partial<{
      includedCampaigns: number;
      includedImages: number;
      includedReels: number;
      includedVideoMinutes: number;
      allowPaidOverage: boolean;
      watermarkRemovalAllowed: boolean;
      pricePerPointMinor: string;
    }>,
  ): Promise<{ policy: AdminMarketingOverviewDto['tierPolicies'][number] }> {
    return this.request(`/api/v1/admin/marketing/policies/${encodeURIComponent(tierCode)}`, {
      method: 'PATCH',
      body: patch,
    });
  }

  public listAdminSystemConfigs(): Promise<{ configs: AdminSystemConfigItemDto[] }> {
    return this.request('/api/v1/admin/config');
  }

  public updateAdminSystemConfig(
    key: string,
    input: {
      value: unknown;
      category?: SystemConfigCategory;
      description?: string;
    },
  ): Promise<{ config: AdminSystemConfigItemDto }> {
    return this.request(`/api/v1/admin/config/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      body: input,
    });
  }

  public listAdminAuditLogs(params?: {
    search?: string;
    outcome?: 'SUCCESS' | 'DENIED' | 'FAILURE';
    resourceType?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ auditLogs: AdminAuditLogDto[]; pagination: AdminPaginationDto }> {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.outcome) q.set('outcome', params.outcome);
    if (params?.resourceType) q.set('resourceType', params.resourceType);
    if (params?.page) q.set('page', String(params.page));
    if (params?.pageSize) q.set('pageSize', String(params.pageSize));
    const qs = q.toString();
    return this.request(`/api/v1/admin/audit-logs${qs ? `?${qs}` : ''}`);
  }

  // --- Iranian AI Hub & Free/Open Models ---
  public listIranianHubProviders(params?: {
    search?: string;
    modality?: string;
    connectionMethod?: string;
    pricingModel?: string;
    directApiOnly?: boolean;
  }): Promise<{ count: number; providers: Array<Record<string, any>> }> {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.modality) q.set('modality', params.modality);
    if (params?.connectionMethod) q.set('connectionMethod', params.connectionMethod);
    if (params?.pricingModel) q.set('pricingModel', params.pricingModel);
    if (params?.directApiOnly) q.set('directApiOnly', 'true');
    const qs = q.toString();
    return this.request(`/api/v1/iranian-ai-hub/providers${qs ? `?${qs}` : ''}`, { authenticated: false });
  }

  public listIranianHubOpenModels(params?: {
    search?: string;
    accessCategory?: string;
    productionOnly?: boolean;
  }): Promise<{ count: number; models: Array<Record<string, any>> }> {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.accessCategory) q.set('accessCategory', params.accessCategory);
    if (params?.productionOnly) q.set('productionOnly', 'true');
    const qs = q.toString();
    return this.request(`/api/v1/iranian-ai-hub/open-models${qs ? `?${qs}` : ''}`, { authenticated: false });
  }

  public getIranianHubComparison(): Promise<{
    providers: Array<Record<string, any>>;
    summary: Record<string, number>;
  }> {
    return this.request('/api/v1/iranian-ai-hub/compare', { authenticated: false });
  }

  // --- Iranian AI Network & Solidarity Manifesto ---
  public getIranianAiManifesto(): Promise<{ manifesto: Record<string, any> }> {
    return this.request('/api/v1/iranian-ai-hub/manifesto', { authenticated: false });
  }

  public listIranianAiNetwork(params?: {
    search?: string;
    actorType?: string;
    country?: 'IRAN' | 'GLOBAL';
    serviceType?: string;
    connectionStatus?: string;
  }): Promise<{
    count: number;
    profiles: Array<Record<string, any>>;
    summary: Record<string, number>;
  }> {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.actorType && params.actorType !== 'ALL') q.set('actorType', params.actorType);
    if (params?.country && params.country !== ('ALL' as any)) q.set('country', params.country);
    if (params?.serviceType && params.serviceType !== 'ALL') q.set('serviceType', params.serviceType);
    if (params?.connectionStatus && params.connectionStatus !== 'ALL') {
      q.set('connectionStatus', params.connectionStatus);
    }
    const qs = q.toString();
    return this.request(`/api/v1/iranian-ai-hub/network${qs ? `?${qs}` : ''}`, { authenticated: false });
  }

  public submitIranianNetworkRequest(body: {
    requestType: string;
    organizationName: string;
    contactName: string;
    contactEmailOrHandle: string;
    officialWebsite: string;
    apiDocsUrl?: string | null;
    actorType: string;
    country: 'IRAN' | 'GLOBAL';
    summary: string;
    evidenceUrls?: string[];
    requestedProfileId?: string | null;
  }): Promise<{ request: Record<string, any> }> {
    return this.request('/api/v1/iranian-ai-hub/network/requests', {
      method: 'POST',
      body,
    });
  }

  public listMyIranianNetworkRequests(): Promise<{
    count: number;
    requests: Array<Record<string, any>>;
  }> {
    return this.request('/api/v1/iranian-ai-hub/network/requests/mine');
  }

  public listAdminIranianNetworkRequests(status?: string): Promise<{
    count: number;
    requests: Array<Record<string, any>>;
  }> {
    const qs = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
    return this.request(`/api/v1/iranian-ai-hub/network/admin/requests${qs}`);
  }

  public reviewIranianNetworkRequest(
    id: string,
    body: { moderationStatus: string; adminReviewNote?: string | null },
  ): Promise<{ request: Record<string, any> }> {
    return this.request(`/api/v1/iranian-ai-hub/network/admin/requests/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body,
    });
  }


  public getIranianMediaEditCatalog(operation?: string): Promise<{
    freeOpenEngines: Array<Record<string, any>>;
    iranianMediaProviders: Array<Record<string, any>>;
    registeredConnectors: Array<Record<string, any>>;
    summary: Record<string, number>;
  }> {
    const qs = operation && operation !== 'ALL' ? `?operation=${encodeURIComponent(operation)}` : '';
    return this.request(`/api/v1/iranian-ai-hub/media-edit/catalog${qs}`, { authenticated: false });
  }

  public registerIranianMediaConnector(body: {
    code: string;
    displayName: string;
    kind: 'OPEN_WEIGHT_SELF_HOSTED' | 'IRANIAN_FREE_API' | 'IRANIAN_PAID_API' | 'OFFICIAL_WEB_TOOL';
    baseUrl: string;
    authMode: 'NONE' | 'BEARER' | 'X_API_KEY';
    apiKey?: string | null;
    supportedOperations: string[];
    freeTierNote?: string | null;
  }): Promise<{ connector: Record<string, any> }> {
    return this.request('/api/v1/iranian-ai-hub/media-edit/connectors', {
      method: 'POST',
      body,
    });
  }

  public testIranianMediaConnector(id: string): Promise<{ connector: Record<string, any> }> {
    return this.request(`/api/v1/iranian-ai-hub/media-edit/connectors/${encodeURIComponent(id)}/test`, {
      method: 'POST',
      body: {},
    });
  }

  public removeIranianMediaConnector(id: string): Promise<{ deleted: boolean }> {
    return this.request(`/api/v1/iranian-ai-hub/media-edit/connectors/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  // --- Telegram Bot & Webhook Integration ---
  public getTelegramStatus(): Promise<{
    status: 'LIVE' | 'BLOCKED' | 'NOT_CONFIGURED';
    configuredUrl: string | null;
    hasBotToken: boolean;
    hasWebhookSecret: boolean;
    reason: string;
  }> {
    return this.request('/api/v1/integrations/telegram/status', { authenticated: false });
  }

  public getTelegramLink(): Promise<{
    linked: boolean;
    link: {
      telegramUserId: string;
      telegramUsername: string | null;
      locale: 'fa' | 'en';
      preferredProfile: RoutingProfile;
      notificationsEnabled: boolean;
      lowBalanceAlerts: boolean;
      linkedAt: string;
    } | null;
  }> {
    return this.request('/api/v1/integrations/telegram/link');
  }

  public createTelegramLinkToken(): Promise<{
    token: string;
    expiresAt: string;
    commandExample: string;
  }> {
    return this.request('/api/v1/integrations/telegram/link-token', { method: 'POST', body: {} });
  }

  public unlinkTelegram(): Promise<{ unlinked: boolean }> {
    return this.request('/api/v1/integrations/telegram/link', { method: 'DELETE' });
  }

  public updateTelegramSettings(patch: {
    locale?: 'fa' | 'en';
    notificationsEnabled?: boolean;
    lowBalanceAlerts?: boolean;
  }): Promise<{ link: Record<string, any> }> {
    return this.request('/api/v1/integrations/telegram/settings', { method: 'PATCH', body: patch });
  }

  // --- Smart Cost Advisor, Workflows & Arena ---
  public listAdvisorWorkflows(): Promise<{ count: number; workflows: TaskWorkflowTemplateDto[] }> {
    return this.request('/api/v1/advisor/workflows', { authenticated: false });
  }

  public getAdvisorStatus(): Promise<AdvisorStatusBoardDto> {
    return this.request('/api/v1/advisor/status', { authenticated: false });
  }

  public estimateAdvisorCost(body: {
    prompt: string;
    maxOutputTokens: number;
    selectedModelCode?: string;
  }): Promise<CostEstimateResultDto> {
    return this.request('/api/v1/advisor/estimate', {
      method: 'POST',
      body,
    });
  }

  public getArenaLeaderboard(): Promise<ArenaLeaderboardDto> {
    return this.request('/api/v1/advisor/arena/leaderboard', { authenticated: false });
  }

  public recordArenaVote(body: {
    winnerModelCode: string;
    loserModelCode: string;
    language: 'fa' | 'en';
    taskCategory: string;
    latencyWinnerMs?: number | null;
    costWinnerMinor?: string | null;
  }): Promise<{ vote: Record<string, unknown> }> {
    return this.request('/api/v1/advisor/arena/vote', {
      method: 'POST',
      body,
    });
  }

  // --- AIinALL Ecosystem, Specialized Departments & 12-Day Verified Reviews ---
  public getEcosystemOverview(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/overview');
  }

  public listEcosystemDepartments(tier?: 'PLUS' | 'PRO'): Promise<{
    count: number;
    departments: Array<Record<string, any>>;
  }> {
    const qs = tier ? `?tier=${encodeURIComponent(tier)}` : '';
    return this.request(`/api/v1/ecosystem/departments${qs}`, { authenticated: false });
  }

  public getEcosystemDepartmentDetail(code: string): Promise<{
    department: Record<string, any>;
    reviews: Record<string, any>;
  }> {
    return this.request(`/api/v1/ecosystem/departments/${encodeURIComponent(code)}`, { authenticated: false });
  }

  public getEcosystemDepartmentReviews(code: string): Promise<Record<string, any>> {
    return this.request(`/api/v1/ecosystem/departments/${encodeURIComponent(code)}/reviews`, { authenticated: false });
  }

  public getEcosystemCreativeServices(): Promise<{
    userTier: SubscriptionTierCode;
    services: Array<Record<string, any>>;
  }> {
    return this.request('/api/v1/ecosystem/creative-services');
  }

  public planEcosystemCouncil(
    code: string,
    body: { budgetMode: 'economy' | 'balanced' | 'full_council'; taskType: string },
  ): Promise<{ plan: Record<string, any> }> {
    return this.request(`/api/v1/ecosystem/councils/${encodeURIComponent(code)}/plan`, {
      method: 'POST',
      body,
    });
  }

  public startEcosystemConsultation(body: {
    departmentCode: string;
    intakeData: Record<string, string | number>;
    initialMessage?: string;
  }): Promise<{ consultation: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/consultations', {
      method: 'POST',
      body,
    });
  }

  public listEcosystemConsultations(): Promise<{
    count: number;
    consultations: Array<Record<string, any>>;
  }> {
    return this.request('/api/v1/ecosystem/consultations');
  }

  public completeEcosystemConsultation(
    consultationId: string,
    feedbackScore?: number,
  ): Promise<{ consultation: Record<string, any> }> {
    return this.request(`/api/v1/ecosystem/consultations/${encodeURIComponent(consultationId)}/complete`, {
      method: 'POST',
      body: feedbackScore ? { feedbackScore } : {},
    });
  }

  public submitEcosystemReview(
    departmentCode: string,
    body: {
      consultationId: string;
      chosenPublicName?: string | null;
      rating: number;
      title: string;
      body: string;
    },
  ): Promise<{ review: Record<string, any> }> {
    return this.request(`/api/v1/ecosystem/departments/${encodeURIComponent(departmentCode)}/reviews`, {
      method: 'POST',
      body,
    });
  }

  public getEcosystemAnalytics(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/analytics');
  }

  // --- Department 01: Career Guidance & Professional Development ---
  public getCareerOverview(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/career/overview');
  }

  public getCareerPrivacy(): Promise<{ preferences: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/career/privacy');
  }

  public updateCareerPrivacy(body: { allowMemory: boolean; allowModelTraining: boolean }): Promise<{ preferences: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/career/privacy', { method: 'PUT', body });
  }

  public exportCareerData(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/career/export');
  }

  public deleteCareerData(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/career/data', { method: 'DELETE' });
  }

  public assessCareerPath(body: {
    interests: string[];
    currentSkills: string[];
    targetRole: string;
    yearsExperience: number;
    language: 'fa' | 'en';
  }): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/career/assess', { method: 'POST', body });
  }

  public listCareerResumes(): Promise<{ count: number; resumes: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/career/resumes');
  }

  public createCareerResume(body: Record<string, any>): Promise<{ resume: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/career/resumes', { method: 'POST', body });
  }

  public analyzeJobDescription(body: {
    jobDescription: string;
    userSkills: string[];
    resumeId?: string;
    detailed?: boolean;
  }): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/career/jd-analyze', { method: 'POST', body });
  }

  public startCareerInterview(body: {
    profession: string;
    interviewType: 'TECHNICAL' | 'BEHAVIORAL' | 'HR' | 'EXECUTIVE';
    language: 'fa' | 'en';
  }): Promise<{ session: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/career/interviews', { method: 'POST', body });
  }

  public answerCareerInterview(
    sessionId: string,
    body: { questionId: string; answer: string },
  ): Promise<{ session: Record<string, any> }> {
    return this.request(`/api/v1/ecosystem/career/interviews/${encodeURIComponent(sessionId)}/answer`, {
      method: 'POST',
      body,
    });
  }

  public calculateFreelanceRate(body: {
    monthlyIncomeTarget: number;
    monthlyExpenses: number;
    taxAndBufferPct: number;
    billableHoursPerWeek: number;
    weeksPerMonth: number;
    currency: string;
  }): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/career/freelance/rate-calculator', { method: 'POST', body });
  }

  // --- Department 02: Business, Trade & Investment Intelligence ---
  public getBusinessOverview(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/business/overview');
  }

  public calculateUnitEconomics(body: {
    unitPrice: number;
    variableCostPerUnit: number;
    fixedMonthlyCosts: number;
    expectedMonthlyUnits: number;
    currency: string;
  }): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/business/unit-economics', { method: 'POST', body });
  }

  public runBusinessScenarios(body: {
    unitPrice: number;
    variableCostPerUnit: number;
    fixedMonthlyCosts: number;
    baseMonthlyUnits: number;
    currency: string;
  }): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/business/scenarios', { method: 'POST', body });
  }

  public createBusinessPlan(body: {
    title: string;
    language: 'fa' | 'en';
    problemStatement: string;
    targetCustomer: string;
    valueProposition: string;
    revenueModel: string;
  }): Promise<{ plan: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/business/plans', { method: 'POST', body });
  }

  public listBusinessPlans(): Promise<{ count: number; plans: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/business/plans');
  }

  public getBusinessTradeGuidance(country: string): Promise<Record<string, any>> {
    return this.request(`/api/v1/ecosystem/business/trade-guidance?country=${encodeURIComponent(country)}`);
  }

  public getBusinessRiskComparison(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/business/risk-comparison');
  }

  // --- Department 03: Education & Academic Guidance ---
  public getEducationOverview(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/education/overview');
  }

  public listEducationMajors(): Promise<{ count: number; majors: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/education/majors', { authenticated: false });
  }

  public compareEducationMajors(body: { majorCodes: string[]; interests?: string[] }): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/education/majors/compare', { method: 'POST', body });
  }

  public saveEducationProfile(body: {
    ageGroup: 'UNDER_18' | 'ADULT';
    educationLevel: 'HIGH_SCHOOL' | 'BACHELOR' | 'MASTER' | 'PHD';
    currentField: string;
    interests: string[];
    targetCountries: string[];
    preferredLanguage: 'fa' | 'en';
  }): Promise<{ profile: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/education/profile', { method: 'PUT', body });
  }

  public deleteEducationData(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/education/data', { method: 'DELETE' });
  }

  public getEducationUniversities(params?: {
    region?: string;
    degreeLevel?: string;
    detailed?: boolean;
  }): Promise<Record<string, any>> {
    const q = new URLSearchParams();
    if (params?.region) q.set('region', params.region);
    if (params?.degreeLevel) q.set('degreeLevel', params.degreeLevel);
    if (params?.detailed) q.set('detailed', 'true');
    const qs = q.toString();
    return this.request(`/api/v1/ecosystem/education/universities${qs ? `?${qs}` : ''}`);
  }

  public getEducationScholarships(params?: { region?: string; degreeLevel?: string }): Promise<Record<string, any>> {
    const q = new URLSearchParams();
    if (params?.region) q.set('region', params.region);
    if (params?.degreeLevel) q.set('degreeLevel', params.degreeLevel);
    const qs = q.toString();
    return this.request(`/api/v1/ecosystem/education/scholarships${qs ? `?${qs}` : ''}`);
  }

  public createEducationStudyPlan(body: {
    title: string;
    subjects: string[];
    hoursPerDay: number;
    daysPerWeek: number;
    horizonWeeks: number;
    language: 'fa' | 'en';
    notes?: string;
  }): Promise<{ plan: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/education/study-plans', { method: 'POST', body });
  }

  public listEducationStudyPlans(): Promise<{ count: number; plans: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/education/study-plans');
  }

  public createEducationDocument(body: {
    documentType: 'SOP' | 'MOTIVATION_LETTER' | 'ACADEMIC_CV' | 'STUDY_PLAN_LETTER' | 'RECOMMENDATION_GUIDE';
    targetProgram: string;
    language: 'fa' | 'en';
    userContext: string;
  }): Promise<{ document: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/education/documents', { method: 'POST', body });
  }

  public listEducationGoals(): Promise<{ count: number; goals: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/education/goals');
  }

  public createEducationGoal(body: {
    title: string;
    category: 'PATH_SELECTION' | 'EXAM' | 'LANGUAGE' | 'APPLICATION' | 'RESEARCH' | 'COURSEWORK';
    targetDate?: string | null;
  }): Promise<{ goal: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/education/goals', { method: 'POST', body });
  }

  public updateEducationGoal(id: string, progressPct: number): Promise<{ goal: Record<string, any> }> {
    return this.request(`/api/v1/ecosystem/education/goals/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { progressPct },
    });
  }

  public logEducationProgress(body: {
    subject: string;
    moduleCode: string;
    minutesStudied: number;
    reflection?: string;
  }): Promise<{ log: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/education/progress', { method: 'POST', body });
  }

  // ==========================================
  // DEPARTMENT 12: ADDICTION RECOVERY & FAMILY
  // ==========================================

  public getAddictionOverview(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/addiction/overview');
  }

  public getSubstanceDetail(code: string): Promise<Record<string, any>> {
    return this.request(`/api/v1/ecosystem/addiction/substances/${encodeURIComponent(code)}`);
  }

  public getAddictionPrivacy(): Promise<{ preferences: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/addiction/privacy');
  }

  public updateAddictionPrivacy(body: {
    allowMemory: boolean;
    sensitiveTopicOptIn?: boolean;
  }): Promise<{ preferences: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/addiction/privacy', { method: 'PUT', body });
  }

  public exportAddictionData(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/addiction/export');
  }

  public deleteAddictionData(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/addiction/data', { method: 'DELETE' });
  }

  public createAddictionGoal(body: {
    title: string;
    category: string;
    targetDays?: number;
  }): Promise<{ goal: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/addiction/goals', { method: 'POST', body });
  }

  public listAddictionGoals(): Promise<{ count: number; goals: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/addiction/goals');
  }

  public updateAddictionGoal(id: string, progressPct: number): Promise<{ goal: Record<string, any> }> {
    return this.request(`/api/v1/ecosystem/addiction/goals/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { progressPct },
    });
  }

  public logAddictionJournal(body: {
    audienceRole?: 'PERSON' | 'FAMILY';
    moodScale: number;
    cravingsOrStressScale: number;
    triggersIdentified?: string[];
    gratitudeOrWins?: string;
    reflectionNotes?: string;
  }): Promise<{ entry: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/addiction/journal', { method: 'POST', body });
  }

  public listAddictionJournals(): Promise<{ count: number; entries: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/addiction/journal');
  }

  public getAddictionFamilyExercises(): Promise<{ count: number; exercises: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/addiction/family/exercises');
  }

  public createAddictionCopingPlan(body: {
    title: string;
    substanceCode: string;
    identifiedTriggers: string[];
    haltChecklist: {
      hungryCoping: string;
      angryCoping: string;
      lonelyCoping: string;
      tiredCoping: string;
    };
    safeContacts?: Array<{ role: string; contactLabel: string }>;
  }): Promise<{ plan: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/addiction/coping-plans', { method: 'POST', body });
  }

  public listAddictionCopingPlans(): Promise<{ count: number; plans: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/addiction/coping-plans');
  }

  public prepareAddictionDoctorAppointment(body: {
    primaryConcerns: string[];
    durationWeeksMonths: string;
    currentWithdrawalDiscomforts?: string[];
  }): Promise<{ prep: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/addiction/doctor-prep', { method: 'POST', body });
  }

  public listAddictionDoctorPreps(): Promise<{ count: number; preps: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/addiction/doctor-prep');
  }

  public getAddictionResources(params?: { region?: string; category?: string }): Promise<Record<string, any>> {
    const q = new URLSearchParams();
    if (params?.region) q.set('region', params.region);
    if (params?.category) q.set('category', params.category);
    const qs = q.toString();
    return this.request(`/api/v1/ecosystem/addiction/resources${qs ? `?${qs}` : ''}`);
  }

  // ==========================================
  // DEPARTMENT 11: IMMIGRATION GUIDANCE & ANTI-FRAUD
  // ==========================================

  public getImmigrationOverview(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/immigration/overview');
  }

  public getImmigrationRegistries(): Promise<{ count: number; registries: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/immigration/registries');
  }

  public getImmigrationReportingChannels(): Promise<{ count: number; channels: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/immigration/reporting-channels');
  }

  public getImmigrationChecklist(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/immigration/protection-checklist');
  }

  public getImmigrationPrivacy(): Promise<{ preferences: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/immigration/privacy');
  }

  public updateImmigrationPrivacy(body: {
    allowMemory: boolean;
    autoRedactPassportNumbers?: boolean;
  }): Promise<{ preferences: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/immigration/privacy', { method: 'PUT', body });
  }

  public exportImmigrationData(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/immigration/export');
  }

  public deleteImmigrationData(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/immigration/data', { method: 'DELETE' });
  }

  public verifyImmigrationProvider(body: {
    country: string;
    providerName: string;
    claimedLicenseNumber: string;
  }): Promise<{ verification: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/immigration/verify-provider', { method: 'POST', body });
  }

  public listImmigrationProviderChecks(): Promise<{ count: number; checks: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/immigration/verify-provider');
  }

  public analyzeImmigrationScam(body: { textToAnalyze: string }): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/immigration/scam-analyzer', { method: 'POST', body });
  }

  public reviewImmigrationContract(body: { contractText: string }): Promise<{ review: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/immigration/contract-review', { method: 'POST', body });
  }

  public createImmigrationFraudReport(body: {
    targetAgencyName: string;
    incidentType: string;
    amountLostMinor?: string | null;
    currency?: string;
    timelineNotes: string;
  }): Promise<{ report: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/immigration/fraud-report', { method: 'POST', body });
  }

  public listImmigrationFraudReports(): Promise<{ count: number; reports: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/immigration/fraud-report');
  }

  // ==========================================
  // DEPARTMENT 10: VISA INTERVIEW & APPLICATION SUPPORT
  // ==========================================

  public getVisaOverview(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/visa/overview');
  }

  public getVisaQuestions(params?: { country?: string; category?: string }): Promise<{ count: number; questions: Array<Record<string, any>> }> {
    const q = new URLSearchParams();
    if (params?.country) q.set('country', params.country);
    if (params?.category) q.set('category', params.category);
    const qs = q.toString();
    return this.request(`/api/v1/ecosystem/visa/questions${qs ? `?${qs}` : ''}`);
  }

  public getVisaRefusalClauses(): Promise<{ count: number; clauses: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/visa/refusal-clauses');
  }

  public getVisaSources(): Promise<{ count: number; sources: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/visa/sources');
  }

  public getVisaPrivacy(): Promise<{ preferences: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/visa/privacy');
  }

  public updateVisaPrivacy(body: {
    allowMemory: boolean;
    autoRedactSensitiveDocs?: boolean;
  }): Promise<{ preferences: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/visa/privacy', { method: 'PUT', body });
  }

  public exportVisaData(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/visa/export');
  }

  public deleteVisaData(): Promise<Record<string, any>> {
    return this.request('/api/v1/ecosystem/visa/data', { method: 'DELETE' });
  }

  public evaluateVisaInterview(body: {
    destinationCountry: string;
    visaCategory: string;
    questionId: string;
    userAnswer: string;
  }): Promise<{ session: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/visa/interview/evaluate', { method: 'POST', body });
  }

  public listVisaInterviewSessions(): Promise<{ count: number; sessions: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/visa/interview/sessions');
  }

  public analyzeVisaRefusal(body: {
    destinationCountry: string;
    visaCategory: string;
    refusalClauseCode: string;
    officerNotesOrLetterSummary?: string;
  }): Promise<{ analysis: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/visa/refusal/analyze', { method: 'POST', body });
  }

  public listVisaRefusalAnalyses(): Promise<{ count: number; analyses: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/visa/refusal/analyses');
  }

  public createVisaMilestone(body: {
    caseTitle: string;
    destinationCountry: string;
    visaCategory: string;
    currentMilestone: string;
    targetDate?: string | null;
    notes?: string;
  }): Promise<{ milestone: Record<string, any> }> {
    return this.request('/api/v1/ecosystem/visa/milestones', { method: 'POST', body });
  }

  public listVisaMilestones(): Promise<{ count: number; milestones: Array<Record<string, any>> }> {
    return this.request('/api/v1/ecosystem/visa/milestones');
  }

  public updateVisaMilestone(
    id: string,
    patch: {
      currentMilestone?: string;
      targetDate?: string | null;
      notes?: string;
    },
  ): Promise<{ milestone: Record<string, any> }> {
    return this.request(`/api/v1/ecosystem/visa/milestones/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: patch,
    });
  }

  // ==========================================
  // SCRIPT 20: ENGINEERING COUNCIL (CLAUDE, DEEPSEEK, CHATGPT)
  // ==========================================

  public getCouncilOverview(): Promise<Record<string, any>> {
    return this.request('/api/v1/council/overview');
  }

  public createCouncilWorkspace(body: {
    projectName: string;
    description: string;
    tierRequired?: 'PLUS' | 'PRO';
  }): Promise<{ workspace: Record<string, any> }> {
    return this.request('/api/v1/council/workspaces', { method: 'POST', body });
  }

  public listCouncilWorkspaces(): Promise<{ count: number; workspaces: Array<Record<string, any>> }> {
    return this.request('/api/v1/council/workspaces');
  }

  public getCouncilWorkspace(id: string): Promise<{ workspace: Record<string, any> }> {
    return this.request(`/api/v1/council/workspaces/${encodeURIComponent(id)}`);
  }

  public interactWithCouncil(
    id: string,
    body: { roleCode: 'claude' | 'deepseek' | 'chatgpt'; message: string },
  ): Promise<{ workspace: Record<string, any> }> {
    return this.request(`/api/v1/council/workspaces/${encodeURIComponent(id)}/chat`, {
      method: 'POST',
      body,
    });
  }

  public runCouncilReview(id: string): Promise<{ workspace: Record<string, any>; reviewReport: Record<string, any> }> {
    return this.request(`/api/v1/council/workspaces/${encodeURIComponent(id)}/review`, {
      method: 'POST',
    });
  }

  public deleteCouncilWorkspace(id: string): Promise<Record<string, any>> {
    return this.request(`/api/v1/council/workspaces/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  // ==========================================
  // SCRIPT 21: CREATIVE & RESEARCH COUNCIL
  // ==========================================

  public getCreativeOverview(): Promise<Record<string, any>> {
    return this.request('/api/v1/creative-council/overview');
  }

  public createCreativeProject(body: {
    projectTitle: string;
    domain: string;
    brief: string;
    tierRequired?: 'PLUS' | 'PRO';
  }): Promise<{ project: Record<string, any> }> {
    return this.request('/api/v1/creative-council/projects', { method: 'POST', body });
  }

  public listCreativeProjects(): Promise<{ count: number; projects: Array<Record<string, any>> }> {
    return this.request('/api/v1/creative-council/projects');
  }

  public getCreativeProject(id: string): Promise<{ project: Record<string, any> }> {
    return this.request(`/api/v1/creative-council/projects/${encodeURIComponent(id)}`);
  }

  public produceCreativeContent(
    id: string,
    body: { roleCode: 'gemini' | 'claude' | 'chatgpt'; instruction: string },
  ): Promise<{ project: Record<string, any> }> {
    return this.request(`/api/v1/creative-council/projects/${encodeURIComponent(id)}/produce`, {
      method: 'POST',
      body,
    });
  }

  public deleteCreativeProject(id: string): Promise<Record<string, any>> {
    return this.request(`/api/v1/creative-council/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  // ==========================================
  // SCRIPT 22: PRO MUSIC CREATION STUDIO
  // ==========================================

  public getMusicOverview(): Promise<Record<string, any>> {
    return this.request('/api/v1/music-studio/overview');
  }

  public createMusicJob(body: {
    projectTitle: string;
    genre: string;
    mood: string;
    tempoBpm?: number;
    lyrics?: string;
  }): Promise<{ job: Record<string, any> }> {
    return this.request('/api/v1/music-studio/jobs', { method: 'POST', body });
  }

  public listMusicJobs(): Promise<{ count: number; jobs: Array<Record<string, any>> }> {
    return this.request('/api/v1/music-studio/jobs');
  }

  public getMusicJob(id: string): Promise<{ job: Record<string, any> }> {
    return this.request(`/api/v1/music-studio/jobs/${encodeURIComponent(id)}`);
  }

  public processVocalSeparation(body: {
    audioTitle: string;
    separationMode: 'VOCAL_REMOVAL' | 'INSTRUMENTAL_EXTRACTION';
  }): Promise<{ separation: Record<string, any> }> {
    return this.request('/api/v1/music-studio/separation', { method: 'POST', body });
  }

  public listVocalSeparations(): Promise<{ count: number; separations: Array<Record<string, any>> }> {
    return this.request('/api/v1/music-studio/separation');
  }

  // ==========================================
  // SCRIPT 23: DOMESTIC & GLOBAL AI MARKETPLACE
  // ==========================================

  public getAiMarketplaceOverview(): Promise<Record<string, any>> {
    return this.request('/api/v1/ai-marketplace/overview');
  }

  public submitDeveloperModel(body: {
    providerName: string;
    modelName: string;
    website: string;
    capabilities: string[];
    description: string;
  }): Promise<{ submission: Record<string, any> }> {
    return this.request('/api/v1/ai-marketplace/providers/submit', { method: 'POST', body });
  }

  public listDeveloperSubmissions(): Promise<{ count: number; submissions: Array<Record<string, any>> }> {
    return this.request('/api/v1/ai-marketplace/providers/submissions');
  }

  public routeMarketplaceTask(body: {
    capability: string;
    preferredOrigin?: 'DOMESTIC' | 'GLOBAL' | 'ANY';
  }): Promise<Record<string, any>> {
    return this.request('/api/v1/ai-marketplace/route', { method: 'POST', body });
  }

  // ==========================================
  // SCRIPT 24: BILINGUAL VIDEO TRANSLATION & SUBTITLES
  // ==========================================

  public getVideoTranslationOverview(): Promise<Record<string, any>> {
    return this.request('/api/v1/video-translation/overview');
  }

  public createVideoTranslationJob(body: {
    mediaTitle: string;
    mediaDurationMinutes: number;
    direction?: 'FA_TO_EN' | 'EN_TO_FA' | 'AUTO_DETECT';
    sourceTextSample?: string;
  }): Promise<{ job: Record<string, any> }> {
    return this.request('/api/v1/video-translation/jobs', { method: 'POST', body });
  }

  public listVideoTranslationJobs(): Promise<{ count: number; jobs: Array<Record<string, any>> }> {
    return this.request('/api/v1/video-translation/jobs');
  }

  public getVideoTranslationJob(id: string): Promise<{ job: Record<string, any> }> {
    return this.request(`/api/v1/video-translation/jobs/${encodeURIComponent(id)}`);
  }

  public updateVideoTranslationSubtitles(
    id: string,
    segments: Array<{
      index: number;
      startTime: string;
      endTime: string;
      originalText: string;
      translatedText: string;
    }>,
  ): Promise<{ job: Record<string, any> }> {
    return this.request(`/api/v1/video-translation/jobs/${encodeURIComponent(id)}/subtitles`, {
      method: 'PATCH',
      body: { segments },
    });
  }

  // ==========================================
  // SCRIPT 25: GPU BROKERAGE & AI BATTLE ARENA
  // ==========================================

  public getGpuCatalog(): Promise<{ count: number; products: Array<Record<string, any>> }> {
    return this.request('/api/v1/iranian-ai-hub/gpu/catalog', { authenticated: false });
  }

  public submitGpuConsultationRequest(body: {
    clientName: string;
    organization: string;
    emailOrPhone: string;
    targetWorkload: string;
    preferredGpuId: string;
    quantity: number;
    durationMonths: number;
    additionalNotes: string;
  }): Promise<{ request: Record<string, any> }> {
    return this.request('/api/v1/iranian-ai-hub/gpu/requests', { method: 'POST', body });
  }

  public listMyGpuRequests(): Promise<{ count: number; requests: Array<Record<string, any>> }> {
    return this.request('/api/v1/iranian-ai-hub/gpu/requests/mine');
  }

  public getAiBattleCompetitors(): Promise<{ count: number; competitors: Array<Record<string, any>> }> {
    return this.request('/api/v1/iranian-ai-hub/battle/competitors', { authenticated: false });
  }

  public getAiBattleHistory(): Promise<{ count: number; history: Array<Record<string, any>> }> {
    return this.request('/api/v1/iranian-ai-hub/battle/history', { authenticated: false });
  }

  public runAiBattle(prompt: string): Promise<{ battle: Record<string, any> }> {
    return this.request('/api/v1/iranian-ai-hub/battle/run', { method: 'POST', body: { prompt } });
  }

  // ==========================================
  // SCRIPT 26: CONVERSATIONAL AGENT BUILDER & SPONSORED ADS
  // ==========================================

  public chatWithAgentBuilder(body: {
    message: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  }): Promise<{ reply: string; suggestedAgentDraft?: Record<string, any> }> {
    return this.request('/api/v1/iranian-ai-hub/builder/chat', { method: 'POST', body });
  }

  public createCustomAiAgent(body: {
    nameFa: string;
    nameEn: string;
    category: string;
    descriptionFa: string;
    descriptionEn: string;
    systemPrompt: string;
    providerBackend: string;
    temperature: number;
    starterPrompts?: string[];
    skills?: string[];
    isPublic?: boolean;
  }): Promise<{ agent: Record<string, any> }> {
    return this.request('/api/v1/iranian-ai-hub/builder/agents', { method: 'POST', body });
  }

  public listCustomAiAgents(): Promise<{ count: number; agents: Array<Record<string, any>> }> {
    return this.request('/api/v1/iranian-ai-hub/builder/agents', { authenticated: false });
  }

  public testRunCustomAiAgent(agentId: string, prompt: string): Promise<{ testResult: Record<string, any> }> {
    return this.request(`/api/v1/iranian-ai-hub/builder/agents/${encodeURIComponent(agentId)}/test`, {
      method: 'POST',
      body: { prompt },
    });
  }

  public listSponsoredBanners(): Promise<{ count: number; banners: Array<Record<string, any>> }> {
    return this.request('/api/v1/iranian-ai-hub/ads/banners', { authenticated: false });
  }

  public trackSponsoredBannerClick(bannerId: string): Promise<{ success: boolean }> {
    return this.request(`/api/v1/iranian-ai-hub/ads/banners/${encodeURIComponent(bannerId)}/click`, {
      method: 'POST',
    });
  }

  public submitAdCampaignRequest(body: {
    companyName: string;
    contactPerson: string;
    contactEmailOrPhone: string;
    websiteUrl: string;
    requestedTier: string;
    category: string;
    proposedHeadline: string;
    proposedDescription: string;
    targetUrl: string;
    budgetMonths: number;
  }): Promise<{ request: Record<string, any> }> {
    return this.request('/api/v1/iranian-ai-hub/ads/requests', { method: 'POST', body });
  }

  public listMyAdCampaigns(): Promise<{ count: number; requests: Array<Record<string, any>> }> {
    return this.request('/api/v1/iranian-ai-hub/ads/requests/mine');
  }

  // ==========================================
  // SCRIPT 27: GOLDEN AI SCRIPTS & POWER WORKFLOWS
  // ==========================================

  public listGoldenAiScripts(category?: string): Promise<{ count: number; scripts: Array<Record<string, any>> }> {
    const qs = category && category !== 'ALL' ? `?category=${encodeURIComponent(category)}` : '';
    return this.request(`/api/v1/iranian-ai-hub/golden-scripts${qs}`, { authenticated: false });
  }

  public trackGoldenScriptUsage(id: string): Promise<{ success: boolean }> {
    return this.request(`/api/v1/iranian-ai-hub/golden-scripts/${encodeURIComponent(id)}/use`, {
      method: 'POST',
    });
  }

  public resolveGoldenScript(
    id: string,
    inputs: Record<string, string>,
    locale: 'fa' | 'en' = 'fa'
  ): Promise<{ resolvedPrompt: string; script: Record<string, any> }> {
    return this.request(`/api/v1/iranian-ai-hub/golden-scripts/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      body: { inputs, locale },
    });
  }
}

export const apiClient = new TavanaApiClient();
