import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import type { CreativeCouncilService } from './service.js';

const projectCreateSchema = z.object({
  projectTitle: z.string().min(2).max(120),
  domain: z.string().min(2).max(64),
  brief: z.string().min(5).max(1500),
  tierRequired: z.enum(['PLUS', 'PRO']).default('PLUS'),
});

const produceSchema = z.object({
  roleCode: z.enum(['gemini', 'claude', 'chatgpt']),
  instruction: z.string().min(1).max(3000),
});

export function registerCreativeCouncilRoutes(
  app: FastifyInstance,
  council: CreativeCouncilService,
  authService: AuthenticationService,
): void {
  // Public Creative Council Overview
  app.get('/api/v1/creative-council/overview', async (req, reply) => {
    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        userId = null;
      }
    }
    return reply.send(await council.getOverview(userId));
  });

  // Create Creative Project (PLUS / PRO)
  app.post(
    '/api/v1/creative-council/projects',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = projectCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid creative project payload.');
      }
      const project = await council.createProject(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ project });
    },
  );

  // List User Creative Projects
  app.get(
    '/api/v1/creative-council/projects',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const projects = await council.listProjects(req.auth!.userId);
      return reply.send({ count: projects.length, projects });
    },
  );

  // Get Single Project Detail
  app.get(
    '/api/v1/creative-council/projects/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const project = await council.getProject(req.auth!.userId, id);
      return reply.send({ project });
    },
  );

  // Produce Content with Gemini, Claude, or ChatGPT
  app.post(
    '/api/v1/creative-council/projects/:id/produce',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = produceSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid production instruction payload.');
      }
      const project = await council.produceContent(
        req.auth!.userId,
        id,
        parsed.data,
        req.correlationId,
      );
      return reply.send({ project });
    },
  );

  // Delete Project
  app.delete(
    '/api/v1/creative-council/projects/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const result = await council.deleteProject(req.auth!.userId, id, req.correlationId);
      return reply.send(result);
    },
  );
}
