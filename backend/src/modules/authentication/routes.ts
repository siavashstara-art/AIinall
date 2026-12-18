import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../configuration/errors.js';
import type { AuthenticationService } from './service.js';

const registerBodySchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(10).max(128),
  displayName: z.string().min(2).max(100),
  locale: z.enum(['fa', 'ar', 'en', 'es', 'fr']).optional(),
});

const loginBodySchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(1).max(128),
});

export function registerAuthRoutes(
  app: FastifyInstance,
  authService: AuthenticationService,
): void {
  app.post('/api/v1/auth/register', async (req, reply) => {
    const parsed = registerBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid registration payload.', {
        issues: parsed.error.issues,
      });
    }
    const result = await authService.register(parsed.data, {
      correlationId: req.correlationId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return reply.status(201).send(result);
  });

  app.post('/api/v1/auth/login', async (req, reply) => {
    const parsed = loginBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid login payload.', {
        issues: parsed.error.issues,
      });
    }
    const result = await authService.login(parsed.data, {
      correlationId: req.correlationId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return reply.status(200).send(result);
  });

  app.post('/api/v1/auth/logout', { preHandler: [authService.authenticate] }, async (req, reply) => {
    await authService.logout(req.auth!.sessionId, req.auth!.userId, {
      correlationId: req.correlationId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return reply.status(204).send();
  });

  app.get('/api/v1/auth/session', { preHandler: [authService.authenticate] }, async (req) => {
    return {
      userId: req.auth!.userId,
      email: req.auth!.email,
      roles: req.auth!.roles,
      permissions: req.auth!.permissions,
    };
  });
}
