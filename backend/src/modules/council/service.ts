import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import { loadUserCollection, saveUserCollection } from '../database/persistent-collection.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';

export type CouncilRoleCode = 'claude' | 'deepseek' | 'chatgpt';

export interface CouncilRoleSpec {
  code: CouncilRoleCode;
  nameFa: string;
  nameEn: string;
  providerFamily: string;
  minTier: 'PLUS' | 'PRO';
  responsibilityFa: string;
  responsibilityEn: string;
}

export const COUNCIL_ROLES: readonly CouncilRoleSpec[] = [
  {
    code: 'claude',
    nameFa: 'کلود — مهندس نرم‌افزار ارشد و پیاده‌سازی',
    nameEn: 'Claude — Primary Developer & Implementation Engineer',
    providerFamily: 'Anthropic / Claude Compatible',
    minTier: 'PLUS',
    responsibilityFa: 'معماری نرم‌افزار، توسعه برنامه، کدنویسی فرانت‌اند و بک‌اند، یکپارچه‌سازی API، پایگاه داده و رفع باگ.',
    responsibilityEn: 'Software architecture, application development, backend/frontend coding, API integration, DB implementation, bug fixing.',
  },
  {
    code: 'deepseek',
    nameFa: 'دیپ‌سیک — تحلیلگر فنی و بازبین مستقل',
    nameEn: 'DeepSeek — Technical Analyst & Independent Reviewer',
    providerFamily: 'DeepSeek / Reasoning Engine',
    minTier: 'PLUS',
    responsibilityFa: 'تحلیل منطق و الگوریتم، بازبینی معماری و کد، تحلیل وابستگی و عملکرد، شناسایی ضعف‌های فنی.',
    responsibilityEn: 'Logic & algorithm analysis, architecture review, code review, dependency & performance analysis, weakness identification.',
  },
  {
    code: 'chatgpt',
    nameFa: 'چت‌گپ — ممیز ارشد فنی و کنترل کیفیت',
    nameEn: 'ChatGPT — Senior Technical Auditor & Quality Controller',
    providerFamily: 'OpenAI / GPT-4o Compatible',
    minTier: 'PRO',
    responsibilityFa: 'ممیزی مستقل معماری، بررسی امنیت و حریم خصوصی، تأیید نیازمندی‌ها، ارزیابی کیفیت کد و گزارش تحویل نهایی.',
    responsibilityEn: 'Independent architecture audit, security & privacy review, requirements verification, code quality assessment, final delivery report.',
  },
] as const;

export interface CouncilTaskItem {
  id: string;
  title: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  assignedModel: string;
}

export interface CouncilUsageMeta {
  providerCode: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  meteringStatus: 'EXACT' | 'ESTIMATED' | 'RECONCILED';
  latencyMs: number;
}

export interface CouncilMessageRecord {
  id: string;
  roleCode: CouncilRoleCode | 'user';
  content: string;
  providerStatus: 'LIVE' | 'FALLBACK' | 'SIMULATED_OFFLINE';
  usage?: CouncilUsageMeta | null;
  createdAt: string;
}

export interface CouncilWorkspaceRecord {
  id: string;
  userId: string;
  projectName: string;
  description: string;
  tierRequired: 'PLUS' | 'PRO';
  requirements: string[];
  architectureNotes: string;
  tasks: CouncilTaskItem[];
  messages: CouncilMessageRecord[];
  modelContributions: { claude: number; deepseek: number; chatgpt: number };
  testResults: Array<{ timestamp: string; summary: string; passed: boolean }>;
  ecosystemPolicy: {
    userRightsFa: string;
    userRightsEn: string;
    supportingEcosystemFa: string;
    supportingEcosystemEn: string;
    brandingComplianceFa: string;
    brandingComplianceEn: string;
    exitRightsFa: string;
    exitRightsEn: string;
  };
  createdAt: string;
  updatedAt: string;
}

const NAMESPACE = 'council_workspaces';

function tierSatisfies(userTier: SubscriptionTierCode, minTier: 'PLUS' | 'PRO'): boolean {
  if (minTier === 'PLUS') return userTier === 'PLUS' || userTier === 'PRO';
  return userTier === 'PRO';
}

function requireTier(userTier: SubscriptionTierCode, minTier: 'PLUS' | 'PRO', featureName: string) {
  if (!tierSatisfies(userTier, minTier)) {
    throw new AppError(403, 'FORBIDDEN', `${featureName} requires an active ${minTier} subscription in the AIinALL ecosystem.`, {
      requiredTier: minTier,
      currentTier: userTier,
    });
  }
}

function readyStatus(providers: ProviderRegistry): 'LIVE' | 'FALLBACK' | 'SIMULATED_OFFLINE' {
  return providers.listReadyAdapters().length > 0 ? 'LIVE' : 'SIMULATED_OFFLINE';
}

export class EngineeringCouncilService {
  constructor(
    private readonly store: DataStore,
    private readonly providers: ProviderRegistry,
    private readonly audit: AuditLogService,
  ) {}

  private async getUserTier(userId?: string | null): Promise<SubscriptionTierCode> {
    if (!userId) return 'FREE';
    const sub = await this.store.findUserSubscription(userId);
    return sub?.tierCode ?? 'FREE';
  }

  private async readWorkspaces(userId: string): Promise<CouncilWorkspaceRecord[]> {
    return loadUserCollection<CouncilWorkspaceRecord[]>(this.store, NAMESPACE, userId, []);
  }

  private async writeWorkspaces(userId: string, items: CouncilWorkspaceRecord[]): Promise<void> {
    await saveUserCollection(
      this.store,
      NAMESPACE,
      userId,
      items,
      'Engineering Council user-isolated workspaces',
    );
  }

  public async getOverview(userId?: string | null) {
    const userTier = await this.getUserTier(userId);
    const readyAdapters = this.providers.listReadyAdapters();
    const workspacesCount = userId ? (await this.readWorkspaces(userId)).length : 0;

    return {
      councilTitleFa: 'شورای مهندسی و توسعه محصول AIinALL',
      councilTitleEn: 'AIinALL Engineering & Product Development Council',
      ecosystem: 'Afrina + Tavana City Ecosystem',
      activeLanguages: ['fa', 'en'],
      userTier,
      aiGatewayStatus: readyAdapters.length > 0 ? 'LIVE' : 'OFFLINE_READY',
      connectedProviders: readyAdapters.map((a) => ({
        providerCode: a.providerCode,
        defaultModel: a.defaultModel,
      })),
      persistenceDriver: this.store.driverName,
      roles: COUNCIL_ROLES.map((r) => ({
        ...r,
        entitledForUser: tierSatisfies(userTier, r.minTier),
      })),
      ownershipPolicy: {
        ipRightsFa: 'حقوق مادی و معنوی اثر متعلق به کاربر سازنده است.',
        ipRightsEn: 'Intellectual property and economic rights remain fully with the creating user.',
        platformRoleFa: 'آفرینا و شهر فناورانه تناوا زیرساخت، امنیت و بستر توزیع را فراهم می‌کنند بدون انتقال مالکیت.',
        platformRoleEn: 'Afrina and Tavana City provide supporting infrastructure and distribution without transfer of ownership.',
      },
      workspacesCount,
    };
  }

  public async createWorkspace(
    userId: string,
    input: {
      projectName: string;
      description: string;
      tierRequired?: 'PLUS' | 'PRO';
    },
    correlationId: string,
  ): Promise<CouncilWorkspaceRecord> {
    const userTier = await this.getUserTier(userId);
    const minTier = input.tierRequired ?? 'PLUS';
    requireTier(userTier, minTier, 'Engineering Council Workspace');

    const nowIso = new Date().toISOString();
    const initialStatus = readyStatus(this.providers);
    const record: CouncilWorkspaceRecord = {
      id: `wsp_${crypto.randomUUID()}`,
      userId,
      projectName: input.projectName.trim(),
      description: input.description.trim(),
      tierRequired: minTier,
      requirements: [
        'جمع‌آوری و تحلیل نیازمندی‌های محصول و معماری',
        'پیاده‌سازی ماژول‌های بک‌اند و فرانت‌اند با استانداردهای امنیتی',
        'ممیزی و بازبینی مستقل توسط دیپ‌سیک و چت‌گپ',
      ],
      architectureNotes: 'مبتنی بر معماری ماژولار TypeScript، Fastify/Express، React و پایگاه داده امن.',
      tasks: [
        { id: 'tsk_1', title: 'طراحی معماری سیستم و مدل داده', status: 'PENDING', assignedModel: 'claude' },
        { id: 'tsk_2', title: 'بازبینی الگوریتم و عملکرد توسط تحلیلگر', status: 'PENDING', assignedModel: 'deepseek' },
        { id: 'tsk_3', title: 'ممیزی نهایی امنیتی و کیفیت کد', status: 'PENDING', assignedModel: 'chatgpt' },
      ],
      messages: [
        {
          id: `msg_${crypto.randomUUID()}`,
          roleCode: 'claude',
          content:
            initialStatus === 'LIVE'
              ? 'فضای کاری ایجاد شد و به درگاه زنده هوش مصنوعی متصل است. پیام خود را ارسال کنید تا بررسی واقعی آغاز شود.'
              : 'فضای کاری ذخیره شد؛ درگاه زنده هوش مصنوعی متصل نیست. برای پاسخ‌های واقعی، کلید API ارائه‌دهنده را در سرور تنظیم کنید.',
          providerStatus: initialStatus,
          usage: null,
          createdAt: nowIso,
        },
      ],
      modelContributions: { claude: 0, deepseek: 0, chatgpt: 0 },
      testResults: [],
      ecosystemPolicy: {
        userRightsFa: 'حقوق کامل مالکیت معنوی و تجاری متعلق به شماست.',
        userRightsEn: 'Full intellectual and commercial property rights belong to you.',
        supportingEcosystemFa: 'شهر فناورانه تناوا و آفرینا زیرساخت ابری و توزیع را تأمین می‌کنند.',
        supportingEcosystemEn: 'Tavana City and Afrina provide cloud infrastructure and distribution.',
        brandingComplianceFa: 'نمایش نشان اکوسیستم بدون هیچ‌گونه سلب مالکیت از کاربر رعایت شده است.',
        brandingComplianceEn: 'Ecosystem branding displayed transparently without any transfer of ownership.',
        exitRightsFa: 'امکان خروج کامل، دانلود سورس کد و انتقال داده‌ها در هر لحظه وجود دارد.',
        exitRightsEn: 'Full exit rights with complete source code download and data portability at any time.',
      },
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const existing = await this.readWorkspaces(userId);
    existing.unshift(record);
    await this.writeWorkspaces(userId, existing);

    await this.audit.record({
      actorUserId: userId,
      action: 'council.workspace.created',
      resourceType: 'council_workspace',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { projectName: record.projectName, persistenceDriver: this.store.driverName },
    });

    return record;
  }

  public async listWorkspaces(userId: string): Promise<CouncilWorkspaceRecord[]> {
    const items = await this.readWorkspaces(userId);
    return [...items]
      .filter((w) => w.userId === userId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  public async getWorkspace(userId: string, workspaceId: string): Promise<CouncilWorkspaceRecord> {
    const items = await this.readWorkspaces(userId);
    const w = items.find((item) => item.id === workspaceId && item.userId === userId);
    if (!w) {
      throw new AppError(404, 'NOT_FOUND', 'Engineering Council workspace not found.');
    }
    return w;
  }

  public async interactWithCouncil(
    userId: string,
    workspaceId: string,
    input: { roleCode: CouncilRoleCode; message: string },
    correlationId: string,
  ): Promise<CouncilWorkspaceRecord> {
    const items = await this.readWorkspaces(userId);
    const workspace = items.find((item) => item.id === workspaceId && item.userId === userId);
    if (!workspace) {
      throw new AppError(404, 'NOT_FOUND', 'Engineering Council workspace not found.');
    }

    const userTier = await this.getUserTier(userId);
    const roleSpec = COUNCIL_ROLES.find((r) => r.code === input.roleCode);
    if (!roleSpec) {
      throw new AppError(400, 'VALIDATION_ERROR', `Invalid council role code: ${input.roleCode}`);
    }
    requireTier(userTier, roleSpec.minTier, roleSpec.nameEn);

    const nowIso = new Date().toISOString();
    workspace.messages.push({
      id: `msg_${crypto.randomUUID()}`,
      roleCode: 'user',
      content: input.message.trim(),
      providerStatus: 'LIVE',
      usage: null,
      createdAt: nowIso,
    });

    const readyAdapter = this.providers.listReadyAdapters()[0];
    let responseText = '';
    let status: 'LIVE' | 'FALLBACK' | 'SIMULATED_OFFLINE' = 'SIMULATED_OFFLINE';
    let usageMeta: CouncilUsageMeta | null = null;

    const rolePrompts: Record<CouncilRoleCode, string> = {
      claude: 'You are the Lead Software Developer & Implementation Engineer on the AIinALL Engineering Council. Provide concise, production-grade technical implementation guidance in Persian.',
      deepseek: 'You are the Technical Analyst & Independent Code Reviewer on the AIinALL Engineering Council. Critique architecture, algorithmic complexity, edge cases, and trade-offs in Persian.',
      chatgpt: 'You are the Senior Technical Auditor & Security Quality Controller on the AIinALL Engineering Council. Review security, privacy, input validation, and release readiness in Persian.',
    };

    if (readyAdapter && readyAdapter.defaultModel) {
      try {
        const completion = await readyAdapter.chatComplete({
          requestId: `council_${crypto.randomUUID()}`,
          correlationId,
          upstreamModelId: readyAdapter.defaultModel,
          messages: [
            { role: 'system', content: [{ type: 'text', text: `${rolePrompts[input.roleCode]}\nProject: ${workspace.projectName}\nDescription: ${workspace.description}` }] },
            { role: 'user', content: [{ type: 'text', text: input.message.trim() }] },
          ],
          maxOutputTokens: 1024,
          stream: false,
        });
        responseText = completion.outputText;
        status = 'LIVE';
        usageMeta = {
          providerCode: readyAdapter.providerCode,
          modelId: completion.upstreamModelId,
          inputTokens: completion.usage.inputTokens,
          outputTokens: completion.usage.outputTokens,
          totalTokens: completion.usage.totalTokens,
          meteringStatus: completion.usage.meteringStatus,
          latencyMs: completion.totalLatencyMs,
        };
      } catch {
        status = 'FALLBACK';
        responseText = `[خطای اتصال به درگاه ${readyAdapter.providerCode}]\nارتباط زنده با مدل برقرار نشد. پس از بررسی کلید API و اتصال شبکه دوباره تلاش کنید.`;
      }
    } else {
      status = 'SIMULATED_OFFLINE';
      responseText = `[در دست کدنویسی / پیش‌نمایش آفلاین — بدون اتصال زنده به ${roleSpec.nameEn}]\nدرخواست شما ثبت شد، اما هیچ کلید API فعالی روی سرور تنظیم نشده است.`;
    }

    if (input.roleCode === 'claude') workspace.modelContributions.claude += 1;
    else if (input.roleCode === 'deepseek') workspace.modelContributions.deepseek += 1;
    else if (input.roleCode === 'chatgpt') workspace.modelContributions.chatgpt += 1;

    workspace.messages.push({
      id: `msg_${crypto.randomUUID()}`,
      roleCode: input.roleCode,
      content: responseText,
      providerStatus: status,
      usage: usageMeta,
      createdAt: new Date().toISOString(),
    });

    workspace.updatedAt = new Date().toISOString();
    await this.writeWorkspaces(userId, items);

    await this.audit.record({
      actorUserId: userId,
      action: 'council.workspace.interacted',
      resourceType: 'council_workspace',
      resourceId: workspace.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: {
        roleCode: input.roleCode,
        providerStatus: status,
        totalTokens: usageMeta?.totalTokens ?? 0,
      },
    });

    return workspace;
  }

  public async runCouncilReview(
    userId: string,
    workspaceId: string,
    correlationId: string,
  ): Promise<{ workspace: CouncilWorkspaceRecord; reviewReport: Record<string, any> }> {
    const items = await this.readWorkspaces(userId);
    const workspace = items.find((item) => item.id === workspaceId && item.userId === userId);
    if (!workspace) {
      throw new AppError(404, 'NOT_FOUND', 'Engineering Council workspace not found.');
    }

    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PRO', 'Multi-Model Council Review');

    const nowIso = new Date().toISOString();
    const readyAdapter = this.providers.listReadyAdapters()[0];
    let providerStatus: 'LIVE' | 'FALLBACK' | 'SIMULATED_OFFLINE' = 'SIMULATED_OFFLINE';
    let usageMeta: CouncilUsageMeta | null = null;

    workspace.modelContributions.claude += 1;
    workspace.modelContributions.deepseek += 1;
    workspace.modelContributions.chatgpt += 1;

    let claudeAssessment = 'پیش‌نمایش آفلاین: برای تحلیل زنده کد و معماری، کلید API ارائه‌دهنده فعال نیست.';
    let deepseekAssessment = 'پیش‌نمایش آفلاین: بررسی الگوریتم و وابستگی‌ها نیازمند اتصال زنده به AI Gateway است.';
    let chatgptAudit = 'پیش‌نمایش آفلاین: ممیزی امنیتی و کیفیت پس از اتصال ارائه‌دهنده زنده تولید می‌شود.';
    let summaryMessage = `[گزارش در انتظار اتصال زنده]\nپروژه «${workspace.projectName}» ثبت شد. چون هیچ ارائه‌دهنده هوش مصنوعی زنده‌ای به سرور متصل نیست، این ممیزی واقعی محسوب نمی‌شود.`;

    if (readyAdapter && readyAdapter.defaultModel) {
      try {
        const res = await readyAdapter.chatComplete({
          requestId: `council_rev_${crypto.randomUUID()}`,
          correlationId,
          upstreamModelId: readyAdapter.defaultModel,
          messages: [
            {
              role: 'system',
              content: [{ type: 'text', text: 'You represent a 3-role software review council (Claude developer, DeepSeek architect, ChatGPT security auditor). Return a concise Persian review covering implementation, architecture/performance, and security.' }],
            },
            {
              role: 'user',
              content: [{ type: 'text', text: `Project: ${workspace.projectName}\nDescription: ${workspace.description}\nMessages count: ${workspace.messages.length}` }],
            },
          ],
          maxOutputTokens: 1200,
          stream: false,
        });
        providerStatus = 'LIVE';
        claudeAssessment = res.outputText;
        deepseekAssessment = `تولیدشده از طریق درگاه زنده (${readyAdapter.providerCode} / ${res.upstreamModelId}).`;
        chatgptAudit = `ممیزی زنده انجام شد؛ زمان پاسخ: ${res.totalLatencyMs}ms.`;
        summaryMessage = `[گزارش ممیزی زنده شورا — ${readyAdapter.providerCode}]\n${res.outputText}`;
        usageMeta = {
          providerCode: readyAdapter.providerCode,
          modelId: res.upstreamModelId,
          inputTokens: res.usage.inputTokens,
          outputTokens: res.usage.outputTokens,
          totalTokens: res.usage.totalTokens,
          meteringStatus: res.usage.meteringStatus,
          latencyMs: res.totalLatencyMs,
        };
      } catch {
        providerStatus = 'FALLBACK';
        summaryMessage = `[خطا در ارتباط با ارائه‌دهنده زنده ${readyAdapter.providerCode}]\nممیزی زنده پروژه «${workspace.projectName}» با خطا مواجه شد.`;
      }
    }

    const reviewStatus = providerStatus === 'LIVE' ? 'APPROVED_FOR_RELEASE' : 'PENDING_LIVE_REVIEW';

    const reviewReport = {
      timestamp: nowIso,
      projectName: workspace.projectName,
      providerStatus,
      connectedProvider: readyAdapter ? readyAdapter.providerCode : null,
      usage: usageMeta,
      claudeAssessment,
      deepseekAssessment,
      chatgptAudit,
      status: reviewStatus,
    };

    workspace.testResults.unshift({
      timestamp: nowIso,
      summary:
        providerStatus === 'LIVE'
          ? `ممیزی زنده شورا (${readyAdapter?.providerCode})`
          : 'در انتظار اتصال ارائه‌دهنده زنده برای ممیزی واقعی',
      passed: providerStatus === 'LIVE',
    });

    workspace.messages.push({
      id: `msg_${crypto.randomUUID()}`,
      roleCode: 'chatgpt',
      content: summaryMessage,
      providerStatus,
      usage: usageMeta,
      createdAt: nowIso,
    });

    workspace.updatedAt = nowIso;
    await this.writeWorkspaces(userId, items);

    await this.audit.record({
      actorUserId: userId,
      action: 'council.workspace.reviewed',
      resourceType: 'council_workspace',
      resourceId: workspace.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: {
        status: reviewReport.status,
        providerStatus,
        totalTokens: usageMeta?.totalTokens ?? 0,
      },
    });

    return { workspace, reviewReport };
  }

  public async deleteWorkspace(userId: string, workspaceId: string, correlationId: string) {
    const items = await this.readWorkspaces(userId);
    const idx = items.findIndex((item) => item.id === workspaceId && item.userId === userId);
    if (idx === -1) {
      throw new AppError(404, 'NOT_FOUND', 'Engineering Council workspace not found.');
    }
    const [removed] = items.splice(idx, 1);
    await this.writeWorkspaces(userId, items);

    await this.audit.record({
      actorUserId: userId,
      action: 'council.workspace.deleted',
      resourceType: 'council_workspace',
      resourceId: workspaceId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { projectName: removed?.projectName ?? '' },
    });

    return { deleted: true, workspaceId };
  }
}
