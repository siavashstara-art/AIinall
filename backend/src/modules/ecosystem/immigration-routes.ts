import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import {
  OFFICIAL_IMMIGRATION_REGISTRIES,
  OFFICIAL_REPORTING_CHANNELS,
  type ImmigrationProtectionService,
} from './immigration-department.js';

const privacySchema = z.object({
  allowMemory: z.boolean(),
  autoRedactPassportNumbers: z.boolean().optional(),
});

const providerVerifySchema = z.object({
  country: z.string().min(2).max(80),
  providerName: z.string().min(2).max(160),
  claimedLicenseNumber: z.string().min(1).max(80),
});

const scamAnalysisSchema = z.object({
  textToAnalyze: z.string().min(5).max(5000),
});

const contractReviewSchema = z.object({
  contractText: z.string().min(20).max(15000),
});

const fraudReportSchema = z.object({
  targetAgencyName: z.string().min(2).max(160),
  incidentType: z.string().min(2).max(120),
  amountLostMinor: z.string().max(80).optional().nullable(),
  currency: z.string().max(20).optional(),
  timelineNotes: z.string().min(10).max(5000),
});

export function registerImmigrationRoutes(
  app: FastifyInstance,
  immigration: ImmigrationProtectionService,
  authService: AuthenticationService,
): void {
  // Public / Contextual Overview
  app.get('/api/v1/ecosystem/immigration/overview', async (req, reply) => {
    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        userId = null;
      }
    }
    return reply.send(await immigration.getOverview(userId));
  });

  // Official Regulatory Registries
  app.get('/api/v1/ecosystem/immigration/registries', async (_req, reply) => {
    return reply.send({
      count: OFFICIAL_IMMIGRATION_REGISTRIES.length,
      registries: OFFICIAL_IMMIGRATION_REGISTRIES,
    });
  });

  // Official Reporting Channels
  app.get('/api/v1/ecosystem/immigration/reporting-channels', async (_req, reply) => {
    return reply.send({
      count: OFFICIAL_REPORTING_CHANNELS.length,
      channels: OFFICIAL_REPORTING_CHANNELS,
    });
  });

  // Pre-Payment Protection Checklist
  app.get('/api/v1/ecosystem/immigration/protection-checklist', async (_req, reply) => {
    return reply.send(immigration.getUserProtectionChecklist());
  });

  // Privacy & Redaction Preferences
  app.get(
    '/api/v1/ecosystem/immigration/privacy',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send({ preferences: immigration.getPrivacyPreferences(req.auth!.userId) });
    },
  );

  app.put(
    '/api/v1/ecosystem/immigration/privacy',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = privacySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid immigration privacy payload.');
      }
      return reply.send({
        preferences: await immigration.updatePrivacyPreferences(
          req.auth!.userId,
          parsed.data,
          req.correlationId,
        ),
      });
    },
  );

  // Full User Data Export & Right to Erasure
  app.get(
    '/api/v1/ecosystem/immigration/export',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(immigration.exportAllUserData(req.auth!.userId));
    },
  );

  app.delete(
    '/api/v1/ecosystem/immigration/data',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(await immigration.deleteAllUserData(req.auth!.userId, req.correlationId));
    },
  );

  // Module 4: Provider Registry Check (PLUS+)
  app.post(
    '/api/v1/ecosystem/immigration/verify-provider',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = providerVerifySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid provider verification payload.');
      }
      const record = await immigration.verifyServiceProvider(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ verification: record });
    },
  );

  app.get(
    '/api/v1/ecosystem/immigration/verify-provider',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const records = immigration.listProviderChecks(req.auth!.userId);
      return reply.send({ count: records.length, checks: records });
    },
  );

  // Module 5: Scam Warning Analyzer (PLUS+)
  app.post(
    '/api/v1/ecosystem/immigration/scam-analyzer',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = scamAnalysisSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid scam analyzer payload.');
      }
      return reply.send(await immigration.analyzeScamText(req.auth!.userId, parsed.data.textToAnalyze));
    },
  );

  // Module 6: Contract & Payment Review (PRO only)
  app.post(
    '/api/v1/ecosystem/immigration/contract-review',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = contractReviewSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid contract review payload.');
      }
      const review = await immigration.reviewContract(
        req.auth!.userId,
        parsed.data.contractText,
        req.correlationId,
      );
      return reply.send({ review });
    },
  );

  // Module 8: Fraud Report Draft & Evidence Pack (PLUS+)
  app.post(
    '/api/v1/ecosystem/immigration/fraud-report',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = fraudReportSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid fraud report draft payload.');
      }
      const report = await immigration.prepareFraudReportDraft(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ report });
    },
  );

  app.get(
    '/api/v1/ecosystem/immigration/fraud-report',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const reports = immigration.listFraudReports(req.auth!.userId);
      return reply.send({ count: reports.length, reports });
    },
  );
}
