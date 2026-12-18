import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuditLogService } from '../audit-logs/service.js';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type { DataStore } from '../database/types.js';
import type { LedgerService } from '../ledger/service.js';

const reconcileBodySchema = z.discriminatedUnion('resolution', [
  z.object({
    resolution: z.literal('SETTLE'),
    actualCostMinor: z
      .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
      .transform((v) => BigInt(v)),
    notes: z.string().min(4).max(500),
    idempotencyKey: z.string().min(8).max(128),
  }),
  z.object({
    resolution: z.literal('RELEASE'),
    notes: z.string().min(4).max(500),
    idempotencyKey: z.string().min(8).max(128),
  }),
]);

export function registerAdministrationRoutes(
  app: FastifyInstance,
  deps: {
    store: DataStore;
    ledger: LedgerService;
    audit: AuditLogService;
    authService: AuthenticationService;
    authzService: AuthorizationService;
  },
): void {
  const { store, ledger, audit, authService, authzService } = deps;

  app.get(
    '/api/v1/admin/audit-logs',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_AUDIT_READ),
      ],
    },
    async (req) => {
      const query = req.query as { limit?: string };
      const limit = query.limit ? Number.parseInt(query.limit, 10) : 50;
      const logs = await audit.listRecent(Number.isFinite(limit) ? limit : 50);
      return {
        auditLogs: logs.map((l) => ({
          ...l,
          createdAt: l.createdAt.toISOString(),
        })),
      };
    },
  );

  app.get(
    '/api/v1/admin/users',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_USERS_READ),
      ],
    },
    async () => {
      const users = await store.listUsers(100);
      return {
        users: users.map((u) => ({
          id: u.id,
          email: u.email,
          displayName: u.displayName,
          locale: u.locale,
          isActive: u.isActive,
          createdAt: u.createdAt.toISOString(),
        })),
      };
    },
  );

  app.get(
    '/api/v1/admin/reconciliation',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.WALLET_RECONCILE),
      ],
    },
    async () => {
      return ledger.generateReconciliationReport();
    },
  );

  app.get(
    '/api/v1/admin/requests/unresolved',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_RECONCILE),
      ],
    },
    async () => {
      const unresolved = await store.listUnresolvedRequests();
      return {
        requests: unresolved.map((r) => ({
          id: r.id,
          userId: r.userId,
          walletId: r.walletId,
          state: r.state,
          reservedAmountMinor: r.reservedAmountMinor.toString(),
          currency: r.currency,
          errorCode: r.errorCode,
          errorMessage: r.errorMessage,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  );

  app.post(
    '/api/v1/admin/requests/:id/reconcile',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_RECONCILE),
      ],
    },
    async (req) => {
      const params = req.params as { id: string };
      const parsed = reconcileBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid reconciliation payload.', {
          issues: parsed.error.issues,
        });
      }

      const meta = {
        actorUserId: req.auth!.userId,
        correlationId: req.correlationId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'] ?? null,
      };

      if (parsed.data.resolution === 'SETTLE') {
        const res = await ledger.settleRequest(
          {
            requestRecordId: params.id,
            actualCostMinor: parsed.data.actualCostMinor,
            idempotencyKey: parsed.data.idempotencyKey,
            reason: `Admin reconciliation settlement: ${parsed.data.notes}`,
            reconciliationNotes: parsed.data.notes,
          },
          meta,
        );
        return {
          requestId: res.request.id,
          state: res.request.state,
          settledAmountMinor: res.request.settledAmountMinor?.toString() ?? null,
          releasedAmountMinor: res.request.releasedAmountMinor?.toString() ?? null,
          replayed: res.replayed,
        };
      }

      const res = await ledger.releaseReservation(
        {
          requestRecordId: params.id,
          idempotencyKey: parsed.data.idempotencyKey,
          reason: `Admin reconciliation release: ${parsed.data.notes}`,
          reconciliationNotes: parsed.data.notes,
        },
        meta,
      );
      return {
        requestId: res.request.id,
        state: res.request.state,
        releasedAmountMinor: res.request.releasedAmountMinor?.toString() ?? null,
        replayed: res.replayed,
      };
    },
  );
}
