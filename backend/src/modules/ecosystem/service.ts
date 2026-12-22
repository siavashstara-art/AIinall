import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { IranianMediaConnectorService } from '../iranian-ai-hub/media-connectors.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import { buildCreativeServicesView } from './creative-services.js';
import {
  ADVISORY_DEPARTMENTS,
  evaluateDepartmentSafety,
  findDepartmentByCode,
  type AdvisoryDepartmentSpec,
  type DepartmentTier,
  type SafetyEscalationResult,
} from './departments.js';
import { TransparentReviewStore } from './reviews.js';
import {
  CAREER_DEPARTMENT_CODE,
  CAREER_DEPARTMENT_SPEC,
  CareerDevelopmentService,
} from './career-department.js';
import {
  BUSINESS_DEPARTMENT_CODE,
  BUSINESS_DEPARTMENT_SPEC,
  BusinessTradeService,
} from './business-department.js';
import {
  EDUCATION_DEPARTMENT_CODE,
  EDUCATION_DEPARTMENT_SPEC,
} from './education-catalog.js';
import { EducationGuidanceService } from './education-service.js';
import {
  ADDICTION_DEPARTMENT_ALIAS,
  ADDICTION_DEPARTMENT_CODE,
  ADDICTION_DEPARTMENT_SPEC,
  AddictionRecoveryService,
} from './addiction-department.js';
import {
  ADVISORY_IMMIGRATION_SPEC,
  IMMIGRATION_DEPARTMENT_ALIAS,
  IMMIGRATION_DEPARTMENT_CODE,
  ImmigrationProtectionService,
} from './immigration-department.js';
import {
  VISA_DEPARTMENT_ALIAS,
  VISA_DEPARTMENT_CODE,
  VISA_DEPARTMENT_SPEC,
  VisaApplicationSupportService,
} from './visa-department.js';

function resolveAnyDepartment(code: string): AdvisoryDepartmentSpec | undefined {
  if (code === CAREER_DEPARTMENT_CODE || code === 'career-guidance' || code === '01' || code === '1') return CAREER_DEPARTMENT_SPEC;
  if (code === BUSINESS_DEPARTMENT_CODE || code === 'business-intelligence' || code === '02' || code === '2') return BUSINESS_DEPARTMENT_SPEC;
  if (code === EDUCATION_DEPARTMENT_CODE || code === 'education-guidance' || code === '03' || code === '3') return EDUCATION_DEPARTMENT_SPEC;
  if (code === ADDICTION_DEPARTMENT_CODE || code === ADDICTION_DEPARTMENT_ALIAS || code === '12') return ADDICTION_DEPARTMENT_SPEC;
  if (code === IMMIGRATION_DEPARTMENT_CODE || code === IMMIGRATION_DEPARTMENT_ALIAS || code === '11') return ADVISORY_IMMIGRATION_SPEC;
  if (code === VISA_DEPARTMENT_CODE || code === VISA_DEPARTMENT_ALIAS || code === '10') return VISA_DEPARTMENT_SPEC;
  return findDepartmentByCode(code);
}

export interface ConsultationMessageRecord {
  id: string;
  role: 'user' | 'assistant' | 'system_safety';
  content: string;
  safetyAlert: SafetyEscalationResult | null;
  providerStatus: 'LIVE' | 'NOT_CONFIGURED' | 'SAFETY_GUARD';
  createdAt: string;
}

export interface ConsultationRecord {
  id: string;
  userId: string;
  departmentCode: string;
  tierAtStart: SubscriptionTierCode;
  status: 'ACTIVE' | 'COMPLETED';
  audienceRole: 'SELF' | 'PERSON' | 'FAMILY';
  intakeData: Record<string, string | number>;
  messages: ConsultationMessageRecord[];
  safetyTriggered: boolean;
  startedAt: string;
  completedAt: string | null;
  feedbackScore: number | null;
}

function tierSatisfies(userTier: SubscriptionTierCode, requiredTier: DepartmentTier): boolean {
  if (requiredTier === 'PLUS') {
    return userTier === 'PLUS' || userTier === 'PRO';
  }
  return userTier === 'PRO';
}

export class EcosystemService {
  private readonly consultations = new Map<string, ConsultationRecord>();
  public readonly reviews: TransparentReviewStore;
  public readonly career: CareerDevelopmentService;
  public readonly business: BusinessTradeService;
  public readonly education: EducationGuidanceService;
  public readonly addiction: AddictionRecoveryService;
  public readonly immigration: ImmigrationProtectionService;
  public readonly visa: VisaApplicationSupportService;

  constructor(
    private readonly store: DataStore,
    private readonly providers: ProviderRegistry,
    private readonly mediaConnectors: IranianMediaConnectorService,
    private readonly audit: AuditLogService,
  ) {
    this.reviews = new TransparentReviewStore(audit);
    this.career = new CareerDevelopmentService(store, providers, audit);
    this.business = new BusinessTradeService(store, providers, audit);
    this.education = new EducationGuidanceService(store, providers, audit);
    this.addiction = new AddictionRecoveryService(store, providers, audit);
    this.immigration = new ImmigrationProtectionService(store, providers, audit);
    this.visa = new VisaApplicationSupportService(store, providers, audit);
  }

  public async getUserEffectiveTier(userId: string): Promise<SubscriptionTierCode> {
    const sub = await this.store.findUserSubscription(userId);
    return sub?.tierCode ?? 'FREE';
  }

  public listDepartments(filter?: { tier?: DepartmentTier }, now: Date = new Date()) {
    const list = filter?.tier
      ? ADVISORY_DEPARTMENTS.filter((d) => d.minTier === filter.tier)
      : ADVISORY_DEPARTMENTS;
    return list.map((dept) => ({
      ...dept,
      reviewStats: this.reviews.getDepartmentSummaryStats(dept.code, now),
    }));
  }

  public getDepartmentDetail(code: string, now: Date = new Date()) {
    const dept = resolveAnyDepartment(code);
    if (!dept) {
      throw new AppError(404, 'NOT_FOUND', `Advisory department '${code}' not found.`);
    }
    return {
      department: dept,
      reviews: this.reviews.getPublicReviews(dept.code, now),
    };
  }

  public async getOverview(userId?: string | null) {
    const userTier: SubscriptionTierCode = userId ? await this.getUserEffectiveTier(userId) : 'FREE';
    const providerConfigs = this.providers.getConfigStatuses();
    const readyProviders = providerConfigs.filter((p) => p.ready).map((p) => p.providerCode);
    const creative = await buildCreativeServicesView({
      store: this.store,
      providers: this.providers,
      mediaConnectors: this.mediaConnectors,
      userTier,
    });

    return {
      brand: 'AIinALL',
      activeLanguages: ['fa', 'en'],
      plannedLanguages: ['ar', 'es', 'fr'],
      pillars: [
        {
          code: 'AI_ROUTER',
          titleFa: 'روتر هوشمند هوش مصنوعی',
          titleEn: 'AI Router',
          descriptionFa: 'انتخاب و اتصال مستقیم به مدل‌ها و ارائه‌دهندگان تاییدشده (OpenRouter، Gemini، نابغه و سازگار با OpenAI).',
          descriptionEn: 'Direct verified multi-provider routing (OpenRouter, Gemini, Nabeghe, OpenAI-compatible).',
          readyProviderCount: readyProviders.length,
        },
        {
          code: 'AI_SERVICES',
          titleFa: 'سرویس‌های تولیدی هوش مصنوعی',
          titleEn: 'AI Services',
          descriptionFa: 'تولید تصویر و ویدیو (سهمیه‌بندی‌شده)، استودیو موسیقی، ترجمه ویدیو، دوبله هوشمند و کدنویسی.',
          descriptionEn: 'Quota-backed Image/Video, Music Studio, Video Translation, Smart Dubbing, and Code Studio.',
          serviceCount: creative.services.length,
        },
        {
          code: 'AI_ADVISORY',
          titleFa: 'دپارتمان‌های مشاوره تخصصی',
          titleEn: 'AI Advisory',
          descriptionFa: '۱۲ دپارتمان و شورای تخصصی (۶ در Plus و ۶ در Pro) با گردش‌کار ساختاریافته و نظرات شفاف ۱۲ روزه.',
          descriptionEn: '12 specialized departments & councils (6 Plus + 6 Pro) with structured intake and 12-day verified reviews.',
          departmentCount: ADVISORY_DEPARTMENTS.length,
          plusDepartmentCount: ADVISORY_DEPARTMENTS.filter((d) => d.minTier === 'PLUS').length,
          proDepartmentCount: ADVISORY_DEPARTMENTS.filter((d) => d.minTier === 'PRO').length,
        },
      ],
      userTier,
      reviewPolicy: {
        publicationWindowDays: 12,
        eligibility: 'COMPLETED_CONSULTATION_SAME_DEPARTMENT_ONLY',
        criticismAllowed: true,
        reputationRemovalForbidden: true,
      },
      creativeServices: creative.services,
    };
  }

  public async getCreativeServices(userId?: string | null) {
    const userTier: SubscriptionTierCode = userId ? await this.getUserEffectiveTier(userId) : 'FREE';
    return buildCreativeServicesView({
      store: this.store,
      providers: this.providers,
      mediaConnectors: this.mediaConnectors,
      userTier,
    });
  }

  public async planCouncilExecution(input: {
    userId: string;
    departmentCode: string;
    budgetMode: 'economy' | 'balanced' | 'full_council';
    taskType: string;
    correlationId: string;
  }) {
    const dept = findDepartmentByCode(input.departmentCode);
    if (!dept || dept.category !== 'MULTI_AGENT_COUNCIL' || !dept.councilAgents) {
      throw new AppError(404, 'NOT_FOUND', `Council '${input.departmentCode}' not found.`);
    }
    const userTier = await this.getUserEffectiveTier(input.userId);
    if (!tierSatisfies(userTier, dept.minTier)) {
      throw new AppError(403, 'FORBIDDEN', `${dept.titleEn} requires an active ${dept.minTier} subscription.`, {
        requiredTier: dept.minTier,
        currentTier: userTier,
      });
    }

    const readyProviders = this.providers.getConfigStatuses().filter((p) => p.ready);
    const selectedAgents = dept.councilAgents.filter((agent) => {
      if (input.budgetMode === 'full_council') return true;
      if (input.budgetMode === 'economy') return agent.requiredForBudgetMode;
      // balanced: essential role + architect/researcher depending on task
      return agent.requiredForBudgetMode || agent.roleCode === 'architect' || agent.roleCode === 'researcher';
    });

    const plan = {
      councilCode: dept.code,
      taskType: input.taskType,
      budgetMode: input.budgetMode,
      selectedRoles: selectedAgents.map((a) => ({
        ...a,
        runtimeConnected: readyProviders.length > 0,
      })),
      skippedRolesCount: dept.councilAgents.length - selectedAgents.length,
      approvalGateRequired:
        input.departmentCode === 'coding-council' &&
        (input.taskType === 'security_audit' || input.taskType === 'architecture'),
      workflowSteps: dept.workflowSteps ?? [],
      runtimeReady: readyProviders.length > 0,
    };

    await this.audit.record({
      actorUserId: input.userId,
      action: 'ecosystem.council.planned',
      resourceType: 'advisory_council',
      resourceId: dept.code,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: {
        budgetMode: input.budgetMode,
        selectedRolesCount: selectedAgents.length,
        taskType: input.taskType,
      },
    });

    return plan;
  }

  public async startConsultation(input: {
    userId: string;
    departmentCode: string;
    intakeData: Record<string, string | number>;
    initialMessage?: string;
    correlationId: string;
  }): Promise<ConsultationRecord> {
    const dept = resolveAnyDepartment(input.departmentCode);
    if (!dept) {
      throw new AppError(404, 'NOT_FOUND', `Advisory department '${input.departmentCode}' not found.`);
    }

    const userTier = await this.getUserEffectiveTier(input.userId);
    if (!tierSatisfies(userTier, dept.minTier)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        `${dept.titleEn} requires an active ${dept.minTier} subscription.`,
        { requiredTier: dept.minTier, currentTier: userTier },
      );
    }

    // Validate required intake fields against department specification
    for (const field of dept.intakeFields) {
      if (field.required) {
        const val = input.intakeData[field.key];
        if (val === undefined || val === null || String(val).trim() === '') {
          throw new AppError(400, 'VALIDATION_ERROR', `Missing required intake field: ${field.key}`);
        }
      }
    }

    const rawAudience = String(input.intakeData.audienceRole ?? 'SELF').toUpperCase();
    const audienceRole: 'SELF' | 'PERSON' | 'FAMILY' =
      rawAudience === 'FAMILY' ? 'FAMILY' : rawAudience === 'PERSON' ? 'PERSON' : 'SELF';

    const notesText = String(input.intakeData.notes ?? '');
    const userText = [input.initialMessage ?? '', notesText].filter(Boolean).join('\n').trim();
    const safetyAlert = evaluateDepartmentSafety(dept, userText, input.intakeData);

    const nowIso = new Date().toISOString();
    const id = `cns_${crypto.randomUUID()}`;
    const messages: ConsultationMessageRecord[] = [];

    if (userText) {
      messages.push({
        id: `msg_${crypto.randomUUID()}`,
        role: 'user',
        content: userText,
        safetyAlert: null,
        providerStatus: 'LIVE',
        createdAt: nowIso,
      });
    }

    if (safetyAlert.triggered) {
      messages.push({
        id: `msg_${crypto.randomUUID()}`,
        role: 'system_safety',
        content: safetyAlert.messageFa ?? safetyAlert.messageEn ?? 'Emergency escalation triggered.',
        safetyAlert,
        providerStatus: 'SAFETY_GUARD',
        createdAt: nowIso,
      });
    }

    const readyProviders = this.providers.getConfigStatuses().filter((p) => p.ready);
    const structuredGuidance = this.buildStructuredNextStepMessage(dept, audienceRole, readyProviders.length > 0);
    messages.push({
      id: `msg_${crypto.randomUUID()}`,
      role: 'assistant',
      content: structuredGuidance,
      safetyAlert: null,
      providerStatus: readyProviders.length > 0 ? 'LIVE' : 'NOT_CONFIGURED',
      createdAt: nowIso,
    });

    const record: ConsultationRecord = {
      id,
      userId: input.userId,
      departmentCode: dept.code,
      tierAtStart: userTier,
      status: 'ACTIVE',
      audienceRole,
      intakeData: input.intakeData,
      messages,
      safetyTriggered: safetyAlert.triggered,
      startedAt: nowIso,
      completedAt: null,
      feedbackScore: null,
    };

    this.consultations.set(id, record);

    await this.audit.record({
      actorUserId: input.userId,
      action: 'ecosystem.consultation.started',
      resourceType: 'consultation',
      resourceId: id,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: {
        departmentCode: dept.code,
        tierAtStart: userTier,
        audienceRole,
        safetyTriggered: safetyAlert.triggered,
      },
    });

    return record;
  }

  private buildStructuredNextStepMessage(
    dept: AdvisoryDepartmentSpec,
    audienceRole: 'SELF' | 'PERSON' | 'FAMILY',
    hasLiveProvider: boolean,
  ): string {
    const roleNote =
      dept.distinguishesPersonAndFamily && audienceRole === 'FAMILY'
        ? 'حالت حمایت از خانواده فعال شد: تمرکز روی مرزبندی سالم، ارتباط امن و حفظ سلامت شما خواهد بود. '
        : '';
    const marketNote = dept.descriptiveAnalyticsOnly
      ? 'سیاست تحلیل توصیفی (Descriptive Analytics Only) فعال است: خروجی شامل داده آماری، واحد، منبع و تاریخ خواهد بود و توصیه سرمایه‌گذاری ارائه نمی‌شود. '
      : '';
    const providerNote = hasLiveProvider
      ? 'ارائه‌دهنده هوش مصنوعی متصل است و آماده ادامه گفت‌وگوی تخصصی است.'
      : 'در حال حاضر هیچ کلید API زنده روی سرور تنظیم نشده است؛ پرونده پذیرش ساختاریافته شما ثبت شد و می‌توانید پس از اتصال ارائه‌دهنده ادامه دهید.';
    return `${roleNote}${marketNote}${dept.limitationNoticeFa} ${providerNote}`;
  }

  public async appendConsultationMessage(input: {
    userId: string;
    consultationId: string;
    message: string;
    correlationId: string;
  }): Promise<ConsultationRecord> {
    const record = this.consultations.get(input.consultationId);
    if (!record) {
      throw new AppError(404, 'NOT_FOUND', 'Consultation record not found.');
    }
    if (record.userId !== input.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You may only access your own consultation records.');
    }
    const dept = resolveAnyDepartment(record.departmentCode)!;
    const nowIso = new Date().toISOString();
    record.messages.push({
      id: `msg_${crypto.randomUUID()}`,
      role: 'user',
      content: input.message.trim(),
      safetyAlert: null,
      providerStatus: 'LIVE',
      createdAt: nowIso,
    });

    const safety = evaluateDepartmentSafety(dept, input.message, record.intakeData);
    if (safety.triggered) {
      record.safetyTriggered = true;
      record.messages.push({
        id: `msg_${crypto.randomUUID()}`,
        role: 'system_safety',
        content: safety.messageFa ?? safety.messageEn ?? 'Urgent safety escalation.',
        safetyAlert: safety,
        providerStatus: 'SAFETY_GUARD',
        createdAt: nowIso,
      });
    }

    const readyProviders = this.providers.getConfigStatuses().filter((p) => p.ready);
    record.messages.push({
      id: `msg_${crypto.randomUUID()}`,
      role: 'assistant',
      content:
        readyProviders.length > 0
          ? `پیام شما در دپارتمان «${dept.titleFa}» ثبت شد. برای ادامه تحلیل تخصصی از روتر متصل استفاده کنید.`
          : `پیام شما ثبت شد. کلید API زنده هنوز متصل نیست، بنابراین پاسخ شبیه‌سازی‌شده تولید نمی‌شود.`,
      safetyAlert: null,
      providerStatus: readyProviders.length > 0 ? 'LIVE' : 'NOT_CONFIGURED',
      createdAt: nowIso,
    });

    return record;
  }

  public async completeConsultation(input: {
    userId: string;
    consultationId: string;
    feedbackScore?: number;
    correlationId: string;
  }): Promise<ConsultationRecord> {
    const record = this.consultations.get(input.consultationId);
    if (!record) {
      throw new AppError(404, 'NOT_FOUND', 'Consultation record not found.');
    }
    if (record.userId !== input.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You may only complete your own consultation record.');
    }
    if (record.status === 'COMPLETED') {
      return record;
    }
    record.status = 'COMPLETED';
    record.completedAt = new Date().toISOString();
    if (typeof input.feedbackScore === 'number') {
      record.feedbackScore = Math.max(1, Math.min(5, Math.round(input.feedbackScore)));
    }

    await this.audit.record({
      actorUserId: input.userId,
      action: 'ecosystem.consultation.completed',
      resourceType: 'consultation',
      resourceId: record.id,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: {
        departmentCode: record.departmentCode,
        feedbackScore: record.feedbackScore,
      },
    });
    return record;
  }

  public listUserConsultations(userId: string): ConsultationRecord[] {
    return [...this.consultations.values()]
      .filter((c) => c.userId === userId)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  }

  /**
   * Enforces strict department-specific completed-consultation review eligibility.
   * PLUS/PRO subscriptions alone or other feature usage DO NOT grant review eligibility.
   */
  public async submitVerifiedReview(input: {
    userId: string;
    departmentCode: string;
    consultationId: string;
    chosenPublicName?: string | null;
    rating: number;
    title: string;
    body: string;
    now?: Date;
    correlationId: string;
  }) {
    const dept = resolveAnyDepartment(input.departmentCode);
    if (!dept) {
      throw new AppError(404, 'NOT_FOUND', `Department '${input.departmentCode}' not found.`);
    }

    const consultation = this.consultations.get(input.consultationId);
    if (!consultation || consultation.userId !== input.userId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'A verified, completed consultation record owned by your account is required to submit a review. Having Plus or Pro alone is not sufficient.',
      );
    }
    if (consultation.departmentCode !== input.departmentCode) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Review eligibility is department-specific. A consultation in another department cannot be used to review this department.',
      );
    }
    if (consultation.status !== 'COMPLETED') {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only completed consultations are eligible for public verified reviews.',
      );
    }

    const user = await this.store.findUserById(input.userId);
    return this.reviews.submitReview({
      departmentCode: input.departmentCode,
      consultationId: consultation.id,
      reviewerUserId: input.userId,
      reviewerDisplayName: user?.displayName ?? 'Verified Client',
      chosenPublicName: input.chosenPublicName,
      rating: input.rating,
      title: input.title,
      body: input.body,
      now: input.now,
      correlationId: input.correlationId,
    });
  }

  /**
   * Honest, non-fabricated customer-acquisition analytics per department.
   */
  public getAcquisitionAnalytics(now: Date = new Date()) {
    const all = [...this.consultations.values()];
    const userDepartments = new Map<string, Set<string>>();
    const byDepartment: Record<
      string,
      {
        departmentCode: string;
        startedCount: number;
        completedCount: number;
        uniqueUsers: number;
        plusCount: number;
        proCount: number;
        activePublicReviews: number;
        historicalReviews: number;
        averageRating: number | null;
      }
    > = {};

    for (const dept of ADVISORY_DEPARTMENTS) {
      const deptRecords = all.filter((c) => c.departmentCode === dept.code);
      const unique = new Set(deptRecords.map((c) => c.userId));
      const revStats = this.reviews.getDepartmentSummaryStats(dept.code, now);

      for (const c of deptRecords) {
        const set = userDepartments.get(c.userId) ?? new Set<string>();
        set.add(dept.code);
        userDepartments.set(c.userId, set);
      }

      byDepartment[dept.code] = {
        departmentCode: dept.code,
        startedCount: deptRecords.length,
        completedCount: deptRecords.filter((c) => c.status === 'COMPLETED').length,
        uniqueUsers: unique.size,
        plusCount: deptRecords.filter((c) => c.tierAtStart === 'PLUS').length,
        proCount: deptRecords.filter((c) => c.tierAtStart === 'PRO').length,
        activePublicReviews: revStats.activeCount,
        historicalReviews: revStats.historicalTotalPublished,
        averageRating: revStats.averageRating,
      };
    }

    const crossDepartmentUsers = [...userDepartments.values()].filter((s) => s.size >= 2).length;
    const totalCompleted = all.filter((c) => c.status === 'COMPLETED').length;

    return {
      generatedAt: now.toISOString(),
      totals: {
        consultationsStarted: all.length,
        consultationsCompleted: totalCompleted,
        uniqueConsultationUsers: userDepartments.size,
        crossDepartmentUsers,
        activePublicReviews: this.reviews.getTotalActiveReviews(now),
      },
      byDepartment: Object.values(byDepartment),
    };
  }
}
