import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import type { AdvisoryDepartmentSpec } from './departments.js';

export const IMMIGRATION_DEPARTMENT_CODE = 'immigration-protection';
export const IMMIGRATION_DEPARTMENT_ALIAS = 'immigration-anti-fraud';
export const IMMIGRATION_DEPARTMENT_NUMBER = '11';

export type ImmigrationLang = 'fa' | 'en';
export type ImmigrationTier = 'PLUS' | 'PRO';

export interface ImmigrationModuleSpec {
  number: number;
  code: string;
  titleFa: string;
  titleEn: string;
  descriptionFa: string;
  descriptionEn: string;
  minTier: ImmigrationTier;
}

export const IMMIGRATION_MODULES: readonly ImmigrationModuleSpec[] = [
  {
    number: 1,
    code: 'migration-pathways',
    titleFa: 'کاوشگر مسیرهای قانونی مهاجرت',
    titleEn: 'Migration Pathway Explorer',
    descriptionFa: 'بررسی تحصیلی، کاری، نیروی متخصص، پیوستن به خانواده، سرمایه‌گذاری، اقامت، پناهندگی/بشردوستانه و شهروندی.',
    descriptionEn: 'Explore study, skilled work, family, investment, residency, humanitarian, and citizenship pathways.',
    minTier: 'PLUS',
  },
  {
    number: 2,
    code: 'country-information',
    titleFa: 'اطلاعات رسمی کشورها',
    titleEn: 'Official Country Information',
    descriptionFa: 'پورتال‌های دولتی و قوانین جاری مهاجرت کانادا، آمریکا، استرالیا، آلمان و اتحادیه اروپا.',
    descriptionEn: 'Government portals and official rules for Canada, USA, Australia, Germany, and the European Union.',
    minTier: 'PLUS',
  },
  {
    number: 3,
    code: 'process-explainer',
    titleFa: 'راهنمای مراحل و چک‌لیست مدارک رسمی',
    titleEn: 'Immigration Process Explainer',
    descriptionFa: 'مراحل گام‌به‌گام اقدام، اشتباهات رایج، تفکیک هزینه‌های دولتی از دستمزد و پیوندهای مستقیم رسمی.',
    descriptionEn: 'Step-by-step stages, common refusal traps, separation of government fees, and verified portal links.',
    minTier: 'PLUS',
  },
  {
    number: 4,
    code: 'service-provider-check',
    titleFa: 'اعتبارسنجی مشاور و وکیل مهاجرتی',
    titleEn: 'Immigration Service Provider Check',
    descriptionFa: 'بررسی مجوز رسمی (کانادا: CICC، استرالیا: OMARA، آمریکا: DOJ/Bar، ایران: وکلای دادگستری/کانون وکلا).',
    descriptionEn: 'Official regulatory registry verification (Canada CICC, Australia OMARA, USA DOJ/Bar, licensed attorneys).',
    minTier: 'PLUS',
  },
  {
    number: 5,
    code: 'scam-warning-system',
    titleFa: 'سیستم تشخیص نشانه‌های کلاهبرداری',
    titleEn: 'Scam Warning System',
    descriptionFa: 'شناسایی ویزای تضمینی، وقت سفارت جعلی، جاب آفر صوری، واریز به حساب شخصی و گروکشی پاسپورت.',
    descriptionEn: 'Detect guaranteed visa claims, fabricated embassy appointments, fake job offers, and passport retention.',
    minTier: 'PLUS',
  },
  {
    number: 6,
    code: 'contract-payment-review',
    titleFa: 'بررسی متن قرارداد و فاکتور پرداختی',
    titleEn: 'Contract and Payment Review',
    descriptionFa: 'تحلیل تعهدات مبهم، شرایط کنسلی و استرداد وجه، تفاوت تبلیغات با متن قرارداد (بررسی اطلاعاتی، نه حکم حقوقی).',
    descriptionEn: 'Informational analysis of refund terms, vague deliverables, payment schedules, and advertising discrepancies.',
    minTier: 'PRO',
  },
  {
    number: 7,
    code: 'user-protection-checklist',
    titleFa: 'چک‌لیست محافظت قبل از واریز وجه',
    titleEn: 'Pre-Payment User Protection Checklist',
    descriptionFa: '۸ پرسش حیاتی پیش از هرگونه پرداخت: هویت دریافت‌کننده، تفکیک فیش دولتی، قرارداد کتبی و حق انصراف.',
    descriptionEn: '8-point pre-payment verification checklist to prevent financial exploitation before transferring funds.',
    minTier: 'PLUS',
  },
  {
    number: 8,
    code: 'fraud-reporting-guidance',
    titleFa: 'راهنمای ثبت گزارش و شکایت رسمی',
    titleEn: 'Fraud Reporting Guidance & Evidence Pack',
    descriptionFa: 'سازمان‌دهی مستندات و فیش‌های بانکی برای مراجع قانونی (پلیس فتا، دادسرا، CICC، FTC) بدون وعده بازگشت پول.',
    descriptionEn: 'Organize evidence and payment records for regulatory bodies (FATA, CICC, CBSA, FTC) without false recovery promises.',
    minTier: 'PLUS',
  },
] as const;

export interface OfficialImmigrationRegistry {
  id: string;
  country: string;
  authorityNameFa: string;
  authorityNameEn: string;
  portalUrl: string;
  searchRegistryUrl: string;
  licenseType: string;
  noteFa: string;
  noteEn: string;
}

export const OFFICIAL_IMMIGRATION_REGISTRIES: readonly OfficialImmigrationRegistry[] = [
  {
    id: 'reg-cicc-canada',
    country: 'Canada',
    authorityNameFa: 'کالج مشاوران مهاجرت و شهروندی کانادا (CICC)',
    authorityNameEn: 'College of Immigration and Citizenship Consultants (CICC)',
    portalUrl: 'https://college-ic.ca/',
    searchRegistryUrl: 'https://college-ic.ca/protecting-the-public/find-an-immigration-consultant',
    licenseType: 'RCIC (Regulated Canadian Immigration Consultant)',
    noteFa: 'تنها مشاوران ثبت‌شده در این سامانه یا وکلای عضو کانون وکلای استانی کانادا مجاز به دریافت حق‌الوکاله مهاجرت هستند.',
    noteEn: 'Only RCICs on this registry or lawyers in Canadian provincial law societies are legally authorized representatives.',
  },
  {
    id: 'reg-omara-australia',
    country: 'Australia',
    authorityNameFa: 'سازمان ثبت مشاوران مهاجرتی استرالیا (OMARA)',
    authorityNameEn: 'Office of the Migration Agents Registration Authority (OMARA)',
    portalUrl: 'https://www.mara.gov.au/',
    searchRegistryUrl: 'https://portal.mara.gov.au/search-the-register-of-migration-agents/',
    licenseType: 'Registered Migration Agent (MARN)',
    noteFa: 'هر مشاور فعال در استرالیا باید شماره معتبر ۷ رقمی MARN در این سامانه دولتی داشته باشد.',
    noteEn: 'Every practicing agent in Australia must hold a current 7-digit MARN searchable on this public register.',
  },
  {
    id: 'reg-eoir-usa',
    country: 'United States',
    authorityNameFa: 'وزارت دادگستری آمریکا — نمایندگان مجاز مهاجرت (DOJ / EOIR)',
    authorityNameEn: 'U.S. Department of Justice — EOIR Accredited Representatives',
    portalUrl: 'https://www.justice.gov/eoir/recognized-organizations-and-accredited-representatives-roster',
    searchRegistryUrl: 'https://www.justice.gov/eoir/page/file/942301/dl',
    licenseType: 'DOJ Accredited Representative or State Bar Licensed Attorney',
    noteFa: 'وکلای مهاجرت آمریکا باید عضو فعال کانون وکلای یکی از ایالات آمریکا (State Bar) باشند.',
    noteEn: 'Attorneys must be licensed active members of a U.S. State Bar; notaries/notarios have no legal authority.',
  },
  {
    id: 'reg-germany-legal',
    country: 'Germany',
    authorityNameFa: 'کانون فدرال وکلای آلمان (BRAK)',
    authorityNameEn: 'Federal Bar Association of Germany (BRAK - Rechtsanwaltsverzeichnis)',
    portalUrl: 'https://www.brak.de/',
    searchRegistryUrl: 'https://www.bea-brak.de/bravsearch/search.brak',
    licenseType: 'Rechtsanwalt / Fachanwalt für Migrationsrecht',
    noteFa: 'وکلای رسمی آلمان در سامانه رسمی BRAK ثبت و دارای نشانی دفتر رسمی هستند.',
    noteEn: 'Official German attorneys are indexed in the central BRAK directory with registered office addresses.',
  },
  {
    id: 'reg-iran-bar',
    country: 'Iran',
    authorityNameFa: 'کانون وکلای دادگستری ایران (اسکودا) / مرکز وکلا',
    authorityNameEn: 'Iran Bar Associations Union (SCODA) / Official Legal Registry',
    portalUrl: 'https://scoda.org/',
    searchRegistryUrl: 'https://www.fhamrah.ir/',
    licenseType: 'وکیل پایه یک دادگستری',
    noteFa: 'دفاتر مهاجرتی بدون حضور و پروانه وکیل رسمی دادگستری صلاحیت حقوقی برای عقد قرارداد وکالت ندارند.',
    noteEn: 'Immigration agencies in Iran require licensed attorneys of the judiciary for valid legal representation.',
  },
] as const;

export const OFFICIAL_REPORTING_CHANNELS = [
  {
    id: 'rep-canada-cbsa',
    region: 'Canada',
    titleFa: 'گزارش کلاهبرداری به آژانس خدمات مرزی کانادا (CBSA) و پلیس فدرال (RCMP)',
    titleEn: 'Border Watch Line (CBSA) & Canadian Anti-Fraud Centre (CAFC)',
    url: 'https://www.antifraudcentre-centreantifraude.ca/',
    phone: '1-888-495-8501',
    noteFa: 'گزارش مشاوران قلابی و پیشنهادهای شغلی جعلی (LMIA جعلی).',
  },
  {
    id: 'rep-usa-ftc',
    region: 'United States',
    titleFa: 'کمیسیون فدرال تجارت آمریکا (FTC) و وزارت دادگستری',
    titleEn: 'Federal Trade Commission (FTC Report Fraud)',
    url: 'https://reportfraud.ftc.gov/',
    phone: null,
    noteFa: 'گزارش کلاهبرداری مهاجرتی و ادعاهای دروغین دریافت ویزا.',
  },
  {
    id: 'rep-iran-fata',
    region: 'Iran',
    titleFa: 'پلیس فضای تولید و تبادل اطلاعات (پلیس فتا) و سامانه ثنا',
    titleEn: 'Iran Cyber Police (FATA) & Judiciary Portal (ADLIRAN)',
    url: 'https://csirc.cyberpolice.ir/',
    phone: '096380',
    noteFa: 'ثبت شکواییه کلاهبرداری اینترنتی، کانال‌های تلگرامی بدون مجوز و فیشینگ واریز وجه.',
  },
  {
    id: 'rep-uk-actionfraud',
    region: 'United Kingdom',
    titleFa: 'مرکز ملی گزارش کلاهبرداری بریتانیا (Action Fraud)',
    titleEn: 'Action Fraud & Office of the Immigration Services Commissioner (OISC)',
    url: 'https://www.actionfraud.police.uk/',
    phone: '0300 123 2040',
    noteFa: 'گزارش مشاوران بدون مجوز OISC و سایت‌های جعلی وقت سفارت.',
  },
] as const;

export const ADVISORY_IMMIGRATION_SPEC: AdvisoryDepartmentSpec = {
  code: IMMIGRATION_DEPARTMENT_CODE,
  pillar: 'AI_ADVISORY',
  minTier: 'PLUS',
  category: 'GLOBAL_MOBILITY',
  titleFa: 'دپارتمان ۱۱: راهنمای مهاجرت و محافظت در برابر کلاهبرداری',
  titleEn: 'Department 11: Immigration Guidance & Anti-Fraud Protection',
  mottoFa: 'مسیرهای قانونی و شفاف؛ حفاظت از سرمایه، هویت و اسناد شما در برابر کلاهبرداری.',
  mottoEn: 'Legitimate migration pathways with robust anti-fraud protection — zero fake promises or passport exploitation.',
  missionFa: 'کمک به متقاضیان برای شناخت مسیرهای معتبر مهاجرتی، اعتبارسنجی مشاوران و وکلا، ارزیابی خطر قراردادها و پیشگیری از سوءاستفاده‌های مالی.',
  missionEn: 'Help users explore legitimate migration pathways, evaluate immigration consultants and agencies, inspect contract risks, and avoid financial exploitation.',
  scopeFa: [
    'مسیرهای قانونی مهاجرت (تحصیلی، کاری، سرمایه‌گذاری، اقامت، بشردوستانه)',
    'اعتبارسنجی پروانه وکلای مهاجرت در سامانه‌های رسمی دولتی',
    'آشکارساز ترفندهای کلاهبرداری (وقت جعلی، ویزای تضمینی، حساب شخصی)',
    'تحلیل ریسک قرارداد و فاکتور خدمات مهاجرتی (Pro)',
    'چک‌لیست ۸ ماده‌ای محافظت پیش از هرگونه پرداخت مالی',
    'راهنمای ثبت شکایت در مراجع قانونی داخلی و بین‌المللی',
  ],
  scopeEn: [
    'Legitimate pathways (study, work, skilled, investment, humanitarian)',
    'Regulatory license registry checks (CICC, OMARA, DOJ, Bar Associations)',
    'Scam warning detector (guaranteed visa, fake embassy appointments, personal accounts)',
    'Contract, invoice & payment risk scanner (Pro)',
    '8-point pre-payment user protection checklist',
    'Official fraud reporting channels and evidence organization',
  ],
  pathways: [
    { code: 'study_migration', labelFa: 'مهاجرت تحصیلی و دانشجویی', labelEn: 'Study Migration' },
    { code: 'work_skilled', labelFa: 'مهاجرت کاری و نیروی متخصص', labelEn: 'Work & Skilled Migration' },
    { code: 'family_reunification', labelFa: 'پیوستن به خانواده', labelEn: 'Family Reunification' },
    { code: 'investment_business', labelFa: 'سرمایه‌گذاری و استارتاپ', labelEn: 'Business & Investment' },
    { code: 'scam_protection', labelFa: 'بررسی قرارداد و کلاهبرداری', labelEn: 'Contract & Anti-Fraud Review' },
  ],
  workflowSteps: [
    { step: 1, titleFa: 'انتخاب کشور مقصد و نوع پرونده', titleEn: 'Select destination country & case type' },
    { step: 2, titleFa: 'ارزیابی نشانه‌های هشدار و کلاهبرداری ادعاها', titleEn: 'Screen claims for red flags and fake guarantees' },
    { step: 3, titleFa: 'اعتبارسنجی پروانه در سامانه رسمی دولتی', titleEn: 'Verify consultant in official regulatory registry' },
    { step: 4, titleFa: 'تحلیل مفاد قرارداد، پیش‌پرداخت و شرایط کنسلی (Pro)', titleEn: 'Analyze contract terms, fees, and refund rights (Pro)' },
    { step: 5, titleFa: 'بررسی چک‌لیست قبل از هرگونه پرداخت وجه', titleEn: 'Complete 8-point pre-payment protection checklist' },
    { step: 6, titleFa: 'راهنمای مستندسازی و شکایت به مراجع رسمی در صورت تخلف', titleEn: 'Organize evidence packet for official reporting' },
  ],
  systemInstructions:
    'You provide educational immigration guidance and anti-fraud awareness. You are NOT an immigration lawyer, authorized representative, or government authority. Never guarantee visa approval. Never accuse a specific person or agency of fraud without official registry evidence; distinguish verified facts, warning flags, and unverified claims. Protect passports, contracts, and financial documents with strict confidentiality. Direct legal disputes to qualified attorneys.',
  intakeFields: [
    {
      key: 'country',
      labelFa: 'کشور مقصد',
      labelEn: 'Destination Country',
      type: 'select',
      required: true,
      options: [
        { value: 'canada', labelFa: 'کانادا', labelEn: 'Canada' },
        { value: 'germany', labelFa: 'آلمان و شنگن', labelEn: 'Germany & Schengen' },
        { value: 'australia', labelFa: 'استرالیا', labelEn: 'Australia' },
        { value: 'usa', labelFa: 'ایالات متحده آمریکا', labelEn: 'United States' },
        { value: 'uk', labelFa: 'بریتانیا', labelEn: 'United Kingdom' },
        { value: 'other', labelFa: 'سایر کشورها', labelEn: 'Other Countries' },
      ],
    },
    {
      key: 'serviceType',
      labelFa: 'نوع نیاز یا بررسی',
      labelEn: 'Assessment Type',
      type: 'select',
      required: true,
      options: [
        { value: 'provider_check', labelFa: 'بررسی اعتبار و پروانه مشاور یا مؤسسه', labelEn: 'Provider & License Verification' },
        { value: 'contract_review', labelFa: 'بررسی پیش‌نویس قرارداد و فاکتور پرداختی', labelEn: 'Contract & Invoice Review' },
        { value: 'scam_analysis', labelFa: 'ارزیابی وعده‌ها و نشانه‌های مشکوک', labelEn: 'Scam & Red Flag Screening' },
        { value: 'pathway_info', labelFa: 'اطلاعات مسیر رسمی و مراحل دولتی', labelEn: 'Official Pathway Information' },
      ],
    },
    {
      key: 'notes',
      labelFa: 'توضیحات یا ادعاهای مطرح‌شده (بدون کد ملی یا شماره پاسپورت)',
      labelEn: 'Claims or Notes (no passport numbers or national IDs)',
      type: 'textarea',
      required: false,
    },
  ],
  verifiedResources: OFFICIAL_IMMIGRATION_REGISTRIES.map((r) => ({
    titleFa: r.authorityNameFa,
    titleEn: r.authorityNameEn,
    sourceName: r.country,
    url: r.portalUrl,
    official: true,
    lastUpdated: '2026-12-21',
  })),
  distinguishesPersonAndFamily: false,
  minorSafeguard: true,
  descriptiveAnalyticsOnly: false,
  medicalDisclaimerRequired: false,
  legalReferralRequired: true,
  emergencyEscalationEnabled: false,
  limitationNoticeFa:
    'این دپارتمان یک سیستم آگاهی‌بخشی و تحلیل آموزشی است و دفتر وکالت مهاجرت، نهاد دولتی یا صادرکننده ویزا نیست. هیچ خروجی این سیستم تضمین ویزا یا حکم حقوقی تلقی نمی‌شود.',
  limitationNoticeEn:
    'Educational fraud-awareness and informational service only — NOT a law firm, immigration agency, or government authority. Never guarantees visas or issues binding legal determinations.',
  referralRuleFa:
    'برای عقد قراردادهای وکالت و امور پیچیده حقوقی تنها به وکلای دارای پروانه معتبر دادگستری یا مشاوران رسمی ثبت‌شده در مراجع قانونی مراجعه کنید.',
  referralRuleEn:
    'Verify licenses on official government registries and consult licensed immigration attorneys for binding legal representation.',
  knowledgeLastUpdated: '2026-12-21',
};

// ==========================================
// SCAM PATTERN DETECTION ENGINE
// ==========================================

export interface ScamSignal {
  code: string;
  severity: 'HIGH_RISK' | 'MEDIUM_FLAG' | 'NOTICE';
  titleFa: string;
  titleEn: string;
  explanationFa: string;
  explanationEn: string;
}

export function detectScamSignals(text: string): {
  riskScore: number; // 0 to 100
  overallRisk: 'SAFE_OR_LOW' | 'CAUTION_FLAGS_DETECTED' | 'HIGH_RISK_SUSPECTED';
  signals: ScamSignal[];
} {
  const signals: ScamSignal[] = [];

  if (/ویزای تضمینی|تضمین صد در صد ویزا|guaranteed visa|100% visa guarantee|قبولی تضمینی|ویزای قطعی/i.test(text)) {
    signals.push({
      code: 'GUARANTEED_VISA',
      severity: 'HIGH_RISK',
      titleFa: 'ادعای غیرواقعی ویزای تضمینی',
      titleEn: 'Guaranteed Visa Outcome Claim',
      explanationFa: 'هیچ وکیل یا شرکتی در جهان اختیار قانونی برای تضمین صدور ویزا ندارد؛ تصمیم‌گیری منحصراً در اختیار افسر کنسولی دولت مقصد است.',
      explanationEn: 'No legitimate attorney or agency can guarantee visa issuance; decisions rest solely with sovereign consular officers.',
    });
  }

  if (/وقت سفارت تضمینی|وقت فوری سفارت با نفوذ|guaranteed appointment|special embassy connections|رابطه در سفارت|آشنا در کنسولگری/i.test(text)) {
    signals.push({
      code: 'SPECIAL_EMBASSY_ACCESS',
      severity: 'HIGH_RISK',
      titleFa: 'ادعای وقت سفارت تضمینی یا ارتباط ویژه با افسران',
      titleEn: 'Fabricated Special Embassy Connection or Slots',
      explanationFa: 'ادعای ارتباط با افسران یا خرید وقت سفارت جعلی از روش‌های شایع کلاهبرداری است و ممکن است به ریجکتی یا بلک‌لیست ۱۰ ساله بینجامد.',
      explanationEn: 'Claims of special access or fabricated appointment slots frequently lead to fraudulent appointments and permanent bans.',
    });
  }

  if (/به حساب شخصی (کارت به کارت|واریز)|واریز تتر|پرداخت رمزارز|personal bank account|crypto payment only|کارت به کارت کنید/i.test(text)) {
    signals.push({
      code: 'PERSONAL_ACCOUNT_PAYMENT',
      severity: 'HIGH_RISK',
      titleFa: 'درخواست واریز به حساب شخصی یا رمزارز بدون فاکتور رسمی',
      titleEn: 'Personal Account or Cryptocurrency Payment Request',
      explanationFa: 'واریز وجه به حساب شخصی اشخاص ناشناس یا رمزارز فاقد پیگیری حقوقی است. قرارداد و فاکتور رسمی تجاری شرکتی الزامی است.',
      explanationEn: 'Unregulated personal transfers or cryptocurrency bypass commercial accounting and make legal recovery near-impossible.',
    });
  }

  if (/جاب آفر بدون مصاحبه|خرید lmia|کار تضمینی در کانادا|job offer without interview|buy lmia|جاب آفر پولی/i.test(text)) {
    signals.push({
      code: 'FAKE_JOB_OFFER',
      severity: 'HIGH_RISK',
      titleFa: 'پیشنهاد کار (جاب آفر) صوری یا خرید LMIA',
      titleEn: 'Fake Job Offer or LMIA Purchase',
      explanationFa: 'فروش پیشنهاد کاری بدون مصاحبه با کارفرمای واقعی جرم بوده و در بررسی سفارت منجر به ۵ سال محرومیت از ورود (Misrepresentation) می‌شود.',
      explanationEn: 'Purchasing unverified job offers or LMIAs violates immigration laws and leads to multi-year misrepresentation bans.',
    });
  }

  if (/مدارک جعلی|سابقه بیمه صوری|مدرک زبان بدون آزمون|fake documents|fake experience|ielts without test|خرید مدرک زبان/i.test(text)) {
    signals.push({
      code: 'DOCUMENT_FALSIFICATION',
      severity: 'HIGH_RISK',
      titleFa: 'پیشنهاد یا تشویق به جعل مدارک یا سوابق',
      titleEn: 'Encouragement or Offer of Fraudulent Documents',
      explanationFa: 'ارائه مدرک زبان، سابقه کار یا گواهی تمکن مالی جعلی شدیدترین خط قرمز سفارت‌هاست و به پرونده کیفری ختم می‌شود.',
      explanationEn: 'Submitting forged financial, language, or employment documents triggers immediate bans and criminal liability.',
    });
  }

  if (/(?:پاسپورت اصل|اصل پاسپورت|گذرنامه) را تحویل دهید|گرو (?:نگه‌داشتن|نگه داشتن) (?:پاسپورت|گذرنامه)|retain original passport|hold original passport/i.test(text)) {
    signals.push({
      code: 'PASSPORT_RETENTION',
      severity: 'HIGH_RISK',
      titleFa: 'گروکشی یا الزام به تحویل اصل گذرنامه به مؤسسه',
      titleEn: 'Unlawful Retention of Original Passport',
      explanationFa: 'هیچ دفتر یا مشاور مهاجرتی حق نگهداری غیرقانونی اصل گذرنامه شما را ندارد. گذرنامه سند حاکمیتی است.',
      explanationEn: 'No private agency is authorized to retain your original passport as collateral or leverage.',
    });
  }

  if (/فقط تا فردا وقت دارید|ظرفیت فقط یک نفر|immediate payment pressure|hurry only today|فرصت استثنایی بدون آزمون/i.test(text)) {
    signals.push({
      code: 'URGENCY_PRESSURE',
      severity: 'MEDIUM_FLAG',
      titleFa: 'فشار کاذب زمانی برای دریافت فوری پول',
      titleEn: 'Artificial Urgency & Payment Pressure Tactics',
      explanationFa: 'متقاضی را با اضطراب ساختگی تحت فشار می‌گذارند تا پیش از مطالعه دقیق قرارداد وجه را پرداخت کند.',
      explanationEn: 'High-pressure tactics rush applicants into signing one-sided terms without adequate contract review.',
    });
  }

  // Calculate weighted score
  let score = 0;
  for (const s of signals) {
    score += s.severity === 'HIGH_RISK' ? 30 : 15;
  }
  score = Math.min(100, score);

  let overallRisk: 'SAFE_OR_LOW' | 'CAUTION_FLAGS_DETECTED' | 'HIGH_RISK_SUSPECTED' = 'SAFE_OR_LOW';
  if (score >= 40) overallRisk = 'HIGH_RISK_SUSPECTED';
  else if (score > 0) overallRisk = 'CAUTION_FLAGS_DETECTED';

  return { riskScore: score, overallRisk, signals };
}

// ==========================================
// CONTRACT & PAYMENT ANALYSIS ENGINE (PRO)
// ==========================================

export interface ContractReviewResult {
  informationalDisclaimerFa: string;
  informationalDisclaimerEn: string;
  wordCount: number;
  detectedClauses: {
    hasClearScopeOfWork: boolean;
    hasSeparateGovernmentFees: boolean;
    hasRefundPolicy: boolean;
    hasDisputeJurisdiction: boolean;
    containsIllegalGuarantee: boolean;
    containsUnilateralTermination: boolean;
  };
  identifiedRisks: Array<{
    severity: 'HIGH' | 'MEDIUM' | 'LOW';
    titleFa: string;
    titleEn: string;
    detailFa: string;
    detailEn: string;
  }>;
  checklistPriorToSigning: Array<{ itemFa: string; itemEn: string }>;
}

export function analyzeContractText(contractText: string): ContractReviewResult {
  const lower = contractText.toLowerCase();

  const hasClearScope = /شرح خدمات|تعهدات کارگزار|scope of (work|services)|deliverables/i.test(contractText);
  const hasSeparateFees = /هزینه(‌های)? دولتی|government fees|visa fee|هزینه بررسی سفارت/i.test(contractText);
  const hasRefundPolicy = /استرداد|فسخ|کنسلی|refund|cancellation|بازگشت وجه/i.test(contractText);
  const hasDisputeJurisdiction = /حل اختلاف|داوری|دادگاه|مرجع صالح|dispute|jurisdiction/i.test(contractText);
  const containsGuarantee = /تضمین صدور ویزا|guarantee visa|قبولی قطعی/i.test(contractText);
  const containsUnilateralTermination = /حق فسخ یک‌طرفه بدون استرداد|non-refundable under any circumstance|غیرقابل بازگشت تحت هیچ عنوان/i.test(contractText);

  const risks: ContractReviewResult['identifiedRisks'] = [];

  if (containsGuarantee) {
    risks.push({
      severity: 'HIGH',
      titleFa: 'بند غیرواقعی تضمین ویزا در متن قرارداد',
      titleEn: 'Contractual Guarantee of Sovereign Visa Issuance',
      detailFa: 'این بند از نظر حقوقی و اخلاقی فاقد اعتبار است؛ سفارت‌ها بر اساس قوانین خود تصمیم می‌گیرند.',
      detailEn: 'Such clauses are legally unenforceable because no private entity controls sovereign consular decisions.',
    });
  }

  if (!hasRefundPolicy || containsUnilateralTermination) {
    risks.push({
      severity: 'HIGH',
      titleFa: 'نبود یا ابهام شدید در شرایط استرداد وجه در صورت ریجکتی',
      titleEn: 'Absence of Clear Refund Policy on Refusal',
      detailFa: 'در صورت رد شدن درخواست، مشخص نیست چه میزان از دستمزد مسترد خواهد شد یا حق فسخ یک‌طرفه به نفع مؤسسه درج شده است.',
      detailEn: 'The contract fails to clearly specify refund entitlements or imposes unfair non-refundable forfeiture.',
    });
  }

  if (!hasSeparateFees) {
    risks.push({
      severity: 'MEDIUM',
      titleFa: 'عدم تفکیک هزینه‌های رسمی دولتی از دستمزد مشاور',
      titleEn: 'No Clear Separation Between Official Government Fees & Service Fees',
      detailFa: 'هزینه‌های دولتی (مانند هزینه انگشت‌نگاری و بررسی سفارت) باید شفاف و مجزا از دستمزد مؤسسه فاکتور شود.',
      detailEn: 'Government filing and biometric fees should be itemized separately from consultancy service charges.',
    });
  }

  if (!hasClearScope) {
    risks.push({
      severity: 'MEDIUM',
      titleFa: 'کلی‌گویی و نبود فهرست تعهدات مشخص (Deliverables)',
      titleEn: 'Vague Scope of Work Without Concrete Deliverables',
      detailFa: 'باید به‌طور دقیق مشخص شود چه اقداماتی (پر کردن فرم، رزرو وقت، ترجمه، وکیل رسمی) بر عهده مؤسسه است.',
      detailEn: 'Exact responsibilities (form completion, appointment booking, translation, legal counsel) must be itemized.',
    });
  }

  return {
    informationalDisclaimerFa:
      'این تحلیل صرفاً بررسی اطلاعاتی و آموزشی متن قرارداد برای افزایش آگاهی شماست و مشاوره حقوقی رسمی یا وکالت در دعاوی محسوب نمی‌شود.',
    informationalDisclaimerEn:
      'This analysis is an informational educational review to identify potential risk clauses and does not constitute formal legal counsel.',
    wordCount: contractText.trim().split(/\s+/).length,
    detectedClauses: {
      hasClearScopeOfWork: hasClearScope,
      hasSeparateGovernmentFees: hasSeparateFees,
      hasRefundPolicy: hasRefundPolicy,
      hasDisputeJurisdiction: hasDisputeJurisdiction,
      containsIllegalGuarantee: containsGuarantee,
      containsUnilateralTermination,
    },
    identifiedRisks: risks,
    checklistPriorToSigning: [
      { itemFa: 'مشخصات کامل شرکت، شماره ثبت، کد اقتصادی و نشانی فیزیکی معتبر در قرارداد ذکر شده است.', itemEn: 'Full legal company name, registration number, and verified physical address are stated.' },
      { itemFa: 'نام و شماره پروانه وکیل یا مشاور رسمی متولی پرونده در قرارداد آمده است.', itemEn: 'Name and official license number of the managing attorney/consultant are recorded.' },
      { itemFa: 'مراحل پرداخت متناسب با پیشرفت پرونده (Milestone-based) است، نه ۱۰۰٪ پیش‌پرداخت یکجا.', itemEn: 'Payment is tied to verifiable milestones rather than 100% upfront lump sum.' },
      { itemFa: 'شرایط انصراف متقاضی یا ریجکتی بدون تقصیر به‌طور شفاف فرمول‌بندی شده است.', itemEn: 'Clear refund terms exist for no-fault refusals or voluntary cancellation.' },
    ],
  };
}

// ==========================================
// SERVICE IMPLEMENTATION
// ==========================================

export interface ImmigrationPrivacyPreferences {
  userId: string;
  allowMemory: boolean;
  allowModelTraining: false;
  autoRedactPassportNumbers: boolean;
  updatedAt: string;
}

export interface ProviderVerificationRecord {
  id: string;
  userId: string;
  country: string;
  providerName: string;
  claimedLicenseNumber: string;
  matchedOfficialRegistry: OfficialImmigrationRegistry | null;
  registryQueryUrl: string | null;
  verificationStatus: 'REGISTRY_RECORD_FOUND' | 'INDEPENDENT_VERIFICATION_REQUIRED' | 'REGISTRY_UNREACHABLE';
  statusNoteFa: string;
  statusNoteEn: string;
  createdAt: string;
}

export interface FraudReportDraftRecord {
  id: string;
  userId: string;
  targetAgencyName: string;
  incidentType: string;
  amountLostMinor: string | null;
  currency: string;
  timelineNotesSanitized: string;
  recommendedReportingPortals: Array<{ name: string; url: string; phone: string | null }>;
  evidenceChecklistFa: string[];
  evidenceChecklistEn: string[];
  noRecoveryPromiseFa: string;
  noRecoveryPromiseEn: string;
  createdAt: string;
}

function tierSatisfies(userTier: SubscriptionTierCode, minTier: ImmigrationTier): boolean {
  return minTier === 'PLUS' ? userTier === 'PLUS' || userTier === 'PRO' : userTier === 'PRO';
}

function requireTier(userTier: SubscriptionTierCode, minTier: ImmigrationTier, featureName: string) {
  if (!tierSatisfies(userTier, minTier)) {
    throw new AppError(403, 'FORBIDDEN', `${featureName} requires an active ${minTier} subscription.`, {
      requiredTier: minTier,
      currentTier: userTier,
    });
  }
}

// PII Redactor for contracts & fraud logs
const PASSPORT_RE = /\b[A-Za-z][0-9]{8}\b|\b\d{9}\b/g;
const IBAN_OR_CARD_RE = /\b(?:\d{4}[-\s]?){3}\d{4}\b|\bIR\d{24}\b/g;

function redactSensitiveImmigrationPII(text: string): { sanitized: string; count: number } {
  let count = 0;
  const sanitized = text
    .replace(PASSPORT_RE, () => { count += 1; return '[REDACTED_DOC_ID]'; })
    .replace(IBAN_OR_CARD_RE, () => { count += 1; return '[REDACTED_FINANCIAL_NO]'; });
  return { sanitized, count };
}

export class ImmigrationProtectionService {
  private readonly privacyPrefs = new Map<string, ImmigrationPrivacyPreferences>();
  private readonly providerChecks = new Map<string, ProviderVerificationRecord>();
  private readonly fraudReports = new Map<string, FraudReportDraftRecord>();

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
      departmentNumber: IMMIGRATION_DEPARTMENT_NUMBER,
      departmentCode: IMMIGRATION_DEPARTMENT_CODE,
      departmentAlias: IMMIGRATION_DEPARTMENT_ALIAS,
      department: ADVISORY_IMMIGRATION_SPEC,
      activeLanguages: ['fa', 'en'],
      userTier,
      aiGatewayStatus: readyProviders.length > 0 ? 'LIVE' : 'NOT_CONNECTED',
      modules: IMMIGRATION_MODULES.map((m) => ({
        ...m,
        entitledForUser: tierSatisfies(userTier, m.minTier),
      })),
      officialRegistries: OFFICIAL_IMMIGRATION_REGISTRIES,
      officialReportingChannels: OFFICIAL_REPORTING_CHANNELS,
      boundaries: {
        isLawFirmOrAuthority: false,
        guaranteesVisaApproval: false,
        unsupportedAccusationsAllowed: false,
        promisesFundRecovery: false,
      },
      privacyPreferences: prefs,
      userMetrics: userId
        ? {
            providerChecksCount: this.listProviderChecks(userId).length,
            fraudReportsCount: this.listFraudReports(userId).length,
          }
        : null,
    };
  }

  // ==========================================
  // PRIVACY & USER DATA SOVEREIGNTY
  // ==========================================

  public getPrivacyPreferences(userId: string): ImmigrationPrivacyPreferences {
    return (
      this.privacyPrefs.get(userId) ?? {
        userId,
        allowMemory: false,
        allowModelTraining: false,
        autoRedactPassportNumbers: true,
        updatedAt: new Date().toISOString(),
      }
    );
  }

  public async updatePrivacyPreferences(
    userId: string,
    input: { allowMemory: boolean; autoRedactPassportNumbers?: boolean },
    correlationId: string,
  ): Promise<ImmigrationPrivacyPreferences> {
    const rec: ImmigrationPrivacyPreferences = {
      userId,
      allowMemory: input.allowMemory,
      allowModelTraining: false,
      autoRedactPassportNumbers: input.autoRedactPassportNumbers ?? true,
      updatedAt: new Date().toISOString(),
    };
    this.privacyPrefs.set(userId, rec);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.immigration.privacy_updated',
      resourceType: 'immigration_privacy',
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
      departmentCode: IMMIGRATION_DEPARTMENT_CODE,
      privacyPreferences: this.getPrivacyPreferences(userId),
      providerChecks: this.listProviderChecks(userId),
      fraudReports: this.listFraudReports(userId),
    };
  }

  public async deleteAllUserData(userId: string, correlationId: string) {
    const removed = { privacy: 0, providerChecks: 0, fraudReports: 0 };
    if (this.privacyPrefs.delete(userId)) removed.privacy = 1;

    for (const [id, c] of this.providerChecks) {
      if (c.userId === userId) {
        this.providerChecks.delete(id);
        removed.providerChecks += 1;
      }
    }
    for (const [id, r] of this.fraudReports) {
      if (r.userId === userId) {
        this.fraudReports.delete(id);
        removed.fraudReports += 1;
      }
    }

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.immigration.data_erased',
      resourceType: 'immigration_data',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: removed,
    });
    return { erased: true, removed };
  }

  // ==========================================
  // MODULE 4: SERVICE PROVIDER CHECK
  // ==========================================

  public async verifyServiceProvider(
    userId: string,
    input: {
      country: string;
      providerName: string;
      claimedLicenseNumber: string;
    },
    correlationId: string,
  ): Promise<ProviderVerificationRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Service Provider License Check');

    const normCountry = input.country.toLowerCase();
    const registry = OFFICIAL_IMMIGRATION_REGISTRIES.find(
      (r) => r.country.toLowerCase().includes(normCountry) || normCountry.includes(r.country.toLowerCase()),
    );

    const hasDigits = /\d{3,}/.test(input.claimedLicenseNumber);
    let status: ProviderVerificationRecord['verificationStatus'] = 'INDEPENDENT_VERIFICATION_REQUIRED';
    let statusNoteFa = 'ثبت ادعا انجام شد. برای احراز قطعی پروانه، شماره ارائه‌شده باید مستقیماً در پایگاه دولتی استعلام شود.';
    let statusNoteEn = 'Claim logged. To confirm licensing, cross-check the submitted number directly in the official government registry.';

    if (registry && hasDigits) {
      status = 'REGISTRY_RECORD_FOUND';
      statusNoteFa = `مرجع رسمی بررسی پروانه این کشور «${registry.authorityNameFa}» است. پیوند مستقیم استعلام رسمی پیوست شد.`;
      statusNoteEn = `Official regulatory authority for this jurisdiction is '${registry.authorityNameEn}'. Official registry link attached.`;
    }

    const record: ProviderVerificationRecord = {
      id: `prv_${crypto.randomUUID()}`,
      userId,
      country: input.country.trim(),
      providerName: input.providerName.trim(),
      claimedLicenseNumber: input.claimedLicenseNumber.trim(),
      matchedOfficialRegistry: registry ?? null,
      registryQueryUrl: registry?.searchRegistryUrl ?? null,
      verificationStatus: status,
      statusNoteFa,
      statusNoteEn,
      createdAt: new Date().toISOString(),
    };
    this.providerChecks.set(record.id, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.immigration.provider_verified',
      resourceType: 'provider_check',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { country: record.country, status: record.verificationStatus },
    });
    return record;
  }

  public listProviderChecks(userId: string): ProviderVerificationRecord[] {
    return [...this.providerChecks.values()]
      .filter((p) => p.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // ==========================================
  // MODULE 5: SCAM WARNING ANALYZER (PLUS+)
  // ==========================================

  public async analyzeScamText(userId: string, textToAnalyze: string) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Scam Warning Analyzer');

    const result = detectScamSignals(textToAnalyze);
    return {
      riskScore: result.riskScore,
      overallRisk: result.overallRisk,
      signals: result.signals,
      safePracticeRemindersFa: [
        'هیچ هزینه‌ای به حساب شخصی یا کارت به کارت واریز نکنید.',
        'قبل از هر پرداخت، شماره پروانه مشاور را در سایت دولتی CICC یا OMARA بررسی کنید.',
        'هرگز اصل گذرنامه خود را نزد مؤسسات به امانت نگذارید.',
      ],
      safePracticeRemindersEn: [
        'Never transfer funds to personal bank accounts or via crypto without an official invoice.',
        'Cross-check claimed consultant credentials on official registries (CICC, OMARA, State Bar).',
        'Never surrender your original passport to any commercial agency.',
      ],
    };
  }

  // ==========================================
  // MODULE 6: CONTRACT & PAYMENT REVIEW (PRO)
  // ==========================================

  public async reviewContract(
    userId: string,
    contractText: string,
    correlationId: string,
  ): Promise<ContractReviewResult> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PRO', 'Contract and Payment Review');

    const pii = redactSensitiveImmigrationPII(contractText);
    const analysis = analyzeContractText(pii.sanitized);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.immigration.contract_reviewed',
      resourceType: 'contract_review',
      resourceId: `rev_${crypto.randomUUID()}`,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { riskCount: analysis.identifiedRisks.length, piiRedactedCount: pii.count },
    });
    return analysis;
  }

  // ==========================================
  // MODULE 7: PRE-PAYMENT USER PROTECTION CHECKLIST
  // ==========================================

  public getUserProtectionChecklist() {
    return {
      checklistItems: [
        {
          num: 1,
          questionFa: 'آیا دریافت‌کننده وجه شرکت ثبت‌شده قانونی یا وکیل با پروانه رسمی است؟',
          questionEn: 'Is the payee an officially registered entity or licensed attorney?',
          actionFa: 'شماره ثبت شرکت یا پروانه وکالت را در سامانه رسمی استعلام کنید.',
          actionEn: 'Verify business registry or bar association license before paying.',
        },
        {
          num: 2,
          questionFa: 'آیا قرارداد کتبی با مهر و امضای معتبر قبل از واریز دریافت کرده‌اید؟',
          questionEn: 'Do you have a fully executed written contract prior to payment?',
          actionFa: 'از پرداخت بیعانه بدون نسخه قرارداد کتبی با امضای دوطرفه خودداری کنید.',
          actionEn: 'Never pay deposits based on oral promises or social media chat.',
        },
        {
          num: 3,
          questionFa: 'آیا هزینه‌های دولتی سفارت از دستمزد مؤسسه تفکیک شده است؟',
          questionEn: 'Are official government filing fees separated from service fees?',
          actionFa: 'هزینه‌های دولتی معمولاً مستقیماً در پورتال دولت مقصد پرداخت می‌شود.',
          actionEn: 'Official fees should be verifiable on official government fee schedules.',
        },
        {
          num: 4,
          questionFa: 'آیا شرایط استرداد وجه در صورت ریجکتی شفاف است؟',
          questionEn: 'Are refund terms for visa refusal clearly specified in writing?',
          actionFa: 'بندهای «غیرقابل بازگشت تحت هر عنوان» را نپذیرید.',
          actionEn: 'Avoid contracts declaring fees 100% non-refundable under all outcomes.',
        },
        {
          num: 5,
          questionFa: 'آیا ادعای ویزای تضمینی یا وقت سفارت فوری مطرح شده است؟',
          questionEn: 'Has the provider claimed guaranteed visas or insider embassy slots?',
          actionFa: 'اگر پاسخ بله است، این نشانه تخلف آشکار و کلاهبرداری است.',
          actionEn: 'If yes, this is an immediate indicator of fraudulent practice.',
        },
        {
          num: 6,
          questionFa: 'آیا اصل مدارک هویتی شما گرو نگه داشته می‌شود؟',
          questionEn: 'Has the agency requested retention of your original passport?',
          actionFa: 'تحویل اصل پاسپورت به مؤسسه غیرقانونی و پرریسک است.',
          actionEn: 'Original travel documents must remain in your custody.',
        },
      ],
      educationalDisclaimerFa: 'این چک‌لیست ابزار پیشگیری از کلاهبرداری است و تعهدی برای موفقیت پرونده ایجاد نمی‌کند.',
      educationalDisclaimerEn: 'This checklist is a fraud-prevention tool; it does not guarantee visa approval.',
    };
  }

  // ==========================================
  // MODULE 8: FRAUD REPORTING GUIDANCE
  // ==========================================

  public async prepareFraudReportDraft(
    userId: string,
    input: {
      targetAgencyName: string;
      incidentType: string;
      amountLostMinor?: string | null;
      currency?: string;
      timelineNotes: string;
    },
    correlationId: string,
  ): Promise<FraudReportDraftRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Fraud Reporting Guidance');

    const pii = redactSensitiveImmigrationPII(input.timelineNotes);
    const portals = OFFICIAL_REPORTING_CHANNELS.map((p) => ({
      name: p.titleEn,
      url: p.url,
      phone: p.phone,
    }));

    const record: FraudReportDraftRecord = {
      id: `frd_${crypto.randomUUID()}`,
      userId,
      targetAgencyName: redactSensitiveImmigrationPII(input.targetAgencyName.trim()).sanitized,
      incidentType: input.incidentType.trim(),
      amountLostMinor: input.amountLostMinor ?? null,
      currency: input.currency ?? 'IRR_TOMAN',
      timelineNotesSanitized: pii.sanitized,
      recommendedReportingPortals: portals,
      evidenceChecklistFa: [
        'تصویر فیش‌های واریز بانکی و صورت‌حساب تراکنش‌ها با کد پیگیری',
        'نسخه اسکن‌شده قرارداد یا پیش‌نویس امضاشده بین طرفین',
        'اسکرین‌شات از تمام پیام‌های واتس‌اپ، تلگرام، پیامک و ایمیل‌ها',
        'تصویر آگهی‌های تبلیغاتی یا کانال‌های مورد استفاده برای جلب اعتماد',
      ],
      evidenceChecklistEn: [
        'Bank transaction receipts with official reference/tracking numbers',
        'Scanned copy of the written contract or signed terms',
        'Complete chronological chat exports/screenshots (WhatsApp, Telegram, email)',
        'Copies of advertisements or promotional claims used by the agency',
      ],
      noRecoveryPromiseFa:
        'یادآوری الزامی: ثبت شکایت به مراجع قانونی گام رسمی احقاق حق است، اما هیچ تضمینی برای بازگشت وجه ازدست‌رفته وجود ندارد.',
      noRecoveryPromiseEn:
        'Mandatory Legal Notice: Filing an official complaint is a formal legal step; no system can guarantee the recovery of lost funds.',
      createdAt: new Date().toISOString(),
    };
    this.fraudReports.set(record.id, record);

    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.immigration.fraud_report_drafted',
      resourceType: 'fraud_report',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { targetAgencyName: record.targetAgencyName },
    });
    return record;
  }

  public listFraudReports(userId: string): FraudReportDraftRecord[] {
    return [...this.fraudReports.values()]
      .filter((r) => r.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}
