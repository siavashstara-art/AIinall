import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import type { OpenRouterProviderConfig } from '../configuration/env.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type { DataStore } from '../database/types.js';
import type { ProviderRegistry } from './contracts.js';
import {
  OPENROUTER_PROVIDER_CODE,
  type OpenRouterProviderAdapter,
} from './openrouter-adapter.js';
import type {
  OpenRouterCatalogService,
  OpenRouterModelCapability,
  OpenRouterPricingStatus,
} from './openrouter-catalog.js';
import {
  compareRoutingPathsEconomics,
  evaluateAutoVsSpecificRouting,
} from './openrouter-economics.js';

const capabilityEnum = z.enum([
  'general_conversation',
  'advanced_reasoning',
  'coding',
  'translation',
  'persian_language_unverified',
  'image_understanding',
  'document_understanding',
  'image_generation',
]);

const pricingStatusEnum = z.enum(['VERIFIED', 'UNVERIFIED', 'DYNAMIC_AUTO']);

const listModelsQuerySchema = z.object({
  capability: capabilityEnum.optional(),
  outputModality: z.string().min(1).max(32).optional(),
  inputModality: z.string().min(1).max(32).optional(),
  pricingStatus: pricingStatusEnum.optional(),
  includeAutoRouter: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  q: z.string().max(120).optional(),
});

const refreshBodySchema = z.object({
  force: z.boolean().default(true),
  syncToRoutes: z.boolean().default(true),
  outputModalities: z.string().max(64).optional(),
  supportedParameters: z.string().max(64).optional(),
});

const optionalBigIntString = z
  .union([z.string().regex(/^\d+$/), z.null()])
  .optional()
  .transform((v) => (typeof v === 'string' ? BigInt(v) : null));

const compareEconomicsBodySchema = z.object({
  sampleInputTokens: z.number().int().min(1).max(10_000_000),
  sampleOutputTokens: z.number().int().min(0).max(10_000_000),
  customerChargeMinor: z.string().regex(/^\d+$/).transform((v) => BigInt(v)),
  allowNegativeMargin: z.boolean().optional(),
  requireZdr: z.boolean().optional(),
  candidates: z
    .array(
      z.object({
        path: z.enum(['DIRECT_PROVIDER_API', 'OPENROUTER_CREDITS', 'OPENROUTER_BYOK']),
        available: z.boolean(),
        inputCostPer1MMinor: optionalBigIntString,
        outputCostPer1MMinor: optionalBigIntString,
        byokRemainingFreeAllowanceMinor: optionalBigIntString,
        byokFeeBps: z.number().int().min(0).max(5000).nullable().optional(),
        fxOverheadBps: z.number().int().min(0).max(10000).nullable().optional(),
        operationalOverheadMinor: z
          .string()
          .regex(/^\d+$/)
          .optional()
          .transform((v) => (v ? BigInt(v) : 0n)),
        reliabilityScore: z.number().min(0).max(100).nullable().optional(),
        medianLatencyMs: z.number().min(0).nullable().optional(),
        dataPolicy: z.enum(['ZDR_ENFORCED', 'NO_DATA_COLLECTION', 'STANDARD']).optional(),
      }),
    )
    .min(1)
    .max(10),
});

const autoModeMetricSchema = z.object({
  sampleCount: z.number().int().min(0),
  avgCostMinor: optionalBigIntString,
  avgQualityScore: z.number().min(0).max(100).nullable(),
  avgLatencyMs: z.number().min(0).nullable(),
  reliabilityPct: z.number().min(0).max(100).nullable(),
  avgTotalTokens: z.number().min(0).nullable(),
  taskSuccessRatePct: z.number().min(0).max(100).nullable(),
});

const compareAutoBodySchema = z.object({
  specific: autoModeMetricSchema,
  auto: autoModeMetricSchema,
});

export function registerOpenRouterRoutes(
  app: FastifyInstance,
  deps: {
    store: DataStore;
    providers: ProviderRegistry;
    catalog: OpenRouterCatalogService;
    openRouterConfig: OpenRouterProviderConfig;
    authService: AuthenticationService;
    authzService: AuthorizationService;
  },
): void {
  const { store, providers, catalog, openRouterConfig, authService, authzService } = deps;

  // Non-secret status & policy posture (never returns API keys or BYOK secrets)
  app.get(
    '/api/v1/openrouter/status',
    {
      preHandler: [authService.authenticate],
    },
    async () => {
      const status = providers
        .getConfigStatuses()
        .find((s) => s.providerCode === OPENROUTER_PROVIDER_CODE) ?? null;
      const snapshot = catalog.getSnapshot();
      return {
        providerCode: OPENROUTER_PROVIDER_CODE,
        configured: status?.configured ?? false,
        ready: status?.ready ?? false,
        enabled: openRouterConfig.enabled,
        missingFields: status?.missingFields ?? ['OPENROUTER_API_KEY'],
        issues: status?.issues ?? [],
        policy: {
          autoRouterEnabled: openRouterConfig.autoRouterEnabled,
          zdrRequired: openRouterConfig.zdrRequired,
          dataCollection: openRouterConfig.dataCollection,
          providerOrder: openRouterConfig.providerOrder,
          allowedProviders: openRouterConfig.allowedProviders,
          ignoredProviders: openRouterConfig.ignoredProviders,
          byokEnabled: openRouterConfig.byokEnabled,
          byokMonthlyFreeUsdCents: openRouterConfig.byokMonthlyFreeUsdCents,
          byokFeeBps: openRouterConfig.byokFeeBps,
          byokNote:
            'BYOK inference is billed directly by the upstream provider; OpenRouter fee applies above the configured monthly free list-price allowance.',
        },
        catalog: {
          source: snapshot.source,
          fetchedAt: snapshot.fetchedAt,
          expiresAt: snapshot.expiresAt,
          modelCount: snapshot.modelCount,
          cacheStale: catalog.isCacheStale(),
        },
      };
    },
  );

  // Customer-facing discovered OpenRouter catalog with tier entitlement gating
  app.get(
    '/api/v1/openrouter/models',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.MODELS_READ),
      ],
    },
    async (req) => {
      const parsed = listModelsQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid OpenRouter catalog query.', {
          issues: parsed.error.issues,
        });
      }

      const sub = await store.findUserSubscription(req.auth!.userId);
      const tierCode = sub?.tierCode ?? 'FREE';
      const mediaPolicy = await store.findMediaTierPolicy(tierCode);
      const imageAllowedForTier = Boolean(mediaPolicy?.imageEnabled);

      const q = parsed.data;
      const models = catalog.listModels({
        capability: q.capability as OpenRouterModelCapability | undefined,
        outputModality: q.outputModality,
        inputModality: q.inputModality,
        pricingStatus: q.pricingStatus as OpenRouterPricingStatus | undefined,
        includeAutoRouter: q.includeAutoRouter ?? openRouterConfig.autoRouterEnabled,
        query: q.q,
      });

      const snapshot = catalog.getSnapshot();
      return {
        tierCode,
        imageGenerationEntitled: imageAllowedForTier,
        source: snapshot.source,
        fetchedAt: snapshot.fetchedAt,
        models: models.map((m) => {
          const isImageGen = m.outputModalities.some((mod) => mod.toLowerCase() === 'image');
          return {
            ...m,
            entitledForUser: isImageGen ? imageAllowedForTier : true,
            entitlementReason:
              isImageGen && !imageAllowedForTier
                ? 'IMAGE_GENERATION_REQUIRES_PAID_PLAN'
                : null,
          };
        }),
      };
    },
  );

  // Admin: refresh OpenRouter model catalog dynamically from official GET /models
  app.post(
    '/api/v1/openrouter/models/refresh',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE),
      ],
    },
    async (req) => {
      const parsed = refreshBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid OpenRouter refresh payload.', {
          issues: parsed.error.issues,
        });
      }

      const adapter = providers.getReadyAdapter(OPENROUTER_PROVIDER_CODE) as
        | OpenRouterProviderAdapter
        | undefined;
      if (!adapter || typeof adapter.discoverModels !== 'function') {
        throw new AppError(
          501,
          'PROVIDER_NOT_CONNECTED',
          'OpenRouter adapter is not configured or ready. Set OPENROUTER_API_KEY server-side to refresh live models.',
        );
      }

      const snapshot = await catalog.refreshFromAdapter(adapter, {
        force: parsed.data.force,
        outputModalities: parsed.data.outputModalities,
        supportedParameters: parsed.data.supportedParameters,
      });
      const syncSummary = parsed.data.syncToRoutes
        ? await catalog.syncRoutesToStore(store)
        : null;

      return {
        source: snapshot.source,
        fetchedAt: snapshot.fetchedAt,
        expiresAt: snapshot.expiresAt,
        modelCount: snapshot.modelCount,
        syncSummary,
      };
    },
  );

  // Admin: compare Direct API vs OpenRouter Credits vs OpenRouter BYOK (pure BigInt)
  app.post(
    '/api/v1/openrouter/economics/compare',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_ROUTING_READ),
      ],
    },
    async (req) => {
      const parsed = compareEconomicsBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid economics comparison payload.', {
          issues: parsed.error.issues,
        });
      }
      return compareRoutingPathsEconomics({
        currency: 'IRR_TOMAN',
        sampleInputTokens: parsed.data.sampleInputTokens,
        sampleOutputTokens: parsed.data.sampleOutputTokens,
        customerChargeMinor: parsed.data.customerChargeMinor,
        candidates: parsed.data.candidates,
        allowNegativeMargin: parsed.data.allowNegativeMargin,
        requireZdr: parsed.data.requireZdr ?? openRouterConfig.zdrRequired,
      });
    },
  );

  // Admin: evaluate AIinALL Smart Router specific model vs OpenRouter Auto Router
  app.post(
    '/api/v1/openrouter/routing/compare-auto',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_ROUTING_READ),
      ],
    },
    async (req) => {
      const parsed = compareAutoBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid auto-router comparison payload.', {
          issues: parsed.error.issues,
        });
      }
      return evaluateAutoVsSpecificRouting({
        specific: {
          mode: 'AIINALL_SMART_ROUTER_SPECIFIC',
          ...parsed.data.specific,
        },
        auto: {
          mode: 'OPENROUTER_AUTO_ROUTER',
          ...parsed.data.auto,
        },
        autoRouterPolicyEnabled: openRouterConfig.autoRouterEnabled,
      });
    },
  );
}
