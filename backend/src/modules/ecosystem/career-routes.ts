import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import type { CareerDevelopmentService } from './career-department.js';

const privacySchema = z.object({
  allowMemory: z.boolean(),
  allowModelTraining: z.boolean(),
});

const assessSchema = z.object({
  interests: z.array(z.string().min(1).max(60)).max(15).default([]),
  currentSkills: z.array(z.string().min(1).max(60)).max(40).default([]),
  targetRole: z.string().min(2).max(120),
  yearsExperience: z.number().min(0).max(50).default(0),
  language: z.enum(['fa', 'en']).default('fa'),
});

const resumeSchema = z.object({
  versionLabel: z.string().min(2).max(80),
  language: z.enum(['fa', 'en']).default('fa'),
  fullName: z.string().min(2).max(120),
  headline: z.string().min(2).max(160),
  email: z.string().max(160).default(''),
  location: z.string().max(120).default(''),
  summary: z.string().min(10).max(2000),
  skills: z.array(z.string().min(1).max(60)).max(40).default([]),
  experiences: z
    .array(
      z.object({
        role: z.string().min(2).max(120),
        organization: z.string().min(1).max(120),
        period: z.string().min(2).max(60),
        highlights: z.array(z.string().min(2).max(400)).max(10).default([]),
      }),
    )
    .max(20)
    .default([]),
  education: z
    .array(
      z.object({
        degree: z.string().min(2).max(120),
        institution: z.string().min(2).max(140),
        year: z.string().min(2).max(20),
      }),
    )
    .max(10)
    .default([]),
  targetJobTitle: z.string().max(120).nullable().optional().transform((v) => v ?? null),
});

const resumePatchSchema = z.object({
  versionLabel: z.string().min(2).max(80).optional(),
  language: z.enum(['fa', 'en']).optional(),
  fullName: z.string().min(2).max(120).optional(),
  headline: z.string().min(2).max(160).optional(),
  email: z.string().max(160).optional(),
  location: z.string().max(120).optional(),
  summary: z.string().min(10).max(2000).optional(),
  skills: z.array(z.string().min(1).max(60)).max(40).optional(),
  experiences: z
    .array(
      z.object({
        role: z.string().min(2).max(120),
        organization: z.string().min(1).max(120),
        period: z.string().min(2).max(60),
        highlights: z.array(z.string().min(2).max(400)).max(10).default([]),
      }),
    )
    .max(20)
    .optional(),
  education: z
    .array(
      z.object({
        degree: z.string().min(2).max(120),
        institution: z.string().min(2).max(140),
        year: z.string().min(2).max(20),
      }),
    )
    .max(10)
    .optional(),
  targetJobTitle: z.string().max(120).nullable().optional(),
});

const coverLetterSchema = z.object({
  language: z.enum(['fa', 'en']).default('fa'),
  fullName: z.string().min(2).max(120),
  targetCompany: z.string().min(1).max(120),
  targetRole: z.string().min(2).max(120),
  keyStrengths: z.array(z.string().min(2).max(200)).min(1).max(8),
  motivation: z.string().min(15).max(2000),
});

const jdAnalyzeSchema = z.object({
  jobDescription: z.string().min(15).max(8000),
  userSkills: z.array(z.string().min(1).max(60)).max(40).default([]),
  resumeId: z.string().max(120).optional(),
  detailed: z.boolean().optional(),
});

const interviewStartSchema = z.object({
  profession: z.string().min(2).max(120),
  interviewType: z.enum(['TECHNICAL', 'BEHAVIORAL', 'HR', 'EXECUTIVE']),
  language: z.enum(['fa', 'en']).default('fa'),
});

const interviewAnswerSchema = z.object({
  questionId: z.string().min(1).max(32),
  answer: z.string().min(5).max(3000),
});

const applicationSchema = z.object({
  company: z.string().min(1).max(120),
  roleTitle: z.string().min(2).max(120),
  market: z.enum(['DOMESTIC', 'INTERNATIONAL', 'FREELANCE']).default('DOMESTIC'),
  status: z.enum(['SAVED', 'APPLIED', 'INTERVIEW', 'OFFER', 'REJECTED']).optional(),
  matchScorePct: z.number().min(0).max(100).nullable().optional(),
  notes: z.string().max(1000).optional(),
});

const freelanceRateSchema = z.object({
  monthlyIncomeTarget: z.number().min(0).max(1_000_000_000),
  monthlyExpenses: z.number().min(0).max(1_000_000_000).default(0),
  taxAndBufferPct: z.number().min(0).max(60).default(20),
  billableHoursPerWeek: z.number().min(1).max(80),
  weeksPerMonth: z.number().min(1).max(4.5).default(4),
  currency: z.string().min(2).max(16).default('USD'),
});

export function registerCareerRoutes(
  app: FastifyInstance,
  career: CareerDevelopmentService,
  authService: AuthenticationService,
): void {
  app.get('/api/v1/ecosystem/career/overview', async (req, reply) => {
    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        userId = null;
      }
    }
    return reply.send(await career.getOverview(userId));
  });

  // Privacy, memory, consent, export, delete rights (available to FREE, PLUS, PRO equally)
  app.get(
    '/api/v1/ecosystem/career/privacy',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send({ preferences: career.getPrivacyPreferences(req.auth!.userId) });
    },
  );

  app.put(
    '/api/v1/ecosystem/career/privacy',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = privacySchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid privacy preferences payload.');
      return reply.send({
        preferences: await career.updatePrivacyPreferences(req.auth!.userId, parsed.data, req.correlationId),
      });
    },
  );

  app.get(
    '/api/v1/ecosystem/career/export',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(career.exportAllUserData(req.auth!.userId));
    },
  );

  app.delete(
    '/api/v1/ecosystem/career/data',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(await career.deleteAllUserData(req.auth!.userId, req.correlationId));
    },
  );

  // Career Assessment (PLUS+)
  app.post(
    '/api/v1/ecosystem/career/assess',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = assessSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid assessment payload.');
      return reply.send(await career.assessCareerPath(req.auth!.userId, parsed.data));
    },
  );

  // Resume Studio (PLUS max 2 versions, PRO unlimited) + real file export
  app.post(
    '/api/v1/ecosystem/career/resumes',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = resumeSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid resume payload.');
      const resume = await career.createResume(req.auth!.userId, parsed.data, req.correlationId);
      return reply.status(201).send({ resume });
    },
  );

  app.get(
    '/api/v1/ecosystem/career/resumes',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const resumes = career.listResumes(req.auth!.userId);
      return reply.send({ count: resumes.length, resumes });
    },
  );

  app.patch(
    '/api/v1/ecosystem/career/resumes/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = resumePatchSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid resume update payload.');
      return reply.send({ resume: career.updateResume(req.auth!.userId, id, parsed.data) });
    },
  );

  app.get(
    '/api/v1/ecosystem/career/resumes/:id/export',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const q = req.query as { format?: string };
      const format = q.format === 'txt' ? 'txt' : q.format === 'json' ? 'json' : 'md';
      const file = career.exportResumeFile(req.auth!.userId, id, format);
      return reply
        .header('Content-Type', file.contentType)
        .header('Content-Disposition', `attachment; filename="${file.filename}"`)
        .send(file.body);
    },
  );

  app.delete(
    '/api/v1/ecosystem/career/resumes/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      return reply.send(career.deleteResume(req.auth!.userId, id));
    },
  );

  // Cover Letters
  app.post(
    '/api/v1/ecosystem/career/cover-letters',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = coverLetterSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid cover letter payload.');
      const coverLetter = await career.createCoverLetter(req.auth!.userId, parsed.data, req.correlationId);
      return reply.status(201).send({ coverLetter });
    },
  );

  app.get(
    '/api/v1/ecosystem/career/cover-letters',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const coverLetters = career.listCoverLetters(req.auth!.userId);
      return reply.send({ count: coverLetters.length, coverLetters });
    },
  );

  // Job Description Analyzer
  app.post(
    '/api/v1/ecosystem/career/jd-analyze',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = jdAnalyzeSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid job description payload.');
      return reply.send(await career.analyzeJobDescription(req.auth!.userId, parsed.data));
    },
  );

  // Interview Simulation
  app.post(
    '/api/v1/ecosystem/career/interviews',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = interviewStartSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid interview request.');
      const session = await career.startInterviewSession(req.auth!.userId, parsed.data, req.correlationId);
      return reply.status(201).send({ session });
    },
  );

  app.get(
    '/api/v1/ecosystem/career/interviews',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const sessions = career.listInterviews(req.auth!.userId);
      return reply.send({ count: sessions.length, sessions });
    },
  );

  app.post(
    '/api/v1/ecosystem/career/interviews/:id/answer',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = interviewAnswerSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid interview answer.');
      return reply.send({
        session: career.submitInterviewAnswer(req.auth!.userId, id, parsed.data.questionId, parsed.data.answer),
      });
    },
  );

  // Application Tracker
  app.post(
    '/api/v1/ecosystem/career/applications',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = applicationSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid job application payload.');
      const application = await career.createApplication(req.auth!.userId, parsed.data);
      return reply.status(201).send({ application });
    },
  );

  app.get(
    '/api/v1/ecosystem/career/applications',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const applications = career.listApplications(req.auth!.userId);
      return reply.send({ count: applications.length, applications });
    },
  );

  // Freelance Rate Calculator
  app.post(
    '/api/v1/ecosystem/career/freelance/rate-calculator',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = freelanceRateSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid freelance rate parameters.');
      return reply.send(await career.calculateFreelanceRate(req.auth!.userId, parsed.data));
    },
  );
}
