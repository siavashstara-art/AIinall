import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type {
  CodeStudioRunRecordEntity,
  CodeStudioRunStatus,
  CodeStudioTierPolicyEntity,
  CodeStudioWorkspaceEntity,
  CodeStudioWorkspaceMemory,
  DataStore,
  SubscriptionTierCode,
} from '../database/types.js';
import { computeTokenCostMinor } from '../ledger/money.js';
import type { LedgerAuditMeta, LedgerService } from '../ledger/service.js';
import type { ModelsService } from '../models/index.js';
import type { ProviderAdapter, ProviderRegistry, TechnicalResearchCitation } from '../providers/contracts.js';
import { GitHubIntegrationClient, type GitHubStatusSummary } from './github.js';
import {
  CodeStudioSandboxManager,
  generateUnifiedDiff,
  type FileDiagnostic,
  type SandboxCommandResult,
  type SearchMatch,
  type StarterTemplateId,
  type WorkspaceTreeNode,
} from './sandbox.js';

export interface ProposedFileEdit {
  path: string;
  explanation: string;
  beforeContent: string;
  afterContent: string;
  unifiedDiff: string;
}

export interface AgentAnalysisResult {
  runId: string;
  providerCode: string;
  modelCode: string;
  upstreamModelId: string;
  fallbackUsed: boolean;
  rootCause: string;
  analysis: string;
  proposedEdits: ProposedFileEdit[];
  recommendedCommands: string[];
  alternativeStrategy: string;
  decisionSuggestion: { title: string; detail: string } | null;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    billedMinor: string;
    settledFromWalletMinor: string;
    currency: 'IRR_TOMAN';
    meteringStatus: string;
  };
  latencyMs: number;
}

export interface TechResearchResult {
  runId: string;
  providerCode: string;
  upstreamModelId: string;
  query: string;
  answer: string;
  citations: TechnicalResearchCitation[];
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    billedMinor: string;
    currency: 'IRR_TOMAN';
  };
  latencyMs: number;
}

export interface CodeStudioEntitlementSummary {
  tierCode: SubscriptionTierCode;
  enabled: boolean;
  policy: ReturnType<typeof serializePolicy>;
  usageToday: {
    agentSessionsUsed: number;
    agentSessionsRemaining: number;
    sandboxRunsUsed: number;
    sandboxRunsRemaining: number;
    activeWorkspaces: number;
    workspacesRemaining: number;
  };
  connectedModels: Array<{
    modelCode: string;
    displayName: string;
    providerCode: string;
    upstreamModelId: string;
    allowedForTier: boolean;
    estimatedCostPerSessionMinor: string;
  }>;
  webResearchAvailable: boolean;
  webResearchProvider: string | null;
  github: GitHubStatusSummary;
  allowedSandboxCommands: string[];
}

function emptyMemory(technologies: string[] = []): CodeStudioWorkspaceMemory {
  return {
    technologies,
    decisions: [],
    activeTasks: [],
    errorHistory: [],
    changeHistory: [],
    testHistory: [],
  };
}

function serializePolicy(p: CodeStudioTierPolicyEntity) {
  return {
    id: p.id,
    tierCode: p.tierCode,
    enabled: p.enabled,
    maxWorkspaces: p.maxWorkspaces,
    maxRepoSizeMb: p.maxRepoSizeMb,
    maxSessionsPerDay: p.maxSessionsPerDay,
    maxSandboxRunsPerDay: p.maxSandboxRunsPerDay,
    maxRunTimeoutSec: p.maxRunTimeoutSec,
    maxParallelTasks: p.maxParallelTasks,
    priorityWeight: p.priorityWeight,
    webResearchEnabled: p.webResearchEnabled,
    githubEnabled: p.githubEnabled,
    allowedModelCodes: [...p.allowedModelCodes],
    updatedByUserId: p.updatedByUserId,
    updatedAt: p.updatedAt.toISOString(),
  };
}

function serializeWorkspace(ws: CodeStudioWorkspaceEntity) {
  return {
    id: ws.id,
    userId: ws.userId,
    name: ws.name,
    description: ws.description,
    primaryLanguage: ws.primaryLanguage,
    sourceType: ws.sourceType,
    githubOwner: ws.githubOwner,
    githubRepo: ws.githubRepo,
    githubBaseBranch: ws.githubBaseBranch,
    githubWorkingBranch: ws.githubWorkingBranch,
    memory: ws.memoryJson,
    createdAt: ws.createdAt.toISOString(),
    updatedAt: ws.updatedAt.toISOString(),
  };
}

function serializeRun(r: CodeStudioRunRecordEntity) {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    runType: r.runType,
    status: r.status,
    command: r.command,
    exitCode: r.exitCode,
    durationMs: r.durationMs,
    modelCode: r.modelCode,
    providerCode: r.providerCode,
    inputTokens: r.inputTokens,
    outputTokens: r.outputTokens,
    billedMinor: r.billedMinor.toString(),
    currency: r.currency,
    requestRecordId: r.requestRecordId,
    summary: r.summary,
    createdAt: r.createdAt.toISOString(),
  };
}

function detectTechnologiesFromFiles(files: Array<{ path: string; content: string }>): string[] {
  const techs = new Set<string>();
  for (const f of files) {
    const lower = f.path.toLowerCase();
    if (lower === 'package.json') {
      techs.add('Node.js');
      try {
        const parsed = JSON.parse(f.content) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
        const deps = { ...parsed.dependencies, ...parsed.devDependencies };
        if (deps['react']) techs.add(`React ${deps['react']}`);
        if (deps['typescript']) techs.add(`TypeScript ${deps['typescript']}`);
        if (deps['fastify']) techs.add(`Fastify ${deps['fastify']}`);
        if (deps['express']) techs.add(`Express ${deps['express']}`);
        if (deps['prisma'] || deps['@prisma/client']) techs.add('Prisma');
        if (deps['vite']) techs.add(`Vite ${deps['vite']}`);
      } catch {
        // Ignore malformed package.json
      }
    }
    if (lower.endsWith('.ts') || lower.endsWith('.tsx')) techs.add('TypeScript');
    if (lower.endsWith('.mjs') || lower.endsWith('.js')) techs.add('JavaScript (ES Modules)');
    if (lower.endsWith('.py')) techs.add('Python 3');
    if (lower.endsWith('.java')) techs.add('Java');
    if (lower.endsWith('.kt') || lower.endsWith('.kts')) techs.add('Kotlin');
    if (lower.endsWith('.sql')) techs.add('SQL');
  }
  return [...techs].slice(0, 12);
}

function parseAgentJsonResponse(rawText: string): {
  rootCause: string;
  analysis: string;
  proposedEdits: Array<{ path: string; explanation: string; newContent: string }>;
  recommendedCommands: string[];
  alternativeStrategy: string;
  decisionSuggestion: { title: string; detail: string } | null;
} {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  let jsonCandidate = cleaned;
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    jsonCandidate = cleaned.slice(firstBrace, lastBrace + 1);
  }

  try {
    const parsed = JSON.parse(jsonCandidate) as Record<string, unknown>;
    const rawEdits = Array.isArray(parsed['proposedEdits']) ? parsed['proposedEdits'] : [];
    const proposedEdits = rawEdits
      .filter(
        (e): e is { path: string; explanation?: string; newContent: string } =>
          Boolean(e && typeof e === 'object' && typeof (e as { path?: unknown }).path === 'string' && typeof (e as { newContent?: unknown }).newContent === 'string'),
      )
      .map((e) => ({
        path: e.path.replace(/^\/+/, ''),
        explanation: typeof e.explanation === 'string' ? e.explanation : 'Proposed code fix',
        newContent: e.newContent,
      }));

    const recommendedCommands = Array.isArray(parsed['recommendedCommands'])
      ? parsed['recommendedCommands'].filter((c): c is string => typeof c === 'string').slice(0, 6)
      : [];

    const rawDecision = parsed['decisionSuggestion'];
    const decisionSuggestion =
      rawDecision &&
      typeof rawDecision === 'object' &&
      typeof (rawDecision as { title?: unknown }).title === 'string' &&
      typeof (rawDecision as { detail?: unknown }).detail === 'string'
        ? {
            title: (rawDecision as { title: string }).title,
            detail: (rawDecision as { detail: string }).detail,
          }
        : null;

    return {
      rootCause:
        typeof parsed['rootCause'] === 'string' && parsed['rootCause'].trim()
          ? parsed['rootCause'].trim()
          : 'Review the analysis below for detected issues.',
      analysis:
        typeof parsed['analysis'] === 'string' && parsed['analysis'].trim()
          ? parsed['analysis'].trim()
          : rawText.trim(),
      proposedEdits,
      recommendedCommands,
      alternativeStrategy:
        typeof parsed['alternativeStrategy'] === 'string' && parsed['alternativeStrategy'].trim()
          ? parsed['alternativeStrategy'].trim()
          : 'If the first patch does not resolve all assertions, run the targeted test command and inspect the exact failing stack trace before applying a narrower fix.',
      decisionSuggestion,
    };
  } catch {
    return {
      rootCause: 'Structured patch JSON was not emitted by the model; presenting raw engineering analysis.',
      analysis: rawText.trim(),
      proposedEdits: [],
      recommendedCommands: [],
      alternativeStrategy: 'Retry with a narrower file selection or run the failing test command first.',
      decisionSuggestion: null,
    };
  }
}

export class CodeStudioService {
  private readonly activeParallelRunsByUser = new Map<string, number>();

  constructor(
    private readonly store: DataStore,
    private readonly models: ModelsService,
    private readonly ledger: LedgerService,
    private readonly providers: ProviderRegistry,
    private readonly audit: AuditLogService,
    public readonly sandbox: CodeStudioSandboxManager,
    public readonly github: GitHubIntegrationClient,
  ) {}

  private async resolveTierAndPolicy(userId: string): Promise<{
    tierCode: SubscriptionTierCode;
    policy: CodeStudioTierPolicyEntity;
  }> {
    const sub = await this.store.findUserSubscription(userId);
    const tierCode: SubscriptionTierCode = sub?.tierCode ?? 'FREE';
    const policy = await this.store.findCodeStudioTierPolicy(tierCode);
    if (!policy) {
      throw new AppError(500, 'INTERNAL_ERROR', `Code Studio policy for tier ${tierCode} is missing.`);
    }
    return { tierCode, policy };
  }

  private async assertCodeStudioEnabled(userId: string): Promise<{
    tierCode: SubscriptionTierCode;
    policy: CodeStudioTierPolicyEntity;
  }> {
    const { tierCode, policy } = await this.resolveTierAndPolicy(userId);
    if (!policy.enabled) {
      throw new AppError(
        403,
        'CODE_STUDIO_TIER_REQUIRED',
        `Code Studio is not enabled for subscription tier ${tierCode}. Upgrade to PLUS or PRO (or adjust tier policy in Admin Settings).`,
        { tierCode, requiredTiers: ['PLUS', 'PRO'] },
      );
    }
    return { tierCode, policy };
  }

  private async assertOwnedWorkspace(userId: string, workspaceId: string): Promise<CodeStudioWorkspaceEntity> {
    const ws = await this.store.findCodeStudioWorkspaceById(workspaceId);
    if (!ws) {
      throw new AppError(404, 'NOT_FOUND', 'Code Studio workspace not found.');
    }
    if (ws.userId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to access another user workspace.');
    }
    return ws;
  }

  private getRolling24hStart(): Date {
    return new Date(Date.now() - 24 * 60 * 60 * 1000);
  }

  private async countDailyRuns(userId: string): Promise<{ agentSessions: number; sandboxRuns: number }> {
    const runs = await this.store.listCodeStudioRunsByUser(userId, this.getRolling24hStart(), 500);
    let agentSessions = 0;
    let sandboxRuns = 0;
    for (const r of runs) {
      if (r.runType === 'AGENT_ANALYSIS' || r.runType === 'TECH_RESEARCH') {
        agentSessions += 1;
      } else {
        sandboxRuns += 1;
      }
    }
    return { agentSessions, sandboxRuns };
  }

  private resolveAdapterAndUpstreamModel(
    modelCode: string,
  ): { adapter: ProviderAdapter; upstreamModelId: string } | null {
    for (const adapter of this.providers.listConnectedAdapters()) {
      const mapped = adapter.supportedModelMap?.[modelCode];
      if (mapped) {
        return { adapter, upstreamModelId: mapped };
      }
    }
    const fallbackAdapter = this.providers.listConnectedAdapters()[0];
    if (!fallbackAdapter) return null;
    return { adapter: fallbackAdapter, upstreamModelId: modelCode };
  }

  private async assertApprovedModelRoute(
    modelCode: string,
    providerCode: string,
    upstreamModelId?: string,
  ): Promise<void> {
    const model = await this.store.findModelByCode(modelCode);
    if (!model) {
      throw new AppError(
        403,
        'PROVIDER_NOT_APPROVED',
        `Model "${modelCode}" is not registered or commercially approved for provider "${providerCode}".`,
        { modelCode, providerCode },
      );
    }
    const routes = await this.store.listRoutesByModelId(model.id);
    const approved = routes.find(
      (r) =>
        r.providerCode === providerCode &&
        (!upstreamModelId || r.upstreamModelId === upstreamModelId) &&
        r.enabled &&
        r.executable &&
        r.commerciallyApprovedAt !== null,
    );
    if (!approved) {
      throw new AppError(
        403,
        'PROVIDER_NOT_APPROVED',
        `Route for model "${modelCode}" on provider "${providerCode}" is not commercially approved and enabled for execution.`,
        { modelCode, providerCode, upstreamModelId: upstreamModelId ?? null },
      );
    }
  }

  public async getEntitlementSummary(userId: string): Promise<CodeStudioEntitlementSummary> {
    const [{ tierCode, policy }, workspaces, daily, catalog] = await Promise.all([
      this.resolveTierAndPolicy(userId),
      this.store.listCodeStudioWorkspacesByUser(userId),
      this.countDailyRuns(userId),
      this.store.listActiveModels(),
    ]);

    const connectedModels: CodeStudioEntitlementSummary['connectedModels'] = [];
    for (const item of catalog) {
      const resolved = this.resolveAdapterAndUpstreamModel(item.model.code);
      if (!resolved) continue;
      // Estimated cost for a typical 3,000 input + 1,200 output token coding agent session
      const estMinor = item.activePricing
        ? computeTokenCostMinor({
            inputTokens: 3000,
            outputTokens: 1200,
            inputPricePer1MMinor: item.activePricing.inputPricePer1MMinor,
            outputPricePer1MMinor: item.activePricing.outputPricePer1MMinor,
            overheadPerReqMinor: item.activePricing.overheadPerReqMinor,
          })
        : 0n;

      connectedModels.push({
        modelCode: item.model.code,
        displayName: item.model.displayName,
        providerCode: resolved.adapter.providerCode,
        upstreamModelId: resolved.upstreamModelId,
        allowedForTier: policy.allowedModelCodes.includes(item.model.code),
        estimatedCostPerSessionMinor: estMinor.toString(),
      });
    }

    const researchAdapter = this.providers.findResearchAdapter();

    return {
      tierCode,
      enabled: policy.enabled,
      policy: serializePolicy(policy),
      usageToday: {
        agentSessionsUsed: daily.agentSessions,
        agentSessionsRemaining: Math.max(0, policy.maxSessionsPerDay - daily.agentSessions),
        sandboxRunsUsed: daily.sandboxRuns,
        sandboxRunsRemaining: Math.max(0, policy.maxSandboxRunsPerDay - daily.sandboxRuns),
        activeWorkspaces: workspaces.length,
        workspacesRemaining: Math.max(0, policy.maxWorkspaces - workspaces.length),
      },
      connectedModels,
      webResearchAvailable: Boolean(researchAdapter) && policy.webResearchEnabled,
      webResearchProvider: researchAdapter?.providerCode ?? null,
      github: this.github.getStatus(userId),
      allowedSandboxCommands: [
        'node --test',
        'node --check <file>',
        'tsc --noEmit',
        'python3 -m unittest discover -s tests',
        'python3 -m py_compile <file>',
        'git status',
        'git diff',
      ],
    };
  }

  public async listWorkspaces(userId: string) {
    const workspaces = await this.store.listCodeStudioWorkspacesByUser(userId);
    return workspaces.map(serializeWorkspace);
  }

  public async createWorkspace(
    userId: string,
    input: {
      name: string;
      description?: string;
      primaryLanguage?: string;
      template?: StarterTemplateId;
      initialFiles?: Array<{ path: string; content: string }>;
    },
    meta: LedgerAuditMeta,
  ) {
    const { policy } = await this.assertCodeStudioEnabled(userId);
    const existing = await this.store.listCodeStudioWorkspacesByUser(userId);
    if (existing.length >= policy.maxWorkspaces) {
      throw new AppError(
        403,
        'CODE_STUDIO_QUOTA_EXCEEDED',
        `Workspace limit (${policy.maxWorkspaces}) reached for your ${policy.tierCode} tier.`,
      );
    }

    const template: StarterTemplateId = input.template ?? 'node-ts-bugfix';
    const workspace = await this.store.createCodeStudioWorkspace({
      userId,
      name: input.name.trim(),
      description: input.description?.trim() ?? '',
      primaryLanguage: input.primaryLanguage?.trim() || (template === 'python-unittest' ? 'python' : 'javascript'),
      sourceType: 'LOCAL',
      githubOwner: null,
      githubRepo: null,
      githubBaseBranch: null,
      githubWorkingBranch: null,
      memoryJson: emptyMemory(),
    });

    await this.sandbox.ensureWorkspaceInitialized(userId, workspace.id, template, input.initialFiles);
    const files = await this.sandbox.readAllTextFiles(userId, workspace.id, 30, 40_000);
    const detectedTechs = detectTechnologiesFromFiles(files);
    const updated = await this.store.updateCodeStudioWorkspace(workspace.id, {
      memoryJson: {
        ...workspace.memoryJson,
        technologies: detectedTechs,
      },
    });

    await this.audit.record({
      actorUserId: meta.actorUserId,
      action: 'code_studio.workspace.create',
      resourceType: 'code_studio_workspace',
      resourceId: updated.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
      outcome: 'SUCCESS',
      metadata: { template, name: updated.name, technologies: detectedTechs },
    });

    const tree = await this.sandbox.listFileTree(userId, updated.id);
    return { workspace: serializeWorkspace(updated), tree };
  }

  public async getWorkspaceDetail(userId: string, workspaceId: string) {
    await this.assertCodeStudioEnabled(userId);
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);
    const [tree, runs, sizeBytes] = await Promise.all([
      this.sandbox.listFileTree(userId, ws.id),
      this.store.listCodeStudioRunsByWorkspace(ws.id, 40),
      this.sandbox.getWorkspaceSizeBytes(userId, ws.id),
    ]);
    return {
      workspace: serializeWorkspace(ws),
      tree,
      runs: runs.map(serializeRun),
      sizeBytes,
    };
  }

  public async deleteWorkspace(userId: string, workspaceId: string, meta: LedgerAuditMeta): Promise<void> {
    await this.assertCodeStudioEnabled(userId);
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);
    await this.sandbox.removeWorkspace(userId, ws.id);
    await this.store.deleteCodeStudioWorkspace(ws.id);
    await this.audit.record({
      actorUserId: meta.actorUserId,
      action: 'code_studio.workspace.delete',
      resourceType: 'code_studio_workspace',
      resourceId: ws.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
      outcome: 'SUCCESS',
      metadata: { name: ws.name },
    });
  }

  public async readWorkspaceFile(userId: string, workspaceId: string, filePath: string) {
    await this.assertCodeStudioEnabled(userId);
    await this.assertOwnedWorkspace(userId, workspaceId);
    return this.sandbox.readFile(userId, workspaceId, filePath);
  }

  public async saveWorkspaceFile(
    userId: string,
    workspaceId: string,
    input: { path: string; content: string; summary?: string },
  ) {
    const { policy } = await this.assertCodeStudioEnabled(userId);
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);
    const written = await this.sandbox.writeFile(
      userId,
      workspaceId,
      input.path,
      input.content,
      policy.maxRepoSizeMb,
    );

    const changeId = crypto.randomUUID();
    const memory: CodeStudioWorkspaceMemory = {
      ...ws.memoryJson,
      changeHistory: [
        {
          id: changeId,
          summary: input.summary?.trim() || `Manual save: ${written.path}`,
          files: [
            {
              path: written.path,
              previousContent: written.previousContent,
              newContent: input.content,
            },
          ],
          appliedAt: new Date().toISOString(),
          rolledBackAt: null,
        },
        ...ws.memoryJson.changeHistory,
      ].slice(0, 30),
    };

    const updatedWs = await this.store.updateCodeStudioWorkspace(ws.id, { memoryJson: memory });
    const tree = await this.sandbox.listFileTree(userId, ws.id);
    return {
      path: written.path,
      sizeBytes: written.sizeBytes,
      unifiedDiff: written.unifiedDiff,
      changeId,
      tree,
      memory: updatedWs.memoryJson,
    };
  }

  public async createWorkspaceDirectory(userId: string, workspaceId: string, dirPath: string): Promise<{ path: string; tree: WorkspaceTreeNode[] }> {
    await this.assertCodeStudioEnabled(userId);
    await this.assertOwnedWorkspace(userId, workspaceId);
    const normalized = await this.sandbox.createDirectory(userId, workspaceId, dirPath);
    const tree = await this.sandbox.listFileTree(userId, workspaceId);
    return { path: normalized, tree };
  }

  public async deleteWorkspacePath(userId: string, workspaceId: string, relPath: string): Promise<{ tree: WorkspaceTreeNode[] }> {
    await this.assertCodeStudioEnabled(userId);
    await this.assertOwnedWorkspace(userId, workspaceId);
    await this.sandbox.deletePath(userId, workspaceId, relPath);
    const tree = await this.sandbox.listFileTree(userId, workspaceId);
    return { tree };
  }

  public async searchWorkspace(userId: string, workspaceId: string, query: string): Promise<{ query: string; matches: SearchMatch[] }> {
    await this.assertCodeStudioEnabled(userId);
    await this.assertOwnedWorkspace(userId, workspaceId);
    const matches = await this.sandbox.searchFiles(userId, workspaceId, query);
    return { query, matches };
  }

  public async uploadWorkspaceFiles(
    userId: string,
    workspaceId: string,
    files: Array<{ path: string; content: string }>,
  ) {
    const { policy } = await this.assertCodeStudioEnabled(userId);
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);
    const uploaded: string[] = [];
    for (const f of files) {
      const res = await this.sandbox.writeFile(userId, workspaceId, f.path, f.content, policy.maxRepoSizeMb);
      uploaded.push(res.path);
    }
    const allFiles = await this.sandbox.readAllTextFiles(userId, workspaceId, 30, 40_000);
    const techs = detectTechnologiesFromFiles(allFiles);
    const updatedWs = await this.store.updateCodeStudioWorkspace(ws.id, {
      memoryJson: { ...ws.memoryJson, technologies: techs },
    });
    const tree = await this.sandbox.listFileTree(userId, workspaceId);
    return { uploaded, tree, memory: updatedWs.memoryJson };
  }

  public async exportWorkspaceBundle(userId: string, workspaceId: string) {
    await this.assertCodeStudioEnabled(userId);
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);
    const files = await this.sandbox.readAllTextFiles(userId, workspaceId, 200, 1_500_000);
    return {
      workspaceName: ws.name,
      exportedAt: new Date().toISOString(),
      fileCount: files.length,
      files,
    };
  }

  /**
   * Executes a real allowlisted command inside the isolated workspace sandbox,
   * enforces daily and parallel quotas, records real exit codes, and updates workspace memory.
   */
  public async runSandboxCommand(
    userId: string,
    workspaceId: string,
    command: string,
    meta: LedgerAuditMeta,
  ): Promise<{
    run: ReturnType<typeof serializeRun>;
    result: SandboxCommandResult;
    memory: CodeStudioWorkspaceMemory;
  }> {
    const { policy } = await this.assertCodeStudioEnabled(userId);
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);

    const daily = await this.countDailyRuns(userId);
    if (daily.sandboxRuns >= policy.maxSandboxRunsPerDay) {
      throw new AppError(
        403,
        'CODE_STUDIO_QUOTA_EXCEEDED',
        `Daily sandbox execution quota (${policy.maxSandboxRunsPerDay}) exceeded for tier ${policy.tierCode}.`,
      );
    }

    const activeCount = this.activeParallelRunsByUser.get(userId) ?? 0;
    if (activeCount >= policy.maxParallelTasks) {
      throw new AppError(
        429,
        'CODE_STUDIO_QUOTA_EXCEEDED',
        `Maximum concurrent sandbox tasks (${policy.maxParallelTasks}) reached for tier ${policy.tierCode}.`,
      );
    }

    this.activeParallelRunsByUser.set(userId, activeCount + 1);
    let execResult: SandboxCommandResult & { runType: 'SANDBOX_BUILD' | 'SANDBOX_TEST' | 'SANDBOX_LINT' | 'SANDBOX_CMD' };
    try {
      execResult = await this.sandbox.executeAllowedCommand(
        userId,
        workspaceId,
        command,
        policy.maxRunTimeoutSec,
      );
    } catch (err) {
      if (err instanceof AppError && err.code === 'COMMAND_NOT_ALLOWED') {
        await this.store.createCodeStudioRunRecord({
          userId,
          workspaceId,
          runType: 'SANDBOX_CMD',
          status: 'BLOCKED',
          command: command.slice(0, 200),
          exitCode: 126,
          durationMs: 0,
          modelCode: null,
          providerCode: null,
          inputTokens: 0,
          outputTokens: 0,
          billedMinor: 0n,
          currency: 'IRR_TOMAN',
          requestRecordId: null,
          summary: err.message,
        });
        await this.audit.record({
          actorUserId: meta.actorUserId,
          action: 'code_studio.sandbox.blocked',
          resourceType: 'code_studio_workspace',
          resourceId: workspaceId,
          correlationId: meta.correlationId,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          outcome: 'DENIED',
          metadata: { command: command.slice(0, 120), reason: err.message },
        });
      }
      throw err;
    } finally {
      const next = (this.activeParallelRunsByUser.get(userId) ?? 1) - 1;
      if (next <= 0) this.activeParallelRunsByUser.delete(userId);
      else this.activeParallelRunsByUser.set(userId, next);
    }

    const status: CodeStudioRunStatus = execResult.timedOut
      ? 'TIMED_OUT'
      : execResult.passed
        ? 'SUCCEEDED'
        : 'FAILED';

    const summary = execResult.passed
      ? `${execResult.command} passed (exit 0 in ${execResult.durationMs}ms)`
      : execResult.timedOut
        ? `${execResult.command} timed out after ${policy.maxRunTimeoutSec}s (exit ${execResult.exitCode})`
        : `${execResult.command} failed with exit code ${execResult.exitCode}`;

    const runRecord = await this.store.createCodeStudioRunRecord({
      userId,
      workspaceId,
      runType: execResult.runType,
      status,
      command: execResult.command,
      exitCode: execResult.exitCode,
      durationMs: execResult.durationMs,
      modelCode: null,
      providerCode: null,
      inputTokens: 0,
      outputTokens: 0,
      billedMinor: 0n,
      currency: 'IRR_TOMAN',
      requestRecordId: null,
      summary,
    });

    const nextErrorHistory = [...ws.memoryJson.errorHistory];
    if (!execResult.passed) {
      const snippet = (execResult.stderr || execResult.stdout).trim().slice(0, 260) || summary;
      nextErrorHistory.unshift({
        id: crypto.randomUUID(),
        errorSummary: `${execResult.command} (exit ${execResult.exitCode}): ${snippet}`,
        rootCause: execResult.diagnostics[0]?.message ?? 'Pending AI or developer diagnosis',
        attemptedFix: 'Not yet applied',
        resolved: false,
        timestamp: new Date().toISOString(),
      });
    } else if (nextErrorHistory.length > 0 && nextErrorHistory[0] && !nextErrorHistory[0].resolved) {
      const head = nextErrorHistory[0];
      nextErrorHistory[0] = { ...head, resolved: true };
    }

    const nextMemory: CodeStudioWorkspaceMemory = {
      ...ws.memoryJson,
      testHistory: [
        {
          id: runRecord.id,
          command: execResult.command,
          exitCode: execResult.exitCode,
          passed: execResult.passed,
          durationMs: execResult.durationMs,
          summary,
          executedAt: runRecord.createdAt.toISOString(),
        },
        ...ws.memoryJson.testHistory,
      ].slice(0, 25),
      errorHistory: nextErrorHistory.slice(0, 25),
    };

    const updatedWs = await this.store.updateCodeStudioWorkspace(ws.id, { memoryJson: nextMemory });
    return {
      run: serializeRun(runRecord),
      result: execResult,
      memory: updatedWs.memoryJson,
    };
  }

  /**
   * AI Coding Agent: analyzes project structure, code, recent test failures, and persistent memory;
   * calls a truly connected model via ProviderRegistry (with fallback); returns root cause + unified Diffs
   * WITHOUT writing files to disk until explicit user approval; meters tokens into existing UsageRecord/Ledger.
   */
  public async runCodingAgent(
    userId: string,
    workspaceId: string,
    input: {
      prompt: string;
      activeFilePath?: string;
      preferredModelCode?: string;
      fallbackModelCode?: string;
      locale?: string;
      latestTerminalOutput?: string;
    },
    meta: LedgerAuditMeta,
  ): Promise<AgentAnalysisResult> {
    const { policy } = await this.assertCodeStudioEnabled(userId);
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);

    const daily = await this.countDailyRuns(userId);
    if (daily.agentSessions >= policy.maxSessionsPerDay) {
      throw new AppError(
        403,
        'CODE_STUDIO_QUOTA_EXCEEDED',
        `Daily AI Coding Agent session quota (${policy.maxSessionsPerDay}) exceeded for tier ${policy.tierCode}.`,
      );
    }

    if (!this.providers.hasConnectedProviders()) {
      throw new AppError(
        501,
        'PROVIDER_NOT_CONNECTED',
        'No upstream AI coding model provider is currently connected. Configure GEMINI_API_KEY to enable the AI Coding Agent.',
      );
    }

    // Validate model access against tier policy
    const primaryModelCode: string =
      (input.preferredModelCode && policy.allowedModelCodes.includes(input.preferredModelCode)
        ? input.preferredModelCode
        : policy.allowedModelCodes[0]) ?? 'tavana-fast-lite';

    if (input.preferredModelCode && !policy.allowedModelCodes.includes(input.preferredModelCode)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        `Model "${input.preferredModelCode}" is not allowed on subscription tier ${policy.tierCode}. Allowed models: ${policy.allowedModelCodes.join(', ')}.`,
      );
    }

    const fallbackModelCode =
      input.fallbackModelCode &&
      policy.allowedModelCodes.includes(input.fallbackModelCode) &&
      input.fallbackModelCode !== primaryModelCode
        ? input.fallbackModelCode
        : policy.allowedModelCodes.find((m) => m !== primaryModelCode);

    const primaryResolved = this.resolveAdapterAndUpstreamModel(primaryModelCode);
    if (!primaryResolved) {
      throw new AppError(501, 'PROVIDER_NOT_CONNECTED', 'No connected provider supports the selected coding model.');
    }

    // Gather real workspace context
    const [files, runs] = await Promise.all([
      this.sandbox.readAllTextFiles(userId, workspaceId, 30, 50_000),
      this.store.listCodeStudioRunsByWorkspace(workspaceId, 6),
    ]);

    const recentFailures = runs
      .filter((r) => r.status === 'FAILED' || r.status === 'TIMED_OUT')
      .slice(0, 3)
      .map((r) => `- ${r.command ?? r.runType}: exit=${r.exitCode} (${r.summary})`);

    const fileBundle = files
      .map((f) => `### FILE: ${f.path} (${f.language})\n\`\`\`${f.language}\n${f.content}\n\`\`\``)
      .join('\n\n');

    const responseLanguageHint =
      input.locale === 'fa'
        ? 'Write rootCause, analysis, edit explanations, and alternativeStrategy in natural Persian (Farsi) while keeping code, file paths, and terminal commands exact.'
        : input.locale === 'ar'
          ? 'Write rootCause, analysis, edit explanations, and alternativeStrategy in clear Arabic while keeping code, file paths, and commands exact.'
          : input.locale === 'es'
            ? 'Write rootCause, analysis, edit explanations, and alternativeStrategy in Spanish while keeping code and paths exact.'
            : input.locale === 'fr'
              ? 'Write rootCause, analysis, edit explanations, and alternativeStrategy in French while keeping code and paths exact.'
              : 'Write rootCause, analysis, edit explanations, and alternativeStrategy in clear technical English.';

    const systemPrompt = [
      'You are AIinALL Code Studio Senior Software Engineering Agent.',
      'Inspect the provided repository files, diagnostics, terminal outputs, and project memory carefully.',
      'Return ONLY a valid JSON object (no markdown fences outside JSON) with the exact schema:',
      '{',
      '  "rootCause": "concise root cause of the issue or architectural summary",',
      '  "analysis": "detailed engineering diagnosis referencing exact file names and line logic",',
      '  "proposedEdits": [ { "path": "relative/path.ext", "explanation": "why this edit fixes the issue", "newContent": "COMPLETE updated file contents" } ],',
      '  "recommendedCommands": ["node --test", "node --check src/invoice.mjs"],',
      '  "alternativeStrategy": "backup debugging/fix approach if tests still fail after the first patch",',
      '  "decisionSuggestion": { "title": "short technical decision", "detail": "rationale" } | null',
      '}',
      'CRITICAL RULES:',
      '1. Never invent files or claim tests passed; only recommend allowlisted commands: node --test, node --check <file>, tsc --noEmit, python3 -m unittest discover -s tests, python3 -m py_compile <file>.',
      '2. Every item in proposedEdits MUST contain the COMPLETE new file content (never partial snippets or ellipses).',
      '3. Keep edits minimal, safe, and directly targeted at the root cause.',
      responseLanguageHint,
    ].join('\n');

    const userPrompt = [
      `Workspace: ${ws.name} (Primary language: ${ws.primaryLanguage})`,
      input.activeFilePath ? `Active editor file: ${input.activeFilePath}` : '',
      `Known technologies: ${ws.memoryJson.technologies.join(', ') || 'not detected'}`,
      ws.memoryJson.errorHistory.length > 0
        ? `Previous error history:\n${ws.memoryJson.errorHistory
            .slice(0, 4)
            .map((e) => `- [${e.resolved ? 'RESOLVED' : 'OPEN'}] ${e.errorSummary} | Root cause: ${e.rootCause}`)
            .join('\n')}`
        : '',
      recentFailures.length > 0 ? `Recent failed runs:\n${recentFailures.join('\n')}` : '',
      input.latestTerminalOutput ? `Latest terminal output:\n${input.latestTerminalOutput.slice(0, 3000)}` : '',
      `Developer request:\n${input.prompt}`,
      `Repository files:\n${fileBundle}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const requestId = crypto.randomUUID();
    let activeModelCode: string = primaryModelCode;
    let activeProvider = primaryResolved.adapter;
    let activeUpstreamModel = primaryResolved.upstreamModelId;
    let fallbackUsed = false;

    const invokeModel = (adapter: ProviderAdapter, upstreamModelId: string) =>
      adapter.chatComplete({
        requestId,
        correlationId: meta.correlationId,
        upstreamModelId,
        maxOutputTokens: 4096,
        stream: false,
        messages: [
          { role: 'system', content: [{ type: 'text', text: systemPrompt }] },
          { role: 'user', content: [{ type: 'text', text: userPrompt }] },
        ],
      });

    let completion;
    try {
      await this.assertApprovedModelRoute(
        activeModelCode,
        activeProvider.providerCode,
        activeUpstreamModel,
      );
      completion = await invokeModel(activeProvider, activeUpstreamModel);
    } catch (primaryErr) {
      if (fallbackModelCode) {
        const fbResolved = this.resolveAdapterAndUpstreamModel(fallbackModelCode);
        if (fbResolved) {
          await this.assertApprovedModelRoute(
            fallbackModelCode,
            fbResolved.adapter.providerCode,
            fbResolved.upstreamModelId,
          );
          activeModelCode = fallbackModelCode;
          activeProvider = fbResolved.adapter;
          activeUpstreamModel = fbResolved.upstreamModelId;
          fallbackUsed = true;
          completion = await invokeModel(activeProvider, activeUpstreamModel);
        } else {
          throw primaryErr;
        }
      } else {
        throw primaryErr;
      }
    }

    // Meter real tokens & calculate cost via existing ModelsService + UsageRecord + optional Ledger settlement
    const { model, pricing } = await this.models.resolveModelAndPricing({ modelCode: activeModelCode });
    const billedMinor = computeTokenCostMinor({
      inputTokens: completion.usage.inputTokens,
      outputTokens: completion.usage.outputTokens,
      inputPricePer1MMinor: pricing.inputPricePer1MMinor,
      outputPricePer1MMinor: pricing.outputPricePer1MMinor,
      overheadPerReqMinor: pricing.overheadPerReqMinor,
    });

    const wallet =
      (await this.store.findWalletByUserId(userId, 'IRR_TOMAN')) ??
      (await this.store.createWalletWithAccounts(userId, 'IRR_TOMAN'));

    const reqIdemKey = `code-studio-agent:${requestId}`;
    let settledFromWalletMinor = 0n;

    const reqRecord = await this.store.runTransaction(async (tx) => {
      const createdReq = await tx.createRequestRecord({
        userId,
        walletId: wallet.id,
        apiKeyId: null,
        modelId: model.id,
        pricingVersionId: pricing.id,
        idempotencyKey: reqIdemKey,
        correlationId: meta.correlationId,
        channel: 'CODE_STUDIO',
        state: 'CREATED',
        currency: 'IRR_TOMAN',
        estimatedCostMinor: billedMinor,
        reservedAmountMinor: 0n,
        settledAmountMinor: null,
        releasedAmountMinor: null,
        providerRequestId: completion.providerRequestId,
        errorCode: null,
        errorMessage: null,
        reconciledAt: null,
        reconciledByUserId: null,
        reconciliationNotes: null,
      });

      await tx.updateRequestRecord(createdReq.id, { state: 'VALIDATED' });
      await tx.updateRequestRecord(createdReq.id, { state: 'COST_ESTIMATED' });

      // Settle through double-entry ledger when user has wallet balance; otherwise mark included in subscription
      const lockedWallet = await tx.lockWalletById(wallet.id);
      if (lockedWallet && billedMinor > 0n && lockedWallet.availableMinor >= billedMinor) {
        await this.ledger.reserveForRequestInTx(
          tx,
          {
            requestRecordId: createdReq.id,
            amountMinor: billedMinor,
            idempotencyKey: `${reqIdemKey}:reserve`,
            reason: `Code Studio AI agent session (${activeModelCode})`,
          },
          meta,
        );
        await tx.updateRequestRecord(createdReq.id, { state: 'PROVIDER_SUBMITTED' });
        await tx.updateRequestRecord(createdReq.id, { state: 'COMPLETED' });
        await this.ledger.settleRequestInTx(
          tx,
          {
            requestRecordId: createdReq.id,
            actualCostMinor: billedMinor,
            idempotencyKey: `${reqIdemKey}:settle`,
            reason: `Code Studio AI agent settlement (${activeModelCode})`,
          },
          meta,
        );
        settledFromWalletMinor = billedMinor;
      } else {
        await tx.updateRequestRecord(createdReq.id, {
          state: 'SETTLED',
          settledAmountMinor: 0n,
          releasedAmountMinor: 0n,
          reconciliationNotes: 'Covered by included Code Studio subscription session allowance.',
        });
      }

      await tx.createUsageRecord({
        requestRecordId: createdReq.id,
        userId,
        apiKeyId: null,
        modelId: model.id,
        pricingVersionId: pricing.id,
        inputTokens: completion.usage.inputTokens,
        outputTokens: completion.usage.outputTokens,
        totalTokens: completion.usage.totalTokens,
        ttftMs: completion.ttftMs,
        totalLatencyMs: completion.totalLatencyMs,
        meteringStatus: completion.usage.meteringStatus,
        currency: 'IRR_TOMAN',
        billedAmountMinor: billedMinor,
      });

      return createdReq;
    });

    // Parse proposed edits and compute real unified Diffs WITHOUT touching workspace disk yet!
    const parsed = parseAgentJsonResponse(completion.outputText);
    const proposedEdits: ProposedFileEdit[] = [];

    for (const edit of parsed.proposedEdits) {
      let beforeContent = '';
      try {
        const existingFile = await this.sandbox.readFile(userId, workspaceId, edit.path);
        beforeContent = existingFile.content;
      } catch {
        beforeContent = '';
      }
      // Validate safe path confinement before presenting edit to user
      const { normalizedRelative } = this.sandbox.resolveSafeFilePath(userId, workspaceId, edit.path);
      proposedEdits.push({
        path: normalizedRelative,
        explanation: edit.explanation,
        beforeContent,
        afterContent: edit.newContent,
        unifiedDiff: generateUnifiedDiff(normalizedRelative, beforeContent, edit.newContent),
      });
    }

    const runRecord = await this.store.createCodeStudioRunRecord({
      userId,
      workspaceId,
      runType: 'AGENT_ANALYSIS',
      status: 'SUCCEEDED',
      command: null,
      exitCode: 0,
      durationMs: completion.totalLatencyMs,
      modelCode: activeModelCode,
      providerCode: activeProvider.providerCode,
      inputTokens: completion.usage.inputTokens,
      outputTokens: completion.usage.outputTokens,
      billedMinor,
      currency: 'IRR_TOMAN',
      requestRecordId: reqRecord.id,
      summary: `${parsed.rootCause.slice(0, 140)} (${proposedEdits.length} proposed file edits)`,
    });

    // Update persistent workspace memory with diagnosed root cause & optional architectural decision
    const firstErr = ws.memoryJson.errorHistory[0];
    const nextMemory: CodeStudioWorkspaceMemory = {
      ...ws.memoryJson,
      errorHistory:
        firstErr && !firstErr.resolved
          ? [
              {
                ...firstErr,
                rootCause: parsed.rootCause.slice(0, 260),
                attemptedFix:
                  proposedEdits.length > 0
                    ? `Proposed patch for ${proposedEdits.map((e) => e.path).join(', ')} (awaiting user approval)`
                    : 'Analysis provided',
              },
              ...ws.memoryJson.errorHistory.slice(1),
            ]
          : ws.memoryJson.errorHistory,
      decisions: parsed.decisionSuggestion
        ? [
            {
              id: crypto.randomUUID(),
              title: parsed.decisionSuggestion.title.slice(0, 120),
              detail: parsed.decisionSuggestion.detail.slice(0, 400),
              createdAt: new Date().toISOString(),
            },
            ...ws.memoryJson.decisions,
          ].slice(0, 30)
        : ws.memoryJson.decisions,
    };

    await this.store.updateCodeStudioWorkspace(ws.id, { memoryJson: nextMemory });

    return {
      runId: runRecord.id,
      providerCode: activeProvider.providerCode,
      modelCode: activeModelCode,
      upstreamModelId: activeUpstreamModel,
      fallbackUsed,
      rootCause: parsed.rootCause,
      analysis: parsed.analysis,
      proposedEdits,
      recommendedCommands: parsed.recommendedCommands,
      alternativeStrategy: parsed.alternativeStrategy,
      decisionSuggestion: parsed.decisionSuggestion,
      usage: {
        inputTokens: completion.usage.inputTokens,
        outputTokens: completion.usage.outputTokens,
        totalTokens: completion.usage.totalTokens,
        billedMinor: billedMinor.toString(),
        settledFromWalletMinor: settledFromWalletMinor.toString(),
        currency: 'IRR_TOMAN',
        meteringStatus: completion.usage.meteringStatus,
      },
      latencyMs: completion.totalLatencyMs,
    };
  }

  /**
   * Applies AI-proposed file edits ONLY when the user explicitly approves them (`approvedByUser === true`),
   * and records a full pre-change snapshot for instant rollback.
   */
  public async applyApprovedPatch(
    userId: string,
    workspaceId: string,
    input: {
      summary: string;
      approvedByUser: boolean;
      edits: Array<{ path: string; newContent: string }>;
    },
    meta: LedgerAuditMeta,
  ) {
    if (!input.approvedByUser) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Explicit user approval (approvedByUser: true) is required before writing AI-proposed edits to workspace files.',
      );
    }

    const { policy } = await this.assertCodeStudioEnabled(userId);
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);

    const appliedFiles: Array<{
      path: string;
      previousContent: string | null;
      newContent: string;
      unifiedDiff: string;
    }> = [];

    for (const edit of input.edits) {
      const written = await this.sandbox.writeFile(
        userId,
        workspaceId,
        edit.path,
        edit.newContent,
        policy.maxRepoSizeMb,
      );
      appliedFiles.push({
        path: written.path,
        previousContent: written.previousContent,
        newContent: edit.newContent,
        unifiedDiff: written.unifiedDiff,
      });
    }

    const changeId = crypto.randomUUID();
    const nextMemory: CodeStudioWorkspaceMemory = {
      ...ws.memoryJson,
      changeHistory: [
        {
          id: changeId,
          summary: input.summary.trim() || `Approved AI patch (${appliedFiles.length} files)`,
          files: appliedFiles.map((f) => ({
            path: f.path,
            previousContent: f.previousContent,
            newContent: f.newContent,
          })),
          appliedAt: new Date().toISOString(),
          rolledBackAt: null,
        },
        ...ws.memoryJson.changeHistory,
      ].slice(0, 30),
    };

    const updatedWs = await this.store.updateCodeStudioWorkspace(ws.id, { memoryJson: nextMemory });
    const tree = await this.sandbox.listFileTree(userId, workspaceId);

    await this.audit.record({
      actorUserId: meta.actorUserId,
      action: 'code_studio.patch.apply',
      resourceType: 'code_studio_workspace',
      resourceId: workspaceId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
      outcome: 'SUCCESS',
      metadata: { changeId, files: appliedFiles.map((f) => f.path) },
    });

    return {
      changeId,
      appliedFiles: appliedFiles.map((f) => ({ path: f.path, unifiedDiff: f.unifiedDiff })),
      tree,
      memory: updatedWs.memoryJson,
    };
  }

  public async rollbackChange(
    userId: string,
    workspaceId: string,
    changeId: string,
    meta: LedgerAuditMeta,
  ) {
    const { policy } = await this.assertCodeStudioEnabled(userId);
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);

    const target = ws.memoryJson.changeHistory.find((c) => c.id === changeId);
    if (!target) {
      throw new AppError(404, 'NOT_FOUND', 'Change revision not found in workspace history.');
    }

    const restoredPaths: string[] = [];
    for (const file of target.files) {
      if (file.previousContent === null) {
        try {
          await this.sandbox.deletePath(userId, workspaceId, file.path);
        } catch {
          // Already deleted
        }
      } else {
        await this.sandbox.writeFile(
          userId,
          workspaceId,
          file.path,
          file.previousContent,
          policy.maxRepoSizeMb,
        );
      }
      restoredPaths.push(file.path);
    }

    const nextMemory: CodeStudioWorkspaceMemory = {
      ...ws.memoryJson,
      changeHistory: ws.memoryJson.changeHistory.map((c) =>
        c.id === changeId ? { ...c, rolledBackAt: new Date().toISOString() } : c,
      ),
    };

    const updatedWs = await this.store.updateCodeStudioWorkspace(ws.id, { memoryJson: nextMemory });
    const tree = await this.sandbox.listFileTree(userId, workspaceId);

    await this.audit.record({
      actorUserId: meta.actorUserId,
      action: 'code_studio.patch.rollback',
      resourceType: 'code_studio_workspace',
      resourceId: workspaceId,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
      outcome: 'SUCCESS',
      metadata: { changeId, restoredPaths },
    });

    return {
      changeId,
      restoredPaths,
      tree,
      memory: updatedWs.memoryJson,
    };
  }

  /**
   * Real Technical Documentation & Web Research using connected search-grounded adapter.
   * Explicitly reports SEARCH_SERVICE_NOT_CONNECTED when disconnected.
   */
  public async researchTechnicalDocs(
    userId: string,
    workspaceId: string,
    input: { query: string; locale?: string },
  ): Promise<TechResearchResult> {
    const { policy } = await this.assertCodeStudioEnabled(userId);
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);

    if (!policy.webResearchEnabled) {
      throw new AppError(
        403,
        'FORBIDDEN',
        `Technical web research is disabled for tier ${policy.tierCode}.`,
      );
    }

    const daily = await this.countDailyRuns(userId);
    if (daily.agentSessions >= policy.maxSessionsPerDay) {
      throw new AppError(
        403,
        'CODE_STUDIO_QUOTA_EXCEEDED',
        `Daily AI agent/research session quota (${policy.maxSessionsPerDay}) exceeded.`,
      );
    }

    const researchAdapter = this.providers.findResearchAdapter();
    if (!researchAdapter || !researchAdapter.researchDocs) {
      throw new AppError(
        501,
        'SEARCH_SERVICE_NOT_CONNECTED',
        'No live web/documentation search provider is connected. Configure a grounded search provider (e.g. GEMINI_API_KEY) to enable verified documentation search.',
      );
    }

    const modelCode = policy.allowedModelCodes[0] ?? 'tavana-balanced-core';
    await this.assertApprovedModelRoute(modelCode, researchAdapter.providerCode);

    const res = await researchAdapter.researchDocs({
      query: input.query,
      technologyStack: ws.memoryJson.technologies,
      locale: input.locale,
    });

    const { pricing } = await this.models.resolveModelAndPricing({ modelCode });
    const billedMinor = computeTokenCostMinor({
      inputTokens: res.usage.inputTokens,
      outputTokens: res.usage.outputTokens,
      inputPricePer1MMinor: pricing.inputPricePer1MMinor,
      outputPricePer1MMinor: pricing.outputPricePer1MMinor,
      overheadPerReqMinor: pricing.overheadPerReqMinor,
    });

    const run = await this.store.createCodeStudioRunRecord({
      userId,
      workspaceId,
      runType: 'TECH_RESEARCH',
      status: 'SUCCEEDED',
      command: input.query.slice(0, 180),
      exitCode: 0,
      durationMs: res.totalLatencyMs,
      modelCode,
      providerCode: res.providerCode,
      inputTokens: res.usage.inputTokens,
      outputTokens: res.usage.outputTokens,
      billedMinor,
      currency: 'IRR_TOMAN',
      requestRecordId: null,
      summary: `Researched "${input.query.slice(0, 90)}" (${res.citations.length} citations)`,
    });

    return {
      runId: run.id,
      providerCode: res.providerCode,
      upstreamModelId: res.upstreamModelId,
      query: input.query,
      answer: res.answer,
      citations: res.citations,
      usage: {
        inputTokens: res.usage.inputTokens,
        outputTokens: res.usage.outputTokens,
        totalTokens: res.usage.totalTokens,
        billedMinor: billedMinor.toString(),
        currency: 'IRR_TOMAN',
      },
      latencyMs: res.totalLatencyMs,
    };
  }

  public async updateWorkspaceMemory(
    userId: string,
    workspaceId: string,
    patch: {
      addDecision?: { title: string; detail: string };
      addTask?: { title: string };
      toggleTaskId?: string;
    },
  ) {
    await this.assertCodeStudioEnabled(userId);
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);
    const mem: CodeStudioWorkspaceMemory = {
      ...ws.memoryJson,
      decisions: [...ws.memoryJson.decisions],
      activeTasks: [...ws.memoryJson.activeTasks],
    };

    if (patch.addDecision) {
      mem.decisions.unshift({
        id: crypto.randomUUID(),
        title: patch.addDecision.title.trim(),
        detail: patch.addDecision.detail.trim(),
        createdAt: new Date().toISOString(),
      });
    }

    if (patch.addTask) {
      mem.activeTasks.unshift({
        id: crypto.randomUUID(),
        title: patch.addTask.title.trim(),
        status: 'OPEN',
        updatedAt: new Date().toISOString(),
      });
    }

    if (patch.toggleTaskId) {
      mem.activeTasks = mem.activeTasks.map((t) =>
        t.id === patch.toggleTaskId
          ? {
              ...t,
              status: t.status === 'DONE' ? 'OPEN' : 'DONE',
              updatedAt: new Date().toISOString(),
            }
          : t,
      );
    }

    const updated = await this.store.updateCodeStudioWorkspace(ws.id, { memoryJson: mem });
    return { memory: updated.memoryJson };
  }

  // ---- GitHub Operations ----

  public async getGitHubAuthUrl(userId: string) {
    const { policy } = await this.assertCodeStudioEnabled(userId);
    if (!policy.githubEnabled) {
      throw new AppError(403, 'FORBIDDEN', `GitHub integration is disabled for tier ${policy.tierCode}.`);
    }
    return this.github.beginOAuthHandshake(userId);
  }

  public async listGitHubRepositories(userId: string) {
    const { policy } = await this.assertCodeStudioEnabled(userId);
    if (!policy.githubEnabled) {
      throw new AppError(403, 'FORBIDDEN', `GitHub integration is disabled for tier ${policy.tierCode}.`);
    }
    return this.github.listRepositories(userId);
  }

  public async importGitHubRepository(
    userId: string,
    input: { owner: string; repo: string; branch?: string },
    meta: LedgerAuditMeta,
  ) {
    const { policy } = await this.assertCodeStudioEnabled(userId);
    if (!policy.githubEnabled) {
      throw new AppError(403, 'FORBIDDEN', `GitHub integration is disabled for tier ${policy.tierCode}.`);
    }
    const existing = await this.store.listCodeStudioWorkspacesByUser(userId);
    if (existing.length >= policy.maxWorkspaces) {
      throw new AppError(
        403,
        'CODE_STUDIO_QUOTA_EXCEEDED',
        `Workspace limit (${policy.maxWorkspaces}) reached for tier ${policy.tierCode}.`,
      );
    }

    const fetched = await this.github.fetchRepositoryFiles(
      userId,
      input.owner,
      input.repo,
      input.branch,
      policy.maxRepoSizeMb * 1024 * 1024,
      50,
    );

    const workingBranch = `aiinall/work-${Date.now().toString(36)}`;
    const workspace = await this.store.createCodeStudioWorkspace({
      userId,
      name: `${fetched.owner}/${fetched.repo}`,
      description: fetched.description,
      primaryLanguage: fetched.primaryLanguage,
      sourceType: 'GITHUB',
      githubOwner: fetched.owner,
      githubRepo: fetched.repo,
      githubBaseBranch: fetched.baseBranch,
      githubWorkingBranch: workingBranch,
      memoryJson: emptyMemory(detectTechnologiesFromFiles(fetched.files)),
    });

    await this.sandbox.ensureWorkspaceInitialized(userId, workspace.id, 'blank', fetched.files);

    await this.audit.record({
      actorUserId: meta.actorUserId,
      action: 'code_studio.github.import',
      resourceType: 'code_studio_workspace',
      resourceId: workspace.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
      outcome: 'SUCCESS',
      metadata: {
        repo: `${fetched.owner}/${fetched.repo}`,
        baseBranch: fetched.baseBranch,
        fileCount: fetched.files.length,
      },
    });

    const tree = await this.sandbox.listFileTree(userId, workspace.id);
    return { workspace: serializeWorkspace(workspace), tree, importedFiles: fetched.files.length };
  }

  public async listWorkspaceGitHubIssues(userId: string, workspaceId: string) {
    const { policy } = await this.assertCodeStudioEnabled(userId);
    if (!policy.githubEnabled) {
      throw new AppError(403, 'FORBIDDEN', `GitHub integration is disabled for tier ${policy.tierCode}.`);
    }
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);
    if (!ws.githubOwner || !ws.githubRepo) {
      throw new AppError(400, 'VALIDATION_ERROR', 'This workspace is not linked to a GitHub repository.');
    }
    const items = await this.github.listIssuesAndPullRequests(userId, ws.githubOwner, ws.githubRepo);
    return { owner: ws.githubOwner, repo: ws.githubRepo, items };
  }

  public async pushWorkspaceChangesToGitHub(
    userId: string,
    workspaceId: string,
    input: {
      workingBranch?: string;
      commitMessage: string;
      filePaths: string[];
      confirmCreatePr: boolean;
      prTitle?: string;
      prBody?: string;
    },
    meta: LedgerAuditMeta,
  ) {
    const { policy } = await this.assertCodeStudioEnabled(userId);
    if (!policy.githubEnabled) {
      throw new AppError(403, 'FORBIDDEN', `GitHub integration is disabled for tier ${policy.tierCode}.`);
    }
    const ws = await this.assertOwnedWorkspace(userId, workspaceId);
    if (!ws.githubOwner || !ws.githubRepo || !ws.githubBaseBranch) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Workspace is not linked to an imported GitHub repository.');
    }

    const filesToCommit: Array<{ path: string; content: string }> = [];
    for (const relPath of input.filePaths) {
      const f = await this.sandbox.readFile(userId, workspaceId, relPath);
      filesToCommit.push({ path: f.path, content: f.content });
    }

    const workingBranch =
      input.workingBranch?.trim() || ws.githubWorkingBranch || `aiinall/fix-${Date.now().toString(36)}`;

    const result = await this.github.pushBranchAndOptionalPr(userId, {
      owner: ws.githubOwner,
      repo: ws.githubRepo,
      baseBranch: ws.githubBaseBranch,
      workingBranch,
      commitMessage: input.commitMessage,
      files: filesToCommit,
      confirmCreatePr: input.confirmCreatePr,
      prTitle: input.prTitle,
      prBody: input.prBody,
    });

    await this.store.updateCodeStudioWorkspace(ws.id, { githubWorkingBranch: result.workingBranch });

    await this.audit.record({
      actorUserId: meta.actorUserId,
      action: result.pullRequest ? 'code_studio.github.pr_create' : 'code_studio.github.branch_commit',
      resourceType: 'code_studio_workspace',
      resourceId: ws.id,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
      outcome: 'SUCCESS',
      metadata: {
        repo: `${ws.githubOwner}/${ws.githubRepo}`,
        workingBranch: result.workingBranch,
        committedFiles: result.committedFiles,
        pullRequestNumber: result.pullRequest?.number ?? null,
      },
    });

    return result;
  }

  // ---- Administrator Policy Management ----

  public async listPoliciesForAdmin() {
    const policies = await this.store.listCodeStudioTierPolicies();
    return { policies: policies.map(serializePolicy) };
  }

  public async updateTierPolicy(
    tierCode: SubscriptionTierCode,
    patch: Partial<
      Pick<
        CodeStudioTierPolicyEntity,
        | 'enabled'
        | 'maxWorkspaces'
        | 'maxRepoSizeMb'
        | 'maxSessionsPerDay'
        | 'maxSandboxRunsPerDay'
        | 'maxRunTimeoutSec'
        | 'maxParallelTasks'
        | 'priorityWeight'
        | 'webResearchEnabled'
        | 'githubEnabled'
        | 'allowedModelCodes'
      >
    >,
    meta: LedgerAuditMeta,
  ) {
    const updated = await this.store.updateCodeStudioTierPolicy(tierCode, {
      ...patch,
      updatedByUserId: meta.actorUserId,
    });

    await this.audit.record({
      actorUserId: meta.actorUserId,
      action: 'admin.code_studio_policy.update',
      resourceType: 'code_studio_tier_policy',
      resourceId: tierCode,
      correlationId: meta.correlationId,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
      outcome: 'SUCCESS',
      metadata: patch as Record<string, unknown>,
    });

    return serializePolicy(updated);
  }

  public getDiagnosticsSummary(diagnostics: FileDiagnostic[]): string {
    if (diagnostics.length === 0) return 'No diagnostics reported.';
    return diagnostics
      .slice(0, 5)
      .map((d) => `${d.path}:${d.line}:${d.column} [${d.severity}] ${d.message}`)
      .join('\n');
  }
}
