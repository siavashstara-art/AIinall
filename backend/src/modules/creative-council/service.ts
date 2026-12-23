import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import { loadUserCollection, saveUserCollection } from '../database/persistent-collection.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';

export type CreativeRoleCode = 'gemini' | 'claude' | 'chatgpt';

export interface CreativeRoleSpec {
  code: CreativeRoleCode;
  nameFa: string;
  nameEn: string;
  roleTitleFa: string;
  roleTitleEn: string;
  minTier: 'PLUS' | 'PRO';
  responsibilityFa: string;
  responsibilityEn: string;
}

export const CREATIVE_COUNCIL_ROLES: readonly CreativeRoleSpec[] = [
  {
    code: 'gemini',
    nameFa: 'جمینای — پژوهشگر ارشد و کشف اطلاعات',
    nameEn: 'Gemini — Lead Researcher & Information Discovery',
    roleTitleFa: 'پژوهشگر ارشد',
    roleTitleEn: 'Lead Researcher',
    minTier: 'PLUS',
    responsibilityFa: 'پژوهش علمی و تاریخی، گردآوری منابع موثق، مقایسه داده‌ها، خلاصه‌سازی و شناسایی عدم قطعیت‌ها.',
    responsibilityEn: 'Scientific & historical research, source gathering, data comparison, synthesis, and uncertainty identification.',
  },
  {
    code: 'claude',
    nameFa: 'کلود — نویسنده ارشد و تهیه‌کننده خلاق',
    nameEn: 'Claude — Lead Writer & Creative Producer',
    roleTitleFa: 'نویسنده و تهیه‌کننده',
    roleTitleEn: 'Lead Writer & Creative Producer',
    minTier: 'PLUS',
    responsibilityFa: 'نگارش حرفه‌ای، فیلم‌نامه، سناریو، داستان، ساختار روایی، کپی‌رایتینگ تبلیغاتی و توسعه شخصیت.',
    responsibilityEn: 'Professional writing, scriptwriting, screenplay, story development, narrative structure, and copywriting.',
  },
  {
    code: 'chatgpt',
    nameFa: 'چت‌گپ — ویراستار ارشد و کنترل کیفیت',
    nameEn: 'ChatGPT — Senior Editor & Quality Controller',
    roleTitleFa: 'ویراستار و کنترل کیفیت',
    roleTitleEn: 'Senior Editor & Quality Controller',
    minTier: 'PRO',
    responsibilityFa: 'بازبینی ویراستاری، راستی‌آزمایی علمی و محتوایی، بررسی ساختاری، کیفیت‌سنجی و تحویل نهایی.',
    responsibilityEn: 'Editorial review, factual verification, structural literary review, quality control, and final delivery.',
  },
] as const;

export interface CreativeUsageMeta {
  providerCode: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  meteringStatus: 'EXACT' | 'ESTIMATED' | 'RECONCILED';
  latencyMs: number;
}

export interface CreativeProjectRecord {
  id: string;
  userId: string;
  projectTitle: string;
  domain: string;
  brief: string;
  tierRequired: 'PLUS' | 'PRO';
  researchArchive: Array<{ sourceName: string; summary: string; verified: boolean; date: string }>;
  drafts: Array<{ versionNumber: number; authorRole: CreativeRoleCode; content: string; createdAt: string }>;
  editorialDecisions: string[];
  messages: Array<{
    id: string;
    roleCode: CreativeRoleCode | 'user';
    content: string;
    providerStatus?: 'LIVE' | 'FALLBACK' | 'SIMULATED_OFFLINE';
    usage?: CreativeUsageMeta | null;
    createdAt: string;
  }>;
  modelContributions: { gemini: number; claude: number; chatgpt: number };
  createdAt: string;
  updatedAt: string;
}

const NAMESPACE = 'creative_projects';

function tierSatisfies(userTier: SubscriptionTierCode, minTier: 'PLUS' | 'PRO'): boolean {
  if (minTier === 'PLUS') return userTier === 'PLUS' || userTier === 'PRO';
  return userTier === 'PRO';
}

function requireTier(userTier: SubscriptionTierCode, minTier: 'PLUS' | 'PRO', featureName: string) {
  if (!tierSatisfies(userTier, minTier)) {
    throw new AppError(403, 'FORBIDDEN', `${featureName} requires an active ${minTier} subscription in AIinALL.`, {
      requiredTier: minTier,
      currentTier: userTier,
    });
  }
}

export class CreativeCouncilService {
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

  private async readProjects(userId: string): Promise<CreativeProjectRecord[]> {
    return loadUserCollection<CreativeProjectRecord[]>(this.store, NAMESPACE, userId, []);
  }

  private async writeProjects(userId: string, items: CreativeProjectRecord[]): Promise<void> {
    await saveUserCollection(
      this.store,
      NAMESPACE,
      userId,
      items,
      'Creative & Research Council user-isolated projects',
    );
  }

  public async getOverview(userId?: string | null) {
    const userTier = await this.getUserTier(userId);
    const readyAdapters = this.providers.listReadyAdapters();
    const projectsCount = userId ? (await this.readProjects(userId)).length : 0;

    return {
      councilTitleFa: 'شورای پژوهش، خلاقیت و داستان‌سرایی AIinALL',
      councilTitleEn: 'AIinALL Creative, Research & Storytelling Council',
      activeLanguages: ['fa', 'en', 'ar', 'tr'],
      userTier,
      aiGatewayStatus: readyAdapters.length > 0 ? 'LIVE' : 'OFFLINE_READY',
      persistenceDriver: this.store.driverName,
      roles: CREATIVE_COUNCIL_ROLES.map((r) => ({
        ...r,
        entitledForUser: tierSatisfies(userTier, r.minTier),
      })),
      domains: [
        { code: 'SCIENTIFIC', titleFa: 'پژوهش علمی و دانشگاهی', titleEn: 'Scientific & Academic Research' },
        { code: 'HISTORICAL', titleFa: 'تاریخی و فرهنگی', titleEn: 'Historical & Cultural Research' },
        { code: 'STORYTELLING', titleFa: 'کتاب، رمان، داستان و مقاله', titleEn: 'Books, Novels, Stories & Essays' },
        { code: 'SCREENPLAY', titleFa: 'فیلم‌نامه و سریال', titleEn: 'Film & TV Screenplays' },
        { code: 'ADVERTISING', titleFa: 'کمپین‌های تبلیغاتی و تجاری', titleEn: 'Advertising & Commercial Campaigns' },
        { code: 'PODCAST', titleFa: 'پادکست و برنامه‌های صوتی', titleEn: 'Podcast & Audio Program Scripts' },
      ],
      projectsCount,
    };
  }

  public async createProject(
    userId: string,
    input: {
      projectTitle: string;
      domain: string;
      brief: string;
      tierRequired?: 'PLUS' | 'PRO';
    },
    correlationId: string,
  ): Promise<CreativeProjectRecord> {
    const userTier = await this.getUserTier(userId);
    const minTier = input.tierRequired ?? 'PLUS';
    requireTier(userTier, minTier, 'Creative & Research Council Project');

    const nowIso = new Date().toISOString();
    const isLive = this.providers.listReadyAdapters().length > 0;
    const record: CreativeProjectRecord = {
      id: `crp_${crypto.randomUUID()}`,
      userId,
      projectTitle: input.projectTitle.trim(),
      domain: input.domain.trim(),
      brief: input.brief.trim(),
      tierRequired: minTier,
      researchArchive: [
        {
          sourceName: 'بریف اولیه پروژه (در انتظار پژوهش زنده)',
          summary: `پروژه «${input.projectTitle.trim()}» ثبت شد. تا زمان اجرای پژوهش از طریق درگاه زنده، هیچ منبع تأییدشده‌ای ادعا نمی‌شود.`,
          verified: false,
          date: nowIso.slice(0, 10),
        },
      ],
      drafts: [],
      editorialDecisions: [],
      messages: [
        {
          id: `msg_${crypto.randomUUID()}`,
          roleCode: 'gemini',
          content: isLive
            ? `پروژه «${input.projectTitle.trim()}» ایجاد شد و آماده اجرای پژوهش زنده از طریق AI Gateway است.`
            : `پروژه «${input.projectTitle.trim()}» ذخیره شد؛ برای پژوهش و نگارش واقعی، کلید API ارائه‌دهنده را در سرور تنظیم کنید.`,
          providerStatus: isLive ? 'LIVE' : 'SIMULATED_OFFLINE',
          usage: null,
          createdAt: nowIso,
        },
      ],
      modelContributions: { gemini: 1, claude: 0, chatgpt: 0 },
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const existing = await this.readProjects(userId);
    existing.unshift(record);
    await this.writeProjects(userId, existing);

    await this.audit.record({
      actorUserId: userId,
      action: 'creative_council.project.created',
      resourceType: 'creative_project',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { projectTitle: record.projectTitle, persistenceDriver: this.store.driverName },
    });

    return record;
  }

  public async listProjects(userId: string): Promise<CreativeProjectRecord[]> {
    const items = await this.readProjects(userId);
    return [...items]
      .filter((p) => p.userId === userId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  public async getProject(userId: string, projectId: string): Promise<CreativeProjectRecord> {
    const items = await this.readProjects(userId);
    const p = items.find((item) => item.id === projectId && item.userId === userId);
    if (!p) {
      throw new AppError(404, 'NOT_FOUND', 'Creative Council project not found.');
    }
    return p;
  }

  public async produceContent(
    userId: string,
    projectId: string,
    input: { roleCode: CreativeRoleCode; instruction: string },
    correlationId: string,
  ): Promise<CreativeProjectRecord> {
    const items = await this.readProjects(userId);
    const project = items.find((item) => item.id === projectId && item.userId === userId);
    if (!project) {
      throw new AppError(404, 'NOT_FOUND', 'Creative Council project not found.');
    }

    const userTier = await this.getUserTier(userId);
    const roleSpec = CREATIVE_COUNCIL_ROLES.find((r) => r.code === input.roleCode);
    if (!roleSpec) {
      throw new AppError(400, 'VALIDATION_ERROR', `Invalid creative role code: ${input.roleCode}`);
    }
    requireTier(userTier, roleSpec.minTier, roleSpec.nameEn);

    const nowIso = new Date().toISOString();
    project.messages.push({
      id: `msg_${crypto.randomUUID()}`,
      roleCode: 'user',
      content: input.instruction.trim(),
      providerStatus: 'LIVE',
      usage: null,
      createdAt: nowIso,
    });

    const readyAdapter = this.providers.listReadyAdapters()[0];
    let outputText = '';
    let providerStatus: 'LIVE' | 'FALLBACK' | 'SIMULATED_OFFLINE' = 'SIMULATED_OFFLINE';
    let usageMeta: CreativeUsageMeta | null = null;
    const rolePrompts: Record<CreativeRoleCode, string> = {
      gemini: 'You are the Lead Researcher on the AIinALL Creative Council. Provide structured research findings in Persian.',
      claude: 'You are the Lead Writer & Creative Producer on the AIinALL Creative Council. Craft polished creative copy or script content in Persian.',
      chatgpt: 'You are the Editorial Reviewer & Continuity Auditor on the AIinALL Creative Council. Provide concise quality and accuracy edits in Persian.',
    };

    if (readyAdapter && readyAdapter.defaultModel) {
      try {
        const res = await readyAdapter.chatComplete({
          requestId: `creative_${crypto.randomUUID()}`,
          correlationId,
          upstreamModelId: readyAdapter.defaultModel,
          messages: [
            { role: 'system', content: [{ type: 'text', text: `${rolePrompts[input.roleCode]}\nProject: ${project.projectTitle}\nDomain: ${project.domain}` }] },
            { role: 'user', content: [{ type: 'text', text: input.instruction.trim() }] },
          ],
          maxOutputTokens: 1024,
          stream: false,
        });
        outputText = res.outputText;
        providerStatus = 'LIVE';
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
        outputText = `[خطا در ارتباط با ارائه‌دهنده زنده ${readyAdapter.providerCode}]\nدستور ثبت شد اما پاسخ زنده دریافت نشد.`;
      }
    }

    if (input.roleCode === 'gemini') {
      project.modelContributions.gemini += 1;
      if (!outputText) {
        outputText = `[پیش‌نمایش آفلاین — بدون اتصال زنده به جمینای]\nدرخواست پژوهش پیرامون «${input.instruction.trim()}» ثبت شد.`;
      }
      project.researchArchive.push({
        sourceName: providerStatus === 'LIVE' ? `پژوهش زنده (${readyAdapter?.providerCode})` : 'ثبت آفلاین (در انتظار اتصال)',
        summary: input.instruction.trim(),
        verified: providerStatus === 'LIVE',
        date: nowIso.slice(0, 10),
      });
    } else if (input.roleCode === 'claude') {
      project.modelContributions.claude += 1;
      if (!outputText) {
        outputText = `[پیش‌نمایش آفلاین — بدون اتصال زنده به کلود]\nدستورالعمل نگارش «${input.instruction.trim()}» ذخیره شد.`;
      }
      project.drafts.push({
        versionNumber: project.drafts.length + 1,
        authorRole: 'claude',
        content: outputText,
        createdAt: nowIso,
      });
    } else if (input.roleCode === 'chatgpt') {
      project.modelContributions.chatgpt += 1;
      if (!outputText) {
        outputText = `[پیش‌نمایش آفلاین — بدون اتصال زنده به چت‌جی‌پی‌تی]\nدرخواست ویراستاری و ممیزی ثبت شد.`;
      }
      project.editorialDecisions.push(
        providerStatus === 'LIVE'
          ? `بازبینی زنده توسط ${readyAdapter?.providerCode} در تاریخ ${nowIso.slice(0, 10)}`
          : `ثبت درخواست ممیزی آفلاین در تاریخ ${nowIso.slice(0, 10)}`,
      );
    }

    project.messages.push({
      id: `msg_${crypto.randomUUID()}`,
      roleCode: input.roleCode,
      content: outputText,
      providerStatus,
      usage: usageMeta,
      createdAt: new Date().toISOString(),
    });

    project.updatedAt = new Date().toISOString();
    await this.writeProjects(userId, items);

    await this.audit.record({
      actorUserId: userId,
      action: 'creative_council.project.produced',
      resourceType: 'creative_project',
      resourceId: project.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: {
        roleCode: input.roleCode,
        providerStatus,
        totalTokens: usageMeta?.totalTokens ?? 0,
      },
    });

    return project;
  }

  public async deleteProject(userId: string, projectId: string, correlationId: string) {
    const items = await this.readProjects(userId);
    const idx = items.findIndex((item) => item.id === projectId && item.userId === userId);
    if (idx === -1) {
      throw new AppError(404, 'NOT_FOUND', 'Creative Council project not found.');
    }
    const [removed] = items.splice(idx, 1);
    await this.writeProjects(userId, items);

    await this.audit.record({
      actorUserId: userId,
      action: 'creative_council.project.deleted',
      resourceType: 'creative_project',
      resourceId: projectId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { projectTitle: removed?.projectTitle ?? '' },
    });

    return { deleted: true, projectId };
  }
}
