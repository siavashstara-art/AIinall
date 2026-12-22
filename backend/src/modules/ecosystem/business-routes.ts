import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import type { BusinessTradeService } from './business-department.js';

const unitEconomicsSchema = z.object({
  unitPrice: z.number().min(0).max(1_000_000_000),
  variableCostPerUnit: z.number().min(0).max(1_000_000_000),
  fixedMonthlyCosts: z.number().min(0).max(10_000_000_000),
  expectedMonthlyUnits: z.number().min(0).max(100_000_000),
  currency: z.string().min(2).max(16).default('IRR_TOMAN'),
});

const scenarioSchema = z.object({
  unitPrice: z.number().positive().max(1_000_000_000),
  variableCostPerUnit: z.number().min(0).max(1_000_000_000),
  fixedMonthlyCosts: z.number().min(0).max(10_000_000_000),
  baseMonthlyUnits: z.number().positive().max(100_000_000),
  currency: z.string().min(2).max(16).default('USD'),
});

const businessPlanSchema = z.object({
  title: z.string().min(2).max(160),
  language: z.enum(['fa', 'en']).default('fa'),
  problemStatement: z.string().min(10).max(2000),
  targetCustomer: z.string().min(3).max(1000),
  valueProposition: z.string().min(10).max(2000),
  revenueModel: z.string().min(3).max(1000),
  estimatedMonthlyFixedCost: z.number().min(0).optional(),
  keyAssumptions: z.array(z.string().min(2).max(300)).max(10).optional(),
});

export function registerBusinessRoutes(
  app: FastifyInstance,
  business: BusinessTradeService,
  authService: AuthenticationService,
): void {
  app.get('/api/v1/ecosystem/business/overview', async (req, reply) => {
    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        userId = null;
      }
    }
    return reply.send(await business.getOverview(userId));
  });

  // Pricing, margin & break-even calculator (PLUS+)
  app.post(
    '/api/v1/ecosystem/business/unit-economics',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = unitEconomicsSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid unit economics parameters.');
      return reply.send(await business.calculateUnitEconomics(req.auth!.userId, parsed.data));
    },
  );

  // Scenario Modeling (PRO only)
  app.post(
    '/api/v1/ecosystem/business/scenarios',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = scenarioSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid scenario parameters.');
      return reply.send(await business.runScenarioModeling(req.auth!.userId, parsed.data));
    },
  );

  // Business Plans (PLUS+) + real report export
  app.post(
    '/api/v1/ecosystem/business/plans',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = businessPlanSchema.safeParse(req.body);
      if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid business plan payload.');
      const plan = await business.createBusinessPlan(req.auth!.userId, parsed.data, req.correlationId);
      return reply.status(201).send({ plan });
    },
  );

  app.get(
    '/api/v1/ecosystem/business/plans',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const plans = business.listBusinessPlans(req.auth!.userId);
      return reply.send({ count: plans.length, plans });
    },
  );

  app.get(
    '/api/v1/ecosystem/business/plans/:id/export',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const file = business.exportBusinessPlan(req.auth!.userId, id);
      return reply
        .header('Content-Type', file.contentType)
        .header('Content-Disposition', `attachment; filename="${file.filename}"`)
        .send(file.body);
    },
  );

  app.delete(
    '/api/v1/ecosystem/business/plans/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      return reply.send(business.deleteBusinessPlan(req.auth!.userId, id));
    },
  );

  // Trade documentation & export guidance (PRO only)
  app.get(
    '/api/v1/ecosystem/business/trade-guidance',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const q = req.query as { country?: string };
      const country = (q.country ?? 'International').slice(0, 80);
      return reply.send(await business.getTradeGuidance(req.auth!.userId, country));
    },
  );

  // Qualitative Investment Risk Comparison (PRO only)
  app.get(
    '/api/v1/ecosystem/business/risk-comparison',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(await business.compareInvestmentRisks(req.auth!.userId));
    },
  );

  // Right to erase all user business records (FREE, PLUS, PRO)
  app.delete(
    '/api/v1/ecosystem/business/data',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      return reply.send(await business.deleteAllUserData(req.auth!.userId, req.correlationId));
    },
  );
}
