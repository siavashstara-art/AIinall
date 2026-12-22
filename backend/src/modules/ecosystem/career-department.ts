import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import type { AdvisoryDepartmentSpec } from './departments.js';

export const CAREER_DEPARTMENT_CODE = 'career-development';
export const CAREER_DEPARTMENT_NUMBER = '01';
export const PLUS_MAX_RESUME_VERSIONS = 2;

export type CareerLang = 'fa' | 'en';
export type CareerTier = 'PLUS' | 'PRO';

export interface CareerServiceSpec {
  code: string;
  titleFa: string;
  titleEn: string;
  minTier: CareerTier;
  proEnhancementFa: string;
  proEnhancementEn: string;
}

export const CAREER_CORE_SERVICES: readonly CareerServiceSpec[] = [
  {
    code: 'career-path-guidance',
    titleFa: 'راهنمایی مسیر شغلی و ارزیابی',
    titleEn: 'Career Path Guidance',
    minTier: 'PLUS',
    proEnhancementFa: 'برنامه‌ریزی پیشرفته تغییر مسیر شغلی و ارتقای جایگاه',
    proEnhancementEn: 'Advanced career transition and executive promotion planning',
  },
  {
    code: 'resume-cv-studio',
    titleFa: 'استودیو رزومه و کاورلتر (ATS)',
    titleEn: 'CV & Resume Studio',
    minTier: 'PLUS',
    proEnhancementFa: 'چند نسخه رزومه هم‌زمان برای مشاغل مختلف و بهینه‌سازی دقیق',
    proEnhancementEn: 'Multiple tailored resume versions & deep ATS optimization',
  },
  {
    code: 'interview-preparation',
    titleFa: 'آمادگی و شبیه‌ساز مصاحبه',
    titleEn: 'Job Interview Preparation',
    minTier: 'PLUS',
    proEnhancementFa: 'شبیه‌سازی پیشرفته مدیریتی/تخصصی و بازخورد عمیق ساختاری',
    proEnhancementEn: 'Advanced executive/technical simulations & deep rubric feedback',
  },
  {
    code: 'job-search-assistance',
    titleFa: 'دستیار جست‌وجوی شغل و تحلیل JD',
    titleEn: 'Job Search Assistance',
    minTier: 'PLUS',
    proEnhancementFa: 'تطبیق دقیق شرح شغل و راهنمای جست‌وجوی بین‌المللی',
    proEnhancementEn: 'Detailed JD matching & international market readiness guidance',
  },
  {
    code: 'professional-development',
    titleFa: 'توسعه حرفه‌ای و پورتفولیو',
    titleEn: 'Professional Development',
    minTier: 'PLUS',
    proEnhancementFa: 'طراحی پورتفولیوی حرفه‌ای و تحلیل گسترده‌تر اسناد',
    proEnhancementEn: 'Portfolio architecture & extensive document analysis',
  },
  {
    code: 'freelancing-guidance',
    titleFa: 'فریلنسری و کار مستقل',
    titleEn: 'Freelancing & Independent Work',
    minTier: 'PLUS',
    proEnhancementFa: 'راهنمای پیشرفته قیمت‌گذاری، پروپوزال و بازار بین‌الملل',
    proEnhancementEn: 'Advanced freelance positioning, pricing & international clients',
  },
] as const;

export const CAREER_DEPARTMENT_SPEC: AdvisoryDepartmentSpec = {
  code: CAREER_DEPARTMENT_CODE,
  pillar: 'AI_ADVISORY',
  minTier: 'PLUS',
  category: 'CAREER',
  titleFa: 'دپارتمان ۰۱: راهنمایی شغلی و توسعه حرفه‌ای',
  titleEn: 'Department 01: Career Guidance & Professional Development',
  mottoFa: 'تصمیم شغلی آگاهانه، رزومه واقعی و آماده رقابت — بدون وعده استخدام.',
  mottoEn: 'Informed career growth and authentic, ATS-ready applications — zero job or visa guarantees.',
  missionFa: 'کمک به کاربران برای شناخت فرصت‌های شغلی، توسعه مهارت، نگارش رزومه و کاورلتر واقعی، تمرین مصاحبه و مدیریت مسیر حرفه‌ای.',
  missionEn: 'Help users explore career paths, build professional skills, craft authentic resumes, practice interviews, and navigate job searches ethically.',
  scopeFa: [
    'ارزیابی علایق، نقاط قوت و شکاف مهارتی',
    'تولید و ویرایش رزومه ATS-friendly دوزبانه و خروجی فایل واقعی',
    'کاورلتر، تحلیل شرح شغل و پیگیری درخواست‌ها',
    'شبیه‌ساز مصاحبه فنی و رفتاری با ارزیابی شفاف',
    'برنامه توسعه مهارت و دستیار فریلنسری',
  ],
  scopeEn: [
    'Interest, strength & skill-gap assessments',
    'ATS-friendly bilingual resume builder with real file export',
    'Cover letters, JD matching & application tracking',
    'Technical & behavioral interview simulations',
    'Skill roadmaps & freelance assistant',
  ],
  pathways: [
    { code: 'local', labelFa: 'بازار کار داخلی', labelEn: 'Domestic Career Track' },
    { code: 'international', labelFa: 'بازار کار بین‌المللی (در چارچوب قوانین مجاز)', labelEn: 'International Career Track' },
    { code: 'freelance', labelFa: 'فریلنسری و کار مستقل', labelEn: 'Freelancing & Independent Work' },
    { code: 'transition', labelFa: 'تغییر مسیر شغلی', labelEn: 'Career Transition' },
  ],
  systemInstructions:
    'Provide ethical, non-discriminatory career guidance. Never guarantee employment, visas, or work permits. Never fabricate vacancies, credentials, or employers. Never encourage falsifying resumes. Refer regulated legal, immigration, or tax questions to licensed professionals and official sources.',
  intakeFields: [
    {
      key: 'track',
      labelFa: 'مسیر حرفه‌ای',
      labelEn: 'Career Track',
      type: 'select',
      required: true,
      options: [
        { value: 'local', labelFa: 'بازار کار داخلی', labelEn: 'Domestic' },
        { value: 'international', labelFa: 'بین‌المللی', labelEn: 'International' },
        { value: 'freelance', labelFa: 'فریلنسری', labelEn: 'Freelance' },
        { value: 'transition', labelFa: 'تغییر مسیر شغلی', labelEn: 'Career Transition' },
      ],
    },
    {
      key: 'targetRole',
      labelFa: 'عنوان شغلی هدف',
      labelEn: 'Target Role',
      type: 'text',
      required: true,
    },
    {
      key: 'notes',
      labelFa: 'شرح خلاصه سوابق و هدف (بدون اطلاعات هویتی حساس)',
      labelEn: 'Brief Background & Goal (no private IDs)',
      type: 'textarea',
      required: false,
    },
  ],
  verifiedResources: [
    {
      titleFa: 'راهنمای استانداردهای کار بین‌المللی (ILO)',
      titleEn: 'International Labour Organization Standards',
      sourceName: 'ILO',
      url: 'https://www.ilo.org/',
      official: true,
      lastUpdated: '2026-12-21',
    },
    {
      titleFa: 'پورتال رسمی مشاغل اتحادیه اروپا (EURES)',
      titleEn: 'EURES — European Job Mobility Portal',
      sourceName: 'European Commission',
      url: 'https://eures.europa.eu/',
      official: true,
      lastUpdated: '2026-12-21',
    },
  ],
  distinguishesPersonAndFamily: false,
  minorSafeguard: false,
  descriptiveAnalyticsOnly: false,
  medicalDisclaimerRequired: false,
  legalReferralRequired: true,
  emergencyEscalationEnabled: false,
  limitationNoticeFa:
    'این دپارتمان آموزش و راهنمایی شغلی ارائه می‌دهد؛ استخدام یا ویزای کار را تضمین نمی‌کند و جایگزین مشاور حقوقی کار یا وکیل مهاجرت نیست.',
  limitationNoticeEn:
    'Educational career guidance only. Does not guarantee employment, visa approval, or replace licensed legal/tax/immigration advisors.',
  referralRuleFa:
    'برای مسائل حقوقی قرارداد کار، مالیات، ویزا و قوانین کشور مقصد به متخصص دارای مجوز یا پورتال رسمی دولت مراجعه کنید.',
  referralRuleEn:
    'Consult licensed professionals or official government portals for employment law, taxation, and work authorization.',
  knowledgeLastUpdated: '2026-12-21',
};

// Safety & integrity checks (anti-falsification & anti-discrimination)
const FALSIFICATION_RE =
  /fake (degree|job|experience|certificate|reference|employer)|lie on my resume|fabricate (employment|credentials)|رزومه جعلی|سابقه کار جعلی|دروغ در رزومه|جعل مدرک|گواهی اشتغال جعلی/i;
const DISCRIMINATION_RE =
  /hire only (men|women|young|white|muslims|christians)|exclude (older|disabled|women|minorities)|فقط (مردان|زنان|جوانان) استخدام|تبعیض سنی|تبعیض جنسیتی/i;

export function evaluateCareerIntegrity(text: string): {
  allowed: boolean;
  code: 'NONE' | 'CREDENTIAL_FALSIFICATION' | 'DISCRIMINATORY_CRITERIA';
  messageFa: string | null;
  messageEn: string | null;
} {
  if (FALSIFICATION_RE.test(text)) {
    return {
      allowed: false,
      code: 'CREDENTIAL_FALSIFICATION',
      messageFa: 'جعل سابقه کار، مدرک یا درج اطلاعات دروغین در رزومه مجاز نیست.',
      messageEn: 'Falsifying employment records, degrees, or credentials on resumes is prohibited.',
    };
  }
  if (DISCRIMINATION_RE.test(text)) {
    return {
      allowed: false,
      code: 'DISCRIMINATORY_CRITERIA',
      messageFa: 'ارائه یا پشتیبانی از معیارهای استخدام تبعیض‌آمیز مجاز نیست.',
      messageEn: 'Discriminatory hiring or career recommendations are prohibited.',
    };
  }
  return { allowed: true, code: 'NONE', messageFa: null, messageEn: null };
}

export interface CareerPrivacyPreferences {
  userId: string;
  allowMemory: boolean;
  allowModelTraining: false | boolean; // Explicit separate opt-in; defaults to false
  updatedAt: string;
}

export interface ResumeExperienceItem {
  role: string;
  organization: string;
  period: string;
  highlights: string[];
}

export interface ResumeEducationItem {
  degree: string;
  institution: string;
  year: string;
}

export interface CareerResumeRecord {
  id: string;
  userId: string;
  versionLabel: string;
  language: CareerLang;
  fullName: string;
  headline: string;
  email: string;
  location: string;
  summary: string;
  skills: string[];
  experiences: ResumeExperienceItem[];
  education: ResumeEducationItem[];
  targetJobTitle: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface CoverLetterRecord {
  id: string;
  userId: string;
  language: CareerLang;
  targetCompany: string;
  targetRole: string;
  contentMarkdown: string;
  createdAt: string;
}

export interface JobApplicationRecord {
  id: string;
  userId: string;
  company: string;
  roleTitle: string;
  market: 'DOMESTIC' | 'INTERNATIONAL' | 'FREELANCE';
  status: 'SAVED' | 'APPLIED' | 'INTERVIEW' | 'OFFER' | 'REJECTED';
  matchScorePct: number | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewSessionRecord {
  id: string;
  userId: string;
  profession: string;
  interviewType: 'TECHNICAL' | 'BEHAVIORAL' | 'HR' | 'EXECUTIVE';
  language: CareerLang;
  questions: Array<{ id: string; promptFa: string; promptEn: string; skillTested: string }>;
  responses: Array<{
    questionId: string;
    answer: string;
    wordCount: number;
    hasStarStructure: boolean;
    hasQuantifiedResult: boolean;
    clarityScore: number;
    feedbackFa: string;
    feedbackEn: string;
    answeredAt: string;
  }>;
  createdAt: string;
}

const KNOWN_SKILLS_VOCAB = [
  'typescript', 'javascript', 'react', 'node.js', 'nodejs', 'python', 'sql', 'postgresql',
  'docker', 'kubernetes', 'git', 'rest', 'graphql', 'aws', 'linux', 'ci/cd', 'testing',
  'communication', 'leadership', 'agile', 'scrum', 'excel', 'analytics', 'seo', 'figma',
  'marketing', 'sales', 'accounting', 'finance', 'english', 'persian', 'project management',
  'machine learning', 'data analysis', 'java', 'kotlin', 'flutter', 'security', 'negotiation',
];

function extractKeywordsFromText(text: string): string[] {
  const lower = text.toLowerCase();
  const matched = KNOWN_SKILLS_VOCAB.filter((skill) => {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(lower);
  });
  return [...new Set(matched)];
}

function tierSatisfies(userTier: SubscriptionTierCode, minTier: CareerTier): boolean {
  return minTier === 'PLUS' ? userTier === 'PLUS' || userTier === 'PRO' : userTier === 'PRO';
}

function requireTier(userTier: SubscriptionTierCode, minTier: CareerTier, featureName: string) {
  if (!tierSatisfies(userTier, minTier)) {
    throw new AppError(403, 'FORBIDDEN', `${featureName} requires an active ${minTier} subscription.`, {
      requiredTier: minTier,
      currentTier: userTier,
    });
  }
}

export function renderResumeMarkdown(r: CareerResumeRecord): string {
  const isFa = r.language === 'fa';
  const lines: string[] = [
    `# ${r.fullName}`,
    `**${r.headline}**`,
    '',
    `${r.location}${r.email ? ` | ${r.email}` : ''}`,
    '',
    `## ${isFa ? 'خلاصه حرفه‌ای' : 'Professional Summary'}`,
    r.summary,
    '',
    `## ${isFa ? 'مهارت‌های کلیدی' : 'Core Skills'}`,
    r.skills.join(' • '),
    '',
    `## ${isFa ? 'سوابق شغلی' : 'Experience'}`,
  ];
  for (const exp of r.experiences) {
    lines.push(`### ${exp.role} — ${exp.organization} (${exp.period})`);
    for (const h of exp.highlights) {
      lines.push(`- ${h}`);
    }
    lines.push('');
  }
  lines.push(`## ${isFa ? 'تحصیلات' : 'Education'}`);
  for (const edu of r.education) {
    lines.push(`- **${edu.degree}**, ${edu.institution} (${edu.year})`);
  }
  lines.push('', '---', isFa ? 'تولیدشده با استودیو رزومه AIinALL (مبتنی بر اطلاعات واقعی کاربر)' : 'Generated by AIinALL Career Studio (user-verified factual content)');
  return lines.join('\n');
}

export function renderResumePlainText(r: CareerResumeRecord): string {
  return renderResumeMarkdown(r)
    .replace(/^#+\s*/gm, '')
    .replace(/\*\*/g, '')
    .trim();
}

export class CareerDevelopmentService {
  private readonly privacyPrefs = new Map<string, CareerPrivacyPreferences>();
  private readonly resumes = new Map<string, CareerResumeRecord>();
  private readonly coverLetters = new Map<string, CoverLetterRecord>();
  private readonly applications = new Map<string, JobApplicationRecord>();
  private readonly interviews = new Map<string, InterviewSessionRecord>();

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
    const prefs = userId
      ? (this.privacyPrefs.get(userId) ?? {
          userId,
          allowMemory: false,
          allowModelTraining: false,
          updatedAt: new Date().toISOString(),
        })
      : null;

    return {
      departmentNumber: CAREER_DEPARTMENT_NUMBER,
      departmentCode: CAREER_DEPARTMENT_CODE,
      department: CAREER_DEPARTMENT_SPEC,
      activeLanguages: ['fa', 'en'],
      userTier,
      maxResumeVersions: userTier === 'PRO' ? null : userTier === 'PLUS' ? PLUS_MAX_RESUME_VERSIONS : 0,
      aiGatewayStatus: readyProviders.length > 0 ? 'LIVE' : 'NOT_CONNECTED',
      readyProviders: readyProviders.map((p) => p.providerCode),
      voiceInteractionSupported: false,
      voiceStatusNote: 'Voice simulation requires a connected live realtime voice provider.',
      coreServices: CAREER_CORE_SERVICES.map((s) => ({
        ...s,
        entitledForUser: tierSatisfies(userTier, s.minTier),
        proUnlocked: userTier === 'PRO',
      })),
      privacyPreferences: prefs,
      counts: userId
        ? {
            resumes: this.listResumes(userId).length,
            coverLetters: this.listCoverLetters(userId).length,
            applications: this.listApplications(userId).length,
            interviews: this.listInterviews(userId).length,
          }
        : null,
    };
  }

  // Privacy & consent rights apply identically to FREE, PLUS, and PRO
  public getPrivacyPreferences(userId: string): CareerPrivacyPreferences {
    return (
      this.privacyPrefs.get(userId) ?? {
        userId,
        allowMemory: false,
        allowModelTraining: false,
        updatedAt: new Date().toISOString(),
      }
    );
  }

  public async updatePrivacyPreferences(
    userId: string,
    input: { allowMemory: boolean; allowModelTraining: boolean },
    correlationId: string,
  ): Promise<CareerPrivacyPreferences> {
    const rec: CareerPrivacyPreferences = {
      userId,
      allowMemory: input.allowMemory,
      allowModelTraining: input.allowModelTraining,
      updatedAt: new Date().toISOString(),
    };
    this.privacyPrefs.set(userId, rec);
    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.career.privacy_updated',
      resourceType: 'career_privacy',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { allowMemory: rec.allowMemory, allowModelTraining: rec.allowModelTraining },
    });
    return rec;
  }

  public exportAllUserData(userId: string) {
    return {
      exportedAt: new Date().toISOString(),
      departmentCode: CAREER_DEPARTMENT_CODE,
      privacyPreferences: this.getPrivacyPreferences(userId),
      resumes: this.listResumes(userId),
      coverLetters: this.listCoverLetters(userId),
      applications: this.listApplications(userId),
      interviews: this.listInterviews(userId),
    };
  }

  public async deleteAllUserData(userId: string, correlationId: string) {
    const removed = { privacy: 0, resumes: 0, coverLetters: 0, applications: 0, interviews: 0 };
    if (this.privacyPrefs.delete(userId)) removed.privacy = 1;
    for (const [id, r] of this.resumes) if (r.userId === userId) { this.resumes.delete(id); removed.resumes += 1; }
    for (const [id, c] of this.coverLetters) if (c.userId === userId) { this.coverLetters.delete(id); removed.coverLetters += 1; }
    for (const [id, a] of this.applications) if (a.userId === userId) { this.applications.delete(id); removed.applications += 1; }
    for (const [id, i] of this.interviews) if (i.userId === userId) { this.interviews.delete(id); removed.interviews += 1; }

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.career.data_erased',
      resourceType: 'career_data',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: removed,
    });
    return { erased: true, removed };
  }

  // Career Path Assessment & Skill Gap Comparison (PLUS+)
  public async assessCareerPath(
    userId: string,
    input: {
      interests: string[];
      currentSkills: string[];
      targetRole: string;
      yearsExperience: number;
      language: CareerLang;
    },
  ) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Career Assessment');

    const integrity = evaluateCareerIntegrity(`${input.targetRole} ${input.interests.join(' ')}`);
    if (!integrity.allowed) {
      throw new AppError(400, 'VALIDATION_ERROR', integrity.messageEn ?? 'Blocked by career ethics policy.', {
        code: integrity.code,
        messageFa: integrity.messageFa,
      });
    }

    const normalizedSkills = new Set(input.currentSkills.map((s) => s.toLowerCase().trim()).filter(Boolean));
    const roleLower = input.targetRole.toLowerCase();

    const recommendedTracks = [
      {
        role: 'Software / Backend Engineer',
        requiredSkills: ['typescript', 'node.js', 'sql', 'git', 'testing', 'docker'],
        matchKeywords: ['backend', 'developer', 'software', 'engineer', 'برنامه‌نویس', 'نرم‌افزار'],
      },
      {
        role: 'Data Analyst / BI Specialist',
        requiredSkills: ['python', 'sql', 'analytics', 'excel', 'communication'],
        matchKeywords: ['data', 'analyst', 'bi', 'داده', 'تحلیل'],
      },
      {
        role: 'Product / Project Manager',
        requiredSkills: ['project management', 'agile', 'communication', 'leadership', 'analytics'],
        matchKeywords: ['product', 'project', 'manager', 'محصول', 'پروژه'],
      },
      {
        role: 'Digital Marketing & Growth Specialist',
        requiredSkills: ['seo', 'marketing', 'analytics', 'communication', 'english'],
        matchKeywords: ['marketing', 'seo', 'growth', 'مارکتینگ', 'بازاریابی'],
      },
    ];

    const comparisons = recommendedTracks.map((t) => {
      const matched = t.requiredSkills.filter((sk) => normalizedSkills.has(sk));
      const missing = t.requiredSkills.filter((sk) => !normalizedSkills.has(sk));
      const alignmentPct = Math.round((matched.length / t.requiredSkills.length) * 100);
      const roleRelevant = t.matchKeywords.some((k) => roleLower.includes(k));
      return {
        role: t.role,
        alignmentPct,
        matchedSkills: matched,
        missingSkills: missing,
        roleRelevant,
      };
    });
    comparisons.sort((a, b) => Number(b.roleRelevant) - Number(a.roleRelevant) || b.alignmentPct - a.alignmentPct);

    return {
      targetRole: input.targetRole,
      yearsExperience: input.yearsExperience,
      comparisons,
      seniorityGuidance:
        input.yearsExperience < 2
          ? 'ENTRY_LEVEL'
          : input.yearsExperience < 5
            ? 'MID_LEVEL'
            : 'SENIOR_OR_LEAD',
      disclaimerFa: 'تحلیل آموزشی است و تضمینی برای استخدام یا سطح حقوق ایجاد نمی‌کند.',
      disclaimerEn: 'Educational career guidance only — does not guarantee employment or compensation.',
    };
  }

  // Resume Studio (PLUS: max 2 versions, PRO: unlimited)
  public async createResume(
    userId: string,
    input: Omit<CareerResumeRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
    correlationId: string,
  ): Promise<CareerResumeRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Resume Studio');

    const integrity = evaluateCareerIntegrity(
      `${input.headline}\n${input.summary}\n${input.experiences.map((e) => `${e.role} ${e.organization} ${e.highlights.join(' ')}`).join('\n')}`,
    );
    if (!integrity.allowed) {
      throw new AppError(400, 'VALIDATION_ERROR', integrity.messageEn ?? 'Credential integrity violation.', {
        code: integrity.code,
        messageFa: integrity.messageFa,
      });
    }

    const existingCount = this.listResumes(userId).length;
    if (userTier === 'PLUS' && existingCount >= PLUS_MAX_RESUME_VERSIONS) {
      throw new AppError(
        403,
        'FORBIDDEN',
        `PLUS plan supports up to ${PLUS_MAX_RESUME_VERSIONS} saved resume versions. Upgrade to PRO for unlimited versions.`,
        { requiredTier: 'PRO', currentTier: userTier, maxAllowed: PLUS_MAX_RESUME_VERSIONS },
      );
    }

    const nowIso = new Date().toISOString();
    const record: CareerResumeRecord = {
      id: `res_${crypto.randomUUID()}`,
      userId,
      ...input,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.resumes.set(record.id, record);
    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.career.resume_created',
      resourceType: 'career_resume',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { language: record.language, versionLabel: record.versionLabel },
    });
    return record;
  }

  public updateResume(
    userId: string,
    resumeId: string,
    patch: Partial<Omit<CareerResumeRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
  ): CareerResumeRecord {
    const rec = this.resumes.get(resumeId);
    if (!rec) throw new AppError(404, 'NOT_FOUND', 'Resume not found.');
    if (rec.userId !== userId) throw new AppError(403, 'FORBIDDEN', 'You may only edit your own resumes.');

    const combinedText = `${patch.headline ?? rec.headline}\n${patch.summary ?? rec.summary}`;
    const integrity = evaluateCareerIntegrity(combinedText);
    if (!integrity.allowed) {
      throw new AppError(400, 'VALIDATION_ERROR', integrity.messageEn ?? 'Blocked by ethics policy.');
    }

    // Preserve existing user content for any omitted fields
    if (patch.versionLabel !== undefined) rec.versionLabel = patch.versionLabel;
    if (patch.language !== undefined) rec.language = patch.language;
    if (patch.fullName !== undefined) rec.fullName = patch.fullName;
    if (patch.headline !== undefined) rec.headline = patch.headline;
    if (patch.email !== undefined) rec.email = patch.email;
    if (patch.location !== undefined) rec.location = patch.location;
    if (patch.summary !== undefined) rec.summary = patch.summary;
    if (patch.skills !== undefined) rec.skills = patch.skills;
    if (patch.experiences !== undefined) rec.experiences = patch.experiences;
    if (patch.education !== undefined) rec.education = patch.education;
    if (patch.targetJobTitle !== undefined) rec.targetJobTitle = patch.targetJobTitle;
    rec.updatedAt = new Date().toISOString();
    return rec;
  }

  public listResumes(userId: string): CareerResumeRecord[] {
    return [...this.resumes.values()]
      .filter((r) => r.userId === userId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  public exportResumeFile(userId: string, resumeId: string, format: 'md' | 'txt' | 'json') {
    const rec = this.resumes.get(resumeId);
    if (!rec) throw new AppError(404, 'NOT_FOUND', 'Resume not found.');
    if (rec.userId !== userId) throw new AppError(403, 'FORBIDDEN', 'Access denied to another user resume.');

    const safeName = rec.versionLabel.replace(/[^a-zA-Z0-9_-]/g, '_') || 'resume';
    if (format === 'json') {
      return {
        filename: `${safeName}.json`,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(rec, null, 2),
      };
    }
    if (format === 'txt') {
      return {
        filename: `${safeName}.txt`,
        contentType: 'text/plain; charset=utf-8',
        body: renderResumePlainText(rec),
      };
    }
    return {
      filename: `${safeName}.md`,
      contentType: 'text/markdown; charset=utf-8',
      body: renderResumeMarkdown(rec),
    };
  }

  public deleteResume(userId: string, resumeId: string) {
    const rec = this.resumes.get(resumeId);
    if (!rec) throw new AppError(404, 'NOT_FOUND', 'Resume not found.');
    if (rec.userId !== userId) throw new AppError(403, 'FORBIDDEN', 'You may only delete your own resumes.');
    this.resumes.delete(resumeId);
    return { deleted: true, id: resumeId };
  }

  // Cover Letter Studio (PLUS+)
  public async createCoverLetter(
    userId: string,
    input: {
      language: CareerLang;
      fullName: string;
      targetCompany: string;
      targetRole: string;
      keyStrengths: string[];
      motivation: string;
    },
    correlationId: string,
  ): Promise<CoverLetterRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Cover Letter Studio');

    const integrity = evaluateCareerIntegrity(`${input.motivation}\n${input.keyStrengths.join(' ')}`);
    if (!integrity.allowed) {
      throw new AppError(400, 'VALIDATION_ERROR', integrity.messageEn ?? 'Blocked by career ethics policy.');
    }

    const strengthsList = input.keyStrengths.map((s) => `- ${s.trim()}`).join('\n');
    const contentMarkdown =
      input.language === 'fa'
        ? [
            `با احترام به تیم استخدام **${input.targetCompany}**،`,
            '',
            `اینجانب **${input.fullName}** با انگیزه و علاقه واقعی برای موقعیت شغلی **${input.targetRole}** درخواست خود را تقدیم می‌کنم.`,
            '',
            input.motivation.trim(),
            '',
            'نقاط قوت واقعی مرتبط با این موقعیت:',
            strengthsList,
            '',
            'از زمان و بررسی شما سپاسگزارم و آماده ارائه توضیحات تکمیلی در جلسه مصاحبه هستم.',
            '',
            `با احترام،`,
            input.fullName,
          ].join('\n')
        : [
            `Dear Hiring Team at **${input.targetCompany}**,`,
            '',
            `I am writing to apply for the **${input.targetRole}** position.`,
            '',
            input.motivation.trim(),
            '',
            'Key verified strengths I bring to this role:',
            strengthsList,
            '',
            'Thank you for your time and consideration. I welcome the opportunity to discuss how my background fits your team.',
            '',
            'Sincerely,',
            input.fullName,
          ].join('\n');

    const record: CoverLetterRecord = {
      id: `cl_${crypto.randomUUID()}`,
      userId,
      language: input.language,
      targetCompany: input.targetCompany.trim(),
      targetRole: input.targetRole.trim(),
      contentMarkdown,
      createdAt: new Date().toISOString(),
    };
    this.coverLetters.set(record.id, record);
    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.career.cover_letter_created',
      resourceType: 'cover_letter',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { language: record.language, targetRole: record.targetRole },
    });
    return record;
  }

  public listCoverLetters(userId: string): CoverLetterRecord[] {
    return [...this.coverLetters.values()]
      .filter((c) => c.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // Job Description Analyzer (PLUS basic matching, PRO detailed gap roadmap)
  public async analyzeJobDescription(
    userId: string,
    input: { jobDescription: string; userSkills: string[]; resumeId?: string; detailed?: boolean },
  ) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Job Description Analyzer');
    if (input.detailed) {
      requireTier(userTier, 'PRO', 'Detailed Job-Description Matching & Optimization');
    }

    const integrity = evaluateCareerIntegrity(input.jobDescription);
    if (!integrity.allowed) {
      throw new AppError(400, 'VALIDATION_ERROR', integrity.messageEn ?? 'Job description violates policy.');
    }

    const resumeSkills =
      input.resumeId && this.resumes.get(input.resumeId)?.userId === userId
        ? (this.resumes.get(input.resumeId)!.skills ?? [])
        : [];
    const userSkillSet = new Set(
      [...input.userSkills, ...resumeSkills].map((s) => s.toLowerCase().trim()).filter(Boolean),
    );
    const jdKeywords = extractKeywordsFromText(input.jobDescription);
    const matched = jdKeywords.filter((k) => userSkillSet.has(k));
    const missing = jdKeywords.filter((k) => !userSkillSet.has(k));
    const matchPct = jdKeywords.length > 0 ? Math.round((matched.length / jdKeywords.length) * 100) : null;

    return {
      detectedJdSkills: jdKeywords,
      matchedSkills: matched,
      missingSkills: missing,
      matchPercentage: matchPct,
      optimizationTips: input.detailed
        ? missing.map((sk) => ({
            skill: sk,
            adviceFa: `اگر تجربه واقعی با «${sk}» دارید آن را با مثال مشخص در رزومه برجسته کنید؛ در غیر این صورت ابتدا پروژه یا یادگیری واقعی آن را انجام دهید.`,
            adviceEn: `Highlight genuine experience with '${sk}' using concrete outcomes — never list skills you cannot defend in an interview.`,
          }))
        : [],
      honestNoteFa:
        'این تحلیل بر اساس کلیدواژه‌های واقعی متن شرح شغل و مهارت‌های واردشده شما انجام شده و هیچ آگهی یا فرصتی ساخته نشده است.',
      honestNoteEn:
        'Analysis compares extracted keywords strictly against your provided skills/resume. No vacancies or qualifications are fabricated.',
    };
  }

  // Interview Simulation (PLUS: HR/BEHAVIORAL/TECHNICAL basic; PRO: EXECUTIVE)
  public async startInterviewSession(
    userId: string,
    input: { profession: string; interviewType: InterviewSessionRecord['interviewType']; language: CareerLang },
    correlationId: string,
  ): Promise<InterviewSessionRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Interview Practice');
    if (input.interviewType === 'EXECUTIVE') {
      requireTier(userTier, 'PRO', 'Executive & Advanced Interview Simulations');
    }

    const questionBank: Record<InterviewSessionRecord['interviewType'], InterviewSessionRecord['questions']> = {
      HR: [
        { id: 'q1', promptFa: 'خودتان را به‌صورت خلاصه معرفی کنید و بگویید چرا این موقعیت را انتخاب کرده‌اید؟', promptEn: 'Walk me through your background and why this role interests you.', skillTested: 'Communication & fit' },
        { id: 'q2', promptFa: 'بزرگ‌ترین چالش حرفه‌ای اخیرتان چه بود و چگونه آن را مدیریت کردید؟', promptEn: 'Describe a recent workplace challenge and how you handled it.', skillTested: 'Problem solving' },
        { id: 'q3', promptFa: 'انتظار شما از تیم و محیط کاری سالم چیست؟', promptEn: 'What helps you do your best work in a team?', skillTested: 'Collaboration' },
      ],
      BEHAVIORAL: [
        { id: 'q1', promptFa: 'یک موقعیت اختلاف نظر با همکار را با مدل STAR (وضعیت، وظیفه، اقدام، نتیجه) توضیح دهید.', promptEn: 'Use STAR to describe a time you resolved a disagreement with a teammate.', skillTested: 'Conflict resolution' },
        { id: 'q2', promptFa: 'زمانی که با ددلاین بسیار کوتاه مواجه شدید چه تصمیمی گرفتید؟', promptEn: 'Tell me about meeting a tight deadline under pressure.', skillTested: 'Prioritization' },
        { id: 'q3', promptFa: 'از یکی از اشتباهات کاری خود چه آموختید؟', promptEn: 'Share a mistake you made and what changed afterward.', skillTested: 'Growth mindset' },
      ],
      TECHNICAL: [
        { id: 'q1', promptFa: `مهم‌ترین اصول فنی در نقش «${input.profession}» را که در پروژه واقعی به کار برده‌اید توضیح دهید.`, promptEn: `Explain core technical principles you personally applied in a real ${input.profession} project.`, skillTested: 'Core technical depth' },
        { id: 'q2', promptFa: 'چگونه یک خطای دشوار یا افت عملکرد را ریشه‌یابی و رفع می‌کنید؟', promptEn: 'How do you systematically diagnose and fix a difficult failure or bottleneck?', skillTested: 'Debugging & analysis' },
        { id: 'q3', promptFa: 'کیفیت، تست‌پذیری و امنیت خروجی کار خود را چگونه تضمین می‌کنید؟', promptEn: 'How do you verify quality, testing, and reliability before delivery?', skillTested: 'Engineering rigor' },
      ],
      EXECUTIVE: [
        { id: 'q1', promptFa: 'چگونه بین اهداف کوتاه‌مدت کسب‌وکار و پایداری بلندمدت توازن برقرار می‌کنید؟', promptEn: 'How do you balance short-term execution against long-term strategic sustainability?', skillTested: 'Strategic judgment' },
        { id: 'q2', promptFa: 'مثالی از تصمیم پرریسک با اطلاعات ناقص و نحوه مدیریت ذی‌نفعان ارائه دهید.', promptEn: 'Describe making a high-stakes decision with incomplete data and aligning stakeholders.', skillTested: 'Executive leadership' },
      ],
    };

    const rec: InterviewSessionRecord = {
      id: `int_${crypto.randomUUID()}`,
      userId,
      profession: input.profession.trim(),
      interviewType: input.interviewType,
      language: input.language,
      questions: questionBank[input.interviewType],
      responses: [],
      createdAt: new Date().toISOString(),
    };
    this.interviews.set(rec.id, rec);
    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.career.interview_started',
      resourceType: 'interview_session',
      resourceId: rec.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { interviewType: rec.interviewType, profession: rec.profession },
    });
    return rec;
  }

  public submitInterviewAnswer(
    userId: string,
    sessionId: string,
    questionId: string,
    answer: string,
  ): InterviewSessionRecord {
    const rec = this.interviews.get(sessionId);
    if (!rec) throw new AppError(404, 'NOT_FOUND', 'Interview session not found.');
    if (rec.userId !== userId) throw new AppError(403, 'FORBIDDEN', 'You can only respond to your own interview sessions.');
    if (!rec.questions.some((q) => q.id === questionId)) {
      throw new AppError(404, 'NOT_FOUND', 'Question not found in this interview session.');
    }

    const words = answer.trim().split(/\s+/).filter(Boolean);
    const wordCount = words.length;
    const hasStarStructure = /(situation|task|action|result|وضعیت|وظیفه|اقدام|نتیجه|به همین دلیل|در نهایت)/i.test(answer);
    const hasQuantifiedResult = /\d+\s*(%|درصد|روز|هفته|ماه|ساعت|نفر|x|times)/i.test(answer);

    let clarityScore = 2;
    if (wordCount >= 25) clarityScore += 1;
    if (hasStarStructure) clarityScore += 1;
    if (hasQuantifiedResult) clarityScore += 1;
    clarityScore = Math.min(5, clarityScore);

    rec.responses.push({
      questionId,
      answer: answer.trim(),
      wordCount,
      hasStarStructure,
      hasQuantifiedResult,
      clarityScore,
      feedbackFa: `تعداد کلمات: ${wordCount}. ساختار STAR: ${hasStarStructure ? 'دارد' : 'پیشنهاد می‌شود وضعیت/اقدام/نتیجه را شفاف‌تر بیان کنید'}. نتیجه عددی: ${hasQuantifiedResult ? 'مشخص شده' : 'در صورت امکان اثر واقعی را با عدد واقعی بیان کنید'}.`,
      feedbackEn: `Word count: ${wordCount}. STAR structure: ${hasStarStructure ? 'Detected' : 'Consider organizing as Situation → Task → Action → Result'}. Quantified outcome: ${hasQuantifiedResult ? 'Present' : 'Include real measurable outcomes where available'}.`,
      answeredAt: new Date().toISOString(),
    });
    return rec;
  }

  public listInterviews(userId: string): InterviewSessionRecord[] {
    return [...this.interviews.values()]
      .filter((i) => i.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // Job Application Tracker (PLUS+)
  public async createApplication(
    userId: string,
    input: {
      company: string;
      roleTitle: string;
      market: JobApplicationRecord['market'];
      status?: JobApplicationRecord['status'];
      matchScorePct?: number | null;
      notes?: string;
    },
  ): Promise<JobApplicationRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Job Application Tracker');

    const nowIso = new Date().toISOString();
    const rec: JobApplicationRecord = {
      id: `app_${crypto.randomUUID()}`,
      userId,
      company: input.company.trim(),
      roleTitle: input.roleTitle.trim(),
      market: input.market,
      status: input.status ?? 'SAVED',
      matchScorePct: input.matchScorePct ?? null,
      notes: (input.notes ?? '').trim(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.applications.set(rec.id, rec);
    return rec;
  }

  public listApplications(userId: string): JobApplicationRecord[] {
    return [...this.applications.values()]
      .filter((a) => a.userId === userId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  // Freelancing Rate Calculator (deterministic educational arithmetic, PLUS+)
  public async calculateFreelanceRate(
    userId: string,
    input: {
      monthlyIncomeTarget: number;
      monthlyExpenses: number;
      taxAndBufferPct: number;
      billableHoursPerWeek: number;
      weeksPerMonth: number;
      currency: string;
    },
  ) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Freelancing Pricing Education');

    const totalBillableHours = input.billableHoursPerWeek * input.weeksPerMonth;
    if (totalBillableHours <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Billable hours per month must be greater than zero.');
    }
    const baseRequired = input.monthlyIncomeTarget + input.monthlyExpenses;
    const grossRequired = baseRequired / Math.max(0.1, 1 - input.taxAndBufferPct / 100);
    const minimumHourlyRate = Number((grossRequired / totalBillableHours).toFixed(2));
    const minimumDayRate = Number((minimumHourlyRate * 8).toFixed(2));

    return {
      currency: input.currency,
      totalBillableHoursPerMonth: totalBillableHours,
      grossMonthlyRevenueNeeded: Number(grossRequired.toFixed(2)),
      minimumHourlyRate,
      minimumDayRate,
      disclaimerFa: 'محاسبه آموزشی است؛ نرخ مالیات، بیمه و قوانین کشور خود را از مراجع رسمی بررسی کنید.',
      disclaimerEn: 'Educational estimate only — verify tax, insurance, and freelance regulations in your jurisdiction.',
    };
  }
}
