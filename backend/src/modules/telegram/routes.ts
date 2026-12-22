import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type { TelegramBotService } from './service.js';

const updateSettingsSchema = z.object({
  locale: z.enum(['fa', 'en']).optional(),
  preferredProfile: z.enum(['ECONOMY', 'BALANCED', 'QUALITY']).optional(),
  preferredModelCode: z.string().min(2).max(100).nullable().optional(),
  notificationsEnabled: z.boolean().optional(),
  lowBalanceAlerts: z.boolean().optional(),
});

export function registerTelegramRoutes(
  app: FastifyInstance,
  telegram: TelegramBotService,
  authService: AuthenticationService,
  authzService: AuthorizationService,
): void {
  // Public webhook endpoint protected strictly by constant-time X-Telegram-Bot-Api-Secret-Token
  app.post('/api/v1/integrations/telegram/webhook', async (req, reply) => {
    const secretHeader = req.headers['x-telegram-bot-api-secret-token'];
    const headerStr = Array.isArray(secretHeader) ? secretHeader[0] : secretHeader;
    if (!telegram.verifySecretToken(headerStr)) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or missing Telegram webhook secret token.');
    }
    const result = await telegram.processWebhookUpdate(req.body, req.correlationId);
    return reply.status(200).send(result);
  });

  // Public integration readiness status (never leaks bot token or secret)
  app.get('/api/v1/integrations/telegram/status', async (_req, reply) => {
    return reply.send(telegram.getWebhookStatus());
  });

  // Authenticated user: create single-use 10-minute account linking token
  app.post(
    '/api/v1/integrations/telegram/link-token',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const created = await telegram.createLinkToken(req.auth!.userId, req.correlationId);
      return reply.status(201).send(created);
    },
  );

  // Authenticated user: inspect own Telegram link status
  app.get(
    '/api/v1/integrations/telegram/link',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const link = telegram.getUserLink(req.auth!.userId);
      return reply.send({ linked: Boolean(link), link });
    },
  );

  // Authenticated user: update own Telegram bot settings & notification preferences
  app.patch(
    '/api/v1/integrations/telegram/settings',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = updateSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid Telegram settings payload.');
      }
      const updated = telegram.updateUserTelegramSettings(req.auth!.userId, parsed.data);
      return reply.send({ link: updated });
    },
  );

  // Authenticated user: unlink own Telegram account
  app.delete(
    '/api/v1/integrations/telegram/link',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const res = await telegram.unlinkByUserId(req.auth!.userId, req.correlationId);
      return reply.send(res);
    },
  );

  // Admin: register/inspect/remove webhook with Telegram Bot API
  app.post(
    '/api/v1/integrations/telegram/webhook/register',
    { preHandler: [authService.authenticate, authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE)] },
    async (_req, reply) => {
      const res = await telegram.registerWebhookWithTelegram();
      return reply.send(res);
    },
  );

  app.get(
    '/api/v1/integrations/telegram/webhook/info',
    { preHandler: [authService.authenticate, authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE)] },
    async (_req, reply) => {
      const res = await telegram.getRemoteWebhookInfo();
      return reply.send(res);
    },
  );

  app.delete(
    '/api/v1/integrations/telegram/webhook',
    { preHandler: [authService.authenticate, authzService.requirePermission(PERMISSION_CODES.ADMIN_PROVIDERS_MANAGE)] },
    async (_req, reply) => {
      const res = await telegram.deleteWebhookFromTelegram();
      return reply.send(res);
    },
  );
}
