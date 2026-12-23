import crypto from 'node:crypto';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerAdministrationRoutes } from './modules/administration/index.js';
import { AdminControlCenterService } from './modules/administration/service.js';
import { ApiKeysService, registerApiKeysRoutes } from './modules/api-keys/index.js';
import { AuditLogService } from './modules/audit-logs/service.js';
import { registerAuthRoutes } from './modules/authentication/routes.js';
import { AuthenticationService } from './modules/authentication/service.js';
import { AuthorizationService } from './modules/authorization/service.js';
import { GitHubIntegrationClient } from './modules/code-studio/github.js';
import { registerCodeStudioRoutes } from './modules/code-studio/routes.js';
import { CodeStudioSandboxManager } from './modules/code-studio/sandbox.js';
import { CodeStudioService } from './modules/code-studio/service.js';
import { type AppConfig, loadConfig } from './modules/configuration/env.js';
import { isAppError } from './modules/configuration/errors.js';
import { createLoggerOptions } from './modules/configuration/logger.js';
import { InMemoryTransactionalStore } from './modules/database/memory-store.js';
import { PrismaDataStore } from './modules/database/prisma-store.js';
import type { DataStore } from './modules/database/types.js';
import { registerHealthRoutes } from './modules/health-checks/index.js';
import { LedgerService } from './modules/ledger/service.js';
import { registerMediaEntitlementRoutes } from './modules/media-entitlements/routes.js';
import { MediaEntitlementService } from './modules/media-entitlements/service.js';
import { ModelsService, registerModelsRoutes } from './modules/models/index.js';
import { ProviderRegistry } from './modules/providers/contracts.js';
import {
  GeminiProviderAdapter,
  getGeminiConfigStatus,
} from './modules/providers/gemini-adapter.js';
import {
  OpenAICompatibleProviderAdapter,
  getOpenAICompatibleConfigStatus,
} from './modules/providers/openai-compatible-adapter.js';
import {
  OpenRouterProviderAdapter,
  getOpenRouterConfigStatus,
} from './modules/providers/openrouter-adapter.js';
import { OpenRouterCatalogService } from './modules/providers/openrouter-catalog.js';
import { registerOpenRouterRoutes } from './modules/providers/openrouter-routes.js';
import {
  NabegheProviderAdapter,
  getNabegheConfigStatus,
} from './modules/providers/nabeghe-adapter.js';
import { registerIranianAiHubRoutes } from './modules/iranian-ai-hub/routes.js';
import { IranianMediaConnectorService } from './modules/iranian-ai-hub/media-connectors.js';
import { IranianAiHubService } from './modules/iranian-ai-hub/service.js';
import { AiBattleArenaService } from './modules/iranian-ai-hub/battle-arena.js';
import { registerAiBattleArenaRoutes } from './modules/iranian-ai-hub/battle-routes.js';
import { GpuBrokerageService } from './modules/iranian-ai-hub/gpu-brokerage.js';
import { registerGpuBrokerageRoutes } from './modules/iranian-ai-hub/gpu-brokerage-routes.js';
import { ConversationalAgentBuilderService } from './modules/iranian-ai-hub/agent-builder.js';
import { SponsoredAdsService } from './modules/iranian-ai-hub/sponsored-ads.js';
import { registerBuilderAndAdsRoutes } from './modules/iranian-ai-hub/builder-and-ads-routes.js';
import { GoldenAiScriptsService } from './modules/iranian-ai-hub/golden-scripts.js';
import { registerGoldenScriptsRoutes } from './modules/iranian-ai-hub/golden-scripts-routes.js';
import { registerTelegramRoutes } from './modules/telegram/routes.js';
import { TelegramBotService } from './modules/telegram/service.js';
import { registerStorageRoutes } from './modules/storage/routes.js';
import { UnifiedStorageService } from './modules/storage/service.js';
import { registerRoutingRoutes, RoutingOrchestratorService } from './modules/routing/index.js';
import { StaleRequestSweeper } from './modules/routing/sweeper.js';
import { registerUsageRoutes, UsageService } from './modules/usage/index.js';
import { registerUsersRoutes, UsersService } from './modules/users/index.js';
import { registerVoiceQuotaRoutes } from './modules/voice-quotas/routes.js';
import { VoiceQuotaService } from './modules/voice-quotas/service.js';
import { registerWalletRoutes, WalletService } from './modules/wallet/index.js';
import { registerSubscriptionRoutes } from './modules/subscriptions/routes.js';
import { SubscriptionService } from './modules/subscriptions/service.js';
import { ZarinpalPaymentAdapter } from './modules/subscriptions/zarinpal-adapter.js';
import { registerAdvisorRoutes } from './modules/advisor/routes.js';
import { SmartAdvisorService } from './modules/advisor/service.js';
import { registerEcosystemRoutes } from './modules/ecosystem/routes.js';
import { EcosystemService } from './modules/ecosystem/service.js';
import { registerCareerRoutes } from './modules/ecosystem/career-routes.js';
import { registerBusinessRoutes } from './modules/ecosystem/business-routes.js';
import { registerEducationRoutes } from './modules/ecosystem/education-routes.js';
import { registerAddictionRoutes } from './modules/ecosystem/addiction-routes.js';
import { registerImmigrationRoutes } from './modules/ecosystem/immigration-routes.js';
import { registerVisaRoutes } from './modules/ecosystem/visa-routes.js';
import { EngineeringCouncilService } from './modules/council/service.js';
import { registerCouncilRoutes } from './modules/council/routes.js';
import { CreativeCouncilService } from './modules/creative-council/service.js';
import { registerCreativeCouncilRoutes } from './modules/creative-council/routes.js';
import { ProMusicStudioService } from './modules/music-studio/service.js';
import { registerMusicStudioRoutes } from './modules/music-studio/routes.js';
import { AiMarketplaceService } from './modules/ai-marketplace/service.js';
import { registerAiMarketplaceRoutes } from './modules/ai-marketplace/routes.js';
import { VideoTranslationService } from './modules/video-translation/service.js';
import { registerVideoTranslationRoutes } from './modules/video-translation/routes.js';

export interface BackendContainer {
  app: FastifyInstance;
  config: AppConfig;
  store: DataStore;
  services: {
    audit: AuditLogService;
    auth: AuthenticationService;
    authz: AuthorizationService;
    users: UsersService;
    ledger: LedgerService;
    wallet: WalletService;
    models: ModelsService;
    providers: ProviderRegistry;
    routing: RoutingOrchestratorService;
    sweeper: StaleRequestSweeper;
    usage: UsageService;
    apiKeys: ApiKeysService;
    voiceQuotas: VoiceQuotaService;
    mediaEntitlements: MediaEntitlementService;
    codeStudio: CodeStudioService;
    admin: AdminControlCenterService;
    subscriptions: SubscriptionService;
    openrouterCatalog: OpenRouterCatalogService;
    iranianAiHub: IranianAiHubService;
    iranianMediaConnectors: IranianMediaConnectorService;
    telegram: TelegramBotService;
    storage: UnifiedStorageService;
    advisor: SmartAdvisorService;
    ecosystem: EcosystemService;
  };
}

export async function buildBackendApp(options?: {
  config?: AppConfig;
  store?: DataStore;
  seedDefaults?: boolean;
  codeStudioSandboxRoot?: string;
  githubClient?: GitHubIntegrationClient;
}): Promise<BackendContainer> {
  const config = options?.config ?? loadConfig();

  const store: DataStore =
    options?.store ??
    (config.storageDriver === 'memory'
      ? new InMemoryTransactionalStore()
      : new PrismaDataStore(config.databaseUrl));

  if (options?.seedDefaults !== false && store.driverName === 'memory') {
    await store.seedDefaults();
  }

  const app = Fastify({
    logger: createLoggerOptions(config),
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024, // 2 MiB ceiling to support Code Studio multi-file uploads safely
  });

  // Security headers (strict CSP for JSON API, HSTS, nosniff, referrer policy)
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-origin' },
  });

  // Strict CORS allowlist (never wildcard on authenticated routes)
  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (config.corsAllowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error('Origin not allowed by CORS policy.'), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key', 'Idempotency-Key', 'X-Correlation-Id'],
  });

  await app.register(cookie, {
    secret: config.sessionSecret,
  });

  await app.register(rateLimit, {
    max: config.rateLimitMaxPerMin,
    timeWindow: '1 minute',
    errorResponseBuilder: (req, context) => ({
      error: {
        code: 'RATE_LIMITED',
        message: `Rate limit exceeded. Retry after ${Math.ceil(context.ttl / 1000)} seconds.`,
        correlationId: req.correlationId,
      },
    }),
  });

  // Request correlation ID propagation
  app.addHook('onRequest', async (req, reply) => {
    const incomingId = req.headers['x-correlation-id'];
    const correlationId =
      typeof incomingId === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(incomingId)
        ? incomingId
        : crypto.randomUUID();
    req.correlationId = correlationId;
    reply.header('x-correlation-id', correlationId);
  });

  // Centralized safe error handler (never leaks stack traces or internal DB details)
  app.setErrorHandler((error, req, reply) => {
    const correlationId = req.correlationId ?? crypto.randomUUID();
    if (isAppError(error)) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          correlationId,
          ...(error.details ? { details: error.details } : {}),
        },
      });
    }

    const fastifyErr = error as { statusCode?: number; message?: string };
    if (fastifyErr.statusCode && fastifyErr.statusCode >= 400 && fastifyErr.statusCode < 500) {
      return reply.status(fastifyErr.statusCode).send({
        error: {
          code: fastifyErr.statusCode === 429 ? 'RATE_LIMITED' : 'VALIDATION_ERROR',
          message: fastifyErr.message ?? 'Request rejected.',
          correlationId,
        },
      });
    }

    req.log.error({ err: error, correlationId }, 'Unhandled internal error');
    return reply.status(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An internal server error occurred.',
        correlationId,
      },
    });
  });

  // Wire all 15 independent modular monolith services
  const audit = new AuditLogService(store);
  const auth = new AuthenticationService(store, audit, config);
  const authz = new AuthorizationService(store, audit);
  const users = new UsersService(store, audit);
  const ledger = new LedgerService(store, audit);
  const wallet = new WalletService(store, ledger, audit);
  const providers = new ProviderRegistry();
  const models = new ModelsService(store, providers);
  // Register independent provider configuration statuses (incomplete/disabled never mark ready)
  const geminiStatus = getGeminiConfigStatus(config.providers.gemini);
  providers.registerConfigStatus(geminiStatus);
  if (geminiStatus.ready && config.providers.gemini.apiKey) {
    providers.register(
      new GeminiProviderAdapter(config.providers.gemini.apiKey, {
        enabled: true,
        defaultModel: config.providers.gemini.defaultModel,
      }),
    );
  }

  const openAiStatus = getOpenAICompatibleConfigStatus({
    ...config.providers.openaiCompatible,
    requireHttps: config.nodeEnv === 'production',
  });
  providers.registerConfigStatus(openAiStatus);
  if (
    openAiStatus.ready &&
    config.providers.openaiCompatible.baseUrl &&
    config.providers.openaiCompatible.apiKey &&
    config.providers.openaiCompatible.defaultModel
  ) {
    providers.register(
      new OpenAICompatibleProviderAdapter({
        providerCode: config.providers.openaiCompatible.providerCode,
        displayName: config.providers.openaiCompatible.displayName,
        baseUrl: config.providers.openaiCompatible.baseUrl,
        apiKey: config.providers.openaiCompatible.apiKey,
        defaultModel: config.providers.openaiCompatible.defaultModel,
        timeoutMs: config.providers.openaiCompatible.timeoutMs,
        enabled: true,
        requireHttps: config.nodeEnv === 'production',
      }),
    );
  }

  const openRouterCatalog = new OpenRouterCatalogService({
    cacheTtlMs: config.providers.openrouter.modelCacheTtlMs,
  });
  const openRouterStatus = getOpenRouterConfigStatus({
    enabled: config.providers.openrouter.enabled,
    apiKey: config.providers.openrouter.apiKey,
    baseUrl: config.providers.openrouter.baseUrl,
    defaultModel: config.providers.openrouter.defaultModel,
    requireHttps: config.nodeEnv === 'production',
    zdrRequired: config.providers.openrouter.zdrRequired,
    dataCollection: config.providers.openrouter.dataCollection,
  });
  providers.registerConfigStatus(openRouterStatus);
  if (openRouterStatus.ready && config.providers.openrouter.apiKey) {
    providers.register(
      new OpenRouterProviderAdapter({
        apiKey: config.providers.openrouter.apiKey,
        baseUrl: config.providers.openrouter.baseUrl,
        defaultModel: config.providers.openrouter.defaultModel,
        timeoutMs: config.providers.openrouter.timeoutMs,
        enabled: true,
        requireHttps: config.nodeEnv === 'production',
        httpReferer: config.providers.openrouter.httpReferer,
        appTitle: config.providers.openrouter.appTitle,
        autoRouterEnabled: config.providers.openrouter.autoRouterEnabled,
        defaultRouting: {
          data_collection: config.providers.openrouter.dataCollection,
          ...(config.providers.openrouter.zdrRequired ? { zdr: true } : {}),
          ...(config.providers.openrouter.providerOrder.length > 0
            ? { order: config.providers.openrouter.providerOrder }
            : {}),
          ...(config.providers.openrouter.allowedProviders.length > 0
            ? { only: config.providers.openrouter.allowedProviders }
            : {}),
          ...(config.providers.openrouter.ignoredProviders.length > 0
            ? { ignore: config.providers.openrouter.ignoredProviders }
            : {}),
        },
      }),
    );
  }

  const nabegheStatus = getNabegheConfigStatus({
    enabled: config.providers.nabeghe.enabled,
    apiKey: config.providers.nabeghe.apiKey,
    baseUrl: config.providers.nabeghe.baseUrl,
    defaultModel: config.providers.nabeghe.defaultModel,
    requireHttps: config.nodeEnv === 'production',
  });
  providers.registerConfigStatus(nabegheStatus);
  if (nabegheStatus.ready && config.providers.nabeghe.apiKey) {
    providers.register(
      new NabegheProviderAdapter({
        apiKey: config.providers.nabeghe.apiKey,
        baseUrl: config.providers.nabeghe.baseUrl,
        defaultModel: config.providers.nabeghe.defaultModel,
        timeoutMs: config.providers.nabeghe.timeoutMs,
        enabled: true,
        requireHttps: config.nodeEnv === 'production',
      }),
    );
  }

  const routing = new RoutingOrchestratorService(store, models, ledger, providers, audit);
  const sweeper = new StaleRequestSweeper(store, ledger, audit, {
    preDispatchStaleMs: config.sweeper.preDispatchStaleMs,
    inFlightDeadlineMs: config.sweeper.inFlightDeadlineMs,
    onLogInfo: (msg, meta) => app.log.info(meta ?? {}, `[stale-sweeper] ${msg}`),
    onLogError: (msg, meta) => app.log.error(meta ?? {}, `[stale-sweeper] ${msg}`),
  });
  app.addHook('onClose', async () => {
    await sweeper.stopAndDrain();
  });
  const usage = new UsageService(store);
  const apiKeys = new ApiKeysService(store, audit, config);
  const voiceQuotas = new VoiceQuotaService(store, ledger, providers, audit);
  const mediaEntitlements = new MediaEntitlementService(store, ledger, providers, audit);
  const codeStudioSandbox = new CodeStudioSandboxManager(options?.codeStudioSandboxRoot);
  const githubClient = options?.githubClient ?? new GitHubIntegrationClient();
  const codeStudio = new CodeStudioService(
    store,
    models,
    ledger,
    providers,
    audit,
    codeStudioSandbox,
    githubClient,
  );

  const admin = new AdminControlCenterService(store, ledger, providers, audit, config);

  // Register versioned /api/v1/* endpoints
  registerAuthRoutes(app, auth);
  registerUsersRoutes(app, users, auth);
  registerWalletRoutes(app, wallet, auth, authz);
  registerModelsRoutes(app, models);
  registerRoutingRoutes(app, routing, models, auth, authz);
  registerUsageRoutes(app, usage, auth, authz);
  registerApiKeysRoutes(app, apiKeys, auth, authz);
  registerVoiceQuotaRoutes(app, voiceQuotas, auth, authz);
  registerMediaEntitlementRoutes(app, mediaEntitlements, auth, authz);
  registerCodeStudioRoutes(app, codeStudio, auth, authz);
  registerAdministrationRoutes(app, {
    store,
    ledger,
    audit,
    adminService: admin,
    authService: auth,
    authzService: authz,
  });

  const zarinpalAdapter = new ZarinpalPaymentAdapter({
    isSandbox: config.zarinpal.isSandbox,
    merchantId: config.zarinpal.merchantId,
    webhookSecret: config.zarinpal.webhookSecret,
  });
  const subscriptions = new SubscriptionService(store, ledger, audit, [zarinpalAdapter]);

  registerSubscriptionRoutes(app, subscriptions, auth, authz);
  registerOpenRouterRoutes(app, {
    store,
    providers,
    catalog: openRouterCatalog,
    openRouterConfig: config.providers.openrouter,
    authService: auth,
    authzService: authz,
  });
  const iranianAiHub = new IranianAiHubService({
    store,
    providerRegistry: providers,
    audit,
  });
  const battleArena = new AiBattleArenaService(store, providers, audit);
  const gpuBrokerage = new GpuBrokerageService(store, audit);
  const agentBuilder = new ConversationalAgentBuilderService(store, providers, audit);
  const sponsoredAds = new SponsoredAdsService(store, audit);
  const goldenScripts = new GoldenAiScriptsService(store, providers, audit);
  const iranianMediaConnectors = new IranianMediaConnectorService(audit, {
    requireHttps: config.nodeEnv === 'production',
    defaultBaseUrl: process.env.IRANIAN_MEDIA_API_BASE_URL,
    defaultApiKey: process.env.IRANIAN_MEDIA_API_KEY,
  });
  const telegram = new TelegramBotService({
    config: config.telegram,
    store,
    ledger,
    models,
    routing,
    hub: iranianAiHub,
    audit,
  });
  const storage = new UnifiedStorageService(config.storage, audit);
  const advisor = new SmartAdvisorService(store, providers, routing, iranianAiHub, telegram, audit);
  const ecosystem = new EcosystemService(store, providers, iranianMediaConnectors, audit);
  const council = new EngineeringCouncilService(store, providers, audit);
  const creativeCouncil = new CreativeCouncilService(store, providers, audit);
  const musicStudio = new ProMusicStudioService(store, providers, audit);
  const aiMarketplace = new AiMarketplaceService(store, providers, audit);
  const videoTranslation = new VideoTranslationService(store, providers, audit);

  registerIranianAiHubRoutes(app, iranianAiHub, {
    mediaConnectors: iranianMediaConnectors,
    authService: auth,
    authzService: authz,
  });
  registerAiBattleArenaRoutes(app, battleArena);
  registerGpuBrokerageRoutes(app, gpuBrokerage);
  registerBuilderAndAdsRoutes(app, agentBuilder, sponsoredAds);
  registerGoldenScriptsRoutes(app, goldenScripts);
  registerTelegramRoutes(app, telegram, auth, authz);
  registerStorageRoutes(app, storage, auth, authz);
  registerAdvisorRoutes(app, advisor, auth);
  registerEcosystemRoutes(app, ecosystem, auth, authz);
  registerCareerRoutes(app, ecosystem.career, auth);
  registerBusinessRoutes(app, ecosystem.business, auth);
  registerEducationRoutes(app, ecosystem.education, auth);
  registerAddictionRoutes(app, ecosystem.addiction, auth);
  registerImmigrationRoutes(app, ecosystem.immigration, auth);
  registerVisaRoutes(app, ecosystem.visa, auth);
  registerCouncilRoutes(app, council, auth);
  registerCreativeCouncilRoutes(app, creativeCouncil, auth);
  registerMusicStudioRoutes(app, musicStudio, auth);
  registerAiMarketplaceRoutes(app, aiMarketplace, auth);
  registerVideoTranslationRoutes(app, videoTranslation, auth);
  registerHealthRoutes(app, store, providers, sweeper);

  return {
    app,
    config,
    store,
    services: {
      audit,
      auth,
      authz,
      users,
      ledger,
      wallet,
      models,
      providers,
      routing,
      sweeper,
      usage,
      apiKeys,
      voiceQuotas,
      mediaEntitlements,
      codeStudio,
      admin,
      subscriptions,
      openrouterCatalog: openRouterCatalog,
      iranianAiHub,
      iranianMediaConnectors,
      telegram,
      storage,
      advisor,
      ecosystem,
    },
  };
}
