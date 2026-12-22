import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import {
  OFFICIAL_CONSULAR_SOURCES,
  REFUSAL_CLAUSES_CATALOG,
  type VisaApplicationSupportService,
} from './visa-department.js';

const privacySchema = z.object({
  allowMemory: z.boolean(),
  autoRedactSensitiveDocs: z.boolean().optional(),
});

const interviewEvalSchema = z.object({
  destinationCountry: z.string().min(2).max(80),
  visaCategory: z.string().min(2).max(80),
  questionId: z.string().min(2).max(100),
  userAnswer: z.string().min(5).max(3000),
});

const refusalAnalysisSchema = z.object({
  destinationCountry: z.string().min(2).max(80),
  visaCategory: z.string().min(2).max(80),
  refusalClauseCode: z.string().min(2).max(64),
  officerNotesOrLetterSummary: z.string().max(4000).optional(),
});

const milestoneCreateSchema = z.object({
  caseTitle: z.string().min(2).max(120),
  destinationCountry: z.string().min(2).max(80),
  visaCategory: z.string().min(2).max(80),
  currentMilestone: z.enum([
    'FORM_SUBMITTED',
    'BIOMETRICS_COMPLETED',
    'INTERVIEW_SCHEDULED',
    'ADMIN_PROCESSING_221G',
    'DECISION_ISSUED',
  ]),
  targetDate: z.string().max(40).optional().nullable(),
  notes: z.string().max(2000).optional(),
});

const milestonePatchSchema = z.object({
  currentMilestone: z
    .enum([
      'FORM_SUBMITTED',
      'BIOMETRICS_COMPLETED',
      'INTERVIEW_SCHEDULED',
      'ADMIN_PROCESSING_221G',
      'DECISION_ISSUED',
    ])
    .optional(),
  targetDate: z.string().max(40).optional().nullable(),
  notes: z.string().max(2000).optional(),
});

export function registerVisaRoutes(
  app: FastifyInstance,
  visa: VisaApplicationSupportService,
  authService: AuthenticationService,
): void {
  // Public / Contextual Overview
  app.get('/api/v1/ecosystem/visa/overview', async (req, reply) => {
    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        userId = null;
      }
    }
    return reply.send(await visa.getOverview(userId));
  });

  // Consular Questions Bank
  app.get('/api/v1/ecosystem/visa/questions', async (req, reply) => {
    const q = req.query as { country?: string; category?: string };
    return reply.send(visa.getQuestionsForCountry(q.country, q.category));
  });

  // Refusal Clauses Catalog
  app.get('/api/v1/ecosystem/visa/refusal-clauses', async (_req, reply) => {
    return reply.send({
      count: REFUSAL_CLAUSES_CATALOG.length,
      clauses: REFUSAL_CLAUSES_CATALOG,
    });
  });

  // Official Consular Sources
  app.get('/api/v1/ecosystem/visa/sources', async (_req, reply) => {
    return reply.send({
      count: OFFICIAL_CONSULAR_SOURCES.length,
      sources: OFFICIAL_CONSULAR_SOURCES,
    });
  });

  // Privacy & Consent Settings
  app.get(
    '/api/v1/ecosystem/visa/privacy',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send({ preferences: visa.getPrivacyPreferences(req.auth!.userId) });
    },
  );

  app.put(
    '/api/v1/ecosystem/visa/privacy',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = privacySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid visa privacy payload.');
      }
      return reply.send({
        preferences: await visa.updatePrivacyPreferences(
          req.auth!.userId,
          parsed.data,
          req.correlationId,
        ),
      });
    },
  );

  // Full User Data Export & Right to Erasure
  app.get(
    '/api/v1/ecosystem/visa/export',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(visa.exportAllUserData(req.auth!.userId));
    },
  );

  app.delete(
    '/api/v1/ecosystem/visa/data',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(await visa.deleteAllUserData(req.auth!.userId, req.correlationId));
    },
  );

  // Module 2: Consular Interview Simulation Evaluation (PLUS+)
  app.post(
    '/api/v1/ecosystem/visa/interview/evaluate',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = interviewEvalSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid interview evaluation payload.');
      }
      const record = await visa.evaluateInterviewAnswer(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ session: record });
    },
  );

  app.get(
    '/api/v1/ecosystem/visa/interview/sessions',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const sessions = visa.listInterviewSessions(req.auth!.userId);
      return reply.send({ count: sessions.length, sessions });
    },
  );

  // Module 3: Refusal History & Clause Analysis (PLUS+)
  app.post(
    '/api/v1/ecosystem/visa/refusal/analyze',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = refusalAnalysisSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid refusal analysis payload.');
      }
      const record = await visa.analyzeRefusal(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ analysis: record });
    },
  );

  app.get(
    '/api/v1/ecosystem/visa/refusal/analyses',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const analyses = visa.listRefusalAnalyses(req.auth!.userId);
      return reply.send({ count: analyses.length, analyses });
    },
  );

  // Module 6: Application Milestone Tracker (PLUS+)
  app.post(
    '/api/v1/ecosystem/visa/milestones',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = milestoneCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid application milestone payload.');
      }
      const record = await visa.createMilestone(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ milestone: record });
    },
  );

  app.get(
    '/api/v1/ecosystem/visa/milestones',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const milestones = visa.listMilestones(req.auth!.userId);
      return reply.send({ count: milestones.length, milestones });
    },
  );

  app.patch(
    '/api/v1/ecosystem/visa/milestones/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = milestonePatchSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid milestone patch payload.');
      }
      const updated = await visa.updateMilestone(
        req.auth!.userId,
        id,
        parsed.data,
        req.correlationId,
      );
      return reply.send({ milestone: updated });
    },
  );
}
