import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import {
  EDUCATION_DEPARTMENT_CODE,
  EDUCATION_DEPARTMENT_NUMBER,
  EDUCATION_DEPARTMENT_SPEC,
  EDUCATION_MODULES,
  LANGUAGE_PATHWAYS,
  MAJOR_FIELDS_CATALOG,
  OFFICIAL_ACADEMIC_SOURCES,
  type EducationLang,
  type EducationTier,
} from './education-catalog.js';
import {
  buildMinorProtectionNotice,
  evaluateAcademicIntegrity,
  redactSensitiveStudentPII,
} from './education-guards.js';

export interface StudentProfileRecord {
  userId: string;
  ageGroup: 'UNDER_18' | 'ADULT';
  educationLevel: 'HIGH_SCHOOL' | 'BACHELOR' | 'MASTER' | 'PHD';
  currentField: string;
  interests: string[];
  targetCountries: string[];
  preferredLanguage: EducationLang;
  minorProtectionActive: boolean;
  minorNoticeFa: string | null;
  minorNoticeEn: string | null;
  updatedAt: string;
}

export interface StudyPlanWeek {
  weekNumber: number;
  phase: 'FOUNDATION' | 'DEEP_PRACTICE' | 'MOCK_REVIEW' | 'FINAL_READINESS';
  phaseLabelFa: string;
  phaseLabelEn: string;
  totalHours: number;
  allocations: Array<{
    subject: string;
    hours: number;
    focusFa: string;
    focusEn: string;
  }>;
}

export interface StudyPlanRecord {
  id: string;
  userId: string;
  title: string;
  language: EducationLang;
  planDepth: 'STANDARD_PLUS' | 'LONG_TERM_PRO';
  horizonWeeks: number;
  hoursPerDay: number;
  daysPerWeek: number;
  weeklyTotalHours: number;
  subjects: string[];
  weeks: StudyPlanWeek[];
  notesSanitized: string;
  piiRedactedCount: number;
  createdAt: string;
}

export interface ExamPrepPlanRecord {
  id: string;
  userId: string;
  examName: string;
  targetDate: string | null;
  weeksRemaining: number;
  hoursPerWeek: number;
  language: EducationLang;
  phases: Array<{
    phase: string;
    weeks: string;
    focusFa: string;
    focusEn: string;
    deliverablesFa: string[];
    deliverablesEn: string[];
  }>;
  officialSources: typeof OFFICIAL_ACADEMIC_SOURCES[number][];
  disclaimerFa: string;
  disclaimerEn: string;
  createdAt: string;
}

export interface AcademicDocumentDraftRecord {
  id: string;
  userId: string;
  documentType: 'SOP' | 'MOTIVATION_LETTER' | 'ACADEMIC_CV' | 'STUDY_PLAN_LETTER' | 'RECOMMENDATION_GUIDE';
  targetProgram: string;
  language: EducationLang;
  userContextSanitized: string;
  piiRedactedTypes: string[];
  outlineSections: Array<{ sectionFa: string; sectionEn: string; guidanceFa: string; guidanceEn: string }>;
  selfReviewChecklist: Array<{ itemFa: string; itemEn: string }>;
  integrityNoticeFa: string;
  integrityNoticeEn: string;
  createdAt: string;
}

export interface EducationalGoalRecord {
  id: string;
  userId: string;
  title: string;
  category: 'PATH_SELECTION' | 'EXAM' | 'LANGUAGE' | 'APPLICATION' | 'RESEARCH' | 'COURSEWORK';
  targetDate: string | null;
  progressPct: number;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  createdAt: string;
  updatedAt: string;
}

export interface StudyProgressLogRecord {
  id: string;
  userId: string;
  subject: string;
  moduleCode: string;
  minutesStudied: number;
  reflectionSanitized: string;
  piiRedactedCount: number;
  loggedAt: string;
}

function tierSatisfies(userTier: SubscriptionTierCode, minTier: EducationTier): boolean {
  if (minTier === 'PLUS') return userTier === 'PLUS' || userTier === 'PRO';
  return userTier === 'PRO';
}

function requireTier(userTier: SubscriptionTierCode, minTier: EducationTier, featureName: string) {
  if (!tierSatisfies(userTier, minTier)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      `${featureName} requires an active ${minTier} subscription.`,
      { requiredTier: minTier, currentTier: userTier },
    );
  }
}

export class EducationGuidanceService {
  private readonly profiles = new Map<string, StudentProfileRecord>();
  private readonly studyPlans = new Map<string, StudyPlanRecord>();
  private readonly documents = new Map<string, AcademicDocumentDraftRecord>();
  private readonly goals = new Map<string, EducationalGoalRecord>();
  private readonly progressLogs = new Map<string, StudyProgressLogRecord>();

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
    const profile = userId ? (this.profiles.get(userId) ?? null) : null;

    return {
      departmentNumber: EDUCATION_DEPARTMENT_NUMBER,
      departmentCode: EDUCATION_DEPARTMENT_CODE,
      department: EDUCATION_DEPARTMENT_SPEC,
      activeLanguages: ['fa', 'en'],
      userTier,
      requiresPaidExternalApi: false,
      aiRouterReady: readyProviders.length > 0,
      modules: EDUCATION_MODULES.map((m) => ({
        ...m,
        entitledForUser: tierSatisfies(userTier, m.minTier),
      })),
      officialSourceCount: OFFICIAL_ACADEMIC_SOURCES.length,
      majorCatalogCount: MAJOR_FIELDS_CATALOG.length,
      languagePathwayCount: LANGUAGE_PATHWAYS.length,
      boundaries: {
        neverFabricateRequirementsOrScholarships: true,
        neverGuaranteeAdmissionOrAwards: true,
        distinguishesGuidanceFromOfficialDecisions: true,
        academicIntegrityEnforced: true,
        minorPrivacyProtected: true,
      },
      profileSummary: profile
        ? {
            educationLevel: profile.educationLevel,
            ageGroup: profile.ageGroup,
            minorProtectionActive: profile.minorProtectionActive,
            preferredLanguage: profile.preferredLanguage,
          }
        : null,
      progressSummary: userId ? this.getProgressSummarySync(userId) : null,
    };
  }

  public async upsertStudentProfile(
    userId: string,
    input: {
      ageGroup: 'UNDER_18' | 'ADULT';
      educationLevel: 'HIGH_SCHOOL' | 'BACHELOR' | 'MASTER' | 'PHD';
      currentField: string;
      interests: string[];
      targetCountries: string[];
      preferredLanguage: EducationLang;
    },
    correlationId: string,
  ): Promise<StudentProfileRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Student Academic Profile');

    const safeField = redactSensitiveStudentPII(input.currentField.trim()).sanitized;
    const safeInterests = input.interests
      .map((i) => redactSensitiveStudentPII(i.trim()).sanitized)
      .filter(Boolean)
      .slice(0, 12);
    const safeCountries = input.targetCountries
      .map((c) => c.trim())
      .filter(Boolean)
      .slice(0, 8);
    const minor = buildMinorProtectionNotice(input.ageGroup);

    const record: StudentProfileRecord = {
      userId,
      ageGroup: input.ageGroup,
      educationLevel: input.educationLevel,
      currentField: safeField,
      interests: safeInterests,
      targetCountries: safeCountries,
      preferredLanguage: input.preferredLanguage,
      minorProtectionActive: minor.minorProtectionActive,
      minorNoticeFa: minor.noticeFa,
      minorNoticeEn: minor.noticeEn,
      updatedAt: new Date().toISOString(),
    };
    this.profiles.set(userId, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.education.profile_updated',
      resourceType: 'student_profile',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: {
        ageGroup: input.ageGroup,
        minorProtectionActive: minor.minorProtectionActive,
        educationLevel: input.educationLevel,
      },
    });
    return record;
  }

  public getStudentProfile(userId: string): StudentProfileRecord | null {
    return this.profiles.get(userId) ?? null;
  }

  public async deleteAllStudentData(userId: string, correlationId: string) {
    const removedProfile = this.profiles.delete(userId) ? 1 : 0;
    let removedPlans = 0;
    for (const [id, p] of this.studyPlans.entries()) {
      if (p.userId === userId) {
        this.studyPlans.delete(id);
        removedPlans += 1;
      }
    }
    let removedDocs = 0;
    for (const [id, d] of this.documents.entries()) {
      if (d.userId === userId) {
        this.documents.delete(id);
        removedDocs += 1;
      }
    }
    let removedGoals = 0;
    for (const [id, g] of this.goals.entries()) {
      if (g.userId === userId) {
        this.goals.delete(id);
        removedGoals += 1;
      }
    }
    let removedLogs = 0;
    for (const [id, l] of this.progressLogs.entries()) {
      if (l.userId === userId) {
        this.progressLogs.delete(id);
        removedLogs += 1;
      }
    }

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.education.data_erased',
      resourceType: 'student_data',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { removedProfile, removedPlans, removedDocs, removedGoals, removedLogs },
    });

    return {
      erased: true,
      removed: {
        profile: removedProfile,
        studyPlans: removedPlans,
        documents: removedDocs,
        goals: removedGoals,
        progressLogs: removedLogs,
      },
    };
  }

  public listMajors() {
    return MAJOR_FIELDS_CATALOG;
  }

  public async compareMajors(userId: string, majorCodes: string[], interests?: string[]) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Major & Field Comparison');

    const selected = MAJOR_FIELDS_CATALOG.filter((m) => majorCodes.includes(m.code));
    if (selected.length < 2) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Select at least 2 valid majors from the catalog to compare.');
    }

    const interestTokens = (interests ?? []).map((t) => t.toLowerCase().trim()).filter(Boolean);
    const enriched = selected.map((m) => {
      const haystack = [
        m.titleEn,
        m.titleFa,
        ...m.coreSubjectsEn,
        ...m.coreSubjectsFa,
        ...m.careerClustersEn,
        ...m.careerClustersFa,
      ]
        .join(' ')
        .toLowerCase();
      const matchedInterests = interestTokens.filter((tok) => haystack.includes(tok));
      return {
        ...m,
        matchedInterestKeywords: matchedInterests,
      };
    });

    return {
      comparedCount: enriched.length,
      majors: enriched,
      disclaimerFa:
        'این مقایسه آموزشی است؛ دروس دقیق، ظرفیت و شرایط پذیرش را از سرفصل رسمی دانشگاه مقصد بررسی کنید.',
      disclaimerEn:
        'Educational comparison only. Confirm exact curricula, prerequisites, and admission criteria on each university’s official website.',
      admissionGuaranteed: false,
    };
  }

  public async researchUniversities(
    userId: string,
    input: {
      region?: string;
      degreeLevel?: 'HIGH_SCHOOL' | 'BACHELOR' | 'MASTER' | 'PHD';
      detailedComparison?: boolean;
    },
  ) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'University Research & Guidance');

    if (input.detailedComparison) {
      requireTier(userTier, 'PRO', 'Detailed University Comparisons');
    }

    const filtered = OFFICIAL_ACADEMIC_SOURCES.filter((src) => {
      const isUniCategory =
        src.category === 'UNIVERSITY_PORTAL' || src.category === 'IMMIGRATION_STUDY';
      if (!isUniCategory) return false;
      if (input.region && input.region !== 'ALL' && src.region !== input.region) return false;
      if (input.degreeLevel && !src.degreeLevels.includes(input.degreeLevel)) return false;
      return true;
    });

    return {
      tierApplied: userTier,
      detailedComparisonEnabled: Boolean(input.detailedComparison && userTier === 'PRO'),
      sources: filtered,
      fabricatedDataUsed: false,
      admissionGuaranteed: false,
      comparisonChecklist: input.detailedComparison
        ? [
            { criterionFa: 'اعتبار رسمی دانشگاه در وزارت علوم/دولت مقصد', criterionEn: 'Official accreditation status' },
            { criterionFa: 'زبان تدریس و حداقل مدرک زبان رسمی', criterionEn: 'Language of instruction & verified score requirement' },
            { criterionFa: 'مهلت رسمی ثبت‌نام و ددلاین ارسال مدارک', criterionEn: 'Official intake window & document deadline' },
            { criterionFa: 'شهریه، هزینه زندگی و دسترسی به بورسیه رسمی', criterionEn: 'Verified tuition, living cost, and scholarship links' },
            { criterionFa: 'ساختار برنامه درسی، پایان‌نامه و نرخ پژوهش', criterionEn: 'Curriculum structure & research supervision' },
          ]
        : [],
      noticeFa:
        'فقط پورتال‌های رسمی دولت‌ها و دانشگاه‌ها معرفی شده‌اند. شرایط پذیرش، شهریه و مهلت‌ها ممکن است تغییر کنند و باید مستقیم در سایت رسمی بررسی شوند.',
      noticeEn:
        'Only official university and government portals are listed. Always confirm live admission rules, tuition, and deadlines directly at the source.',
    };
  }

  public async discoverScholarships(
    userId: string,
    input: {
      region?: string;
      degreeLevel?: 'HIGH_SCHOOL' | 'BACHELOR' | 'MASTER' | 'PHD';
    },
  ) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PRO', 'Scholarship Discovery');

    const sources = OFFICIAL_ACADEMIC_SOURCES.filter((src) => {
      if (src.category !== 'SCHOLARSHIP') return false;
      if (input.region && input.region !== 'ALL' && src.region !== input.region) return false;
      if (input.degreeLevel && !src.degreeLevels.includes(input.degreeLevel)) return false;
      return true;
    });

    return {
      sources,
      fabricatedDataUsed: false,
      scholarshipGuaranteed: false,
      verificationStepsFa: [
        'ملیت، مقطع تحصیلی و رشته مجاز را در سایت رسمی بررسی کنید.',
        'مهلت سال جاری (Deadline) و منطقه زمانی را مستقیماً تأیید کنید.',
        'شرایط پوشش هزینه (شهریه/کمک‌هزینه زندگی/بیمه) را بدون تکیه بر شایعات بخوانید.',
        'مواظب وب‌سایت‌ها یا آژانس‌هایی باشید که تضمین دریافت بورسیه می‌دهند.',
      ],
      verificationStepsEn: [
        'Verify eligible nationalities, degree level, and fields directly on the official portal.',
        'Confirm the current-cycle deadline and time zone at the source.',
        'Read exact coverage rules (tuition, stipend, health insurance) from official documentation.',
        'Be cautious of any third party guaranteeing scholarship awards.',
      ],
    };
  }

  public async generateStudyPlan(
    userId: string,
    input: {
      title: string;
      subjects: string[];
      hoursPerDay: number;
      daysPerWeek: number;
      horizonWeeks: number;
      language: EducationLang;
      notes?: string;
    },
    correlationId: string,
  ): Promise<StudyPlanRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Study Plan Generation');

    const isLongTerm = input.horizonWeeks > 8;
    if (isLongTerm) {
      requireTier(userTier, 'PRO', 'Personalized Long-Term Study Plans (>8 weeks)');
    }

    const integrity = evaluateAcademicIntegrity(`${input.title}\n${input.notes ?? ''}`);
    if (!integrity.allowed) {
      await this.audit.record({
        actorUserId: userId,
        action: 'ecosystem.education.integrity_blocked',
        resourceType: 'study_plan',
        resourceId: 'blocked',
        correlationId,
        outcome: 'DENIED',
        metadata: { violationCode: integrity.violationCode },
      });
      throw new AppError(400, 'VALIDATION_ERROR', integrity.messageEn ?? 'Blocked by academic integrity policy.', {
        violationCode: integrity.violationCode,
        messageFa: integrity.messageFa,
        ethicalAlternativeFa: integrity.ethicalAlternativeFa,
        ethicalAlternativeEn: integrity.ethicalAlternativeEn,
      });
    }

    const cleanSubjects = [...new Set(input.subjects.map((s) => s.trim()).filter(Boolean))].slice(0, 10);
    if (cleanSubjects.length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Provide at least one subject to generate a study plan.');
    }

    const pii = redactSensitiveStudentPII(input.notes ?? '');
    const weeklyTotalHours = Number((input.hoursPerDay * input.daysPerWeek).toFixed(1));
    const perSubjectBase = Number((weeklyTotalHours / cleanSubjects.length).toFixed(1));

    const weeks: StudyPlanWeek[] = [];
    for (let w = 1; w <= input.horizonWeeks; w += 1) {
      const ratio = w / input.horizonWeeks;
      let phase: StudyPlanWeek['phase'];
      let phaseLabelFa: string;
      let phaseLabelEn: string;
      let focusFa: string;
      let focusEn: string;

      if (ratio <= 0.35) {
        phase = 'FOUNDATION';
        phaseLabelFa = 'پایه‌سازی و درک مفاهیم';
        phaseLabelEn = 'Foundation & Core Concepts';
        focusFa = 'مطالعه عمیق منابع پایه و یادداشت‌برداری فعال';
        focusEn = 'Core textbook concepts and active note-taking';
      } else if (ratio <= 0.7) {
        phase = 'DEEP_PRACTICE';
        phaseLabelFa = 'تمرین عمیق و حل مسئله';
        phaseLabelEn = 'Deep Practice & Problem Solving';
        focusFa = 'تمرین‌های موضوعی، حل مسئله و مرور نقاط ضعف';
        focusEn = 'Targeted drills, problem sets, and weak-area repair';
      } else if (ratio <= 0.9) {
        phase = 'MOCK_REVIEW';
        phaseLabelFa = 'آزمون‌های شبیه‌سازی و تحلیل خطا';
        phaseLabelEn = 'Timed Practice & Error Review';
        focusFa = 'تمرین زمان‌بندی‌شده و ثبت خطاهای تکراری';
        focusEn = 'Timed mock sessions and structured error-log review';
      } else {
        phase = 'FINAL_READINESS';
        phaseLabelFa = 'جمع‌بندی و آمادگی نهایی';
        phaseLabelEn = 'Final Synthesis & Readiness';
        focusFa = 'مرور خلاصه‌ها، حفظ آرامش و خواب منظم';
        focusEn = 'High-yield summary review, consolidation, and rest';
      }

      const allocations = cleanSubjects.map((subject, idx) => {
        // Adjust last item so allocations match weeklyTotalHours closely
        const usedBefore = perSubjectBase * idx;
        const hours =
          idx === cleanSubjects.length - 1
            ? Math.max(0.5, Number((weeklyTotalHours - usedBefore).toFixed(1)))
            : perSubjectBase;
        return { subject, hours, focusFa, focusEn };
      });

      weeks.push({
        weekNumber: w,
        phase,
        phaseLabelFa,
        phaseLabelEn,
        totalHours: weeklyTotalHours,
        allocations,
      });
    }

    const record: StudyPlanRecord = {
      id: `stp_${crypto.randomUUID()}`,
      userId,
      title: input.title.trim(),
      language: input.language,
      planDepth: isLongTerm ? 'LONG_TERM_PRO' : 'STANDARD_PLUS',
      horizonWeeks: input.horizonWeeks,
      hoursPerDay: input.hoursPerDay,
      daysPerWeek: input.daysPerWeek,
      weeklyTotalHours,
      subjects: cleanSubjects,
      weeks,
      notesSanitized: pii.sanitized,
      piiRedactedCount: pii.redactedCount,
      createdAt: new Date().toISOString(),
    };

    this.studyPlans.set(record.id, record);
    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.education.study_plan_created',
      resourceType: 'study_plan',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: {
        horizonWeeks: record.horizonWeeks,
        planDepth: record.planDepth,
        subjectCount: cleanSubjects.length,
        piiRedactedCount: pii.redactedCount,
      },
    });
    return record;
  }

  public listStudyPlans(userId: string): StudyPlanRecord[] {
    return [...this.studyPlans.values()]
      .filter((p) => p.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public getStudyPlan(userId: string, planId: string): StudyPlanRecord {
    const plan = this.studyPlans.get(planId);
    if (!plan) {
      throw new AppError(404, 'NOT_FOUND', 'Study plan not found.');
    }
    if (plan.userId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only access your own study plans.');
    }
    return plan;
  }

  public async generateExamPrepPlan(
    userId: string,
    input: {
      examName: string;
      weeksRemaining: number;
      hoursPerWeek: number;
      language: EducationLang;
      targetDate?: string | null;
    },
  ): Promise<ExamPrepPlanRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Exam Preparation Planning');

    const integrity = evaluateAcademicIntegrity(input.examName);
    if (!integrity.allowed) {
      throw new AppError(400, 'VALIDATION_ERROR', integrity.messageEn ?? 'Blocked by academic integrity policy.', {
        violationCode: integrity.violationCode,
        messageFa: integrity.messageFa,
      });
    }

    const examLower = input.examName.toLowerCase();
    const matchedSources = OFFICIAL_ACADEMIC_SOURCES.filter((s) => {
      if (s.category !== 'LANGUAGE_EXAM') return false;
      if (examLower.includes('ielts')) return s.id === 'src-ielts-official';
      if (examLower.includes('toefl')) return s.id === 'src-ets-toefl';
      if (examLower.includes('کنکور') || examLower.includes('konkoor') || examLower.includes('sanjesh')) {
        return s.id === 'src-sanjesh-iran';
      }
      return true;
    });

    const w = input.weeksRemaining;
    const p1End = Math.max(1, Math.round(w * 0.25));
    const p2End = Math.max(p1End, Math.round(w * 0.65));
    const p3End = Math.max(p2End, Math.round(w * 0.9));

    return {
      id: `exm_${crypto.randomUUID()}`,
      userId,
      examName: input.examName.trim(),
      targetDate: input.targetDate ?? null,
      weeksRemaining: w,
      hoursPerWeek: input.hoursPerWeek,
      language: input.language,
      phases: [
        {
          phase: 'DIAGNOSTIC_AND_BASE',
          weeks: `1–${p1End}`,
          focusFa: 'سنجش اولیه سطح، شناخت ساختار رسمی آزمون و برنامه‌ریزی منابع',
          focusEn: 'Baseline diagnostic, official exam format review, and source selection',
          deliverablesFa: ['ثبت نمره یا وضعیت پایه واقعی', 'تعیین مباحث پرتکرار و ضعیف'],
          deliverablesEn: ['Record honest baseline score', 'Map weak areas and official syllabus topics'],
        },
        {
          phase: 'SKILL_BUILDING',
          weeks: `${Math.min(w, p1End + 1)}–${p2End}`,
          focusFa: 'پوشش هدفمند مباحث و تمرین با نمونه سؤالات رسمی',
          focusEn: 'Targeted topic coverage using official practice materials',
          deliverablesFa: ['مرور فعال یادداشت‌ها', 'دفترچه ثبت خطاها'],
          deliverablesEn: ['Active recall notes', 'Structured error log'],
        },
        {
          phase: 'TIMED_SIMULATIONS',
          weeks: `${Math.min(w, p2End + 1)}–${p3End}`,
          focusFa: 'شبیه‌سازی زمان‌بندی‌شده تحت شرایط واقعی آزمون',
          focusEn: 'Full timed simulations under exam-like conditions',
          deliverablesFa: ['تحلیل مدیریت زمان', 'برطرف کردن خطاهای پرتکرار'],
          deliverablesEn: ['Pacing adjustments', 'Eliminate recurring error patterns'],
        },
        {
          phase: 'TAPER_AND_READINESS',
          weeks: `${Math.min(w, p3End + 1)}–${w}`,
          focusFa: 'مرور سبک خلاصه‌ها، بررسی مدارک ورود و استراحت کافی',
          focusEn: 'Light summary consolidation, logistics check, and adequate rest',
          deliverablesFa: ['آماده‌سازی مدارک شناسایی طبق اطلاعیه رسمی', 'تثبیت خواب و تمرکز'],
          deliverablesEn: ['Verify official test-day rules & IDs', 'Protect sleep and focus'],
        },
      ],
      officialSources: matchedSources,
      disclaimerFa: 'هیچ نمره یا قبولی تضمین نمی‌شود. زمان‌بندی و منابع رسمی را مستقیماً در پورتال آزمون بررسی کنید.',
      disclaimerEn: 'No score or admission outcome is guaranteed. Verify official dates and rules directly with the test provider.',
      createdAt: new Date().toISOString(),
    };
  }

  public async getLanguagePathways(userId: string) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Language Learning Pathways');
    return {
      pathways: LANGUAGE_PATHWAYS,
      disclaimerFa: 'حداقل نمره زبان مورد نیاز هر دانشگاه را مستقیماً از وب‌سایت رسمی آن دانشگاه بررسی کنید.',
      disclaimerEn: 'Confirm minimum language score requirements directly on each target university’s official website.',
    };
  }

  public async createDocumentDraft(
    userId: string,
    input: {
      documentType: AcademicDocumentDraftRecord['documentType'];
      targetProgram: string;
      language: EducationLang;
      userContext: string;
    },
    correlationId: string,
  ): Promise<AcademicDocumentDraftRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PRO', 'Application Document & Academic CV Assistance');

    const integrity = evaluateAcademicIntegrity(`${input.targetProgram}\n${input.userContext}`);
    if (!integrity.allowed) {
      await this.audit.record({
        actorUserId: userId,
        action: 'ecosystem.education.integrity_blocked',
        resourceType: 'academic_document',
        resourceId: 'blocked',
        correlationId,
        outcome: 'DENIED',
        metadata: { violationCode: integrity.violationCode, documentType: input.documentType },
      });
      throw new AppError(400, 'VALIDATION_ERROR', integrity.messageEn ?? 'Blocked by academic integrity policy.', {
        violationCode: integrity.violationCode,
        messageFa: integrity.messageFa,
        ethicalAlternativeFa: integrity.ethicalAlternativeFa,
        ethicalAlternativeEn: integrity.ethicalAlternativeEn,
      });
    }

    const pii = redactSensitiveStudentPII(input.userContext);
    const outlineByType: Record<
      AcademicDocumentDraftRecord['documentType'],
      AcademicDocumentDraftRecord['outlineSections']
    > = {
      SOP: [
        { sectionFa: 'مقدمه و انگیزه واقعی', sectionEn: 'Authentic Motivation & Hook', guidanceFa: 'با تجربه واقعی خود شروع کنید و دلیل انتخاب این رشته را شفاف بیان کنید.', guidanceEn: 'Open with a genuine formative experience tied to your field.' },
        { sectionFa: 'سوابق تحصیلی و پژوهشی واقعی', sectionEn: 'Academic & Research Preparation', guidanceFa: 'فقط پروژه‌ها، دروس و دستاوردهای واقعی و قابل راستی‌آزمایی را ذکر کنید.', guidanceEn: 'Cite only verifiable coursework, projects, and outcomes.' },
        { sectionFa: 'تناسب با برنامه مقصد', sectionEn: 'Program Fit', guidanceFa: 'نام اساتید/آزمایشگاه‌ها را مستقیماً از وب‌سایت رسمی دانشگاه تأیید کنید.', guidanceEn: 'Reference real faculty/labs verified directly from official university pages.' },
        { sectionFa: 'اهداف آینده', sectionEn: 'Future Goals', guidanceFa: 'پیوند منطقی میان این مقطع و مسیر حرفه‌ای/پژوهشی آینده.', guidanceEn: 'Connect this degree logically to your long-term academic or career path.' },
      ],
      MOTIVATION_LETTER: [
        { sectionFa: 'معرفی کوتاه و هدف', sectionEn: 'Introduction & Target Program', guidanceFa: 'نام دقیق رشته و مقطع را از کاتالوگ رسمی بنویسید.', guidanceEn: 'State the exact official program name and level.' },
        { sectionFa: 'مهارت‌ها و شواهد', sectionEn: 'Evidence of Readiness', guidanceFa: 'به پروژه‌ها و نمونه‌های واقعی اشاره کنید.', guidanceEn: 'Support claims with real projects and coursework.' },
        { sectionFa: 'جمع‌بندی محترمانه', sectionEn: 'Closing', guidanceFa: 'قدردانی کوتاه و اعلام آمادگی برای بررسی بیشتر.', guidanceEn: 'Concise closing expressing readiness for review.' },
      ],
      ACADEMIC_CV: [
        { sectionFa: 'اطلاعات تماس حرفه‌ای (حداقلی)', sectionEn: 'Minimal Professional Contact Header', guidanceFa: 'فقط ایمیل حرفه‌ای و لینک پروفایل علمی عمومی.', guidanceEn: 'Keep personal details minimal; avoid national IDs or full street addresses.' },
        { sectionFa: 'تحصیلات (به‌ترتیب معکوس زمانی)', sectionEn: 'Education (Reverse Chronological)', guidanceFa: 'نام رسمی دانشگاه، رشته، بازه و معدل واقعی.', guidanceEn: 'Official institution name, degree, dates, and accurate GPA.' },
        { sectionFa: 'پژوهش، پروژه‌ها و مقالات واقعی', sectionEn: 'Research, Projects & Publications', guidanceFa: 'وضعیت دقیق انتشار (منتشرشده/پیش‌چاپ/در دست داوری) را شفاف بنویسید.', guidanceEn: 'Clearly label status (published, preprint, under review); never invent papers.' },
        { sectionFa: 'مهارت‌ها و زبان‌ها', sectionEn: 'Skills & Languages', guidanceFa: 'فقط مهارت‌ها و نمرات رسمی که مدرک آن‌ها را دارید.', guidanceEn: 'List only verifiable skills and official language test scores.' },
      ],
      STUDY_PLAN_LETTER: [
        { sectionFa: 'اهداف تحصیلی و دلیل انتخاب کشور/دانشگاه', sectionEn: 'Academic Goals & Rationale', guidanceFa: 'دلایل آکادمیک و واقعی انتخاب برنامه.', guidanceEn: 'Concrete academic reasons for choosing the program.' },
        { sectionFa: 'برنامه درسی و زمانی', sectionEn: 'Coursework & Timeline', guidanceFa: 'واحدهای رسمی وب‌سایت دانشگاه را بررسی و خلاصه کنید.', guidanceEn: 'Align with the official curriculum and expected duration.' },
        { sectionFa: 'برنامه پس از فارغ‌التحصیلی', sectionEn: 'Post-Graduation Plan', guidanceFa: 'مسیر حرفه‌ای واقعی و مستند.', guidanceEn: 'Realistic, coherent post-graduation trajectory.' },
      ],
      RECOMMENDATION_GUIDE: [
        { sectionFa: 'انتخاب توصیه‌کننده مناسب', sectionEn: 'Selecting Referees', guidanceFa: 'استاد یا سرپرستی که عملکرد واقعی شما را دیده است.', guidanceEn: 'Choose faculty/supervisors familiar with your real work.' },
        { sectionFa: 'بسته اطلاعات واقعی برای استاد', sectionEn: 'Factual Briefing Packet', guidanceFa: 'رزومه واقعی، فهرست دروس و مهلت رسمی را برای استاد بفرستید (هرگز به‌جای او نامه امضا یا جعل نکنید).', guidanceEn: 'Share your CV, coursework list, and official deadline — never fabricate or sign letters.' },
      ],
    };

    const record: AcademicDocumentDraftRecord = {
      id: `doc_${crypto.randomUUID()}`,
      userId,
      documentType: input.documentType,
      targetProgram: redactSensitiveStudentPII(input.targetProgram.trim()).sanitized,
      language: input.language,
      userContextSanitized: pii.sanitized,
      piiRedactedTypes: pii.redactedTypes,
      outlineSections: outlineByType[input.documentType],
      selfReviewChecklist: [
        { itemFa: 'تمام تاریخ‌ها، نمرات و دستاوردها واقعی و قابل اثبات هستند.', itemEn: 'All dates, scores, and achievements are factual and verifiable.' },
        { itemFa: 'اطلاعات حساس غیرضروری (کد ملی، شماره پاسپورت، آدرس منزل) حذف شده‌اند.', itemEn: 'Unnecessary sensitive PII (national ID, passport, street address) is removed.' },
        { itemFa: 'نام دقیق برنامه و مهلت از وب‌سایت رسمی دانشگاه تأیید شده است.', itemEn: 'Exact program title and deadline verified on the official university site.' },
        { itemFa: 'متن نهایی با قلم و مسئولیت شخصی خود دانشجو نگارش شده است.', itemEn: 'Final text is authored and verified personally by the applicant.' },
      ],
      integrityNoticeFa:
        'این خروجی صرفاً ساختار، چک‌لیست و راهنمای ویرایش اخلاقی است؛ هیچ دستاوردی ساخته نمی‌شود و ارسال به‌جای دانشجو انجام نمی‌گیرد.',
      integrityNoticeEn:
        'This output provides an ethical structure, checklist, and self-review rubric only — no fabricated achievements and no ghostwritten submissions.',
      createdAt: new Date().toISOString(),
    };

    this.documents.set(record.id, record);
    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.education.document_framework_created',
      resourceType: 'academic_document',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: {
        documentType: record.documentType,
        piiRedactedCount: pii.redactedCount,
      },
    });
    return record;
  }

  public listDocuments(userId: string): AcademicDocumentDraftRecord[] {
    return [...this.documents.values()]
      .filter((d) => d.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public deleteDocument(userId: string, docId: string) {
    const doc = this.documents.get(docId);
    if (!doc) {
      throw new AppError(404, 'NOT_FOUND', 'Academic document draft not found.');
    }
    if (doc.userId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only delete your own academic documents.');
    }
    this.documents.delete(docId);
    return { deleted: true, id: docId };
  }

  public async getResearchSkillsGuide(userId: string, level: 'BASIC' | 'ADVANCED') {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Research Skills Guidance');
    if (level === 'ADVANCED') {
      requireTier(userTier, 'PRO', 'Advanced Academic Research Assistance');
    }

    const researchSources = OFFICIAL_ACADEMIC_SOURCES.filter((s) => s.category === 'RESEARCH_INDEX');
    return {
      level,
      steps:
        level === 'BASIC'
          ? [
              { step: 1, titleFa: 'تعریف سؤال پژوهشی شفاف', titleEn: 'Define a focused research question' },
              { step: 2, titleFa: 'جست‌وجو در پایگاه‌های علمی معتبر و باز', titleEn: 'Search open, reputable scholarly indexes' },
              { step: 3, titleFa: 'ثبت دقیق منبع، نویسنده، سال و DOI', titleEn: 'Record author, year, title, and DOI accurately' },
              { step: 4, titleFa: 'پرهیز از کپی‌برداری و ارجاع شفاف', titleEn: 'Paraphrase faithfully and cite transparently' },
            ]
          : [
              { step: 1, titleFa: 'طراحی استراتژی جست‌وجو و معیار ورود/خروج مقاله', titleEn: 'Design search strategy & inclusion/exclusion criteria' },
              { step: 2, titleFa: 'ساخت ماتریس مرور ادبیات (روش، داده، محدودیت، شکاف)', titleEn: 'Build a literature review matrix (method, dataset, gap)' },
              { step: 3, titleFa: 'بررسی وضعیت داوری همتا و تکرارپذیری نتایج', titleEn: 'Verify peer-review status and reproducibility' },
              { step: 4, titleFa: 'استاندارد ارجاع‌دهی (APA / IEEE / MLA) و مدیریت مراجع', titleEn: 'Standardized citation management (APA/IEEE/MLA)' },
              { step: 5, titleFa: 'رعایت اخلاق پژوهش و حق نشر (کپی‌رایت)', titleEn: 'Respect research ethics, copyright, and original authorship' },
            ],
      openScholarlySources: researchSources,
      integrityNoticeFa: 'تمام ارجاعات باید از مقالات واقعی تأیید شوند؛ هیچ رفرنس جعلی تولید نمی‌شود.',
      integrityNoticeEn: 'All citations must come from real verified works; never fabricate references.',
    };
  }

  public async createGoal(
    userId: string,
    input: {
      title: string;
      category: EducationalGoalRecord['category'];
      targetDate?: string | null;
    },
    correlationId: string,
  ): Promise<EducationalGoalRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Educational Goal Management');

    const nowIso = new Date().toISOString();
    const record: EducationalGoalRecord = {
      id: `gol_${crypto.randomUUID()}`,
      userId,
      title: redactSensitiveStudentPII(input.title.trim()).sanitized,
      category: input.category,
      targetDate: input.targetDate ?? null,
      progressPct: 0,
      status: 'NOT_STARTED',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.goals.set(record.id, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.education.goal_created',
      resourceType: 'educational_goal',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { category: record.category },
    });
    return record;
  }

  public listGoals(userId: string): EducationalGoalRecord[] {
    return [...this.goals.values()]
      .filter((g) => g.userId === userId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  public updateGoalProgress(
    userId: string,
    goalId: string,
    progressPct: number,
  ): EducationalGoalRecord {
    const goal = this.goals.get(goalId);
    if (!goal) {
      throw new AppError(404, 'NOT_FOUND', 'Educational goal not found.');
    }
    if (goal.userId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only update your own educational goals.');
    }
    const clamped = Math.max(0, Math.min(100, Math.round(progressPct)));
    goal.progressPct = clamped;
    goal.status = clamped === 100 ? 'COMPLETED' : clamped > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';
    goal.updatedAt = new Date().toISOString();
    return goal;
  }

  public deleteGoal(userId: string, goalId: string) {
    const goal = this.goals.get(goalId);
    if (!goal) {
      throw new AppError(404, 'NOT_FOUND', 'Educational goal not found.');
    }
    if (goal.userId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only delete your own educational goals.');
    }
    this.goals.delete(goalId);
    return { deleted: true, id: goalId };
  }

  public async logProgressSession(
    userId: string,
    input: {
      subject: string;
      moduleCode: string;
      minutesStudied: number;
      reflection?: string;
    },
    correlationId: string,
  ): Promise<StudyProgressLogRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Learning Progress Tracking');

    const pii = redactSensitiveStudentPII(input.reflection ?? '');
    const record: StudyProgressLogRecord = {
      id: `prg_${crypto.randomUUID()}`,
      userId,
      subject: redactSensitiveStudentPII(input.subject.trim()).sanitized,
      moduleCode: input.moduleCode.trim(),
      minutesStudied: Math.round(input.minutesStudied),
      reflectionSanitized: pii.sanitized,
      piiRedactedCount: pii.redactedCount,
      loggedAt: new Date().toISOString(),
    };
    this.progressLogs.set(record.id, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.education.progress_logged',
      resourceType: 'study_progress',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { minutesStudied: record.minutesStudied, moduleCode: record.moduleCode },
    });
    return record;
  }

  public getProgressSummarySync(userId: string) {
    const logs = [...this.progressLogs.values()].filter((l) => l.userId === userId);
    const goals = [...this.goals.values()].filter((g) => g.userId === userId);
    const plans = [...this.studyPlans.values()].filter((p) => p.userId === userId);
    const docs = [...this.documents.values()].filter((d) => d.userId === userId);
    const totalMinutes = logs.reduce((acc, l) => acc + l.minutesStudied, 0);

    return {
      totalSessions: logs.length,
      totalMinutes,
      totalHours: Number((totalMinutes / 60).toFixed(2)),
      studyPlanCount: plans.length,
      documentDraftCount: docs.length,
      activeGoals: goals.filter((g) => g.status !== 'COMPLETED').length,
      completedGoals: goals.filter((g) => g.status === 'COMPLETED').length,
      recentLogs: logs
        .sort((a, b) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime())
        .slice(0, 10),
    };
  }
}
