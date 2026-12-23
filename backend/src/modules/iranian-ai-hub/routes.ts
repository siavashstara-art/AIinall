import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import { AppError } from '../configuration/errors.js';
import type { IranianMediaConnectorService } from './media-connectors.js';
import type { IranianAiHubService } from './service.js';

const mediaOperationSchema = z.enum([
  'REMOVE_BG',
  'INPAINT',
  'UPSCALE',
  'FACE_RESTORE',
  'PROMPT_EDIT',
  'IMAGE_TO_VIDEO',
  'VIDEO_EDIT',
  'VIDEO_SUBTITLE_DUB',
]);

const registerConnectorSchema = z.object({
  code: z.string().min(2).max(48),
  displayName: z.string().min(2).max(100),
  kind: z.enum(['OPEN_WEIGHT_SELF_HOSTED', 'IRANIAN_FREE_API', 'IRANIAN_PAID_API', 'OFFICIAL_WEB_TOOL']),
  baseUrl: z.string().url().max(300),
  authMode: z.enum(['NONE', 'BEARER', 'X_API_KEY']).default('NONE'),
  apiKey: z.string().max(512).nullable().optional(),
  supportedOperations: z.array(mediaOperationSchema).min(1).max(8),
  freeTierNote: z.string().max(300).nullable().optional(),
});

const executeMediaEditSchema = z.object({
  operation: mediaOperationSchema,
  connectorId: z.string().min(2).max(100).optional(),
  prompt: z.string().max(2000).optional(),
  sourceAssetUrl: z.string().url().max(500).optional(),
  sourceBase64: z.string().max(1_500_000).optional(),
  mimeType: z.string().max(100).optional(),
});

const filterQuerySchema = z.object({
  search: z.string().max(100).optional(),
  modality: z
    .enum([
      'TEXT_CHAT',
      'REASONING',
      'CODING',
      'IMAGE_GEN',
      'IMAGE_EDIT',
      'VIDEO_GEN',
      'VIDEO_EDIT',
      'VOICE_SPEECH',
      'DOC_PROCESSING',
      'EMBEDDINGS',
    ])
    .optional(),
  connectionMethod: z
    .enum(['DIRECT_API', 'OFFICIAL_WEB_ACCESS', 'OFFICIAL_APP_ACCESS', 'OPEN_WEIGHT_DOWNLOAD'])
    .optional(),
  verificationStatus: z
    .enum([
      'LIVE_API_VERIFIED',
      'DOCUMENTATION_VERIFIED',
      'OFFICIAL_WEB_ACCESS_ONLY',
      'OFFICIAL_APP_ACCESS_ONLY',
      'FREE_QUOTA_VERIFIED',
      'PAID_API',
      'OPEN_SOURCE_MODEL',
      'AGGREGATOR',
      'UNVERIFIED',
      'UNAVAILABLE',
    ])
    .optional(),
  persianSupportLevel: z.enum(['NATIVE', 'STRONG', 'MODERATE', 'BASIC']).optional(),
  pricingModel: z.enum(['FREE', 'LIMITED_FREE', 'PAID_TOMAN', 'PAID_USD', 'UNKNOWN']).optional(),
  directApiOnly: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true')
    .optional(),
});

const openModelsQuerySchema = z.object({
  search: z.string().max(100).optional(),
  accessCategory: z
    .enum([
      'OPEN_SOURCE_MODEL',
      'OPEN_WEIGHT_MODEL',
      'FREE_HOSTED_INFERENCE',
      'FREE_TRIAL',
      'PROMOTIONAL_CREDITS',
      'PAID_API',
      'FREE_WEB_INTERFACE',
    ])
    .optional(),
  origin: z.enum(['IRANIAN', 'PERSIAN_CAPABLE_GLOBAL', 'GLOBAL_OPEN']).optional(),
  productionOnly: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true')
    .optional(),
  commercialAllowedOnly: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true')
    .optional(),
});

const networkActorTypeSchema = z.enum([
  'MODEL_CREATOR',
  'AI_SERVICE_PLATFORM',
  'API_PROVIDER_AGGREGATOR',
  'INFRASTRUCTURE_CLOUD_GPU',
  'RESEARCH_ACADEMIC_TEAM',
  'STARTUP_INNOVATOR',
  'OFFICIAL_PARTNER',
]);

const networkConnectionStatusSchema = z.enum([
  'LISTED',
  'VERIFIED_PROFILE',
  'API_DOCUMENTED',
  'AWAITING_API_ACCESS',
  'TECHNICALLY_CONNECTED',
  'LIVE_TESTED',
  'OFFICIAL_PARTNER',
]);

const networkFilterQuerySchema = z.object({
  search: z.string().max(120).optional(),
  actorType: networkActorTypeSchema.optional(),
  country: z.enum(['IRAN', 'GLOBAL']).optional(),
  serviceType: z.string().max(60).optional(),
  connectionStatus: networkConnectionStatusSchema.optional(),
});

const networkRequestTypeSchema = z.enum([
  'PLATFORM_INTRODUCTION',
  'MODEL_OR_API_INTRODUCTION',
  'TECHNICAL_CONNECTION',
  'COMMERCIAL_PARTNERSHIP',
  'RESEARCH_COLLABORATION',
  'ACHIEVEMENT_OR_PRODUCT',
  'PROFILE_CORRECTION',
]);

const createNetworkRequestSchema = z.object({
  requestType: networkRequestTypeSchema,
  organizationName: z.string().min(2).max(160),
  contactName: z.string().min(2).max(120),
  contactEmailOrHandle: z.string().min(3).max(180),
  officialWebsite: z.string().url().max(300),
  apiDocsUrl: z.string().url().max(300).nullable().optional(),
  actorType: networkActorTypeSchema,
  country: z.enum(['IRAN', 'GLOBAL']).default('IRAN'),
  summary: z.string().min(10).max(2000),
  evidenceUrls: z.array(z.string().url().max(300)).max(5).optional(),
  requestedProfileId: z.string().max(100).nullable().optional(),
});

const networkModerationStatusSchema = z.enum([
  'PENDING_REVIEW',
  'NEEDS_CLARIFICATION',
  'APPROVED_VERIFIED',
  'REJECTED',
]);

const reviewNetworkRequestSchema = z.object({
  moderationStatus: networkModerationStatusSchema,
  adminReviewNote: z.string().max(1000).nullable().optional(),
});

export function registerIranianAiHubRoutes(
  app: FastifyInstance,
  hubService: IranianAiHubService,
  options?: {
    mediaConnectors?: IranianMediaConnectorService;
    authService?: AuthenticationService;
    authzService?: AuthorizationService;
  },
): void {
  app.get('/api/v1/iranian-ai-hub/providers', async (req: FastifyRequest, reply: FastifyReply) => {
    const parsed = filterQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: 'Invalid query parameters for Iranian AI Hub filter.',
        issues: parsed.error.issues,
      });
    }

    const providers = hubService.listProviders(parsed.data);
    return reply.send({
      count: providers.length,
      providers,
    });
  });

  app.get(
    '/api/v1/iranian-ai-hub/providers/:code',
    async (req: FastifyRequest<{ Params: { code: string } }>, reply: FastifyReply) => {
      const code = req.params.code;
      const provider = hubService.getProviderByCode(code);
      if (!provider) {
        return reply.status(404).send({
          code: 'NOT_FOUND',
          message: `Iranian provider '${code}' not found in catalog.`,
        });
      }

      const models = hubService.listModels(code);
      const eligibility = hubService.checkLiveRoutingEligibility(code);
      return reply.send({
        provider,
        models,
        eligibility,
      });
    },
  );

  app.get(
    '/api/v1/iranian-ai-hub/providers/:code/eligibility',
    async (req: FastifyRequest<{ Params: { code: string } }>, reply: FastifyReply) => {
      const eligibility = hubService.checkLiveRoutingEligibility(req.params.code);
      return reply.send(eligibility);
    },
  );

  app.get(
    '/api/v1/iranian-ai-hub/models',
    async (req: FastifyRequest<{ Querystring: { providerCode?: string } }>, reply: FastifyReply) => {
      const models = hubService.listModels(req.query.providerCode);
      return reply.send({
        count: models.length,
        models,
      });
    },
  );

  app.get('/api/v1/iranian-ai-hub/open-models', async (req: FastifyRequest, reply: FastifyReply) => {
    const parsed = openModelsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: 'Invalid query parameters for Free & Open AI Models filter.',
        issues: parsed.error.issues,
      });
    }
    const openModels = hubService.listOpenModels(parsed.data);
    return reply.send({
      count: openModels.length,
      models: openModels,
    });
  });

  app.get('/api/v1/iranian-ai-hub/compare', async (_req: FastifyRequest, reply: FastifyReply) => {
    const comparison = hubService.getComparisonMatrix();
    return reply.send(comparison);
  });

  // --- Iranian AI Network & Solidarity Manifesto ---
  app.get('/api/v1/iranian-ai-hub/manifesto', async (_req: FastifyRequest, reply: FastifyReply) => {
    return reply.send({ manifesto: hubService.getManifesto() });
  });

  app.get('/api/v1/iranian-ai-hub/network', async (req: FastifyRequest, reply: FastifyReply) => {
    const parsed = networkFilterQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters for Iranian AI Network filter.');
    }
    const result = hubService.listNetworkProfiles(parsed.data);
    return reply.send({
      count: result.profiles.length,
      profiles: result.profiles,
      summary: result.summary,
    });
  });

  if (options?.authService && options?.authzService) {
    const { authService, authzService } = options;

    app.post(
      '/api/v1/iranian-ai-hub/network/requests',
      { preHandler: [authService.authenticate] },
      async (req, reply) => {
        const parsed = createNetworkRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid collaboration or profile request payload.');
        }
        const request = await hubService.createNetworkRequest(
          req.auth!.userId,
          parsed.data,
          req.correlationId,
        );
        return reply.status(201).send({ request });
      },
    );

    app.get(
      '/api/v1/iranian-ai-hub/network/requests/mine',
      { preHandler: [authService.authenticate] },
      async (req, reply) => {
        const requests = await hubService.listMyNetworkRequests(req.auth!.userId);
        return reply.send({ count: requests.length, requests });
      },
    );

    app.get(
      '/api/v1/iranian-ai-hub/network/admin/requests',
      {
        preHandler: [
          authService.authenticate,
          authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE),
        ],
      },
      async (req, reply) => {
        const parsed = z
          .object({ status: networkModerationStatusSchema.optional() })
          .safeParse(req.query);
        if (!parsed.success) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid moderation status filter.');
        }
        const requests = await hubService.listAdminNetworkRequests(parsed.data.status);
        return reply.send({ count: requests.length, requests });
      },
    );

    app.patch(
      '/api/v1/iranian-ai-hub/network/admin/requests/:id',
      {
        preHandler: [
          authService.authenticate,
          authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE),
        ],
      },
      async (req: FastifyRequest<{ Params: { id: string } }>, reply) => {
        const parsed = reviewNetworkRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid moderation review payload.');
        }
        const request = await hubService.reviewNetworkRequest(
          req.params.id,
          req.auth!.userId,
          parsed.data,
          req.correlationId,
        );
        return reply.send({ request });
      },
    );
  }

  app.get(
    '/api/v1/iranian-ai-hub/network/:id',
    async (req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
      const profile = hubService.getNetworkProfile(req.params.id);
      if (!profile) {
        return reply.status(404).send({
          code: 'NOT_FOUND',
          message: `Iranian AI Network profile '${req.params.id}' not found.`,
        });
      }
      return reply.send({ profile });
    },
  );

  // --- Iranian & Open-Weight Image/Video Editing Connectors ---
  if (options?.mediaConnectors) {
    const mediaConnectors = options.mediaConnectors;

    app.get('/api/v1/iranian-ai-hub/media-edit/catalog', async (req, reply) => {
      const parsedOp = z
        .object({ operation: mediaOperationSchema.optional() })
        .safeParse(req.query);
      if (!parsedOp.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid media edit operation filter.');
      }
      return reply.send(mediaConnectors.getUnifiedCatalog(parsedOp.data.operation));
    });

    if (options.authService && options.authzService) {
      const { authService, authzService } = options;

      app.post(
        '/api/v1/iranian-ai-hub/media-edit/connectors',
        {
          preHandler: [
            authService.authenticate,
            authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE),
          ],
        },
        async (req, reply) => {
          const parsed = registerConnectorSchema.safeParse(req.body);
          if (!parsed.success) {
            throw new AppError(400, 'VALIDATION_ERROR', 'Invalid media connector payload.');
          }
          const connector = await mediaConnectors.registerConnector(
            parsed.data,
            req.auth!.userId,
            req.correlationId,
          );
          return reply.status(201).send({ connector });
        },
      );

      app.delete(
        '/api/v1/iranian-ai-hub/media-edit/connectors/:id',
        {
          preHandler: [
            authService.authenticate,
            authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE),
          ],
        },
        async (req: FastifyRequest<{ Params: { id: string } }>, reply) => {
          await mediaConnectors.removeConnector(req.params.id, req.auth!.userId, req.correlationId);
          return reply.send({ deleted: true });
        },
      );

      app.post(
        '/api/v1/iranian-ai-hub/media-edit/connectors/:id/test',
        {
          preHandler: [
            authService.authenticate,
            authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE),
          ],
        },
        async (req: FastifyRequest<{ Params: { id: string } }>, reply) => {
          const connector = await mediaConnectors.testConnectorHealth(req.params.id);
          return reply.send({ connector });
        },
      );

      app.post(
        '/api/v1/iranian-ai-hub/media-edit/execute',
        { preHandler: [authService.authenticate] },
        async (req, reply) => {
          const parsed = executeMediaEditSchema.safeParse(req.body);
          if (!parsed.success) {
            throw new AppError(400, 'VALIDATION_ERROR', 'Invalid media edit execution request.');
          }
          const outcome = await mediaConnectors.executeEdit({
            userId: req.auth!.userId,
            operation: parsed.data.operation,
            connectorId: parsed.data.connectorId,
            prompt: parsed.data.prompt,
            sourceAssetUrl: parsed.data.sourceAssetUrl,
            sourceBase64: parsed.data.sourceBase64,
            mimeType: parsed.data.mimeType,
            correlationId: req.correlationId,
          });
          return reply.status(outcome.statusCode).send(outcome);
        },
      );
    }
  }
}
