import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AiBattleArenaService } from './battle-arena.js';
import { AppError } from '../configuration/errors.js';

const battlePromptSchema = z.object({
  prompt: z.string().min(3).max(2000),
});

export function registerAiBattleArenaRoutes(app: FastifyInstance, arenaService: AiBattleArenaService): void {
  app.get('/api/v1/iranian-ai-hub/battle/competitors', async (_req: FastifyRequest, reply: FastifyReply) => {
    return reply.send({ competitors: arenaService.listCompetitors() });
  });

  app.get('/api/v1/iranian-ai-hub/battle/history', async (req: FastifyRequest, reply: FastifyReply) => {
    const limit = z.coerce.number().min(1).max(50).default(10).safeParse((req.query as any)?.limit);
    const history = await arenaService.getHistory(limit.success ? limit.data : 10);
    return reply.send({ count: history.length, history });
  });

  app.post('/api/v1/iranian-ai-hub/battle/run', async (req: FastifyRequest, reply: FastifyReply) => {
    const parsed = battlePromptSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid battle prompt payload.');
    }
    const result = await arenaService.runBattle(parsed.data.prompt, req.correlationId);
    return reply.status(201).send({ battle: result });
  });
}
