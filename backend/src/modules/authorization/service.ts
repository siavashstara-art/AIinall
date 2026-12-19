import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../configuration/errors.js';
import type { AuditLogService } from '../audit-logs/service.js';
import type { DataStore } from '../database/types.js';

export interface AuthContext {
  userId: string;
  email: string;
  sessionId: string;
  authType?: 'session' | 'api_key';
  apiKeyId?: string | null;
  roles: string[];
  permissions: string[];
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext;
    correlationId: string;
  }
}

export class AuthorizationService {
  constructor(
    private readonly store: DataStore,
    private readonly audit: AuditLogService,
  ) {}

  public async hasPermission(userId: string, permissionCode: string): Promise<boolean> {
    const permissions = await this.store.getUserPermissionCodes(userId);
    return permissions.includes(permissionCode);
  }

  public requirePermission(permissionCode: string) {
    return async (req: FastifyRequest, _reply: FastifyReply): Promise<void> => {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
      }
      if (!req.auth.permissions.includes(permissionCode)) {
        await this.audit.record({
          actorUserId: req.auth.userId,
          action: 'authorization.denied',
          resourceType: 'permission',
          resourceId: permissionCode,
          correlationId: req.correlationId,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'] ?? null,
          outcome: 'DENIED',
          metadata: { requiredPermission: permissionCode, path: req.url },
        });
        throw new AppError(403, 'FORBIDDEN', 'Insufficient permissions for this operation.');
      }
    };
  }
}
