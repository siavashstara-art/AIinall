import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import type { SmartAdvisorService } from './service.js';

const estimateBodySchema = z.object({
  prompt: z.string().min(1).max(32000),
  maxOutputTokens: z.number().int().min(16).max(8192).default(1024),
  selectedModelCode: z.string().min(2).max(100).optional(),
});

const arenaVoteSchema = z.object({
  winnerModelCode: z.string().min(2).max(100),
  loserModelCode: z.string().min(2).max(100),
  language: z.enum(['fa', 'en']).default('fa'),
  taskCategory: z.string().min(2).max(64).default('general'),
  latencyWinnerMs: z.number().int().nonnegative().nullable().optional(),
  costWinnerMinor: z.string().regex(/^\d+$/).nullable().optional(),
});

export function registerAdvisorRoutes(
  app: FastifyInstance,
  advisor: SmartAdvisorService,
  authService: AuthenticationService,
): void {
  // Public Task-First Persian & English Workflows
  app.get('/api/v1/advisor/workflows', async (_req, reply) => {
    const workflows = advisor.listWorkflows();
    return reply.send({ count: workflows.length, workflows });
  });

  // Public transparent live status & trust snapshot (no fake uptime numbers)
  app.get('/api/v1/advisor/status', async (_req, reply) => {
    return reply.send(advisor.getLiveStatusBoard());
  });

  // Pre-send Toman cost estimator (works unauthenticated; includes wallet affordability when authenticated)
  app.post('/api/v1/advisor/estimate', async (req, reply) => {
    const parsed = estimateBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid cost estimate request payload.');
    }

    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        // Treat invalid/expired token cleanly as anonymous estimate
        userId = null;
      }
    }

    const result = await advisor.estimateCost({
      prompt: parsed.data.prompt,
      maxOutputTokens: parsed.data.maxOutputTokens,
      selectedModelCode: parsed.data.selectedModelCode,
      userId,
    });
    return reply.send(result);
  });

  // Real Arena vote leaderboard (zero seeded fake votes)
  app.get('/api/v1/advisor/arena/leaderboard', async (_req, reply) => {
    return reply.send(advisor.getArenaLeaderboard());
  });

  // Authenticated vote recording for Side-by-Side Arena
  app.post(
    '/api/v1/advisor/arena/vote',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = arenaVoteSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid arena vote payload.');
      }
      const vote = await advisor.recordArenaVote({
        userId: req.auth!.userId,
        winnerModelCode: parsed.data.winnerModelCode,
        loserModelCode: parsed.data.loserModelCode,
        language: parsed.data.language,
        taskCategory: parsed.data.taskCategory,
        latencyWinnerMs: parsed.data.latencyWinnerMs,
        costWinnerMinor: parsed.data.costWinnerMinor,
        correlationId: req.correlationId,
      });
      return reply.status(201).send({ vote });
    },
  );
}
