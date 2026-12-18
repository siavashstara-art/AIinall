import type {
  AdminMediaPoliciesResponseDto,
  AdminVoicePoliciesResponseDto,
  ApiErrorPayload,
  ApiKeyDto,
  AuthSessionDto,
  BackendModelDto,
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
      method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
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

    const res = await fetch(path, {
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
  ): Promise<{ requestId: string; state: string }> {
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
}

export const apiClient = new TavanaApiClient();
