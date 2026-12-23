import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { ConversationalAgentBuilderService, AgentCategory, AgentProviderBackend } from './agent-builder.js';
import type { SponsoredAdsService, SponsorshipTier } from './sponsored-ads.js';
import { AppError } from '../configuration/errors.js';

const builderChatSchema = z.object({
  message: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      })
    )
    .optional()
    .default([]),
});

const createAgentSchema = z.object({
  nameFa: z.string().min(2).max(120),
  nameEn: z.string().min(2).max(120),
  category: z.enum([
    'LEGAL_JURIDICAL',
    'LITERATURE_ESSAY',
    'CUSTOMER_SUPPORT',
    'SOFTWARE_ENGINEERING',
    'MEDIA_CREATIVE',
    'HEALTH_WELLNESS',
    'EDUCATION_TUTOR',
    'CUSTOM_AGENT',
  ]),
  descriptionFa: z.string().min(2).max(500),
  descriptionEn: z.string().min(2).max(500),
  systemPrompt: z.string().min(5).max(5000),
  providerBackend: z.enum([
    'OPENAI_GPT4O',
    'ANTHROPIC_CLAUDE',
    'GOOGLE_GEMINI',
    'OPENROUTER_DEEPSEEK',
    'DORNA_PARTAI',
    'NABEGHE_GATEWAY',
    'MARAL_LLM',
  ]),
  temperature: z.number().min(0).max(1).default(0.5),
  starterPrompts: z.array(z.string().max(200)).optional(),
  skills: z.array(z.string().max(100)).optional(),
  isPublic: z.boolean().optional().default(true),
});

const testAgentSchema = z.object({
  prompt: z.string().min(1).max(2000),
});

const submitAdCampaignSchema = z.object({
  companyName: z.string().min(2).max(140),
  contactPerson: z.string().min(2).max(120),
  contactEmailOrPhone: z.string().min(3).max(160),
  websiteUrl: z.string().url().max(300),
  requestedTier: z.enum(['PLATINUM_HERO', 'GOLD_FEATURED', 'SILVER_VENDOR']),
  category: z.enum(['GPU_HARDWARE', 'CLOUD_DATACENTER', 'AI_STARTUP', 'DEVELOPER_TOOLS']),
  proposedHeadline: z.string().min(5).max(200),
  proposedDescription: z.string().min(5).max(500),
  targetUrl: z.string().url().max(300),
  budgetMonths: z.number().int().min(1).max(36).default(3),
});

export function registerBuilderAndAdsRoutes(
  app: FastifyInstance,
  builderService: ConversationalAgentBuilderService,
  adsService: SponsoredAdsService
) {
  // --- Conversational Agent Builder Routes ---

  app.post('/api/v1/iranian-ai-hub/builder/chat', async (req: FastifyRequest, reply: FastifyReply) => {
    const parsed = builderChatSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid builder chat payload.');
    }

    const userId = (req as any).user?.userId || null;
    const correlationId = (req.headers['x-correlation-id'] as string) || `corr_${Date.now()}`;

    const res = await builderService.chatWithSeniorBuilder(
      userId,
      correlationId,
      parsed.data.history,
      parsed.data.message
    );
    return reply.send(res);
  });

  app.post('/api/v1/iranian-ai-hub/builder/agents', async (req: FastifyRequest, reply: FastifyReply) => {
    const parsed = createAgentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid agent creation payload.');
    }

    const userId = (req as any).user?.userId || null;
    const correlationId = (req.headers['x-correlation-id'] as string) || `corr_${Date.now()}`;

    const agent = await builderService.createAgent(userId, correlationId, parsed.data);
    return reply.status(201).send({ agent });
  });

  app.get('/api/v1/iranian-ai-hub/builder/agents', async (req: FastifyRequest, reply: FastifyReply) => {
    const userId = (req as any).user?.userId || null;
    const agents = await builderService.listAgents(userId);
    return reply.send({ count: agents.length, agents });
  });

  app.post('/api/v1/iranian-ai-hub/builder/agents/:id/test', async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: string };
    const parsed = testAgentSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid agent test prompt payload.');
    }

    const result = await builderService.runAgentTest(id, parsed.data.prompt);
    return reply.send({ testResult: result });
  });

  // --- Sponsored Ads & Monetization Routes ---

  app.get('/api/v1/iranian-ai-hub/ads/banners', async (_req: FastifyRequest, reply: FastifyReply) => {
    const banners = await adsService.listBanners();
    return reply.send({ count: banners.length, banners });
  });

  app.post('/api/v1/iranian-ai-hub/ads/banners/:id/click', async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: string };
    await adsService.trackClick(id);
    return reply.send({ success: true });
  });

  app.post('/api/v1/iranian-ai-hub/ads/requests', async (req: FastifyRequest, reply: FastifyReply) => {
    const parsed = submitAdCampaignSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid ad campaign payload.');
    }

    const userId = (req as any).user?.userId || null;
    const correlationId = (req.headers['x-correlation-id'] as string) || `corr_${Date.now()}`;

    const record = await adsService.submitCampaignRequest(userId, correlationId, parsed.data);
    return reply.status(201).send({ request: record });
  });

  app.get('/api/v1/iranian-ai-hub/ads/requests/mine', async (req: FastifyRequest, reply: FastifyReply) => {
    const userId = (req as any).user?.userId;
    if (!userId) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required to view your campaigns.');
    }
    const requests = await adsService.listUserCampaignRequests(userId);
    return reply.send({ count: requests.length, requests });
  });

  app.get('/api/v1/iranian-ai-hub/ads/requests/admin', async (_req: FastifyRequest, reply: FastifyReply) => {
    const requests = await adsService.listAllCampaignRequests();
    return reply.send({ count: requests.length, requests });
  });
}
