import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import type { AiMarketplaceService } from './service.js';

const submissionSchema = z.object({
  providerName: z.string().min(2).max(120),
  modelName: z.string().min(2).max(120),
  website: z.string().min(5).max(200),
  capabilities: z.array(z.string().min(2).max(64)).min(1).max(10),
  description: z.string().min(10).max(1000),
});

const routeTaskSchema = z.object({
  capability: z.string().min(2).max(64),
  preferredOrigin: z.enum(['DOMESTIC', 'GLOBAL', 'ANY']).default('ANY'),
});

export function registerAiMarketplaceRoutes(
  app: FastifyInstance,
  marketplace: AiMarketplaceService,
  authService: AuthenticationService,
): void {
  // Public Marketplace Overview & Registry
  app.get('/api/v1/ai-marketplace/overview', async (req, reply) => {
    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        userId = null;
      }
    }
    return reply.send(await marketplace.getOverview(userId));
  });

  // Developer Model Submission
  app.post(
    '/api/v1/ai-marketplace/providers/submit',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = submissionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid developer model submission payload.');
      }
      const record = await marketplace.submitDeveloperModel(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ submission: record });
    },
  );

  app.get(
    '/api/v1/ai-marketplace/providers/submissions',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const subs = await marketplace.listSubmissions(req.auth!.userId);
      return reply.send({ count: subs.length, submissions: subs });
    },
  );

  // Capability Routing Simulation
  app.post('/api/v1/ai-marketplace/route', async (req, reply) => {
    const parsed = routeTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid capability routing payload.');
    }
    return reply.send(marketplace.routeTask(parsed.data));
  });
}
