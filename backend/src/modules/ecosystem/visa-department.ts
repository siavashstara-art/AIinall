import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import type { AdvisoryDepartmentSpec } from './departments.js';

export const VISA_DEPARTMENT_CODE = 'visa-interview';
export const VISA_DEPARTMENT_ALIAS = 'visa-application-support';
export const VISA_DEPARTMENT_NUMBER = '10';

export type VisaLang = 'fa' | 'en';
export type VisaTier = 'PLUS' | 'PRO';

export interface VisaModuleSpec {
  number: number;
  code: string;
  titleFa: string;
  titleEn: string;
  descriptionFa: string;
  descriptionEn: string;
  minTier: VisaTier;
}

export const VISA_MODULES: readonly VisaModuleSpec[] = [
  {
    number: 1,
    code: 'visa-category-explorer',
    titleFa: 'کاوشگر دسته‌بندی ویزاها و شرایط قانونی',
    titleEn: 'Visa Category Explorer & Legal Requirements',
    descriptionFa: 'بررسی ویزاهای توریستی، دیدار خانواده، دانشجویی، کاری، تجاری، ترانزیت و اقامت دائم با تعرفه‌های رسمی دولتی.',
    descriptionEn: 'Explore tourist, family visit, student, employment, business, transit, and permanent residence categories with official fee schedules.',
    minTier: 'PLUS',
  },
  {
    number: 2,
    code: 'visa-interview-simulator',
    titleFa: 'شبیه‌ساز مصاحبه سفارت و فن بیان کنسولی',
    titleEn: 'Consular Interview Simulator & Etiquette',
    descriptionFa: 'پرسش و پاسخ شبیه‌سازی‌شده متناسب با کشور و نوع پرونده، ارزیابی تعهد بازگشت (Ties to Home) و شیوه پاسخ‌دهی موجز و بدون تناقض.',
    descriptionEn: 'Country-tailored simulated consular interviews evaluating non-immigrant intent, home ties, financial clarity, and concise etiquette.',
    minTier: 'PLUS',
  },
  {
    number: 3,
    code: 'refusal-history-analyzer',
    titleFa: 'تحلیل دلایل ریجکتی و بندهای قانونی رد ویزا',
    titleEn: 'Visa Refusal History & Clause Analyzer',
    descriptionFa: 'تحلیل بند 214(b) آمریکا، R216 کانادا، PIC 4020 استرالیا و بندهای شنگن؛ تفکیک دلیل اسمی از نقص ریشه‌ای و چک‌لیست اقدام مجدد.',
    descriptionEn: 'Analyze US 214(b), Canadian R216, Australian PIC 4020, and Schengen clauses; isolate underlying root causes and reapplication readiness.',
    minTier: 'PLUS',
  },
  {
    number: 4,
    code: 'document-preparation-checklist',
    titleFa: 'چک‌لیست مدارک رسمی و اثبات وابستگی به کشور',
    titleEn: 'Document Preparation & Home Ties Checklist',
    descriptionFa: 'تنظیم مدارک شغلی، صورت‌حساب گردش مالی معتبر (نه پول ناگهانی)، اسناد ملکی، گواهی اشتغال و استانداردهای ترجمه رسمی.',
    descriptionEn: 'Curated checklists for employment proof, verified banking turnover (no sudden lump sums), asset ties, and official sworn translations.',
    minTier: 'PLUS',
  },
  {
    number: 5,
    code: 'family-visit-invitation-support',
    titleFa: 'پشتیبانی ویزای دیدار بستگان و دعوت‌نامه رسمی',
    titleEn: 'Family Visit Guidance & Invitation Drafting',
    descriptionFa: 'راهنمای استاندارد دعوت‌نامه، مدارک بستگان دعوت‌کننده، اثبات وابستگی والدین مسن و بیمه درمانی مسافرتی.',
    descriptionEn: 'Guidance on formal invitations, host legal documentation, proving senior parents home ties, and travel insurance.',
    minTier: 'PLUS',
  },
  {
    number: 6,
    code: 'application-milestone-tracker',
    titleFa: 'رهگیری مراحل پرونده و زمان‌بندی اداری',
    titleEn: 'Application Milestone & Timeline Tracker',
    descriptionFa: 'ثبت و پیگیری مراحل تکمیل فرم، انگشت‌نگاری (Biometrics)، بررسی امنیتی (221g / Admin Processing) و تحویل گذرنامه.',
    descriptionEn: 'Track form submission, biometrics, consular appointment, administrative processing (221g), and passport return milestones.',
    minTier: 'PLUS',
  },
  {
    number: 7,
    code: 'official-information-center',
    titleFa: 'مرکز اطلاعات رسمی و پیوندهای مستقیم دولتی',
    titleEn: 'Official Government Visa Information Center',
    descriptionFa: 'پورتال‌های دولتی ایالات متحده، کانادا، استرالیا، آلمان و اتحادیه اروپا به همراه تاریخ آخرین راستی‌آزمایی.',
    descriptionEn: 'Direct government consular portals for USA, Canada, Australia, Germany, and the European Union with verification timestamps.',
    minTier: 'PLUS',
  },
] as const;

export interface OfficialConsularSource {
  id: string;
  country: string;
  authorityNameFa: string;
  authorityNameEn: string;
  portalUrl: string;
  appointmentSystemUrl: string;
  officialFeeScheduleUrl: string;
  lastVerified: string;
}

export const OFFICIAL_CONSULAR_SOURCES: readonly OfficialConsularSource[] = [
  {
    id: 'cons-usa-state',
    country: 'United States',
    authorityNameFa: 'وزارت امور خارجه ایالات متحده — امور کنسولی',
    authorityNameEn: 'U.S. Department of State — Bureau of Consular Affairs',
    portalUrl: 'https://travel.state.gov/content/travel/en/us-visas.html',
    appointmentSystemUrl: 'https://ais.usvisa-info.com/',
    officialFeeScheduleUrl: 'https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/fees/fees-visa-services.html',
    lastVerified: '2026-12-21',
  },
  {
    id: 'cons-canada-ircc',
    country: 'Canada',
    authorityNameFa: 'اداره مهاجرت، پناهندگی و شهروندی کانادا (IRCC)',
    authorityNameEn: 'Immigration, Refugees and Citizenship Canada (IRCC)',
    portalUrl: 'https://www.canada.ca/en/immigration-refugees-citizenship.html',
    appointmentSystemUrl: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/application/account.html',
    officialFeeScheduleUrl: 'https://www.cic.gc.ca/english/information/fees/fees.asp',
    lastVerified: '2026-12-21',
  },
  {
    id: 'cons-australia-homeaffairs',
    country: 'Australia',
    authorityNameFa: 'وزارت امور داخلی استرالیا — بخش ویزا و مهاجرت',
    authorityNameEn: 'Australian Department of Home Affairs — Immigration and Citizenship',
    portalUrl: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing',
    appointmentSystemUrl: 'https://online.immi.gov.au/lusc/login',
    officialFeeScheduleUrl: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/fees-and-charges/current-visa-pricing',
    lastVerified: '2026-12-21',
  },
  {
    id: 'cons-schengen-eu',
    country: 'European Union (Schengen)',
    authorityNameFa: 'کمیسیون اروپا — امور مهاجرت و روادید شنگن',
    authorityNameEn: 'European Commission — Migration and Home Affairs (Schengen Visa)',
    portalUrl: 'https://home-affairs.ec.europa.eu/policies/schengen-borders-and-visa/visa-policy_en',
    appointmentSystemUrl: 'https://visa.vfsglobal.com/',
    officialFeeScheduleUrl: 'https://home-affairs.ec.europa.eu/policies/schengen-borders-and-visa/visa-policy/calculating-visa-fees_en',
    lastVerified: '2026-12-21',
  },
  {
    id: 'cons-germany-diplo',
    country: 'Germany',
    authorityNameFa: 'وزارت امور خارجه آلمان (Auswärtiges Amt)',
    authorityNameEn: 'Federal Foreign Office of Germany (Auswärtiges Amt)',
    portalUrl: 'https://www.auswaertiges-amt.de/en/visa-service',
    appointmentSystemUrl: 'https://service2.diplo.de/rktermin/extern/choose_realmList.do',
    officialFeeScheduleUrl: 'https://www.auswaertiges-amt.de/en/visa-service/visabestimmungen-node',
    lastVerified: '2026-12-21',
  },
] as const;

export const VISA_DEPARTMENT_SPEC: AdvisoryDepartmentSpec = {
  code: VISA_DEPARTMENT_CODE,
  pillar: 'AI_ADVISORY',
  minTier: 'PLUS',
  category: 'GLOBAL_MOBILITY',
  titleFa: 'دپارتمان ۱۰: آمادگی مصاحبه سفارت و پشتیبانی پرونده ویزا',
  titleEn: 'Department 10: Visa Interview Preparation & Application Support',
  mottoFa: 'آمادگی صادقانه و مستند برای مصاحبه کنسولی؛ تقویت پیوند با وطن و رفع ابهامات پرونده.',
  mottoEn: 'Honest, evidence-based consular interview readiness — strengthening home ties without fabricated claims.',
  missionFa: 'کمک به متقاضیان ویزا برای درک روال‌های رسمی کنسولی، سامان‌دهی اسناد و مدارک، آمادگی برای پرسش‌های افسر ویزا، ریشه‌یابی ریجکتی‌های گذشته و رفع نقاط ضعف پرونده.',
  missionEn: 'Help applicants understand official visa procedures, organize documentation, prepare for consular interviews, identify application weaknesses, and understand past refusal grounds.',
  scopeFa: [
    'کاوشگر شرایط و تعرفه رسمی انواع ویزاها (آمریکا، کانادا، استرالیا، اروپا)',
    'شبیه‌ساز هوشمند مصاحبه کنسولی و پاسخ‌های استاندارد مبتنی بر صداقت',
    'ارزیابی و اثبات پیوند با کشور مبدأ (Ties to Home Country)',
    'تحلیل بندهای قانونی ریجکتی (214b آمریکا، R216 کانادا، بندهای شنگن)',
    'چک‌لیست مدارک رسمی مالی، شغلی، ملکی و ترجمه‌های معتبر',
    'راهنمای دعوت‌نامه برای ویزای دیدار والدین و خانواده',
    'رهگیری گام‌به‌گام مراحل پرونده و وضعیت کلیرنس / 221(g)',
  ],
  scopeEn: [
    'Official visa categories and government fee structures (USA, Canada, Australia, Schengen)',
    'Intelligent consular interview simulator emphasizing clarity and factual accuracy',
    'Evaluation and evidence structuring for ties to home country',
    'Legal refusal clause analysis (US 214(b), Canada R216, Schengen Article 32)',
    'Checklists for employment, steady banking turnover, and official translations',
    'Family visit support and formal invitation letter structuring',
    'Milestone tracking for consular appointments and administrative processing',
  ],
  pathways: [
    { code: 'interview_prep', labelFa: 'آمادگی برای مصاحبه حضوری سفارت', labelEn: 'Consular Interview Simulation' },
    { code: 'refusal_analysis', labelFa: 'تحلیل ریجکتی قبلی و برنامه اقدام مجدد', labelEn: 'Refusal Clause & Reapplication Analysis' },
    { code: 'documents_check', labelFa: 'بررسی مدارک و اثبات وابستگی به کشور', labelEn: 'Home Ties & Financial Evidence Review' },
    { code: 'family_visit', labelFa: 'ویزای دیدار خانواده و فرزندان خارج از کشور', labelEn: 'Family & Parental Visit Support' },
  ],
  workflowSteps: [
    { step: 1, titleFa: 'انتخاب کشور مقصد، نوع ویزا و سابقه پرونده', titleEn: 'Select destination, visa category, and application history' },
    { step: 2, titleFa: 'بررسی چک‌لیست مدارک رسمی و اثبات توان مالی واقعی', titleEn: 'Review official document checklist and legitimate financial records' },
    { step: 3, titleFa: 'شبیه‌سازی مصاحبه کنسولی و تکنیک‌های پاسخ کوتاه و دقیق', titleEn: 'Run simulated consular interview with concise answering drills' },
    { step: 4, titleFa: 'تحلیل نقاط ضعف، تناقضات احتمالی یا دلایل ریجکتی گذشته', titleEn: 'Identify application inconsistencies or previous refusal clauses' },
    { step: 5, titleFa: 'تدوین برنامه تقویت مدارک پیوند به وطن پیش از اقدام مجدد', titleEn: 'Formulate home-ties reinforcement plan before reapplication' },
  ],
  systemInstructions:
    'You are a visa preparation and consular interview readiness advisor. You are NOT a consulate, embassy, government officer, or licensed immigration attorney. Never guarantee visa issuance or overturned refusals. Emphasize complete honesty with consular officers: never advise applicants to conceal information, submit unverified invitations, or invent ties. Train applicants to answer concisely, avoid contradictory statements, and present verifiable documentation. Automatically sanitize passport numbers and bank account details.',
  intakeFields: [
    {
      key: 'destinationCountry',
      labelFa: 'کشور مقصد',
      labelEn: 'Destination Country',
      type: 'select',
      required: true,
      options: [
        { value: 'usa', labelFa: 'ایالات متحده آمریکا (B1/B2, F1, J1)', labelEn: 'United States (B1/B2, F1, J1)' },
        { value: 'canada', labelFa: 'کانادا (Visitor, Study, Super Visa)', labelEn: 'Canada (Visitor, Study, Super Visa)' },
        { value: 'schengen', labelFa: 'کشورهای حوزه شنگن (آلمان، فرانسه، ایتالیا...)', labelEn: 'Schengen Area (Germany, France, Italy...)' },
        { value: 'australia', labelFa: 'استرالیا (Subclass 600, 500)', labelEn: 'Australia (Subclass 600, 500)' },
        { value: 'other', labelFa: 'سایر کشورها', labelEn: 'Other Countries' },
      ],
    },
    {
      key: 'visaCategory',
      labelFa: 'دسته روادید',
      labelEn: 'Visa Category',
      type: 'select',
      required: true,
      options: [
        { value: 'tourist_visitor', labelFa: 'گردشگری و توریستی', labelEn: 'Tourist / Short-term visitor' },
        { value: 'family_visit', labelFa: 'دیدار بستگان و فرزندان', labelEn: 'Family / Relative visit' },
        { value: 'student_academic', labelFa: 'تحصیلی و دانشجویی', labelEn: 'Student / Academic' },
        { value: 'business_short', labelFa: 'سفر تجاری، نمایشگاهی یا کنفرانس', labelEn: 'Business / Conference' },
        { value: 'work_employment', labelFa: 'کاری موقت یا تخصصی', labelEn: 'Work / Employment' },
      ],
    },
    {
      key: 'hasPreviousRefusal',
      labelFa: 'آیا سابقه ریجکتی ویزا از این کشور یا سایر کشورها دارید؟',
      labelEn: 'Do you have prior visa refusals?',
      type: 'select',
      required: true,
      options: [
        { value: 'no', labelFa: 'خیر، پرونده جدید است', labelEn: 'No, first-time application' },
        { value: 'yes_recent', labelFa: 'بله، طی ۲ سال اخیر', labelEn: 'Yes, within last 2 years' },
        { value: 'yes_past', labelFa: 'بله، بیش از ۲ سال قبل', labelEn: 'Yes, more than 2 years ago' },
      ],
    },
    {
      key: 'notes',
      labelFa: 'شرح مختصر موقعیت متقاضی (بدون شماره پاسپورت یا مشخصات حساب)',
      labelEn: 'Brief context (do NOT include passport or private financial numbers)',
      type: 'textarea',
      required: false,
    },
  ],
  verifiedResources: OFFICIAL_CONSULAR_SOURCES.map((s) => ({
    titleFa: s.authorityNameFa,
    titleEn: s.authorityNameEn,
    sourceName: s.country,
    url: s.portalUrl,
    official: true,
    lastUpdated: s.lastVerified,
  })),
  distinguishesPersonAndFamily: true,
  minorSafeguard: true,
  descriptiveAnalyticsOnly: false,
  medicalDisclaimerRequired: false,
  legalReferralRequired: true,
  emergencyEscalationEnabled: false,
  limitationNoticeFa:
    'این دپارتمان یک سیستم مشاوره‌ای و آموزشی است و نمایندگی کنسولی، سفارت یا وکیل دادگستری نیست. هیچ خروجی این سامانه تضمین دریافت ویزا یا لغو تصمیم افسر کنسولی تلقی نمی‌شود.',
  limitationNoticeEn:
    'Educational readiness and informational companion only — NOT an embassy, consulate, or licensed law firm. Does not guarantee visa approvals or overturned consular decisions.',
  referralRuleFa:
    'در پرونده‌های با پیچیدگی کیفری، منع ورود طولانی‌مدت (Inadmissibility / Misrepresentation) حتماً با وکلای مجاز دادگستری کشور مقصد مشورت نمایید.',
  referralRuleEn:
    'For inadmissibility grounds or formal misrepresentation findings, consult licensed immigration attorneys in the destination jurisdiction.',
  knowledgeLastUpdated: '2026-12-21',
};

// ==========================================
// INTERVIEW SIMULATION QUESTIONS & RUBRIC
// ==========================================

export interface ConsularInterviewQuestion {
  id: string;
  country: string;
  category: string;
  questionFa: string;
  questionEn: string;
  evaluates: 'INTENT_TO_RETURN' | 'FINANCIAL_STABILITY' | 'TRIP_PURPOSE' | 'ACADEMIC_FIT' | 'CONSISTENCY';
  consularPerspectiveFa: string;
  consularPerspectiveEn: string;
  modelAnswerBulletPointsFa: string[];
  modelAnswerBulletPointsEn: string[];
  etiquetteTipFa: string;
  etiquetteTipEn: string;
}

export const CONSULAR_QUESTIONS_CATALOG: readonly ConsularInterviewQuestion[] = [
  {
    id: 'us-f1-intent',
    country: 'United States',
    category: 'student_academic',
    questionFa: 'چرا می‌خواهید در آمریکا تحصیل کنید و بعد از فارغ‌التحصیلی چه برنامه‌ای دارید؟',
    questionEn: 'Why did you choose to study in the United States and what are your plans after graduation?',
    evaluates: 'INTENT_TO_RETURN',
    consularPerspectiveFa: 'افسر می‌خواهد مطمئن شود شما قصد اقامت دائم غیرقانونی ندارید و تحصیل در راستای ارتقای شغلی شما در ایران است.',
    consularPerspectiveEn: 'Consular officer evaluates non-immigrant intent under INA 214(b) and clear post-graduation career integration in home country.',
    modelAnswerBulletPointsFa: [
      'تمرکز دقیق روی تخصص آزمایشگاهی یا برنامه درسی منحصربه‌فرد دانشگاه انتخابی',
      'توضیح موقعیت کاری مشخص یا نیاز بازار کار صنعتی/دانشگاهی در ایران پس از اتمام دوره',
      'پرهیز از گفتن کلی‌گویی‌هایی مثل «آمریکا بهترین کشور است»',
    ],
    modelAnswerBulletPointsEn: [
      'Cite specific lab, faculty, or curriculum strengths of the admitted program',
      'Describe concrete industry or academic positions waiting in your home country',
      'Avoid vague platitudes like "America has the best education"',
    ],
    etiquetteTipFa: 'پاسخ را در ۳۰ الی ۴۵ ثانیه به پایان برسانید و مدارک را تا زمانی که افسر نخواسته روی باجه نگذارید.',
    etiquetteTipEn: 'Keep the spoken answer under 45 seconds; do not shove documents through the window unless asked.',
  },
  {
    id: 'us-b1b2-finance',
    country: 'United States',
    category: 'tourist_visitor',
    questionFa: 'چه کسی هزینه سفر شما را پرداخت می‌کند و شغل شما در ایران چیست؟',
    questionEn: 'Who is sponsoring your travel and what is your current occupation in your home country?',
    evaluates: 'FINANCIAL_STABILITY',
    consularPerspectiveFa: 'اثبات اینکه هزینه سفر متناسب با درآمد ماهانه و پس‌انداز شماست و خطر کار سیاه در مقصد وجود ندارد.',
    consularPerspectiveEn: 'Ensures travel expenses are proportionate to demonstrable domestic earnings without unauthorized employment risk.',
    modelAnswerBulletPointsFa: [
      'ذکر عنوان شغلی دقیق، سابقه کار به سال و ماهیت وظایف',
      'اعلام صریح اینکه هزینه‌ها از محل پس‌انداز شخصی پرداخت می‌شود',
      'ارائه صورت‌حساب گردش مالی ۶ ماهه متصل به واریز حقوق در صورت درخواست',
    ],
    modelAnswerBulletPointsEn: [
      'State exact job title, years of tenure, and primary responsibilities',
      'Confirm self-funding from demonstrable accumulated savings',
      'Be prepared to present verifiable multi-month bank statements with regular payroll entries',
    ],
    etiquetteTipFa: 'هرگز مبالغ را گرد نکنید یا غیرواقعی نگویید؛ با فرم DS-160 کاملاً هم‌خوانی داشته باشد.',
    etiquetteTipEn: 'Match figures precisely with your DS-160; discrepancies between oral statements and the form raise immediate red flags.',
  },
  {
    id: 'canada-visitor-ties',
    country: 'Canada',
    category: 'family_visit',
    questionFa: 'دلیل سفر شما به کانادا چیست و چه چیزی تضمین می‌کند سر موعد برمی‌گردید؟',
    questionEn: 'What is the primary purpose of visiting Canada and what ensures you will return before your authorized stay expires?',
    evaluates: 'INTENT_TO_RETURN',
    consularPerspectiveFa: 'بررسی بخش R216 قانون مهاجرت کانادا (IRPA) درباره تعلقات خانوادگی، دارایی و شغل پایدار در وطن.',
    consularPerspectiveEn: 'Assesses IRPA R216 compliance regarding substantial familial, financial, and employment roots in country of origin.',
    modelAnswerBulletPointsFa: [
      'مشخص کردن تاریخ دقیق رفت و برگشت متناسب با مرخصی شغلی',
      'اشاره به اعضای خانواده درجه یک مقیم در ایران (همسر، فرزندان، والدین)',
      'تعهدات شغلی یا پروژه‌هایی که بازگشت شما برای آن‌ها الزامی است',
    ],
    modelAnswerBulletPointsEn: [
      'State specific entry and departure dates matching approved leave from employment',
      'Highlight primary nuclear family members remaining in your home country',
      'Reference ongoing business contracts or projects requiring your in-person presence',
    ],
    etiquetteTipFa: 'داشتن فرزند یا خواهر/برادر در کانادا دلیل برای پنهان‌کاری نیست؛ کتمان واقعیت جرم ادعای کذب (Misrepresentation) است.',
    etiquetteTipEn: 'Never hide family members residing in Canada; omission constitutes misrepresentation with 5-year bans.',
  },
  {
    id: 'schengen-tourist-itinerary',
    country: 'European Union (Schengen)',
    category: 'tourist_visitor',
    questionFa: 'برنامه سفر شما در حوزه شنگن چگونه تنظیم شده و در کدام شهرها اقامت خواهید داشت؟',
    questionEn: 'What is your detailed itinerary within the Schengen area and which cities will you stay in?',
    evaluates: 'TRIP_PURPOSE',
    consularPerspectiveFa: 'تطابق کشور صادرکننده ویزا با مقصد اصلی (بیشترین شب اقامت) مطابق آیین‌نامه ویزای شنگن.',
    consularPerspectiveEn: 'Verifies the primary destination country under Schengen Visa Code rules (longest duration of stay).',
    modelAnswerBulletPointsFa: [
      'نام بردن دقیق هتل‌ها، پروازهای رزروشده و جاذبه‌های مورد نظر',
      'اثبات اینکه بیشترین مدت اقامت در کشور صادرکننده ویزاست',
      'ارائه بیمه مسافرتی معتبر شنگن با پوشش حداقل ۳۰,۰۰۰ یورو',
    ],
    modelAnswerBulletPointsEn: [
      'List confirmed accommodations, internal transit reservations, and specific sightseeing targets',
      'Demonstrate that the issuing country represents the main destination or first port of entry',
      'Have compliant travel health insurance certificate (minimum €30,000 coverage)',
    ],
    etiquetteTipFa: 'رزرو هتل‌های صوری که بعد از گرفتن وقت لغو می‌شوند ممکن است به ابطال ویزا در فرودگاه منجر شود.',
    etiquetteTipEn: 'Do not use fake or immediately-cancelled hotel reservations; immigration border police do live verifications.',
  },
] as const;

// ==========================================
// REFUSAL CLAUSE KNOWLEDGE BASE
// ==========================================

export interface RefusalClauseDetail {
  code: string;
  country: string;
  clauseTitleFa: string;
  clauseTitleEn: string;
  officialLegalTextSummaryFa: string;
  officialLegalTextSummaryEn: string;
  commonUnderlyingReasonsFa: string[];
  commonUnderlyingReasonsEn: string[];
  reapplicationAdviceFa: string[];
  reapplicationAdviceEn: string[];
}

export const REFUSAL_CLAUSES_CATALOG: readonly RefusalClauseDetail[] = [
  {
    code: 'US_INA_214B',
    country: 'United States',
    clauseTitleFa: 'بند 214(b) قانون مهاجرت و تابعیت آمریکا (عدم اثبات وابستگی کافی به کشور)',
    clauseTitleEn: 'INA Section 214(b) — Failure to Overcome Immigrant Presumption',
    officialLegalTextSummaryFa: 'طبق قانون آمریکا، هر متقاضی ویزای غیرمهاجرتی مهاجر فرض می‌شود، مگر آنکه اثبات کند دارای اقامتگاهی در خارج است که قصد ترک آن را ندارد.',
    officialLegalTextSummaryEn: 'Every alien is presumed to be an immigrant until they establish non-immigrant intent and strong ties to their country of residence.',
    commonUnderlyingReasonsFa: [
      'سفرهای قبلی کم و نداشتن سابقه خروج و بازگشت معتبر (Travel History ضعیف)',
      'وضعیت شغلی ناپایدار، درآمد نامشخص یا سابقه کار کوتاه‌مدت',
      'داشتن بستگان درجه یک زیاد در آمریکا که انگیزه ماندن را تقویت می‌کند',
      'پاسخ‌های حفظ‌شده، مضطرب یا متناقض با مندرجات فرم DS-160',
    ],
    commonUnderlyingReasonsEn: [
      'Limited international travel history showing return compliance',
      'Unstable employment, ambiguous source of income, or short job tenure',
      'Multiple close relatives settled in the US creating strong pull factors',
      'Rehearsed, evasive, or conflicting oral answers contradicting DS-160 entries',
    ],
    reapplicationAdviceFa: [
      'اگر شرایط زندگی یا مدارک شما تغییر ملموسی نکرده است، فوراً اقدام مجدد نکنید؛ رد مجدد بسیار محتمل است.',
      'روی تقویت وابستگی‌های اقتصادی، ملکی، شغلی یا کسب سوابق سفر به سایر کشورها کار کنید.',
      'در مصاحبه بعدی صادقانه تغییرات مثبت رخ‌داده نسبت به مصاحبه قبلی را بیان کنید.',
    ],
    reapplicationAdviceEn: [
      'Do not rush into an immediate reapplication without substantial material change in circumstances.',
      'Reinforce concrete home ties: tenure, promotion, property, or compliant travel history elsewhere.',
      'In any subsequent interview, clearly articulate what new material facts have evolved since the prior refusal.',
    ],
  },
  {
    code: 'US_INA_221G',
    country: 'United States',
    clauseTitleFa: 'بند 221(g) — بررسی اداری یا نقص مدرک (Administrative Processing)',
    clauseTitleEn: 'INA Section 221(g) — Incomplete Application / Administrative Processing',
    officialLegalTextSummaryFa: 'پرونده هنوز به نتیجه قطعی نرسیده و نیازمند بررسی امنیتی بیشتر، تأیید اصالت مدارک یا ارسال اطلاعات تکمیلی (فرم DS-5535) است.',
    officialLegalTextSummaryEn: 'The visa is pending further administrative processing or supplementary background/technology screening (e.g. DS-5535 questionnaire).',
    commonUnderlyingReasonsFa: [
      'رشته تحصیلی یا تخصصی حساس در فهرست فناوری‌های حساس (Technology Alert List - TAL)',
      'تشابه اسمی یا نیاز به بررسی پیشینه امنیتی',
      'نقص مدرک مشخص (مانند رزومه تفصیلی، طرح تحقیق Research Plan، یا دعوت‌نامه معتبر)',
    ],
    commonUnderlyingReasonsEn: [
      'STEM research falling under the Technology Alert List (TAL)',
      'Name match requiring inter-agency clearance',
      'Deficient documentary record (detailed CV, Research Plan, or official sponsor letter required)',
    ],
    reapplicationAdviceFa: [
      'این حالت رد قطعی نیست؛ نیازی به شروع پرونده جدید و پرداخت مجدد هزینه نیست مگر اینکه کنسولگری درخواست کند.',
      'مدارک خواسته‌شده را به‌طور دقیق و بدون دستکاری طبق دستورالعمل برگه 221(g) ارسال کنید.',
    ],
    reapplicationAdviceEn: [
      'This is not a final denial; do not open a duplicate application or repay fees unless specifically instructed.',
      'Provide the exact requested documentation cleanly and objectively per the consular 221(g) instruction letter.',
    ],
  },
  {
    code: 'CANADA_IRPA_R216',
    country: 'Canada',
    clauseTitleFa: 'آیین‌نامه مهاجرت کانادا بند R216(1)(b) — عدم اطمینان از ترک خاک کانادا',
    clauseTitleEn: 'Canada IRPA Regulation 216(1)(b) — Not Satisfied Applicant Will Leave Canada',
    officialLegalTextSummaryFa: 'افسر مهاجرت اقناع نشده است که متقاضی پس از پایان مدت اقامت مجاز، خاک کانادا را ترک خواهد کرد.',
    officialLegalTextSummaryEn: 'Officer is not satisfied that the applicant will leave Canada by the end of the period authorized for their stay.',
    commonUnderlyingReasonsFa: [
      'دارایی مالی و نقدینگی ناکافی یا گردش حساب با واریزهای ناگهانی بدون توجیه (Sudden Large Deposits)',
      'عدم تناسب دوره تحصیلی انتخابی با سوابق تحصیلی و شغلی گذشته متقاضی',
      'نبود شواهد کافی از پیوند به کشور مادری (عدم وجود ملک، کارفرما یا خانواده درجه یک)',
    ],
    commonUnderlyingReasonsEn: [
      'Insufficient verifiable funds or suspicious unearned lump-sum deposits in recent bank statements',
      'Lack of logical academic/career progression for the chosen study program',
      'Weak economic ties and absence of strong local family anchors',
    ],
    reapplicationAdviceFa: [
      'درخواست دریافت یادداشت‌های رسمی افسر (GCMS Notes) برای دانستن نظر دقیق و مستند افسر ویزا.',
      'تنظیم نامه‌ای توجیهی (Statement of Purpose / Letter of Explanation) مستدل و رفع دقیق بندهای اشاره‌شده در نوت.',
    ],
    reapplicationAdviceEn: [
      'Request official officer notes (GCMS Notes) to read the exact written rationale of the reviewing officer.',
      'Draft a comprehensive, evidence-backed Letter of Explanation directly resolving each noted vulnerability.',
    ],
  },
  {
    code: 'SCHENGEN_ARTICLE_32',
    country: 'European Union (Schengen)',
    clauseTitleFa: 'ماده ۳۲ آیین‌نامه روادید شنگن — هدف نامشخص یا تردید در بازگشت',
    clauseTitleEn: 'Schengen Visa Code Article 32 — Unjustified Purpose or Doubt of Return',
    officialLegalTextSummaryFa: 'اطلاعات ارائه‌شده درباره هدف و شرایط اقامت موجه نبوده یا تردید منطقی درباره قصد متقاضی برای ترک خاک کشورهای عضو وجود دارد.',
    officialLegalTextSummaryEn: 'The purpose and conditions of the intended stay were not justified, or there is reasonable doubt regarding intention to leave before visa expiry.',
    commonUnderlyingReasonsFa: [
      'رزرو هتل نامعتبر، بیمه مسافرتی ناقص یا بلیت‌های جعلی',
      'درآمد ناکافی در کشور مبدأ در مقایسه با هزینه‌های اقامت در اروپا',
      'عدم تطابق کشور مقصد اصلی با سفارتی که درخواست به آن ارائه شده است',
    ],
    commonUnderlyingReasonsEn: [
      'Invalid or unconfirmed hotel vouchers, non-compliant health insurance, or unverifiable flight tickets',
      'Inadequate verifiable income relative to standard European living and travel costs',
      'Applying to the incorrect Schengen consulate (forum shopping)',
    ],
    reapplicationAdviceFa: [
      'بررسی حق اعتراض (Remonstration) در سفارت مربوطه ظرف مهلت قانونی (معمولاً ۱ ماه).',
      'ارائه مدارک جدید از اشتغال فعال، صورت‌حساب رسمی بانکی با مهر شعبه و بیمه‌نامه معتبر.',
    ],
    reapplicationAdviceEn: [
      'Assess formal remonstration or administrative appeal within the statutory window (typically 1 month).',
      'Submit new corroborating documentation: stamped bank statements, employer leave letters, and confirmed bookings.',
    ],
  },
] as const;

// PII Sanitization for Visa records
const PASSPORT_RE = /\b[A-Za-z][0-9]{8}\b|\b\d{9}\b/g;
const NATIONAL_ID_RE = /\b\d{10}\b/g;
const CARD_RE = /\b(?:\d{4}[-\s]?){3}\d{4}\b/g;

function redactVisaPII(text: string): { sanitized: string; count: number } {
  let count = 0;
  const sanitized = text
    .replace(PASSPORT_RE, () => { count += 1; return '[REDACTED_PASSPORT]'; })
    .replace(NATIONAL_ID_RE, () => { count += 1; return '[REDACTED_NATIONAL_ID]'; })
    .replace(CARD_RE, () => { count += 1; return '[REDACTED_CARD]'; });
  return { sanitized, count };
}

function tierSatisfies(userTier: SubscriptionTierCode, minTier: VisaTier): boolean {
  return minTier === 'PLUS' ? userTier === 'PLUS' || userTier === 'PRO' : userTier === 'PRO';
}

function requireTier(userTier: SubscriptionTierCode, minTier: VisaTier, featureName: string) {
  if (!tierSatisfies(userTier, minTier)) {
    throw new AppError(403, 'FORBIDDEN', `${featureName} requires an active ${minTier} subscription.`, {
      requiredTier: minTier,
      currentTier: userTier,
    });
  }
}

export interface VisaPrivacyPreferences {
  userId: string;
  allowMemory: boolean;
  allowModelTraining: false;
  autoRedactSensitiveDocs: boolean;
  updatedAt: string;
}

export interface InterviewSessionRecord {
  id: string;
  userId: string;
  destinationCountry: string;
  visaCategory: string;
  questionId: string;
  questionTextFa: string;
  questionTextEn: string;
  userAnswerTranscript: string;
  evaluatedCriteria: {
    intentToReturnScore: number; // 1-10
    concisenessScore: number; // 1-10
    financialClarityScore: number; // 1-10
    overallReadiness: 'READY' | 'NEEDS_POLISHING' | 'HIGH_INCONSISTENCY_RISK';
  };
  actionableFeedbackFa: string[];
  actionableFeedbackEn: string[];
  piiRedactedCount: number;
  createdAt: string;
}

export interface RefusalAnalysisRecord {
  id: string;
  userId: string;
  destinationCountry: string;
  visaCategory: string;
  refusalClauseCode: string;
  statedReasonFa: string;
  statedReasonEn: string;
  underlyingRiskFactors: string[];
  reapplicationChecklist: Array<{ itemFa: string; itemEn: string }>;
  reversalDisclaimerFa: string;
  reversalDisclaimerEn: string;
  createdAt: string;
}

export interface ApplicationMilestoneRecord {
  id: string;
  userId: string;
  caseTitle: string;
  destinationCountry: string;
  visaCategory: string;
  currentMilestone: 'FORM_SUBMITTED' | 'BIOMETRICS_COMPLETED' | 'INTERVIEW_SCHEDULED' | 'ADMIN_PROCESSING_221G' | 'DECISION_ISSUED';
  targetDate: string | null;
  notesSanitized: string;
  updatedAt: string;
}

export class VisaApplicationSupportService {
  private readonly privacyPrefs = new Map<string, VisaPrivacyPreferences>();
  private readonly interviewSessions = new Map<string, InterviewSessionRecord>();
  private readonly refusalAnalyses = new Map<string, RefusalAnalysisRecord>();
  private readonly milestones = new Map<string, ApplicationMilestoneRecord>();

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
    const prefs = userId ? this.getPrivacyPreferences(userId) : null;

    return {
      departmentNumber: VISA_DEPARTMENT_NUMBER,
      departmentCode: VISA_DEPARTMENT_CODE,
      departmentAlias: VISA_DEPARTMENT_ALIAS,
      department: VISA_DEPARTMENT_SPEC,
      activeLanguages: ['fa', 'en'],
      userTier,
      aiGatewayStatus: readyProviders.length > 0 ? 'LIVE' : 'NOT_CONNECTED',
      voiceSimulationReady: readyProviders.some((p) => p.ready),
      modules: VISA_MODULES.map((m) => ({
        ...m,
        entitledForUser: tierSatisfies(userTier, m.minTier),
      })),
      officialConsularSources: OFFICIAL_CONSULAR_SOURCES,
      refusalClausesSummary: REFUSAL_CLAUSES_CATALOG.map((c) => ({
        code: c.code,
        country: c.country,
        titleFa: c.clauseTitleFa,
        titleEn: c.clauseTitleEn,
      })),
      boundaries: {
        isConsulateOrEmbassy: false,
        guaranteesVisa: false,
        guaranteesRefusalOverturn: false,
        representsApplicantsInCourt: false,
      },
      privacyPreferences: prefs,
      userMetrics: userId
        ? {
            interviewSessionsCount: this.listInterviewSessions(userId).length,
            refusalAnalysesCount: this.listRefusalAnalyses(userId).length,
            milestonesCount: this.listMilestones(userId).length,
          }
        : null,
    };
  }

  // ==========================================
  // PRIVACY & USER DATA SOVEREIGNTY
  // ==========================================

  public getPrivacyPreferences(userId: string): VisaPrivacyPreferences {
    return (
      this.privacyPrefs.get(userId) ?? {
        userId,
        allowMemory: false,
        allowModelTraining: false,
        autoRedactSensitiveDocs: true,
        updatedAt: new Date().toISOString(),
      }
    );
  }

  public async updatePrivacyPreferences(
    userId: string,
    input: { allowMemory: boolean; autoRedactSensitiveDocs?: boolean },
    correlationId: string,
  ): Promise<VisaPrivacyPreferences> {
    const rec: VisaPrivacyPreferences = {
      userId,
      allowMemory: input.allowMemory,
      allowModelTraining: false,
      autoRedactSensitiveDocs: input.autoRedactSensitiveDocs ?? true,
      updatedAt: new Date().toISOString(),
    };
    this.privacyPrefs.set(userId, rec);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.visa.privacy_updated',
      resourceType: 'visa_privacy',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { allowMemory: rec.allowMemory, allowModelTraining: false },
    });
    return rec;
  }

  public exportAllUserData(userId: string) {
    return {
      exportedAt: new Date().toISOString(),
      departmentCode: VISA_DEPARTMENT_CODE,
      privacyPreferences: this.getPrivacyPreferences(userId),
      interviewSessions: this.listInterviewSessions(userId),
      refusalAnalyses: this.listRefusalAnalyses(userId),
      milestones: this.listMilestones(userId),
    };
  }

  public async deleteAllUserData(userId: string, correlationId: string) {
    const removed = { privacy: 0, sessions: 0, refusals: 0, milestones: 0 };
    if (this.privacyPrefs.delete(userId)) removed.privacy = 1;

    for (const [id, s] of this.interviewSessions) {
      if (s.userId === userId) {
        this.interviewSessions.delete(id);
        removed.sessions += 1;
      }
    }
    for (const [id, r] of this.refusalAnalyses) {
      if (r.userId === userId) {
        this.refusalAnalyses.delete(id);
        removed.refusals += 1;
      }
    }
    for (const [id, m] of this.milestones) {
      if (m.userId === userId) {
        this.milestones.delete(id);
        removed.milestones += 1;
      }
    }

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.visa.data_erased',
      resourceType: 'visa_data',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: removed,
    });
    return { erased: true, removed };
  }

  // ==========================================
  // MODULE 2: INTERVIEW SIMULATOR
  // ==========================================

  public getQuestionsForCountry(country?: string, category?: string) {
    let filtered = [...CONSULAR_QUESTIONS_CATALOG];
    if (country) {
      const cLower = country.toLowerCase();
      filtered = filtered.filter((q) => q.country.toLowerCase().includes(cLower));
    }
    if (category) {
      filtered = filtered.filter((q) => q.category === category);
    }
    return {
      count: filtered.length,
      questions: filtered,
    };
  }

  public async evaluateInterviewAnswer(
    userId: string,
    input: {
      destinationCountry: string;
      visaCategory: string;
      questionId: string;
      userAnswer: string;
    },
    correlationId: string,
  ): Promise<InterviewSessionRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Consular Interview Simulator');

    const matchedQ = CONSULAR_QUESTIONS_CATALOG.find((q) => q.id === input.questionId);
    const pii = redactVisaPII(input.userAnswer);

    // Objective deterministic evaluation rubric
    const wordCount = pii.sanitized.trim().split(/\s+/).length;
    const mentionsHomeCountry = /ایران|iran|home|وطن|برمی‌گردم|خانواده|شغل|کارفرما|قرارداد|دانشگاه|تخصص/i.test(pii.sanitized);
    const mentionsPermanentStayRisks = /اقامت دائم|ماندگار|پناهندگی|سیتیزن|green card|stay forever/i.test(pii.sanitized);
    const mentionsVagueGeneralities = /کشور شما بهترین است|آمریکا عالی است|عاشق کانادا هستم/i.test(pii.sanitized);

    let intentScore = 7;
    let concisenessScore = 8;
    let financialScore = 7;
    const feedbackFa: string[] = [];
    const feedbackEn: string[] = [];

    if (wordCount < 15) {
      concisenessScore = 5;
      feedbackFa.push('پاسخ شما بسیار کوتاه و خشک است؛ لازم است جزئیات معین شغلی یا تحصیلی اضافه شود.');
      feedbackEn.push('Your response is overly terse; provide concrete employment or study specifics.');
    } else if (wordCount > 120) {
      concisenessScore = 4;
      feedbackFa.push('پاسخ طولانی‌تر از حد استاندارد کنسولی است. پاسخ‌های بالای ۱ دقیقه افسر را کلافه می‌کند.');
      feedbackEn.push('Response exceeds standard consular brevity. Aim for focused 30-45 second spoken answers.');
    } else {
      concisenessScore = 9;
      feedbackFa.push('طول پاسخ و فشردگی عبارات مناسب یک مصاحبه استاندارد کنسولی است.');
      feedbackEn.push('Brevity and focus align well with typical consular interview tempo.');
    }

    if (mentionsPermanentStayRisks) {
      intentScore = 2;
      feedbackFa.push('خطر جدی: اشاره به اقامت دائمی در مصاحبه ویزای غیرمهاجرتی منجر به رد قطعی بر پایه بند 214(b) یا R216 می‌شود.');
      feedbackEn.push('Critical flag: Any stated or implied intent to settle permanently contradicts non-immigrant status and triggers immediate refusal.');
    } else if (mentionsHomeCountry) {
      intentScore = 9;
      feedbackFa.push('نقطه قوت: ارتباط پاسخ با تعهدات و فرصت‌های موجود در کشور مبدأ به‌خوبی رعایت شد.');
      feedbackEn.push('Strong positive tie: You clearly articulated ongoing connections to your home country.');
    } else {
      intentScore = 5;
      feedbackFa.push('وابستگی به کشور مبدأ در پاسخ کمرنگ بود؛ مشخص کنید چه چیزی بازگشت شما را تضمین می‌کند.');
      feedbackEn.push('Home ties were ambiguous; explicitly state what binds your prompt return.');
    }

    if (mentionsVagueGeneralities) {
      financialScore = 5;
      feedbackFa.push('از تعریف و تمجیدهای اغراق‌آمیز درباره کشور مقصد خودداری کنید و بر اهداف ملموس تمرکز کنید.');
      feedbackEn.push('Avoid flattering the destination country; focus on concrete personal and professional plans.');
    }

    let overallReadiness: InterviewSessionRecord['evaluatedCriteria']['overallReadiness'] = 'READY';
    if (intentScore < 4) overallReadiness = 'HIGH_INCONSISTENCY_RISK';
    else if (intentScore < 7 || concisenessScore < 6) overallReadiness = 'NEEDS_POLISHING';

    const record: InterviewSessionRecord = {
      id: `iv_${crypto.randomUUID()}`,
      userId,
      destinationCountry: input.destinationCountry,
      visaCategory: input.visaCategory,
      questionId: input.questionId,
      questionTextFa: matchedQ?.questionFa ?? input.questionId,
      questionTextEn: matchedQ?.questionEn ?? input.questionId,
      userAnswerTranscript: pii.sanitized,
      evaluatedCriteria: {
        intentToReturnScore: intentScore,
        concisenessScore,
        financialClarityScore: financialScore,
        overallReadiness,
      },
      actionableFeedbackFa: feedbackFa,
      actionableFeedbackEn: feedbackEn,
      piiRedactedCount: pii.count,
      createdAt: new Date().toISOString(),
    };

    this.interviewSessions.set(record.id, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.visa.interview_evaluated',
      resourceType: 'interview_session',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { readiness: overallReadiness, intentScore },
    });
    return record;
  }

  public listInterviewSessions(userId: string): InterviewSessionRecord[] {
    return [...this.interviewSessions.values()]
      .filter((s) => s.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // ==========================================
  // MODULE 3: REFUSAL CLAUSE ANALYZER
  // ==========================================

  public async analyzeRefusal(
    userId: string,
    input: {
      destinationCountry: string;
      visaCategory: string;
      refusalClauseCode: string;
      officerNotesOrLetterSummary?: string;
    },
    correlationId: string,
  ): Promise<RefusalAnalysisRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Refusal History Analyzer');

    const matched = REFUSAL_CLAUSES_CATALOG.find((c) => c.code === input.refusalClauseCode);
    const pii = redactVisaPII(input.officerNotesOrLetterSummary ?? '');

    const record: RefusalAnalysisRecord = {
      id: `ref_${crypto.randomUUID()}`,
      userId,
      destinationCountry: input.destinationCountry,
      visaCategory: input.visaCategory,
      refusalClauseCode: input.refusalClauseCode,
      statedReasonFa: matched?.clauseTitleFa ?? 'بند رد نامشخص',
      statedReasonEn: matched?.clauseTitleEn ?? 'Unspecified Refusal Clause',
      underlyingRiskFactors: matched?.commonUnderlyingReasonsEn ? [...matched.commonUnderlyingReasonsEn] : ['Inspected refusal notes: ' + (pii.sanitized || 'None')],
      reapplicationChecklist: matched?.reapplicationAdviceFa.map((fa, i) => ({
        itemFa: fa,
        itemEn: matched.reapplicationAdviceEn[i] ?? fa,
      })) ?? [],
      reversalDisclaimerFa:
        'هشدار قانونی الزامی: تحلیل سوابق ریجکتی به معنای تضمین لغو تصمیم رد ویزا نیست؛ اقدام مجدد بدون تغییرات ریشه‌ای معمولاً به رد مکرر منجر می‌شود.',
      reversalDisclaimerEn:
        'Mandatory Legal Notice: Analyzing past refusals does NOT guarantee visa issuance upon reapplication. Applying with identical facts often results in identical denials.',
      createdAt: new Date().toISOString(),
    };

    this.refusalAnalyses.set(record.id, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.visa.refusal_analyzed',
      resourceType: 'refusal_analysis',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { clause: record.refusalClauseCode },
    });
    return record;
  }

  public listRefusalAnalyses(userId: string): RefusalAnalysisRecord[] {
    return [...this.refusalAnalyses.values()]
      .filter((r) => r.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // ==========================================
  // MODULE 6: MILESTONE TRACKER
  // ==========================================

  public async createMilestone(
    userId: string,
    input: {
      caseTitle: string;
      destinationCountry: string;
      visaCategory: string;
      currentMilestone: ApplicationMilestoneRecord['currentMilestone'];
      targetDate?: string | null;
      notes?: string;
    },
    correlationId: string,
  ): Promise<ApplicationMilestoneRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Application Milestone Tracker');

    const pii = redactVisaPII(input.notes ?? '');
    const record: ApplicationMilestoneRecord = {
      id: `ms_${crypto.randomUUID()}`,
      userId,
      caseTitle: input.caseTitle.trim(),
      destinationCountry: input.destinationCountry.trim(),
      visaCategory: input.visaCategory.trim(),
      currentMilestone: input.currentMilestone,
      targetDate: input.targetDate ?? null,
      notesSanitized: pii.sanitized,
      updatedAt: new Date().toISOString(),
    };

    this.milestones.set(record.id, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.visa.milestone_created',
      resourceType: 'application_milestone',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { milestone: record.currentMilestone },
    });
    return record;
  }

  public listMilestones(userId: string): ApplicationMilestoneRecord[] {
    return [...this.milestones.values()]
      .filter((m) => m.userId === userId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  public async updateMilestone(
    userId: string,
    id: string,
    patch: {
      currentMilestone?: ApplicationMilestoneRecord['currentMilestone'];
      targetDate?: string | null;
      notes?: string;
    },
    correlationId: string,
  ): Promise<ApplicationMilestoneRecord> {
    const existing = this.milestones.get(id);
    if (!existing || existing.userId !== userId) {
      throw new AppError(404, 'NOT_FOUND', 'Milestone record not found.');
    }

    if (patch.currentMilestone) existing.currentMilestone = patch.currentMilestone;
    if (patch.targetDate !== undefined) existing.targetDate = patch.targetDate;
    if (patch.notes !== undefined) {
      existing.notesSanitized = redactVisaPII(patch.notes).sanitized;
    }
    existing.updatedAt = new Date().toISOString();

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.visa.milestone_updated',
      resourceType: 'application_milestone',
      resourceId: existing.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { milestone: existing.currentMilestone },
    });
    return existing;
  }
}
