import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import type { EngineeringCouncilService } from './service.js';

const workspaceCreateSchema = z.object({
  projectName: z.string().min(2).max(120),
  description: z.string().min(5).max(1000),
  tierRequired: z.enum(['PLUS', 'PRO']).default('PLUS'),
});

const chatSchema = z.object({
  roleCode: z.enum(['claude', 'deepseek', 'chatgpt']),
  message: z.string().min(1).max(4000),
});

export function registerCouncilRoutes(
  app: FastifyInstance,
  council: EngineeringCouncilService,
  authService: AuthenticationService,
): void {
  // Public Council Overview
  app.get('/api/v1/council/overview', async (req, reply) => {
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

  // Create Workspace (PLUS / PRO)
  app.post(
    '/api/v1/council/workspaces',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = workspaceCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid engineering workspace payload.');
      }
      const workspace = await council.createWorkspace(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ workspace });
    },
  );

  // List User Workspaces
  app.get(
    '/api/v1/council/workspaces',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const workspaces = await council.listWorkspaces(req.auth!.userId);
      return reply.send({ count: workspaces.length, workspaces });
    },
  );

  // Get Single Workspace Detail
  app.get(
    '/api/v1/council/workspaces/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const workspace = await council.getWorkspace(req.auth!.userId, id);
      return reply.send({ workspace });
    },
  );

  // Interact with Specific Council Role (Claude, DeepSeek, ChatGPT)
  app.post(
    '/api/v1/council/workspaces/:id/chat',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = chatSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid council chat payload.');
      }
      const workspace = await council.interactWithCouncil(
        req.auth!.userId,
        id,
        parsed.data,
        req.correlationId,
      );
      return reply.send({ workspace });
    },
  );

  // Run Multi-Model Council Review (PRO)
  app.post(
    '/api/v1/council/workspaces/:id/review',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const result = await council.runCouncilReview(
        req.auth!.userId,
        id,
        req.correlationId,
      );
      return reply.send(result);
    },
  );

  // Delete / Erase Workspace Data
  app.delete(
    '/api/v1/council/workspaces/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const result = await council.deleteWorkspace(req.auth!.userId, id, req.correlationId);
      return reply.send(result);
    },
  );
}
