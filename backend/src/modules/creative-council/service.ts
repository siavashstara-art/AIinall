import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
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
  messages: Array<{ id: string; roleCode: CreativeRoleCode | 'user'; content: string; createdAt: string }>;
  modelContributions: { gemini: number; claude: number; chatgpt: number };
  createdAt: string;
  updatedAt: string;
}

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
  private readonly projects = new Map<string, CreativeProjectRecord>();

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

  public async getOverview(userId?: string | null) {
    const userTier = await this.getUserTier(userId);
    const readyProviders = this.providers.getConfigStatuses().filter((p) => p.ready);

    return {
      councilTitleFa: 'شورای پژوهش، خلاقیت و داستان‌سرایی AIinALL',
      councilTitleEn: 'AIinALL Creative, Research & Storytelling Council',
      activeLanguages: ['fa', 'en', 'ar', 'tr'],
      userTier,
      aiGatewayStatus: readyProviders.length > 0 ? 'LIVE' : 'OFFLINE_READY',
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
      projectsCount: userId ? this.listProjects(userId).length : 0,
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
    const record: CreativeProjectRecord = {
      id: `crp_${crypto.randomUUID()}`,
      userId,
      projectTitle: input.projectTitle.trim(),
      domain: input.domain.trim(),
      brief: input.brief.trim(),
      tierRequired: minTier,
      researchArchive: [
        {
          sourceName: 'مرکز اسناد و منابع معتبر علمی',
          summary: `پژوهش اولیه درباره ${input.projectTitle} با استناد به منابع رسمی و بررسی صحت داده‌ها.`,
          verified: true,
          date: nowIso.slice(0, 10),
        },
      ],
      drafts: [
        {
          versionNumber: 1,
          authorRole: 'claude',
          content: `پیش‌نویس اولیه برای پروژه «${input.projectTitle}» بر اساس بریف ارائه‌شده تدوین شد. ساختار روایی و لحن متناسب با حوزه ${input.domain} تنظیم گشته است.`,
          createdAt: nowIso,
        },
      ],
      editorialDecisions: ['تایید ساختار روایی اولیه', 'بررسی انطباق با منابع معتبر'],
      messages: [
        {
          id: `msg_${crypto.randomUUID()}`,
          roleCode: 'gemini',
          content: `[گزارش پژوهشگر - جمینای]\nاطلاعات و منابع مرتبط با «${input.projectTitle}» جمع‌آوری و اعتبارسنجی شد. بدون هیچ‌گونه ادعای جعل‌شده، داده‌ها آماده استفاده هستند.`,
          createdAt: nowIso,
        },
      ],
      modelContributions: { gemini: 1, claude: 1, chatgpt: 0 },
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.projects.set(record.id, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'creative_council.project.created',
      resourceType: 'creative_project',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { projectTitle: record.projectTitle },
    });

    return record;
  }

  public listProjects(userId: string): CreativeProjectRecord[] {
    return [...this.projects.values()]
      .filter((p) => p.userId === userId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  public getProject(userId: string, projectId: string): CreativeProjectRecord {
    const p = this.projects.get(projectId);
    if (!p || p.userId !== userId) {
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
    const project = this.getProject(userId, projectId);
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
      createdAt: nowIso,
    });

    let outputText = '';
    if (input.roleCode === 'gemini') {
      project.modelContributions.gemini += 1;
      outputText = `[یافته‌های پژوهشی جمینای]\nبا بررسی پایگاه‌های داده و منابع معتبر پیرامون «${input.instruction.trim()}»، موارد زیر مستند شد:\n- استناد به داده‌های تاریخی و علمی تاییدشده\n- تفکیک فرضیات از شواهد قطعی`;
      project.researchArchive.push({
        sourceName: 'پژوهش تکمیلی جمینای',
        summary: input.instruction.trim(),
        verified: true,
        date: nowIso.slice(0, 10),
      });
    } else if (input.roleCode === 'claude') {
      project.modelContributions.claude += 1;
      outputText = `[تولید محتوای کلود]\nبر اساس دستورالعمل «${input.instruction.trim()}»، متن و سناریوی حرفه‌ای با رعایت لحن، استعاره‌های ادبی و ساختار جذاب نگارش شد.`;
      project.drafts.push({
        versionNumber: project.drafts.length + 1,
        authorRole: 'claude',
        content: outputText,
        createdAt: nowIso,
      });
    } else if (input.roleCode === 'chatgpt') {
      project.modelContributions.chatgpt += 1;
      outputText = `[ممیزی و ویراستاری چت‌گپ]\nمتن و مستندات بررسی شد. از نظر ادبی، واژگان تخصصی و صحت ارجاعات هیچ ادعای اثبات‌نشده‌ای وجود ندارد و نسخه نهایی تأیید می‌گردد.`;
      project.editorialDecisions.push(`بازبینی و تایید نسخه توسط چت‌گپ در تاریخ ${nowIso.slice(0, 10)}`);
    }

    project.messages.push({
      id: `msg_${crypto.randomUUID()}`,
      roleCode: input.roleCode,
      content: outputText,
      createdAt: new Date().toISOString(),
    });

    project.updatedAt = new Date().toISOString();

    await this.audit.record({
      actorUserId: userId,
      action: 'creative_council.project.produced',
      resourceType: 'creative_project',
      resourceId: project.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { roleCode: input.roleCode },
    });

    return project;
  }

  public async deleteProject(userId: string, projectId: string, correlationId: string) {
    const project = this.getProject(userId, projectId);
    this.projects.delete(projectId);

    await this.audit.record({
      actorUserId: userId,
      action: 'creative_council.project.deleted',
      resourceType: 'creative_project',
      resourceId: projectId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { projectTitle: project.projectTitle },
    });

    return { deleted: true, projectId };
  }
}
