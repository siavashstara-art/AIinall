import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuditLogService } from '../audit-logs/service.js';
import type { AuthenticationService } from '../authentication/service.js';
import { AppError } from '../configuration/errors.js';
import type { DataStore } from '../database/types.js';

const updateMeSchema = z.object({
  displayName: z.string().min(2).max(100).optional(),
  locale: z.enum(['fa', 'ar', 'en', 'es', 'fr']).optional(),
});

export class UsersService {
  constructor(
    private readonly store: DataStore,
    private readonly audit: AuditLogService,
  ) {}

  public async getProfile(userId: string) {
    const user = await this.store.findUserById(userId);
    if (!user) throw new AppError(404, 'NOT_FOUND', 'User profile not found.');
    const roles = await this.store.getUserRoleCodes(userId);
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      locale: user.locale,
      isActive: user.isActive,
      roles,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }

  public async updateProfile(
    userId: string,
    patch: { displayName?: string; locale?: 'fa' | 'ar' | 'en' | 'es' | 'fr' },
    meta: { correlationId: string; ipAddress: string | null; userAgent: string | null },
  ) {
    const updated = await this.store.runTransaction(async (tx) => {
      const next = await tx.updateUser(userId, {
        ...(patch.displayName ? { displayName: patch.displayName.trim() } : {}),
        ...(patch.locale ? { locale: patch.locale } : {}),
      });
      await this.audit.record(
        {
          actorUserId: userId,
          action: 'users.profile.update',
          resourceType: 'user',
          resourceId: userId,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          outcome: 'SUCCESS',
          metadata: { fields: Object.keys(patch) },
        },
        tx,
      );
      return next;
    });
    const roles = await this.store.getUserRoleCodes(userId);
    return {
      id: updated.id,
      email: updated.email,
      displayName: updated.displayName,
      locale: updated.locale,
      isActive: updated.isActive,
      roles,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }
}

export function registerUsersRoutes(
  app: FastifyInstance,
  usersService: UsersService,
  authService: AuthenticationService,
): void {
  app.get('/api/v1/users/me', { preHandler: [authService.authenticate] }, async (req) => {
    return usersService.getProfile(req.auth!.userId);
  });

  app.patch('/api/v1/users/me', { preHandler: [authService.authenticate] }, async (req) => {
    const parsed = updateMeSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid profile update payload.', {
        issues: parsed.error.issues,
      });
    }
    return usersService.updateProfile(req.auth!.userId, parsed.data, {
      correlationId: req.correlationId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] ?? null,
    });
  });
}
