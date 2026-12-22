import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import type { EducationGuidanceService } from './education-service.js';

const profileSchema = z.object({
  ageGroup: z.enum(['UNDER_18', 'ADULT']),
  educationLevel: z.enum(['HIGH_SCHOOL', 'BACHELOR', 'MASTER', 'PHD']),
  currentField: z.string().min(2).max(160),
  interests: z.array(z.string().min(1).max(60)).max(12).default([]),
  targetCountries: z.array(z.string().min(2).max(60)).max(8).default([]),
  preferredLanguage: z.enum(['fa', 'en']).default('fa'),
});

const compareMajorsSchema = z.object({
  majorCodes: z.array(z.string().min(2).max(64)).min(2).max(4),
  interests: z.array(z.string().max(60)).max(10).optional(),
});

const studyPlanSchema = z.object({
  title: z.string().min(2).max(160),
  subjects: z.array(z.string().min(1).max(80)).min(1).max(10),
  hoursPerDay: z.number().min(0.5).max(14),
  daysPerWeek: z.number().int().min(1).max(7),
  horizonWeeks: z.number().int().min(1).max(52),
  language: z.enum(['fa', 'en']).default('fa'),
  notes: z.string().max(2000).optional(),
});

const examPrepSchema = z.object({
  examName: z.string().min(2).max(120),
  weeksRemaining: z.number().int().min(1).max(52),
  hoursPerWeek: z.number().min(1).max(80),
  language: z.enum(['fa', 'en']).default('fa'),
  targetDate: z.string().max(40).nullable().optional(),
});

const documentSchema = z.object({
  documentType: z.enum([
    'SOP',
    'MOTIVATION_LETTER',
    'ACADEMIC_CV',
    'STUDY_PLAN_LETTER',
    'RECOMMENDATION_GUIDE',
  ]),
  targetProgram: z.string().min(2).max(200),
  language: z.enum(['fa', 'en']).default('fa'),
  userContext: z.string().min(5).max(3000),
});

const goalSchema = z.object({
  title: z.string().min(2).max(160),
  category: z.enum(['PATH_SELECTION', 'EXAM', 'LANGUAGE', 'APPLICATION', 'RESEARCH', 'COURSEWORK']),
  targetDate: z.string().max(40).nullable().optional(),
});

const updateGoalSchema = z.object({
  progressPct: z.number().min(0).max(100),
});

const logProgressSchema = z.object({
  subject: z.string().min(1).max(120),
  moduleCode: z.string().min(2).max(80).default('study-plan-generation'),
  minutesStudied: z.number().int().min(5).max(720),
  reflection: z.string().max(1500).optional(),
});

export function registerEducationRoutes(
  app: FastifyInstance,
  education: EducationGuidanceService,
  authService: AuthenticationService,
): void {
  // Public overview (optional auth enriches tier & learner summary)
  app.get('/api/v1/ecosystem/education/overview', async (req, reply) => {
    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        userId = null;
      }
    }
    return reply.send(await education.getOverview(userId));
  });

  // Public major catalog
  app.get('/api/v1/ecosystem/education/majors', async (_req, reply) => {
    const majors = education.listMajors();
    return reply.send({ count: majors.length, majors });
  });

  // Student Profile (owner-isolated, minor safeguards, PII minimization)
  app.get(
    '/api/v1/ecosystem/education/profile',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send({ profile: education.getStudentProfile(req.auth!.userId) });
    },
  );

  app.put(
    '/api/v1/ecosystem/education/profile',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = profileSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid student profile payload.');
      }
      const profile = await education.upsertStudentProfile(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.send({ profile });
    },
  );

  // Right to delete all student records & personal academic data
  app.delete(
    '/api/v1/ecosystem/education/data',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(await education.deleteAllStudentData(req.auth!.userId, req.correlationId));
    },
  );

  // Module 3: Major & field comparison (PLUS+)
  app.post(
    '/api/v1/ecosystem/education/majors/compare',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = compareMajorsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Select between 2 and 4 majors to compare.');
      }
      return reply.send(
        await education.compareMajors(req.auth!.userId, parsed.data.majorCodes, parsed.data.interests),
      );
    },
  );

  // Module 4 & 11: Official university & study-abroad research (PLUS general, PRO detailed comparison)
  app.get(
    '/api/v1/ecosystem/education/universities',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const q = req.query as {
        region?: string;
        degreeLevel?: 'HIGH_SCHOOL' | 'BACHELOR' | 'MASTER' | 'PHD';
        detailed?: string;
      };
      return reply.send(
        await education.researchUniversities(req.auth!.userId, {
          region: q.region,
          degreeLevel: q.degreeLevel,
          detailedComparison: q.detailed === 'true',
        }),
      );
    },
  );

  // Module 5: Official scholarship discovery (PRO only)
  app.get(
    '/api/v1/ecosystem/education/scholarships',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const q = req.query as {
        region?: string;
        degreeLevel?: 'HIGH_SCHOOL' | 'BACHELOR' | 'MASTER' | 'PHD';
      };
      return reply.send(
        await education.discoverScholarships(req.auth!.userId, {
          region: q.region,
          degreeLevel: q.degreeLevel,
        }),
      );
    },
  );

  // Module 6: Study plan generator (PLUS <=8 weeks, PRO long-term >8 weeks)
  app.post(
    '/api/v1/ecosystem/education/study-plans',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = studyPlanSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid study plan parameters.');
      }
      const plan = await education.generateStudyPlan(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ plan });
    },
  );

  app.get(
    '/api/v1/ecosystem/education/study-plans',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const plans = education.listStudyPlans(req.auth!.userId);
      return reply.send({ count: plans.length, plans });
    },
  );

  app.get(
    '/api/v1/ecosystem/education/study-plans/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      return reply.send({ plan: education.getStudyPlan(req.auth!.userId, id) });
    },
  );

  // Module 7: Exam preparation roadmap (PLUS+)
  app.post(
    '/api/v1/ecosystem/education/exam-prep',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = examPrepSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid exam preparation parameters.');
      }
      const roadmap = await education.generateExamPrepPlan(req.auth!.userId, parsed.data);
      return reply.status(201).send({ roadmap });
    },
  );

  // Module 8: Language learning pathways (PLUS+)
  app.get(
    '/api/v1/ecosystem/education/language-pathways',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(await education.getLanguagePathways(req.auth!.userId));
    },
  );

  // Module 9 & 12: Academic CV & application document frameworks (PRO only + integrity guard)
  app.post(
    '/api/v1/ecosystem/education/documents',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = documentSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid academic document payload.');
      }
      const document = await education.createDocumentDraft(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ document });
    },
  );

  app.get(
    '/api/v1/ecosystem/education/documents',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const documents = education.listDocuments(req.auth!.userId);
      return reply.send({ count: documents.length, documents });
    },
  );

  app.delete(
    '/api/v1/ecosystem/education/documents/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      return reply.send(education.deleteDocument(req.auth!.userId, id));
    },
  );

  // Module 10: Research skills guidance (PLUS basic, PRO advanced)
  app.get(
    '/api/v1/ecosystem/education/research-skills',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const q = req.query as { level?: string };
      const level = q.level === 'ADVANCED' ? 'ADVANCED' : 'BASIC';
      return reply.send(await education.getResearchSkillsGuide(req.auth!.userId, level));
    },
  );

  // Module 14: Educational goal management (PLUS+)
  app.post(
    '/api/v1/ecosystem/education/goals',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = goalSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid goal payload.');
      }
      const goal = await education.createGoal(req.auth!.userId, parsed.data, req.correlationId);
      return reply.status(201).send({ goal });
    },
  );

  app.get(
    '/api/v1/ecosystem/education/goals',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const goals = education.listGoals(req.auth!.userId);
      return reply.send({ count: goals.length, goals });
    },
  );

  app.patch(
    '/api/v1/ecosystem/education/goals/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = updateGoalSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid progress percentage.');
      }
      return reply.send({ goal: education.updateGoalProgress(req.auth!.userId, id, parsed.data.progressPct) });
    },
  );

  app.delete(
    '/api/v1/ecosystem/education/goals/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      return reply.send(education.deleteGoal(req.auth!.userId, id));
    },
  );

  // Module 13: Learning progress tracking (PLUS+)
  app.post(
    '/api/v1/ecosystem/education/progress',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = logProgressSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid study progress payload.');
      }
      const log = await education.logProgressSession(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ log });
    },
  );

  app.get(
    '/api/v1/ecosystem/education/progress',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(education.getProgressSummarySync(req.auth!.userId));
    },
  );
}
