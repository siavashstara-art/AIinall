import { Prisma, PrismaClient } from '@prisma/client';
import { AppError } from '../configuration/errors.js';
import {
  DEFAULT_CODE_STUDIO_TIER_POLICIES,
  DEFAULT_MEDIA_TIER_POLICIES,
  DEFAULT_MODEL_SEEDS,
  DEFAULT_ROLE_PERMISSIONS,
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
  MediaGenerationRecordEntity,
  MediaGenerationType,
  MediaTierPolicyEntity,
  ModelEntity,
  PricingVersionEntity,
  ProviderEntity,
  RequestRecordEntity,
  SessionEntity,
  StorageTx,
  SubscriptionEntitlementSnapshotEntity,
  SubscriptionTierCode,
  UsageRecordEntity,
  UserEntity,
  UserSubscriptionEntity,
  VoiceModelConfigEntity,
  VoiceTierPolicyEntity,
  VoiceUsageRecordEntity,
  WalletEntity,
} from './types.js';

type PrismaLike = PrismaClient | Prisma.TransactionClient;

function mapPrismaError(error: unknown): never {
  if (error instanceof AppError) throw error;
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      throw new AppError(409, 'CONFLICT', 'Unique constraint violation.');
    }
    if (error.code === 'P2025') {
      throw new AppError(404, 'NOT_FOUND', 'Requested record was not found.');
    }
  }
  throw new AppError(500, 'INTERNAL_ERROR', 'Database operation failed.');
}

function buildPrismaTx(client: PrismaLike): StorageTx {
  return {
    async findUserByEmail(email) {
      return client.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    },
    async findUserById(id) {
      return client.user.findUnique({ where: { id } });
    },
    async listUsers(limit) {
      return client.user.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
    },
    async createUser(input) {
      try {
        return await client.user.create({
          data: { ...input, email: input.email.trim().toLowerCase() },
        });
      } catch (err) {
        mapPrismaError(err);
      }
    },
    async updateUser(id, patch) {
      try {
        return await client.user.update({ where: { id }, data: patch });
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

    async createSession(input) {
      return client.session.create({ data: input });
    },
    async findSessionByTokenHash(tokenHash) {
      return client.session.findUnique({ where: { tokenHash } });
    },
    async revokeSession(id, revokedAt) {
      await client.session.update({ where: { id }, data: { revokedAt } });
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
    async listProviders() {
      return (await client.provider.findMany()) as ProviderEntity[];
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
    return this.prisma.$transaction(
      async (prismaTx) => fn(buildPrismaTx(prismaTx)),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  public async seedDefaults(): Promise<void> {
    await this.runTransaction(async (tx) => {
      for (const [roleCode, perms] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
        const role = await this.prisma.role.upsert({
          where: { code: roleCode },
          create: { code: roleCode, name: roleCode, description: `${roleCode} role` },
          update: {},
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
  public updateUser(id: string, patch: Partial<Pick<UserEntity, 'displayName' | 'locale' | 'isActive'>>) { return this.baseTx.updateUser(id, patch); }
  public assignRoleToUser(userId: string, roleCode: string) { return this.baseTx.assignRoleToUser(userId, roleCode); }
  public getUserRoleCodes(userId: string) { return this.baseTx.getUserRoleCodes(userId); }
  public getUserPermissionCodes(userId: string) { return this.baseTx.getUserPermissionCodes(userId); }
  public createSession(input: Omit<SessionEntity, 'id' | 'createdAt'>) { return this.baseTx.createSession(input); }
  public findSessionByTokenHash(tokenHash: string) { return this.baseTx.findSessionByTokenHash(tokenHash); }
  public revokeSession(id: string, revokedAt: Date) { return this.baseTx.revokeSession(id, revokedAt); }
  public createApiKey(input: Omit<ApiKeyEntity, 'id' | 'createdAt' | 'updatedAt'>) { return this.baseTx.createApiKey(input); }
  public listApiKeysByUser(userId: string) { return this.baseTx.listApiKeysByUser(userId); }
  public findApiKeyById(id: string) { return this.baseTx.findApiKeyById(id); }
  public findApiKeyByHash(keyHash: string) { return this.baseTx.findApiKeyByHash(keyHash); }
  public updateApiKey(id: string, patch: Parameters<StorageTx['updateApiKey']>[1]) { return this.baseTx.updateApiKey(id, patch); }
  public listActiveModels() { return this.baseTx.listActiveModels(); }
  public findModelByCode(code: string) { return this.baseTx.findModelByCode(code); }
  public findModelById(id: string) { return this.baseTx.findModelById(id); }
  public findActivePricingByModelId(modelId: string) { return this.baseTx.findActivePricingByModelId(modelId); }
  public listProviders() { return this.baseTx.listProviders(); }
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
}
