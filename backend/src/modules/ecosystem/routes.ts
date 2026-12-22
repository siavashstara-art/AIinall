import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type { EcosystemService } from './service.js';

const startConsultationSchema = z.object({
  departmentCode: z.string().min(2).max(64),
  intakeData: z.record(z.string(), z.union([z.string().max(4000), z.number().finite()])),
  initialMessage: z.string().max(4000).optional(),
});

const appendMessageSchema = z.object({
  message: z.string().min(1).max(4000),
});

const completeConsultationSchema = z.object({
  feedbackScore: z.number().int().min(1).max(5).optional(),
});

const councilPlanSchema = z.object({
  budgetMode: z.enum(['economy', 'balanced', 'full_council']).default('economy'),
  taskType: z.string().min(2).max(64).default('quick_fix'),
});

const submitReviewSchema = z.object({
  consultationId: z.string().min(4).max(128),
  chosenPublicName: z.string().max(40).nullable().optional(),
  rating: z.number().int().min(1).max(5),
  title: z.string().min(2).max(140),
  body: z.string().min(5).max(2500),
});

const reviseReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().min(2).max(140),
  body: z.string().min(5).max(2500),
  reason: z.string().min(5).max(500),
});

const appealSchema = z.object({
  statement: z.string().min(10).max(1500),
});

const resolveAppealSchema = z.object({
  outcome: z.enum(['UPHELD_PUBLISHED', 'DENIED']),
  reason: z.string().min(10).max(1000),
});

const moderateSchema = z.object({
  action: z.enum(['REMOVE_FOR_REPUTATION', 'SHORTEN_WINDOW', 'REMOVE_POLICY_VIOLATION']),
  reason: z.string().min(5).max(1000),
  policyViolationCode: z.enum(['DOXXING', 'THREAT', 'ABUSE_SLUR', 'ILLEGAL_CONTENT']).optional(),
});

export function registerEcosystemRoutes(
  app: FastifyInstance,
  ecosystem: EcosystemService,
  authService: AuthenticationService,
  authzService: AuthorizationService,
): void {
  // Public Ecosystem overview (optional auth enriches userTier)
  app.get('/api/v1/ecosystem/overview', async (req, reply) => {
    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        userId = null;
      }
    }
    return reply.send(await ecosystem.getOverview(userId));
  });

  // Public catalog of all 12 specialized advisory departments
  app.get('/api/v1/ecosystem/departments', async (req, reply) => {
    const query = req.query as { tier?: string };
    const tier = query.tier === 'PLUS' || query.tier === 'PRO' ? query.tier : undefined;
    const departments = ecosystem.listDepartments(tier ? { tier } : undefined);
    return reply.send({ count: departments.length, departments });
  });

  // Public department specification + active 12-day verified reviews
  app.get('/api/v1/ecosystem/departments/:code', async (req, reply) => {
    const { code } = req.params as { code: string };
    return reply.send(ecosystem.getDepartmentDetail(code));
  });

  // Dedicated public review page API per department (exact 12-day auto-expiry enforced server-side)
  app.get('/api/v1/ecosystem/departments/:code/reviews', async (req, reply) => {
    const { code } = req.params as { code: string };
    const detail = ecosystem.getDepartmentDetail(code);
    return reply.send(detail.reviews);
  });

  // Creative services capability & quota status (reads central MediaTierPolicy)
  app.get('/api/v1/ecosystem/creative-services', async (req, reply) => {
    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        userId = null;
      }
    }
    return reply.send(await ecosystem.getCreativeServices(userId));
  });

  // Selective multi-agent council planner (PRO only)
  app.post(
    '/api/v1/ecosystem/councils/:code/plan',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { code } = req.params as { code: string };
      const parsed = councilPlanSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid council planning request.');
      }
      const plan = await ecosystem.planCouncilExecution({
        userId: req.auth!.userId,
        departmentCode: code,
        budgetMode: parsed.data.budgetMode,
        taskType: parsed.data.taskType,
        correlationId: req.correlationId,
      });
      return reply.send({ plan });
    },
  );

  // Start structured department consultation (server-side PLUS/PRO entitlement enforced)
  app.post(
    '/api/v1/ecosystem/consultations',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = startConsultationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid consultation intake payload.');
      }
      const consultation = await ecosystem.startConsultation({
        userId: req.auth!.userId,
        departmentCode: parsed.data.departmentCode,
        intakeData: parsed.data.intakeData,
        initialMessage: parsed.data.initialMessage,
        correlationId: req.correlationId,
      });
      return reply.status(201).send({ consultation });
    },
  );

  // Current user's private consultation history
  app.get(
    '/api/v1/ecosystem/consultations',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const consultations = ecosystem.listUserConsultations(req.auth!.userId);
      return reply.send({ count: consultations.length, consultations });
    },
  );

  // Follow-up message inside consultation with real-time safety escalation
  app.post(
    '/api/v1/ecosystem/consultations/:id/message',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = appendMessageSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid follow-up message.');
      }
      const consultation = await ecosystem.appendConsultationMessage({
        userId: req.auth!.userId,
        consultationId: id,
        message: parsed.data.message,
        correlationId: req.correlationId,
      });
      return reply.send({ consultation });
    },
  );

  // Complete consultation (unlocks department-specific verified review eligibility)
  app.post(
    '/api/v1/ecosystem/consultations/:id/complete',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = completeConsultationSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid completion payload.');
      }
      const consultation = await ecosystem.completeConsultation({
        userId: req.auth!.userId,
        consultationId: id,
        feedbackScore: parsed.data.feedbackScore,
        correlationId: req.correlationId,
      });
      return reply.send({ consultation });
    },
  );

  // Submit verified public review (requires COMPLETED consultation in exact same department)
  app.post(
    '/api/v1/ecosystem/departments/:code/reviews',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { code } = req.params as { code: string };
      const parsed = submitReviewSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid review payload.');
      }
      const review = await ecosystem.submitVerifiedReview({
        userId: req.auth!.userId,
        departmentCode: code,
        consultationId: parsed.data.consultationId,
        chosenPublicName: parsed.data.chosenPublicName,
        rating: parsed.data.rating,
        title: parsed.data.title,
        body: parsed.data.body,
        correlationId: req.correlationId,
      });
      return reply.status(201).send({
        review: {
          id: review.id,
          departmentCode: review.departmentCode,
          displayIdentity: review.displayIdentity,
          rating: review.rating,
          title: review.title,
          body: review.body,
          publishedAt: review.publishedAt,
          expiresAt: review.expiresAt,
          status: review.status,
        },
      });
    },
  );

  // Reviewer-authorized correction ONLY (no silent editing)
  app.post(
    '/api/v1/ecosystem/reviews/:reviewId/revise',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { reviewId } = req.params as { reviewId: string };
      const parsed = reviseReviewSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid review revision payload.');
      }
      const review = await ecosystem.reviews.reviseReviewByOwner({
        reviewId,
        actorUserId: req.auth!.userId,
        rating: parsed.data.rating,
        title: parsed.data.title,
        body: parsed.data.body,
        reason: parsed.data.reason,
        correlationId: req.correlationId,
      });
      return reply.send({
        review: {
          id: review.id,
          rating: review.rating,
          title: review.title,
          body: review.body,
          revisionCount: review.revisions.length,
        },
      });
    },
  );

  // Appeal mechanism for disputed moderation rejection (original reviewer only)
  app.post(
    '/api/v1/ecosystem/reviews/:reviewId/appeal',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { reviewId } = req.params as { reviewId: string };
      const parsed = appealSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid appeal statement (min 10 characters).');
      }
      const appeal = await ecosystem.reviews.submitAppeal({
        reviewId,
        appellantUserId: req.auth!.userId,
        statement: parsed.data.statement,
        correlationId: req.correlationId,
      });
      return reply.status(201).send({ appeal });
    },
  );

  // Admin: resolve moderation appeal (auditable)
  app.post(
    '/api/v1/ecosystem/reviews/:reviewId/appeals/:appealId/resolve',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_AUDIT_READ),
      ],
    },
    async (req, reply) => {
      const { reviewId, appealId } = req.params as { reviewId: string; appealId: string };
      const parsed = resolveAppealSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid appeal resolution payload.');
      }
      const appeal = await ecosystem.reviews.resolveAppeal({
        reviewId,
        appealId,
        adminUserId: req.auth!.userId,
        outcome: parsed.data.outcome,
        reason: parsed.data.reason,
        correlationId: req.correlationId,
      });
      return reply.send({ appeal });
    },
  );

  // Admin moderation endpoint (strictly rejects reputation-based removal & window shortening)
  app.post(
    '/api/v1/ecosystem/reviews/:reviewId/moderate',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_AUDIT_READ),
      ],
    },
    async (req, reply) => {
      const { reviewId } = req.params as { reviewId: string };
      const parsed = moderateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid moderation payload.');
      }
      const result = await ecosystem.reviews.attemptAdminModeration({
        reviewId,
        actorUserId: req.auth!.userId,
        action: parsed.data.action,
        reason: parsed.data.reason,
        policyViolationCode: parsed.data.policyViolationCode,
        correlationId: req.correlationId,
      });
      return reply.send(result);
    },
  );

  // Admin quality-management read view per department (cannot mutate feedback)
  app.get(
    '/api/v1/ecosystem/departments/:code/quality-feedback',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_DASHBOARD_READ),
      ],
    },
    async (req, reply) => {
      const { code } = req.params as { code: string };
      return reply.send({
        departmentCode: code,
        feedback: ecosystem.reviews.getQualityFeedbackForDepartment(code),
      });
    },
  );

  // Admin: real non-fabricated customer acquisition analytics
  app.get(
    '/api/v1/ecosystem/analytics',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_DASHBOARD_READ),
      ],
    },
    async (req, reply) => {
      return reply.send(ecosystem.getAcquisitionAnalytics());
    },
  );
}
