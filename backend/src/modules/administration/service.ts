import type { AuditLogService } from '../audit-logs/service.js';
import type { AppConfig } from '../configuration/env.js';
import { AppError } from '../configuration/errors.js';
import {
  ADMIN_ROLE_CODES,
  ADMIN_ROLE_DESCRIPTIONS,
  PERMISSION_CODES,
  ROLE_CODES,
} from '../database/seeds.js';
import type {
  DataStore,
  ModelConnectionStatus,
  ModelEntity,
  ModelHubCategory,
  ProviderHealthStatus,
  RoutingProfile,
  RoutingStrategy,
  SubscriptionTierCode,
  SystemConfigCategory,
} from '../database/types.js';
import type { LedgerService } from '../ledger/service.js';
import type { ProviderRegistry } from '../providers/contracts.js';

export interface AdminAuthContext {
  userId: string;
  roles: string[];
  permissions: string[];
}

export interface AdminActorMeta {
  actorUserId: string;
  correlationId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface OperationalAlert {
  id: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  category:
    | 'DATABASE'
    | 'PROVIDERS'
    | 'RECONCILIATION'
    | 'FAILURES'
    | 'LEDGER'
    | 'SECURITY'
    | 'MAINTENANCE';
  title: string;
  detail: string;
  count: number | null;
  detectedAt: string;
}

const VALID_SUBSCRIPTION_TIERS: readonly SubscriptionTierCode[] = [
  'FREE',
  'BASIC_GO',
  'PLUS',
  'PRO',
];

function computeRuntimeConnectionStatus(
  model: ModelEntity,
  providers: ProviderRegistry,
): {
  runtimeConnected: boolean;
  effectiveConnectionStatus: ModelConnectionStatus;
  statusNote: string;
} {
  if (!model.isActive) {
    return {
      runtimeConnected: false,
      effectiveConnectionStatus: 'UNAVAILABLE',
      statusNote: 'Disabled by administrator in model catalog.',
    };
  }

  const category = model.hubCategory ?? 'CHAT_REASONING';
  if (category === 'IMAGE_GENERATION') {
    const adapter = providers.findVerifiedMediaAdapter('IMAGE', model.code);
    if (adapter) {
      return {
        runtimeConnected: true,
        effectiveConnectionStatus: 'CONNECTED',
        statusNote: `Verified image adapter (${adapter.providerCode}) connected.`,
      };
    }
    return {
      runtimeConnected: false,
      effectiveConnectionStatus: 'REQUIRES_KEY',
      statusNote: 'No verified image provider adapter connected in runtime.',
    };
  }

  if (category === 'VIDEO_GENERATION') {
    const adapter = providers.findVerifiedMediaAdapter('VIDEO', model.code);
    if (adapter) {
      return {
        runtimeConnected: true,
        effectiveConnectionStatus: 'CONNECTED',
        statusNote: `Verified video adapter (${adapter.providerCode}) connected.`,
      };
    }
    return {
      runtimeConnected: false,
      effectiveConnectionStatus: 'REQUIRES_KEY',
      statusNote: 'No verified video provider adapter connected in runtime.',
    };
  }

  if (category === 'MUSIC_AUDIO') {
    const voiceConnected = providers
      .listConnectedAdapters()
      .some((a) => a.supportedModelMap && model.code in a.supportedModelMap);
    if (voiceConnected) {
      return {
        runtimeConnected: true,
        effectiveConnectionStatus: 'CONNECTED',
        statusNote: 'Verified audio/music adapter connected.',
      };
    }
    return {
      runtimeConnected: false,
      effectiveConnectionStatus: 'REQUIRES_KEY',
      statusNote: 'No verified audio/music provider adapter connected in runtime.',
    };
  }

  // CHAT_REASONING / CODE_STUDIO / SPECIALIZED
  const matchingAdapter = providers
    .listConnectedAdapters()
    .find(
      (a) =>
        a.supportedModelMap !== undefined &&
        Object.prototype.hasOwnProperty.call(a.supportedModelMap, model.code),
    );
  if (matchingAdapter) {
    return {
      runtimeConnected: true,
      effectiveConnectionStatus: 'CONNECTED',
      statusNote: `Connected via ${matchingAdapter.providerCode} adapter.`,
    };
  }

  return {
    runtimeConnected: false,
    effectiveConnectionStatus: 'REQUIRES_KEY',
    statusNote: 'No upstream text/code provider adapter connected in runtime.',
  };
}

export class AdminControlCenterService {
  constructor(
    private readonly store: DataStore,
    private readonly ledger: LedgerService,
    private readonly providers: ProviderRegistry,
    private readonly audit: AuditLogService,
    private readonly config: AppConfig,
  ) {}

  public async getAdminAccess(auth: AdminAuthContext) {
    const perms = new Set(auth.permissions);
    const has = (p: string) => perms.has(p);
    const isAdminRole = auth.roles.some(
      (r: string) =>
        (ADMIN_ROLE_CODES as readonly string[]).includes(r) || r === ROLE_CODES.OPERATOR,
    );

    return {
      userId: auth.userId,
      roles: auth.roles,
      permissions: auth.permissions,
      isSuperAdmin: auth.roles.includes(ROLE_CODES.SUPER_ADMIN),
      isAdmin: isAdminRole,
      accessibleSections: {
        overview: has(PERMISSION_CODES.ADMIN_DASHBOARD_READ),
        users: has(PERMISSION_CODES.ADMIN_USERS_READ),
        roles: has(PERMISSION_CODES.ADMIN_USERS_READ) || has(PERMISSION_CODES.ADMIN_ROLES_MANAGE),
        subscriptions:
          has(PERMISSION_CODES.ADMIN_SUBSCRIPTIONS_READ) ||
          has(PERMISSION_CODES.ADMIN_SUBSCRIPTIONS_MANAGE) ||
          has(PERMISSION_CODES.ADMIN_VOICE_MANAGE) ||
          has(PERMISSION_CODES.ADMIN_MEDIA_MANAGE) ||
          has(PERMISSION_CODES.ADMIN_CODE_STUDIO_MANAGE),
        models: has(PERMISSION_CODES.ADMIN_MODELS_READ) || has(PERMISSION_CODES.MODELS_MANAGE),
        providers:
          has(PERMISSION_CODES.ADMIN_PROVIDERS_READ) ||
          has(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE),
        routing:
          has(PERMISSION_CODES.ADMIN_ROUTING_READ) ||
          has(PERMISSION_CODES.ADMIN_ROUTING_MANAGE),
        finance:
          has(PERMISSION_CODES.ADMIN_FINANCE_READ) ||
          has(PERMISSION_CODES.WALLET_RECONCILE) ||
          has(PERMISSION_CODES.ADMIN_RECONCILE),
        marketing:
          has(PERMISSION_CODES.ADMIN_MARKETING_READ) ||
          has(PERMISSION_CODES.ADMIN_MARKETING_MANAGE),
        config:
          has(PERMISSION_CODES.ADMIN_CONFIG_READ) ||
          has(PERMISSION_CODES.ADMIN_CONFIG_MANAGE),
        alerts: has(PERMISSION_CODES.ADMIN_ALERTS_READ),
        auditLogs: has(PERMISSION_CODES.ADMIN_AUDIT_READ),
      },
    };
  }

  public async getDashboard() {
    const now = Date.now();
    const dayAgo = now - 24 * 60 * 60 * 1000;
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;

    const [
      users,
      subscriptions,
      wallets,
      ledgerAccounts,
      ledgerTransactions,
      modelsWithPricing,
      usageRecords,
      requests,
      voiceRecords,
      mediaRecords,
      marketingCampaigns,
      marketingAssets,
      providerHealth,
      dbHealth,
      reconciliation,
      maintenanceCfg,
    ] = await Promise.all([
      this.store.listUsers(2000),
      this.store.listAllUserSubscriptions(),
      this.store.listAllWallets(),
      this.store.listAllLedgerAccounts(),
      this.store.listAllLedgerTransactions(),
      this.store.listAllModels(),
      this.store.listAllUsageRecords(2000),
      this.store.listAllRequests(2000),
      this.store.listAllVoiceUsageRecords(2000),
      this.store.listAllMediaGenerations(2000),
      this.store.listAllMarketingCampaigns(1000),
      this.store.listAllMarketingAssets(2000),
      this.providers.getHealthReports(),
      this.store.healthCheck(),
      this.ledger.generateReconciliationReport(),
      this.store.findSystemConfig('operations.maintenanceMode'),
    ]);

    const activeUsers = users.filter((u) => u.isActive).length;
    const suspendedUsers = users.length - activeUsers;
    const newUsersLast24h = users.filter((u) => u.createdAt.getTime() >= dayAgo).length;
    const newUsersLast7d = users.filter((u) => u.createdAt.getTime() >= weekAgo).length;

    const subMap = new Map(subscriptions.map((s) => [s.userId, s.tierCode]));
    const subscriptionsByTier: Record<SubscriptionTierCode, number> = {
      FREE: 0,
      BASIC_GO: 0,
      PLUS: 0,
      PRO: 0,
    };
    for (const user of users) {
      const tier = subMap.get(user.id) ?? 'FREE';
      subscriptionsByTier[tier] += 1;
    }

    // Strict IRR_TOMAN vs USD financial separation
    let irrAvailableTotal = 0n;
    let irrReservedTotal = 0n;
    for (const w of wallets) {
      if (w.currency === 'IRR_TOMAN') {
        irrAvailableTotal += w.availableMinor;
        irrReservedTotal += w.reservedMinor;
      }
    }

    const accountTypeById = new Map(ledgerAccounts.map((a) => [a.id, a.accountType]));
    let irrRevenueTotal = 0n;
    let irrTopupTotal = 0n;
    let irrAdjustmentsNet = 0n;

    for (const tx of ledgerTransactions) {
      if (tx.currency !== 'IRR_TOMAN') continue;
      for (const entry of tx.entries) {
        const acctType = accountTypeById.get(entry.accountId);
        if (acctType === 'PLATFORM_REVENUE') {
          irrRevenueTotal +=
            entry.direction === 'CREDIT' ? entry.amountMinor : -entry.amountMinor;
        } else if (acctType === 'PLATFORM_TOPUP_CLEARING') {
          irrTopupTotal +=
            entry.direction === 'DEBIT' ? entry.amountMinor : -entry.amountMinor;
        } else if (acctType === 'PLATFORM_ADJUSTMENT') {
          irrAdjustmentsNet +=
            entry.direction === 'DEBIT' ? entry.amountMinor : -entry.amountMinor;
        }
      }
    }

    // AI Model usage aggregation
    const modelById = new Map(modelsWithPricing.map((m) => [m.model.id, m.model]));
    const usageCountByModel = new Map<
      string,
      { modelCode: string; displayName: string; requestCount: number; totalTokens: number; billedMinor: bigint }
    >();
    let totalInputTokens = 0;
    let totalOutputTokens = 0;

    for (const u of usageRecords) {
      totalInputTokens += u.inputTokens;
      totalOutputTokens += u.outputTokens;
      const model = modelById.get(u.modelId);
      const code = model?.code ?? u.modelId;
      const prev = usageCountByModel.get(code) ?? {
        modelCode: code,
        displayName: model?.displayName ?? code,
        requestCount: 0,
        totalTokens: 0,
        billedMinor: 0n,
      };
      prev.requestCount += 1;
      prev.totalTokens += u.totalTokens;
      prev.billedMinor += u.billedAmountMinor;
      usageCountByModel.set(code, prev);
    }

    const topModels = [...usageCountByModel.values()]
      .sort((a, b) => b.requestCount - a.requestCount)
      .slice(0, 8)
      .map((item) => ({
        modelCode: item.modelCode,
        displayName: item.displayName,
        requestCount: item.requestCount,
        totalTokens: item.totalTokens,
        billedMinor: item.billedMinor.toString(),
      }));

    // Model runtime connectivity summary (truthful — never fakes connected state)
    const modelStatuses = modelsWithPricing.map(({ model }) =>
      computeRuntimeConnectionStatus(model, this.providers),
    );
    const activeCatalogModels = modelsWithPricing.filter((m) => m.model.isActive).length;
    const runtimeConnectedModels = modelStatuses.filter((s) => s.runtimeConnected).length;

    // Media & Voice & Marketing metrics
    const imageRecords = mediaRecords.filter((m) => m.mediaType === 'IMAGE');
    const videoRecords = mediaRecords.filter((m) => m.mediaType === 'VIDEO');
    const totalVoiceSeconds = voiceRecords.reduce(
      (sum, r) => sum + r.consumedIncludedSeconds + r.consumedOverageSeconds,
      0,
    );
    const totalVoiceBilledMinor = voiceRecords.reduce((sum, r) => sum + r.billedOverageMinor, 0n);

    const failedRequests = requests.filter(
      (r) => r.state === 'FAILED' || r.state === 'UNKNOWN_REQUIRES_RECONCILIATION',
    ).length;
    const unresolvedRequests = requests.filter(
      (r) => r.state === 'UNKNOWN_REQUIRES_RECONCILIATION',
    ).length;

    const failedMarketingAssets = marketingAssets.filter((a) => a.status === 'FAILED').length;
    const completedMarketingAssets = marketingAssets.filter((a) => a.status === 'READY').length;

    const maintenanceEnabled = Boolean(
      maintenanceCfg &&
        typeof maintenanceCfg.valueJson === 'object' &&
        maintenanceCfg.valueJson !== null &&
        (maintenanceCfg.valueJson as { enabled?: boolean }).enabled,
    );

    const healthyProviders = providerHealth.filter((p) => p.status === 'HEALTHY').length;
    const unconfiguredProviders = providerHealth.filter((p) => p.status === 'UNCONFIGURED').length;

    return {
      generatedAt: new Date().toISOString(),
      storage: {
        driver: this.store.driverName,
        authoritative: this.store.driverName === 'prisma',
        healthy: dbHealth.healthy,
        latencyMs: dbHealth.latencyMs,
        details: dbHealth.details,
        warning:
          this.store.driverName === 'prisma'
            ? null
            : 'Running on non-persistent in-memory store (DATABASE_URL not configured). Production requires PostgreSQL.',
      },
      systemHealth: {
        backendStatus: dbHealth.healthy ? 'OPERATIONAL' : 'DEGRADED',
        nodeEnv: this.config.nodeEnv,
        maintenanceMode: maintenanceEnabled,
        uptimeSeconds: Math.floor(process.uptime()),
        backgroundQueueStatus: null,
        backgroundQueueNote: 'No external background job worker (e.g. BullMQ/Redis) is connected.',
      },
      users: {
        total: users.length,
        active: activeUsers,
        suspended: suspendedUsers,
        newLast24h: newUsersLast24h,
        newLast7d: newUsersLast7d,
        subscriptionsByTier,
      },
      finance: {
        irr: {
          currency: 'IRR_TOMAN' as const,
          totalWalletAvailableMinor: irrAvailableTotal.toString(),
          totalWalletReservedMinor: irrReservedTotal.toString(),
          totalTopupsMinor: irrTopupTotal.toString(),
          totalPlatformRevenueMinor: irrRevenueTotal.toString(),
          netCompensatingAdjustmentsMinor: irrAdjustmentsNet.toString(),
          ledgerTransactionCount: ledgerTransactions.length,
          isLedgerBalanced: reconciliation.isBalanced,
        },
        usd: null,
        usdNote:
          'USD wallet ledger and external USD payment gateway are not enabled; USD balances are unavailable (not 0).',
      },
      aiUsage: {
        totalRequests: requests.length,
        failedRequests,
        unresolvedRequests,
        totalUsageRecords: usageRecords.length,
        totalInputTokens,
        totalOutputTokens,
        activeCatalogModels,
        totalCatalogModels: modelsWithPricing.length,
        runtimeConnectedModels,
        topModels,
      },
      providers: {
        connectedTextAdapters: this.providers.listConnectedAdapters().length,
        connectedImageAdapters: this.providers.listVerifiedMediaAdapters('IMAGE').length,
        connectedVideoAdapters: this.providers.listVerifiedMediaAdapters('VIDEO').length,
        healthyCount: healthyProviders,
        unconfiguredCount: unconfiguredProviders,
        healthReports: providerHealth,
      },
      media: {
        imageTotal: imageRecords.length,
        imageSucceeded: imageRecords.filter((m) => m.status === 'SUCCEEDED').length,
        imageFailed: imageRecords.filter((m) => m.status === 'FAILED').length,
        videoTotal: videoRecords.length,
        videoSucceeded: videoRecords.filter((m) => m.status === 'SUCCEEDED').length,
        videoFailed: videoRecords.filter((m) => m.status === 'FAILED').length,
        pendingReconciliation: mediaRecords.filter(
          (m) => m.status === 'INTERRUPTED_PENDING_RECONCILIATION',
        ).length,
      },
      voice: {
        totalSessions: voiceRecords.length,
        activeSessions: voiceRecords.filter((v) => v.status === 'RESERVED').length,
        totalConsumedSeconds: totalVoiceSeconds,
        totalConsumedMinutes: Number((totalVoiceSeconds / 60).toFixed(2)),
        totalBilledOverageMinor: totalVoiceBilledMinor.toString(),
      },
      marketing: {
        totalCampaigns: marketingCampaigns.length,
        totalAssets: marketingAssets.length,
        completedAssets: completedMarketingAssets,
        failedAssets: failedMarketingAssets,
        totalConsumedPoints: marketingAssets.reduce((sum, a) => sum + a.consumedPoints, 0),
      },
    };
  }

  public async listUsers(query: {
    search?: string;
    status?: 'active' | 'suspended' | 'all';
    role?: string;
    tier?: SubscriptionTierCode;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(Math.max(1, query.pageSize ?? 25), 100);
    const searchLower = query.search?.trim().toLowerCase() ?? '';

    const [allUsers, allSubs, allWallets, allRequests] = await Promise.all([
      this.store.listUsers(2000),
      this.store.listAllUserSubscriptions(),
      this.store.listAllWallets(),
      this.store.listAllRequests(5000),
    ]);

    const subByUser = new Map(allSubs.map((s) => [s.userId, s]));
    const walletByUser = new Map(
      allWallets.filter((w) => w.currency === 'IRR_TOMAN').map((w) => [w.userId, w]),
    );
    const reqCountByUser = new Map<string, number>();
    for (const r of allRequests) {
      reqCountByUser.set(r.userId, (reqCountByUser.get(r.userId) ?? 0) + 1);
    }

    const enriched = await Promise.all(
      allUsers.map(async (u) => {
        const roles = await this.store.getUserRoleCodes(u.id);
        const sub = subByUser.get(u.id);
        const wallet = walletByUser.get(u.id);
        return {
          id: u.id,
          email: u.email,
          displayName: u.displayName,
          locale: u.locale,
          isActive: u.isActive,
          suspendedReason: u.suspendedReason ?? null,
          suspendedAt: u.suspendedAt ? u.suspendedAt.toISOString() : null,
          restrictions: u.restrictionsJson ?? null,
          roles,
          tierCode: (sub?.tierCode ?? 'FREE') as SubscriptionTierCode,
          walletAvailableMinor: wallet ? wallet.availableMinor.toString() : '0',
          walletReservedMinor: wallet ? wallet.reservedMinor.toString() : '0',
          walletId: wallet?.id ?? null,
          requestCount: reqCountByUser.get(u.id) ?? 0,
          createdAt: u.createdAt.toISOString(),
          updatedAt: u.updatedAt.toISOString(),
        };
      }),
    );

    const filtered = enriched.filter((u) => {
      if (query.status === 'active' && !u.isActive) return false;
      if (query.status === 'suspended' && u.isActive) return false;
      if (query.role && !u.roles.includes(query.role)) return false;
      if (query.tier && u.tierCode !== query.tier) return false;
      if (searchLower) {
        const haystack = `${u.email} ${u.displayName} ${u.id}`.toLowerCase();
        if (!haystack.includes(searchLower)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const start = (page - 1) * pageSize;
    const items = filtered.slice(start, start + pageSize);

    return {
      users: items,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  public async getUserDetail(userId: string) {
    const user = await this.store.findUserById(userId);
    if (!user) throw new AppError(404, 'NOT_FOUND', 'User not found.');

    const [
      roles,
      permissions,
      subscription,
      snapshots,
      wallet,
      usageRecords,
      voiceRecords,
      mediaRecords,
      apiKeys,
      allAuditLogs,
    ] = await Promise.all([
      this.store.getUserRoleCodes(user.id),
      this.store.getUserPermissionCodes(user.id),
      this.store.findUserSubscription(user.id),
      this.store.listSubscriptionEntitlementSnapshotsByUser(user.id, 20),
      this.store.findWalletByUserId(user.id, 'IRR_TOMAN'),
      this.store.listUsageRecordsByUser(user.id, 30),
      this.store.listVoiceUsageRecordsByUser(user.id, 30),
      this.store.listMediaGenerationsByUser(user.id, undefined, 30),
      this.store.listApiKeysByUser(user.id),
      this.store.listAuditLogs(200),
    ]);

    const recentAuditLogs = allAuditLogs
      .filter((l) => l.actorUserId === user.id || l.resourceId === user.id)
      .slice(0, 25)
      .map((l) => ({
        id: l.id,
        action: l.action,
        resourceType: l.resourceType,
        resourceId: l.resourceId,
        outcome: l.outcome,
        correlationId: l.correlationId,
        metadata: l.metadata,
        createdAt: l.createdAt.toISOString(),
      }));

    return {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        locale: user.locale,
        isActive: user.isActive,
        suspendedReason: user.suspendedReason ?? null,
        suspendedAt: user.suspendedAt ? user.suspendedAt.toISOString() : null,
        restrictions: user.restrictionsJson ?? null,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      },
      roles,
      permissions,
      subscription: {
        tierCode: (subscription?.tierCode ?? 'FREE') as SubscriptionTierCode,
        effectiveFrom: subscription ? subscription.effectiveFrom.toISOString() : user.createdAt.toISOString(),
        snapshots: snapshots.map((s) => ({
          id: s.id,
          previousTierCode: s.previousTierCode,
          tierCode: s.tierCode,
          reason: s.reason,
          purchaseAmountMinor: s.purchaseAmountMinor.toString(),
          voiceIncludedSeconds: s.voiceIncludedSeconds,
          imageQuotaLimit: s.imageQuotaLimit,
          videoQuotaLimit: s.videoQuotaLimit,
          effectiveFrom: s.effectiveFrom.toISOString(),
          createdAt: s.createdAt.toISOString(),
        })),
      },
      wallet: wallet
        ? {
            id: wallet.id,
            currency: wallet.currency,
            availableMinor: wallet.availableMinor.toString(),
            reservedMinor: wallet.reservedMinor.toString(),
            monthlySpendCapMinor: wallet.monthlySpendCapMinor?.toString() ?? null,
            version: wallet.version,
          }
        : null,
      usageSummary: {
        recentRequestUsageCount: usageRecords.length,
        totalTokensRecorded: usageRecords.reduce((sum, u) => sum + u.totalTokens, 0),
        totalBilledMinor: usageRecords.reduce((sum, u) => sum + u.billedAmountMinor, 0n).toString(),
        voiceSessionsCount: voiceRecords.length,
        voiceConsumedSeconds: voiceRecords.reduce(
          (sum, v) => sum + v.consumedIncludedSeconds + v.consumedOverageSeconds,
          0,
        ),
        imageGenerationsCount: mediaRecords.filter((m) => m.mediaType === 'IMAGE').length,
        videoGenerationsCount: mediaRecords.filter((m) => m.mediaType === 'VIDEO').length,
      },
      apiKeys: apiKeys.map((k) => ({
        id: k.id,
        name: k.name,
        keyPrefix: k.keyPrefix,
        status: k.status,
        rateLimitRpm: k.rateLimitRpm,
        spendCapMinor: k.spendCapMinor?.toString() ?? null,
        spentMinor: k.spentMinor.toString(),
        lastUsedAt: k.lastUsedAt ? k.lastUsedAt.toISOString() : null,
        createdAt: k.createdAt.toISOString(),
      })),
      recentAuditLogs,
    };
  }

  public async updateUserStatus(
    userId: string,
    input: {
      isActive: boolean;
      reason?: string;
      restrictions?: Record<string, unknown> | null;
    },
    meta: AdminActorMeta,
  ) {
    if (userId === meta.actorUserId && !input.isActive) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Administrators cannot suspend their own account.');
    }

    const user = await this.store.findUserById(userId);
    if (!user) throw new AppError(404, 'NOT_FOUND', 'User not found.');

    if (!input.isActive) {
      await this.assertNotLastSuperAdmin(userId);
    }

    const now = new Date();
    const result = await this.store.runTransaction(async (tx) => {
      const updated = await tx.updateUser(userId, {
        isActive: input.isActive,
        suspendedReason: input.isActive ? null : (input.reason ?? 'Suspended by administrator'),
        suspendedAt: input.isActive ? null : now,
        ...(input.restrictions !== undefined ? { restrictionsJson: input.restrictions } : {}),
      });

      const revokedSessions = input.isActive ? 0 : await tx.revokeAllUserSessions(userId, now);

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: input.isActive ? 'admin.user.reactivate' : 'admin.user.suspend',
          resourceType: 'user',
          resourceId: userId,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            previousIsActive: user.isActive,
            newIsActive: input.isActive,
            reason: input.reason ?? null,
            revokedSessions,
          },
        },
        tx,
      );

      return { updated, revokedSessions };
    });

    return {
      user: {
        id: result.updated.id,
        email: result.updated.email,
        displayName: result.updated.displayName,
        isActive: result.updated.isActive,
        suspendedReason: result.updated.suspendedReason ?? null,
        suspendedAt: result.updated.suspendedAt ? result.updated.suspendedAt.toISOString() : null,
        restrictions: result.updated.restrictionsJson ?? null,
      },
      revokedSessions: result.revokedSessions,
    };
  }

  public async replaceUserRoles(
    userId: string,
    roleCodes: string[],
    meta: AdminActorMeta,
  ) {
    const user = await this.store.findUserById(userId);
    if (!user) throw new AppError(404, 'NOT_FOUND', 'User not found.');

    const uniqueRoles = [...new Set(roleCodes)];
    if (uniqueRoles.length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'User must retain at least one role.');
    }

    const allRoles = await this.store.listRolesWithPermissions();
    const validCodes = new Set(allRoles.map((r) => r.role.code));
    for (const code of uniqueRoles) {
      if (!validCodes.has(code)) {
        throw new AppError(400, 'VALIDATION_ERROR', `Unknown role code: ${code}`);
      }
    }

    const previousRoles = await this.store.getUserRoleCodes(userId);
    const removingSuperAdmin =
      previousRoles.includes(ROLE_CODES.SUPER_ADMIN) &&
      !uniqueRoles.includes(ROLE_CODES.SUPER_ADMIN);
    if (removingSuperAdmin) {
      await this.assertNotLastSuperAdmin(userId);
    }

    const assigned = await this.store.runTransaction(async (tx) => {
      const next = await tx.replaceUserRoles(userId, uniqueRoles);
      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.user.roles.replace',
          resourceType: 'user',
          resourceId: userId,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            previousRoles,
            newRoles: next,
          },
        },
        tx,
      );
      return next;
    });

    return {
      userId,
      previousRoles,
      roles: assigned,
    };
  }

  public async listRolesMatrix() {
    const [rolesWithPerms, users] = await Promise.all([
      this.store.listRolesWithPermissions(),
      this.store.listUsers(2000),
    ]);

    const countByRole = new Map<string, number>();
    for (const u of users) {
      const userRoles = await this.store.getUserRoleCodes(u.id);
      for (const r of userRoles) {
        countByRole.set(r, (countByRole.get(r) ?? 0) + 1);
      }
    }

    return {
      roles: rolesWithPerms.map(({ role, permissionCodes }) => ({
        code: role.code,
        description: role.description ?? ADMIN_ROLE_DESCRIPTIONS[role.code] ?? '',
        isAdminRole:
          (ADMIN_ROLE_CODES as readonly string[]).includes(role.code) ||
          role.code === ROLE_CODES.OPERATOR,
        permissionCount: permissionCodes.length,
        permissions: permissionCodes,
        assignedUserCount: countByRole.get(role.code) ?? 0,
      })),
    };
  }

  public async listSubscriptionPlans() {
    const [plans, voicePolicies, mediaPolicies, codePolicies, marketingPolicies, allSubs] =
      await Promise.all([
        this.store.listSubscriptionPlanConfigs(),
        this.store.listVoiceTierPolicies(),
        this.store.listMediaTierPolicies(),
        this.store.listCodeStudioTierPolicies(),
        this.store.listMarketingTierPolicies(),
        this.store.listAllUserSubscriptions(),
      ]);

    const voiceMap = new Map(voicePolicies.map((p) => [p.tierCode, p]));
    const mediaMap = new Map(mediaPolicies.map((p) => [p.tierCode, p]));
    const codeMap = new Map(codePolicies.map((p) => [p.tierCode, p]));
    const marketingMap = new Map(marketingPolicies.map((p) => [p.tierCode, p]));

    const subscriberCounts: Record<SubscriptionTierCode, number> = {
      FREE: 0,
      BASIC_GO: 0,
      PLUS: 0,
      PRO: 0,
    };
    for (const s of allSubs) {
      subscriberCounts[s.tierCode] += 1;
    }

    return {
      plans: plans.map((plan) => {
        const voice = voiceMap.get(plan.tierCode);
        const media = mediaMap.get(plan.tierCode);
        const code = codeMap.get(plan.tierCode);
        const marketing = marketingMap.get(plan.tierCode);
        return {
          tierCode: plan.tierCode,
          displayName: plan.displayName,
          description: plan.description,
          priceIrrMinor: plan.priceIrrMinor.toString(),
          priceUsdCents: plan.priceUsdCents,
          durationDays: plan.durationDays,
          chatDailyLimit: plan.chatDailyLimit,
          apiRpmLimit: plan.apiRpmLimit,
          marketingEnabled: plan.marketingEnabled,
          codeStudioEnabled: plan.codeStudioEnabled,
          allowedModelCodes: plan.allowedModelCodes,
          features: plan.features,
          effectiveFrom: plan.effectiveFrom.toISOString(),
          isActive: plan.isActive,
          subscriberCount: subscriberCounts[plan.tierCode],
          quotas: {
            voice: voice
              ? {
                  includedMinutes: Math.round(voice.includedSeconds / 60),
                  includedSeconds: voice.includedSeconds,
                  rollingWindowHours: voice.rollingWindowHours,
                  allowPaidOverage: voice.allowPaidOverage,
                  overagePricePerMinuteMinor: voice.overagePricePerMinuteMinor.toString(),
                }
              : null,
            media: media
              ? {
                  imageEnabled: media.imageEnabled,
                  imageQuotaLimit: media.imageQuotaLimit,
                  imageResetPeriodHours: media.imageResetPeriodHours,
                  videoEnabled: media.videoEnabled,
                  videoQuotaLimit: media.videoQuotaLimit,
                  videoResetPeriodHours: media.videoResetPeriodHours,
                }
              : null,
            codeStudio: code
              ? {
                  enabled: code.enabled,
                  maxWorkspaces: code.maxWorkspaces,
                  maxSessionsPerDay: code.maxSessionsPerDay,
                  maxSandboxRunsPerDay: code.maxSandboxRunsPerDay,
                }
              : null,
            marketing: marketing
              ? {
                  includedCampaigns: marketing.includedCampaigns,
                  includedImages: marketing.includedImages,
                  includedReels: marketing.includedReels,
                  includedVideoMinutes: marketing.includedVideoMinutes,
                  watermarkRemovalAllowed: marketing.watermarkRemovalAllowed,
                }
              : null,
          },
          updatedAt: plan.updatedAt.toISOString(),
        };
      }),
    };
  }

  public async updateSubscriptionPlan(
    tierCode: SubscriptionTierCode,
    patch: {
      displayName?: string;
      description?: string;
      priceIrrMinor?: bigint;
      priceUsdCents?: number;
      durationDays?: number;
      chatDailyLimit?: number;
      apiRpmLimit?: number;
      marketingEnabled?: boolean;
      codeStudioEnabled?: boolean;
      allowedModelCodes?: string[];
      features?: string[];
      effectiveFrom?: Date;
      isActive?: boolean;
    },
    meta: AdminActorMeta,
  ) {
    if (!VALID_SUBSCRIPTION_TIERS.includes(tierCode)) {
      throw new AppError(400, 'VALIDATION_ERROR', `Invalid subscription tier: ${tierCode}`);
    }

    const existing = await this.store.findSubscriptionPlanConfig(tierCode);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Subscription plan config for ${tierCode} not found.`);
    }

    // IMPORTANT: Updating a plan template NEVER mutates historical SubscriptionEntitlementSnapshot records.
    const updated = await this.store.runTransaction(async (tx) => {
      const next = await tx.updateSubscriptionPlanConfig(tierCode, {
        ...patch,
        updatedByUserId: meta.actorUserId,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.subscription_plan.update',
          resourceType: 'subscription_plan_config',
          resourceId: tierCode,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            tierCode,
            previousPriceIrrMinor: existing.priceIrrMinor.toString(),
            newPriceIrrMinor: next.priceIrrMinor.toString(),
            effectiveFrom: next.effectiveFrom.toISOString(),
            historicalSnapshotsPreserved: true,
          },
        },
        tx,
      );

      return next;
    });

    return {
      plan: {
        tierCode: updated.tierCode,
        displayName: updated.displayName,
        description: updated.description,
        priceIrrMinor: updated.priceIrrMinor.toString(),
        priceUsdCents: updated.priceUsdCents,
        durationDays: updated.durationDays,
        chatDailyLimit: updated.chatDailyLimit,
        apiRpmLimit: updated.apiRpmLimit,
        marketingEnabled: updated.marketingEnabled,
        codeStudioEnabled: updated.codeStudioEnabled,
        allowedModelCodes: updated.allowedModelCodes,
        features: updated.features,
        effectiveFrom: updated.effectiveFrom.toISOString(),
        isActive: updated.isActive,
        updatedAt: updated.updatedAt.toISOString(),
      },
      historicalSnapshotsPreserved: true,
    };
  }

  public async listModels() {
    const [modelsWithPricing, usageRecords, providerModels] = await Promise.all([
      this.store.listAllModels(),
      this.store.listAllUsageRecords(5000),
      this.store.listProviderModels(),
    ]);

    const usageByModelId = new Map<string, { requests: number; tokens: number; billedMinor: bigint }>();
    for (const u of usageRecords) {
      const prev = usageByModelId.get(u.modelId) ?? { requests: 0, tokens: 0, billedMinor: 0n };
      prev.requests += 1;
      prev.tokens += u.totalTokens;
      prev.billedMinor += u.billedAmountMinor;
      usageByModelId.set(u.modelId, prev);
    }

    const mappingsByModelId = new Map<string, number>();
    for (const pm of providerModels) {
      mappingsByModelId.set(pm.modelId, (mappingsByModelId.get(pm.modelId) ?? 0) + 1);
    }

    return {
      models: modelsWithPricing.map(({ model, activePricing }) => {
        const runtimeStatus = computeRuntimeConnectionStatus(model, this.providers);
        const usage = usageByModelId.get(model.id) ?? { requests: 0, tokens: 0, billedMinor: 0n };
        return {
          id: model.id,
          code: model.code,
          displayName: model.displayName,
          hubCategory: model.hubCategory ?? 'CHAT_REASONING',
          providerName: model.providerName ?? 'Unassigned',
          routingProfile: model.routingProfile,
          contextWindow: model.contextWindow,
          supportsVision: model.supportsVision,
          supportsStreaming: model.supportsStreaming,
          isActive: model.isActive,
          configuredConnectionStatus: model.connectionStatus ?? 'REQUIRES_KEY',
          runtimeConnected: runtimeStatus.runtimeConnected,
          effectiveConnectionStatus: runtimeStatus.effectiveConnectionStatus,
          connectionStatusNote: runtimeStatus.statusNote,
          capabilities: model.capabilities ?? [],
          limitations: model.limitations ?? [],
          pointsCost: model.pointsCost ?? 1,
          termsOfUse: model.termsOfUse ?? '',
          directTestSupported: Boolean(model.directTestSupported && runtimeStatus.runtimeConnected),
          providerMappingsCount: mappingsByModelId.get(model.id) ?? 0,
          pricing: activePricing
            ? {
                id: activePricing.id,
                version: activePricing.version,
                currency: activePricing.currency,
                inputPricePer1MMinor: activePricing.inputPricePer1MMinor.toString(),
                outputPricePer1MMinor: activePricing.outputPricePer1MMinor.toString(),
                overheadPerReqMinor: activePricing.overheadPerReqMinor.toString(),
              }
            : null,
          usageStats: {
            requestCount: usage.requests,
            totalTokens: usage.tokens,
            billedMinor: usage.billedMinor.toString(),
          },
          updatedAt: model.updatedAt.toISOString(),
        };
      }),
    };
  }

  public async createModel(
    input: {
      code: string;
      displayName: string;
      routingProfile: RoutingProfile;
      contextWindow: number;
      supportsVision: boolean;
      supportsStreaming: boolean;
      isActive: boolean;
      hubCategory: ModelHubCategory;
      providerName: string;
      capabilities?: string[];
      limitations?: string[];
      pointsCost?: number;
      termsOfUse?: string;
      inputPricePer1MMinor: bigint;
      outputPricePer1MMinor: bigint;
      overheadPerReqMinor: bigint;
    },
    meta: AdminActorMeta,
  ) {
    const existing = await this.store.findModelByCode(input.code);
    if (existing) {
      throw new AppError(409, 'CONFLICT', `Model code '${input.code}' already exists.`);
    }

    const created = await this.store.runTransaction(async (tx) => {
      const res = await tx.createModelWithPricing({
        code: input.code,
        displayName: input.displayName,
        routingProfile: input.routingProfile,
        contextWindow: input.contextWindow,
        supportsVision: input.supportsVision,
        supportsStreaming: input.supportsStreaming,
        isActive: input.isActive,
        hubCategory: input.hubCategory,
        providerName: input.providerName,
        // Never mark a newly created model as CONNECTED without a real verified adapter
        connectionStatus: 'REQUIRES_KEY',
        capabilities: input.capabilities ?? [],
        limitations: input.limitations ?? [],
        pointsCost: input.pointsCost ?? 1,
        termsOfUse: input.termsOfUse ?? '',
        directTestSupported: false,
        pricing: {
          inputPricePer1MMinor: input.inputPricePer1MMinor,
          outputPricePer1MMinor: input.outputPricePer1MMinor,
          overheadPerReqMinor: input.overheadPerReqMinor,
        },
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.model.create',
          resourceType: 'model',
          resourceId: res.model.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            code: res.model.code,
            hubCategory: res.model.hubCategory,
            isActive: res.model.isActive,
          },
        },
        tx,
      );

      return res;
    });

    const runtimeStatus = computeRuntimeConnectionStatus(created.model, this.providers);
    return {
      model: {
        id: created.model.id,
        code: created.model.code,
        displayName: created.model.displayName,
        hubCategory: created.model.hubCategory ?? 'CHAT_REASONING',
        providerName: created.model.providerName ?? input.providerName,
        routingProfile: created.model.routingProfile,
        contextWindow: created.model.contextWindow,
        supportsVision: created.model.supportsVision,
        supportsStreaming: created.model.supportsStreaming,
        isActive: created.model.isActive,
        runtimeConnected: runtimeStatus.runtimeConnected,
        effectiveConnectionStatus: runtimeStatus.effectiveConnectionStatus,
        connectionStatusNote: runtimeStatus.statusNote,
        pointsCost: created.model.pointsCost ?? 1,
        pricing: {
          id: created.activePricing.id,
          version: created.activePricing.version,
          currency: created.activePricing.currency,
          inputPricePer1MMinor: created.activePricing.inputPricePer1MMinor.toString(),
          outputPricePer1MMinor: created.activePricing.outputPricePer1MMinor.toString(),
          overheadPerReqMinor: created.activePricing.overheadPerReqMinor.toString(),
        },
      },
    };
  }

  public async updateModel(
    modelId: string,
    patch: {
      displayName?: string;
      routingProfile?: RoutingProfile;
      contextWindow?: number;
      supportsVision?: boolean;
      supportsStreaming?: boolean;
      isActive?: boolean;
      hubCategory?: ModelHubCategory;
      providerName?: string;
      capabilities?: string[];
      limitations?: string[];
      pointsCost?: number;
      termsOfUse?: string;
      pricing?: {
        inputPricePer1MMinor: bigint;
        outputPricePer1MMinor: bigint;
        overheadPerReqMinor: bigint;
      };
    },
    meta: AdminActorMeta,
  ) {
    const existing = await this.store.findModelById(modelId);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Model not found.');

    const updated = await this.store.runTransaction(async (tx) => {
      const { pricing, ...modelFields } = patch;
      const nextModel = await tx.updateModel(modelId, modelFields);
      const nextPricing = pricing
        ? await tx.upsertModelPricing(modelId, pricing)
        : await tx.findActivePricingByModelId(modelId);

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.model.update',
          resourceType: 'model',
          resourceId: modelId,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            code: nextModel.code,
            previousIsActive: existing.isActive,
            newIsActive: nextModel.isActive,
            pricingUpdated: Boolean(pricing),
          },
        },
        tx,
      );

      return { model: nextModel, activePricing: nextPricing };
    });

    const runtimeStatus = computeRuntimeConnectionStatus(updated.model, this.providers);
    return {
      model: {
        id: updated.model.id,
        code: updated.model.code,
        displayName: updated.model.displayName,
        hubCategory: updated.model.hubCategory ?? 'CHAT_REASONING',
        providerName: updated.model.providerName ?? 'Unassigned',
        routingProfile: updated.model.routingProfile,
        contextWindow: updated.model.contextWindow,
        supportsVision: updated.model.supportsVision,
        supportsStreaming: updated.model.supportsStreaming,
        isActive: updated.model.isActive,
        runtimeConnected: runtimeStatus.runtimeConnected,
        effectiveConnectionStatus: runtimeStatus.effectiveConnectionStatus,
        connectionStatusNote: runtimeStatus.statusNote,
        pointsCost: updated.model.pointsCost ?? 1,
        pricing: updated.activePricing
          ? {
              id: updated.activePricing.id,
              version: updated.activePricing.version,
              currency: updated.activePricing.currency,
              inputPricePer1MMinor: updated.activePricing.inputPricePer1MMinor.toString(),
              outputPricePer1MMinor: updated.activePricing.outputPricePer1MMinor.toString(),
              overheadPerReqMinor: updated.activePricing.overheadPerReqMinor.toString(),
            }
          : null,
      },
    };
  }

  public async listProviders() {
    const [providers, providerModels, modelsWithPricing, healthReports, voiceRecords, mediaRecords] =
      await Promise.all([
        this.store.listProviders(),
        this.store.listProviderModels(),
        this.store.listAllModels(),
        this.providers.getHealthReports(),
        this.store.listAllVoiceUsageRecords(2000),
        this.store.listAllMediaGenerations(2000),
      ]);

    const modelById = new Map(modelsWithPricing.map((m) => [m.model.id, m.model]));
    const healthByCode = new Map(healthReports.map((h) => [h.providerCode, h]));

    // Aggregate recorded provider costs by provider code
    const costByProvider = new Map<string, bigint>();
    for (const m of mediaRecords) {
      costByProvider.set(m.providerCode, (costByProvider.get(m.providerCode) ?? 0n) + m.providerCostMinor);
    }
    const voiceTotalCost = voiceRecords.reduce((sum, v) => sum + v.providerCostMinor, 0n);

    return {
      providers: providers.map((p) => {
        const mappings = providerModels
          .filter((pm) => pm.providerId === p.id)
          .map((pm) => ({
            id: pm.id,
            modelId: pm.modelId,
            modelCode: modelById.get(pm.modelId)?.code ?? pm.modelId,
            upstreamModelId: pm.upstreamModelId,
            priority: pm.priority,
            isEnabled: pm.isEnabled,
          }));
        const liveAdapter = this.providers.getAdapter(p.code);
        const liveHealth = healthByCode.get(p.code);
        return {
          id: p.id,
          code: p.code,
          displayName: p.displayName,
          baseUrl: p.baseUrl,
          isEnabled: p.isEnabled,
          // Never report HEALTHY unless an actual live adapter verified it
          healthStatus: (liveHealth?.status ?? (liveAdapter ? p.healthStatus : 'UNCONFIGURED')) as ProviderHealthStatus,
          runtimeAdapterConnected: Boolean(liveAdapter),
          lastHealthCheckAt: p.lastHealthCheckAt ? p.lastHealthCheckAt.toISOString() : null,
          recordedProviderCostMinor: (costByProvider.get(p.code) ?? 0n).toString(),
          mappings,
          credentialsStored: false,
          credentialsNote: 'Provider secrets are never stored in database tables or returned via API; configure via server environment variables.',
          updatedAt: p.updatedAt.toISOString(),
        };
      }),
      runtimeHealthReports: healthReports,
      recordedVoiceProviderCostMinor: voiceTotalCost.toString(),
    };
  }

  public async upsertProvider(
    input: {
      code: string;
      displayName: string;
      baseUrl: string | null;
      isEnabled: boolean;
    },
    meta: AdminActorMeta,
  ) {
    const hasLiveAdapter = Boolean(this.providers.getAdapter(input.code));
    const saved = await this.store.runTransaction(async (tx) => {
      const provider = await tx.upsertProvider({
        code: input.code,
        displayName: input.displayName,
        baseUrl: input.baseUrl,
        isEnabled: input.isEnabled,
        healthStatus: hasLiveAdapter ? 'HEALTHY' : 'UNCONFIGURED',
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.provider.upsert',
          resourceType: 'provider',
          resourceId: provider.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            code: provider.code,
            displayName: provider.displayName,
            baseUrl: provider.baseUrl,
            isEnabled: provider.isEnabled,
          },
        },
        tx,
      );

      return provider;
    });

    return {
      provider: {
        id: saved.id,
        code: saved.code,
        displayName: saved.displayName,
        baseUrl: saved.baseUrl,
        isEnabled: saved.isEnabled,
        healthStatus: saved.healthStatus,
        runtimeAdapterConnected: hasLiveAdapter,
        updatedAt: saved.updatedAt.toISOString(),
      },
    };
  }

  public async updateProvider(
    providerId: string,
    patch: {
      displayName?: string;
      baseUrl?: string | null;
      isEnabled?: boolean;
    },
    meta: AdminActorMeta,
  ) {
    const existing = await this.store.findProviderById(providerId);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Provider not found.');

    const updated = await this.store.runTransaction(async (tx) => {
      const next = await tx.updateProvider(providerId, patch);
      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.provider.update',
          resourceType: 'provider',
          resourceId: providerId,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            code: next.code,
            previousIsEnabled: existing.isEnabled,
            newIsEnabled: next.isEnabled,
          },
        },
        tx,
      );
      return next;
    });

    return {
      provider: {
        id: updated.id,
        code: updated.code,
        displayName: updated.displayName,
        baseUrl: updated.baseUrl,
        isEnabled: updated.isEnabled,
        healthStatus: updated.healthStatus,
        runtimeAdapterConnected: Boolean(this.providers.getAdapter(updated.code)),
        updatedAt: updated.updatedAt.toISOString(),
      },
    };
  }

  public async upsertProviderModelMapping(
    providerId: string,
    input: {
      modelCode: string;
      upstreamModelId: string;
      priority: number;
      isEnabled: boolean;
    },
    meta: AdminActorMeta,
  ) {
    const provider = await this.store.findProviderById(providerId);
    if (!provider) throw new AppError(404, 'NOT_FOUND', 'Provider not found.');

    const model = await this.store.findModelByCode(input.modelCode);
    if (!model) throw new AppError(404, 'NOT_FOUND', `Model '${input.modelCode}' not found.`);

    const mapping = await this.store.runTransaction(async (tx) => {
      const saved = await tx.upsertProviderModel({
        providerId: provider.id,
        modelId: model.id,
        upstreamModelId: input.upstreamModelId,
        priority: input.priority,
        isEnabled: input.isEnabled,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.provider.model_mapping.upsert',
          resourceType: 'provider_model',
          resourceId: saved.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            providerCode: provider.code,
            modelCode: model.code,
            upstreamModelId: input.upstreamModelId,
            priority: input.priority,
            isEnabled: input.isEnabled,
          },
        },
        tx,
      );

      return saved;
    });

    return {
      mapping: {
        id: mapping.id,
        providerId: mapping.providerId,
        modelId: mapping.modelId,
        modelCode: model.code,
        upstreamModelId: mapping.upstreamModelId,
        priority: mapping.priority,
        isEnabled: mapping.isEnabled,
      },
    };
  }

  public async updateModelRouteApproval(
    modelId: string,
    input: {
      providerCode: string;
      upstreamModelId: string;
      enabled?: boolean;
      executable?: boolean;
      visibleToCustomers?: boolean;
      commerciallyApproved?: boolean;
      priority?: number;
    },
    meta: AdminActorMeta,
  ) {
    const model = await this.store.findModelById(modelId);
    if (!model) throw new AppError(404, 'NOT_FOUND', 'Model not found.');

    const existingRoutes = await this.store.listRoutesByModelId(model.id);
    const existing = existingRoutes.find(
      (r) =>
        r.providerCode === input.providerCode &&
        r.upstreamModelId === input.upstreamModelId,
    );

    const route = await this.store.runTransaction(async (tx) => {
      const commerciallyApprovedAt =
        input.commerciallyApproved !== undefined
          ? input.commerciallyApproved
            ? new Date()
            : null
          : (existing?.commerciallyApprovedAt ?? null);

      const saved = await tx.upsertModelRoute({
        modelId: model.id,
        providerCode: input.providerCode,
        upstreamModelId: input.upstreamModelId,
        priority: input.priority ?? existing?.priority ?? 100,
        enabled: input.enabled ?? existing?.enabled ?? false,
        providerInputCost: existing?.providerInputCost ?? null,
        providerOutputCost: existing?.providerOutputCost ?? null,
        providerCostCurrency: existing?.providerCostCurrency ?? null,
        lastVerifiedAt: existing?.lastVerifiedAt ?? null,
        lastVerifiedStatus: existing?.lastVerifiedStatus ?? null,
        visibleToCustomers: input.visibleToCustomers ?? existing?.visibleToCustomers ?? false,
        executable: input.executable ?? existing?.executable ?? false,
        commerciallyApprovedAt,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.model_route.approval_updated',
          resourceType: 'model_route',
          resourceId: saved.id,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            modelId: model.id,
            modelCode: model.code,
            providerCode: saved.providerCode,
            upstreamModelId: saved.upstreamModelId,
            priority: saved.priority,
            enabled: saved.enabled,
            executable: saved.executable,
            visibleToCustomers: saved.visibleToCustomers,
            commerciallyApproved: saved.commerciallyApprovedAt !== null,
          },
        },
        tx,
      );

      return saved;
    });

    return {
      route: {
        id: route.id,
        modelId: route.modelId,
        modelCode: model.code,
        providerCode: route.providerCode,
        upstreamModelId: route.upstreamModelId,
        priority: route.priority,
        enabled: route.enabled,
        executable: route.executable,
        visibleToCustomers: route.visibleToCustomers,
        commerciallyApproved: route.commerciallyApprovedAt !== null,
        commerciallyApprovedAt: route.commerciallyApprovedAt?.toISOString() ?? null,
      },
    };
  }

  public async getRoutingPolicy() {
    const policy = await this.store.findRoutingPolicy('default');
    const resolved =
      policy ??
      (await this.store.upsertRoutingPolicy({
        code: 'default',
        strategy: 'AVAILABILITY_AWARE',
        primaryModelCode: 'gpt-4o-mini',
        fallbackModelCodes: ['gemini-2.5-flash', 'deepseek-v3'],
        providerPriority: ['openai', 'anthropic', 'google', 'deepseek'],
        timeoutMs: 30000,
        maxRetries: 2,
        circuitBreakerThreshold: 5,
        allowCrossProviderFallback: true,
        updatedByUserId: null,
      }));

    return {
      policy: {
        code: resolved.code,
        strategy: resolved.strategy,
        primaryModelCode: resolved.primaryModelCode,
        fallbackModelCodes: resolved.fallbackModelCodes,
        providerPriority: resolved.providerPriority,
        timeoutMs: resolved.timeoutMs,
        maxRetries: resolved.maxRetries,
        circuitBreakerThreshold: resolved.circuitBreakerThreshold,
        allowCrossProviderFallback: resolved.allowCrossProviderFallback,
        updatedByUserId: resolved.updatedByUserId,
        updatedAt: resolved.updatedAt.toISOString(),
      },
    };
  }

  public async updateRoutingPolicy(
    input: {
      strategy: RoutingStrategy;
      primaryModelCode: string;
      fallbackModelCodes: string[];
      providerPriority: string[];
      timeoutMs: number;
      maxRetries: number;
      circuitBreakerThreshold: number;
      allowCrossProviderFallback: boolean;
    },
    meta: AdminActorMeta,
  ) {
    const primary = await this.store.findModelByCode(input.primaryModelCode);
    if (!primary) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Primary model '${input.primaryModelCode}' does not exist in model catalog.`,
      );
    }
    for (const fb of input.fallbackModelCodes) {
      const found = await this.store.findModelByCode(fb);
      if (!found) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          `Fallback model '${fb}' does not exist in model catalog.`,
        );
      }
    }

    const updated = await this.store.runTransaction(async (tx) => {
      const saved = await tx.upsertRoutingPolicy({
        code: 'default',
        ...input,
        updatedByUserId: meta.actorUserId,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.routing_policy.update',
          resourceType: 'routing_policy',
          resourceId: saved.code,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            strategy: saved.strategy,
            primaryModelCode: saved.primaryModelCode,
            fallbackModelCodes: saved.fallbackModelCodes,
            timeoutMs: saved.timeoutMs,
            maxRetries: saved.maxRetries,
          },
        },
        tx,
      );

      return saved;
    });

    return {
      policy: {
        code: updated.code,
        strategy: updated.strategy,
        primaryModelCode: updated.primaryModelCode,
        fallbackModelCodes: updated.fallbackModelCodes,
        providerPriority: updated.providerPriority,
        timeoutMs: updated.timeoutMs,
        maxRetries: updated.maxRetries,
        circuitBreakerThreshold: updated.circuitBreakerThreshold,
        allowCrossProviderFallback: updated.allowCrossProviderFallback,
        updatedByUserId: updated.updatedByUserId,
        updatedAt: updated.updatedAt.toISOString(),
      },
    };
  }

  public async getFinanceSummary() {
    const [
      wallets,
      accounts,
      transactions,
      reconciliation,
      voiceRecords,
      mediaRecords,
      marketingAssets,
      users,
    ] = await Promise.all([
      this.store.listAllWallets(),
      this.store.listAllLedgerAccounts(),
      this.store.listAllLedgerTransactions(),
      this.ledger.generateReconciliationReport(),
      this.store.listAllVoiceUsageRecords(5000),
      this.store.listAllMediaGenerations(5000),
      this.store.listAllMarketingAssets(5000),
      this.store.listUsers(2000),
    ]);

    const accountTypeById = new Map(accounts.map((a) => [a.id, a.accountType]));
    const userById = new Map(users.map((u) => [u.id, u]));

    let irrAvailableTotal = 0n;
    let irrReservedTotal = 0n;
    let irrTopupTotal = 0n;
    let irrRevenueTotal = 0n;
    let irrAdjustmentsCreditUser = 0n;
    let irrAdjustmentsDebitUser = 0n;

    for (const w of wallets) {
      if (w.currency === 'IRR_TOMAN') {
        irrAvailableTotal += w.availableMinor;
        irrReservedTotal += w.reservedMinor;
      }
    }

    for (const tx of transactions) {
      if (tx.currency !== 'IRR_TOMAN') continue;
      for (const e of tx.entries) {
        const type = accountTypeById.get(e.accountId);
        if (type === 'PLATFORM_REVENUE') {
          irrRevenueTotal += e.direction === 'CREDIT' ? e.amountMinor : -e.amountMinor;
        } else if (type === 'PLATFORM_TOPUP_CLEARING') {
          irrTopupTotal += e.direction === 'DEBIT' ? e.amountMinor : -e.amountMinor;
        } else if (type === 'PLATFORM_ADJUSTMENT') {
          if (e.direction === 'DEBIT') {
            irrAdjustmentsCreditUser += e.amountMinor;
          } else {
            irrAdjustmentsDebitUser += e.amountMinor;
          }
        }
      }
    }

    const recordedProviderCostIrrMinor =
      voiceRecords.reduce((s, v) => s + v.providerCostMinor, 0n) +
      mediaRecords.reduce((s, m) => s + m.providerCostMinor, 0n) +
      marketingAssets.reduce((s, a) => s + a.providerCostMinor, 0n);

    const netMarginIrrMinor = irrRevenueTotal - recordedProviderCostIrrMinor;

    return {
      generatedAt: new Date().toISOString(),
      irr: {
        currency: 'IRR_TOMAN' as const,
        walletCount: wallets.filter((w) => w.currency === 'IRR_TOMAN').length,
        totalWalletAvailableMinor: irrAvailableTotal.toString(),
        totalWalletReservedMinor: irrReservedTotal.toString(),
        totalTopupsMinor: irrTopupTotal.toString(),
        totalPlatformRevenueMinor: irrRevenueTotal.toString(),
        totalCompensatingCreditsMinor: irrAdjustmentsCreditUser.toString(),
        totalCompensatingDebitsMinor: irrAdjustmentsDebitUser.toString(),
        recordedProviderCostMinor: recordedProviderCostIrrMinor.toString(),
        netMarginMinor: netMarginIrrMinor.toString(),
      },
      usd: null,
      usdNote:
        'USD ledger accounting and external international payment gateway are not enabled; USD totals are explicitly unavailable.',
      reconciliation,
      topWallets: wallets
        .filter((w) => w.currency === 'IRR_TOMAN')
        .sort((a, b) => (b.availableMinor > a.availableMinor ? 1 : b.availableMinor < a.availableMinor ? -1 : 0))
        .slice(0, 20)
        .map((w) => ({
          walletId: w.id,
          userId: w.userId,
          userEmail: userById.get(w.userId)?.email ?? null,
          userDisplayName: userById.get(w.userId)?.displayName ?? null,
          currency: w.currency,
          availableMinor: w.availableMinor.toString(),
          reservedMinor: w.reservedMinor.toString(),
          monthlySpendCapMinor: w.monthlySpendCapMinor?.toString() ?? null,
        })),
    };
  }

  public async listFinanceTransactions(query: {
    transactionType?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(Math.max(1, query.pageSize ?? 25), 100);

    const [transactions, accounts] = await Promise.all([
      this.store.listAllLedgerTransactions(),
      this.store.listAllLedgerAccounts(),
    ]);
    const accountById = new Map(accounts.map((a) => [a.id, a]));

    const filtered = transactions
      .filter((tx) => !query.transactionType || tx.transactionType === query.transactionType)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const total = filtered.length;
    const items = filtered.slice((page - 1) * pageSize, page * pageSize).map((tx) => ({
      id: tx.id,
      idempotencyKey: tx.idempotencyKey,
      transactionType: tx.transactionType,
      currency: tx.currency,
      referenceType: tx.referenceType,
      referenceId: tx.referenceId,
      reason: tx.reason,
      createdByUserId: tx.createdByUserId,
      createdAt: tx.createdAt.toISOString(),
      entries: tx.entries.map((e) => ({
        id: e.id,
        accountId: e.accountId,
        accountCode: accountById.get(e.accountId)?.code ?? e.accountId,
        accountType: accountById.get(e.accountId)?.accountType ?? null,
        direction: e.direction,
        amountMinor: e.amountMinor.toString(),
        currency: e.currency,
      })),
    }));

    return {
      transactions: items,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  public async createCompensatingAdjustment(
    input: {
      userId: string;
      direction: 'CREDIT_USER' | 'DEBIT_USER';
      amountMinor: bigint;
      idempotencyKey: string;
      referenceId: string;
      reason: string;
    },
    meta: AdminActorMeta,
  ) {
    const wallet = await this.store.findWalletByUserId(input.userId, 'IRR_TOMAN');
    if (!wallet) {
      throw new AppError(404, 'NOT_FOUND', 'Target user IRR wallet not found.');
    }

    const res = await this.ledger.createCompensatingAdjustment(
      {
        walletId: wallet.id,
        direction: input.direction,
        amountMinor: input.amountMinor,
        idempotencyKey: input.idempotencyKey,
        referenceId: input.referenceId,
        reason: input.reason,
      },
      meta,
    );

    return {
      replayed: res.replayed,
      wallet: {
        id: res.wallet.id,
        userId: res.wallet.userId,
        currency: res.wallet.currency,
        availableMinor: res.wallet.availableMinor.toString(),
        reservedMinor: res.wallet.reservedMinor.toString(),
      },
      transaction: {
        id: res.transaction.id,
        idempotencyKey: res.transaction.idempotencyKey,
        transactionType: res.transaction.transactionType,
        referenceId: res.transaction.referenceId,
        reason: res.transaction.reason,
        createdAt: res.transaction.createdAt.toISOString(),
      },
    };
  }

  public async getMarketingOverview() {
    const [policies, campaigns, assets] = await Promise.all([
      this.store.listMarketingTierPolicies(),
      this.store.listAllMarketingCampaigns(500),
      this.store.listAllMarketingAssets(1000),
    ]);

    const assetsByType: Record<string, number> = {};
    for (const a of assets) {
      assetsByType[a.assetType] = (assetsByType[a.assetType] ?? 0) + 1;
    }

    return {
      summary: {
        totalCampaigns: campaigns.length,
        totalAssets: assets.length,
        completedAssets: assets.filter((a) => a.status === 'READY').length,
        failedAssets: assets.filter((a) => a.status === 'FAILED').length,
        totalConsumedPoints: assets.reduce((sum, a) => sum + a.consumedPoints, 0),
        totalProviderCostMinor: assets.reduce((sum, a) => sum + a.providerCostMinor, 0n).toString(),
        assetsByType,
      },
      tierPolicies: policies.map((p) => ({
        tierCode: p.tierCode,
        displayName: p.displayName,
        includedCampaigns: p.includedCampaigns,
        includedReels: p.includedReels,
        includedStories: p.includedStories,
        includedImages: p.includedImages,
        includedVideoAds: p.includedVideoAds,
        includedVideoMinutes: p.includedVideoMinutes,
        maxSingleVideoDurationSec: p.maxSingleVideoDurationSec,
        includedVoiceoverOps: p.includedVoiceoverOps,
        allowPaidOverage: p.allowPaidOverage,
        pointsPerImage: p.pointsPerImage,
        pointsPerStory: p.pointsPerStory,
        pointsPerReel: p.pointsPerReel,
        pointsPerVideoMinute: p.pointsPerVideoMinute,
        pricePerPointMinor: p.pricePerPointMinor.toString(),
        currency: p.currency,
        watermarkRemovalAllowed: p.watermarkRemovalAllowed,
        updatedAt: p.updatedAt.toISOString(),
      })),
      recentCampaigns: campaigns.slice(0, 20).map((c) => ({
        id: c.id,
        userId: c.userId,
        title: c.title,
        businessCategory: c.businessCategory,
        status: c.status,
        totalEstimatedPoints: c.totalEstimatedPoints,
        totalConsumedPoints: c.totalConsumedPoints,
        createdAt: c.createdAt.toISOString(),
      })),
    };
  }

  public async updateMarketingTierPolicy(
    tierCode: SubscriptionTierCode,
    patch: {
      includedCampaigns?: number;
      includedReels?: number;
      includedStories?: number;
      includedImages?: number;
      includedVideoAds?: number;
      includedVideoMinutes?: number;
      maxSingleVideoDurationSec?: number;
      allowPaidOverage?: boolean;
      pointsPerImage?: number;
      pointsPerStory?: number;
      pointsPerReel?: number;
      pointsPerVideoMinute?: number;
      pricePerPointMinor?: bigint;
      watermarkRemovalAllowed?: boolean;
    },
    meta: AdminActorMeta,
  ) {
    const existing = await this.store.findMarketingTierPolicy(tierCode);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Marketing tier policy for ${tierCode} not found.`);
    }

    const updated = await this.store.runTransaction(async (tx) => {
      const next = await tx.updateMarketingTierPolicy(tierCode, {
        ...patch,
        updatedByUserId: meta.actorUserId,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.marketing_policy.update',
          resourceType: 'marketing_tier_policy',
          resourceId: tierCode,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            tierCode,
            watermarkRemovalAllowed: next.watermarkRemovalAllowed,
            includedCampaigns: next.includedCampaigns,
          },
        },
        tx,
      );

      return next;
    });

    return {
      policy: {
        ...updated,
        pricePerPointMinor: updated.pricePerPointMinor.toString(),
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    };
  }

  public async listSystemConfigs() {
    const configs = await this.store.listSystemConfigs();
    return {
      configs: configs.map((c) => ({
        key: c.key,
        category: c.category,
        value: c.isSensitive ? '[REDACTED]' : c.valueJson,
        description: c.description,
        isSensitive: c.isSensitive,
        requiresSuperAdmin: c.category === 'MAINTENANCE' || c.category === 'SECURITY',
        updatedByUserId: c.updatedByUserId,
        updatedAt: c.updatedAt.toISOString(),
      })),
    };
  }

  public async updateSystemConfig(
    key: string,
    input: {
      value: unknown;
      category?: SystemConfigCategory;
      description?: string;
      isSensitive?: boolean;
    },
    auth: AdminAuthContext,
    meta: AdminActorMeta,
  ) {
    const existing = await this.store.findSystemConfig(key);
    const category: SystemConfigCategory = existing?.category ?? input.category ?? 'OPERATIONS';

    const isCritical =
      category === 'MAINTENANCE' ||
      category === 'SECURITY' ||
      key.startsWith('security.') ||
      key === 'operations.maintenanceMode';

    if (isCritical && !auth.permissions.includes(PERMISSION_CODES.ADMIN_SYSTEM_CRITICAL)) {
      await this.audit.record({
        actorUserId: meta.actorUserId,
        action: 'admin.config.update.denied',
        resourceType: 'system_config',
        resourceId: key,
        correlationId: meta.correlationId,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        outcome: 'DENIED',
        metadata: {
          key,
          category,
          requiredPermission: PERMISSION_CODES.ADMIN_SYSTEM_CRITICAL,
        },
      });
      throw new AppError(
        403,
        'FORBIDDEN',
        `Updating critical configuration '${key}' requires SUPER_ADMIN (${PERMISSION_CODES.ADMIN_SYSTEM_CRITICAL}).`,
      );
    }

    // Validate critical known keys strictly
    if (key === 'operations.maintenanceMode') {
      if (
        typeof input.value !== 'object' ||
        input.value === null ||
        typeof (input.value as { enabled?: unknown }).enabled !== 'boolean'
      ) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'operations.maintenanceMode requires an object with boolean "enabled".',
        );
      }
    }
    if (key === 'localization.defaultLanguage') {
      if (
        typeof input.value !== 'string' ||
        !['fa', 'ar', 'en', 'es', 'fr'].includes(input.value)
      ) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'localization.defaultLanguage must be one of: fa, ar, en, es, fr.',
        );
      }
    }

    const isSensitive = existing?.isSensitive ?? input.isSensitive ?? false;

    const saved = await this.store.runTransaction(async (tx) => {
      const next = await tx.upsertSystemConfig({
        key,
        category,
        valueJson: input.value,
        description: input.description ?? existing?.description ?? 'System configuration setting',
        isSensitive,
        updatedByUserId: meta.actorUserId,
      });

      await this.audit.record(
        {
          actorUserId: meta.actorUserId,
          action: 'admin.config.update',
          resourceType: 'system_config',
          resourceId: key,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'SUCCESS',
          metadata: {
            key,
            category,
            isSensitive,
            value: isSensitive ? '[REDACTED]' : input.value,
          },
        },
        tx,
      );

      return next;
    });

    return {
      config: {
        key: saved.key,
        category: saved.category,
        value: saved.isSensitive ? '[REDACTED]' : saved.valueJson,
        description: saved.description,
        isSensitive: saved.isSensitive,
        requiresSuperAdmin: saved.category === 'MAINTENANCE' || saved.category === 'SECURITY',
        updatedByUserId: saved.updatedByUserId,
        updatedAt: saved.updatedAt.toISOString(),
      },
    };
  }

  public async listOperationalAlerts(): Promise<{ generatedAt: string; alerts: OperationalAlert[] }> {
    const now = new Date().toISOString();
    const alerts: OperationalAlert[] = [];

    const [
      dbHealth,
      providerHealth,
      reconciliation,
      unresolvedRequests,
      pendingMedia,
      allRequests,
      marketingAssets,
      recentAudit,
      maintenanceCfg,
    ] = await Promise.all([
      this.store.healthCheck(),
      this.providers.getHealthReports(),
      this.ledger.generateReconciliationReport(),
      this.store.listUnresolvedRequests(),
      this.store.listPendingReconciliationMediaGenerations(100),
      this.store.listAllRequests(1000),
      this.store.listAllMarketingAssets(1000),
      this.store.listAuditLogs(200),
      this.store.findSystemConfig('operations.maintenanceMode'),
    ]);

    if (this.store.driverName !== 'prisma') {
      alerts.push({
        id: 'db-non-authoritative-memory',
        severity: 'WARNING',
        category: 'DATABASE',
        title: 'Non-Persistent Storage Active',
        detail:
          'Backend is currently running on InMemoryTransactionalStore because DATABASE_URL is not configured. Configure PostgreSQL before production use.',
        count: null,
        detectedAt: now,
      });
    }

    if (!dbHealth.healthy) {
      alerts.push({
        id: 'db-health-degraded',
        severity: 'CRITICAL',
        category: 'DATABASE',
        title: 'Database Health Check Failed',
        detail: dbHealth.details,
        count: null,
        detectedAt: now,
      });
    }

    if (!reconciliation.isBalanced) {
      alerts.push({
        id: 'ledger-imbalance-detected',
        severity: 'CRITICAL',
        category: 'LEDGER',
        title: 'Double-Entry Ledger Imbalance Detected',
        detail: `Unbalanced transactions: ${reconciliation.unbalancedTransactionIds.length}, wallet discrepancies: ${reconciliation.walletDiscrepancies.length}.`,
        count:
          reconciliation.unbalancedTransactionIds.length +
          reconciliation.walletDiscrepancies.length,
        detectedAt: now,
      });
    }

    const unconfigured = providerHealth.filter((p) => p.status === 'UNCONFIGURED');
    if (unconfigured.length > 0) {
      alerts.push({
        id: 'providers-unconfigured',
        severity: 'WARNING',
        category: 'PROVIDERS',
        title: 'Upstream AI Providers Unconfigured',
        detail: `${unconfigured.length} upstream capability channels have no verified provider adapter connected (${unconfigured.map((p) => p.providerCode).join(', ')}).`,
        count: unconfigured.length,
        detectedAt: now,
      });
    }

    const degradedOrDown = providerHealth.filter(
      (p) => p.status === 'DOWN' || p.status === 'DEGRADED',
    );
    if (degradedOrDown.length > 0) {
      alerts.push({
        id: 'providers-degraded-or-down',
        severity: 'CRITICAL',
        category: 'PROVIDERS',
        title: 'Provider Outage / Degradation',
        detail: `Affected providers: ${degradedOrDown.map((p) => `${p.providerCode} (${p.status})`).join(', ')}.`,
        count: degradedOrDown.length,
        detectedAt: now,
      });
    }

    if (unresolvedRequests.length > 0) {
      alerts.push({
        id: 'requests-unresolved-reconciliation',
        severity: 'CRITICAL',
        category: 'RECONCILIATION',
        title: 'Unresolved Requests Pending Manual Reconciliation',
        detail: `${unresolvedRequests.length} request(s) are in UNKNOWN_REQUIRES_RECONCILIATION state with reserved wallet funds.`,
        count: unresolvedRequests.length,
        detectedAt: now,
      });
    }

    if (pendingMedia.length > 0) {
      alerts.push({
        id: 'media-pending-reconciliation',
        severity: 'WARNING',
        category: 'RECONCILIATION',
        title: 'Interrupted Media Generations Pending Reconciliation',
        detail: `${pendingMedia.length} image/video generation record(s) require manual reconciliation.`,
        count: pendingMedia.length,
        detectedAt: now,
      });
    }

    const failedReqCount = allRequests.filter((r) => r.state === 'FAILED').length;
    if (failedReqCount > 0) {
      alerts.push({
        id: 'requests-failed-count',
        severity: 'INFO',
        category: 'FAILURES',
        title: 'Failed AI Requests Recorded',
        detail: `${failedReqCount} failed request(s) recorded in request lifecycle history.`,
        count: failedReqCount,
        detectedAt: now,
      });
    }

    const failedMarketing = marketingAssets.filter((a) => a.status === 'FAILED').length;
    if (failedMarketing > 0) {
      alerts.push({
        id: 'marketing-assets-failed',
        severity: 'WARNING',
        category: 'FAILURES',
        title: 'Failed Marketing Agent Assets',
        detail: `${failedMarketing} marketing asset generation(s) failed and were not charged quota.`,
        count: failedMarketing,
        detectedAt: now,
      });
    }

    const deniedAuthEvents = recentAudit.filter((l) => l.outcome === 'DENIED').length;
    if (deniedAuthEvents >= 3) {
      alerts.push({
        id: 'security-denied-access-spike',
        severity: 'WARNING',
        category: 'SECURITY',
        title: 'Repeated Authorization Denials Detected',
        detail: `${deniedAuthEvents} denied authorization events found in recent audit logs.`,
        count: deniedAuthEvents,
        detectedAt: now,
      });
    }

    const maintenanceEnabled = Boolean(
      maintenanceCfg &&
        typeof maintenanceCfg.valueJson === 'object' &&
        maintenanceCfg.valueJson !== null &&
        (maintenanceCfg.valueJson as { enabled?: boolean }).enabled,
    );
    if (maintenanceEnabled) {
      alerts.push({
        id: 'system-maintenance-mode-active',
        severity: 'WARNING',
        category: 'MAINTENANCE',
        title: 'Platform Maintenance Mode Active',
        detail: 'Maintenance mode is currently enabled in system configuration.',
        count: null,
        detectedAt: now,
      });
    }

    return { generatedAt: now, alerts };
  }

  public async listAuditLogs(query: {
    limit?: number;
    action?: string;
    outcome?: 'SUCCESS' | 'FAILURE' | 'DENIED';
    resourceType?: string;
    actorUserId?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }) {
    const rawLogs = await this.store.listAuditLogs(Math.min(Math.max(query.limit ?? 200, 1), 500));
    const searchLower = query.search?.trim().toLowerCase() ?? '';

    const filtered = rawLogs.filter((l) => {
      if (query.action && !l.action.toLowerCase().includes(query.action.toLowerCase())) return false;
      if (query.outcome && l.outcome !== query.outcome) return false;
      if (query.resourceType && l.resourceType !== query.resourceType) return false;
      if (query.actorUserId && l.actorUserId !== query.actorUserId) return false;
      if (searchLower) {
        const hay = `${l.action} ${l.resourceType} ${l.resourceId ?? ''} ${l.actorUserId ?? ''} ${l.correlationId}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(Math.max(1, query.pageSize ?? 50), 200);
    const total = filtered.length;
    const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

    return {
      auditLogs: paged.map((l) => ({
        ...l,
        createdAt: l.createdAt.toISOString(),
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  private async assertNotLastSuperAdmin(targetUserId: string): Promise<void> {
    const allUsers = await this.store.listUsers(2000);
    const activeSuperAdmins: string[] = [];
    for (const u of allUsers) {
      if (!u.isActive) continue;
      const roles = await this.store.getUserRoleCodes(u.id);
      if (roles.includes(ROLE_CODES.SUPER_ADMIN)) {
        activeSuperAdmins.push(u.id);
      }
    }
    if (activeSuperAdmins.length <= 1 && activeSuperAdmins.includes(targetUserId)) {
      throw new AppError(
        409,
        'CONFLICT',
        'Cannot suspend or demote the last active SUPER_ADMIN account.',
      );
    }
  }
}
