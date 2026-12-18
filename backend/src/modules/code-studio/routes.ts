import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthenticationService } from '../authentication/service.js';
import type { AuthorizationService } from '../authorization/service.js';
import { AppError } from '../configuration/errors.js';
import { PERMISSION_CODES } from '../database/seeds.js';
import type { SubscriptionTierCode } from '../database/types.js';
import { formatOAuthStateSetCookie } from './github.js';
import type { CodeStudioService } from './service.js';

const tierCodeSchema = z.enum(['FREE', 'BASIC_GO', 'PLUS', 'PRO']);

const createWorkspaceSchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(300).optional(),
  primaryLanguage: z.string().min(1).max(40).optional(),
  template: z.enum(['node-ts-bugfix', 'python-unittest', 'blank']).optional(),
  initialFiles: z
    .array(
      z.object({
        path: z.string().min(1).max(200),
        content: z.string().max(512 * 1024),
      }),
    )
    .max(50)
    .optional(),
});

const saveFileSchema = z.object({
  path: z.string().min(1).max(240),
  content: z.string().max(512 * 1024),
  summary: z.string().max(200).optional(),
});

const pathBodySchema = z.object({
  path: z.string().min(1).max(240),
});

const uploadFilesSchema = z.object({
  files: z
    .array(
      z.object({
        path: z.string().min(1).max(240),
        content: z.string().max(512 * 1024),
      }),
    )
    .min(1)
    .max(40),
});

const runCommandSchema = z.object({
  command: z.string().min(1).max(240),
});

const agentAnalyzeSchema = z.object({
  prompt: z.string().min(2).max(6000),
  activeFilePath: z.string().max(240).optional(),
  preferredModelCode: z.string().max(80).optional(),
  fallbackModelCode: z.string().max(80).optional(),
  locale: z.string().max(12).optional(),
  latestTerminalOutput: z.string().max(8000).optional(),
});

const applyPatchSchema = z.object({
  summary: z.string().min(1).max(240),
  approvedByUser: z.boolean(),
  edits: z
    .array(
      z.object({
        path: z.string().min(1).max(240),
        newContent: z.string().max(512 * 1024),
      }),
    )
    .min(1)
    .max(25),
});

const researchSchema = z.object({
  query: z.string().min(3).max(500),
  locale: z.string().max(12).optional(),
});

const memoryPatchSchema = z.object({
  addDecision: z
    .object({
      title: z.string().min(2).max(120),
      detail: z.string().min(2).max(500),
    })
    .optional(),
  addTask: z
    .object({
      title: z.string().min(2).max(160),
    })
    .optional(),
  toggleTaskId: z.string().min(1).max(100).optional(),
});

const githubImportSchema = z.object({
  owner: z.string().min(1).max(100),
  repo: z.string().min(1).max(100),
  branch: z.string().min(1).max(120).optional(),
});

const githubPushPrSchema = z.object({
  workingBranch: z.string().min(1).max(120).optional(),
  commitMessage: z.string().min(3).max(200),
  filePaths: z.array(z.string().min(1).max(240)).min(1).max(25),
  confirmCreatePr: z.boolean(),
  prTitle: z.string().max(160).optional(),
  prBody: z.string().max(4000).optional(),
});

const updateCodeStudioPolicySchema = z
  .object({
    enabled: z.boolean().optional(),
    maxWorkspaces: z.number().int().min(0).max(200).optional(),
    maxRepoSizeMb: z.number().int().min(1).max(5000).optional(),
    maxSessionsPerDay: z.number().int().min(0).max(5000).optional(),
    maxSandboxRunsPerDay: z.number().int().min(0).max(10000).optional(),
    maxRunTimeoutSec: z.number().int().min(5).max(300).optional(),
    maxParallelTasks: z.number().int().min(1).max(16).optional(),
    priorityWeight: z.number().int().min(1).max(1000).optional(),
    webResearchEnabled: z.boolean().optional(),
    githubEnabled: z.boolean().optional(),
    allowedModelCodes: z.array(z.string().min(2).max(80)).max(20).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one Code Studio policy field must be provided.',
  });

export function registerCodeStudioRoutes(
  app: FastifyInstance,
  codeStudio: CodeStudioService,
  authService: AuthenticationService,
  authzService: AuthorizationService,
): void {
  const userAuth = [
    authService.authenticate,
    authzService.requirePermission(PERMISSION_CODES.WALLET_READ),
  ];

  const metaFromReq = (req: {
    auth?: { userId: string };
    correlationId: string;
    ip: string;
    headers: Record<string, unknown>;
  }) => ({
    actorUserId: req.auth!.userId,
    correlationId: req.correlationId,
    ipAddress: req.ip,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  });

  // ---- Entitlement & Workspaces ----

  app.get('/api/v1/code-studio/entitlement', { preHandler: userAuth }, async (req) => {
    return codeStudio.getEntitlementSummary(req.auth!.userId);
  });

  app.get('/api/v1/code-studio/workspaces', { preHandler: userAuth }, async (req) => {
    const workspaces = await codeStudio.listWorkspaces(req.auth!.userId);
    return { workspaces };
  });

  app.post('/api/v1/code-studio/workspaces', { preHandler: userAuth }, async (req, reply) => {
    const parsed = createWorkspaceSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid workspace creation payload.', {
        issues: parsed.error.issues,
      });
    }
    const created = await codeStudio.createWorkspace(req.auth!.userId, parsed.data, metaFromReq(req));
    return reply.status(201).send(created);
  });

  app.get('/api/v1/code-studio/workspaces/:id', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return codeStudio.getWorkspaceDetail(req.auth!.userId, id);
  });

  app.delete('/api/v1/code-studio/workspaces/:id', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    await codeStudio.deleteWorkspace(req.auth!.userId, id, metaFromReq(req));
    return { deleted: true };
  });

  // ---- Files, Search, Upload, Export ----

  app.get('/api/v1/code-studio/workspaces/:id/file', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const query = req.query as { path?: string };
    if (!query.path) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Query parameter `path` is required.');
    }
    return codeStudio.readWorkspaceFile(req.auth!.userId, id, query.path);
  });

  app.post('/api/v1/code-studio/workspaces/:id/file', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const parsed = saveFileSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid file save payload.', {
        issues: parsed.error.issues,
      });
    }
    return codeStudio.saveWorkspaceFile(req.auth!.userId, id, parsed.data);
  });

  app.post('/api/v1/code-studio/workspaces/:id/mkdir', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const parsed = pathBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid directory path payload.');
    }
    return codeStudio.createWorkspaceDirectory(req.auth!.userId, id, parsed.data.path);
  });

  app.delete('/api/v1/code-studio/workspaces/:id/path', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const query = req.query as { path?: string };
    if (!query.path) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Query parameter `path` is required.');
    }
    return codeStudio.deleteWorkspacePath(req.auth!.userId, id, query.path);
  });

  app.get('/api/v1/code-studio/workspaces/:id/search', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const query = req.query as { q?: string };
    return codeStudio.searchWorkspace(req.auth!.userId, id, query.q ?? '');
  });

  app.post('/api/v1/code-studio/workspaces/:id/upload', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const parsed = uploadFilesSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid file upload payload.', {
        issues: parsed.error.issues,
      });
    }
    return codeStudio.uploadWorkspaceFiles(req.auth!.userId, id, parsed.data.files);
  });

  app.get('/api/v1/code-studio/workspaces/:id/export', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return codeStudio.exportWorkspaceBundle(req.auth!.userId, id);
  });

  // ---- Sandboxed Execution & Testing ----

  app.post('/api/v1/code-studio/workspaces/:id/run', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const parsed = runCommandSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid sandbox command payload.');
    }
    return codeStudio.runSandboxCommand(req.auth!.userId, id, parsed.data.command, metaFromReq(req));
  });

  // ---- AI Coding Agent, Diff Approval, Rollback, Technical Research & Memory ----

  app.post('/api/v1/code-studio/workspaces/:id/agent', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const parsed = agentAnalyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid AI coding agent prompt payload.', {
        issues: parsed.error.issues,
      });
    }
    return codeStudio.runCodingAgent(req.auth!.userId, id, parsed.data, metaFromReq(req));
  });

  app.post('/api/v1/code-studio/workspaces/:id/apply-patch', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const parsed = applyPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid patch approval payload.', {
        issues: parsed.error.issues,
      });
    }
    return codeStudio.applyApprovedPatch(req.auth!.userId, id, parsed.data, metaFromReq(req));
  });

  app.post('/api/v1/code-studio/workspaces/:id/rollback/:changeId', { preHandler: userAuth }, async (req) => {
    const { id, changeId } = req.params as { id: string; changeId: string };
    return codeStudio.rollbackChange(req.auth!.userId, id, changeId, metaFromReq(req));
  });

  app.post('/api/v1/code-studio/workspaces/:id/research', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const parsed = researchSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid technical research query.');
    }
    return codeStudio.researchTechnicalDocs(req.auth!.userId, id, parsed.data);
  });

  app.patch('/api/v1/code-studio/workspaces/:id/memory', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const parsed = memoryPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid workspace memory payload.');
    }
    return codeStudio.updateWorkspaceMemory(req.auth!.userId, id, parsed.data);
  });

  // ---- GitHub OAuth & Repository Actions ----

  app.get('/api/v1/code-studio/github/status', { preHandler: userAuth }, async (req) => {
    return codeStudio.github.getStatus(req.auth!.userId);
  });

  app.get('/api/v1/code-studio/github/auth-url', { preHandler: userAuth }, async (req, reply) => {
    const { authUrl, stateNonce, redirectUri } = await codeStudio.getGitHubAuthUrl(req.auth!.userId);
    reply.header('Set-Cookie', formatOAuthStateSetCookie(stateNonce, 600));
    return { url: authUrl, redirectUri };
  });

  app.post('/api/v1/code-studio/github/disconnect', { preHandler: userAuth }, async (req) => {
    codeStudio.github.disconnect(req.auth!.userId);
    return { connected: false };
  });

  app.get('/api/v1/code-studio/github/repos', { preHandler: userAuth }, async (req) => {
    const repos = await codeStudio.listGitHubRepositories(req.auth!.userId);
    return { repos };
  });

  app.post('/api/v1/code-studio/github/import', { preHandler: userAuth }, async (req, reply) => {
    const parsed = githubImportSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid GitHub repository import payload.');
    }
    const result = await codeStudio.importGitHubRepository(req.auth!.userId, parsed.data, metaFromReq(req));
    return reply.status(201).send(result);
  });

  app.get('/api/v1/code-studio/workspaces/:id/github/issues', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return codeStudio.listWorkspaceGitHubIssues(req.auth!.userId, id);
  });

  app.post('/api/v1/code-studio/workspaces/:id/github/push-pr', { preHandler: userAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const parsed = githubPushPrSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid GitHub branch/PR payload.', {
        issues: parsed.error.issues,
      });
    }
    return codeStudio.pushWorkspaceChangesToGitHub(req.auth!.userId, id, parsed.data, metaFromReq(req));
  });

  // ---- Admin Tier Policy Management ----

  app.get(
    '/api/v1/admin/code-studio/policies',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_CODE_STUDIO_MANAGE),
      ],
    },
    async () => {
      return codeStudio.listPoliciesForAdmin();
    },
  );

  app.patch(
    '/api/v1/admin/code-studio/policies/:tierCode',
    {
      preHandler: [
        authService.authenticate,
        authzService.requirePermission(PERMISSION_CODES.ADMIN_CODE_STUDIO_MANAGE),
      ],
    },
    async (req) => {
      const params = req.params as { tierCode: string };
      const tierParsed = tierCodeSchema.safeParse(params.tierCode);
      if (!tierParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subscription tierCode.');
      }

      const bodyParsed = updateCodeStudioPolicySchema.safeParse(req.body);
      if (!bodyParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid Code Studio tier policy payload.', {
          issues: bodyParsed.error.issues,
        });
      }

      const policy = await codeStudio.updateTierPolicy(
        tierParsed.data as SubscriptionTierCode,
        bodyParsed.data,
        metaFromReq(req),
      );
      return { policy };
    },
  );
}
