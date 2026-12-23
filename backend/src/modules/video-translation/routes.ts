import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import type { VideoTranslationService } from './service.js';

const jobCreateSchema = z.object({
  mediaTitle: z.string().min(2).max(120),
  mediaDurationMinutes: z.number().int().min(1).max(180),
  direction: z.enum(['FA_TO_EN', 'EN_TO_FA', 'AUTO_DETECT']).default('AUTO_DETECT'),
  sourceTextSample: z.string().max(2000).optional(),
});

const subtitleUpdateSchema = z.object({
  segments: z.array(
    z.object({
      index: z.number().int().min(1),
      startTime: z.string().min(5).max(20),
      endTime: z.string().min(5).max(20),
      originalText: z.string(),
      translatedText: z.string(),
    }),
  ),
});

export function registerVideoTranslationRoutes(
  app: FastifyInstance,
  videoTranslation: VideoTranslationService,
  authService: AuthenticationService,
): void {
  // Public / Contextual Overview & Quotas
  app.get('/api/v1/video-translation/overview', async (req, reply) => {
    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        userId = null;
      }
    }
    return reply.send(await videoTranslation.getOverview(userId));
  });

  // Create Video Translation Job (PLUS / PRO Quota)
  app.post(
    '/api/v1/video-translation/jobs',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = jobCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid video translation job payload.');
      }
      const job = await videoTranslation.createTranslationJob(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ job });
    },
  );

  // List User Translation Jobs
  app.get(
    '/api/v1/video-translation/jobs',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const jobs = await videoTranslation.listJobs(req.auth!.userId);
      return reply.send({ count: jobs.length, jobs });
    },
  );

  // Get Single Job Detail
  app.get(
    '/api/v1/video-translation/jobs/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const job = await videoTranslation.getJob(req.auth!.userId, id);
      return reply.send({ job });
    },
  );

  // Update / Edit Subtitles
  app.patch(
    '/api/v1/video-translation/jobs/:id/subtitles',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = subtitleUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subtitle segments payload.');
      }
      const job = await videoTranslation.updateJobSubtitles(
        req.auth!.userId,
        id,
        parsed.data.segments,
        req.correlationId,
      );
      return reply.send({ job });
    },
  );
}
