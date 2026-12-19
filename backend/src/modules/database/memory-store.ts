import crypto from 'node:crypto';
import { AppError } from '../configuration/errors.js';
import {
  ADMIN_ROLE_DESCRIPTIONS,
  DEFAULT_CODE_STUDIO_TIER_POLICIES,
  DEFAULT_MARKETING_TIER_POLICIES,
  DEFAULT_MEDIA_TIER_POLICIES,
  DEFAULT_MODEL_SEEDS,
  DEFAULT_ROLE_PERMISSIONS,
  DEFAULT_ROUTING_POLICY,
  DEFAULT_SUBSCRIPTION_PLAN_CONFIGS,
  DEFAULT_SYSTEM_CONFIGS,
  DEFAULT_VOICE_MODEL_SEEDS,
  DEFAULT_VOICE_TIER_POLICIES,
} from './seeds.js';
import type {
  ApiKeyEntity,
  AuditLogEntity,
  CodeStudioRunRecordEntity,
  CodeStudioTierPolicyEntity,
  CodeStudioWorkspaceEntity,
  CurrencyUnit,
  DataStore,
  IdempotencyRecordEntity,
  LedgerAccountEntity,
  LedgerAccountType,
  LedgerEntryEntity,
  LedgerTransactionEntity,
  LedgerTransactionWithEntries,
  MarketingAssetEntity,
  MarketingCampaignEntity,
  MarketingTierPolicyEntity,
  MediaGenerationRecordEntity,
  MediaGenerationType,
  MediaTierPolicyEntity,
  ModelEntity,
  ModelRouteEntity,
  PermissionEntity,
  PricingVersionEntity,
  ProviderEntity,
  ProviderModelEntity,
  RequestAttemptEntity,
  RequestRecordEntity,
  RoleEntity,
  RoutingPolicyEntity,
  SessionEntity,
  StorageTx,
  SubscriptionEntitlementSnapshotEntity,
  SubscriptionPlanConfigEntity,
  SubscriptionTierCode,
  SystemConfigEntity,
  UsageRecordEntity,
  UserEntity,
  UserSubscriptionEntity,
  UserWatermarkPreferenceEntity,
  VoiceModelConfigEntity,
  VoiceTierPolicyEntity,
  VoiceUsageRecordEntity,
  WalletEntity,
} from './types.js';

interface MemorySnapshot {
  users: Map<string, UserEntity>;
  sessions: Map<string, SessionEntity>;
  roles: Map<string, RoleEntity>;
  permissions: Map<string, PermissionEntity>;
  userRoles: Map<string, Set<string>>;
  rolePermissions: Map<string, Set<string>>;
  apiKeys: Map<string, ApiKeyEntity>;
  providers: Map<string, ProviderEntity>;
  models: Map<string, ModelEntity>;
  pricingVersions: Map<string, PricingVersionEntity>;
  wallets: Map<string, WalletEntity>;
  ledgerAccounts: Map<string, LedgerAccountEntity>;
  ledgerTransactions: Map<string, LedgerTransactionEntity>;
  ledgerEntries: Map<string, LedgerEntryEntity>;
  requestRecords: Map<string, RequestRecordEntity>;
  usageRecords: Map<string, UsageRecordEntity>;
  idempotencyRecords: Map<string, IdempotencyRecordEntity>;
  auditLogs: AuditLogEntity[];
  voiceTierPolicies: Map<SubscriptionTierCode, VoiceTierPolicyEntity>;
  voiceModels: Map<string, VoiceModelConfigEntity>;
  userSubscriptions: Map<string, UserSubscriptionEntity>;
  voiceUsageRecords: Map<string, VoiceUsageRecordEntity>;
  mediaTierPolicies: Map<SubscriptionTierCode, MediaTierPolicyEntity>;
  mediaGenerations: Map<string, MediaGenerationRecordEntity>;
  subscriptionSnapshots: SubscriptionEntitlementSnapshotEntity[];
  codeStudioTierPolicies: Map<SubscriptionTierCode, CodeStudioTierPolicyEntity>;
  codeStudioWorkspaces: Map<string, CodeStudioWorkspaceEntity>;
  codeStudioRuns: CodeStudioRunRecordEntity[];
  marketingTierPolicies: Map<SubscriptionTierCode, MarketingTierPolicyEntity>;
  userWatermarkPreferences: Map<string, UserWatermarkPreferenceEntity>;
  marketingCampaigns: Map<string, MarketingCampaignEntity>;
  marketingAssets: Map<string, MarketingAssetEntity>;
  providerModels: Map<string, ProviderModelEntity>;
  subscriptionPlanConfigs: Map<SubscriptionTierCode, SubscriptionPlanConfigEntity>;
  routingPolicies: Map<string, RoutingPolicyEntity>;
  systemConfigs: Map<string, SystemConfigEntity>;
  modelRoutes: Map<string, ModelRouteEntity>;
  requestAttempts: Map<string, RequestAttemptEntity>;
}

function cloneSnapshot(src: MemorySnapshot): MemorySnapshot {
  return {
    users: new Map([...src.users.entries()].map(([k, v]) => [k, { ...v }])),
    sessions: new Map([...src.sessions.entries()].map(([k, v]) => [k, { ...v }])),
    roles: new Map([...src.roles.entries()].map(([k, v]) => [k, { ...v }])),
    permissions: new Map([...src.permissions.entries()].map(([k, v]) => [k, { ...v }])),
    userRoles: new Map([...src.userRoles.entries()].map(([k, v]) => [k, new Set(v)])),
    rolePermissions: new Map([...src.rolePermissions.entries()].map(([k, v]) => [k, new Set(v)])),
    apiKeys: new Map([...src.apiKeys.entries()].map(([k, v]) => [k, { ...v }])),
    providers: new Map([...src.providers.entries()].map(([k, v]) => [k, { ...v }])),
    models: new Map([...src.models.entries()].map(([k, v]) => [k, { ...v }])),
    pricingVersions: new Map([...src.pricingVersions.entries()].map(([k, v]) => [k, { ...v }])),
    wallets: new Map([...src.wallets.entries()].map(([k, v]) => [k, { ...v }])),
    ledgerAccounts: new Map([...src.ledgerAccounts.entries()].map(([k, v]) => [k, { ...v }])),
    ledgerTransactions: new Map([...src.ledgerTransactions.entries()].map(([k, v]) => [k, { ...v }])),
    ledgerEntries: new Map([...src.ledgerEntries.entries()].map(([k, v]) => [k, { ...v }])),
    requestRecords: new Map([...src.requestRecords.entries()].map(([k, v]) => [k, { ...v }])),
    usageRecords: new Map([...src.usageRecords.entries()].map(([k, v]) => [k, { ...v }])),
    idempotencyRecords: new Map([...src.idempotencyRecords.entries()].map(([k, v]) => [k, { ...v }])),
    auditLogs: src.auditLogs.map((a) => ({ ...a })),
    voiceTierPolicies: new Map(
      [...src.voiceTierPolicies.entries()].map(([k, v]) => [
        k,
        { ...v, allowedVoiceModelCodes: [...v.allowedVoiceModelCodes] },
      ]),
    ),
    voiceModels: new Map([...src.voiceModels.entries()].map(([k, v]) => [k, { ...v }])),
    userSubscriptions: new Map([...src.userSubscriptions.entries()].map(([k, v]) => [k, { ...v }])),
    voiceUsageRecords: new Map([...src.voiceUsageRecords.entries()].map(([k, v]) => [k, { ...v }])),
    mediaTierPolicies: new Map([...src.mediaTierPolicies.entries()].map(([k, v]) => [k, { ...v }])),
    mediaGenerations: new Map([...src.mediaGenerations.entries()].map(([k, v]) => [k, { ...v }])),
    subscriptionSnapshots: src.subscriptionSnapshots.map((s) => ({
      ...s,
      policySnapshotJson: { ...s.policySnapshotJson },
    })),
    codeStudioTierPolicies: new Map(
      [...src.codeStudioTierPolicies.entries()].map(([k, v]) => [
        k,
        { ...v, allowedModelCodes: [...v.allowedModelCodes] },
      ]),
    ),
    codeStudioWorkspaces: new Map(
      [...src.codeStudioWorkspaces.entries()].map(([k, v]) => [
        k,
        { ...v, memoryJson: structuredClone(v.memoryJson) },
      ]),
    ),
    codeStudioRuns: src.codeStudioRuns.map((r) => ({ ...r })),
    marketingTierPolicies: new Map(
      [...src.marketingTierPolicies.entries()].map(([k, v]) => [k, { ...v }]),
    ),
    userWatermarkPreferences: new Map(
      [...src.userWatermarkPreferences.entries()].map(([k, v]) => [k, { ...v }]),
    ),
    marketingCampaigns: new Map(
      [...src.marketingCampaigns.entries()].map(([k, v]) => [
        k,
        {
          ...v,
          conversationMessagesJson: structuredClone(v.conversationMessagesJson),
          scenariosJson: structuredClone(v.scenariosJson),
        },
      ]),
    ),
    marketingAssets: new Map(
      [...src.marketingAssets.entries()].map(([k, v]) => [
        k,
        { ...v, hashtags: [...v.hashtags] },
      ]),
    ),
    providerModels: new Map([...src.providerModels.entries()].map(([k, v]) => [k, { ...v }])),
    subscriptionPlanConfigs: new Map(
      [...src.subscriptionPlanConfigs.entries()].map(([k, v]) => [
        k,
        { ...v, allowedModelCodes: [...v.allowedModelCodes], features: [...v.features] },
      ]),
    ),
    routingPolicies: new Map(
      [...src.routingPolicies.entries()].map(([k, v]) => [
        k,
        {
          ...v,
          fallbackModelCodes: [...v.fallbackModelCodes],
          providerPriority: [...v.providerPriority],
        },
      ]),
    ),
    systemConfigs: new Map(
      [...src.systemConfigs.entries()].map(([k, v]) => [
        k,
        { ...v, valueJson: structuredClone(v.valueJson) },
      ]),
    ),
    modelRoutes: new Map([...src.modelRoutes.entries()].map(([k, v]) => [k, { ...v }])),
    requestAttempts: new Map([...src.requestAttempts.entries()].map(([k, v]) => [k, { ...v }])),
  };
}

/**
 * ACID-equivalent transactional in-memory store with per-key async mutex serialization,
 * rollback on error, PostgreSQL-matching UNIQUE & CHECK constraints, and append-only enforcement.
 * Intended for deterministic automated verification when an external PostgreSQL daemon is unavailable.
 */
export class InMemoryTransactionalStore implements DataStore {
  public readonly driverName = 'memory' as const;
  private state: MemorySnapshot;
  private txTail: Promise<void> = Promise.resolve();

  constructor() {
    this.state = {
      users: new Map(),
      sessions: new Map(),
      roles: new Map(),
      permissions: new Map(),
      userRoles: new Map(),
      rolePermissions: new Map(),
      apiKeys: new Map(),
      providers: new Map(),
      models: new Map(),
      pricingVersions: new Map(),
      wallets: new Map(),
      ledgerAccounts: new Map(),
      ledgerTransactions: new Map(),
      ledgerEntries: new Map(),
      requestRecords: new Map(),
      usageRecords: new Map(),
      idempotencyRecords: new Map(),
      auditLogs: [],
      voiceTierPolicies: new Map(),
      voiceModels: new Map(),
      userSubscriptions: new Map(),
      voiceUsageRecords: new Map(),
      mediaTierPolicies: new Map(),
      mediaGenerations: new Map(),
      subscriptionSnapshots: [],
      codeStudioTierPolicies: new Map(),
      codeStudioWorkspaces: new Map(),
      codeStudioRuns: [],
      marketingTierPolicies: new Map(),
      userWatermarkPreferences: new Map(),
      marketingCampaigns: new Map(),
      marketingAssets: new Map(),
      providerModels: new Map(),
      subscriptionPlanConfigs: new Map(),
      routingPolicies: new Map(),
      systemConfigs: new Map(),
      modelRoutes: new Map(),
      requestAttempts: new Map(),
    };
  }

  public async runTransaction<T>(fn: (tx: StorageTx) => Promise<T>): Promise<T> {
    let releaseLock!: () => void;
    const prev = this.txTail;
    this.txTail = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    await prev;

    const workingCopy = cloneSnapshot(this.state);
    const txHandle = this.buildTxView(workingCopy);
    try {
      const result = await fn(txHandle);
      this.state = workingCopy;
      return result;
    } finally {
      releaseLock();
    }
  }

  public async seedDefaults(): Promise<void> {
    await this.runTransaction(async (tx) => {
      const now = new Date();
      // Seed roles & permissions
      for (const [roleCode, perms] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
        let role = [...this.workingRoles(tx)].find((r) => r.code === roleCode);
        if (!role) {
          role = {
            id: crypto.randomUUID(),
            code: roleCode,
            name: roleCode,
            description: ADMIN_ROLE_DESCRIPTIONS[roleCode] ?? `${roleCode} role`,
            createdAt: now,
          };
          (tx as unknown as { __snap: MemorySnapshot }).__snap.roles.set(role.id, role);
        }
        const snap = (tx as unknown as { __snap: MemorySnapshot }).__snap;
        const permSet = snap.rolePermissions.get(role.id) ?? new Set<string>();
        for (const permCode of perms) {
          let perm = [...snap.permissions.values()].find((p) => p.code === permCode);
          if (!perm) {
            perm = {
              id: crypto.randomUUID(),
              code: permCode,
              description: permCode,
              createdAt: now,
            };
            snap.permissions.set(perm.id, perm);
          }
          permSet.add(perm.id);
        }
        snap.rolePermissions.set(role.id, permSet);
      }

      // Seed default platform ledger accounts
      await tx.findOrCreateLedgerAccount({
        code: 'PLATFORM:REVENUE:IRR_TOMAN',
        walletId: null,
        accountType: 'PLATFORM_REVENUE',
        currency: 'IRR_TOMAN',
      });
      await tx.findOrCreateLedgerAccount({
        code: 'PLATFORM:TOPUP_CLEARING:IRR_TOMAN',
        walletId: null,
        accountType: 'PLATFORM_TOPUP_CLEARING',
        currency: 'IRR_TOMAN',
      });
      await tx.findOrCreateLedgerAccount({
        code: 'PLATFORM:ADJUSTMENT:IRR_TOMAN',
        walletId: null,
        accountType: 'PLATFORM_ADJUSTMENT',
        currency: 'IRR_TOMAN',
      });

      // Seed unconfigured upstream provider placeholder (explicitly disabled)
      const snap = (tx as unknown as { __snap: MemorySnapshot }).__snap;
      if (![...snap.providers.values()].some((p) => p.code === 'upstream-unconfigured')) {
        const providerId = crypto.randomUUID();
        snap.providers.set(providerId, {
          id: providerId,
          code: 'upstream-unconfigured',
          displayName: 'Upstream Gateway (Not Connected in Script 02)',
          baseUrl: null,
          isEnabled: false,
          healthStatus: 'UNCONFIGURED',
          lastHealthCheckAt: null,
          createdAt: now,
          updatedAt: now,
        });
      }

      // Seed reference models + pricing versions
      for (const seed of DEFAULT_MODEL_SEEDS) {
        if (![...snap.models.values()].some((m) => m.code === seed.code)) {
          const modelId = crypto.randomUUID();
          snap.models.set(modelId, {
            id: modelId,
            code: seed.code,
            displayName: seed.displayName,
            routingProfile: seed.routingProfile,
            contextWindow: seed.contextWindow,
            supportsVision: seed.supportsVision,
            supportsStreaming: seed.supportsStreaming,
            isActive: true,
            hubCategory: seed.hubCategory,
            providerName: seed.providerName,
            connectionStatus: seed.connectionStatus,
            capabilities: seed.capabilities ? [...seed.capabilities] : undefined,
            limitations: seed.limitations ? [...seed.limitations] : undefined,
            pointsCost: seed.pointsCost,
            termsOfUse: seed.termsOfUse,
            directTestSupported: seed.directTestSupported,
            createdAt: now,
            updatedAt: now,
          });
          const pricingId = crypto.randomUUID();
          snap.pricingVersions.set(pricingId, {
            id: pricingId,
            modelId,
            version: 1,
            currency: 'IRR_TOMAN',
            inputPricePer1MMinor: seed.inputPricePer1MMinor,
            outputPricePer1MMinor: seed.outputPricePer1MMinor,
            overheadPerReqMinor: seed.overheadPerReqMinor,
            effectiveFrom: now,
            effectiveTo: null,
            isActive: true,
            createdAt: now,
          });
        }
      }

      // Seed configurable voice models & tier policies (initial commercial proposals)
      for (const vm of DEFAULT_VOICE_MODEL_SEEDS) {
        if (![...snap.voiceModels.values()].some((m) => m.code === vm.code)) {
          const vmId = crypto.randomUUID();
          snap.voiceModels.set(vmId, {
            id: vmId,
            code: vm.code,
            displayName: vm.displayName,
            qualityTier: vm.qualityTier,
            providerCode: vm.providerCode,
            upstreamModelId: vm.upstreamModelId,
            isEnabled: vm.isEnabled,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      for (const policy of DEFAULT_VOICE_TIER_POLICIES) {
        if (!snap.voiceTierPolicies.has(policy.tierCode)) {
          snap.voiceTierPolicies.set(policy.tierCode, {
            id: crypto.randomUUID(),
            tierCode: policy.tierCode,
            displayName: policy.displayName,
            includedSeconds: policy.includedSeconds,
            rollingWindowHours: policy.rollingWindowHours,
            maxSessionSeconds: policy.maxSessionSeconds,
            overagePricePerMinuteMinor: policy.overagePricePerMinuteMinor,
            currency: 'IRR_TOMAN',
            allowPaidOverage: policy.allowPaidOverage,
            allowedVoiceModelCodes: [...policy.allowedVoiceModelCodes],
            updatedByUserId: null,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      for (const mp of DEFAULT_MEDIA_TIER_POLICIES) {
        if (!snap.mediaTierPolicies.has(mp.tierCode)) {
          snap.mediaTierPolicies.set(mp.tierCode, {
            id: crypto.randomUUID(),
            tierCode: mp.tierCode,
            imageEnabled: mp.imageEnabled,
            imageQuotaLimit: mp.imageQuotaLimit,
            imageResetPeriodHours: mp.imageResetPeriodHours,
            imageOveragePriceMinor: mp.imageOveragePriceMinor,
            imageAllowPaidOverage: mp.imageAllowPaidOverage,
            videoEnabled: mp.videoEnabled,
            videoQuotaLimit: mp.videoQuotaLimit,
            videoResetPeriodHours: mp.videoResetPeriodHours,
            videoOveragePriceMinor: mp.videoOveragePriceMinor,
            videoAllowPaidOverage: mp.videoAllowPaidOverage,
            currency: 'IRR_TOMAN',
            updatedByUserId: null,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      for (const csp of DEFAULT_CODE_STUDIO_TIER_POLICIES) {
        if (!snap.codeStudioTierPolicies.has(csp.tierCode)) {
          snap.codeStudioTierPolicies.set(csp.tierCode, {
            id: crypto.randomUUID(),
            tierCode: csp.tierCode,
            enabled: csp.enabled,
            maxWorkspaces: csp.maxWorkspaces,
            maxRepoSizeMb: csp.maxRepoSizeMb,
            maxSessionsPerDay: csp.maxSessionsPerDay,
            maxSandboxRunsPerDay: csp.maxSandboxRunsPerDay,
            maxRunTimeoutSec: csp.maxRunTimeoutSec,
            maxParallelTasks: csp.maxParallelTasks,
            priorityWeight: csp.priorityWeight,
            webResearchEnabled: csp.webResearchEnabled,
            githubEnabled: csp.githubEnabled,
            allowedModelCodes: [...csp.allowedModelCodes],
            updatedByUserId: null,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      for (const mtp of DEFAULT_MARKETING_TIER_POLICIES) {
        if (!snap.marketingTierPolicies.has(mtp.tierCode)) {
          snap.marketingTierPolicies.set(mtp.tierCode, {
            id: crypto.randomUUID(),
            tierCode: mtp.tierCode,
            displayName: mtp.displayName,
            includedCampaigns: mtp.includedCampaigns,
            includedReels: mtp.includedReels,
            includedStories: mtp.includedStories,
            includedImages: mtp.includedImages,
            includedVideoAds: mtp.includedVideoAds,
            includedVideoMinutes: mtp.includedVideoMinutes,
            maxSingleVideoDurationSec: mtp.maxSingleVideoDurationSec,
            includedVoiceoverOps: mtp.includedVoiceoverOps,
            allowPaidOverage: mtp.allowPaidOverage,
            pointsPerImage: mtp.pointsPerImage,
            pointsPerStory: mtp.pointsPerStory,
            pointsPerReel: mtp.pointsPerReel,
            pointsPerVideoMinute: mtp.pointsPerVideoMinute,
            pricePerPointMinor: mtp.pricePerPointMinor,
            currency: 'IRR_TOMAN',
            watermarkRemovalAllowed: mtp.watermarkRemovalAllowed,
            updatedByUserId: null,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      for (const plan of DEFAULT_SUBSCRIPTION_PLAN_CONFIGS) {
        if (!snap.subscriptionPlanConfigs.has(plan.tierCode)) {
          snap.subscriptionPlanConfigs.set(plan.tierCode, {
            id: crypto.randomUUID(),
            tierCode: plan.tierCode,
            displayName: plan.displayName,
            description: plan.description,
            priceIrrMinor: plan.priceIrrMinor,
            priceUsdCents: plan.priceUsdCents,
            durationDays: plan.durationDays,
            chatDailyLimit: plan.chatDailyLimit,
            apiRpmLimit: plan.apiRpmLimit,
            marketingEnabled: plan.marketingEnabled,
            codeStudioEnabled: plan.codeStudioEnabled,
            allowedModelCodes: [...plan.allowedModelCodes],
            features: [...plan.features],
            effectiveFrom: now,
            isActive: plan.isActive,
            updatedByUserId: null,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      if (!snap.routingPolicies.has(DEFAULT_ROUTING_POLICY.code)) {
        snap.routingPolicies.set(DEFAULT_ROUTING_POLICY.code, {
          id: crypto.randomUUID(),
          code: DEFAULT_ROUTING_POLICY.code,
          strategy: DEFAULT_ROUTING_POLICY.strategy,
          primaryModelCode: DEFAULT_ROUTING_POLICY.primaryModelCode,
          fallbackModelCodes: [...DEFAULT_ROUTING_POLICY.fallbackModelCodes],
          providerPriority: [...DEFAULT_ROUTING_POLICY.providerPriority],
          timeoutMs: DEFAULT_ROUTING_POLICY.timeoutMs,
          maxRetries: DEFAULT_ROUTING_POLICY.maxRetries,
          circuitBreakerThreshold: DEFAULT_ROUTING_POLICY.circuitBreakerThreshold,
          allowCrossProviderFallback: DEFAULT_ROUTING_POLICY.allowCrossProviderFallback,
          updatedByUserId: null,
          createdAt: now,
          updatedAt: now,
        });
      }

      for (const cfg of DEFAULT_SYSTEM_CONFIGS) {
        if (!snap.systemConfigs.has(cfg.key)) {
          snap.systemConfigs.set(cfg.key, {
            id: crypto.randomUUID(),
            key: cfg.key,
            category: cfg.category,
            valueJson: structuredClone(cfg.valueJson),
            description: cfg.description,
            isSensitive: cfg.isSensitive,
            updatedByUserId: null,
            createdAt: now,
            updatedAt: now,
          });
        }
      }
    });
  }

  private workingRoles(tx: StorageTx): RoleEntity[] {
    return [...(tx as unknown as { __snap: MemorySnapshot }).__snap.roles.values()];
  }

  public async healthCheck(): Promise<{ healthy: boolean; latencyMs: number; details: string }> {
    return {
      healthy: true,
      latencyMs: 0,
      details: 'In-memory transactional storage adapter active (test/dev fallback)',
    };
  }

  public async close(): Promise<void> {
    // Nothing to close for in-memory adapter
  }

  private buildTxView(snap: MemorySnapshot): StorageTx & { __snap: MemorySnapshot } {
    return {
      __snap: snap,
      async findUserByEmail(email: string) {
        const normalized = email.trim().toLowerCase();
        return [...snap.users.values()].find((u) => u.email === normalized) ?? null;
      },
      async findUserById(id: string) {
        return snap.users.get(id) ?? null;
      },
      async listUsers(limit: number) {
        return [...snap.users.values()]
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, limit);
      },
      async createUser(input) {
        const normalized = input.email.trim().toLowerCase();
        if ([...snap.users.values()].some((u) => u.email === normalized)) {
          throw new AppError(409, 'CONFLICT', 'An account with this email already exists.');
        }
        const now = new Date();
        const user: UserEntity = {
          ...input,
          email: normalized,
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        snap.users.set(user.id, user);
        return { ...user };
      },
      async updateUser(id, patch) {
        const existing = snap.users.get(id);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'User not found.');
        const updated: UserEntity = { ...existing, ...patch, updatedAt: new Date() };
        snap.users.set(id, updated);
        return { ...updated };
      },
      async assignRoleToUser(userId, roleCode) {
        const role = [...snap.roles.values()].find((r) => r.code === roleCode);
        if (!role) throw new AppError(404, 'NOT_FOUND', `Role ${roleCode} not found.`);
        const set = snap.userRoles.get(userId) ?? new Set<string>();
        set.add(role.id);
        snap.userRoles.set(userId, set);
      },
      async replaceUserRoles(userId, roleCodes) {
        if (!snap.users.has(userId)) throw new AppError(404, 'NOT_FOUND', 'User not found.');
        const uniqueCodes = [...new Set(roleCodes)];
        const resolvedRoleIds = new Set<string>();
        for (const code of uniqueCodes) {
          const role = [...snap.roles.values()].find((r) => r.code === code);
          if (!role) throw new AppError(404, 'NOT_FOUND', `Role ${code} not found.`);
          resolvedRoleIds.add(role.id);
        }
        snap.userRoles.set(userId, resolvedRoleIds);
        return uniqueCodes;
      },
      async getUserRoleCodes(userId) {
        const roleIds = snap.userRoles.get(userId) ?? new Set<string>();
        return [...roleIds]
          .map((rid) => snap.roles.get(rid)?.code)
          .filter((c): c is string => Boolean(c));
      },
      async getUserPermissionCodes(userId) {
        const roleIds = snap.userRoles.get(userId) ?? new Set<string>();
        const codes = new Set<string>();
        for (const rid of roleIds) {
          const permIds = snap.rolePermissions.get(rid) ?? new Set<string>();
          for (const pid of permIds) {
            const p = snap.permissions.get(pid);
            if (p) codes.add(p.code);
          }
        }
        return [...codes];
      },
      async listRolesWithPermissions() {
        return [...snap.roles.values()].map((role) => {
          const permIds = snap.rolePermissions.get(role.id) ?? new Set<string>();
          const permissionCodes = [...permIds]
            .map((pid) => snap.permissions.get(pid)?.code)
            .filter((c): c is string => Boolean(c))
            .sort();
          return { role: { ...role }, permissionCodes };
        });
      },

      async createSession(input) {
        if ([...snap.sessions.values()].some((s) => s.tokenHash === input.tokenHash)) {
          throw new AppError(409, 'CONFLICT', 'Duplicate session token hash.');
        }
        const session: SessionEntity = {
          ...input,
          id: crypto.randomUUID(),
          createdAt: new Date(),
        };
        snap.sessions.set(session.id, session);
        return { ...session };
      },
      async findSessionByTokenHash(tokenHash) {
        return [...snap.sessions.values()].find((s) => s.tokenHash === tokenHash) ?? null;
      },
      async revokeSession(id, revokedAt) {
        const s = snap.sessions.get(id);
        if (s) {
          snap.sessions.set(id, { ...s, revokedAt });
        }
      },
      async revokeAllUserSessions(userId, revokedAt) {
        let count = 0;
        for (const [id, s] of snap.sessions.entries()) {
          if (s.userId === userId && s.revokedAt === null) {
            snap.sessions.set(id, { ...s, revokedAt });
            count += 1;
          }
        }
        return count;
      },

      async createApiKey(input) {
        if (input.spendCapMinor < 0n || input.spentMinor < 0n || input.rateLimitRpm <= 0) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid API key numeric constraints.');
        }
        if ([...snap.apiKeys.values()].some((k) => k.keyHash === input.keyHash)) {
          throw new AppError(409, 'CONFLICT', 'Duplicate API key hash.');
        }
        const now = new Date();
        const key: ApiKeyEntity = {
          ...input,
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        snap.apiKeys.set(key.id, key);
        return { ...key };
      },
      async listApiKeysByUser(userId) {
        return [...snap.apiKeys.values()]
          .filter((k) => k.userId === userId)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      },
      async listAllApiKeys() {
        return [...snap.apiKeys.values()].sort(
          (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
        );
      },
      async findApiKeyById(id) {
        return snap.apiKeys.get(id) ?? null;
      },
      async findApiKeyByHash(keyHash) {
        return [...snap.apiKeys.values()].find((k) => k.keyHash === keyHash) ?? null;
      },
      async updateApiKey(id, patch) {
        const existing = snap.apiKeys.get(id);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'API key not found.');
        const updated: ApiKeyEntity = { ...existing, ...patch, updatedAt: new Date() };
        if (updated.spendCapMinor < 0n || updated.spentMinor < 0n || updated.rateLimitRpm <= 0) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid API key numeric constraints.');
        }
        snap.apiKeys.set(id, updated);
        return { ...updated };
      },

      async listActiveModels() {
        const activeModels = [...snap.models.values()].filter((m) => m.isActive);
        return activeModels.map((model) => {
          const activePricing =
            [...snap.pricingVersions.values()]
              .filter((p) => p.modelId === model.id && p.isActive)
              .sort((a, b) => b.version - a.version)[0] ?? null;
          return { model: { ...model }, activePricing: activePricing ? { ...activePricing } : null };
        });
      },
      async listAllModels() {
        return [...snap.models.values()].map((model) => {
          const activePricing =
            [...snap.pricingVersions.values()]
              .filter((p) => p.modelId === model.id && p.isActive)
              .sort((a, b) => b.version - a.version)[0] ?? null;
          return { model: { ...model }, activePricing: activePricing ? { ...activePricing } : null };
        });
      },
      async findModelByCode(code) {
        return [...snap.models.values()].find((m) => m.code === code) ?? null;
      },
      async findModelById(id) {
        return snap.models.get(id) ?? null;
      },
      async findActivePricingByModelId(modelId) {
        return (
          [...snap.pricingVersions.values()]
            .filter((p) => p.modelId === modelId && p.isActive)
            .sort((a, b) => b.version - a.version)[0] ?? null
        );
      },
      async createModelWithPricing(input) {
        const code = input.code.trim();
        if ([...snap.models.values()].some((m) => m.code === code)) {
          throw new AppError(409, 'CONFLICT', `Model code "${code}" already exists.`);
        }
        const now = new Date();
        const model: ModelEntity = {
          id: crypto.randomUUID(),
          code,
          displayName: input.displayName.trim(),
          routingProfile: input.routingProfile,
          contextWindow: input.contextWindow,
          supportsVision: input.supportsVision,
          supportsStreaming: input.supportsStreaming,
          isActive: input.isActive,
          hubCategory: input.hubCategory ?? 'CHAT_REASONING',
          providerName: input.providerName,
          connectionStatus: input.connectionStatus ?? 'IN_SETUP',
          capabilities: input.capabilities ? [...input.capabilities] : [],
          limitations: input.limitations ? [...input.limitations] : [],
          pointsCost: input.pointsCost ?? 1,
          termsOfUse: input.termsOfUse,
          directTestSupported: input.directTestSupported ?? false,
          createdAt: now,
          updatedAt: now,
        };
        snap.models.set(model.id, model);
        const pricing: PricingVersionEntity = {
          id: crypto.randomUUID(),
          modelId: model.id,
          version: 1,
          currency: 'IRR_TOMAN',
          inputPricePer1MMinor: input.pricing.inputPricePer1MMinor,
          outputPricePer1MMinor: input.pricing.outputPricePer1MMinor,
          overheadPerReqMinor: input.pricing.overheadPerReqMinor,
          effectiveFrom: now,
          effectiveTo: null,
          isActive: true,
          createdAt: now,
        };
        snap.pricingVersions.set(pricing.id, pricing);
        return { model: { ...model }, activePricing: { ...pricing } };
      },
      async updateModel(id, patch) {
        const existing = snap.models.get(id);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Model not found.');
        const updated: ModelEntity = {
          ...existing,
          ...patch,
          capabilities: patch.capabilities ? [...patch.capabilities] : existing.capabilities,
          limitations: patch.limitations ? [...patch.limitations] : existing.limitations,
          updatedAt: new Date(),
        };
        snap.models.set(id, updated);
        return { ...updated };
      },
      async upsertModelPricing(modelId, pricing) {
        if (!snap.models.has(modelId)) throw new AppError(404, 'NOT_FOUND', 'Model not found.');
        const now = new Date();
        const existingVersions = [...snap.pricingVersions.values()].filter(
          (p) => p.modelId === modelId,
        );
        let maxVersion = 0;
        for (const p of existingVersions) {
          if (p.version > maxVersion) maxVersion = p.version;
          if (p.isActive) {
            snap.pricingVersions.set(p.id, { ...p, isActive: false, effectiveTo: now });
          }
        }
        const next: PricingVersionEntity = {
          id: crypto.randomUUID(),
          modelId,
          version: maxVersion + 1,
          currency: 'IRR_TOMAN',
          inputPricePer1MMinor: pricing.inputPricePer1MMinor,
          outputPricePer1MMinor: pricing.outputPricePer1MMinor,
          overheadPerReqMinor: pricing.overheadPerReqMinor,
          effectiveFrom: now,
          effectiveTo: null,
          isActive: true,
          createdAt: now,
        };
        snap.pricingVersions.set(next.id, next);
        return { ...next };
      },
      async listProviders() {
        return [...snap.providers.values()].map((p) => ({ ...p }));
      },
      async findProviderById(id) {
        const p = snap.providers.get(id);
        return p ? { ...p } : null;
      },
      async findProviderByCode(code) {
        const p = [...snap.providers.values()].find((item) => item.code === code);
        return p ? { ...p } : null;
      },
      async upsertProvider(input) {
        const now = new Date();
        const existing = [...snap.providers.values()].find((p) => p.code === input.code);
        if (existing) {
          const updated: ProviderEntity = {
            ...existing,
            displayName: input.displayName,
            baseUrl: input.baseUrl,
            isEnabled: input.isEnabled,
            healthStatus: input.healthStatus,
            updatedAt: now,
          };
          snap.providers.set(existing.id, updated);
          return { ...updated };
        }
        const created: ProviderEntity = {
          id: crypto.randomUUID(),
          code: input.code,
          displayName: input.displayName,
          baseUrl: input.baseUrl,
          isEnabled: input.isEnabled,
          healthStatus: input.healthStatus,
          lastHealthCheckAt: null,
          createdAt: now,
          updatedAt: now,
        };
        snap.providers.set(created.id, created);
        return { ...created };
      },
      async updateProvider(id, patch) {
        const existing = snap.providers.get(id);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Provider not found.');
        const updated: ProviderEntity = { ...existing, ...patch, updatedAt: new Date() };
        snap.providers.set(id, updated);
        return { ...updated };
      },
      async listProviderModels(providerId) {
        return [...snap.providerModels.values()]
          .filter((pm) => !providerId || pm.providerId === providerId)
          .sort((a, b) => a.priority - b.priority)
          .map((pm) => ({ ...pm }));
      },
      async upsertProviderModel(input) {
        if (!snap.providers.has(input.providerId)) {
          throw new AppError(404, 'NOT_FOUND', 'Provider not found.');
        }
        if (!snap.models.has(input.modelId)) {
          throw new AppError(404, 'NOT_FOUND', 'Model not found.');
        }
        const now = new Date();
        const existing = [...snap.providerModels.values()].find(
          (pm) => pm.providerId === input.providerId && pm.modelId === input.modelId,
        );
        if (existing) {
          const updated: ProviderModelEntity = {
            ...existing,
            upstreamModelId: input.upstreamModelId,
            priority: input.priority,
            isEnabled: input.isEnabled,
            updatedAt: now,
          };
          snap.providerModels.set(existing.id, updated);
          return { ...updated };
        }
        const created: ProviderModelEntity = {
          id: crypto.randomUUID(),
          providerId: input.providerId,
          modelId: input.modelId,
          upstreamModelId: input.upstreamModelId,
          priority: input.priority,
          isEnabled: input.isEnabled,
          p50LatencyMs: null,
          p95LatencyMs: null,
          createdAt: now,
          updatedAt: now,
        };
        snap.providerModels.set(created.id, created);
        return { ...created };
      },

      async createWalletWithAccounts(userId, currency) {
        const existing = [...snap.wallets.values()].find(
          (w) => w.userId === userId && w.currency === currency,
        );
        if (existing) {
          throw new AppError(409, 'CONFLICT', 'Wallet already exists for user and currency.');
        }
        const now = new Date();
        const wallet: WalletEntity = {
          id: crypto.randomUUID(),
          userId,
          currency,
          availableMinor: 0n,
          reservedMinor: 0n,
          monthlySpendCapMinor: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
        };
        snap.wallets.set(wallet.id, wallet);
        const availId = crypto.randomUUID();
        snap.ledgerAccounts.set(availId, {
          id: availId,
          walletId: wallet.id,
          code: `WALLET:${wallet.id}:AVAILABLE`,
          accountType: 'USER_AVAILABLE',
          currency,
          createdAt: now,
        });
        const resId = crypto.randomUUID();
        snap.ledgerAccounts.set(resId, {
          id: resId,
          walletId: wallet.id,
          code: `WALLET:${wallet.id}:RESERVED`,
          accountType: 'USER_RESERVED',
          currency,
          createdAt: now,
        });
        return { ...wallet };
      },
      async findWalletByUserId(userId, currency) {
        return (
          [...snap.wallets.values()].find((w) => w.userId === userId && w.currency === currency) ??
          null
        );
      },
      async lockWalletById(walletId) {
        const w = snap.wallets.get(walletId);
        return w ? { ...w } : null;
      },
      async updateWalletBalances(walletId, patch) {
        const existing = snap.wallets.get(walletId);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Wallet not found.');
        if (existing.version !== patch.expectedVersion) {
          throw new AppError(409, 'CONFLICT', 'Concurrent wallet modification detected.');
        }
        if (patch.availableMinor < 0n) {
          throw new AppError(402, 'INSUFFICIENT_FUNDS', 'Wallet available balance cannot be negative.');
        }
        if (patch.reservedMinor < 0n) {
          throw new AppError(409, 'LEDGER_IMBALANCE', 'Wallet reserved balance cannot be negative.');
        }
        const updated: WalletEntity = {
          ...existing,
          availableMinor: patch.availableMinor,
          reservedMinor: patch.reservedMinor,
          version: existing.version + 1,
          updatedAt: new Date(),
        };
        snap.wallets.set(walletId, updated);
        return { ...updated };
      },
      async updateWalletSpendCap(walletId, monthlySpendCapMinor) {
        if (monthlySpendCapMinor !== null && monthlySpendCapMinor < 0n) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Monthly spend cap cannot be negative.');
        }
        const existing = snap.wallets.get(walletId);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Wallet not found.');
        const updated: WalletEntity = {
          ...existing,
          monthlySpendCapMinor,
          updatedAt: new Date(),
        };
        snap.wallets.set(walletId, updated);
        return { ...updated };
      },
      async findOrCreateLedgerAccount(input) {
        const existing = [...snap.ledgerAccounts.values()].find((a) => a.code === input.code);
        if (existing) return { ...existing };
        const created: LedgerAccountEntity = {
          id: crypto.randomUUID(),
          walletId: input.walletId,
          code: input.code,
          accountType: input.accountType as LedgerAccountType,
          currency: input.currency as CurrencyUnit,
          createdAt: new Date(),
        };
        snap.ledgerAccounts.set(created.id, created);
        return { ...created };
      },
      async findLedgerTransactionByIdempotencyKey(idempotencyKey) {
        const txRecord = [...snap.ledgerTransactions.values()].find(
          (t) => t.idempotencyKey === idempotencyKey,
        );
        if (!txRecord) return null;
        const entries = [...snap.ledgerEntries.values()].filter(
          (e) => e.transactionId === txRecord.id,
        );
        return { ...txRecord, entries };
      },
      async createLedgerTransactionWithEntries(txData, entryInputs) {
        if ([...snap.ledgerTransactions.values()].some((t) => t.idempotencyKey === txData.idempotencyKey)) {
          throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Duplicate ledger transaction idempotency key.');
        }
        if (entryInputs.length < 2) {
          throw new AppError(500, 'LEDGER_IMBALANCE', 'Double-entry transaction requires at least 2 entries.');
        }
        let debitSum = 0n;
        let creditSum = 0n;
        for (const e of entryInputs) {
          if (e.amountMinor <= 0n) {
            throw new AppError(400, 'VALIDATION_ERROR', 'Ledger entry amount must be strictly positive.');
          }
          if (!snap.ledgerAccounts.has(e.accountId)) {
            throw new AppError(404, 'NOT_FOUND', 'Referenced ledger account does not exist.');
          }
          if (e.direction === 'DEBIT') debitSum += e.amountMinor;
          else creditSum += e.amountMinor;
        }
        if (debitSum !== creditSum) {
          throw new AppError(500, 'LEDGER_IMBALANCE', 'Double-entry imbalance: debits must equal credits.');
        }

        const now = new Date();
        const txEntity: LedgerTransactionEntity = {
          ...txData,
          id: crypto.randomUUID(),
          createdAt: now,
        };
        snap.ledgerTransactions.set(txEntity.id, txEntity);

        const createdEntries: LedgerEntryEntity[] = entryInputs.map((entry) => {
          const item: LedgerEntryEntity = {
            ...entry,
            id: crypto.randomUUID(),
            transactionId: txEntity.id,
            createdAt: now,
          };
          snap.ledgerEntries.set(item.id, item);
          return { ...item };
        });

        return { ...txEntity, entries: createdEntries };
      },
      async listLedgerTransactionsByWallet(walletId, limit) {
        const walletAccountIds = new Set(
          [...snap.ledgerAccounts.values()]
            .filter((a) => a.walletId === walletId)
            .map((a) => a.id),
        );
        const txIds = new Set(
          [...snap.ledgerEntries.values()]
            .filter((e) => walletAccountIds.has(e.accountId))
            .map((e) => e.transactionId),
        );
        return [...txIds]
          .map((id) => snap.ledgerTransactions.get(id)!)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, limit)
          .map((t) => ({
            ...t,
            entries: [...snap.ledgerEntries.values()].filter((e) => e.transactionId === t.id),
          }));
      },
      async listAllLedgerTransactions() {
        return [...snap.ledgerTransactions.values()]
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .map((t) => ({
            ...t,
            entries: [...snap.ledgerEntries.values()].filter((e) => e.transactionId === t.id),
          }));
      },
      async listAllWallets() {
        return [...snap.wallets.values()].map((w) => ({ ...w }));
      },
      async listAllLedgerAccounts() {
        return [...snap.ledgerAccounts.values()].map((a) => ({ ...a }));
      },

      async createRequestRecord(input) {
        if ([...snap.requestRecords.values()].some((r) => r.idempotencyKey === input.idempotencyKey)) {
          throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Request record idempotency key already exists.');
        }
        const now = new Date();
        const rec: RequestRecordEntity = {
          ...input,
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        snap.requestRecords.set(rec.id, rec);
        return { ...rec };
      },
      async findRequestRecordById(id) {
        const rec = snap.requestRecords.get(id);
        return rec ? { ...rec } : null;
      },
      async findRequestRecordByIdempotencyKey(idempotencyKey) {
        const rec = [...snap.requestRecords.values()].find(
          (r) => r.idempotencyKey === idempotencyKey,
        );
        return rec ? { ...rec } : null;
      },
      async updateRequestRecord(id, patch) {
        const existing = snap.requestRecords.get(id);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Request record not found.');
        const updated: RequestRecordEntity = { ...existing, ...patch, updatedAt: new Date() };
        snap.requestRecords.set(id, updated);
        return { ...updated };
      },
      async listUnresolvedRequests() {
        return [...snap.requestRecords.values()]
          .filter((r) => r.state === 'UNKNOWN_REQUIRES_RECONCILIATION')
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      },
      async createUsageRecord(input) {
        if ([...snap.usageRecords.values()].some((u) => u.requestRecordId === input.requestRecordId)) {
          throw new AppError(409, 'CONFLICT', 'Usage record already exists for request.');
        }
        const rec: UsageRecordEntity = {
          ...input,
          id: crypto.randomUUID(),
          createdAt: new Date(),
        };
        snap.usageRecords.set(rec.id, rec);
        return { ...rec };
      },
      async listUsageRecordsByUser(userId, limit) {
        return [...snap.usageRecords.values()]
          .filter((u) => u.userId === userId)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, limit);
      },

      async findIdempotencyRecord(key) {
        const rec = [...snap.idempotencyRecords.values()].find((r) => r.key === key);
        return rec ? { ...rec } : null;
      },
      async createIdempotencyRecord(input) {
        if ([...snap.idempotencyRecords.values()].some((r) => r.key === input.key)) {
          throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key already exists.');
        }
        const now = new Date();
        const rec: IdempotencyRecordEntity = {
          ...input,
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        snap.idempotencyRecords.set(rec.id, rec);
        return { ...rec };
      },
      async updateIdempotencyRecord(key, patch) {
        const existing = [...snap.idempotencyRecords.values()].find((r) => r.key === key);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Idempotency record not found.');
        const updated: IdempotencyRecordEntity = { ...existing, ...patch, updatedAt: new Date() };
        snap.idempotencyRecords.set(existing.id, updated);
        return { ...updated };
      },

      async createAuditLog(input) {
        const log: AuditLogEntity = {
          ...input,
          id: crypto.randomUUID(),
          createdAt: new Date(),
        };
        snap.auditLogs.push(log);
        return { ...log };
      },
      async listAuditLogs(limit) {
        return [...snap.auditLogs].reverse().slice(0, limit);
      },

      async listVoiceTierPolicies() {
        const order: SubscriptionTierCode[] = ['FREE', 'BASIC_GO', 'PLUS', 'PRO'];
        return order
          .map((code) => snap.voiceTierPolicies.get(code))
          .filter((p): p is VoiceTierPolicyEntity => Boolean(p))
          .map((p) => ({ ...p, allowedVoiceModelCodes: [...p.allowedVoiceModelCodes] }));
      },
      async findVoiceTierPolicy(tierCode) {
        const p = snap.voiceTierPolicies.get(tierCode);
        return p ? { ...p, allowedVoiceModelCodes: [...p.allowedVoiceModelCodes] } : null;
      },
      async updateVoiceTierPolicy(tierCode, patch) {
        const existing = snap.voiceTierPolicies.get(tierCode);
        if (!existing) throw new AppError(404, 'NOT_FOUND', `Voice tier policy ${tierCode} not found.`);
        const next: VoiceTierPolicyEntity = {
          ...existing,
          ...patch,
          allowedVoiceModelCodes: patch.allowedVoiceModelCodes
            ? [...patch.allowedVoiceModelCodes]
            : [...existing.allowedVoiceModelCodes],
          updatedAt: new Date(),
        };
        if (next.includedSeconds < 0 || next.rollingWindowHours <= 0 || next.maxSessionSeconds <= 0 || next.overagePricePerMinuteMinor < 0n) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid voice tier policy bounds.');
        }
        snap.voiceTierPolicies.set(tierCode, next);
        return { ...next, allowedVoiceModelCodes: [...next.allowedVoiceModelCodes] };
      },
      async listVoiceModels() {
        return [...snap.voiceModels.values()].map((m) => ({ ...m }));
      },
      async findVoiceModelByCode(code) {
        const found = [...snap.voiceModels.values()].find((m) => m.code === code);
        return found ? { ...found } : null;
      },
      async findUserSubscription(userId) {
        const sub = snap.userSubscriptions.get(userId);
        return sub ? { ...sub } : null;
      },
      async upsertUserSubscription(input) {
        const existing = snap.userSubscriptions.get(input.userId);
        const now = new Date();
        const next: UserSubscriptionEntity = existing
          ? {
              ...existing,
              tierCode: input.tierCode,
              effectiveFrom: input.effectiveFrom,
              updatedByUserId: input.updatedByUserId,
              updatedAt: now,
            }
          : {
              id: crypto.randomUUID(),
              userId: input.userId,
              tierCode: input.tierCode,
              effectiveFrom: input.effectiveFrom,
              updatedByUserId: input.updatedByUserId,
              createdAt: now,
              updatedAt: now,
            };
        snap.userSubscriptions.set(input.userId, next);
        return { ...next };
      },
      async createVoiceUsageRecord(input) {
        if ([...snap.voiceUsageRecords.values()].some((r) => r.idempotencyKey === input.idempotencyKey)) {
          throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Voice usage idempotency key already exists.');
        }
        if (
          input.reservedIncludedSeconds < 0 ||
          input.reservedOverageSeconds < 0 ||
          input.consumedIncludedSeconds < 0 ||
          input.consumedOverageSeconds < 0 ||
          input.billedOverageMinor < 0n ||
          input.providerCostMinor < 0n
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Voice usage counters cannot be negative.');
        }
        const now = new Date();
        const rec: VoiceUsageRecordEntity = {
          ...input,
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        snap.voiceUsageRecords.set(rec.id, rec);
        return { ...rec };
      },
      async findVoiceUsageRecordById(id) {
        const rec = snap.voiceUsageRecords.get(id);
        return rec ? { ...rec } : null;
      },
      async findVoiceUsageRecordByIdempotencyKey(idempotencyKey) {
        const rec = [...snap.voiceUsageRecords.values()].find(
          (r) => r.idempotencyKey === idempotencyKey,
        );
        return rec ? { ...rec } : null;
      },
      async updateVoiceUsageRecord(id, patch) {
        const existing = snap.voiceUsageRecords.get(id);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Voice usage record not found.');
        const updated: VoiceUsageRecordEntity = { ...existing, ...patch, updatedAt: new Date() };
        if (
          updated.consumedIncludedSeconds < 0 ||
          updated.consumedOverageSeconds < 0 ||
          updated.billedOverageMinor < 0n ||
          updated.providerCostMinor < 0n
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Voice usage counters cannot be negative.');
        }
        snap.voiceUsageRecords.set(id, updated);
        return { ...updated };
      },
      async listVoiceUsageRecordsByUser(userId, limit) {
        const list = [...snap.voiceUsageRecords.values()]
          .filter((r) => r.userId === userId)
          .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
        return (limit ? list.slice(0, limit) : list).map((r) => ({ ...r }));
      },

      async listMediaTierPolicies() {
        const order: SubscriptionTierCode[] = ['FREE', 'BASIC_GO', 'PLUS', 'PRO'];
        return order
          .map((code) => snap.mediaTierPolicies.get(code))
          .filter((p): p is MediaTierPolicyEntity => Boolean(p))
          .map((p) => ({ ...p }));
      },
      async findMediaTierPolicy(tierCode) {
        const p = snap.mediaTierPolicies.get(tierCode);
        return p ? { ...p } : null;
      },
      async updateMediaTierPolicy(tierCode, patch) {
        const existing = snap.mediaTierPolicies.get(tierCode);
        if (!existing) throw new AppError(404, 'NOT_FOUND', `Media tier policy ${tierCode} not found.`);
        const next: MediaTierPolicyEntity = {
          ...existing,
          ...patch,
          updatedAt: new Date(),
        };
        if (
          next.imageQuotaLimit < 0 ||
          next.videoQuotaLimit < 0 ||
          next.imageResetPeriodHours <= 0 ||
          next.videoResetPeriodHours <= 0 ||
          next.imageOveragePriceMinor < 0n ||
          next.videoOveragePriceMinor < 0n
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid media tier policy numeric bounds.');
        }
        snap.mediaTierPolicies.set(tierCode, next);
        return { ...next };
      },
      async createMediaGenerationRecord(input) {
        if (
          [...snap.mediaGenerations.values()].some(
            (r) => r.reservationIdempotencyKey === input.reservationIdempotencyKey,
          )
        ) {
          throw new AppError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Media generation reservation idempotency key already exists.',
          );
        }
        const now = new Date();
        const rec: MediaGenerationRecordEntity = {
          ...input,
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        snap.mediaGenerations.set(rec.id, rec);
        return { ...rec };
      },
      async findMediaGenerationById(id) {
        const rec = snap.mediaGenerations.get(id);
        return rec ? { ...rec } : null;
      },
      async findMediaGenerationByReservationKey(key) {
        const rec = [...snap.mediaGenerations.values()].find(
          (r) => r.reservationIdempotencyKey === key,
        );
        return rec ? { ...rec } : null;
      },
      async updateMediaGenerationRecord(id, patch) {
        const existing = snap.mediaGenerations.get(id);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Media generation record not found.');
        if (
          patch.settlementIdempotencyKey &&
          [...snap.mediaGenerations.values()].some(
            (r) => r.id !== id && r.settlementIdempotencyKey === patch.settlementIdempotencyKey,
          )
        ) {
          throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Settlement idempotency key already used.');
        }
        const updated: MediaGenerationRecordEntity = {
          ...existing,
          ...patch,
          updatedAt: new Date(),
        };
        if (
          updated.consumedQuotaUnits < 0 ||
          updated.billedOverageMinor < 0n ||
          updated.providerCostMinor < 0n
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Media usage counters cannot be negative.');
        }
        snap.mediaGenerations.set(id, updated);
        return { ...updated };
      },
      async listMediaGenerationsByUser(userId, mediaType, limit) {
        const list = [...snap.mediaGenerations.values()]
          .filter((r) => r.userId === userId && (!mediaType || r.mediaType === mediaType))
          .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
        return (limit ? list.slice(0, limit) : list).map((r) => ({ ...r }));
      },
      async listPendingReconciliationMediaGenerations(limit) {
        const list = [...snap.mediaGenerations.values()]
          .filter((r) => r.status === 'INTERRUPTED_PENDING_RECONCILIATION')
          .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
        return (limit ? list.slice(0, limit) : list).map((r) => ({ ...r }));
      },
      async createSubscriptionEntitlementSnapshot(input) {
        const snapEntity: SubscriptionEntitlementSnapshotEntity = {
          ...input,
          policySnapshotJson: { ...input.policySnapshotJson },
          id: crypto.randomUUID(),
          createdAt: new Date(),
        };
        snap.subscriptionSnapshots.push(snapEntity);
        return { ...snapEntity, policySnapshotJson: { ...snapEntity.policySnapshotJson } };
      },
      async listSubscriptionEntitlementSnapshotsByUser(userId, limit) {
        const list = snap.subscriptionSnapshots
          .filter((s) => s.userId === userId)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return (limit ? list.slice(0, limit) : list).map((s) => ({
          ...s,
          policySnapshotJson: { ...s.policySnapshotJson },
        }));
      },

      async listCodeStudioTierPolicies() {
        const order: SubscriptionTierCode[] = ['FREE', 'BASIC_GO', 'PLUS', 'PRO'];
        return order
          .map((code) => snap.codeStudioTierPolicies.get(code))
          .filter((p): p is CodeStudioTierPolicyEntity => Boolean(p))
          .map((p) => ({ ...p, allowedModelCodes: [...p.allowedModelCodes] }));
      },
      async findCodeStudioTierPolicy(tierCode) {
        const p = snap.codeStudioTierPolicies.get(tierCode);
        return p ? { ...p, allowedModelCodes: [...p.allowedModelCodes] } : null;
      },
      async updateCodeStudioTierPolicy(tierCode, patch) {
        const existing = snap.codeStudioTierPolicies.get(tierCode);
        if (!existing) throw new AppError(404, 'NOT_FOUND', `Code Studio policy ${tierCode} not found.`);
        const next: CodeStudioTierPolicyEntity = {
          ...existing,
          ...patch,
          allowedModelCodes: patch.allowedModelCodes
            ? [...patch.allowedModelCodes]
            : [...existing.allowedModelCodes],
          updatedAt: new Date(),
        };
        if (
          next.maxWorkspaces < 0 ||
          next.maxRepoSizeMb < 0 ||
          next.maxSessionsPerDay < 0 ||
          next.maxSandboxRunsPerDay < 0 ||
          next.maxRunTimeoutSec <= 0 ||
          next.maxParallelTasks <= 0 ||
          next.priorityWeight <= 0
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid Code Studio tier policy numeric bounds.');
        }
        snap.codeStudioTierPolicies.set(tierCode, next);
        return { ...next, allowedModelCodes: [...next.allowedModelCodes] };
      },
      async createCodeStudioWorkspace(input) {
        const now = new Date();
        const ws: CodeStudioWorkspaceEntity = {
          ...input,
          memoryJson: structuredClone(input.memoryJson),
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        snap.codeStudioWorkspaces.set(ws.id, ws);
        return { ...ws, memoryJson: structuredClone(ws.memoryJson) };
      },
      async findCodeStudioWorkspaceById(id) {
        const ws = snap.codeStudioWorkspaces.get(id);
        return ws ? { ...ws, memoryJson: structuredClone(ws.memoryJson) } : null;
      },
      async listCodeStudioWorkspacesByUser(userId) {
        return [...snap.codeStudioWorkspaces.values()]
          .filter((w) => w.userId === userId)
          .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
          .map((w) => ({ ...w, memoryJson: structuredClone(w.memoryJson) }));
      },
      async updateCodeStudioWorkspace(id, patch) {
        const existing = snap.codeStudioWorkspaces.get(id);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Code Studio workspace not found.');
        const updated: CodeStudioWorkspaceEntity = {
          ...existing,
          ...patch,
          memoryJson: patch.memoryJson ? structuredClone(patch.memoryJson) : structuredClone(existing.memoryJson),
          updatedAt: new Date(),
        };
        snap.codeStudioWorkspaces.set(id, updated);
        return { ...updated, memoryJson: structuredClone(updated.memoryJson) };
      },
      async deleteCodeStudioWorkspace(id) {
        snap.codeStudioWorkspaces.delete(id);
        snap.codeStudioRuns = snap.codeStudioRuns.filter((r) => r.workspaceId !== id);
      },
      async createCodeStudioRunRecord(input) {
        const rec: CodeStudioRunRecordEntity = {
          ...input,
          id: crypto.randomUUID(),
          createdAt: new Date(),
        };
        snap.codeStudioRuns.push(rec);
        return { ...rec };
      },
      async listCodeStudioRunsByUser(userId, since, limit) {
        const list = snap.codeStudioRuns
          .filter((r) => r.userId === userId && (!since || r.createdAt.getTime() >= since.getTime()))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return (limit ? list.slice(0, limit) : list).map((r) => ({ ...r }));
      },
      async listCodeStudioRunsByWorkspace(workspaceId, limit) {
        const list = snap.codeStudioRuns
          .filter((r) => r.workspaceId === workspaceId)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return (limit ? list.slice(0, limit) : list).map((r) => ({ ...r }));
      },

      // Marketing Agent Policies, Watermarks, Campaigns & Assets
      async listMarketingTierPolicies() {
        const order: SubscriptionTierCode[] = ['FREE', 'BASIC_GO', 'PLUS', 'PRO'];
        return order
          .map((code) => snap.marketingTierPolicies.get(code))
          .filter((p): p is MarketingTierPolicyEntity => Boolean(p))
          .map((p) => ({ ...p }));
      },
      async findMarketingTierPolicy(tierCode) {
        const p = snap.marketingTierPolicies.get(tierCode);
        return p ? { ...p } : null;
      },
      async updateMarketingTierPolicy(tierCode, patch) {
        const existing = snap.marketingTierPolicies.get(tierCode);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Marketing tier policy not found.');
        const updated: MarketingTierPolicyEntity = {
          ...existing,
          ...patch,
          updatedAt: new Date(),
        };
        snap.marketingTierPolicies.set(tierCode, updated);
        return { ...updated };
      },
      async findUserWatermarkPreference(userId) {
        const pref = snap.userWatermarkPreferences.get(userId);
        if (pref) return { ...pref };
        const defaultPref: UserWatermarkPreferenceEntity = {
          id: crypto.randomUUID(),
          userId,
          enabled: true,
          text: 'AIinALL',
          placement: 'BOTTOM_RIGHT',
          style: 'COMBINED',
          opacityPercent: 80,
          scalePercent: 15,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        snap.userWatermarkPreferences.set(userId, defaultPref);
        return { ...defaultPref };
      },
      async upsertUserWatermarkPreference(userId, patch) {
        const existing = snap.userWatermarkPreferences.get(userId);
        const now = new Date();
        const updated: UserWatermarkPreferenceEntity = {
          id: existing ? existing.id : crypto.randomUUID(),
          userId,
          enabled: patch.enabled !== undefined ? patch.enabled : existing ? existing.enabled : true,
          text: patch.text !== undefined ? patch.text : existing ? existing.text : 'AIinALL',
          placement: patch.placement !== undefined ? patch.placement : existing ? existing.placement : 'BOTTOM_RIGHT',
          style: patch.style !== undefined ? patch.style : existing ? existing.style : 'COMBINED',
          opacityPercent: patch.opacityPercent !== undefined ? patch.opacityPercent : existing ? existing.opacityPercent : 80,
          scalePercent: patch.scalePercent !== undefined ? patch.scalePercent : existing ? existing.scalePercent : 15,
          createdAt: existing ? existing.createdAt : now,
          updatedAt: now,
        };
        snap.userWatermarkPreferences.set(userId, updated);
        return { ...updated };
      },
      async createMarketingCampaign(input) {
        const now = new Date();
        const camp: MarketingCampaignEntity = {
          ...input,
          conversationMessagesJson: structuredClone(input.conversationMessagesJson),
          scenariosJson: structuredClone(input.scenariosJson),
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        snap.marketingCampaigns.set(camp.id, camp);
        return {
          ...camp,
          conversationMessagesJson: structuredClone(camp.conversationMessagesJson),
          scenariosJson: structuredClone(camp.scenariosJson),
        };
      },
      async findMarketingCampaignById(id) {
        const camp = snap.marketingCampaigns.get(id);
        return camp
          ? {
              ...camp,
              conversationMessagesJson: structuredClone(camp.conversationMessagesJson),
              scenariosJson: structuredClone(camp.scenariosJson),
            }
          : null;
      },
      async listMarketingCampaignsByUser(userId, limit) {
        const list = [...snap.marketingCampaigns.values()]
          .filter((c) => c.userId === userId)
          .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
        return (limit ? list.slice(0, limit) : list).map((c) => ({
          ...c,
          conversationMessagesJson: structuredClone(c.conversationMessagesJson),
          scenariosJson: structuredClone(c.scenariosJson),
        }));
      },
      async updateMarketingCampaign(id, patch) {
        const existing = snap.marketingCampaigns.get(id);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Marketing campaign not found.');
        const updated: MarketingCampaignEntity = {
          ...existing,
          ...patch,
          conversationMessagesJson: patch.conversationMessagesJson
            ? structuredClone(patch.conversationMessagesJson)
            : structuredClone(existing.conversationMessagesJson),
          scenariosJson: patch.scenariosJson
            ? structuredClone(patch.scenariosJson)
            : structuredClone(existing.scenariosJson),
          updatedAt: new Date(),
        };
        snap.marketingCampaigns.set(id, updated);
        return {
          ...updated,
          conversationMessagesJson: structuredClone(updated.conversationMessagesJson),
          scenariosJson: structuredClone(updated.scenariosJson),
        };
      },
      async deleteMarketingCampaign(id) {
        snap.marketingCampaigns.delete(id);
        for (const [assetId, asset] of snap.marketingAssets.entries()) {
          if (asset.campaignId === id) {
            snap.marketingAssets.delete(assetId);
          }
        }
      },
      async createMarketingAsset(input) {
        const now = new Date();
        const asset: MarketingAssetEntity = {
          ...input,
          hashtags: [...input.hashtags],
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        snap.marketingAssets.set(asset.id, asset);
        return { ...asset, hashtags: [...asset.hashtags] };
      },
      async findMarketingAssetById(id) {
        const asset = snap.marketingAssets.get(id);
        return asset ? { ...asset, hashtags: [...asset.hashtags] } : null;
      },
      async listMarketingAssetsByCampaign(campaignId) {
        return [...snap.marketingAssets.values()]
          .filter((a) => a.campaignId === campaignId)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .map((a) => ({ ...a, hashtags: [...a.hashtags] }));
      },
      async listMarketingAssetsByUser(userId, limit) {
        const list = [...snap.marketingAssets.values()]
          .filter((a) => a.userId === userId)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return (limit ? list.slice(0, limit) : list).map((a) => ({ ...a, hashtags: [...a.hashtags] }));
      },
      async updateMarketingAsset(id, patch) {
        const existing = snap.marketingAssets.get(id);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Marketing asset not found.');
        const updated: MarketingAssetEntity = {
          ...existing,
          ...patch,
          hashtags: patch.hashtags ? [...patch.hashtags] : [...existing.hashtags],
          updatedAt: new Date(),
        };
        snap.marketingAssets.set(id, updated);
        return { ...updated, hashtags: [...updated.hashtags] };
      },

      async listAllRequests(limit) {
        const list = [...snap.requestRecords.values()].sort(
          (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
        );
        return (limit ? list.slice(0, limit) : list).map((r) => ({ ...r }));
      },
      async listAllUsageRecords(limit) {
        const list = [...snap.usageRecords.values()].sort(
          (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
        );
        return (limit ? list.slice(0, limit) : list).map((u) => ({ ...u }));
      },
      async listAllUserSubscriptions() {
        return [...snap.userSubscriptions.values()].map((s) => ({ ...s }));
      },
      async listAllVoiceUsageRecords(limit) {
        const list = [...snap.voiceUsageRecords.values()].sort(
          (a, b) => b.startedAt.getTime() - a.startedAt.getTime(),
        );
        return (limit ? list.slice(0, limit) : list).map((v) => ({ ...v }));
      },
      async listAllMediaGenerations(limit) {
        const list = [...snap.mediaGenerations.values()].sort(
          (a, b) => b.startedAt.getTime() - a.startedAt.getTime(),
        );
        return (limit ? list.slice(0, limit) : list).map((m) => ({ ...m }));
      },
      async listAllMarketingCampaigns(limit) {
        const list = [...snap.marketingCampaigns.values()].sort(
          (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
        );
        return (limit ? list.slice(0, limit) : list).map((c) => ({
          ...c,
          conversationMessagesJson: structuredClone(c.conversationMessagesJson),
          scenariosJson: structuredClone(c.scenariosJson),
        }));
      },
      async listAllMarketingAssets(limit) {
        const list = [...snap.marketingAssets.values()].sort(
          (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
        );
        return (limit ? list.slice(0, limit) : list).map((a) => ({
          ...a,
          hashtags: [...a.hashtags],
        }));
      },

      async listSubscriptionPlanConfigs() {
        const order: SubscriptionTierCode[] = ['FREE', 'BASIC_GO', 'PLUS', 'PRO'];
        return order
          .map((code) => snap.subscriptionPlanConfigs.get(code))
          .filter((p): p is SubscriptionPlanConfigEntity => Boolean(p))
          .map((p) => ({
            ...p,
            allowedModelCodes: [...p.allowedModelCodes],
            features: [...p.features],
          }));
      },
      async findSubscriptionPlanConfig(tierCode) {
        const p = snap.subscriptionPlanConfigs.get(tierCode);
        return p
          ? { ...p, allowedModelCodes: [...p.allowedModelCodes], features: [...p.features] }
          : null;
      },
      async updateSubscriptionPlanConfig(tierCode, patch) {
        const existing = snap.subscriptionPlanConfigs.get(tierCode);
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', `Subscription plan ${tierCode} not found.`);
        }
        const next: SubscriptionPlanConfigEntity = {
          ...existing,
          ...patch,
          allowedModelCodes: patch.allowedModelCodes
            ? [...patch.allowedModelCodes]
            : [...existing.allowedModelCodes],
          features: patch.features ? [...patch.features] : [...existing.features],
          updatedAt: new Date(),
        };
        if (
          next.priceIrrMinor < 0n ||
          next.priceUsdCents < 0 ||
          next.durationDays <= 0 ||
          next.chatDailyLimit < 0 ||
          next.apiRpmLimit <= 0
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subscription plan numeric bounds.');
        }
        snap.subscriptionPlanConfigs.set(tierCode, next);
        return {
          ...next,
          allowedModelCodes: [...next.allowedModelCodes],
          features: [...next.features],
        };
      },

      async findRoutingPolicy(code) {
        const p = snap.routingPolicies.get(code);
        return p
          ? {
              ...p,
              fallbackModelCodes: [...p.fallbackModelCodes],
              providerPriority: [...p.providerPriority],
            }
          : null;
      },
      async upsertRoutingPolicy(input) {
        const now = new Date();
        const existing = snap.routingPolicies.get(input.code);
        const next: RoutingPolicyEntity = existing
          ? {
              ...existing,
              strategy: input.strategy,
              primaryModelCode: input.primaryModelCode,
              fallbackModelCodes: [...input.fallbackModelCodes],
              providerPriority: [...input.providerPriority],
              timeoutMs: input.timeoutMs,
              maxRetries: input.maxRetries,
              circuitBreakerThreshold: input.circuitBreakerThreshold,
              allowCrossProviderFallback: input.allowCrossProviderFallback,
              updatedByUserId: input.updatedByUserId,
              updatedAt: now,
            }
          : {
              id: crypto.randomUUID(),
              code: input.code,
              strategy: input.strategy,
              primaryModelCode: input.primaryModelCode,
              fallbackModelCodes: [...input.fallbackModelCodes],
              providerPriority: [...input.providerPriority],
              timeoutMs: input.timeoutMs,
              maxRetries: input.maxRetries,
              circuitBreakerThreshold: input.circuitBreakerThreshold,
              allowCrossProviderFallback: input.allowCrossProviderFallback,
              updatedByUserId: input.updatedByUserId,
              createdAt: now,
              updatedAt: now,
            };
        snap.routingPolicies.set(input.code, next);
        return {
          ...next,
          fallbackModelCodes: [...next.fallbackModelCodes],
          providerPriority: [...next.providerPriority],
        };
      },

      async listSystemConfigs() {
        return [...snap.systemConfigs.values()]
          .sort((a, b) => a.key.localeCompare(b.key))
          .map((c) => ({ ...c, valueJson: structuredClone(c.valueJson) }));
      },
      async findSystemConfig(key) {
        const c = snap.systemConfigs.get(key);
        return c ? { ...c, valueJson: structuredClone(c.valueJson) } : null;
      },
      async upsertSystemConfig(input) {
        const now = new Date();
        const existing = snap.systemConfigs.get(input.key);
        const next: SystemConfigEntity = existing
          ? {
              ...existing,
              category: input.category,
              valueJson: structuredClone(input.valueJson),
              description: input.description,
              isSensitive: input.isSensitive,
              updatedByUserId: input.updatedByUserId,
              updatedAt: now,
            }
          : {
              id: crypto.randomUUID(),
              key: input.key,
              category: input.category,
              valueJson: structuredClone(input.valueJson),
              description: input.description,
              isSensitive: input.isSensitive,
              updatedByUserId: input.updatedByUserId,
              createdAt: now,
              updatedAt: now,
            };
        snap.systemConfigs.set(input.key, next);
        return { ...next, valueJson: structuredClone(next.valueJson) };
      },

      async listModelRoutes(filter) {
        return [...snap.modelRoutes.values()]
          .filter((r) => {
            if (filter?.modelId !== undefined && r.modelId !== filter.modelId) return false;
            if (filter?.providerCode !== undefined && r.providerCode !== filter.providerCode) return false;
            if (filter?.enabled !== undefined && r.enabled !== filter.enabled) return false;
            return true;
          })
          .sort((a, b) => a.priority - b.priority || a.providerCode.localeCompare(b.providerCode))
          .map((r) => ({ ...r }));
      },
      async listRoutesByModelId(modelId) {
        return [...snap.modelRoutes.values()]
          .filter((r) => r.modelId === modelId)
          .sort((a, b) => a.priority - b.priority || a.providerCode.localeCompare(b.providerCode))
          .map((r) => ({ ...r }));
      },
      async upsertModelRoute(input) {
        const now = new Date();
        if (input.priority < 0) {
          throw new AppError(400, 'VALIDATION_ERROR', 'ModelRoute priority must be non-negative.');
        }
        if (
          (input.providerInputCost !== null && input.providerInputCost < 0n) ||
          (input.providerOutputCost !== null && input.providerOutputCost < 0n)
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'ModelRoute provider costs cannot be negative.');
        }
        const existing = [...snap.modelRoutes.values()].find(
          (r) =>
            r.modelId === input.modelId &&
            r.providerCode === input.providerCode &&
            r.upstreamModelId === input.upstreamModelId,
        );
        const next: ModelRouteEntity = existing
          ? {
              ...existing,
              priority: input.priority,
              enabled: input.enabled,
              providerInputCost: input.providerInputCost,
              providerOutputCost: input.providerOutputCost,
              providerCostCurrency: input.providerCostCurrency,
              lastVerifiedAt: input.lastVerifiedAt !== undefined ? input.lastVerifiedAt : existing.lastVerifiedAt,
              lastVerifiedStatus:
                input.lastVerifiedStatus !== undefined ? input.lastVerifiedStatus : existing.lastVerifiedStatus,
              visibleToCustomers:
                input.visibleToCustomers !== undefined ? input.visibleToCustomers : existing.visibleToCustomers,
              executable: input.executable !== undefined ? input.executable : existing.executable,
              commerciallyApprovedAt:
                input.commerciallyApprovedAt !== undefined
                  ? input.commerciallyApprovedAt
                  : existing.commerciallyApprovedAt,
              updatedAt: now,
            }
          : {
              id: crypto.randomUUID(),
              modelId: input.modelId,
              providerCode: input.providerCode,
              upstreamModelId: input.upstreamModelId,
              priority: input.priority,
              enabled: input.enabled,
              providerInputCost: input.providerInputCost,
              providerOutputCost: input.providerOutputCost,
              providerCostCurrency: input.providerCostCurrency,
              lastVerifiedAt: input.lastVerifiedAt ?? null,
              lastVerifiedStatus: input.lastVerifiedStatus ?? null,
              visibleToCustomers: input.visibleToCustomers ?? true,
              executable: input.executable ?? false,
              commerciallyApprovedAt: input.commerciallyApprovedAt ?? null,
              createdAt: now,
              updatedAt: now,
            };
        snap.modelRoutes.set(next.id, next);
        return { ...next };
      },
      async updateModelRoute(id, patch) {
        const existing = snap.modelRoutes.get(id);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Model route not found.');
        const next: ModelRouteEntity = {
          ...existing,
          ...patch,
          updatedAt: new Date(),
        };
        if (next.priority < 0) {
          throw new AppError(400, 'VALIDATION_ERROR', 'ModelRoute priority must be non-negative.');
        }
        if (
          (next.providerInputCost !== null && next.providerInputCost < 0n) ||
          (next.providerOutputCost !== null && next.providerOutputCost < 0n)
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'ModelRoute provider costs cannot be negative.');
        }
        snap.modelRoutes.set(id, next);
        return { ...next };
      },
      async createRequestAttempt(input) {
        if (input.attemptNumber < 1) {
          throw new AppError(400, 'VALIDATION_ERROR', 'attemptNumber must be >= 1.');
        }
        const duplicate = [...snap.requestAttempts.values()].some(
          (a) => a.requestRecordId === input.requestRecordId && a.attemptNumber === input.attemptNumber,
        );
        if (duplicate) {
          throw new AppError(409, 'CONFLICT', 'Request attempt number already exists for this request.');
        }
        if (
          (input.inputTokens !== null && input.inputTokens < 0) ||
          (input.outputTokens !== null && input.outputTokens < 0) ||
          (input.providerCostMinor !== null && input.providerCostMinor < 0n) ||
          (input.latencyMs !== null && input.latencyMs < 0)
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Request attempt metrics cannot be negative.');
        }
        const rec: RequestAttemptEntity = {
          ...input,
          id: crypto.randomUUID(),
          startedAt: input.startedAt ?? new Date(),
        };
        snap.requestAttempts.set(rec.id, rec);
        return { ...rec };
      },
      async updateRequestAttempt(id, patch) {
        const existing = snap.requestAttempts.get(id);
        if (!existing) throw new AppError(404, 'NOT_FOUND', 'Request attempt not found.');
        const next: RequestAttemptEntity = { ...existing, ...patch };
        if (
          (next.inputTokens !== null && next.inputTokens < 0) ||
          (next.outputTokens !== null && next.outputTokens < 0) ||
          (next.providerCostMinor !== null && next.providerCostMinor < 0n) ||
          (next.latencyMs !== null && next.latencyMs < 0)
        ) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Request attempt metrics cannot be negative.');
        }
        snap.requestAttempts.set(id, next);
        return { ...next };
      },
      async listRequestAttemptsByRequestId(requestRecordId) {
        return [...snap.requestAttempts.values()]
          .filter((a) => a.requestRecordId === requestRecordId)
          .sort((a, b) => a.attemptNumber - b.attemptNumber)
          .map((a) => ({ ...a }));
      },
      async listStaleRequests({ states, olderThan, limit = 100 }) {
        const stateSet = new Set(states);
        const cutoff = olderThan.getTime();
        return [...snap.requestRecords.values()]
          .filter((r) => stateSet.has(r.state) && r.updatedAt.getTime() < cutoff)
          .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
          .slice(0, limit)
          .map((r) => ({ ...r }));
      },
    };
  }

  // Direct read/write delegation outside explicit transaction
  public findUserByEmail(email: string) {
    return this.buildTxView(this.state).findUserByEmail(email);
  }
  public findUserById(id: string) {
    return this.buildTxView(this.state).findUserById(id);
  }
  public listUsers(limit: number) {
    return this.buildTxView(this.state).listUsers(limit);
  }
  public createUser(input: Omit<UserEntity, 'id' | 'createdAt' | 'updatedAt'>) {
    return this.runTransaction((tx) => tx.createUser(input));
  }
  public updateUser(id: string, patch: Parameters<StorageTx['updateUser']>[1]) {
    return this.runTransaction((tx) => tx.updateUser(id, patch));
  }
  public assignRoleToUser(userId: string, roleCode: string) {
    return this.runTransaction((tx) => tx.assignRoleToUser(userId, roleCode));
  }
  public replaceUserRoles(userId: string, roleCodes: string[]) {
    return this.runTransaction((tx) => tx.replaceUserRoles(userId, roleCodes));
  }
  public getUserRoleCodes(userId: string) {
    return this.buildTxView(this.state).getUserRoleCodes(userId);
  }
  public getUserPermissionCodes(userId: string) {
    return this.buildTxView(this.state).getUserPermissionCodes(userId);
  }
  public listRolesWithPermissions() {
    return this.buildTxView(this.state).listRolesWithPermissions();
  }
  public createSession(input: Omit<SessionEntity, 'id' | 'createdAt'>) {
    return this.runTransaction((tx) => tx.createSession(input));
  }
  public findSessionByTokenHash(tokenHash: string) {
    return this.buildTxView(this.state).findSessionByTokenHash(tokenHash);
  }
  public revokeSession(id: string, revokedAt: Date) {
    return this.runTransaction((tx) => tx.revokeSession(id, revokedAt));
  }
  public revokeAllUserSessions(userId: string, revokedAt: Date) {
    return this.runTransaction((tx) => tx.revokeAllUserSessions(userId, revokedAt));
  }
  public createApiKey(input: Omit<ApiKeyEntity, 'id' | 'createdAt' | 'updatedAt'>) {
    return this.runTransaction((tx) => tx.createApiKey(input));
  }
  public listApiKeysByUser(userId: string) {
    return this.buildTxView(this.state).listApiKeysByUser(userId);
  }
  public listAllApiKeys() {
    return this.buildTxView(this.state).listAllApiKeys();
  }
  public findApiKeyById(id: string) {
    return this.buildTxView(this.state).findApiKeyById(id);
  }
  public findApiKeyByHash(keyHash: string) {
    return this.buildTxView(this.state).findApiKeyByHash(keyHash);
  }
  public updateApiKey(id: string, patch: Partial<Pick<ApiKeyEntity, 'status' | 'rateLimitRpm' | 'spendCapMinor' | 'spentMinor' | 'lastUsedAt' | 'revokedAt'>>) {
    return this.runTransaction((tx) => tx.updateApiKey(id, patch));
  }
  public listActiveModels() {
    return this.buildTxView(this.state).listActiveModels();
  }
  public listAllModels() {
    return this.buildTxView(this.state).listAllModels();
  }
  public findModelByCode(code: string) {
    return this.buildTxView(this.state).findModelByCode(code);
  }
  public findModelById(id: string) {
    return this.buildTxView(this.state).findModelById(id);
  }
  public findActivePricingByModelId(modelId: string) {
    return this.buildTxView(this.state).findActivePricingByModelId(modelId);
  }
  public createModelWithPricing(input: Parameters<StorageTx['createModelWithPricing']>[0]) {
    return this.runTransaction((tx) => tx.createModelWithPricing(input));
  }
  public updateModel(id: string, patch: Parameters<StorageTx['updateModel']>[1]) {
    return this.runTransaction((tx) => tx.updateModel(id, patch));
  }
  public upsertModelPricing(modelId: string, pricing: Parameters<StorageTx['upsertModelPricing']>[1]) {
    return this.runTransaction((tx) => tx.upsertModelPricing(modelId, pricing));
  }
  public listProviders() {
    return this.buildTxView(this.state).listProviders();
  }
  public findProviderById(id: string) {
    return this.buildTxView(this.state).findProviderById(id);
  }
  public findProviderByCode(code: string) {
    return this.buildTxView(this.state).findProviderByCode(code);
  }
  public upsertProvider(input: Parameters<StorageTx['upsertProvider']>[0]) {
    return this.runTransaction((tx) => tx.upsertProvider(input));
  }
  public updateProvider(id: string, patch: Parameters<StorageTx['updateProvider']>[1]) {
    return this.runTransaction((tx) => tx.updateProvider(id, patch));
  }
  public listProviderModels(providerId?: string) {
    return this.buildTxView(this.state).listProviderModels(providerId);
  }
  public upsertProviderModel(input: Parameters<StorageTx['upsertProviderModel']>[0]) {
    return this.runTransaction((tx) => tx.upsertProviderModel(input));
  }
  public createWalletWithAccounts(userId: string, currency: CurrencyUnit) {
    return this.runTransaction((tx) => tx.createWalletWithAccounts(userId, currency));
  }
  public findWalletByUserId(userId: string, currency: CurrencyUnit) {
    return this.buildTxView(this.state).findWalletByUserId(userId, currency);
  }
  public lockWalletById(walletId: string) {
    return this.buildTxView(this.state).lockWalletById(walletId);
  }
  public updateWalletBalances(walletId: string, patch: { availableMinor: bigint; reservedMinor: bigint; expectedVersion: number }) {
    return this.runTransaction((tx) => tx.updateWalletBalances(walletId, patch));
  }
  public updateWalletSpendCap(walletId: string, monthlySpendCapMinor: bigint | null) {
    return this.runTransaction((tx) => tx.updateWalletSpendCap(walletId, monthlySpendCapMinor));
  }
  public findOrCreateLedgerAccount(input: { code: string; walletId: string | null; accountType: LedgerAccountType; currency: CurrencyUnit }) {
    return this.runTransaction((tx) => tx.findOrCreateLedgerAccount(input));
  }
  public findLedgerTransactionByIdempotencyKey(idempotencyKey: string) {
    return this.buildTxView(this.state).findLedgerTransactionByIdempotencyKey(idempotencyKey);
  }
  public createLedgerTransactionWithEntries(
    txData: Omit<LedgerTransactionEntity, 'id' | 'createdAt'>,
    entries: Array<Omit<LedgerEntryEntity, 'id' | 'transactionId' | 'createdAt'>>,
  ) {
    return this.runTransaction((tx) => tx.createLedgerTransactionWithEntries(txData, entries));
  }
  public listLedgerTransactionsByWallet(walletId: string, limit: number) {
    return this.buildTxView(this.state).listLedgerTransactionsByWallet(walletId, limit);
  }
  public listAllLedgerTransactions() {
    return this.buildTxView(this.state).listAllLedgerTransactions();
  }
  public listAllWallets() {
    return this.buildTxView(this.state).listAllWallets();
  }
  public listAllLedgerAccounts() {
    return this.buildTxView(this.state).listAllLedgerAccounts();
  }
  public createRequestRecord(input: Omit<RequestRecordEntity, 'id' | 'createdAt' | 'updatedAt'>) {
    return this.runTransaction((tx) => tx.createRequestRecord(input));
  }
  public findRequestRecordById(id: string) {
    return this.buildTxView(this.state).findRequestRecordById(id);
  }
  public findRequestRecordByIdempotencyKey(idempotencyKey: string) {
    return this.buildTxView(this.state).findRequestRecordByIdempotencyKey(idempotencyKey);
  }
  public updateRequestRecord(id: string, patch: Parameters<StorageTx['updateRequestRecord']>[1]) {
    return this.runTransaction((tx) => tx.updateRequestRecord(id, patch));
  }
  public listUnresolvedRequests() {
    return this.buildTxView(this.state).listUnresolvedRequests();
  }
  public createUsageRecord(input: Omit<UsageRecordEntity, 'id' | 'createdAt'>) {
    return this.runTransaction((tx) => tx.createUsageRecord(input));
  }
  public listUsageRecordsByUser(userId: string, limit: number) {
    return this.buildTxView(this.state).listUsageRecordsByUser(userId, limit);
  }
  public findIdempotencyRecord(key: string) {
    return this.buildTxView(this.state).findIdempotencyRecord(key);
  }
  public createIdempotencyRecord(input: Omit<IdempotencyRecordEntity, 'id' | 'createdAt' | 'updatedAt'>) {
    return this.runTransaction((tx) => tx.createIdempotencyRecord(input));
  }
  public updateIdempotencyRecord(key: string, patch: Parameters<StorageTx['updateIdempotencyRecord']>[1]) {
    return this.runTransaction((tx) => tx.updateIdempotencyRecord(key, patch));
  }
  public createAuditLog(input: Omit<AuditLogEntity, 'id' | 'createdAt'>) {
    return this.runTransaction((tx) => tx.createAuditLog(input));
  }
  public listAuditLogs(limit: number) {
    return this.buildTxView(this.state).listAuditLogs(limit);
  }
  public listVoiceTierPolicies() {
    return this.buildTxView(this.state).listVoiceTierPolicies();
  }
  public findVoiceTierPolicy(tierCode: SubscriptionTierCode) {
    return this.buildTxView(this.state).findVoiceTierPolicy(tierCode);
  }
  public updateVoiceTierPolicy(
    tierCode: SubscriptionTierCode,
    patch: Parameters<StorageTx['updateVoiceTierPolicy']>[1],
  ) {
    return this.runTransaction((tx) => tx.updateVoiceTierPolicy(tierCode, patch));
  }
  public listVoiceModels() {
    return this.buildTxView(this.state).listVoiceModels();
  }
  public findVoiceModelByCode(code: string) {
    return this.buildTxView(this.state).findVoiceModelByCode(code);
  }
  public findUserSubscription(userId: string) {
    return this.buildTxView(this.state).findUserSubscription(userId);
  }
  public upsertUserSubscription(input: Parameters<StorageTx['upsertUserSubscription']>[0]) {
    return this.runTransaction((tx) => tx.upsertUserSubscription(input));
  }
  public createVoiceUsageRecord(input: Parameters<StorageTx['createVoiceUsageRecord']>[0]) {
    return this.runTransaction((tx) => tx.createVoiceUsageRecord(input));
  }
  public findVoiceUsageRecordById(id: string) {
    return this.buildTxView(this.state).findVoiceUsageRecordById(id);
  }
  public findVoiceUsageRecordByIdempotencyKey(idempotencyKey: string) {
    return this.buildTxView(this.state).findVoiceUsageRecordByIdempotencyKey(idempotencyKey);
  }
  public updateVoiceUsageRecord(id: string, patch: Parameters<StorageTx['updateVoiceUsageRecord']>[1]) {
    return this.runTransaction((tx) => tx.updateVoiceUsageRecord(id, patch));
  }
  public listVoiceUsageRecordsByUser(userId: string, limit?: number) {
    return this.buildTxView(this.state).listVoiceUsageRecordsByUser(userId, limit);
  }
  public listMediaTierPolicies() {
    return this.buildTxView(this.state).listMediaTierPolicies();
  }
  public findMediaTierPolicy(tierCode: SubscriptionTierCode) {
    return this.buildTxView(this.state).findMediaTierPolicy(tierCode);
  }
  public updateMediaTierPolicy(
    tierCode: SubscriptionTierCode,
    patch: Parameters<StorageTx['updateMediaTierPolicy']>[1],
  ) {
    return this.runTransaction((tx) => tx.updateMediaTierPolicy(tierCode, patch));
  }
  public createMediaGenerationRecord(input: Parameters<StorageTx['createMediaGenerationRecord']>[0]) {
    return this.runTransaction((tx) => tx.createMediaGenerationRecord(input));
  }
  public findMediaGenerationById(id: string) {
    return this.buildTxView(this.state).findMediaGenerationById(id);
  }
  public findMediaGenerationByReservationKey(key: string) {
    return this.buildTxView(this.state).findMediaGenerationByReservationKey(key);
  }
  public updateMediaGenerationRecord(
    id: string,
    patch: Parameters<StorageTx['updateMediaGenerationRecord']>[1],
  ) {
    return this.runTransaction((tx) => tx.updateMediaGenerationRecord(id, patch));
  }
  public listMediaGenerationsByUser(
    userId: string,
    mediaType?: MediaGenerationType,
    limit?: number,
  ) {
    return this.buildTxView(this.state).listMediaGenerationsByUser(userId, mediaType, limit);
  }
  public listPendingReconciliationMediaGenerations(limit?: number) {
    return this.buildTxView(this.state).listPendingReconciliationMediaGenerations(limit);
  }
  public createSubscriptionEntitlementSnapshot(
    input: Parameters<StorageTx['createSubscriptionEntitlementSnapshot']>[0],
  ) {
    return this.runTransaction((tx) => tx.createSubscriptionEntitlementSnapshot(input));
  }
  public listSubscriptionEntitlementSnapshotsByUser(userId: string, limit?: number) {
    return this.buildTxView(this.state).listSubscriptionEntitlementSnapshotsByUser(userId, limit);
  }
  public listCodeStudioTierPolicies() {
    return this.buildTxView(this.state).listCodeStudioTierPolicies();
  }
  public findCodeStudioTierPolicy(tierCode: SubscriptionTierCode) {
    return this.buildTxView(this.state).findCodeStudioTierPolicy(tierCode);
  }
  public updateCodeStudioTierPolicy(
    tierCode: SubscriptionTierCode,
    patch: Parameters<StorageTx['updateCodeStudioTierPolicy']>[1],
  ) {
    return this.runTransaction((tx) => tx.updateCodeStudioTierPolicy(tierCode, patch));
  }
  public createCodeStudioWorkspace(input: Parameters<StorageTx['createCodeStudioWorkspace']>[0]) {
    return this.runTransaction((tx) => tx.createCodeStudioWorkspace(input));
  }
  public findCodeStudioWorkspaceById(id: string) {
    return this.buildTxView(this.state).findCodeStudioWorkspaceById(id);
  }
  public listCodeStudioWorkspacesByUser(userId: string) {
    return this.buildTxView(this.state).listCodeStudioWorkspacesByUser(userId);
  }
  public updateCodeStudioWorkspace(
    id: string,
    patch: Parameters<StorageTx['updateCodeStudioWorkspace']>[1],
  ) {
    return this.runTransaction((tx) => tx.updateCodeStudioWorkspace(id, patch));
  }
  public deleteCodeStudioWorkspace(id: string) {
    return this.runTransaction((tx) => tx.deleteCodeStudioWorkspace(id));
  }
  public createCodeStudioRunRecord(input: Parameters<StorageTx['createCodeStudioRunRecord']>[0]) {
    return this.runTransaction((tx) => tx.createCodeStudioRunRecord(input));
  }
  public listCodeStudioRunsByUser(userId: string, since?: Date, limit?: number) {
    return this.buildTxView(this.state).listCodeStudioRunsByUser(userId, since, limit);
  }
  public listCodeStudioRunsByWorkspace(workspaceId: string, limit?: number) {
    return this.buildTxView(this.state).listCodeStudioRunsByWorkspace(workspaceId, limit);
  }

  // Marketing Agent Delegators
  public listMarketingTierPolicies() {
    return this.buildTxView(this.state).listMarketingTierPolicies();
  }
  public findMarketingTierPolicy(tierCode: SubscriptionTierCode) {
    return this.buildTxView(this.state).findMarketingTierPolicy(tierCode);
  }
  public updateMarketingTierPolicy(
    tierCode: SubscriptionTierCode,
    patch: Parameters<StorageTx['updateMarketingTierPolicy']>[1],
  ) {
    return this.runTransaction((tx) => tx.updateMarketingTierPolicy(tierCode, patch));
  }
  public findUserWatermarkPreference(userId: string) {
    return this.buildTxView(this.state).findUserWatermarkPreference(userId);
  }
  public upsertUserWatermarkPreference(
    userId: string,
    patch: Parameters<StorageTx['upsertUserWatermarkPreference']>[1],
  ) {
    return this.runTransaction((tx) => tx.upsertUserWatermarkPreference(userId, patch));
  }
  public createMarketingCampaign(input: Parameters<StorageTx['createMarketingCampaign']>[0]) {
    return this.runTransaction((tx) => tx.createMarketingCampaign(input));
  }
  public findMarketingCampaignById(id: string) {
    return this.buildTxView(this.state).findMarketingCampaignById(id);
  }
  public listMarketingCampaignsByUser(userId: string, limit?: number) {
    return this.buildTxView(this.state).listMarketingCampaignsByUser(userId, limit);
  }
  public updateMarketingCampaign(
    id: string,
    patch: Parameters<StorageTx['updateMarketingCampaign']>[1],
  ) {
    return this.runTransaction((tx) => tx.updateMarketingCampaign(id, patch));
  }
  public deleteMarketingCampaign(id: string) {
    return this.runTransaction((tx) => tx.deleteMarketingCampaign(id));
  }
  public createMarketingAsset(input: Parameters<StorageTx['createMarketingAsset']>[0]) {
    return this.runTransaction((tx) => tx.createMarketingAsset(input));
  }
  public findMarketingAssetById(id: string) {
    return this.buildTxView(this.state).findMarketingAssetById(id);
  }
  public listMarketingAssetsByCampaign(campaignId: string) {
    return this.buildTxView(this.state).listMarketingAssetsByCampaign(campaignId);
  }
  public listMarketingAssetsByUser(userId: string, limit?: number) {
    return this.buildTxView(this.state).listMarketingAssetsByUser(userId, limit);
  }
  public updateMarketingAsset(
    id: string,
    patch: Parameters<StorageTx['updateMarketingAsset']>[1],
  ) {
    return this.runTransaction((tx) => tx.updateMarketingAsset(id, patch));
  }

  // Admin Control Center Delegators
  public listAllRequests(limit?: number) {
    return this.buildTxView(this.state).listAllRequests(limit);
  }
  public listAllUsageRecords(limit?: number) {
    return this.buildTxView(this.state).listAllUsageRecords(limit);
  }
  public listAllUserSubscriptions() {
    return this.buildTxView(this.state).listAllUserSubscriptions();
  }
  public listAllVoiceUsageRecords(limit?: number) {
    return this.buildTxView(this.state).listAllVoiceUsageRecords(limit);
  }
  public listAllMediaGenerations(limit?: number) {
    return this.buildTxView(this.state).listAllMediaGenerations(limit);
  }
  public listAllMarketingCampaigns(limit?: number) {
    return this.buildTxView(this.state).listAllMarketingCampaigns(limit);
  }
  public listAllMarketingAssets(limit?: number) {
    return this.buildTxView(this.state).listAllMarketingAssets(limit);
  }
  public listSubscriptionPlanConfigs() {
    return this.buildTxView(this.state).listSubscriptionPlanConfigs();
  }
  public findSubscriptionPlanConfig(tierCode: SubscriptionTierCode) {
    return this.buildTxView(this.state).findSubscriptionPlanConfig(tierCode);
  }
  public updateSubscriptionPlanConfig(
    tierCode: SubscriptionTierCode,
    patch: Parameters<StorageTx['updateSubscriptionPlanConfig']>[1],
  ) {
    return this.runTransaction((tx) => tx.updateSubscriptionPlanConfig(tierCode, patch));
  }
  public findRoutingPolicy(code: string) {
    return this.buildTxView(this.state).findRoutingPolicy(code);
  }
  public upsertRoutingPolicy(input: Parameters<StorageTx['upsertRoutingPolicy']>[0]) {
    return this.runTransaction((tx) => tx.upsertRoutingPolicy(input));
  }
  public listSystemConfigs() {
    return this.buildTxView(this.state).listSystemConfigs();
  }
  public findSystemConfig(key: string) {
    return this.buildTxView(this.state).findSystemConfig(key);
  }
  public upsertSystemConfig(input: Parameters<StorageTx['upsertSystemConfig']>[0]) {
    return this.runTransaction((tx) => tx.upsertSystemConfig(input));
  }
  public listModelRoutes(filter?: Parameters<StorageTx['listModelRoutes']>[0]) {
    return this.buildTxView(this.state).listModelRoutes(filter);
  }
  public listRoutesByModelId(modelId: string) {
    return this.buildTxView(this.state).listRoutesByModelId(modelId);
  }
  public upsertModelRoute(input: Parameters<StorageTx['upsertModelRoute']>[0]) {
    return this.runTransaction((tx) => tx.upsertModelRoute(input));
  }
  public updateModelRoute(id: string, patch: Parameters<StorageTx['updateModelRoute']>[1]) {
    return this.runTransaction((tx) => tx.updateModelRoute(id, patch));
  }
  public createRequestAttempt(input: Parameters<StorageTx['createRequestAttempt']>[0]) {
    return this.runTransaction((tx) => tx.createRequestAttempt(input));
  }
  public updateRequestAttempt(id: string, patch: Parameters<StorageTx['updateRequestAttempt']>[1]) {
    return this.runTransaction((tx) => tx.updateRequestAttempt(id, patch));
  }
  public listRequestAttemptsByRequestId(requestRecordId: string) {
    return this.buildTxView(this.state).listRequestAttemptsByRequestId(requestRecordId);
  }
  public listStaleRequests(params: Parameters<StorageTx['listStaleRequests']>[0]) {
    return this.buildTxView(this.state).listStaleRequests(params);
  }
}
