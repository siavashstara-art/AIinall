import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import type { AddictionRecoveryService } from './addiction-department.js';

const privacySchema = z.object({
  allowMemory: z.boolean(),
  sensitiveTopicOptIn: z.boolean().optional(),
});

const goalSchema = z.object({
  title: z.string().min(2).max(160),
  category: z.enum([
    'DAILY_WELLNESS',
    'SUPPORT_MEETING',
    'TRIGGERS_MANAGEMENT',
    'MEDICAL_APPOINTMENT',
    'FAMILY_BOUNDARY',
  ]),
  targetDays: z.number().int().min(1).max(365).default(30),
});

const updateGoalSchema = z.object({
  progressPct: z.number().min(0).max(100),
});

const journalSchema = z.object({
  audienceRole: z.enum(['PERSON', 'FAMILY']).default('PERSON'),
  moodScale: z.number().int().min(1).max(5),
  cravingsOrStressScale: z.number().int().min(1).max(5),
  triggersIdentified: z.array(z.string().min(1).max(80)).max(8).default([]),
  gratitudeOrWins: z.string().max(1000).optional(),
  reflectionNotes: z.string().max(2000).optional(),
});

const copingPlanSchema = z.object({
  title: z.string().min(2).max(160),
  substanceCode: z.string().min(2).max(64),
  identifiedTriggers: z.array(z.string().min(1).max(80)).min(1).max(10),
  haltChecklist: z.object({
    hungryCoping: z.string().min(2).max(300),
    angryCoping: z.string().min(2).max(300),
    lonelyCoping: z.string().min(2).max(300),
    tiredCoping: z.string().min(2).max(300),
  }),
  safeContacts: z
    .array(
      z.object({
        role: z.string().min(1).max(60),
        contactLabel: z.string().min(1).max(80),
      }),
    )
    .max(5)
    .optional(),
});

const doctorPrepSchema = z.object({
  primaryConcerns: z.array(z.string().min(2).max(200)).min(1).max(10),
  durationWeeksMonths: z.string().min(2).max(100),
  currentWithdrawalDiscomforts: z.array(z.string().min(2).max(200)).max(10).optional(),
});

export function registerAddictionRoutes(
  app: FastifyInstance,
  addiction: AddictionRecoveryService,
  authService: AuthenticationService,
): void {
  // Public Department Overview
  app.get('/api/v1/ecosystem/addiction/overview', async (req, reply) => {
    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        userId = null;
      }
    }
    return reply.send(await addiction.getOverview(userId));
  });

  // Module 1 & 6: Substance Education & Withdrawal Safety
  app.get('/api/v1/ecosystem/addiction/substances/:code', async (req, reply) => {
    const { code } = req.params as { code: string };
    return reply.send(addiction.getSubstanceDetail(code));
  });

  // Privacy & Consent Settings
  app.get(
    '/api/v1/ecosystem/addiction/privacy',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send({ preferences: addiction.getPrivacyPreferences(req.auth!.userId) });
    },
  );

  app.put(
    '/api/v1/ecosystem/addiction/privacy',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = privacySchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid privacy payload.');
      return reply.send({
        preferences: await addiction.updatePrivacyPreferences(req.auth!.userId, parsed.data, req.correlationId),
      });
    },
  );

  // Full User Data Export & Right to Erasure
  app.get(
    '/api/v1/ecosystem/addiction/export',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(addiction.exportAllUserData(req.auth!.userId));
    },
  );

  app.delete(
    '/api/v1/ecosystem/addiction/data',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(await addiction.deleteAllUserData(req.auth!.userId, req.correlationId));
    },
  );

  // Module 2: User-Defined Recovery Goals (PLUS+)
  app.post(
    '/api/v1/ecosystem/addiction/goals',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = goalSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid recovery goal payload.');
      const goal = await addiction.createRecoveryGoal(req.auth!.userId, parsed.data, req.correlationId);
      return reply.status(201).send({ goal });
    },
  );

  app.get(
    '/api/v1/ecosystem/addiction/goals',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const goals = addiction.listGoals(req.auth!.userId);
      return reply.send({ count: goals.length, goals });
    },
  );

  app.patch(
    '/api/v1/ecosystem/addiction/goals/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = updateGoalSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid progress percentage.');
      return reply.send({ goal: addiction.updateGoalProgress(req.auth!.userId, id, parsed.data.progressPct) });
    },
  );

  // Module 2: Personal Progress Journal with PII Redaction (PLUS+)
  app.post(
    '/api/v1/ecosystem/addiction/journal',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = journalSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid recovery journal payload.');
      const entry = await addiction.logJournalEntry(req.auth!.userId, parsed.data, req.correlationId);
      return reply.status(201).send({ entry });
    },
  );

  app.get(
    '/api/v1/ecosystem/addiction/journal',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const entries = addiction.listJournals(req.auth!.userId);
      return reply.send({ count: entries.length, entries });
    },
  );

  // Module 3: Family Communication Exercises (PRO only)
  app.get(
    '/api/v1/ecosystem/addiction/family/exercises',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(await addiction.getFamilyCommunicationExercises(req.auth!.userId));
    },
  );

  // Module 4: Relapse Coping Plan Builder (PLUS+)
  app.post(
    '/api/v1/ecosystem/addiction/coping-plans',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = copingPlanSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid coping plan payload.');
      const plan = await addiction.createRelapseCopingPlan(req.auth!.userId, parsed.data, req.correlationId);
      return reply.status(201).send({ plan });
    },
  );

  app.get(
    '/api/v1/ecosystem/addiction/coping-plans',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const plans = addiction.listCopingPlans(req.auth!.userId);
      return reply.send({ count: plans.length, plans });
    },
  );

  // Module 5: Structured Preparation for Doctor Appointments (PRO only)
  app.post(
    '/api/v1/ecosystem/addiction/doctor-prep',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = doctorPrepSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid doctor preparation payload.');
      const prep = await addiction.prepareDoctorAppointment(req.auth!.userId, parsed.data, req.correlationId);
      return reply.status(201).send({ prep });
    },
  );

  app.get(
    '/api/v1/ecosystem/addiction/doctor-prep',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const preps = addiction.listDoctorPreps(req.auth!.userId);
      return reply.send({ count: preps.length, preps });
    },
  );

  // Module 5: Recovery Resource Finder & Support Groups
  app.get('/api/v1/ecosystem/addiction/resources', async (req, reply) => {
    const q = req.query as { region?: string; category?: string };
    return reply.send(addiction.getRecoveryResources(q));
  });
}
