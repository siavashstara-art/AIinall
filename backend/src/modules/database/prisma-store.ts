import { Prisma, PrismaClient } from '@prisma/client';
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
  CodeStudioWorkspaceMemory,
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

type PrismaLike = PrismaClient | Prisma.TransactionClient;

export function isPrismaSerializationError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2034'
  );
}

export async function withSerializationRetry<T>(
  operation: () => Promise<T>,
  options?: { maxAttempts?: number; baseDelayMs?: number },
): Promise<T> {
  const maxAttempts = Math.min(Math.max(options?.maxAttempts ?? 3, 1), 5);
  const baseDelayMs = Math.max(1, options?.baseDelayMs ?? 15);
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (isPrismaSerializationError(error) && attempt < maxAttempts) {
        const jitter = Math.floor(Math.random() * baseDelayMs);
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt + jitter));
        continue;
      }
      if (isPrismaSerializationError(error)) {
        throw new AppError(
          409,
          'CONFLICT',
          'Database serialization conflict after retries; please retry with the same idempotency key.',
        );
      }
      throw error;
    }
  }
  throw new AppError(409, 'CONFLICT', 'Database serialization conflict.');
}

function mapPrismaError(error: unknown): never {
  if (error instanceof AppError) throw error;
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      throw new AppError(409, 'CONFLICT', 'Unique constraint violation.');
    }
    if (error.code === 'P2003') {
      throw new AppError(400, 'VALIDATION_ERROR', 'Foreign key constraint violation.');
    }
    if (error.code === 'P2025') {
      throw new AppError(404, 'NOT_FOUND', 'Requested record was not found.');
    }
    if (error.code === 'P2034') {
      throw new AppError(
        409,
        'CONFLICT',
        'Database serialization conflict; please retry with the same idempotency key.',
      );
    }
  }
  throw new AppError(500, 'INTERNAL_ERROR', 'Database operation failed.');
}

function buildPrismaTx(client: PrismaLike): StorageTx {
  return {
    async findUserByEmail(email) {
      return (await client.user.findUnique({ where: { email: email.trim().toLowerCase() } })) as UserEntity | null;
    },
    async findUserById(id) {
      return (await client.user.findUnique({ where: { id } })) as UserEntity | null;
    },
    async listUsers(limit) {
      return (await client.user.findMany({ orderBy: { createdAt: 'desc' }, take: limit })) as UserEntity[];
    },
    async createUser(input) {
      try {
        return (await client.user.create({
          data: {
            email: input.email.trim().toLowerCase(),
            passwordHash: input.passwordHash,
            displayName: input.displayName,
            locale: input.locale,
            isActive: input.isActive,
            emailVerifiedAt: input.emailVerifiedAt,
            ...(input.suspendedReason !== undefined ? { suspendedReason: input.suspendedReason } : {}),
            ...(input.suspendedAt !== undefined ? { suspendedAt: input.suspendedAt } : {}),
            ...(input.restrictionsJson !== undefined
              ? {
                  restrictionsJson:
                    input.restrictionsJson === null
                      ? Prisma.JsonNull
                      : (input.restrictionsJson as Prisma.InputJsonValue),
                }
              : {}),
          },
        })) as UserEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async updateUser(id, patch) {
      try {
        return (await client.user.update({
          where: { id },
          data: {
            ...(patch.displayName !== undefined ? { displayName: patch.displayName } : {}),
            ...(patch.locale !== undefined ? { locale: patch.locale } : {}),
            ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
            ...(patch.suspendedReason !== undefined ? { suspendedReason: patch.suspendedReason } : {}),
            ...(patch.suspendedAt !== undefined ? { suspendedAt: patch.suspendedAt } : {}),
            ...(patch.restrictionsJson !== undefined
              ? {
                  restrictionsJson:
                    patch.restrictionsJson === null
                      ? Prisma.JsonNull
                      : (patch.restrictionsJson as Prisma.InputJsonValue),
                }
              : {}),
          },
        })) as UserEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async assignRoleToUser(userId, roleCode) {
      const role = await client.role.findUnique({ where: { code: roleCode } });
      if (!role) throw new AppError(404, 'NOT_FOUND', `Role ${roleCode} not found.`);
      await client.userRole.upsert({
        where: { userId_roleId: { userId, roleId: role.id } },
        create: { userId, roleId: role.id },
        update: {},
      });
    },
    async replaceUserRoles(userId, roleCodes) {
      const user = await client.user.findUnique({ where: { id: userId } });
      if (!user) throw new AppError(404, 'NOT_FOUND', 'User not found.');
      const uniqueCodes = [...new Set(roleCodes)];
      const roles = await client.role.findMany({ where: { code: { in: uniqueCodes } } });
      if (roles.length !== uniqueCodes.length) {
        const found = new Set(roles.map((r) => r.code));
        const missing = uniqueCodes.find((c) => !found.has(c));
        throw new AppError(404, 'NOT_FOUND', `Role ${missing} not found.`);
      }
      await client.userRole.deleteMany({ where: { userId } });
      if (roles.length > 0) {
        await client.userRole.createMany({
          data: roles.map((r) => ({ userId, roleId: r.id })),
        });
      }
      return uniqueCodes;
    },
    async getUserRoleCodes(userId) {
      const rows = await client.userRole.findMany({
        where: { userId },
        include: { role: true },
      });
      return rows.map((r) => r.role.code);
    },
    async getUserPermissionCodes(userId) {
      const rows = await client.userRole.findMany({
        where: { userId },
        include: {
          role: {
            include: {
              rolePermissions: {
                include: { permission: true },
              },
            },
          },
        },
      });
      const codes = new Set<string>();
      for (const ur of rows) {
        for (const rp of ur.role.rolePermissions) {
          codes.add(rp.permission.code);
        }
      }
      return [...codes];
    },
    async listRolesWithPermissions() {
      const rows = await client.role.findMany({
        include: {
          rolePermissions: {
            include: { permission: true },
          },
        },
        orderBy: { code: 'asc' },
      });
      return rows.map((r) => ({
        role: {
          id: r.id,
          code: r.code,
          name: r.name,
          description: r.description,
          createdAt: r.createdAt,
        } as RoleEntity,
        permissionCodes: r.rolePermissions.map((rp) => rp.permission.code).sort(),
      }));
    },

    async createSession(input) {
      return client.session.create({ data: input });
    },
    async findSessionByTokenHash(tokenHash) {
      return client.session.findUnique({ where: { tokenHash } });
    },
    async revokeSession(id, revokedAt) {
      await client.session.update({ where: { id }, data: { revokedAt } });
    },
    async revokeAllUserSessions(userId, revokedAt) {
      const res = await client.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt },
      });
      return res.count;
    },

    async createApiKey(input) {
      try {
        return (await client.apiKey.create({ data: input })) as ApiKeyEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async listApiKeysByUser(userId) {
      return (await client.apiKey.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      })) as ApiKeyEntity[];
    },
    async listAllApiKeys() {
      return (await client.apiKey.findMany({
        orderBy: { createdAt: 'desc' },
      })) as ApiKeyEntity[];
    },
    async findApiKeyById(id) {
      return (await client.apiKey.findUnique({ where: { id } })) as ApiKeyEntity | null;
    },
    async findApiKeyByHash(keyHash) {
      return (await client.apiKey.findUnique({ where: { keyHash } })) as ApiKeyEntity | null;
    },
    async updateApiKey(id, patch) {
      try {
        return (await client.apiKey.update({ where: { id }, data: patch })) as ApiKeyEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },

    async listActiveModels() {
      const models = await client.model.findMany({
        where: { isActive: true },
        include: {
          pricingVersions: {
            where: { isActive: true },
            orderBy: { version: 'desc' },
            take: 1,
          },
        },
      });
      return models.map((m) => ({
        model: {
          id: m.id,
          code: m.code,
          displayName: m.displayName,
          routingProfile: m.routingProfile,
          contextWindow: m.contextWindow,
          supportsVision: m.supportsVision,
          supportsStreaming: m.supportsStreaming,
          isActive: m.isActive,
          hubCategory: (m.hubCategory as ModelEntity['hubCategory']) ?? undefined,
          providerName: m.providerName ?? undefined,
          connectionStatus: (m.connectionStatus as ModelEntity['connectionStatus']) ?? undefined,
          capabilities: m.capabilities,
          limitations: m.limitations,
          pointsCost: m.pointsCost ?? undefined,
          termsOfUse: m.termsOfUse ?? undefined,
          directTestSupported: m.directTestSupported ?? undefined,
          createdAt: m.createdAt,
          updatedAt: m.updatedAt,
        } as ModelEntity,
        activePricing: (m.pricingVersions[0] as PricingVersionEntity | undefined) ?? null,
      }));
    },
    async listAllModels() {
      const models = await client.model.findMany({
        include: {
          pricingVersions: {
            where: { isActive: true },
            orderBy: { version: 'desc' },
            take: 1,
          },
        },
        orderBy: { code: 'asc' },
      });
      return models.map((m) => ({
        model: {
          id: m.id,
          code: m.code,
          displayName: m.displayName,
          routingProfile: m.routingProfile,
          contextWindow: m.contextWindow,
          supportsVision: m.supportsVision,
          supportsStreaming: m.supportsStreaming,
          isActive: m.isActive,
          hubCategory: (m.hubCategory as ModelEntity['hubCategory']) ?? undefined,
          providerName: m.providerName ?? undefined,
          connectionStatus: (m.connectionStatus as ModelEntity['connectionStatus']) ?? undefined,
          capabilities: m.capabilities,
          limitations: m.limitations,
          pointsCost: m.pointsCost ?? undefined,
          termsOfUse: m.termsOfUse ?? undefined,
          directTestSupported: m.directTestSupported ?? undefined,
          createdAt: m.createdAt,
          updatedAt: m.updatedAt,
        } as ModelEntity,
        activePricing: (m.pricingVersions[0] as PricingVersionEntity | undefined) ?? null,
      }));
    },
    async findModelByCode(code) {
      return (await client.model.findUnique({ where: { code } })) as ModelEntity | null;
    },
    async findModelById(id) {
      return (await client.model.findUnique({ where: { id } })) as ModelEntity | null;
    },
    async findActivePricingByModelId(modelId) {
      return (await client.pricingVersion.findFirst({
        where: { modelId, isActive: true },
        orderBy: { version: 'desc' },
      })) as PricingVersionEntity | null;
    },
    async createModelWithPricing(input) {
      try {
        const model = await client.model.create({
          data: {
            code: input.code.trim(),
            displayName: input.displayName.trim(),
            routingProfile: input.routingProfile,
            contextWindow: input.contextWindow,
            supportsVision: input.supportsVision,
            supportsStreaming: input.supportsStreaming,
            isActive: input.isActive,
            hubCategory: input.hubCategory ?? 'CHAT_REASONING',
            providerName: input.providerName ?? null,
            connectionStatus: input.connectionStatus ?? 'IN_SETUP',
            capabilities: input.capabilities ?? [],
            limitations: input.limitations ?? [],
            pointsCost: input.pointsCost ?? 1,
            termsOfUse: input.termsOfUse ?? null,
            directTestSupported: input.directTestSupported ?? false,
          },
        });
        const pricing = await client.pricingVersion.create({
          data: {
            modelId: model.id,
            version: 1,
            currency: 'IRR_TOMAN',
            inputPricePer1MMinor: input.pricing.inputPricePer1MMinor,
            outputPricePer1MMinor: input.pricing.outputPricePer1MMinor,
            overheadPerReqMinor: input.pricing.overheadPerReqMinor,
            isActive: true,
          },
        });
        return {
          model: model as unknown as ModelEntity,
          activePricing: pricing as PricingVersionEntity,
        };
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async updateModel(id, patch) {
      try {
        return (await client.model.update({
          where: { id },
          data: patch,
        })) as unknown as ModelEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async upsertModelPricing(modelId, pricing) {
      try {
        const now = new Date();
        const latest = await client.pricingVersion.findFirst({
          where: { modelId },
          orderBy: { version: 'desc' },
        });
        await client.pricingVersion.updateMany({
          where: { modelId, isActive: true },
          data: { isActive: false, effectiveTo: now },
        });
        return (await client.pricingVersion.create({
          data: {
            modelId,
            version: (latest?.version ?? 0) + 1,
            currency: 'IRR_TOMAN',
            inputPricePer1MMinor: pricing.inputPricePer1MMinor,
            outputPricePer1MMinor: pricing.outputPricePer1MMinor,
            overheadPerReqMinor: pricing.overheadPerReqMinor,
            effectiveFrom: now,
            isActive: true,
          },
        })) as PricingVersionEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async listProviders() {
      return (await client.provider.findMany({ orderBy: { code: 'asc' } })) as ProviderEntity[];
    },
    async findProviderById(id) {
      return (await client.provider.findUnique({ where: { id } })) as ProviderEntity | null;
    },
    async findProviderByCode(code) {
      return (await client.provider.findUnique({ where: { code } })) as ProviderEntity | null;
    },
    async upsertProvider(input) {
      try {
        return (await client.provider.upsert({
          where: { code: input.code },
          create: input,
          update: {
            displayName: input.displayName,
            baseUrl: input.baseUrl,
            isEnabled: input.isEnabled,
            healthStatus: input.healthStatus,
          },
        })) as ProviderEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async updateProvider(id, patch) {
      try {
        return (await client.provider.update({
          where: { id },
          data: patch,
        })) as ProviderEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async listProviderModels(providerId) {
      return (await client.providerModel.findMany({
        where: providerId ? { providerId } : undefined,
        orderBy: { priority: 'asc' },
      })) as ProviderModelEntity[];
    },
    async upsertProviderModel(input) {
      try {
        return (await client.providerModel.upsert({
          where: {
            providerId_modelId: { providerId: input.providerId, modelId: input.modelId },
          },
          create: input,
          update: {
            upstreamModelId: input.upstreamModelId,
            priority: input.priority,
            isEnabled: input.isEnabled,
          },
        })) as ProviderModelEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },

    async createWalletWithAccounts(userId, currency) {
      try {
        const wallet = (await client.wallet.create({
          data: { userId, currency, availableMinor: 0n, reservedMinor: 0n },
        })) as WalletEntity;
        await client.ledgerAccount.createMany({
          data: [
            {
              walletId: wallet.id,
              code: `WALLET:${wallet.id}:AVAILABLE`,
              accountType: 'USER_AVAILABLE',
              currency,
            },
            {
              walletId: wallet.id,
              code: `WALLET:${wallet.id}:RESERVED`,
              accountType: 'USER_RESERVED',
              currency,
            },
          ],
        });
        return wallet;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async findWalletByUserId(userId, currency) {
      return (await client.wallet.findUnique({
        where: { userId_currency: { userId, currency } },
      })) as WalletEntity | null;
    },
    async lockWalletById(walletId) {
      // Explicit PostgreSQL row-level FOR UPDATE lock prevents concurrent overspending
      await client.$queryRaw`SELECT id FROM "wallets" WHERE id = ${walletId}::uuid FOR UPDATE`;
      return (await client.wallet.findUnique({ where: { id: walletId } })) as WalletEntity | null;
    },
    async updateWalletBalances(walletId, patch) {
      if (patch.availableMinor < 0n) {
        throw new AppError(402, 'INSUFFICIENT_FUNDS', 'Wallet available balance cannot be negative.');
      }
      if (patch.reservedMinor < 0n) {
        throw new AppError(409, 'LEDGER_IMBALANCE', 'Wallet reserved balance cannot be negative.');
      }
      const res = await client.wallet.updateMany({
        where: { id: walletId, version: patch.expectedVersion },
        data: {
          availableMinor: patch.availableMinor,
          reservedMinor: patch.reservedMinor,
          version: { increment: 1 },
        },
      });
      if (res.count !== 1) {
        throw new AppError(409, 'CONFLICT', 'Concurrent wallet modification detected.');
      }
      const updated = await client.wallet.findUnique({ where: { id: walletId } });
      if (!updated) throw new AppError(404, 'NOT_FOUND', 'Wallet not found.');
      return updated as WalletEntity;
    },
    async updateWalletSpendCap(walletId, monthlySpendCapMinor) {
      return (await client.wallet.update({
        where: { id: walletId },
        data: { monthlySpendCapMinor },
      })) as WalletEntity;
    },
    async findOrCreateLedgerAccount(input) {
      const existing = await client.ledgerAccount.findUnique({ where: { code: input.code } });
      if (existing) return existing as LedgerAccountEntity;
      return (await client.ledgerAccount.create({
        data: {
          code: input.code,
          walletId: input.walletId,
          accountType: input.accountType as LedgerAccountType,
          currency: input.currency as CurrencyUnit,
        },
      })) as LedgerAccountEntity;
    },
    async findLedgerTransactionByIdempotencyKey(idempotencyKey) {
      const tx = await client.ledgerTransaction.findUnique({
        where: { idempotencyKey },
        include: { entries: true },
      });
      return tx as LedgerTransactionWithEntries | null;
    },
    async createLedgerTransactionWithEntries(txData, entryInputs) {
      let debitSum = 0n;
      let creditSum = 0n;
      for (const e of entryInputs) {
        if (e.amountMinor <= 0n) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Ledger entry amount must be strictly positive.');
        }
        if (e.direction === 'DEBIT') debitSum += e.amountMinor;
        else creditSum += e.amountMinor;
      }
      if (entryInputs.length < 2 || debitSum !== creditSum) {
        throw new AppError(500, 'LEDGER_IMBALANCE', 'Double-entry imbalance: debits must equal credits.');
      }
      try {
        const created = await client.ledgerTransaction.create({
          data: {
            ...txData,
            entries: {
              create: entryInputs.map((e) => ({
                accountId: e.accountId,
                direction: e.direction,
                amountMinor: e.amountMinor,
                currency: e.currency,
              })),
            },
          },
          include: { entries: true },
        });
        return created as LedgerTransactionWithEntries;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async listLedgerTransactionsByWallet(walletId, limit) {
      const txs = await client.ledgerTransaction.findMany({
        where: {
          entries: {
            some: {
              account: { walletId },
            },
          },
        },
        include: { entries: true },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      return txs as LedgerTransactionWithEntries[];
    },
    async listAllLedgerTransactions() {
      const txs = await client.ledgerTransaction.findMany({
        include: { entries: true },
        orderBy: { createdAt: 'asc' },
      });
      return txs as LedgerTransactionWithEntries[];
    },
    async listAllWallets() {
      return (await client.wallet.findMany()) as WalletEntity[];
    },
    async listAllLedgerAccounts() {
      return (await client.ledgerAccount.findMany()) as LedgerAccountEntity[];
    },

    async createRequestRecord(input) {
      try {
        return (await client.requestRecord.create({ data: input })) as RequestRecordEntity;
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Request record idempotency key already exists.');
        }
        mapPrismaError(err);
      }
    },
    async findRequestRecordById(id) {
      return (await client.requestRecord.findUnique({ where: { id } })) as RequestRecordEntity | null;
    },
    async findRequestRecordByIdempotencyKey(idempotencyKey) {
      return (await client.requestRecord.findUnique({
        where: { idempotencyKey },
      })) as RequestRecordEntity | null;
    },
    async updateRequestRecord(id, patch) {
      try {
        return (await client.requestRecord.update({
          where: { id },
          data: patch,
        })) as RequestRecordEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async listUnresolvedRequests() {
      return (await client.requestRecord.findMany({
        where: { state: 'UNKNOWN_REQUIRES_RECONCILIATION' },
        orderBy: { createdAt: 'asc' },
      })) as RequestRecordEntity[];
    },
    async createUsageRecord(input) {
      try {
        return (await client.usageRecord.create({ data: input })) as UsageRecordEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async listUsageRecordsByUser(userId, limit) {
      return (await client.usageRecord.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      })) as UsageRecordEntity[];
    },

    async findIdempotencyRecord(key) {
      return (await client.idempotencyRecord.findUnique({
        where: { key },
      })) as IdempotencyRecordEntity | null;
    },
    async createIdempotencyRecord(input) {
      try {
        return (await client.idempotencyRecord.create({
          data: {
            ...input,
            responseBody:
              input.responseBody === undefined
                ? undefined
                : (input.responseBody as Prisma.InputJsonValue),
          },
        })) as IdempotencyRecordEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async updateIdempotencyRecord(key, patch) {
      return (await client.idempotencyRecord.update({
        where: { key },
        data: {
          ...patch,
          responseBody:
            patch.responseBody === undefined
              ? undefined
              : (patch.responseBody as Prisma.InputJsonValue),
        },
      })) as IdempotencyRecordEntity;
    },

    async createAuditLog(input) {
      const created = await client.auditLog.create({
        data: {
          ...input,
          metadata:
            input.metadata === null
              ? Prisma.JsonNull
              : (input.metadata as Prisma.InputJsonValue),
        },
      });
      return created as AuditLogEntity;
    },
    async listAuditLogs(limit) {
      const logs = await client.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      return logs as AuditLogEntity[];
    },

    async listVoiceTierPolicies() {
      const rows = (await client.voiceTierPolicy.findMany()) as VoiceTierPolicyEntity[];
      const order: SubscriptionTierCode[] = ['FREE', 'BASIC_GO', 'PLUS', 'PRO'];
      return rows.sort((a, b) => order.indexOf(a.tierCode) - order.indexOf(b.tierCode));
    },
    async findVoiceTierPolicy(tierCode) {
      return (await client.voiceTierPolicy.findUnique({
        where: { tierCode },
      })) as VoiceTierPolicyEntity | null;
    },
    async updateVoiceTierPolicy(tierCode, patch) {
      try {
        return (await client.voiceTierPolicy.update({
          where: { tierCode },
          data: patch,
        })) as VoiceTierPolicyEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async listVoiceModels() {
      return (await client.voiceModelConfig.findMany({
        orderBy: { code: 'asc' },
      })) as VoiceModelConfigEntity[];
    },
    async findVoiceModelByCode(code) {
      return (await client.voiceModelConfig.findUnique({
        where: { code },
      })) as VoiceModelConfigEntity | null;
    },
    async findUserSubscription(userId) {
      return (await client.userSubscription.findUnique({
        where: { userId },
      })) as UserSubscriptionEntity | null;
    },
    async upsertUserSubscription(input) {
      return (await client.userSubscription.upsert({
        where: { userId: input.userId },
        create: {
          userId: input.userId,
          tierCode: input.tierCode,
          effectiveFrom: input.effectiveFrom,
          updatedByUserId: input.updatedByUserId,
        },
        update: {
          tierCode: input.tierCode,
          effectiveFrom: input.effectiveFrom,
          updatedByUserId: input.updatedByUserId,
        },
      })) as UserSubscriptionEntity;
    },
    async createVoiceUsageRecord(input) {
      try {
        return (await client.voiceUsageRecord.create({
          data: input,
        })) as VoiceUsageRecordEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async findVoiceUsageRecordById(id) {
      return (await client.voiceUsageRecord.findUnique({
        where: { id },
      })) as VoiceUsageRecordEntity | null;
    },
    async findVoiceUsageRecordByIdempotencyKey(idempotencyKey) {
      return (await client.voiceUsageRecord.findUnique({
        where: { idempotencyKey },
      })) as VoiceUsageRecordEntity | null;
    },
    async updateVoiceUsageRecord(id, patch) {
      try {
        return (await client.voiceUsageRecord.update({
          where: { id },
          data: patch,
        })) as VoiceUsageRecordEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async listVoiceUsageRecordsByUser(userId, limit) {
      return (await client.voiceUsageRecord.findMany({
        where: { userId },
        orderBy: { startedAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      })) as VoiceUsageRecordEntity[];
    },

    async listMediaTierPolicies() {
      const order: SubscriptionTierCode[] = ['FREE', 'BASIC_GO', 'PLUS', 'PRO'];
      const rows = (await client.mediaTierPolicy.findMany()) as MediaTierPolicyEntity[];
      return order
        .map((code) => rows.find((r) => r.tierCode === code))
        .filter((r): r is MediaTierPolicyEntity => Boolean(r));
    },
    async findMediaTierPolicy(tierCode) {
      return (await client.mediaTierPolicy.findUnique({
        where: { tierCode },
      })) as MediaTierPolicyEntity | null;
    },
    async updateMediaTierPolicy(tierCode, patch) {
      try {
        return (await client.mediaTierPolicy.update({
          where: { tierCode },
          data: patch,
        })) as MediaTierPolicyEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async createMediaGenerationRecord(input) {
      try {
        return (await client.mediaGenerationRecord.create({
          data: input,
        })) as MediaGenerationRecordEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async findMediaGenerationById(id) {
      return (await client.mediaGenerationRecord.findUnique({
        where: { id },
      })) as MediaGenerationRecordEntity | null;
    },
    async findMediaGenerationByReservationKey(key) {
      return (await client.mediaGenerationRecord.findUnique({
        where: { reservationIdempotencyKey: key },
      })) as MediaGenerationRecordEntity | null;
    },
    async updateMediaGenerationRecord(id, patch) {
      try {
        return (await client.mediaGenerationRecord.update({
          where: { id },
          data: patch,
        })) as MediaGenerationRecordEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async listMediaGenerationsByUser(userId, mediaType, limit) {
      return (await client.mediaGenerationRecord.findMany({
        where: { userId, ...(mediaType ? { mediaType } : {}) },
        orderBy: { startedAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      })) as MediaGenerationRecordEntity[];
    },
    async listPendingReconciliationMediaGenerations(limit) {
      return (await client.mediaGenerationRecord.findMany({
        where: { status: 'INTERRUPTED_PENDING_RECONCILIATION' },
        orderBy: { startedAt: 'asc' },
        ...(limit ? { take: limit } : {}),
      })) as MediaGenerationRecordEntity[];
    },
    async createSubscriptionEntitlementSnapshot(input) {
      try {
        const row = await client.subscriptionEntitlementSnapshot.create({
          data: {
            ...input,
            policySnapshotJson: input.policySnapshotJson as Prisma.InputJsonValue,
          },
        });
        return {
          ...row,
          policySnapshotJson: (row.policySnapshotJson ?? {}) as Record<string, unknown>,
        } as SubscriptionEntitlementSnapshotEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async listSubscriptionEntitlementSnapshotsByUser(userId, limit) {
      const rows = await client.subscriptionEntitlementSnapshot.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      });
      return rows.map((row) => ({
        ...row,
        policySnapshotJson: (row.policySnapshotJson ?? {}) as Record<string, unknown>,
      })) as SubscriptionEntitlementSnapshotEntity[];
    },
    async listCodeStudioTierPolicies() {
      const rows = await client.codeStudioTierPolicy.findMany();
      const order: SubscriptionTierCode[] = ['FREE', 'BASIC_GO', 'PLUS', 'PRO'];
      return rows.sort(
        (a, b) =>
          order.indexOf(a.tierCode as SubscriptionTierCode) -
          order.indexOf(b.tierCode as SubscriptionTierCode),
      ) as CodeStudioTierPolicyEntity[];
    },
    async findCodeStudioTierPolicy(tierCode) {
      return (await client.codeStudioTierPolicy.findUnique({
        where: { tierCode },
      })) as CodeStudioTierPolicyEntity | null;
    },
    async updateCodeStudioTierPolicy(tierCode, patch) {
      try {
        return (await client.codeStudioTierPolicy.update({
          where: { tierCode },
          data: patch,
        })) as CodeStudioTierPolicyEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async createCodeStudioWorkspace(input) {
      try {
        const row = await client.codeStudioWorkspace.create({
          data: {
            ...input,
            memoryJson: input.memoryJson as unknown as Prisma.InputJsonValue,
          },
        });
        return {
          ...row,
          memoryJson: row.memoryJson as unknown as CodeStudioWorkspaceMemory,
        } as CodeStudioWorkspaceEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async findCodeStudioWorkspaceById(id) {
      const row = await client.codeStudioWorkspace.findUnique({ where: { id } });
      if (!row) return null;
      return {
        ...row,
        memoryJson: row.memoryJson as unknown as CodeStudioWorkspaceMemory,
      } as CodeStudioWorkspaceEntity;
    },
    async listCodeStudioWorkspacesByUser(userId) {
      const rows = await client.codeStudioWorkspace.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
      });
      return rows.map((row) => ({
        ...row,
        memoryJson: row.memoryJson as unknown as CodeStudioWorkspaceMemory,
      })) as CodeStudioWorkspaceEntity[];
    },
    async updateCodeStudioWorkspace(id, patch) {
      try {
        const row = await client.codeStudioWorkspace.update({
          where: { id },
          data: {
            ...(patch.name !== undefined ? { name: patch.name } : {}),
            ...(patch.description !== undefined ? { description: patch.description } : {}),
            ...(patch.primaryLanguage !== undefined ? { primaryLanguage: patch.primaryLanguage } : {}),
            ...(patch.githubWorkingBranch !== undefined ? { githubWorkingBranch: patch.githubWorkingBranch } : {}),
            ...(patch.memoryJson !== undefined
              ? { memoryJson: patch.memoryJson as unknown as Prisma.InputJsonValue }
              : {}),
          },
        });
        return {
          ...row,
          memoryJson: row.memoryJson as unknown as CodeStudioWorkspaceMemory,
        } as CodeStudioWorkspaceEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async deleteCodeStudioWorkspace(id) {
      await client.codeStudioWorkspace.delete({ where: { id } });
    },
    async createCodeStudioRunRecord(input) {
      try {
        return (await client.codeStudioRunRecord.create({
          data: input,
        })) as CodeStudioRunRecordEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async listCodeStudioRunsByUser(userId, since, limit) {
      return (await client.codeStudioRunRecord.findMany({
        where: { userId, ...(since ? { createdAt: { gte: since } } : {}) },
        orderBy: { createdAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      })) as CodeStudioRunRecordEntity[];
    },
    async listCodeStudioRunsByWorkspace(workspaceId, limit) {
      return (await client.codeStudioRunRecord.findMany({
        where: { workspaceId },
        orderBy: { createdAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      })) as CodeStudioRunRecordEntity[];
    },

    // Marketing Agent Policies, Watermarks, Campaigns & Assets
    async listMarketingTierPolicies() {
      const rows = (await (client as any).marketingTierPolicy?.findMany?.({
        orderBy: { tierCode: 'asc' },
      })) || [];
      return rows as MarketingTierPolicyEntity[];
    },
    async findMarketingTierPolicy(tierCode) {
      return (await (client as any).marketingTierPolicy?.findUnique?.({
        where: { tierCode },
      })) as MarketingTierPolicyEntity | null;
    },
    async updateMarketingTierPolicy(tierCode, patch) {
      try {
        return (await (client as any).marketingTierPolicy.update({
          where: { tierCode },
          data: patch,
        })) as MarketingTierPolicyEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async findUserWatermarkPreference(userId) {
      const pref = await (client as any).userWatermarkPreference?.findUnique?.({ where: { userId } });
      if (pref) return pref as UserWatermarkPreferenceEntity;
      return (await (client as any).userWatermarkPreference?.create?.({
        data: {
          userId,
          enabled: true,
          text: 'AIinALL',
          placement: 'BOTTOM_RIGHT',
          style: 'COMBINED',
          opacityPercent: 80,
          scalePercent: 15,
        },
      })) as UserWatermarkPreferenceEntity;
    },
    async upsertUserWatermarkPreference(userId, patch) {
      try {
        return (await (client as any).userWatermarkPreference.upsert({
          where: { userId },
          create: {
            userId,
            enabled: patch.enabled !== undefined ? patch.enabled : true,
            text: patch.text !== undefined ? patch.text : 'AIinALL',
            placement: patch.placement !== undefined ? patch.placement : 'BOTTOM_RIGHT',
            style: patch.style !== undefined ? patch.style : 'COMBINED',
            opacityPercent: patch.opacityPercent !== undefined ? patch.opacityPercent : 80,
            scalePercent: patch.scalePercent !== undefined ? patch.scalePercent : 15,
          },
          update: patch,
        })) as UserWatermarkPreferenceEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async createMarketingCampaign(input) {
      try {
        return (await (client as any).marketingCampaign.create({
          data: {
            ...input,
            conversationMessagesJson: input.conversationMessagesJson as unknown as Prisma.InputJsonValue,
            scenariosJson: input.scenariosJson as unknown as Prisma.InputJsonValue,
          },
        })) as MarketingCampaignEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async findMarketingCampaignById(id) {
      return (await (client as any).marketingCampaign?.findUnique?.({
        where: { id },
      })) as MarketingCampaignEntity | null;
    },
    async listMarketingCampaignsByUser(userId, limit) {
      return (await (client as any).marketingCampaign?.findMany?.({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      })) as MarketingCampaignEntity[];
    },
    async updateMarketingCampaign(id, patch) {
      try {
        return (await (client as any).marketingCampaign.update({
          where: { id },
          data: {
            ...patch,
            ...(patch.conversationMessagesJson !== undefined
              ? { conversationMessagesJson: patch.conversationMessagesJson as unknown as Prisma.InputJsonValue }
              : {}),
            ...(patch.scenariosJson !== undefined
              ? { scenariosJson: patch.scenariosJson as unknown as Prisma.InputJsonValue }
              : {}),
          },
        })) as MarketingCampaignEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async deleteMarketingCampaign(id) {
      await (client as any).marketingCampaign?.delete?.({ where: { id } });
    },
    async createMarketingAsset(input) {
      try {
        return (await (client as any).marketingAsset.create({
          data: input,
        })) as MarketingAssetEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async findMarketingAssetById(id) {
      return (await (client as any).marketingAsset?.findUnique?.({
        where: { id },
      })) as MarketingAssetEntity | null;
    },
    async listMarketingAssetsByCampaign(campaignId) {
      return (await (client as any).marketingAsset?.findMany?.({
        where: { campaignId },
        orderBy: { createdAt: 'asc' },
      })) as MarketingAssetEntity[];
    },
    async listMarketingAssetsByUser(userId, limit) {
      return (await (client as any).marketingAsset?.findMany?.({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      })) as MarketingAssetEntity[];
    },
    async updateMarketingAsset(id, patch) {
      try {
        return (await (client as any).marketingAsset.update({
          where: { id },
          data: patch,
        })) as MarketingAssetEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },

    // Admin Control Center Platform Aggregations, Plans, Routing Policy & System Config
    async listAllRequests(limit) {
      return (await client.requestRecord.findMany({
        orderBy: { createdAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      })) as RequestRecordEntity[];
    },
    async listAllUsageRecords(limit) {
      return (await client.usageRecord.findMany({
        orderBy: { createdAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      })) as UsageRecordEntity[];
    },
    async listAllUserSubscriptions() {
      return (await client.userSubscription.findMany()) as UserSubscriptionEntity[];
    },
    async listAllVoiceUsageRecords(limit) {
      return (await client.voiceUsageRecord.findMany({
        orderBy: { startedAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      })) as VoiceUsageRecordEntity[];
    },
    async listAllMediaGenerations(limit) {
      return (await client.mediaGenerationRecord.findMany({
        orderBy: { startedAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      })) as MediaGenerationRecordEntity[];
    },
    async listAllMarketingCampaigns(limit) {
      return (await client.marketingCampaign.findMany({
        orderBy: { updatedAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      })) as unknown as MarketingCampaignEntity[];
    },
    async listAllMarketingAssets(limit) {
      return (await client.marketingAsset.findMany({
        orderBy: { createdAt: 'desc' },
        ...(limit ? { take: limit } : {}),
      })) as unknown as MarketingAssetEntity[];
    },

    async listSubscriptionPlanConfigs() {
      const order: SubscriptionTierCode[] = ['FREE', 'BASIC_GO', 'PLUS', 'PRO'];
      const rows = (await client.subscriptionPlanConfig.findMany()) as SubscriptionPlanConfigEntity[];
      return order
        .map((code) => rows.find((r) => r.tierCode === code))
        .filter((r): r is SubscriptionPlanConfigEntity => Boolean(r));
    },
    async findSubscriptionPlanConfig(tierCode) {
      return (await client.subscriptionPlanConfig.findUnique({
        where: { tierCode },
      })) as SubscriptionPlanConfigEntity | null;
    },
    async updateSubscriptionPlanConfig(tierCode, patch) {
      try {
        return (await client.subscriptionPlanConfig.update({
          where: { tierCode },
          data: patch,
        })) as SubscriptionPlanConfigEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },

    async findRoutingPolicy(code) {
      return (await client.routingPolicy.findUnique({
        where: { code },
      })) as RoutingPolicyEntity | null;
    },
    async upsertRoutingPolicy(input) {
      try {
        return (await client.routingPolicy.upsert({
          where: { code: input.code },
          create: input,
          update: {
            strategy: input.strategy,
            primaryModelCode: input.primaryModelCode,
            fallbackModelCodes: input.fallbackModelCodes,
            providerPriority: input.providerPriority,
            timeoutMs: input.timeoutMs,
            maxRetries: input.maxRetries,
            circuitBreakerThreshold: input.circuitBreakerThreshold,
            allowCrossProviderFallback: input.allowCrossProviderFallback,
            updatedByUserId: input.updatedByUserId,
          },
        })) as RoutingPolicyEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },

    async listSystemConfigs() {
      return (await client.systemConfig.findMany({
        orderBy: { key: 'asc' },
      })) as unknown as SystemConfigEntity[];
    },
    async findSystemConfig(key) {
      return (await client.systemConfig.findUnique({
        where: { key },
      })) as unknown as SystemConfigEntity | null;
    },
    async upsertSystemConfig(input) {
      try {
        return (await client.systemConfig.upsert({
          where: { key: input.key },
          create: {
            key: input.key,
            category: input.category,
            valueJson: input.valueJson as Prisma.InputJsonValue,
            description: input.description,
            isSensitive: input.isSensitive,
            updatedByUserId: input.updatedByUserId,
          },
          update: {
            category: input.category,
            valueJson: input.valueJson as Prisma.InputJsonValue,
            description: input.description,
            isSensitive: input.isSensitive,
            updatedByUserId: input.updatedByUserId,
          },
        })) as unknown as SystemConfigEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },

    async listModelRoutes(filter) {
      return (await client.modelRoute.findMany({
        where: {
          ...(filter?.modelId !== undefined ? { modelId: filter.modelId } : {}),
          ...(filter?.providerCode !== undefined ? { providerCode: filter.providerCode } : {}),
          ...(filter?.enabled !== undefined ? { enabled: filter.enabled } : {}),
        },
        orderBy: [{ priority: 'asc' }, { providerCode: 'asc' }],
      })) as ModelRouteEntity[];
    },
    async listRoutesByModelId(modelId) {
      return (await client.modelRoute.findMany({
        where: { modelId },
        orderBy: [{ priority: 'asc' }, { providerCode: 'asc' }],
      })) as ModelRouteEntity[];
    },
    async upsertModelRoute(input) {
      try {
        return (await client.modelRoute.upsert({
          where: {
            modelId_providerCode_upstreamModelId: {
              modelId: input.modelId,
              providerCode: input.providerCode,
              upstreamModelId: input.upstreamModelId,
            },
          },
          create: {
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
          },
          update: {
            priority: input.priority,
            enabled: input.enabled,
            providerInputCost: input.providerInputCost,
            providerOutputCost: input.providerOutputCost,
            providerCostCurrency: input.providerCostCurrency,
            ...(input.lastVerifiedAt !== undefined ? { lastVerifiedAt: input.lastVerifiedAt } : {}),
            ...(input.lastVerifiedStatus !== undefined ? { lastVerifiedStatus: input.lastVerifiedStatus } : {}),
            ...(input.visibleToCustomers !== undefined ? { visibleToCustomers: input.visibleToCustomers } : {}),
            ...(input.executable !== undefined ? { executable: input.executable } : {}),
            ...(input.commerciallyApprovedAt !== undefined
              ? { commerciallyApprovedAt: input.commerciallyApprovedAt }
              : {}),
          },
        })) as ModelRouteEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async updateModelRoute(id, patch) {
      try {
        return (await client.modelRoute.update({
          where: { id },
          data: patch,
        })) as ModelRouteEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },

    async createRequestAttempt(input) {
      try {
        return (await client.requestAttempt.create({
          data: {
            requestRecordId: input.requestRecordId,
            attemptNumber: input.attemptNumber,
            providerCode: input.providerCode,
            upstreamModelId: input.upstreamModelId,
            startedAt: input.startedAt ?? new Date(),
            completedAt: input.completedAt,
            outcome: input.outcome,
            providerRequestId: input.providerRequestId,
            inputTokens: input.inputTokens,
            outputTokens: input.outputTokens,
            providerCostMinor: input.providerCostMinor,
            providerCostCurrency: input.providerCostCurrency,
            errorCode: input.errorCode,
            httpStatus: input.httpStatus,
            latencyMs: input.latencyMs,
          },
        })) as RequestAttemptEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async updateRequestAttempt(id, patch) {
      try {
        return (await client.requestAttempt.update({
          where: { id },
          data: patch,
        })) as RequestAttemptEntity;
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async listRequestAttemptsByRequestId(requestRecordId) {
      return (await client.requestAttempt.findMany({
        where: { requestRecordId },
        orderBy: { attemptNumber: 'asc' },
      })) as RequestAttemptEntity[];
    },

    async listStaleRequests({ states, olderThan, limit = 100 }) {
      return (await client.requestRecord.findMany({
        where: {
          state: { in: states },
          updatedAt: { lt: olderThan },
        },
        orderBy: { updatedAt: 'asc' },
        take: limit,
      })) as RequestRecordEntity[];
    },
  };
}

export class PrismaDataStore implements DataStore {
  public readonly driverName = 'prisma' as const;
  private readonly prisma: PrismaClient;
  private readonly baseTx: StorageTx;

  constructor(databaseUrl?: string) {
    this.prisma = new PrismaClient(
      databaseUrl ? { datasources: { db: { url: databaseUrl } } } : undefined,
    );
    this.baseTx = buildPrismaTx(this.prisma);
  }

  public async runTransaction<T>(fn: (tx: StorageTx) => Promise<T>): Promise<T> {
    return withSerializationRetry(() =>
      this.prisma.$transaction(
        async (prismaTx) => fn(buildPrismaTx(prismaTx)),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
  }

  public async seedDefaults(): Promise<void> {
    await this.runTransaction(async (tx) => {
      for (const [roleCode, perms] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
        const role = await this.prisma.role.upsert({
          where: { code: roleCode },
          create: {
            code: roleCode,
            name: roleCode,
            description: ADMIN_ROLE_DESCRIPTIONS[roleCode] ?? `${roleCode} role`,
          },
          update: {
            description: ADMIN_ROLE_DESCRIPTIONS[roleCode] ?? `${roleCode} role`,
          },
        });
        for (const permCode of perms) {
          const perm = await this.prisma.permission.upsert({
            where: { code: permCode },
            create: { code: permCode, description: permCode },
            update: {},
          });
          await this.prisma.rolePermission.upsert({
            where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
            create: { roleId: role.id, permissionId: perm.id },
            update: {},
          });
        }
      }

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

      await this.prisma.provider.upsert({
        where: { code: 'upstream-unconfigured' },
        create: {
          code: 'upstream-unconfigured',
          displayName: 'Upstream Gateway (Not Connected in Script 02)',
          isEnabled: false,
          healthStatus: 'UNCONFIGURED',
        },
        update: {},
      });

      for (const seed of DEFAULT_MODEL_SEEDS) {
        const model = await this.prisma.model.upsert({
          where: { code: seed.code },
          create: {
            code: seed.code,
            displayName: seed.displayName,
            routingProfile: seed.routingProfile,
            contextWindow: seed.contextWindow,
            supportsVision: seed.supportsVision,
            supportsStreaming: seed.supportsStreaming,
            isActive: true,
          },
          update: {},
        });
        await this.prisma.pricingVersion.upsert({
          where: { modelId_version: { modelId: model.id, version: 1 } },
          create: {
            modelId: model.id,
            version: 1,
            currency: 'IRR_TOMAN',
            inputPricePer1MMinor: seed.inputPricePer1MMinor,
            outputPricePer1MMinor: seed.outputPricePer1MMinor,
            overheadPerReqMinor: seed.overheadPerReqMinor,
            isActive: true,
          },
          update: {},
        });
      }

      for (const vm of DEFAULT_VOICE_MODEL_SEEDS) {
        await this.prisma.voiceModelConfig.upsert({
          where: { code: vm.code },
          create: {
            code: vm.code,
            displayName: vm.displayName,
            qualityTier: vm.qualityTier,
            providerCode: vm.providerCode,
            upstreamModelId: vm.upstreamModelId,
            isEnabled: vm.isEnabled,
          },
          update: {},
        });
      }

      for (const policy of DEFAULT_VOICE_TIER_POLICIES) {
        await this.prisma.voiceTierPolicy.upsert({
          where: { tierCode: policy.tierCode },
          create: {
            tierCode: policy.tierCode,
            displayName: policy.displayName,
            includedSeconds: policy.includedSeconds,
            rollingWindowHours: policy.rollingWindowHours,
            maxSessionSeconds: policy.maxSessionSeconds,
            overagePricePerMinuteMinor: policy.overagePricePerMinuteMinor,
            currency: 'IRR_TOMAN',
            allowPaidOverage: policy.allowPaidOverage,
            allowedVoiceModelCodes: policy.allowedVoiceModelCodes,
          },
          update: {},
        });
      }

      for (const mp of DEFAULT_MEDIA_TIER_POLICIES) {
        await this.prisma.mediaTierPolicy.upsert({
          where: { tierCode: mp.tierCode },
          create: {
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
          },
          update: {},
        });
      }

      for (const csp of DEFAULT_CODE_STUDIO_TIER_POLICIES) {
        await this.prisma.codeStudioTierPolicy.upsert({
          where: { tierCode: csp.tierCode },
          create: {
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
            allowedModelCodes: csp.allowedModelCodes,
          },
          update: {},
        });
      }

      for (const mtp of DEFAULT_MARKETING_TIER_POLICIES) {
        await this.prisma.marketingTierPolicy.upsert({
          where: { tierCode: mtp.tierCode },
          create: {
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
          },
          update: {},
        });
      }

      for (const plan of DEFAULT_SUBSCRIPTION_PLAN_CONFIGS) {
        await this.prisma.subscriptionPlanConfig.upsert({
          where: { tierCode: plan.tierCode },
          create: {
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
            allowedModelCodes: plan.allowedModelCodes,
            features: plan.features,
            isActive: plan.isActive,
          },
          update: {},
        });
      }

      await this.prisma.routingPolicy.upsert({
        where: { code: DEFAULT_ROUTING_POLICY.code },
        create: {
          code: DEFAULT_ROUTING_POLICY.code,
          strategy: DEFAULT_ROUTING_POLICY.strategy,
          primaryModelCode: DEFAULT_ROUTING_POLICY.primaryModelCode,
          fallbackModelCodes: DEFAULT_ROUTING_POLICY.fallbackModelCodes,
          providerPriority: DEFAULT_ROUTING_POLICY.providerPriority,
          timeoutMs: DEFAULT_ROUTING_POLICY.timeoutMs,
          maxRetries: DEFAULT_ROUTING_POLICY.maxRetries,
          circuitBreakerThreshold: DEFAULT_ROUTING_POLICY.circuitBreakerThreshold,
          allowCrossProviderFallback: DEFAULT_ROUTING_POLICY.allowCrossProviderFallback,
        },
        update: {},
      });

      for (const cfg of DEFAULT_SYSTEM_CONFIGS) {
        await this.prisma.systemConfig.upsert({
          where: { key: cfg.key },
          create: {
            key: cfg.key,
            category: cfg.category,
            valueJson: cfg.valueJson as Prisma.InputJsonValue,
            description: cfg.description,
            isSensitive: cfg.isSensitive,
          },
          update: {},
        });
      }
    });
  }

  public async healthCheck(): Promise<{ healthy: boolean; latencyMs: number; details: string }> {
    const start = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { healthy: true, latencyMs: Date.now() - start, details: 'PostgreSQL reachable' };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start, details: 'PostgreSQL unreachable' };
    }
  }

  public async close(): Promise<void> {
    await this.prisma.$disconnect();
  }

  public findUserByEmail(email: string) { return this.baseTx.findUserByEmail(email); }
  public findUserById(id: string) { return this.baseTx.findUserById(id); }
  public listUsers(limit: number) { return this.baseTx.listUsers(limit); }
  public createUser(input: Omit<UserEntity, 'id' | 'createdAt' | 'updatedAt'>) { return this.baseTx.createUser(input); }
  public updateUser(id: string, patch: Parameters<StorageTx['updateUser']>[1]) { return this.baseTx.updateUser(id, patch); }
  public assignRoleToUser(userId: string, roleCode: string) { return this.baseTx.assignRoleToUser(userId, roleCode); }
  public replaceUserRoles(userId: string, roleCodes: string[]) { return this.baseTx.replaceUserRoles(userId, roleCodes); }
  public getUserRoleCodes(userId: string) { return this.baseTx.getUserRoleCodes(userId); }
  public getUserPermissionCodes(userId: string) { return this.baseTx.getUserPermissionCodes(userId); }
  public listRolesWithPermissions() { return this.baseTx.listRolesWithPermissions(); }
  public createSession(input: Omit<SessionEntity, 'id' | 'createdAt'>) { return this.baseTx.createSession(input); }
  public findSessionByTokenHash(tokenHash: string) { return this.baseTx.findSessionByTokenHash(tokenHash); }
  public revokeSession(id: string, revokedAt: Date) { return this.baseTx.revokeSession(id, revokedAt); }
  public revokeAllUserSessions(userId: string, revokedAt: Date) { return this.baseTx.revokeAllUserSessions(userId, revokedAt); }
  public createApiKey(input: Omit<ApiKeyEntity, 'id' | 'createdAt' | 'updatedAt'>) { return this.baseTx.createApiKey(input); }
  public listApiKeysByUser(userId: string) { return this.baseTx.listApiKeysByUser(userId); }
  public listAllApiKeys() { return this.baseTx.listAllApiKeys(); }
  public findApiKeyById(id: string) { return this.baseTx.findApiKeyById(id); }
  public findApiKeyByHash(keyHash: string) { return this.baseTx.findApiKeyByHash(keyHash); }
  public updateApiKey(id: string, patch: Parameters<StorageTx['updateApiKey']>[1]) { return this.baseTx.updateApiKey(id, patch); }
  public listActiveModels() { return this.baseTx.listActiveModels(); }
  public listAllModels() { return this.baseTx.listAllModels(); }
  public findModelByCode(code: string) { return this.baseTx.findModelByCode(code); }
  public findModelById(id: string) { return this.baseTx.findModelById(id); }
  public findActivePricingByModelId(modelId: string) { return this.baseTx.findActivePricingByModelId(modelId); }
  public createModelWithPricing(input: Parameters<StorageTx['createModelWithPricing']>[0]) { return this.baseTx.createModelWithPricing(input); }
  public updateModel(id: string, patch: Parameters<StorageTx['updateModel']>[1]) { return this.baseTx.updateModel(id, patch); }
  public upsertModelPricing(modelId: string, pricing: Parameters<StorageTx['upsertModelPricing']>[1]) { return this.baseTx.upsertModelPricing(modelId, pricing); }
  public listProviders() { return this.baseTx.listProviders(); }
  public findProviderById(id: string) { return this.baseTx.findProviderById(id); }
  public findProviderByCode(code: string) { return this.baseTx.findProviderByCode(code); }
  public upsertProvider(input: Parameters<StorageTx['upsertProvider']>[0]) { return this.baseTx.upsertProvider(input); }
  public updateProvider(id: string, patch: Parameters<StorageTx['updateProvider']>[1]) { return this.baseTx.updateProvider(id, patch); }
  public listProviderModels(providerId?: string) { return this.baseTx.listProviderModels(providerId); }
  public upsertProviderModel(input: Parameters<StorageTx['upsertProviderModel']>[0]) { return this.baseTx.upsertProviderModel(input); }
  public createWalletWithAccounts(userId: string, currency: CurrencyUnit) { return this.baseTx.createWalletWithAccounts(userId, currency); }
  public findWalletByUserId(userId: string, currency: CurrencyUnit) { return this.baseTx.findWalletByUserId(userId, currency); }
  public lockWalletById(walletId: string) { return this.baseTx.lockWalletById(walletId); }
  public updateWalletBalances(walletId: string, patch: Parameters<StorageTx['updateWalletBalances']>[1]) { return this.baseTx.updateWalletBalances(walletId, patch); }
  public updateWalletSpendCap(walletId: string, monthlySpendCapMinor: bigint | null) { return this.baseTx.updateWalletSpendCap(walletId, monthlySpendCapMinor); }
  public findOrCreateLedgerAccount(input: Parameters<StorageTx['findOrCreateLedgerAccount']>[0]) { return this.baseTx.findOrCreateLedgerAccount(input); }
  public findLedgerTransactionByIdempotencyKey(idempotencyKey: string) { return this.baseTx.findLedgerTransactionByIdempotencyKey(idempotencyKey); }
  public createLedgerTransactionWithEntries(txData: Omit<LedgerTransactionEntity, 'id' | 'createdAt'>, entries: Array<Omit<LedgerEntryEntity, 'id' | 'transactionId' | 'createdAt'>>) { return this.baseTx.createLedgerTransactionWithEntries(txData, entries); }
  public listLedgerTransactionsByWallet(walletId: string, limit: number) { return this.baseTx.listLedgerTransactionsByWallet(walletId, limit); }
  public listAllLedgerTransactions() { return this.baseTx.listAllLedgerTransactions(); }
  public listAllWallets() { return this.baseTx.listAllWallets(); }
  public listAllLedgerAccounts() { return this.baseTx.listAllLedgerAccounts(); }
  public createRequestRecord(input: Omit<RequestRecordEntity, 'id' | 'createdAt' | 'updatedAt'>) { return this.baseTx.createRequestRecord(input); }
  public findRequestRecordById(id: string) { return this.baseTx.findRequestRecordById(id); }
  public findRequestRecordByIdempotencyKey(idempotencyKey: string) { return this.baseTx.findRequestRecordByIdempotencyKey(idempotencyKey); }
  public updateRequestRecord(id: string, patch: Parameters<StorageTx['updateRequestRecord']>[1]) { return this.baseTx.updateRequestRecord(id, patch); }
  public listUnresolvedRequests() { return this.baseTx.listUnresolvedRequests(); }
  public createUsageRecord(input: Omit<UsageRecordEntity, 'id' | 'createdAt'>) { return this.baseTx.createUsageRecord(input); }
  public listUsageRecordsByUser(userId: string, limit: number) { return this.baseTx.listUsageRecordsByUser(userId, limit); }
  public findIdempotencyRecord(key: string) { return this.baseTx.findIdempotencyRecord(key); }
  public createIdempotencyRecord(input: Omit<IdempotencyRecordEntity, 'id' | 'createdAt' | 'updatedAt'>) { return this.baseTx.createIdempotencyRecord(input); }
  public updateIdempotencyRecord(key: string, patch: Parameters<StorageTx['updateIdempotencyRecord']>[1]) { return this.baseTx.updateIdempotencyRecord(key, patch); }
  public createAuditLog(input: Omit<AuditLogEntity, 'id' | 'createdAt'>) { return this.baseTx.createAuditLog(input); }
  public listAuditLogs(limit: number) { return this.baseTx.listAuditLogs(limit); }
  public listVoiceTierPolicies() { return this.baseTx.listVoiceTierPolicies(); }
  public findVoiceTierPolicy(tierCode: SubscriptionTierCode) { return this.baseTx.findVoiceTierPolicy(tierCode); }
  public updateVoiceTierPolicy(tierCode: SubscriptionTierCode, patch: Parameters<StorageTx['updateVoiceTierPolicy']>[1]) { return this.baseTx.updateVoiceTierPolicy(tierCode, patch); }
  public listVoiceModels() { return this.baseTx.listVoiceModels(); }
  public findVoiceModelByCode(code: string) { return this.baseTx.findVoiceModelByCode(code); }
  public findUserSubscription(userId: string) { return this.baseTx.findUserSubscription(userId); }
  public upsertUserSubscription(input: Parameters<StorageTx['upsertUserSubscription']>[0]) { return this.baseTx.upsertUserSubscription(input); }
  public createVoiceUsageRecord(input: Parameters<StorageTx['createVoiceUsageRecord']>[0]) { return this.baseTx.createVoiceUsageRecord(input); }
  public findVoiceUsageRecordById(id: string) { return this.baseTx.findVoiceUsageRecordById(id); }
  public findVoiceUsageRecordByIdempotencyKey(idempotencyKey: string) { return this.baseTx.findVoiceUsageRecordByIdempotencyKey(idempotencyKey); }
  public updateVoiceUsageRecord(id: string, patch: Parameters<StorageTx['updateVoiceUsageRecord']>[1]) { return this.baseTx.updateVoiceUsageRecord(id, patch); }
  public listVoiceUsageRecordsByUser(userId: string, limit?: number) { return this.baseTx.listVoiceUsageRecordsByUser(userId, limit); }
  public listMediaTierPolicies() { return this.baseTx.listMediaTierPolicies(); }
  public findMediaTierPolicy(tierCode: SubscriptionTierCode) { return this.baseTx.findMediaTierPolicy(tierCode); }
  public updateMediaTierPolicy(tierCode: SubscriptionTierCode, patch: Parameters<StorageTx['updateMediaTierPolicy']>[1]) { return this.baseTx.updateMediaTierPolicy(tierCode, patch); }
  public createMediaGenerationRecord(input: Parameters<StorageTx['createMediaGenerationRecord']>[0]) { return this.baseTx.createMediaGenerationRecord(input); }
  public findMediaGenerationById(id: string) { return this.baseTx.findMediaGenerationById(id); }
  public findMediaGenerationByReservationKey(key: string) { return this.baseTx.findMediaGenerationByReservationKey(key); }
  public updateMediaGenerationRecord(id: string, patch: Parameters<StorageTx['updateMediaGenerationRecord']>[1]) { return this.baseTx.updateMediaGenerationRecord(id, patch); }
  public listMediaGenerationsByUser(userId: string, mediaType?: MediaGenerationType, limit?: number) { return this.baseTx.listMediaGenerationsByUser(userId, mediaType, limit); }
  public listPendingReconciliationMediaGenerations(limit?: number) { return this.baseTx.listPendingReconciliationMediaGenerations(limit); }
  public createSubscriptionEntitlementSnapshot(input: Parameters<StorageTx['createSubscriptionEntitlementSnapshot']>[0]) { return this.baseTx.createSubscriptionEntitlementSnapshot(input); }
  public listSubscriptionEntitlementSnapshotsByUser(userId: string, limit?: number) { return this.baseTx.listSubscriptionEntitlementSnapshotsByUser(userId, limit); }
  public listCodeStudioTierPolicies() { return this.baseTx.listCodeStudioTierPolicies(); }
  public findCodeStudioTierPolicy(tierCode: SubscriptionTierCode) { return this.baseTx.findCodeStudioTierPolicy(tierCode); }
  public updateCodeStudioTierPolicy(tierCode: SubscriptionTierCode, patch: Parameters<StorageTx['updateCodeStudioTierPolicy']>[1]) { return this.baseTx.updateCodeStudioTierPolicy(tierCode, patch); }
  public createCodeStudioWorkspace(input: Parameters<StorageTx['createCodeStudioWorkspace']>[0]) { return this.baseTx.createCodeStudioWorkspace(input); }
  public findCodeStudioWorkspaceById(id: string) { return this.baseTx.findCodeStudioWorkspaceById(id); }
  public listCodeStudioWorkspacesByUser(userId: string) { return this.baseTx.listCodeStudioWorkspacesByUser(userId); }
  public updateCodeStudioWorkspace(id: string, patch: Parameters<StorageTx['updateCodeStudioWorkspace']>[1]) { return this.baseTx.updateCodeStudioWorkspace(id, patch); }
  public deleteCodeStudioWorkspace(id: string) { return this.baseTx.deleteCodeStudioWorkspace(id); }
  public createCodeStudioRunRecord(input: Parameters<StorageTx['createCodeStudioRunRecord']>[0]) { return this.baseTx.createCodeStudioRunRecord(input); }
  public listCodeStudioRunsByUser(userId: string, since?: Date, limit?: number) { return this.baseTx.listCodeStudioRunsByUser(userId, since, limit); }
  public listCodeStudioRunsByWorkspace(workspaceId: string, limit?: number) { return this.baseTx.listCodeStudioRunsByWorkspace(workspaceId, limit); }
  public listMarketingTierPolicies() { return this.baseTx.listMarketingTierPolicies(); }
  public findMarketingTierPolicy(tierCode: SubscriptionTierCode) { return this.baseTx.findMarketingTierPolicy(tierCode); }
  public updateMarketingTierPolicy(tierCode: SubscriptionTierCode, patch: Parameters<StorageTx['updateMarketingTierPolicy']>[1]) { return this.baseTx.updateMarketingTierPolicy(tierCode, patch); }
  public findUserWatermarkPreference(userId: string) { return this.baseTx.findUserWatermarkPreference(userId); }
  public upsertUserWatermarkPreference(userId: string, patch: Parameters<StorageTx['upsertUserWatermarkPreference']>[1]) { return this.baseTx.upsertUserWatermarkPreference(userId, patch); }
  public createMarketingCampaign(input: Parameters<StorageTx['createMarketingCampaign']>[0]) { return this.baseTx.createMarketingCampaign(input); }
  public findMarketingCampaignById(id: string) { return this.baseTx.findMarketingCampaignById(id); }
  public listMarketingCampaignsByUser(userId: string, limit?: number) { return this.baseTx.listMarketingCampaignsByUser(userId, limit); }
  public updateMarketingCampaign(id: string, patch: Parameters<StorageTx['updateMarketingCampaign']>[1]) { return this.baseTx.updateMarketingCampaign(id, patch); }
  public deleteMarketingCampaign(id: string) { return this.baseTx.deleteMarketingCampaign(id); }
  public createMarketingAsset(input: Parameters<StorageTx['createMarketingAsset']>[0]) { return this.baseTx.createMarketingAsset(input); }
  public findMarketingAssetById(id: string) { return this.baseTx.findMarketingAssetById(id); }
  public listMarketingAssetsByCampaign(campaignId: string) { return this.baseTx.listMarketingAssetsByCampaign(campaignId); }
  public listMarketingAssetsByUser(userId: string, limit?: number) { return this.baseTx.listMarketingAssetsByUser(userId, limit); }
  public updateMarketingAsset(id: string, patch: Parameters<StorageTx['updateMarketingAsset']>[1]) { return this.baseTx.updateMarketingAsset(id, patch); }
  public listAllRequests(limit?: number) { return this.baseTx.listAllRequests(limit); }
  public listAllUsageRecords(limit?: number) { return this.baseTx.listAllUsageRecords(limit); }
  public listAllUserSubscriptions() { return this.baseTx.listAllUserSubscriptions(); }
  public listAllVoiceUsageRecords(limit?: number) { return this.baseTx.listAllVoiceUsageRecords(limit); }
  public listAllMediaGenerations(limit?: number) { return this.baseTx.listAllMediaGenerations(limit); }
  public listAllMarketingCampaigns(limit?: number) { return this.baseTx.listAllMarketingCampaigns(limit); }
  public listAllMarketingAssets(limit?: number) { return this.baseTx.listAllMarketingAssets(limit); }
  public listSubscriptionPlanConfigs() { return this.baseTx.listSubscriptionPlanConfigs(); }
  public findSubscriptionPlanConfig(tierCode: SubscriptionTierCode) { return this.baseTx.findSubscriptionPlanConfig(tierCode); }
  public updateSubscriptionPlanConfig(tierCode: SubscriptionTierCode, patch: Parameters<StorageTx['updateSubscriptionPlanConfig']>[1]) { return this.baseTx.updateSubscriptionPlanConfig(tierCode, patch); }
  public findRoutingPolicy(code: string) { return this.baseTx.findRoutingPolicy(code); }
  public upsertRoutingPolicy(input: Parameters<StorageTx['upsertRoutingPolicy']>[0]) { return this.baseTx.upsertRoutingPolicy(input); }
  public listSystemConfigs() { return this.baseTx.listSystemConfigs(); }
  public findSystemConfig(key: string) { return this.baseTx.findSystemConfig(key); }
  public upsertSystemConfig(input: Parameters<StorageTx['upsertSystemConfig']>[0]) { return this.baseTx.upsertSystemConfig(input); }
  public listModelRoutes(filter?: Parameters<StorageTx['listModelRoutes']>[0]) { return this.baseTx.listModelRoutes(filter); }
  public listRoutesByModelId(modelId: string) { return this.baseTx.listRoutesByModelId(modelId); }
  public upsertModelRoute(input: Parameters<StorageTx['upsertModelRoute']>[0]) { return this.baseTx.upsertModelRoute(input); }
  public updateModelRoute(id: string, patch: Parameters<StorageTx['updateModelRoute']>[1]) { return this.baseTx.updateModelRoute(id, patch); }
  public createRequestAttempt(input: Parameters<StorageTx['createRequestAttempt']>[0]) { return this.baseTx.createRequestAttempt(input); }
  public updateRequestAttempt(id: string, patch: Parameters<StorageTx['updateRequestAttempt']>[1]) { return this.baseTx.updateRequestAttempt(id, patch); }
  public listRequestAttemptsByRequestId(requestRecordId: string) { return this.baseTx.listRequestAttemptsByRequestId(requestRecordId); }
  public listStaleRequests(params: Parameters<StorageTx['listStaleRequests']>[0]) { return this.baseTx.listStaleRequests(params); }
}
