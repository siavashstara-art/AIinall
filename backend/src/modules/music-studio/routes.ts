import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import type { ProMusicStudioService } from './service.js';

const jobCreateSchema = z.object({
  projectTitle: z.string().min(2).max(120),
  genre: z.string().min(2).max(64),
  mood: z.string().min(2).max(64),
  tempoBpm: z.number().int().min(40).max(240).default(120),
  lyrics: z.string().max(3000).optional(),
});

const separationSchema = z.object({
  audioTitle: z.string().min(2).max(120),
  separationMode: z.enum(['VOCAL_REMOVAL', 'INSTRUMENTAL_EXTRACTION']),
});

export function registerMusicStudioRoutes(
  app: FastifyInstance,
  musicStudio: ProMusicStudioService,
  authService: AuthenticationService,
): void {
  // Public Music Studio Overview
  app.get('/api/v1/music-studio/overview', async (req, reply) => {
    let userId: string | null = null;
    if (req.headers.authorization) {
      try {
        await authService.authenticate(req, reply);
        userId = req.auth?.userId ?? null;
      } catch {
        userId = null;
      }
    }
    return reply.send(await musicStudio.getOverview(userId));
  });

  // Create Pro Music Generation Job (PRO)
  app.post(
    '/api/v1/music-studio/jobs',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = jobCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid music generation job payload.');
      }
      const job = await musicStudio.createMusicJob(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ job });
    },
  );

  // List User Music Jobs
  app.get(
    '/api/v1/music-studio/jobs',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const jobs = await musicStudio.listJobs(req.auth!.userId);
      return reply.send({ count: jobs.length, jobs });
    },
  );

  // Get Single Job Detail
  app.get(
    '/api/v1/music-studio/jobs/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const job = await musicStudio.getJob(req.auth!.userId, id);
      return reply.send({ job });
    },
  );

  // Plus Vocal Separation / Instrumental Extraction
  app.post(
    '/api/v1/music-studio/separation',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = separationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid vocal separation payload.');
      }
      const result = await musicStudio.processVocalSeparation(
        req.auth!.userId,
        parsed.data,
        req.correlationId,
      );
      return reply.status(201).send({ separation: result });
    },
  );

  app.get(
    '/api/v1/music-studio/separation',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const separations = await musicStudio.listSeparations(req.auth!.userId);
      return reply.send({ count: separations.length, separations });
    },
  );
}
