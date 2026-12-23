import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { GoldenAiScriptsService } from './golden-scripts.js';
import { AppError } from '../configuration/errors.js';

const resolveScriptSchema = z.object({
  inputs: z.record(z.string(), z.string()).optional().default({}),
  locale: z.enum(['fa', 'en']).optional().default('fa'),
});

export function registerGoldenScriptsRoutes(app: FastifyInstance, scriptsService: GoldenAiScriptsService) {
  app.get('/api/v1/iranian-ai-hub/golden-scripts', async (req: FastifyRequest, reply: FastifyReply) => {
    const { category } = req.query as { category?: string };
    const scripts = await scriptsService.listScripts(category);
    return reply.send({ count: scripts.length, scripts });
  });

  app.post('/api/v1/iranian-ai-hub/golden-scripts/:id/use', async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: string };
    await scriptsService.trackUsage(id);
    return reply.send({ success: true });
  });

  app.post('/api/v1/iranian-ai-hub/golden-scripts/:id/resolve', async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: string };
    const parsed = resolveScriptSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid script resolve payload.');
    }

    const result = await scriptsService.executeScriptWithCustomInputs(
      id,
      parsed.data.inputs,
      parsed.data.locale
    );
    return reply.send(result);
  });
}
