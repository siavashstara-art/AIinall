import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type { SubscriptionTierCode } from '../database/types.js';
import type { SubscriptionService } from './service.js';

const checkoutBodySchema = z.object({
  tierCode: z.enum(['PLUS', 'PRO']),
  gatewayCode: z.string().min(2).max(64).optional(),
  callbackUrl: z.string().url().optional(),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

const refundBodySchema = z.object({
  targetUserId: z.string().uuid(),
  reason: z.string().min(3).max(240),
});

const updatePlanBodySchema = z.object({
  displayName: z.string().min(2).max(60).optional(),
  description: z.string().min(2).max(240).optional(),
  priceIrrMinor: z
    .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
    .transform((v) => BigInt(v))
    .optional(),
  durationDays: z.number().int().min(1).max(365).optional(),
  isActive: z.boolean().optional(),
});

export function registerSubscriptionRoutes(
  app: FastifyInstance,
  subscriptionService: SubscriptionService,
  authService: AuthenticationService,
  authzService: AuthorizationService,
): void {
  // 1. List available subscription plans
  app.get('/api/v1/subscriptions/plans', async () => {
    const plans = await subscriptionService.listPlans();
    const gateways = subscriptionService.listGateways();
    return { plans, gateways };
  });

  // 2. Current user subscription details & entitlements
  app.get(
    '/api/v1/subscriptions/me',
    {
      preHandler: [authService.authenticate],
    },
    async (req) => {
      return subscriptionService.getUserSubscriptionDetails(req.auth!.userId);
    },
  );

  // 3. Initiate checkout for PLUS or PRO plan
  app.post(
    '/api/v1/subscriptions/checkout',
    {
      preHandler: [authService.authenticate],
    },
    async (req, reply) => {
      const parsed = checkoutBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subscription checkout payload.', {
          issues: parsed.error.issues,
        });
      }

      const idempotencyKey =
        parsed.data.idempotencyKey ??
        (typeof req.headers['idempotency-key'] === 'string'
          ? req.headers['idempotency-key']
          : `chk_${Date.now()}_${req.auth!.userId.slice(-6)}`);

      const defaultCallbackUrl = 'http://localhost:3000/api/v1/subscriptions/callbacks/zarinpal_sandbox';
      const checkoutRes = await subscriptionService.checkoutSubscription({
        userId: req.auth!.userId,
        userEmail: req.auth!.email,
        tierCode: parsed.data.tierCode,
        gatewayCode: parsed.data.gatewayCode,
        callbackUrl: parsed.data.callbackUrl ?? defaultCallbackUrl,
        idempotencyKey,
        correlationId: req.correlationId,
      });

      return reply.status(201).send(checkoutRes);
    },
  );

  // 4. Payment Gateway Webhook / Return Callback Handler (Signed & Idempotent)
  app.post('/api/v1/subscriptions/callbacks/:gateway', async (req) => {
    const params = req.params as { gateway: string };
    const payload = (req.body ?? {}) as Record<string, unknown>;
    const idempotencyKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;

    return subscriptionService.handlePaymentCallback({
      gatewayCode: params.gateway,
      payload,
      headers: req.headers,
      idempotencyKey,
      correlationId: req.correlationId,
    });
  });

  // 5. User cancellation of active subscription
  app.post(
    '/api/v1/subscriptions/cancel',
    {
      preHandler: [authService.authenticate],
    },
    async (req) => {
      return subscriptionService.cancelSubscription(req.auth!.userId, req.correlationId);
    },
  );

  // 6. Admin Refund of Subscription
  app.post(
    '/api/v1/admin/subscriptions/:paymentId/refund',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_SUBSCRIPTIONS_MANAGE),
      ],
    },
    async (req) => {
      const params = req.params as { paymentId: string };
      const parsed = refundBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid refund payload.', {
          issues: parsed.error.issues,
        });
      }

      return subscriptionService.refundSubscription({
        adminUserId: req.auth!.userId,
        targetUserId: parsed.data.targetUserId,
        paymentId: params.paymentId,
        reason: parsed.data.reason,
        correlationId: req.correlationId,
      });
    },
  );
}
