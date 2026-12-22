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
}

export const apiClient = new TavanaApiClient();
