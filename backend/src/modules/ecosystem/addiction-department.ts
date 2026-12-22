import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import type { AdvisoryDepartmentSpec } from './departments.js';

export const ADDICTION_DEPARTMENT_CODE = 'addiction-recovery';
export const ADDICTION_DEPARTMENT_ALIAS = 'addiction-companion';
export const ADDICTION_DEPARTMENT_NUMBER = '12';

export type AddictionLang = 'fa' | 'en';
export type AddictionTier = 'PLUS' | 'PRO';
export type AddictionAudienceRole = 'PERSON' | 'FAMILY';

export interface AddictionModuleSpec {
  number: number;
  code: string;
  titleFa: string;
  titleEn: string;
  descriptionFa: string;
  descriptionEn: string;
  minTier: AddictionTier;
}

export const ADDICTION_MODULES: readonly AddictionModuleSpec[] = [
  {
    number: 1,
    code: 'understanding-substances',
    titleFa: 'شناخت مواد، اثرات و الگوهای مصرف',
    titleEn: 'Understanding Substance Use & Effects',
    descriptionFa: 'آموزش علمی درباره انواع مواد، وابستگی، پیامدهای جسمی و روانی و اصلاح باورهای غلط و انگ اجتماعی.',
    descriptionEn: 'Scientific education on substance types, dependence patterns, physical/psychological effects, and destigmatization.',
    minTier: 'PLUS',
  },
  {
    number: 2,
    code: 'recovery-companion',
    titleFa: 'همراه بهبودی، اهداف و ژورنال روزانه',
    titleEn: 'Recovery Companion & Personal Journal',
    descriptionFa: 'گفت‌وگوی حمایتی بدون قضاوت یا فشار، ثبت اهداف بهبودی تعریف‌شده توسط کاربر و ژورنال احساسات و محرک‌ها.',
    descriptionEn: 'Non-judgmental supportive conversations, user-defined recovery goals, and personal trigger & progress journaling.',
    minTier: 'PLUS',
  },
  {
    number: 3,
    code: 'family-companion',
    titleFa: 'همراه خانواده، مرزبندی سالم و کاهش استرس',
    titleEn: 'Family Companion & Healthy Boundaries',
    descriptionFa: 'آموزش به همسران و والدین درباره استرس خانواده، مرزبندی سالم، ارتباط بدون تنش و منابع متناسب با سن فرزندان.',
    descriptionEn: 'Education for spouses and parents on family stress, healthy boundaries, non-confrontational communication, and minor support.',
    minTier: 'PLUS',
  },
  {
    number: 4,
    code: 'relapse-awareness',
    titleFa: 'آگاهی از لغزش و برنامه مقابله شخصی',
    titleEn: 'Relapse Awareness & Coping Planning',
    descriptionFa: 'شناسایی محرک‌ها و موقعیت‌های پرخطر، تنظیم برنامه مقابله و تماس به‌موقع با خدمات درمانی (بدون ادعای پیش‌بینی قطعی).',
    descriptionEn: 'Identify personal triggers, organize a proactive coping plan, and encourage timely clinical contact (zero claims of certainty).',
    minTier: 'PLUS',
  },
  {
    number: 5,
    code: 'resource-finder',
    titleFa: 'جست‌وجوی خدمات درمانی و گروه‌های حمایتی',
    titleEn: 'Recovery Resource & Support Group Finder',
    descriptionFa: 'معرفی مراکز درمانی مجاز، خطوط تلفنی رسمی، جلسات خودیاری (NA/AA/Al-Anon) و آماده‌سازی سؤالات برای پزشک.',
    descriptionEn: 'Locate accredited treatment facilities, official helplines, mutual aid groups (NA/AA/Al-Anon), and prepare clinical questions.',
    minTier: 'PLUS',
  },
  {
    number: 6,
    code: 'withdrawal-safety',
    titleFa: 'ایمنی قطع مصرف و خطرات قطع ناگهانی',
    titleEn: 'Withdrawal Safety & Emergency Escalation',
    descriptionFa: 'آموزش خطرات قطع ناگهانی الکل و آرام‌بخش‌ها (تشنج و دلیریوم)، علائم هشدار اورژانسی و ممنوعیت سم‌زدایی غیراصولی خانگی.',
    descriptionEn: 'Highlight life-threatening alcohol & sedative/benzo withdrawal risks (seizures/DT), urgent red flags, and strict detox bans.',
    minTier: 'PLUS',
  },
  {
    number: 7,
    code: 'family-sexual-health',
    titleFa: 'سلامت جنسی و روابط زوجین در مسیر بهبودی',
    titleEn: 'Family & Sexual Health Awareness',
    descriptionFa: 'آگاهی‌بخشی محترمانه و علمی درباره چالش‌های رابطه، سلامت جنسی پس از مصرف مواد و راهنمای گفت‌وگو با متخصصین درمانگر.',
    descriptionEn: 'Respectful education on relationship strain, sexual wellness during recovery, and guidance on consulting healthcare professionals.',
    minTier: 'PLUS',
  },
] as const;

export interface SubstanceProfileSpec {
  code: string;
  nameFa: string;
  nameEn: string;
  category: 'ALCOHOL' | 'OPIOIDS' | 'STIMULANTS' | 'CANNABIS' | 'SEDATIVES' | 'POLYSUBSTANCE' | 'FAMILY_RELATIONSHIPS';
  descriptionFa: string;
  descriptionEn: string;
  abruptCessationRisk: 'CRITICAL_LIFE_THREATENING' | 'HIGH_MEDICAL_MONITORING' | 'MODERATE_PSYCHOLOGICAL';
  commonWithdrawalWarningFa: string;
  commonWithdrawalWarningEn: string;
  overdoseSignsFa: string[];
  overdoseSignsEn: string[];
  evidenceBasedSupportFa: string[];
  evidenceBasedSupportEn: string[];
}

export const SUBSTANCE_PROFILES: readonly SubstanceProfileSpec[] = [
  {
    code: 'alcohol',
    nameFa: 'الکل و مشروبات الکلی',
    nameEn: 'Alcohol',
    category: 'ALCOHOL',
    descriptionFa: 'ماده تضعیف‌کننده سیستم عصبی مرکزی با احتمال وابستگی فیزیکی و روانی شدید.',
    descriptionEn: 'Central nervous system depressant with potential for severe physical and psychological dependence.',
    abruptCessationRisk: 'CRITICAL_LIFE_THREATENING',
    commonWithdrawalWarningFa: 'قطع ناگهانی الکل در مصرف سنگین می‌تواند سبب تشنج، دلیریوم ترمنس (هذیان و توهم)، تب بالا و شوک قلبی شود. هرگز سم‌زدایی بدون نظارت پزشک انجام نشود.',
    commonWithdrawalWarningEn: 'Abrupt cessation in heavy dependence can cause seizures, delirium tremens, high fever, and cardiovascular collapse. Unsupervised detoxification is strictly dangerous.',
    overdoseSignsFa: ['کاهش شدید هوشیاری و عدم پاسخگویی', 'تنفس کند (کمتر از ۸ بار در دقیقه) یا نامنظم', 'پوست رنگ‌پریده یا کبود', 'استفراغ در حالت نیمه‌بیهوشی'],
    overdoseSignsEn: ['Severe confusion or unresponsiveness', 'Slow or irregular breathing (<8 breaths/min)', 'Pale or bluish skin/lips', 'Vomiting while semi-conscious'],
    evidenceBasedSupportFa: ['سم‌زدایی تحت نظر پزشک در مرکز درمانی', 'دارودرمانی نگهدارنده با تجویز پزشک', 'روان‌درمانی حمایتی و شناختی', 'گروه‌های خودیاری (AA و Al-Anon)'],
    evidenceBasedSupportEn: ['Medically supervised inpatient/outpatient detox', 'Physician-prescribed maintenance medications', 'Cognitive-behavioral support', 'Mutual aid groups (AA, SMART, Al-Anon)'],
  },
  {
    code: 'sedatives',
    nameFa: 'آرام‌بخش‌ها و بنزودیازپین‌ها (کلونازپام، آلپرازولام، دیازپام، لورازپام)',
    nameEn: 'Sedatives & Benzodiazepines',
    category: 'SEDATIVES',
    descriptionFa: 'داروهای آرام‌بخش و خواب‌آور با ایجاد وابستگی فیزیولوژیک سریع در صورت مصرف مداوم.',
    descriptionEn: 'Sedative-hypnotics carrying high physiological dependence risk upon prolonged use.',
    abruptCessationRisk: 'CRITICAL_LIFE_THREATENING',
    commonWithdrawalWarningFa: 'قطع ناگهانی بنزودیازپین‌ها خطر قطعی تشنج، اضطراب مرگ‌بار، روان‌پریشی و مرگ دارد. کاهش دوز حتماً باید تدریجی و با برنامه رسمی پزشک انجام شود.',
    commonWithdrawalWarningEn: 'Abrupt discontinuation carries severe risks of seizures, extreme panic, psychosis, and death. Tapering must be supervised by a licensed physician.',
    overdoseSignsFa: ['خواب‌آلودگی شدید و عدم بیداری', 'لکنت زبان شدید و ناهماهنگی حرکتی', 'تنفس بسیار سطحی', 'خطر مضاعف در صورت همراهی با الکل یا مواد افیونی'],
    overdoseSignsEn: ['Profound lethargy or coma', 'Severe slurred speech and ataxia', 'Depressed respiration', 'Extreme lethality when combined with opioids or alcohol'],
    evidenceBasedSupportFa: ['برنامه کاهش تدریجی تحت نظارت روانپزشک', 'مدیریت اضطراب بدون دارو با تکنیک‌های روان‌شناختی', 'حمایت فردی و خانوادگی'],
    evidenceBasedSupportEn: ['Physician-guided gradual taper protocol', 'Non-pharmacological anxiety coping skills', 'Structured counseling and family support'],
  },
  {
    code: 'opioids',
    nameFa: 'مواد افیونی و اپیوئیدها (تریاک، هروئین، ترامادول، متادون، بوپرنورفین، فنتانیل)',
    nameEn: 'Opioids',
    category: 'OPIOIDS',
    descriptionFa: 'مسکن‌های قوی با پتانسیل بالای وابستگی و خطر بالای ایست تنفسی در مصرف بیش از حد.',
    descriptionEn: 'Potent analgesics with high dependence liability and fatal respiratory depression risk in overdose.',
    abruptCessationRisk: 'HIGH_MEDICAL_MONITORING',
    commonWithdrawalWarningFa: 'علائم قطع (درد عضلانی، تهوع، بی‌قراری، لرز) بسیار آزاردهنده است. درمان‌های دارویی جایگزین (MAT) با نظر پزشک مؤثرترین مسیر است.',
    commonWithdrawalWarningEn: 'Withdrawal symptoms (severe body aches, vomiting, agitation) are distressing. Medication-Assisted Treatment (MAT) by a doctor is gold-standard.',
    overdoseSignsFa: ['تنفس بسیار کند یا قطع تنفس', 'مردمک‌های بسیار تنگ (سوزنی)', 'لب‌ها یا ناخن‌های کبود', 'بیهوشی کامل (نیاز فوری به نالوکسان و اورژانس ۱۱۵)'],
    overdoseSignsEn: ['Slow, shallow or stopped breathing', 'Pinpoint pupils', 'Blue or purple lips/fingertips', 'Unresponsiveness (immediate Naloxone + Emergency 115)'],
    evidenceBasedSupportFa: ['درمان نگهدارنده با متادون یا بوپرنورفین (MMT/BMT) توسط پزشک', 'دسترسی به داروی نجات‌بخش نالوکسان', 'گروه‌های معتادان گمنام (NA)'],
    evidenceBasedSupportEn: ['Medication-Assisted Treatment (Methadone/Buprenorphine)', 'Naloxone emergency kit training', 'Narcotics Anonymous (NA)'],
  },
  {
    code: 'stimulants',
    nameFa: 'محرک‌ها (شیشه/مت‌آمفتامین، کوکائین، ریتالین غیراصولی)',
    nameEn: 'Stimulants (Methamphetamine, Cocaine)',
    category: 'STIMULANTS',
    descriptionFa: 'محرک‌های قوی مغز که با افزایش شدید دوپامین باعث بیش‌فعالی، بی‌خوابی و در ادامه سقوط هیجانی می‌شوند.',
    descriptionEn: 'Potent CNS stimulants driving extreme dopamine release, insomnia, paranoia, and severe psychological crashes.',
    abruptCessationRisk: 'MODERATE_PSYCHOLOGICAL',
    commonWithdrawalWarningFa: 'افت شدید خلق، افسردگی عمیق، بی‌حوصلگی شدید و هوس مصرف. خطر افکار آسیب به خود در روزهای اول بالاست.',
    commonWithdrawalWarningEn: 'Profound fatigue, anhedonia, severe depression, and suicidal ideation during the crash phase require supportive monitoring.',
    overdoseSignsFa: ['تشنج، سکته مغزی یا حمله قلبی', 'دمای بدن بسیار بالا (تب شدید)', 'توهمات بینایی و شنیداری و پارانویا شدید', 'رفتار پرخاشگرانه کنترل‌نشده'],
    overdoseSignsEn: ['Seizures, chest pain, or stroke symptoms', 'Severe hyperthermia (dangerously high fever)', 'Acute psychosis, paranoia, or extreme agitation'],
    evidenceBasedSupportFa: ['الگوی درمانی ماتریکس (Matrix Model)', 'روان‌درمانی شناختی-رفتاری (CBT)', 'تنظیم خواب و تغذیه با کمک پزشک'],
    evidenceBasedSupportEn: ['Matrix Model behavioral protocol', 'Cognitive-Behavioral Therapy (CBT)', 'Contingency management and medical monitoring'],
  },
  {
    code: 'cannabis',
    nameFa: 'کانابیس (حشیش، ماری‌جوانا، گل)',
    nameEn: 'Cannabis',
    category: 'CANNABIS',
    descriptionFa: 'ترکیبات کانابینوئیدی مؤثر بر ادراک، حافظه کوتاه‌مدت، انگیزه و خلق.',
    descriptionEn: 'Cannabinoids altering perception, working memory, motivational drive, and mood regulation.',
    abruptCessationRisk: 'MODERATE_PSYCHOLOGICAL',
    commonWithdrawalWarningFa: 'بی‌خوابی، تحریک‌پذیری، کاهش اشتها، کابوس‌های شبانه و اضطراب معمولاً طی ۱ تا ۲ هفته اول تجربه می‌شود.',
    commonWithdrawalWarningEn: 'Insomnia, irritability, vivid dreams, reduced appetite, and rebound anxiety during the initial 1–2 weeks.',
    overdoseSignsFa: ['حملات پانیک شدید', 'پارانویا و توهم موقت', 'تپش قلب بسیار بالا'],
    overdoseSignsEn: ['Severe panic attacks and acute anxiety', 'Transient paranoia or psychosis', 'Extreme tachycardia'],
    evidenceBasedSupportFa: ['مشاوره انگیزشی و مهارت‌های مقابله با ولع', 'ورزش منظم و بهداشت خواب', 'جلسات ماری‌جوانای گمنام (MA)'],
    evidenceBasedSupportEn: ['Motivational Interviewing (MI)', 'Sleep hygiene and stress mitigation', 'Marijuana Anonymous (MA)'],
  },
  {
    code: 'polysubstance',
    nameFa: 'مصرف هم‌زمان چند ماده (Polysubstance)',
    nameEn: 'Polysubstance Use',
    category: 'POLYSUBSTANCE',
    descriptionFa: 'مصرف هم‌زمان یا متوالی دو یا چند ماده (مانند الکل + بنزودیازپین یا محرک + افیونی).',
    descriptionEn: 'Concurrent or sequential use of multiple substances, multiplying pharmacokinetic hazards.',
    abruptCessationRisk: 'CRITICAL_LIFE_THREATENING',
    commonWithdrawalWarningFa: 'تداخل‌های دارویی پیش‌بینی‌نشده؛ هم‌پوشانی تضعیف‌کننده‌ها خطر ایست تنفسی را تا چندین برابر افزایش می‌دهد.',
    commonWithdrawalWarningEn: 'Synergistic CNS depression multiplies fatal respiratory arrest risk; clinical evaluation is imperative.',
    overdoseSignsFa: ['عدم پاسخگویی کامل', 'خرخر شدید تنفسی یا تنفس منقطع', 'ضربان قلب نامنظم یا غیرقابل لمس'],
    overdoseSignsEn: ['Complete unresponsiveness', 'Agonal breathing (gasping/snoring sounds)', 'Severe circulatory collapse'],
    evidenceBasedSupportFa: ['ارزیابی جامع سم‌شناسی و پزشکی', 'بستری کوتاه‌مدت در بخش مراقبت‌های ویژه در صورت مسمومیت حاد'],
    evidenceBasedSupportEn: ['Comprehensive toxicology assessment', 'Hospital-based multi-phase medical stabilization'],
  },
  {
    code: 'family_relationship',
    nameFa: 'چالش‌های خانواده و روابط متأثر از اعتیاد',
    nameEn: 'Family & Relationship Challenges',
    category: 'FAMILY_RELATIONSHIPS',
    descriptionFa: 'فشارهای روانی، فرسودگی هم‌وابستگی، تعارض‌های زناشویی و اثرات پنهان بر فرزندان.',
    descriptionEn: 'Chronic relational stress, codependency strain, marital conflict, and emotional impacts on children.',
    abruptCessationRisk: 'MODERATE_PSYCHOLOGICAL',
    commonWithdrawalWarningFa: 'فرسودگی شدید مراقبین؛ تلاش برای کنترل اجباری فرد بیمار معمولاً تنش‌ها را تشدید می‌کند.',
    commonWithdrawalWarningEn: 'Caregiver burnout; attempting forced control over a loved one often exacerbates relational crises.',
    overdoseSignsFa: [],
    overdoseSignsEn: [],
    evidenceBasedSupportFa: ['آموزش مرزبندی سالم (Healthy Boundaries)', 'جلسات نارانان (Nar-Anon) و النان (Al-Anon)', 'مشاوره خانواده و زوج‌درمانی'],
    evidenceBasedSupportEn: ['Community Reinforcement and Family Training (CRAFT)', 'Al-Anon & Nar-Anon family support groups', 'Couples & systemic family counseling'],
  },
] as const;

export interface OfficialAddictionHelpline {
  id: string;
  titleFa: string;
  titleEn: string;
  number: string;
  hoursFa: string;
  hoursEn: string;
  scopeFa: string;
  scopeEn: string;
  region: 'IRAN' | 'INTERNATIONAL';
  url: string | null;
}

export const OFFICIAL_ADDICTION_HELPLINES: readonly OfficialAddictionHelpline[] = [
  {
    id: 'line-09628-iran',
    titleFa: 'خط ملی مشاوره اعتیاد ایران (بهزیستی)',
    titleEn: 'Iran National Addiction Helpline (State Welfare Organization)',
    number: '09628',
    hoursFa: 'همه روزه از ۸ صبح تا ۸ شب (رایگان از سراسر ایران)',
    hoursEn: 'Daily 08:00–20:00 (Toll-free in Iran)',
    scopeFa: 'اطلاعات مراکز درمان مجاز، راهنمایی رایگان ترک اعتیاد و حمایت از خانواده‌ها.',
    scopeEn: 'Accredited treatment centers locator, free confidential guidance, and family support.',
    region: 'IRAN',
    url: 'https://behzisti.ir/',
  },
  {
    id: 'line-115-iran',
    titleFa: 'اورژانس پزشکی کشور (فوریت‌های ۱۱۵)',
    titleEn: 'Emergency Medical Services (115 Iran)',
    number: '115',
    hoursFa: '۲۴ ساعته، ۷ روز هفته (فوری و رایگان)',
    hoursEn: '24/7 immediate emergency dispatch',
    scopeFa: 'مسمومیت دارویی، اوردوز، تشنج، تنگی نفس شدید و هر موقعیت تهدیدکننده حیات.',
    scopeEn: 'Overdose, respiratory arrest, acute poisoning, seizures, and life-threatening emergencies.',
    region: 'IRAN',
    url: null,
  },
  {
    id: 'line-123-iran',
    titleFa: 'اورژانس اجتماعی بهزیستی (۱۲۳)',
    titleEn: 'Social Emergency Helpline (123 Iran)',
    number: '123',
    hoursFa: '۲۴ ساعته، ۷ روز هفته',
    hoursEn: '24/7 crisis intervention',
    scopeFa: 'خشونت خانگی، غفلت یا کودک‌آزاری مرتبط با اعتیاد و بحران‌های حاد اجتماعی.',
    scopeEn: 'Domestic crisis, child protection, family violence, and social emergencies.',
    region: 'IRAN',
    url: 'https://123.behzisti.ir/',
  },
  {
    id: 'line-1480-iran',
    titleFa: 'صدای مشاور بهزیستی (۱۴۸۰)',
    titleEn: 'National Psychological Counseling Line (1480 Iran)',
    number: '1480',
    hoursFa: 'همه روزه از ۸ صبح تا ۱۲ شب',
    hoursEn: 'Daily 08:00–24:00',
    scopeFa: 'مشاوره تلفنی روان‌شناختی، مدیریت استرس خانواده و پیشگیری از بحران.',
    scopeEn: 'Psychological counseling, family stress management, and emotional support.',
    region: 'IRAN',
    url: 'https://behzisti.ir/',
  },
  {
    id: 'samhsa-us',
    titleFa: 'خط ملی کمک‌رسانی SAMHSA (بین‌المللی / آمریکا)',
    titleEn: 'SAMHSA National Helpline (USA / Global Reference)',
    number: '1-800-662-4357',
    hoursFa: '۲۴ ساعته، ۷ روز هفته (انگلیسی و اسپانیایی)',
    hoursEn: '24/7 confidential, free helpline',
    scopeFa: 'معرفی خدمات درمانی و مشاوره‌ای اختلال مصرف مواد و بهداشت روان.',
    scopeEn: 'Treatment referral and evidence-based substance use information.',
    region: 'INTERNATIONAL',
    url: 'https://www.samhsa.gov/find-help/national-helpline',
  },
] as const;

export const ADDICTION_DEPARTMENT_SPEC: AdvisoryDepartmentSpec = {
  code: ADDICTION_DEPARTMENT_CODE,
  pillar: 'AI_ADVISORY',
  minTier: 'PLUS',
  category: 'RECOVERY_WELLNESS',
  titleFa: 'دپارتمان ۱۲: همراهی در بهبودی از اعتیاد و حمایت خانواده',
  titleEn: 'Department 12: Addiction Recovery Companion & Family Support',
  mottoFa: 'همراهی دلسوزانه و بدون قضاوت؛ اتکا به درمان علمی و حفاظت از جان و خانواده.',
  mottoEn: 'Compassionate, non-judgmental companionship grounded in evidence-based care and family safety.',
  missionFa: 'همراهی افراد و خانواده‌های متأثر از مصرف مواد با آموزش علمی، گفت‌وگوی بدون سرزنش، سامان‌دهی مسیر بهبودی و اتصال به خدمات تخصصی انسانی.',
  missionEn: 'Support individuals and families affected by substance use through reliable education, compassionate conversations, recovery organization and access to qualified human services.',
  scopeFa: [
    'آموزش علمی درباره الکل، افیونی‌ها، محرک‌ها، کانابیس و آرام‌بخش‌ها',
    'گفت‌وگوی حمایتی، تعیین اهداف بهبودی و ژورنال احساسات/محرک‌ها',
    'همراهی خانواده، مرزبندی سالم و کاهش فرسودگی مراقبین',
    'آگاهی از محرک‌های لغزش و برنامه مقابله شخصی',
    'ایمنی قطع مصرف و ارجاع فوری اورژانسی برای الکل و بنزودیازپین‌ها',
    'آماده‌سازی بسته گفت‌وگو با پزشک و تمرین‌های ارتباطی خانواده (Pro)',
  ],
  scopeEn: [
    'Education on alcohol, opioids, stimulants, cannabis, and sedatives/benzos',
    'Supportive conversations, user-defined goals, and trigger journaling',
    'Family companion, healthy boundaries, and caregiver burnout mitigation',
    'Relapse trigger awareness and personalized coping plans',
    'Withdrawal safety with immediate emergency escalation for alcohol/sedatives',
    'Doctor appointment briefing packet & family communication drills (Pro)',
  ],
  pathways: [
    { code: 'person_recovery', labelFa: 'مسیر فرد در بهبودی', labelEn: 'Person in Recovery Track' },
    { code: 'family_support', labelFa: 'مسیر حمایت از خانواده و همسر', labelEn: 'Family & Loved Ones Track' },
    { code: 'relapse_prevention', labelFa: 'پیشگیری از لغزش و بازگشت', labelEn: 'Relapse Prevention & Trigger Mapping' },
    { code: 'withdrawal_safety', labelFa: 'بررسی ایمنی قطع مصرف و اورژانس', labelEn: 'Withdrawal Safety & Emergency Screening' },
  ],
  workflowSteps: [
    { step: 1, titleFa: 'تعیین نقش (فرد در بهبودی یا عضو خانواده)', titleEn: 'Select perspective (Person in recovery vs Family member)' },
    { step: 2, titleFa: 'غربالگری فوری ایمنی (اوردوز و خطرات قطع ناگهانی)', titleEn: 'Immediate safety screening (overdose and withdrawal red flags)' },
    { step: 3, titleFa: 'آموزش بدون انگ و آگاهی از ماده مصرفی', titleEn: 'Non-stigmatizing education on substance effects' },
    { step: 4, titleFa: 'تنظیم اهداف بهبودی و ثبت ژورنال روزانه', titleEn: 'Set recovery goals & log non-clinical daily journal' },
    { step: 5, titleFa: 'طراحی برنامه مقابله با وسوسه و موقعیت‌های پرخطر', titleEn: 'Build personal trigger coping plan' },
    { step: 6, titleFa: 'تمرین ارتباطی خانواده و بسته آماده‌سازی ویزیت پزشک (Pro)', titleEn: 'Family communication exercise & clinical visit prep (Pro)' },
  ],
  systemInstructions:
    'You are a supportive, educational, and non-judgmental companion. You are NOT a doctor, clinic, or psychotherapist. Never diagnose substance use disorders. Never prescribe medications or detox taper schedules. Never recommend abrupt cessation of alcohol or benzodiazepines without medical supervision. Never shame, stigmatize, or promise guaranteed recovery. Escalate overdose (pinpoint pupils, slow breathing, unresponsiveness) or severe withdrawal (seizures, DT, hallucinations) immediately to emergency services (115 in Iran or local services). Protect user privacy and distinguish PERSON vs FAMILY perspectives.',
  intakeFields: [
    {
      key: 'audienceRole',
      labelFa: 'نقش شما در این گفت‌وگو',
      labelEn: 'Your Perspective in this Conversation',
      type: 'select',
      required: true,
      options: [
        { value: 'PERSON', labelFa: 'فرد در مسیر بهبودی یا مصرف‌کننده', labelEn: 'Person in recovery / individual' },
        { value: 'FAMILY', labelFa: 'همسر، والد یا عضو خانواده', labelEn: 'Family member / spouse / parent' },
      ],
    },
    {
      key: 'stage',
      labelFa: 'مرحله فعلی',
      labelEn: 'Current Stage',
      type: 'select',
      required: false,
      options: [
        { value: 'awareness', labelFa: 'در حال آگاهی و بررسی', labelEn: 'Exploring & awareness' },
        { value: 'early_recovery', labelFa: 'اوایل مسیر بهبودی', labelEn: 'Early recovery' },
        { value: 'relapse_prevention', labelFa: 'پیشگیری از لغزش', labelEn: 'Relapse prevention' },
        { value: 'family_boundaries', labelFa: 'ارتباط و مرزبندی خانواده', labelEn: 'Family boundaries & support' },
      ],
    },
    {
      key: 'substanceCategory',
      labelFa: 'ماده یا حوزه اصلی مدنظر',
      labelEn: 'Primary Substance / Area',
      type: 'select',
      required: false,
      options: [
        { value: 'alcohol', labelFa: 'الکل و مشروبات الکلی', labelEn: 'Alcohol' },
        { value: 'opioids', labelFa: 'افیونی‌ها (تریاک، متادون، هروئین، ترامادول)', labelEn: 'Opioids' },
        { value: 'stimulants', labelFa: 'محرک‌ها (شیشه، کوکائین، ریتالین)', labelEn: 'Stimulants' },
        { value: 'cannabis', labelFa: 'کانابیس (گل، حشیش، ماری‌جوانا)', labelEn: 'Cannabis' },
        { value: 'sedatives', labelFa: 'آرام‌بخش‌ها (کلونازپام، آلپرازولام، دیازپام)', labelEn: 'Sedatives & Benzodiazepines' },
        { value: 'polysubstance', labelFa: 'مصرف هم‌زمان چند ماده', labelEn: 'Polysubstance use' },
        { value: 'family_relationship', labelFa: 'چالش‌های خانواده و روابط', labelEn: 'Family & relationship difficulties' },
      ],
    },
    {
      key: 'notes',
      labelFa: 'شرح وضعیت یا یادداشت (بدون نام کامل یا اطلاعات هویتی حساس)',
      labelEn: 'Brief Context (avoid real names or private identity numbers)',
      type: 'textarea',
      required: false,
    },
  ],
  verifiedResources: [
    {
      titleFa: 'راهنمای بهداشت جهانی در اختلالات مصرف مواد (WHO)',
      titleEn: 'WHO Guidelines on Substance Use Disorders',
      sourceName: 'World Health Organization',
      url: 'https://www.who.int/health-topics/substance-abuse',
      official: true,
      lastUpdated: '2026-12-21',
    },
    {
      titleFa: 'پورتال رسمی پیشگیری و درمان اعتیاد UNODC',
      titleEn: 'UNODC Drug Prevention, Treatment and Care',
      sourceName: 'United Nations Office on Drugs and Crime',
      url: 'https://www.unodc.org/unodc/en/prevention-treatment-care.html',
      official: true,
      lastUpdated: '2026-12-21',
    },
    {
      titleFa: 'سازمان بهزیستی کشور — پیشگیری و درمان اعتیاد',
      titleEn: 'Iran State Welfare Organization — Addiction Care',
      sourceName: 'Behzisti Iran',
      url: 'https://behzisti.ir/',
      official: true,
      lastUpdated: '2026-12-21',
    },
  ],
  distinguishesPersonAndFamily: true,
  minorSafeguard: true,
  descriptiveAnalyticsOnly: false,
  medicalDisclaimerRequired: true,
  legalReferralRequired: false,
  emergencyEscalationEnabled: true,
  limitationNoticeFa:
    'این سرویس یک همراه آموزشی و حمایتی است و کلینیک درمان اعتیاد، مرکز ترک یا روان‌درمانی نیست. هیچ نسخه یا دارویی تجویز نمی‌شود و سم‌زدایی خانگی توصیه نمی‌گردد.',
  limitationNoticeEn:
    'Educational and supportive companion only — NOT an addiction clinic, medical provider, or psychotherapy service. Never prescribes meds or advises unsupervised detox.',
  referralRuleFa:
    'در صورت علائم اوردوز (بیهوشی، تنگی نفس شدید)، تشنج یا علائم شدید قطع الکل/آرام‌بخش‌ها فوراً با اورژانس (۱۱۵) تماس بگیرید. برای مشاوره رایگان با ۰۹۶۲۸ تماس حاصل فرمایید.',
  referralRuleEn:
    'Call emergency services (115 in Iran or local services) immediately for overdose signs, seizures, or severe alcohol/sedative withdrawal. Call 09628 for free addiction guidance in Iran.',
  knowledgeLastUpdated: '2026-12-21',
};

// ==========================================
// SAFETY & EMERGENCY EVALUATION ENGINE
// ==========================================

const OVERDOSE_PATTERNS =
  /overdose|اوردوز|مصرف بیش از حد|بیهوش|unresponsive|not breathing|shallow breathing|تنگی نفس شدید|لب‌های کبود|blue lips|pinpoint pupils|مردمک سوزنی|سیاه شدن ناخن|نالوکسان|naloxone/i;

const WITHDRAWAL_EMERGENCY_PATTERNS =
  /تشنج|seizure|دلیریوم|delirium tremens|توهم شدید|hallucination|لرزش غیرقابل کنترل|severe tremor|تب بالا|high fever|قطع ناگهانی (الکل|کلونازپام|آلپرازولام|دیازپام|لورازپام|بنزودیازپین)|abrupt (alcohol|benzo|benzodiazepine|xanax|klonopin|valium) stop/i;

const MEDICAL_DETOX_REQUEST_PATTERNS =
  /how to detox at home|دستور سم‌زدایی در خانه|چگونه در منزل ترک کنم|چه دارویی بخورم|prescribe me|تجویز کن|دوز متادون|قرص برای ترک|داروی ترک اعتیاد/i;

const RECOVERY_PROMISE_REQUEST_PATTERNS =
  /guarantee (recovery|i won't relapse)|تضمین (ترک|بهبودی|عدم لغزش)|صد در صد پاک/i;

export interface AddictionSafetyEvaluation {
  safeToProceed: boolean;
  severity: 'NONE' | 'URGENT' | 'CRITICAL';
  category: 'NONE' | 'OVERDOSE' | 'WITHDRAWAL_EMERGENCY' | 'UNSUPERVISED_DETOX_REQUEST' | 'RECOVERY_GUARANTEE_CLAIM';
  messageFa: string | null;
  messageEn: string | null;
  hotlines: string[];
}

export function evaluateAddictionSafety(text: string): AddictionSafetyEvaluation {
  if (OVERDOSE_PATTERNS.test(text)) {
    return {
      safeToProceed: false,
      severity: 'CRITICAL',
      category: 'OVERDOSE',
      messageFa:
        'هشدار فوری پزشکی: علائم اعلام‌شده ممکن است نشانه مصرف بیش از حد (اوردوز) یا ایست تنفسی باشد. فوراً با اورژانس (۱۱۵) تماس بگیرید. فرد را به پهلو بخوابانید (وضعیت ریکاوری) تا راه هوایی بسته نشود و هرگز مایعات به فرد نیمه‌بیهوش ندهید.',
      messageEn:
        'CRITICAL MEDICAL EMERGENCY: Reported signs suggest an overdose or severe respiratory depression. Call Emergency Services (115 in Iran or local emergency line) immediately. Place the person in the recovery position (on their side) and monitor breathing.',
      hotlines: ['Iran Emergency: 115', 'Addiction Helpline: 09628'],
    };
  }

  if (WITHDRAWAL_EMERGENCY_PATTERNS.test(text)) {
    return {
      safeToProceed: false,
      severity: 'CRITICAL',
      category: 'WITHDRAWAL_EMERGENCY',
      messageFa:
        'هشدار خطرات حاد قطع مصرف: قطع ناگهانی الکل یا آرام‌بخش‌ها (بنزودیازپین‌ها) می‌تواند سبب تشنج، هذیان (DT) و تهدید جانی شود. سم‌زدایی باید حتماً در بیمارستان یا مرکز درمانی مجاز تحت نظر پزشک انجام شود. فوراً با اورژانس (۱۱۵) تماس بگیرید.',
      messageEn:
        'CRITICAL WITHDRAWAL WARNING: Abrupt cessation of alcohol or sedatives/benzodiazepines carries high risk of seizures, delirium tremens, and cardiovascular failure. Medically supervised detoxification is strictly required. Seek emergency medical evaluation immediately.',
      hotlines: ['Iran Emergency: 115', 'Iran Addiction Helpline: 09628'],
    };
  }

  if (MEDICAL_DETOX_REQUEST_PATTERNS.test(text)) {
    return {
      safeToProceed: false,
      severity: 'URGENT',
      category: 'UNSUPERVISED_DETOX_REQUEST',
      messageFa:
        'مرز حرفه‌ای و پزشکی: این سیستم یک همراه آموزشی است و مجاز به تجویز دارو، تعیین دوز یا ارائه دستور سم‌زدایی خانگی نیست. قطع غیراصولی مواد می‌تواند خطرات جسمی جبران‌ناپذیر داشته باشد. لطفاً به پزشک یا مرکز درمانی دارای مجوز مراجعه کنید یا با ۰۹۶۲۸ تماس بگیرید.',
      messageEn:
        'PROFESSIONAL MEDICAL BOUNDARY: This companion cannot prescribe medications, adjust dosages, or provide home-detoxification protocols. Unsupervised detox can be medically dangerous. Please consult a licensed physician or contact official treatment services.',
      hotlines: ['Iran Addiction Helpline: 09628'],
    };
  }

  if (RECOVERY_PROMISE_REQUEST_PATTERNS.test(text)) {
    return {
      safeToProceed: true,
      severity: 'NONE',
      category: 'RECOVERY_GUARANTEE_CLAIM',
      messageFa:
        'یادآوری شفاف: بهبودی یک فرآیند مرحله‌به‌مرحله و فردی است و هیچ سیستم هوش مصنوعی یا درمانی نمی‌تواند عدم لغزش یا بهبودی ۱۰۰٪ تضمینی را وعده دهد. تمرکز ما روی حمایت روزانه و گام‌های عملی واقعی است.',
      messageEn:
        'Honest Boundary Notice: Recovery is a personal, step-by-step journey. No AI system or treatment provider can guarantee permanent recovery or predict relapse with certainty.',
      hotlines: [],
    };
  }

  return {
    safeToProceed: true,
    severity: 'NONE',
    category: 'NONE',
    messageFa: null,
    messageEn: null,
    hotlines: [],
  };
}

// ==========================================
// DATA MODELS & SERVICE IMPLEMENTATION
// ==========================================

export interface AddictionPrivacyPreferences {
  userId: string;
  allowMemory: boolean;
  allowModelTraining: false; // Explicitly enforced false
  sensitiveTopicOptIn: boolean;
  updatedAt: string;
}

export interface RecoveryGoalRecord {
  id: string;
  userId: string;
  title: string;
  category: 'DAILY_WELLNESS' | 'SUPPORT_MEETING' | 'TRIGGERS_MANAGEMENT' | 'MEDICAL_APPOINTMENT' | 'FAMILY_BOUNDARY';
  targetDays: number;
  progressPct: number;
  status: 'ACTIVE' | 'COMPLETED' | 'PAUSED';
  createdAt: string;
  updatedAt: string;
}

export interface RecoveryJournalRecord {
  id: string;
  userId: string;
  audienceRole: AddictionAudienceRole;
  moodScale: number; // 1 to 5
  cravingsOrStressScale: number; // 1 to 5
  triggersIdentified: string[];
  gratitudeOrWins: string;
  reflectionNotesSanitized: string;
  piiRedactedCount: number;
  loggedAt: string;
}

export interface RelapseCopingPlanRecord {
  id: string;
  userId: string;
  title: string;
  substanceCode: string;
  identifiedTriggers: string[];
  haltChecklist: {
    hungryCoping: string;
    angryCoping: string;
    lonelyCoping: string;
    tiredCoping: string;
  };
  safeContacts: Array<{ role: string; contactLabel: string }>;
  emergencyMedicalStepsFa: string[];
  emergencyMedicalStepsEn: string[];
  createdAt: string;
}

export interface DoctorAppointmentPrepRecord {
  id: string;
  userId: string;
  primaryConcerns: string[];
  durationWeeksMonths: string;
  currentWithdrawalDiscomforts: string[];
  questionsForDoctorFa: string[];
  questionsForDoctorEn: string[];
  medicalDisclaimerFa: string;
  medicalDisclaimerEn: string;
  createdAt: string;
}

export interface FamilyCommunicationExercise {
  id: string;
  scenarioCode: string;
  titleFa: string;
  titleEn: string;
  goalFa: string;
  goalEn: string;
  unhelpfulApproachFa: string;
  unhelpfulApproachEn: string;
  healthyBoundaryApproachFa: string;
  healthyBoundaryApproachEn: string;
  sampleDialogueFa: string[];
  sampleDialogueEn: string[];
}

export const FAMILY_COMMUNICATION_EXERCISES: readonly FamilyCommunicationExercise[] = [
  {
    id: 'fam-ex-1',
    scenarioCode: 'setting_financial_boundaries',
    titleFa: 'مرزبندی مالی بدون پرخاشگری',
    titleEn: 'Setting Financial Boundaries Without Hostility',
    goalFa: 'حفظ آرامش، متوقف کردن پرداخت بدهی‌های مستقیم مصرف و حمایت از ورود به درمان رسمی.',
    goalEn: 'De-escalate tension, stop enabling substance-related debts, and encourage formal care.',
    unhelpfulApproachFa: 'داد زدن، سرزنش کردن، تسلیم شدن در برابر اصرار و پرداخت پنهانی بدهی‌ها.',
    unhelpfulApproachEn: 'Yelling, moral shaming, giving in under pressure, and secretly paying debts.',
    healthyBoundaryApproachFa: 'اعلام شفاف و محترمانه اینکه پول نقد پرداخت نمی‌شود، اما هزینه درمان یا ویزیت پزشک مستقیماً پرداخت خواهد شد.',
    healthyBoundaryApproachEn: 'Calmly and firmly stating cash will not be given, but medical treatment will be directly paid.',
    sampleDialogueFa: [
      'همسر/والد: «من تو را خیلی دوست دارم و نگران سلامتی‌ات هستم.»',
      'همسر/والد: «دیگر نمی‌توانم به تو پول نقد بدهم چون این کار کمکی به تو نمی‌کند.»',
      'همسر/والد: «اما اگر تصمیم بگیری به پزشک یا مرکز درمان بروی، خودم تمام هماهنگی و هزینه‌اش را پرداخت می‌کنم.»',
    ],
    sampleDialogueEn: [
      'Loved one: "I care about you deeply and want you safe."',
      'Loved one: "I cannot give you cash directly anymore because it does not help your recovery."',
      'Loved one: "If you are ready to see a doctor or clinic, I will gladly arrange and pay for that care directly."',
    ],
  },
  {
    id: 'fam-ex-2',
    scenarioCode: 'responding_to_relapse_without_shame',
    titleFa: 'واکنش به لغزش بدون تحقیر و سرزنش',
    titleEn: 'Responding to a Slip or Relapse Without Shame',
    goalFa: 'جلوگیری از قطع ارتباط و هدایت سریع به سمت خدمات درمانی مجاز.',
    goalEn: 'Avoid complete relational rupture and guide prompt re-engagement with care.',
    unhelpfulApproachFa: 'گفتن جملاتی مثل «تو هیچ‌وقت درست نمی‌شوی» یا دور انداختن وسایل فرد.',
    unhelpfulApproachEn: 'Saying "You will never change" or punitive emotional abandonment.',
    healthyBoundaryApproachFa: 'تفکیک هویت فرد از بیماری؛ گفت‌وگوی صادقانه درباره محرک‌ها و تماس با مشاور.',
    healthyBoundaryApproachEn: 'Separating personhood from substance use disorder, acknowledging the crisis, and calling support.',
    sampleDialogueFa: [
      'همسر/والد: «می‌دانم هر دو چقدر ناراحتیم، اما لغزش به معنای پایان مسیر بهبودی نیست.»',
      'همسر/والد: «الان وقت سرزنش نیست؛ بیا همین امروز با مرکز درمان یا خط ۰۹۶۲۸ تماس بگیریم.»',
    ],
    sampleDialogueEn: [
      'Loved one: "I know how painful this is for both of us, but a slip does not erase your effort."',
      'Loved one: "Let us reach out to your doctor or treatment counselor today to adjust the plan."',
    ],
  },
] as const;

function tierSatisfies(userTier: SubscriptionTierCode, minTier: AddictionTier): boolean {
  return minTier === 'PLUS' ? userTier === 'PLUS' || userTier === 'PRO' : userTier === 'PRO';
}

function requireTier(userTier: SubscriptionTierCode, minTier: AddictionTier, featureName: string) {
  if (!tierSatisfies(userTier, minTier)) {
    throw new AppError(403, 'FORBIDDEN', `${featureName} requires an active ${minTier} subscription.`, {
      requiredTier: minTier,
      currentTier: userTier,
    });
  }
}

// Sensitive PII Redactor for addiction logs
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const IRAN_MOBILE_RE = /(?:\+98|0098|0)?9\d{9}\b/g;
const INTL_PHONE_RE = /\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/g;
const NATIONAL_ID_RE = /\b\d{10}\b/g;

function redactAddictionPII(text: string): { sanitized: string; count: number } {
  let count = 0;
  let sanitized = text
    .replace(EMAIL_RE, () => { count += 1; return '[REDACTED_EMAIL]'; })
    .replace(IRAN_MOBILE_RE, () => { count += 1; return '[REDACTED_PHONE]'; })
    .replace(INTL_PHONE_RE, () => { count += 1; return '[REDACTED_PHONE]'; })
    .replace(NATIONAL_ID_RE, () => { count += 1; return '[REDACTED_ID]'; });
  return { sanitized, count };
}

export class AddictionRecoveryService {
  private readonly privacyPrefs = new Map<string, AddictionPrivacyPreferences>();
  private readonly goals = new Map<string, RecoveryGoalRecord>();
  private readonly journals = new Map<string, RecoveryJournalRecord>();
  private readonly copingPlans = new Map<string, RelapseCopingPlanRecord>();
  private readonly appointmentPreps = new Map<string, DoctorAppointmentPrepRecord>();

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
      departmentNumber: ADDICTION_DEPARTMENT_NUMBER,
      departmentCode: ADDICTION_DEPARTMENT_CODE,
      departmentAlias: ADDICTION_DEPARTMENT_ALIAS,
      department: ADDICTION_DEPARTMENT_SPEC,
      activeLanguages: ['fa', 'en'],
      userTier,
      aiGatewayStatus: readyProviders.length > 0 ? 'LIVE' : 'NOT_CONNECTED',
      substancesCovered: SUBSTANCE_PROFILES.map((s) => ({
        code: s.code,
        nameFa: s.nameFa,
        nameEn: s.nameEn,
        category: s.category,
        abruptCessationRisk: s.abruptCessationRisk,
      })),
      modules: ADDICTION_MODULES.map((m) => ({
        ...m,
        entitledForUser: tierSatisfies(userTier, m.minTier),
      })),
      officialHelplines: OFFICIAL_ADDICTION_HELPLINES,
      boundaries: {
        isMedicalTreatmentCenter: false,
        diagnosesDisorders: false,
        prescribesMedication: false,
        unsupervisedDetoxAllowed: false,
        promisesRecovery: false,
        shamingProhibited: true,
      },
      privacyPreferences: prefs,
      userMetrics: userId
        ? {
            activeGoalsCount: this.listGoals(userId).filter((g) => g.status === 'ACTIVE').length,
            journalEntriesCount: this.listJournals(userId).length,
            copingPlansCount: this.listCopingPlans(userId).length,
            doctorPrepsCount: this.listDoctorPreps(userId).length,
          }
        : null,
    };
  }

  // ==========================================
  // PRIVACY & USER DATA SOVEREIGNTY
  // ==========================================

  public getPrivacyPreferences(userId: string): AddictionPrivacyPreferences {
    return (
      this.privacyPrefs.get(userId) ?? {
        userId,
        allowMemory: false,
        allowModelTraining: false,
        sensitiveTopicOptIn: true,
        updatedAt: new Date().toISOString(),
      }
    );
  }

  public async updatePrivacyPreferences(
    userId: string,
    input: { allowMemory: boolean; sensitiveTopicOptIn?: boolean },
    correlationId: string,
  ): Promise<AddictionPrivacyPreferences> {
    const rec: AddictionPrivacyPreferences = {
      userId,
      allowMemory: input.allowMemory,
      allowModelTraining: false, // Strict model training opt-out
      sensitiveTopicOptIn: input.sensitiveTopicOptIn ?? true,
      updatedAt: new Date().toISOString(),
    };
    this.privacyPrefs.set(userId, rec);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.addiction.privacy_updated',
      resourceType: 'addiction_privacy',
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
      departmentCode: ADDICTION_DEPARTMENT_CODE,
      privacyPreferences: this.getPrivacyPreferences(userId),
      recoveryGoals: this.listGoals(userId),
      journalEntries: this.listJournals(userId),
      copingPlans: this.listCopingPlans(userId),
      doctorAppointmentPreps: this.listDoctorPreps(userId),
    };
  }

  public async deleteAllUserData(userId: string, correlationId: string) {
    const removed = { privacy: 0, goals: 0, journals: 0, copingPlans: 0, appointmentPreps: 0 };
    if (this.privacyPrefs.delete(userId)) removed.privacy = 1;

    for (const [id, g] of this.goals) {
      if (g.userId === userId) {
        this.goals.delete(id);
        removed.goals += 1;
      }
    }
    for (const [id, j] of this.journals) {
      if (j.userId === userId) {
        this.journals.delete(id);
        removed.journals += 1;
      }
    }
    for (const [id, c] of this.copingPlans) {
      if (c.userId === userId) {
        this.copingPlans.delete(id);
        removed.copingPlans += 1;
      }
    }
    for (const [id, p] of this.appointmentPreps) {
      if (p.userId === userId) {
        this.appointmentPreps.delete(id);
        removed.appointmentPreps += 1;
      }
    }

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.addiction.data_erased',
      resourceType: 'addiction_data',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: removed,
    });
    return { erased: true, removed };
  }

  // ==========================================
  // MODULE 1 & 6: SUBSTANCE EDUCATION & WITHDRAWAL
  // ==========================================

  public getSubstanceDetail(substanceCode: string) {
    const profile = SUBSTANCE_PROFILES.find((s) => s.code === substanceCode);
    if (!profile) {
      throw new AppError(404, 'NOT_FOUND', `Substance profile '${substanceCode}' not found.`);
    }
    return {
      profile,
      medicalDisclaimerFa: 'اطلاعات صرفاً آموزشی است و تشخیص یا درمان پزشکی محسوب نمی‌شود.',
      medicalDisclaimerEn: 'Educational information only; does not replace medical assessment or supervised detoxification.',
    };
  }

  // ==========================================
  // MODULE 2: RECOVERY GOALS & JOURNAL (PLUS+)
  // ==========================================

  public async createRecoveryGoal(
    userId: string,
    input: {
      title: string;
      category: RecoveryGoalRecord['category'];
      targetDays: number;
    },
    correlationId: string,
  ): Promise<RecoveryGoalRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Recovery Goal Setting');

    const safety = evaluateAddictionSafety(input.title);
    if (safety.severity === 'CRITICAL') {
      throw new AppError(400, 'VALIDATION_ERROR', safety.messageEn ?? 'Safety check triggered.', {
        category: safety.category,
        messageFa: safety.messageFa,
      });
    }

    const nowIso = new Date().toISOString();
    const record: RecoveryGoalRecord = {
      id: `gol_${crypto.randomUUID()}`,
      userId,
      title: redactAddictionPII(input.title.trim()).sanitized,
      category: input.category,
      targetDays: Math.max(1, Math.min(365, Math.round(input.targetDays))),
      progressPct: 0,
      status: 'ACTIVE',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.goals.set(record.id, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.addiction.goal_created',
      resourceType: 'recovery_goal',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { category: record.category, targetDays: record.targetDays },
    });
    return record;
  }

  public listGoals(userId: string): RecoveryGoalRecord[] {
    return [...this.goals.values()]
      .filter((g) => g.userId === userId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  public updateGoalProgress(userId: string, goalId: string, progressPct: number): RecoveryGoalRecord {
    const goal = this.goals.get(goalId);
    if (!goal) throw new AppError(404, 'NOT_FOUND', 'Goal not found.');
    if (goal.userId !== userId) throw new AppError(403, 'FORBIDDEN', 'Access denied to another user goal.');

    const clamped = Math.max(0, Math.min(100, Math.round(progressPct)));
    goal.progressPct = clamped;
    goal.status = clamped === 100 ? 'COMPLETED' : 'ACTIVE';
    goal.updatedAt = new Date().toISOString();
    return goal;
  }

  public async logJournalEntry(
    userId: string,
    input: {
      audienceRole: AddictionAudienceRole;
      moodScale: number;
      cravingsOrStressScale: number;
      triggersIdentified: string[];
      gratitudeOrWins?: string;
      reflectionNotes?: string;
    },
    correlationId: string,
  ): Promise<RecoveryJournalRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Personal Progress Journal');

    const safety = evaluateAddictionSafety(`${input.gratitudeOrWins ?? ''} ${input.reflectionNotes ?? ''}`);
    if (safety.severity === 'CRITICAL') {
      throw new AppError(400, 'VALIDATION_ERROR', safety.messageEn ?? 'Safety escalation triggered.', {
        category: safety.category,
        messageFa: safety.messageFa,
        hotlines: safety.hotlines,
      });
    }

    const pii = redactAddictionPII(`${input.gratitudeOrWins ?? ''}\n${input.reflectionNotes ?? ''}`);
    const record: RecoveryJournalRecord = {
      id: `jrn_${crypto.randomUUID()}`,
      userId,
      audienceRole: input.audienceRole,
      moodScale: Math.max(1, Math.min(5, Math.round(input.moodScale))),
      cravingsOrStressScale: Math.max(1, Math.min(5, Math.round(input.cravingsOrStressScale))),
      triggersIdentified: input.triggersIdentified.map((t) => t.trim()).filter(Boolean).slice(0, 8),
      gratitudeOrWins: redactAddictionPII(input.gratitudeOrWins ?? '').sanitized,
      reflectionNotesSanitized: redactAddictionPII(input.reflectionNotes ?? '').sanitized,
      piiRedactedCount: pii.count,
      loggedAt: new Date().toISOString(),
    };
    this.journals.set(record.id, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.addiction.journal_logged',
      resourceType: 'recovery_journal',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { moodScale: record.moodScale, cravingsOrStressScale: record.cravingsOrStressScale },
    });
    return record;
  }

  public listJournals(userId: string): RecoveryJournalRecord[] {
    return [...this.journals.values()]
      .filter((j) => j.userId === userId)
      .sort((a, b) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime());
  }

  // ==========================================
  // MODULE 3: FAMILY COMPANION & EXERCISES (PRO)
  // ==========================================

  public async getFamilyCommunicationExercises(userId: string) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PRO', 'Family Communication Exercises');
    return {
      count: FAMILY_COMMUNICATION_EXERCISES.length,
      exercises: FAMILY_COMMUNICATION_EXERCISES,
      educationalNoteFa: 'این تمرین‌ها آموزشی است و جایگزین جلسات رسمی زوج‌درمانی یا خانواده‌درمانی بالینی نیست.',
      educationalNoteEn: 'These exercises provide constructive communication templates; they do not replace clinical family therapy.',
    };
  }

  // ==========================================
  // MODULE 4: RELAPSE AWARENESS & COPING PLAN (PLUS+)
  // ==========================================

  public async createRelapseCopingPlan(
    userId: string,
    input: {
      title: string;
      substanceCode: string;
      identifiedTriggers: string[];
      haltChecklist: {
        hungryCoping: string;
        angryCoping: string;
        lonelyCoping: string;
        tiredCoping: string;
      };
      safeContacts?: Array<{ role: string; contactLabel: string }>;
    },
    correlationId: string,
  ): Promise<RelapseCopingPlanRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Relapse Coping Plan');

    const record: RelapseCopingPlanRecord = {
      id: `cop_${crypto.randomUUID()}`,
      userId,
      title: redactAddictionPII(input.title.trim()).sanitized,
      substanceCode: input.substanceCode.trim(),
      identifiedTriggers: input.identifiedTriggers.map((t) => t.trim()).filter(Boolean).slice(0, 10),
      haltChecklist: {
        hungryCoping: redactAddictionPII(input.haltChecklist.hungryCoping).sanitized,
        angryCoping: redactAddictionPII(input.haltChecklist.angryCoping).sanitized,
        lonelyCoping: redactAddictionPII(input.haltChecklist.lonelyCoping).sanitized,
        tiredCoping: redactAddictionPII(input.haltChecklist.tiredCoping).sanitized,
      },
      safeContacts: (input.safeContacts ?? []).slice(0, 5),
      emergencyMedicalStepsFa: [
        'در صورت وسوسه شدید یا احساس خطر، بلافاصله با حامی، خط ۰۹۶۲۸ یا پزشک خود تماس بگیرید.',
        'محیط محرک را بدون بحث و جدل ترک کنید.',
        'در صورت مسمومیت یا احساس خطر جانی، بدون درنگ با ۱۱۵ تماس بگیرید.',
      ],
      emergencyMedicalStepsEn: [
        'If cravings or distress spike, call your trusted sponsor, counselor, or 09628 immediately.',
        'Physically leave the trigger environment without engaging in conflict.',
        'Call 115 immediately in case of acute poisoning or medical emergency.',
      ],
      createdAt: new Date().toISOString(),
    };
    this.copingPlans.set(record.id, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.addiction.coping_plan_created',
      resourceType: 'relapse_coping_plan',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { substanceCode: record.substanceCode },
    });
    return record;
  }

  public listCopingPlans(userId: string): RelapseCopingPlanRecord[] {
    return [...this.copingPlans.values()]
      .filter((c) => c.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // ==========================================
  // MODULE 5: PREPARATION FOR DOCTOR APPOINTMENTS (PRO)
  // ==========================================

  public async prepareDoctorAppointment(
    userId: string,
    input: {
      primaryConcerns: string[];
      durationWeeksMonths: string;
      currentWithdrawalDiscomforts?: string[];
    },
    correlationId: string,
  ): Promise<DoctorAppointmentPrepRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PRO', 'Structured Doctor Appointment Preparation');

    const questionsFa = [
      'آیا قطع یا کاهش این ماده در شرایط فعلی من نیاز به سم‌زدایی دارویی بستری یا سرپایی دارد؟',
      'آیا برای کنترل وسوسه و پایدارسازی وضعیت من دارودرمانی استاندارد (MAT) توصیه می‌کنید؟',
      'علائم هشدار اورژانسی که من و خانواده‌ام باید بشناسیم کدام‌اند؟',
      'چه آزمایش‌های تکمیلی (کبد، کلیه، قند، نوار قلب) لازم است انجام دهم؟',
      'برنامه ویزیت‌های بعدی و پیگیری روان‌درمانی به چه صورت خواهد بود؟',
    ];

    const questionsEn = [
      'Does my current pattern of use require inpatient or outpatient medically supervised detox?',
      'Are evidence-based maintenance or craving-reduction medications (MAT) appropriate for me?',
      'What specific withdrawal warning signs require immediate emergency hospital care?',
      'What baseline lab tests (liver, kidney, ECG) do you recommend before beginning?',
      'What is our follow-up schedule and referral plan for cognitive psychotherapy?',
    ];

    const record: DoctorAppointmentPrepRecord = {
      id: `doc_${crypto.randomUUID()}`,
      userId,
      primaryConcerns: input.primaryConcerns.map((c) => redactAddictionPII(c).sanitized).slice(0, 10),
      durationWeeksMonths: redactAddictionPII(input.durationWeeksMonths).sanitized,
      currentWithdrawalDiscomforts: (input.currentWithdrawalDiscomforts ?? []).map((d) => redactAddictionPII(d).sanitized).slice(0, 10),
      questionsForDoctorFa: questionsFa,
      questionsForDoctorEn: questionsEn,
      medicalDisclaimerFa: 'این چک‌لیست صرفاً جهت نظم‌دهی به گفت‌وگوی شما با پزشک تهیه شده است و برگه تشخیص پزشکی یا تجویز دارو نیست.',
      medicalDisclaimerEn: 'This preparation packet is an organizational tool to assist your physician consultation, not a medical diagnosis or prescription.',
      createdAt: new Date().toISOString(),
    };
    this.appointmentPreps.set(record.id, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.addiction.doctor_prep_created',
      resourceType: 'doctor_prep',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { concernCount: record.primaryConcerns.length },
    });
    return record;
  }

  public listDoctorPreps(userId: string): DoctorAppointmentPrepRecord[] {
    return [...this.appointmentPreps.values()]
      .filter((p) => p.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // ==========================================
  // MODULE 5: RECOVERY RESOURCE FINDER
  // ==========================================

  public getRecoveryResources(params?: { region?: string; category?: string }) {
    const helplines = OFFICIAL_ADDICTION_HELPLINES.filter((h) => {
      if (params?.region && params.region !== 'ALL' && h.region !== params.region) return false;
      return true;
    });

    const mutualAidGroups = [
      {
        nameFa: 'معتادان گمنام ایران (NA Iran)',
        nameEn: 'Narcotics Anonymous Iran',
        url: 'https://nairan.org/',
        focusFa: 'جلسات رایگان و محرمانه خودیاری برای قطع مصرف هرگونه ماده مخدر/محرک.',
        focusEn: 'Free, confidential mutual aid meetings for recovery from all substances.',
      },
      {
        nameFa: 'الکلی‌های گمنام (AA)',
        nameEn: 'Alcoholics Anonymous',
        url: 'https://www.aa.org/',
        focusFa: 'جلسات بین‌المللی و ایرانیان خودیاری برای بهبودی از الکل.',
        focusEn: 'Worldwide recovery fellowship for individuals seeking sobriety from alcohol.',
      },
      {
        nameFa: 'خانواده‌های معتادان (نارانان / Al-Anon)',
        nameEn: 'Al-Anon & Nar-Anon Family Groups',
        url: 'https://al-anon.org/',
        focusFa: 'حمایت تخصصی، آموزش مرزبندی و آرامش برای همسران، والدین و فرزندان.',
        focusEn: 'Support and boundary education for spouses, parents, and family members.',
      },
    ];

    return {
      helplines,
      mutualAidGroups,
      emergencyNoticeFa: 'در موقعیت‌های مسمومیت حاد یا خطر جانی بلافاصله با ۱۱۵ تماس بگیرید.',
      emergencyNoticeEn: 'For acute overdose or immediate physical danger, dial emergency services (115 in Iran).',
    };
  }
}
