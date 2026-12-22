import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type { StoredFileCategory, UnifiedStorageService } from './service.js';

const uploadSchema = z.object({
  category: z.enum([
    'GENERATED_IMAGE',
    'GENERATED_VIDEO',
    'DOCUMENT',
    'USER_UPLOAD',
    'CONVERSATION_ATTACHMENT',
    'GENERATED_FILE',
  ]),
  originalName: z.string().min(1).max(200),
  mimeType: z.string().min(3).max(120),
  contentBase64: z.string().min(1),
  retentionDays: z.number().int().min(1).max(365).optional(),
});

export function registerStorageRoutes(
  app: FastifyInstance,
  storage: UnifiedStorageService,
  authService: AuthenticationService,
  authzService: AuthorizationService,
): void {
  app.post(
    '/api/v1/storage/files',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const parsed = uploadSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid file upload payload.');
      }
      const content = Buffer.from(parsed.data.contentBase64, 'base64');
      const metadata = await storage.storeFile({
        ownerUserId: req.auth!.userId,
        category: parsed.data.category,
        originalName: parsed.data.originalName,
        mimeType: parsed.data.mimeType,
        content,
        retentionDays: parsed.data.retentionDays,
        correlationId: req.correlationId,
      });
      return reply.status(201).send({ file: metadata });
    },
  );

  app.get<{ Querystring: { category?: StoredFileCategory } }>(
    '/api/v1/storage/files',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const files = storage.listFilesForUser(req.auth!.userId, req.query.category);
      return reply.send({ count: files.length, files });
    },
  );

  app.get<{ Params: { id: string } }>(
    '/api/v1/storage/files/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const isAdmin = await authzService.hasPermission(req.auth!.userId, PERMISSION_CODES.ADMIN_CONFIG_MANAGE);
      const metadata = storage.getFileMetadata(req.params.id, req.auth!.userId, isAdmin);
      return reply.send({ file: metadata });
    },
  );

  app.get<{ Params: { id: string } }>(
    '/api/v1/storage/files/:id/content',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const isAdmin = await authzService.hasPermission(req.auth!.userId, PERMISSION_CODES.ADMIN_CONFIG_MANAGE);
      const { metadata, content } = await storage.readFileContent(req.params.id, req.auth!.userId, isAdmin);
      return reply
        .header('Content-Type', metadata.mimeType)
        .header('Content-Disposition', `attachment; filename="${encodeURIComponent(metadata.originalName)}"`)
        .header('X-Content-Type-Options', 'nosniff')
        .header('X-File-SHA256', metadata.sha256)
        .send(content);
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/api/v1/storage/files/:id',
    { preHandler: [authService.authenticate] },
    async (req, reply) => {
      const isAdmin = await authzService.hasPermission(req.auth!.userId, PERMISSION_CODES.ADMIN_CONFIG_MANAGE);
      const result = await storage.deleteFile(req.params.id, req.auth!.userId, req.correlationId, isAdmin);
      return reply.send(result);
    },
  );
}
