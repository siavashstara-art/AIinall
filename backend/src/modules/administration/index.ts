import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuditLogService } from '../audit-logs/service.js';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type {
  DataStore,
  SubscriptionTierCode,
} from '../database/types.js';
import type { LedgerService } from '../ledger/service.js';
import { FinancialReconciliationService } from '../routing/reconciliation.js';
import type { AdminControlCenterService } from './service.js';

const bigintMinorSchema = z
  .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
  .transform((v) => BigInt(v));

const positiveBigintMinorSchema = z
  .union([z.string().regex(/^[1-9]\d*$/), z.number().int().positive()])
  .transform((v) => BigInt(v));

const tierCodeSchema = z.enum(['FREE', 'BASIC_GO', 'PLUS', 'PRO']);

const reconcileBodySchema = z.discriminatedUnion('resolution', [
  z.object({
    resolution: z.literal('SETTLE'),
    actualCostMinor: bigintMinorSchema,
    notes: z.string().min(4).max(500),
    idempotencyKey: z.string().min(8).max(128),
  }),
  z.object({
    resolution: z.literal('RELEASE'),
    notes: z.string().min(4).max(500),
    idempotencyKey: z.string().min(8).max(128),
  }),
]);

const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().min(3).max(500).optional(),
  restrictions: z.record(z.string(), z.unknown()).nullable().optional(),
});

const replaceUserRolesSchema = z.object({
  roles: z.array(z.string().min(2).max(64)).min(1).max(10),
});

const updateSubscriptionPlanSchema = z.object({
  displayName: z.string().min(2).max(100).optional(),
  description: z.string().min(2).max(500).optional(),
  priceIrrMinor: bigintMinorSchema.optional(),
  priceUsdCents: z.number().int().nonnegative().max(10_000_000).optional(),
  durationDays: z.number().int().min(1).max(3650).optional(),
  chatDailyLimit: z.number().int().min(0).max(1_000_000).optional(),
  apiRpmLimit: z.number().int().min(0).max(100_000).optional(),
  marketingEnabled: z.boolean().optional(),
  codeStudioEnabled: z.boolean().optional(),
  allowedModelCodes: z.array(z.string().min(1).max(100)).max(100).optional(),
  features: z.array(z.string().min(1).max(200)).max(50).optional(),
  effectiveFrom: z.string().datetime().optional(),
  isActive: z.boolean().optional(),
});

const createModelSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9][a-z0-9._-]{1,99}$/i, 'Model code must be alphanumeric with . _ -'),
  displayName: z.string().min(2).max(120),
  routingProfile: z.enum(['ECONOMY', 'BALANCED', 'QUALITY']),
  contextWindow: z.number().int().min(1024).max(10_000_000),
  supportsVision: z.boolean().default(false),
  supportsStreaming: z.boolean().default(true),
  isActive: z.boolean().default(true),
  hubCategory: z.enum([
    'CHAT_REASONING',
    'IMAGE_GENERATION',
    'VIDEO_GENERATION',
    'MUSIC_AUDIO',
    'CODE_STUDIO',
    'SPECIALIZED',
  ]),
  providerName: z.string().min(2).max(100),
  capabilities: z.array(z.string().min(1).max(120)).max(30).optional(),
  limitations: z.array(z.string().min(1).max(200)).max(30).optional(),
  pointsCost: z.number().int().min(0).max(10000).default(1),
  termsOfUse: z.string().max(1000).optional(),
  inputPricePer1MMinor: bigintMinorSchema,
  outputPricePer1MMinor: bigintMinorSchema,
  overheadPerReqMinor: bigintMinorSchema.default(0n),
});

const updateModelSchema = z.object({
  displayName: z.string().min(2).max(120).optional(),
  routingProfile: z.enum(['ECONOMY', 'BALANCED', 'QUALITY']).optional(),
  contextWindow: z.number().int().min(1024).max(10_000_000).optional(),
  supportsVision: z.boolean().optional(),
  supportsStreaming: z.boolean().optional(),
  isActive: z.boolean().optional(),
  hubCategory: z
    .enum([
      'CHAT_REASONING',
      'IMAGE_GENERATION',
      'VIDEO_GENERATION',
      'MUSIC_AUDIO',
      'CODE_STUDIO',
      'SPECIALIZED',
    ])
    .optional(),
  providerName: z.string().min(2).max(100).optional(),
  capabilities: z.array(z.string().min(1).max(120)).max(30).optional(),
  limitations: z.array(z.string().min(1).max(200)).max(30).optional(),
  pointsCost: z.number().int().min(0).max(10000).optional(),
  termsOfUse: z.string().max(1000).optional(),
  pricing: z
    .object({
      inputPricePer1MMinor: bigintMinorSchema,
      outputPricePer1MMinor: bigintMinorSchema,
      overheadPerReqMinor: bigintMinorSchema,
    })
    .optional(),
});

const upsertProviderSchema = z
  .object({
    code: z
      .string()
      .min(2)
      .max(64)
      .regex(/^[a-z0-9][a-z0-9_-]{1,63}$/i),
    displayName: z.string().min(2).max(120),
    baseUrl: z.string().url().max(300).nullable().default(null),
    isEnabled: z.boolean().default(false),
  })
  .strict(); // Rejects unknown secret/apiKey fields explicitly

const updateProviderSchema = z
  .object({
    displayName: z.string().min(2).max(120).optional(),
    baseUrl: z.string().url().max(300).nullable().optional(),
    isEnabled: z.boolean().optional(),
  })
  .strict();

const upsertProviderModelSchema = z.object({
  modelCode: z.string().min(2).max(100),
  upstreamModelId: z.string().min(2).max(150),
  priority: z.number().int().min(1).max(1000).default(100),
  isEnabled: z.boolean().default(true),
});

const updateModelRouteApprovalSchema = z.object({
  providerCode: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9._-]{1,63}$/i),
  upstreamModelId: z.string().min(2).max(150),
  enabled: z.boolean().optional(),
  executable: z.boolean().optional(),
  visibleToCustomers: z.boolean().optional(),
  commerciallyApproved: z.boolean().optional(),
  priority: z.number().int().min(1).max(1000).optional(),
});

const updateRoutingPolicySchema = z.object({
  strategy: z.enum(['COST_AWARE', 'QUALITY_AWARE', 'AVAILABILITY_AWARE', 'CAPABILITY_BASED']),
  primaryModelCode: z.string().min(2).max(100),
  fallbackModelCodes: z.array(z.string().min(2).max(100)).max(10),
  providerPriority: z.array(z.string().min(2).max(64)).max(20),
  timeoutMs: z.number().int().min(1000).max(120_000),
  maxRetries: z.number().int().min(0).max(5),
  circuitBreakerThreshold: z.number().int().min(1).max(50),
  allowCrossProviderFallback: z.boolean(),
});

const compensatingAdjustmentSchema = z.object({
  userId: z.string().min(4).max(100),
  direction: z.enum(['CREDIT_USER', 'DEBIT_USER']),
  amountMinor: positiveBigintMinorSchema,
  idempotencyKey: z.string().min(8).max(128),
  referenceId: z.string().min(3).max(128),
  reason: z.string().min(5).max(500),
});

const updateMarketingPolicySchema = z.object({
  includedCampaigns: z.number().int().min(0).max(10000).optional(),
  includedReels: z.number().int().min(0).max(10000).optional(),
  includedStories: z.number().int().min(0).max(10000).optional(),
  includedImages: z.number().int().min(0).max(10000).optional(),
  includedVideoAds: z.number().int().min(0).max(10000).optional(),
  includedVideoMinutes: z.number().int().min(0).max(10000).optional(),
  maxSingleVideoDurationSec: z.number().int().min(5).max(600).optional(),
  allowPaidOverage: z.boolean().optional(),
  pointsPerImage: z.number().int().min(0).max(1000).optional(),
  pointsPerStory: z.number().int().min(0).max(1000).optional(),
  pointsPerReel: z.number().int().min(0).max(1000).optional(),
  pointsPerVideoMinute: z.number().int().min(0).max(1000).optional(),
  pricePerPointMinor: bigintMinorSchema.optional(),
  watermarkRemovalAllowed: z.boolean().optional(),
});

const updateSystemConfigSchema = z.object({
  value: z.unknown(),
  category: z
    .enum([
      'BRANDING',
      'LOCALIZATION',
      'FEATURE_FLAGS',
      'SUBSCRIPTIONS',
      'PRICING',
      'ROUTING',
      'MAINTENANCE',
      'NOTIFICATIONS',
      'OPERATIONS',
      'SECURITY',
    ])
    .optional(),
  description: z.string().min(2).max(500).optional(),
  isSensitive: z.boolean().optional(),
});

export function registerAdministrationRoutes(
  app: FastifyInstance,
  deps: {
    store: DataStore;
    ledger: LedgerService;
    audit: AuditLogService;
    adminService: AdminControlCenterService;
    authService: AuthenticationService;
    authzService: AuthorizationService;
  },
): void {
  const { store, ledger, adminService, authService, authzService } = deps;

  const buildMeta = (req: {
    auth?: { userId: string };
    correlationId: string;
    ip: string;
    headers: Record<string, string | string[] | undefined>;
  }) => ({
    actorUserId: req.auth!.userId,
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  });

  // 1. Admin access & effective RBAC capabilities for current authenticated user
  app.get(
    '/api/v1/admin/access',
    {
      preHandler: [authService.authenticate],
    },
    async (req) => {
      return adminService.getAdminAccess(req.auth!);
    },
  );

  // 2. Centralized Admin Dashboard Overview
  app.get(
    '/api/v1/admin/dashboard',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_DASHBOARD_READ),
      ],
    },
    async () => {
      return adminService.getDashboard();
    },
  );

  // 3. Operational Alerts (strictly derived from real backend state)
  app.get(
    '/api/v1/admin/alerts',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_ALERTS_READ),
      ],
    },
    async () => {
      return adminService.listOperationalAlerts();
    },
  );

  // 4. Audit Logs (searchable, filterable, paginated; preserves backward-compatible shape)
  app.get(
    '/api/v1/admin/audit-logs',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_AUDIT_READ),
      ],
    },
    async (req) => {
      const q = req.query as {
        limit?: string;
        action?: string;
        outcome?: 'SUCCESS' | 'FAILURE' | 'DENIED';
        resourceType?: string;
        actorUserId?: string;
        search?: string;
        page?: string;
        pageSize?: string;
      };
      const limit = q.limit ? Number.parseInt(q.limit, 10) : 200;
      const page = q.page ? Number.parseInt(q.page, 10) : 1;
      const pageSize = q.pageSize ? Number.parseInt(q.pageSize, 10) : Number.isFinite(limit) ? limit : 50;
      return adminService.listAuditLogs({
        limit: Number.isFinite(limit) ? limit : 200,
        action: q.action,
        outcome: q.outcome,
        resourceType: q.resourceType,
        actorUserId: q.actorUserId,
        search: q.search,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 50,
      });
    },
  );

  // 5. Users Management (search, filter, paginate, detail, suspend/reactivate, role assignment)
  app.get(
    '/api/v1/admin/users',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_USERS_READ),
      ],
    },
    async (req) => {
      const q = req.query as {
        search?: string;
        status?: 'active' | 'suspended' | 'all';
        role?: string;
        tier?: SubscriptionTierCode;
        page?: string;
        pageSize?: string;
      };
      const page = q.page ? Number.parseInt(q.page, 10) : 1;
      const pageSize = q.pageSize ? Number.parseInt(q.pageSize, 10) : 50;
      return adminService.listUsers({
        search: q.search,
        status: q.status,
        role: q.role,
        tier: q.tier,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 50,
      });
    },
  );

  app.get(
    '/api/v1/admin/users/:id',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_USERS_READ),
      ],
    },
    async (req) => {
      const { id } = req.params as { id: string };
      return adminService.getUserDetail(id);
    },
  );

  app.patch(
    '/api/v1/admin/users/:id/status',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_USERS_MANAGE),
      ],
    },
    async (req) => {
      const { id } = req.params as { id: string };
      const parsed = updateUserStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid user status payload.', {
          issues: parsed.error.issues,
        });
      }
      return adminService.updateUserStatus(id, parsed.data, buildMeta(req));
    },
  );

  app.put(
    '/api/v1/admin/users/:id/roles',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_ROLES_MANAGE),
      ],
    },
    async (req) => {
      const { id } = req.params as { id: string };
      const parsed = replaceUserRolesSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid roles payload.', {
          issues: parsed.error.issues,
        });
      }
      return adminService.replaceUserRoles(id, parsed.data.roles, buildMeta(req));
    },
  );

  // 6. RBAC Roles & Permission Matrix
  app.get(
    '/api/v1/admin/roles',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_USERS_READ),
      ],
    },
    async () => {
      return adminService.listRolesMatrix();
    },
  );

  // 7. Subscription Plans Management
  app.get(
    '/api/v1/admin/subscriptions/plans',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_SUBSCRIPTIONS_READ),
      ],
    },
    async () => {
      return adminService.listSubscriptionPlans();
    },
  );

  app.patch(
    '/api/v1/admin/subscriptions/plans/:tierCode',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_SUBSCRIPTIONS_MANAGE),
      ],
    },
    async (req) => {
      const params = req.params as { tierCode: string };
      const tierParsed = tierCodeSchema.safeParse(params.tierCode);
      if (!tierParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subscription tier code.');
      }
      const parsed = updateSubscriptionPlanSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subscription plan payload.', {
          issues: parsed.error.issues,
        });
      }
      const { effectiveFrom, ...rest } = parsed.data;
      return adminService.updateSubscriptionPlan(
        tierParsed.data,
        {
          ...rest,
          ...(effectiveFrom ? { effectiveFrom: new Date(effectiveFrom) } : {}),
        },
        buildMeta(req),
      );
    },
  );

  // 8. AI Models Hub Catalog Administration
  app.get(
    '/api/v1/admin/models',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_MODELS_READ),
      ],
    },
    async () => {
      return adminService.listModels();
    },
  );

  app.post(
    '/api/v1/admin/models',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.MODELS_MANAGE),
      ],
    },
    async (req, reply) => {
      const parsed = createModelSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid model catalog payload.', {
          issues: parsed.error.issues,
        });
      }
      const res = await adminService.createModel(parsed.data, buildMeta(req));
      return reply.status(201).send(res);
    },
  );

  app.patch(
    '/api/v1/admin/models/:id',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.MODELS_MANAGE),
      ],
    },
    async (req) => {
      const { id } = req.params as { id: string };
      const parsed = updateModelSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid model update payload.', {
          issues: parsed.error.issues,
        });
      }
      return adminService.updateModel(id, parsed.data, buildMeta(req));
    },
  );

  // 9. Provider Management & Model Mappings
  app.get(
    '/api/v1/admin/providers',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_READ),
      ],
    },
    async () => {
      return adminService.listProviders();
    },
  );

  app.post(
    '/api/v1/admin/providers',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE),
      ],
    },
    async (req, reply) => {
      const parsed = upsertProviderSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid provider payload. Note: provider API secrets are rejected here and must be configured via server environment variables.',
          { issues: parsed.error.issues },
        );
      }
      const res = await adminService.upsertProvider(parsed.data, buildMeta(req));
      return reply.status(201).send(res);
    },
  );

  app.patch(
    '/api/v1/admin/providers/:id',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE),
      ],
    },
    async (req) => {
      const { id } = req.params as { id: string };
      const parsed = updateProviderSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid provider update payload.', {
          issues: parsed.error.issues,
        });
      }
      return adminService.updateProvider(id, parsed.data, buildMeta(req));
    },
  );

  app.put(
    '/api/v1/admin/providers/:id/models',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE),
      ],
    },
    async (req) => {
      const { id } = req.params as { id: string };
      const parsed = upsertProviderModelSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid provider model mapping payload.', {
          issues: parsed.error.issues,
        });
      }
      return adminService.upsertProviderModelMapping(id, parsed.data, buildMeta(req));
    },
  );

  app.patch(
    '/api/v1/admin/models/:modelId/routes/approval',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE),
      ],
    },
    async (req) => {
      const { modelId } = req.params as { modelId: string };
      const parsed = updateModelRouteApprovalSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid model route approval payload.', {
          issues: parsed.error.issues,
        });
      }
      return adminService.updateModelRouteApproval(modelId, parsed.data, buildMeta(req));
    },
  );

  // 10. Routing Policy Administration (persisted & consumed by RoutingOrchestratorService)
  app.get(
    '/api/v1/admin/routing/policy',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_ROUTING_READ),
      ],
    },
    async () => {
      return adminService.getRoutingPolicy();
    },
  );

  app.patch(
    '/api/v1/admin/routing/policy',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_ROUTING_MANAGE),
      ],
    },
    async (req) => {
      const parsed = updateRoutingPolicySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid routing policy payload.', {
          issues: parsed.error.issues,
        });
      }
      return adminService.updateRoutingPolicy(parsed.data, buildMeta(req));
    },
  );

  // 11. Finance, Double-Entry Ledger Summary, Transactions & Compensating Adjustments
  app.get(
    '/api/v1/admin/finance/summary',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_FINANCE_READ),
      ],
    },
    async () => {
      return adminService.getFinanceSummary();
    },
  );

  app.get(
    '/api/v1/admin/finance/transactions',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_FINANCE_READ),
      ],
    },
    async (req) => {
      const q = req.query as { transactionType?: string; page?: string; pageSize?: string };
      const page = q.page ? Number.parseInt(q.page, 10) : 1;
      const pageSize = q.pageSize ? Number.parseInt(q.pageSize, 10) : 25;
      return adminService.listFinanceTransactions({
        transactionType: q.transactionType,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 25,
      });
    },
  );

  app.post(
    '/api/v1/admin/finance/adjustments',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_FINANCE_ADJUST),
      ],
    },
    async (req, reply) => {
      const parsed = compensatingAdjustmentSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid compensating adjustment payload.', {
          issues: parsed.error.issues,
        });
      }
      const res = await adminService.createCompensatingAdjustment(parsed.data, buildMeta(req));
      return reply.status(res.replayed ? 200 : 201).send(res);
    },
  );

  // 12. Marketing Agent Administration
  app.get(
    '/api/v1/admin/marketing/overview',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_MARKETING_READ),
      ],
    },
    async () => {
      return adminService.getMarketingOverview();
    },
  );

  app.patch(
    '/api/v1/admin/marketing/policies/:tierCode',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_MARKETING_MANAGE),
      ],
    },
    async (req) => {
      const params = req.params as { tierCode: string };
      const tierParsed = tierCodeSchema.safeParse(params.tierCode);
      if (!tierParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid tier code.');
      }
      const parsed = updateMarketingPolicySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid marketing tier policy payload.', {
          issues: parsed.error.issues,
        });
      }
      return adminService.updateMarketingTierPolicy(tierParsed.data, parsed.data, buildMeta(req));
    },
  );

  // 13. System Configuration (sensitive values redacted; maintenance/security require SUPER_ADMIN)
  app.get(
    '/api/v1/admin/config',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_CONFIG_READ),
      ],
    },
    async () => {
      return adminService.listSystemConfigs();
    },
  );

  app.patch(
    '/api/v1/admin/config/:key',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_CONFIG_MANAGE),
      ],
    },
    async (req) => {
      const { key } = req.params as { key: string };
      const parsed = updateSystemConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid system configuration payload.', {
          issues: parsed.error.issues,
        });
      }
      return adminService.updateSystemConfig(key, parsed.data, req.auth!, buildMeta(req));
    },
  );

  // 14. Preserved Reconciliation Endpoints (backward-compatible)
  app.get(
    '/api/v1/admin/reconciliation',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_RECONCILE),
      ],
    },
    async () => {
      return ledger.generateReconciliationReport();
    },
  );

  app.get(
    '/api/v1/admin/reconciliation/deep',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_RECONCILE),
      ],
    },
    async () => {
      const reconService = new FinancialReconciliationService(store, ledger);
      return reconService.runDeepReconciliation();
    },
  );

  app.get(
    '/api/v1/admin/requests/unresolved',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_RECONCILE),
      ],
    },
    async () => {
      const unresolved = await store.listUnresolvedRequests();
      return {
        requests: unresolved.map((r) => ({
          id: r.id,
          userId: r.userId,
          walletId: r.walletId,
          state: r.state,
          reservedAmountMinor: r.reservedAmountMinor.toString(),
          currency: r.currency,
          errorCode: r.errorCode,
          errorMessage: r.errorMessage,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  );

  app.post(
    '/api/v1/admin/requests/:id/reconcile',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_RECONCILE),
      ],
    },
    async (req) => {
      const params = req.params as { id: string };
      const parsed = reconcileBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid reconciliation payload.', {
          issues: parsed.error.issues,
        });
      }

      const meta = buildMeta(req);

      if (parsed.data.resolution === 'SETTLE') {
        const res = await ledger.settleRequest(
          {
            requestRecordId: params.id,
            actualCostMinor: parsed.data.actualCostMinor,
            idempotencyKey: parsed.data.idempotencyKey,
            reason: `Admin reconciliation settlement: ${parsed.data.notes}`,
            reconciliationNotes: parsed.data.notes,
          },
          meta,
        );
        return {
          requestId: res.request.id,
          state: res.request.state,
          settledAmountMinor: res.request.settledAmountMinor?.toString() ?? null,
          releasedAmountMinor: res.request.releasedAmountMinor?.toString() ?? null,
          replayed: res.replayed,
        };
      }

      const res = await ledger.releaseReservation(
        {
          requestRecordId: params.id,
          idempotencyKey: parsed.data.idempotencyKey,
          reason: `Admin reconciliation release: ${parsed.data.notes}`,
          reconciliationNotes: parsed.data.notes,
        },
        meta,
      );
      return {
        requestId: res.request.id,
        state: res.request.state,
        releasedAmountMinor: res.request.releasedAmountMinor?.toString() ?? null,
        replayed: res.replayed,
      };
    },
  );
}
