import type { AdvisoryDepartmentSpec } from './departments.js';

export const EDUCATION_DEPARTMENT_CODE = 'education-academic';
export const EDUCATION_DEPARTMENT_NUMBER = '03';

export type EducationTier = 'PLUS' | 'PRO';
export type EducationLang = 'fa' | 'en';

export interface EducationModuleSpec {
  number: number;
  code: string;
  titleFa: string;
  titleEn: string;
  descriptionFa: string;
  descriptionEn: string;
  minTier: EducationTier;
  officialVerificationRequired: boolean;
}

export interface OfficialAcademicSource {
  id: string;
  titleFa: string;
  titleEn: string;
  organization: string;
  region: 'GLOBAL' | 'IRAN' | 'EUROPE' | 'GERMANY' | 'CANADA' | 'FRANCE' | 'UK' | 'USA';
  category: 'UNIVERSITY_PORTAL' | 'SCHOLARSHIP' | 'IMMIGRATION_STUDY' | 'LANGUAGE_EXAM' | 'RESEARCH_INDEX';
  degreeLevels: Array<'HIGH_SCHOOL' | 'BACHELOR' | 'MASTER' | 'PHD'>;
  url: string;
  official: true;
  lastVerified: string;
  mustVerifyOnOfficialPortal: true;
  admissionGuaranteed: false;
  noteFa: string;
  noteEn: string;
}

export interface MajorFieldSpec {
  code: string;
  titleFa: string;
  titleEn: string;
  degreeLevels: string[];
  coreSubjectsFa: string[];
  coreSubjectsEn: string[];
  prerequisiteSkillsFa: string[];
  prerequisiteSkillsEn: string[];
  careerClustersFa: string[];
  careerClustersEn: string[];
  quantitativeIntensity: 'LOW' | 'MEDIUM' | 'HIGH';
  labOrStudioIntensity: 'LOW' | 'MEDIUM' | 'HIGH';
  interdisciplinaryLinks: string[];
}

export interface LanguagePathwaySpec {
  code: 'en' | 'de' | 'fr' | 'fa-academic';
  titleFa: string;
  titleEn: string;
  framework: 'CEFR';
  levels: Array<{
    level: string;
    focusFa: string;
    focusEn: string;
    recommendedWeeklySplit: { reading: number; listening: number; speaking: number; writing: number };
  }>;
  officialExams: Array<{ name: string; url: string; noteFa: string; noteEn: string }>;
}

export const EDUCATION_MODULES: readonly EducationModuleSpec[] = [
  {
    number: 1,
    code: 'academic-path-selection',
    titleFa: 'انتخاب مسیر تحصیلی',
    titleEn: 'Academic Path Selection',
    descriptionFa: 'تحلیل علایق، سوابق و اهداف یادگیرنده برای پیشنهاد مسیرهای واقعی تحصیلی بدون تضمین قبولی.',
    descriptionEn: 'Analyze learner interests, background, and goals to map realistic educational pathways without guaranteed outcomes.',
    minTier: 'PLUS',
    officialVerificationRequired: false,
  },
  {
    number: 2,
    code: 'school-university-guidance',
    titleFa: 'راهنمایی مدرسه و دانشگاه',
    titleEn: 'School and University Guidance',
    descriptionFa: 'راهنمای عمومی مقاطع مدرسه، کاردانی، کارشناسی، ارشد و دکترا بر اساس منابع رسمی.',
    descriptionEn: 'General guidance across school, undergraduate, master, and doctoral stages based on official references.',
    minTier: 'PLUS',
    officialVerificationRequired: true,
  },
  {
    number: 3,
    code: 'major-field-comparison',
    titleFa: 'مقایسه رشته و گرایش',
    titleEn: 'Major and Field Comparison',
    descriptionFa: 'مقایسه ساختاریافته رشته‌ها از نظر دروس پایه، پیش‌نیازها، شدت محاسباتی/آزمایشگاهی و خوشه‌های شغلی.',
    descriptionEn: 'Structured comparison of majors across core subjects, prerequisites, quantitative/lab intensity, and career clusters.',
    minTier: 'PLUS',
    officialVerificationRequired: false,
  },
  {
    number: 4,
    code: 'university-research',
    titleFa: 'پژوهش و بررسی دانشگاه‌ها',
    titleEn: 'University Research',
    descriptionFa: 'دسترسی به پورتال‌های رسمی دانشگاه‌ها و چک‌لیست مقایسه دقیق (مقایسه پیشرفته ویژه Pro).',
    descriptionEn: 'Official university portals and structured comparison checklists (detailed comparisons on Pro).',
    minTier: 'PLUS',
    officialVerificationRequired: true,
  },
  {
    number: 5,
    code: 'scholarship-discovery',
    titleFa: 'کشف بورسیه‌های رسمی',
    titleEn: 'Scholarship Discovery',
    descriptionFa: 'معرفی پورتال‌های رسمی بورسیه بدون ساختن مبلغ، مهلت یا بورسیه جعلی (ویژه Pro).',
    descriptionEn: 'Verified official scholarship directories with zero fabricated awards or deadlines (Pro only).',
    minTier: 'PRO',
    officialVerificationRequired: true,
  },
  {
    number: 6,
    code: 'study-plan-generation',
    titleFa: 'تولید برنامه مطالعاتی',
    titleEn: 'Study Plan Generation',
    descriptionFa: 'ساخت برنامه هفتگی واقعی بر اساس دروس، ساعات در دسترس و هدف زمانی (برنامه بلندمدت چندمرحله‌ای در Pro).',
    descriptionEn: 'Real weekly schedule builder based on subjects, available hours, and target horizon (multi-phase long-term plans on Pro).',
    minTier: 'PLUS',
    officialVerificationRequired: false,
  },
  {
    number: 7,
    code: 'exam-preparation-planning',
    titleFa: 'برنامه‌ریزی آمادگی آزمون',
    titleEn: 'Exam Preparation Planning',
    descriptionFa: 'مسیر مرحله‌بندی‌شده آمادگی برای آزمون‌های کنکور، آیلتس، تافل، GRE و امتحانات دانشگاهی.',
    descriptionEn: 'Phased preparation roadmaps for IELTS, TOEFL, GRE, national exams, and university assessments.',
    minTier: 'PLUS',
    officialVerificationRequired: true,
  },
  {
    number: 8,
    code: 'language-learning-pathways',
    titleFa: 'مسیرهای یادگیری زبان',
    titleEn: 'Language Learning Pathways',
    descriptionFa: 'مسیر استاندارد CEFR برای انگلیسی، آلمانی، فرانسوی و نگارش آکادمیک فارسی همراه با لینک آزمون‌های رسمی.',
    descriptionEn: 'CEFR-structured learning pathways for English, German, French, and academic Persian with official exam portals.',
    minTier: 'PLUS',
    officialVerificationRequired: true,
  },
  {
    number: 9,
    code: 'academic-cv-preparation',
    titleFa: 'آماده‌سازی رزومه آکادمیک (CV)',
    titleEn: 'Academic CV Preparation',
    descriptionFa: 'ساختاردهی استاندارد و چک‌لیست بررسی رزومه آکادمیک بدون جعل سوابق (ویژه Pro).',
    descriptionEn: 'Structured academic CV framework and self-review checklist with zero fabricated credentials (Pro only).',
    minTier: 'PRO',
    officialVerificationRequired: false,
  },
  {
    number: 10,
    code: 'research-skills-guidance',
    titleFa: 'راهنمایی مهارت‌های پژوهش',
    titleEn: 'Research Skills Guidance',
    descriptionFa: 'اصول مرور ادبیات، ارجاع‌دهی اخلاقی و پایگاه‌های علمی باز (راهنمای پیشرفته در Pro).',
    descriptionEn: 'Literature review fundamentals, ethical citation practices, and open scholarly indexes (advanced guide on Pro).',
    minTier: 'PLUS',
    officialVerificationRequired: true,
  },
  {
    number: 11,
    code: 'study-abroad-information',
    titleFa: 'اطلاعات تحصیل در خارج',
    titleEn: 'Study Abroad Information',
    descriptionFa: 'مسیرهای رسمی تحصیل در خارج با ارجاع مستقیم به پورتال‌های دولتی و بدون ادعای صدور ویزا.',
    descriptionEn: 'Official study-abroad pathways referencing government portals only, with zero admission or visa guarantees.',
    minTier: 'PRO',
    officialVerificationRequired: true,
  },
  {
    number: 12,
    code: 'academic-document-preparation',
    titleFa: 'آماده‌سازی مدارک اپلای',
    titleEn: 'Academic Document Preparation',
    descriptionFa: 'چک‌لیست و الگوی ساختاریافته انگیزه‌نامه، طرح مطالعه و توصیه‌نامه با کنترل سخت‌گیرانه صداقت علمی (ویژه Pro).',
    descriptionEn: 'Ethical outlines, checklists, and review rubrics for SOP, study plans, and application letters with academic integrity guards (Pro only).',
    minTier: 'PRO',
    officialVerificationRequired: false,
  },
  {
    number: 13,
    code: 'learning-progress-tracking',
    titleFa: 'پیگیری پیشرفت یادگیری',
    titleEn: 'Learning Progress Tracking',
    descriptionFa: 'ثبت جلسات مطالعه واقعی و مشاهده آمار شفاف بدون امتیازدهی یا رکوردسازی جعلی.',
    descriptionEn: 'Log real study sessions and inspect transparent cumulative totals without fabricated streaks or metrics.',
    minTier: 'PLUS',
    officialVerificationRequired: false,
  },
  {
    number: 14,
    code: 'educational-goal-management',
    titleFa: 'مدیریت اهداف آموزشی',
    titleEn: 'Educational Goal Management',
    descriptionFa: 'تعریف، پیگیری درصد پیشرفت و بستن اهداف کوتاه‌مدت و بلندمدت تحصیلی.',
    descriptionEn: 'Create, track progress percentage, and manage short-term and long-term academic goals.',
    minTier: 'PLUS',
    officialVerificationRequired: false,
  },
] as const;

export const OFFICIAL_ACADEMIC_SOURCES: readonly OfficialAcademicSource[] = [
  {
    id: 'src-msrt-iran',
    titleFa: 'وزارت علوم، تحقیقات و فناوری ایران',
    titleEn: 'Ministry of Science, Research and Technology (Iran)',
    organization: 'MSRT Iran',
    region: 'IRAN',
    category: 'UNIVERSITY_PORTAL',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    url: 'https://www.msrt.ir/',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'مرجع رسمی سیاست‌ها، دانشگاه‌های مورد تأیید و اطلاعیه‌های آموزش عالی ایران.',
    noteEn: 'Official authority for accredited Iranian universities and higher-education regulations.',
  },
  {
    id: 'src-sanjesh-iran',
    titleFa: 'سازمان سنجش آموزش کشور',
    titleEn: 'National Organization for Educational Testing (Sanjesh)',
    organization: 'Sanjesh Iran',
    region: 'IRAN',
    category: 'LANGUAGE_EXAM',
    degreeLevels: ['HIGH_SCHOOL', 'BACHELOR', 'MASTER', 'PHD'],
    url: 'https://www.sanjesh.org/',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'زمان‌بندی دقیق ثبت‌نام و دفترچه‌های کنکور را فقط از سایت رسمی سنجش بررسی کنید.',
    noteEn: 'Always verify exam registration dates and official booklets directly on Sanjesh.',
  },
  {
    id: 'src-daad-germany',
    titleFa: 'پایگاه رسمی بورسیه و تحصیل آلمان (DAAD)',
    titleEn: 'DAAD — German Academic Exchange Service',
    organization: 'DAAD',
    region: 'GERMANY',
    category: 'SCHOLARSHIP',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    url: 'https://www.daad.de/en/',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'مهلت، مبلغ و شرایط بورسیه‌های DAAD را مستقیماً در پایگاه رسمی استعلام کنید.',
    noteEn: 'Verify live scholarship deadlines, amounts, and eligibility directly on the DAAD database.',
  },
  {
    id: 'src-study-germany',
    titleFa: 'پورتال رسمی تحصیل در آلمان',
    titleEn: 'Study in Germany (Official)',
    organization: 'DAAD / BMBF',
    region: 'GERMANY',
    category: 'UNIVERSITY_PORTAL',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    url: 'https://www.study-in-germany.de/en/',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'مرجع رسمی معرفی رشته‌ها، شرایط پذیرش و زندگی دانشجویی در آلمان.',
    noteEn: 'Official guide for programs, admission rules, and student life in Germany.',
  },
  {
    id: 'src-educanada',
    titleFa: 'پورتال رسمی تحصیل در کانادا (EduCanada)',
    titleEn: 'EduCanada — Official Government Study Portal',
    organization: 'Government of Canada',
    region: 'CANADA',
    category: 'IMMIGRATION_STUDY',
    degreeLevels: ['HIGH_SCHOOL', 'BACHELOR', 'MASTER', 'PHD'],
    url: 'https://www.educanada.ca/',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'برنامه‌های تحصیلی، بورسیه‌ها و لینک‌های رسمی مجوز تحصیل کانادا.',
    noteEn: 'Official Canadian government resource for programs, scholarships, and study permits.',
  },
  {
    id: 'src-campus-france',
    titleFa: 'پورتال رسمی تحصیل در فرانسه (Campus France)',
    titleEn: 'Campus France (Official)',
    organization: 'French Government',
    region: 'FRANCE',
    category: 'UNIVERSITY_PORTAL',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    url: 'https://www.campusfrance.org/en',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'مرجع رسمی فرآیند پذیرش، کاتالوگ رشته‌ها و بورسیه‌های دولت فرانسه.',
    noteEn: 'Official portal for French university programs, procedures, and government scholarships.',
  },
  {
    id: 'src-erasmus-plus',
    titleFa: 'برنامه رسمی Erasmus+ اتحادیه اروپا',
    titleEn: 'Erasmus+ EU Scholarship & Mobility Program',
    organization: 'European Commission',
    region: 'EUROPE',
    category: 'SCHOLARSHIP',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    url: 'https://erasmus-plus.ec.europa.eu/',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'کاتالوگ رسمی دوره‌های مشترک و مهلت‌های سالانه را مستقیماً در سایت اتحادیه اروپا ببینید.',
    noteEn: 'Confirm current joint-degree calls and eligibility directly on the European Commission portal.',
  },
  {
    id: 'src-chevening-uk',
    titleFa: 'برنامه رسمی بورسیه Chevening بریتانیا',
    titleEn: 'Chevening Scholarships (UK Government)',
    organization: 'UK FCDO',
    region: 'UK',
    category: 'SCHOLARSHIP',
    degreeLevels: ['MASTER'],
    url: 'https://www.chevening.org/',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'شرایط کشورها و بازه ثبت‌نام فقط از طریق وب‌سایت رسمی Chevening معتبر است.',
    noteEn: 'Country-specific eligibility and application windows must be confirmed on Chevening.org.',
  },
  {
    id: 'src-fulbright',
    titleFa: 'برنامه رسمی Fulbright',
    titleEn: 'Fulbright Foreign Student Program',
    organization: 'U.S. Department of State',
    region: 'USA',
    category: 'SCHOLARSHIP',
    degreeLevels: ['MASTER', 'PHD'],
    url: 'https://foreign.fulbrightonline.org/',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'واجدشرایط بودن کشورها و شرایط دقیق را در وب‌سایت رسمی فولبرایت بررسی کنید.',
    noteEn: 'Verify country eligibility and live deadlines directly on the official Fulbright website.',
  },
  {
    id: 'src-ielts-official',
    titleFa: 'پورتال رسمی آزمون IELTS',
    titleEn: 'IELTS Official Website',
    organization: 'British Council / IDP / Cambridge',
    region: 'GLOBAL',
    category: 'LANGUAGE_EXAM',
    degreeLevels: ['HIGH_SCHOOL', 'BACHELOR', 'MASTER', 'PHD'],
    url: 'https://www.ielts.org/',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'فرمت رسمی، هزینه‌ها و مراکز آزمون را فقط از پورتال رسمی استعلام کنید.',
    noteEn: 'Verify test format, official sample materials, fees, and centers on IELTS.org.',
  },
  {
    id: 'src-ets-toefl',
    titleFa: 'پورتال رسمی ETS TOEFL',
    titleEn: 'ETS TOEFL Official Portal',
    organization: 'ETS',
    region: 'GLOBAL',
    category: 'LANGUAGE_EXAM',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    url: 'https://www.ets.org/toefl.html',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'آخرین تغییرات ساختار آزمون و زمان‌های رسمی را از سایت ETS بررسی کنید.',
    noteEn: 'Always check ETS.org for current exam format updates and official dates.',
  },
  {
    id: 'src-openalex',
    titleFa: 'پایگاه باز پژوهش علمی OpenAlex',
    titleEn: 'OpenAlex Open Scholarly Index',
    organization: 'OurResearch',
    region: 'GLOBAL',
    category: 'RESEARCH_INDEX',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    url: 'https://openalex.org/',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'جست‌وجوی رایگان مقالات علمی و بررسی ارجاعات واقعی.',
    noteEn: 'Free, open catalog of scholarly works for transparent literature review and citation verification.',
  },
  {
    id: 'src-arxiv',
    titleFa: 'آرشیو پیش‌چاپ علمی arXiv',
    titleEn: 'arXiv Open-Access Preprints',
    organization: 'Cornell University',
    region: 'GLOBAL',
    category: 'RESEARCH_INDEX',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    url: 'https://arxiv.org/',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'منبع آزاد مقالات ریاضی، فیزیک و علوم کامپیوتر (پیش از ارجاع، وضعیت داوری همتا را بررسی کنید).',
    noteEn: 'Open preprints in CS, math, and physics (verify peer-review status before citing formally).',
  },
  {
    id: 'src-pubmed',
    titleFa: 'پایگاه علمی PubMed',
    titleEn: 'PubMed Biomedical Literature Database',
    organization: 'U.S. National Library of Medicine',
    region: 'GLOBAL',
    category: 'RESEARCH_INDEX',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    url: 'https://pubmed.ncbi.nlm.nih.gov/',
    official: true,
    lastVerified: '2026-12-21',
    mustVerifyOnOfficialPortal: true,
    admissionGuaranteed: false,
    noteFa: 'مرجع معتبر مرور ادبیات علوم پزشکی، زیست‌شناسی و سلامت.',
    noteEn: 'Authoritative index for peer-reviewed biomedical and life-science literature.',
  },
] as const;

export const MAJOR_FIELDS_CATALOG: readonly MajorFieldSpec[] = [
  {
    code: 'computer-science',
    titleFa: 'علوم کامپیوتر و مهندسی نرم‌افزار',
    titleEn: 'Computer Science & Software Engineering',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    coreSubjectsFa: ['الگوریتم و ساختمان داده', 'سیستم‌های عامل', 'پایگاه داده', 'مهندسی نرم‌افزار', 'مبانی هوش مصنوعی'],
    coreSubjectsEn: ['Algorithms & Data Structures', 'Operating Systems', 'Databases', 'Software Engineering', 'AI Foundations'],
    prerequisiteSkillsFa: ['ریاضیات گسسته', 'حل مسئله منطقی', 'برنامه‌نویسی پایه'],
    prerequisiteSkillsEn: ['Discrete Mathematics', 'Logical Problem Solving', 'Introductory Programming'],
    careerClustersFa: ['توسعه نرم‌افزار', 'مهندسی داده', 'امنیت سایبری', 'پژوهش هوش مصنوعی'],
    careerClustersEn: ['Software Development', 'Data Engineering', 'Cybersecurity', 'AI Research'],
    quantitativeIntensity: 'HIGH',
    labOrStudioIntensity: 'MEDIUM',
    interdisciplinaryLinks: ['data-science-ai', 'electrical-mechanical', 'economics-management'],
  },
  {
    code: 'data-science-ai',
    titleFa: 'علم داده و هوش مصنوعی',
    titleEn: 'Data Science & Artificial Intelligence',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    coreSubjectsFa: ['آمار و احتمال', 'جبر خطی', 'یادگیری ماشین', 'بصری‌سازی داده', 'اخلاق داده'],
    coreSubjectsEn: ['Probability & Statistics', 'Linear Algebra', 'Machine Learning', 'Data Visualization', 'Data Ethics'],
    prerequisiteSkillsFa: ['پایتون و SQL', 'حساب دیفرانسیل و انتگرال', 'تحلیل آماری'],
    prerequisiteSkillsEn: ['Python & SQL', 'Calculus', 'Statistical Reasoning'],
    careerClustersFa: ['تحلیل داده', 'مهندسی یادگیری ماشین', 'پژوهش کاربردی', 'هوش تجاری'],
    careerClustersEn: ['Data Analytics', 'ML Engineering', 'Applied Research', 'Business Intelligence'],
    quantitativeIntensity: 'HIGH',
    labOrStudioIntensity: 'MEDIUM',
    interdisciplinaryLinks: ['computer-science', 'medicine-health', 'economics-management'],
  },
  {
    code: 'electrical-mechanical',
    titleFa: 'مهندسی برق و مکانیک',
    titleEn: 'Electrical & Mechanical Engineering',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    coreSubjectsFa: ['مدارهای الکتریکی', 'ترمودینامیک', 'کنترل و سیستم‌ها', 'طراحی مهندسی', 'مواد و ساخت'],
    coreSubjectsEn: ['Circuits', 'Thermodynamics', 'Control Systems', 'Engineering Design', 'Materials & Manufacturing'],
    prerequisiteSkillsFa: ['فیزیک پایه', 'ریاضی مهندسی', 'آزمایشگاه و کارگاه'],
    prerequisiteSkillsEn: ['Foundational Physics', 'Engineering Math', 'Lab & Workshop Readiness'],
    careerClustersFa: ['رباتیک و اتوماسیون', 'انرژی و قدرت', 'الکترونیک', 'طراحی صنعتی'],
    careerClustersEn: ['Robotics & Automation', 'Energy & Power', 'Electronics', 'Industrial Design'],
    quantitativeIntensity: 'HIGH',
    labOrStudioIntensity: 'HIGH',
    interdisciplinaryLinks: ['computer-science', 'architecture-design'],
  },
  {
    code: 'medicine-health',
    titleFa: 'علوم پزشکی، داروسازی و سلامت',
    titleEn: 'Medicine, Pharmacy & Health Sciences',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    coreSubjectsFa: ['آناتومی و فیزیولوژی', 'بیوشیمی', 'اپیدمیولوژی', 'اخلاق پزشکی', 'مراقبت بالینی'],
    coreSubjectsEn: ['Anatomy & Physiology', 'Biochemistry', 'Epidemiology', 'Medical Ethics', 'Clinical Care'],
    prerequisiteSkillsFa: ['زیست‌شناسی قوی', 'شیمی پایه', 'مسئولیت‌پذیری و تاب‌آوری'],
    prerequisiteSkillsEn: ['Strong Biology', 'Chemistry Fundamentals', 'Resilience & Ethics'],
    careerClustersFa: ['مراقبت سلامت', 'پژوهش زیستی', 'بهداشت عمومی', 'فناوری سلامت'],
    careerClustersEn: ['Clinical Healthcare', 'Biomedical Research', 'Public Health', 'Health Technology'],
    quantitativeIntensity: 'MEDIUM',
    labOrStudioIntensity: 'HIGH',
    interdisciplinaryLinks: ['data-science-ai'],
  },
  {
    code: 'economics-management',
    titleFa: 'اقتصاد، مالی و مدیریت',
    titleEn: 'Economics, Finance & Management',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    coreSubjectsFa: ['اقتصاد خرد و کلان', 'اقتصادسنجی', 'حسابداری و مالی', 'استراتژی سازمانی', 'روش پژوهش'],
    coreSubjectsEn: ['Micro & Macroeconomics', 'Econometrics', 'Accounting & Finance', 'Strategy', 'Research Methods'],
    prerequisiteSkillsFa: ['استدلال کمی', 'نگارش تحلیلی', 'آمار مقدماتی'],
    prerequisiteSkillsEn: ['Quantitative Reasoning', 'Analytical Writing', 'Introductory Statistics'],
    careerClustersFa: ['تحلیل اقتصادی', 'مدیریت محصول و پروژه', 'مشاوره کسب‌وکار', 'سیاست‌گذاری عمومی'],
    careerClustersEn: ['Economic Analysis', 'Product & Project Management', 'Consulting', 'Public Policy'],
    quantitativeIntensity: 'MEDIUM',
    labOrStudioIntensity: 'LOW',
    interdisciplinaryLinks: ['data-science-ai', 'law-humanities'],
  },
  {
    code: 'law-humanities',
    titleFa: 'حقوق، علوم اجتماعی و علوم انسانی',
    titleEn: 'Law, Social Sciences & Humanities',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    coreSubjectsFa: ['استدلال حقوقی', 'جامعه‌شناسی و سیاست', 'روش تحقیق کیفی', 'اخلاق و فلسفه', 'نگارش استدلالی'],
    coreSubjectsEn: ['Legal Reasoning', 'Sociology & Politics', 'Qualitative Methods', 'Ethics & Philosophy', 'Argumentative Writing'],
    prerequisiteSkillsFa: ['مطالعه دقیق متون', 'تحلیل انتقادی', 'نگارش ساختاریافته'],
    prerequisiteSkillsEn: ['Close Reading', 'Critical Thinking', 'Structured Writing'],
    careerClustersFa: ['حقوق و تطبیق قوانین', 'پژوهش اجتماعی', 'آموزش و رسانه', 'روابط بین‌الملل'],
    careerClustersEn: ['Law & Compliance', 'Social Research', 'Education & Media', 'International Relations'],
    quantitativeIntensity: 'LOW',
    labOrStudioIntensity: 'LOW',
    interdisciplinaryLinks: ['economics-management'],
  },
  {
    code: 'architecture-design',
    titleFa: 'معماری، شهرسازی و طراحی',
    titleEn: 'Architecture, Urban Planning & Design',
    degreeLevels: ['BACHELOR', 'MASTER', 'PHD'],
    coreSubjectsFa: ['آتلیه طراحی', 'تاریخ هنر و معماری', 'پایداری و اقلیم', 'مدل‌سازی سه‌بعدی', 'ساختار و سازه'],
    coreSubjectsEn: ['Design Studio', 'Architectural History', 'Sustainability & Climate', '3D Modeling', 'Structures'],
    prerequisiteSkillsFa: ['درک فضایی و بصری', 'پورتفولیو', 'مهارت ارائه'],
    prerequisiteSkillsEn: ['Spatial & Visual Thinking', 'Portfolio Readiness', 'Presentation Skills'],
    careerClustersFa: ['معماری و طراحی داخلی', 'برنامه‌ریزی شهری', 'طراحی تجربه کاربری', 'طراحی پایدار'],
    careerClustersEn: ['Architecture & Interiors', 'Urban Planning', 'UX/Spatial Design', 'Sustainable Design'],
    quantitativeIntensity: 'MEDIUM',
    labOrStudioIntensity: 'HIGH',
    interdisciplinaryLinks: ['electrical-mechanical'],
  },
] as const;

export const LANGUAGE_PATHWAYS: readonly LanguagePathwaySpec[] = [
  {
    code: 'en',
    titleFa: 'مسیر زبان انگلیسی آکادمیک',
    titleEn: 'Academic English Pathway',
    framework: 'CEFR',
    levels: [
      {
        level: 'A1-A2',
        focusFa: 'واژگان پایه، گرامر ضروری و درک جملات روزمره',
        focusEn: 'Core vocabulary, essential grammar, and everyday comprehension',
        recommendedWeeklySplit: { reading: 25, listening: 30, speaking: 25, writing: 20 },
      },
      {
        level: 'B1-B2',
        focusFa: 'مقاله‌خوانی عمومی، پاراگراف‌نویسی آکادمیک و آمادگی اولیه IELTS/TOEFL',
        focusEn: 'Academic reading, structured paragraphs, and early IELTS/TOEFL readiness',
        recommendedWeeklySplit: { reading: 25, listening: 25, speaking: 25, writing: 25 },
      },
      {
        level: 'C1-C2',
        focusFa: 'نگارش پژوهشی، استدلال دقیق و ارائه دانشگاهی',
        focusEn: 'Research writing, nuanced argumentation, and university presentations',
        recommendedWeeklySplit: { reading: 25, listening: 20, speaking: 25, writing: 30 },
      },
    ],
    officialExams: [
      {
        name: 'IELTS',
        url: 'https://www.ielts.org/',
        noteFa: 'فرمت و شرایط رسمی را از سایت IELTS بررسی کنید.',
        noteEn: 'Check official format and requirements on IELTS.org.',
      },
      {
        name: 'TOEFL iBT',
        url: 'https://www.ets.org/toefl.html',
        noteFa: 'منابع رسمی ETS را مستقیم بررسی کنید.',
        noteEn: 'Verify official updates directly on ETS.org.',
      },
    ],
  },
  {
    code: 'de',
    titleFa: 'مسیر زبان آلمانی دانشگاهی',
    titleEn: 'Academic German Pathway',
    framework: 'CEFR',
    levels: [
      {
        level: 'A1-A2',
        focusFa: 'پایه مکالمه، ساختار جمله و واژگان روزمره',
        focusEn: 'Foundational conversation, sentence structure, and core vocabulary',
        recommendedWeeklySplit: { reading: 25, listening: 30, speaking: 25, writing: 20 },
      },
      {
        level: 'B1-B2',
        focusFa: 'درک متون تخصصی و آمادگی برای آزمون‌های دانشگاهی آلمان',
        focusEn: 'Technical texts and readiness for German university exams',
        recommendedWeeklySplit: { reading: 30, listening: 25, speaking: 20, writing: 25 },
      },
      {
        level: 'C1',
        focusFa: 'نگارش و درک دانشگاهی پیشرفته (پیش‌نیاز بسیاری از رشته‌های آلمانی‌زبان)',
        focusEn: 'Advanced academic comprehension and writing (verify exact program requirement)',
        recommendedWeeklySplit: { reading: 30, listening: 20, speaking: 20, writing: 30 },
      },
    ],
    officialExams: [
      {
        name: 'Goethe-Institut',
        url: 'https://www.goethe.de/en/spr/prf.html',
        noteFa: 'شرایط سطوح رسمی را از گوته بررسی کنید.',
        noteEn: 'Verify official CEFR exams at Goethe-Institut.',
      },
      {
        name: 'TestDaF',
        url: 'https://www.testdaf.de/en/',
        noteFa: 'آزمون رسمی پذیرش دانشگاه‌های آلمان.',
        noteEn: 'Official German academic proficiency exam.',
      },
    ],
  },
  {
    code: 'fr',
    titleFa: 'مسیر زبان فرانسوی آکادمیک',
    titleEn: 'Academic French Pathway',
    framework: 'CEFR',
    levels: [
      {
        level: 'A1-A2',
        focusFa: 'تلفظ، گرامر پایه و درک روزمره',
        focusEn: 'Pronunciation, essential grammar, and everyday comprehension',
        recommendedWeeklySplit: { reading: 20, listening: 35, speaking: 25, writing: 20 },
      },
      {
        level: 'B1-B2',
        focusFa: 'خواندن منابع علمی و نگارش منسجم جهت تحصیل در فرانسه',
        focusEn: 'Academic texts and coherent writing for French higher education',
        recommendedWeeklySplit: { reading: 25, listening: 25, speaking: 25, writing: 25 },
      },
      {
        level: 'C1',
        focusFa: 'تحلیل عمیق متون آکادمیک و دفاع استدلالی',
        focusEn: 'Deep academic text analysis and formal argumentation',
        recommendedWeeklySplit: { reading: 30, listening: 20, speaking: 20, writing: 30 },
      },
    ],
    officialExams: [
      {
        name: 'DELF / DALF',
        url: 'https://www.france-education-international.fr/en/diplome/delf-tout-public',
        noteFa: 'پورتال رسمی آزمون‌های بین‌المللی فرانسه.',
        noteEn: 'Official portal for DELF/DALF certifications.',
      },
    ],
  },
  {
    code: 'fa-academic',
    titleFa: 'نگارش و پژوهش آکادمیک فارسی',
    titleEn: 'Academic Persian Writing & Research',
    framework: 'CEFR',
    levels: [
      {
        level: 'B1-B2',
        focusFa: 'ساختار پاراگراف علمی، ویراستاری رسمی و پرهیز از محاوره‌نویسی',
        focusEn: 'Formal paragraph structure, academic register, and editing discipline',
        recommendedWeeklySplit: { reading: 30, listening: 15, speaking: 20, writing: 35 },
      },
      {
        level: 'C1',
        focusFa: 'پروپوزال‌نویسی، مرور ادبیات و ارجاع‌دهی دقیق فارسی و دوزبانه',
        focusEn: 'Proposals, literature reviews, and bilingual citation rigor',
        recommendedWeeklySplit: { reading: 30, listening: 10, speaking: 20, writing: 40 },
      },
    ],
    officialExams: [
      {
        name: 'MSRT Research Standards',
        url: 'https://www.msrt.ir/',
        noteFa: 'شیوه‌نامه‌های رسمی دانشگاه مقصد را مستقیم بررسی کنید.',
        noteEn: 'Verify your target university’s official thesis/style guidelines.',
      },
    ],
  },
] as const;

export const EDUCATION_DEPARTMENT_SPEC: AdvisoryDepartmentSpec = {
  code: EDUCATION_DEPARTMENT_CODE,
  pillar: 'AI_ADVISORY',
  minTier: 'PLUS',
  category: 'CAREER',
  titleFa: 'دپارتمان ۰۳: راهنمایی تحصیلی و دانشگاهی',
  titleEn: 'Department 03: Education & Academic Guidance',
  mottoFa: 'راهنمایی شفاف بر پایه منابع رسمی؛ بدون وعده قبولی و بدون نگارش غیراخلاقی.',
  mottoEn: 'Transparent academic guidance grounded in official sources — no admission guarantees and strict academic integrity.',
  missionFa: 'کمک به یادگیرندگان برای انتخاب مسیر تحصیلی، درک فرصت‌های دانشگاهی و بورسیه‌های رسمی، و سازمان‌دهی برنامه یادگیری و مدارک اپلای.',
  missionEn: 'Help learners choose study paths, verify official university and scholarship opportunities, and organize ethical academic development.',
  scopeFa: [
    'انتخاب مسیر تحصیلی و مقایسه رشته‌ها',
    'تولید برنامه مطالعاتی و آمادگی آزمون',
    'مسیرهای یادگیری زبان و مهارت‌های پژوهش',
    'بررسی منابع رسمی دانشگاه و بورسیه (Pro)',
    'الگو و چک‌لیست مدارک اپلای و رزومه آکادمیک (Pro)',
    'پیگیری پیشرفت یادگیری و مدیریت اهداف',
  ],
  scopeEn: [
    'Academic path selection & major comparison',
    'Study plan & exam preparation planning',
    'Language pathways & research skills',
    'Official university & scholarship portals (Pro)',
    'Ethical application document & CV frameworks (Pro)',
    'Learning progress & educational goal tracking',
  ],
  pathways: [
    { code: 'high_school', labelFa: 'مدرسه و انتخاب رشته', labelEn: 'School & Track Selection' },
    { code: 'undergraduate', labelFa: 'کارشناسی', labelEn: 'Undergraduate (Bachelor)' },
    { code: 'masters', labelFa: 'کارشناسی ارشد', labelEn: 'Graduate (Master)' },
    { code: 'phd_research', labelFa: 'دکترا و پژوهش', labelEn: 'Doctoral & Research' },
    { code: 'study_abroad', labelFa: 'تحصیل در خارج از کشور', labelEn: 'Study Abroad' },
  ],
  workflowSteps: [
    { step: 1, titleFa: 'تکمیل پروفایل تحصیلی (با حفاظت از حریم دانش‌آموز و افراد زیر ۱۸ سال)', titleEn: 'Complete learner profile with minor privacy safeguards' },
    { step: 2, titleFa: 'مقایسه رشته‌ها و انتخاب مسیر', titleEn: 'Compare majors & select academic pathway' },
    { step: 3, titleFa: 'بررسی منابع رسمی دانشگاه و بورسیه', titleEn: 'Verify official university & scholarship sources' },
    { step: 4, titleFa: 'تولید برنامه مطالعاتی و آمادگی آزمون', titleEn: 'Generate study plan & exam preparation roadmap' },
    { step: 5, titleFa: 'آماده‌سازی اخلاقی مدارک اپلای و رزومه (Pro)', titleEn: 'Prepare ethical application documents & CV (Pro)' },
    { step: 6, titleFa: 'پیگیری واقعی اهداف و جلسات مطالعه', titleEn: 'Track real educational goals & study sessions' },
  ],
  systemInstructions:
    'Provide accurate, source-grounded educational guidance in Persian or English. Never fabricate admission requirements, deadlines, tuition, or scholarships. Never guarantee admission or scholarship awards. Distinguish guidance from official academic decisions. Respect copyright and academic integrity; never write or submit dishonest academic work or fake credentials. Apply minor privacy safeguards for learners under 18.',
  intakeFields: [
    {
      key: 'level',
      labelFa: 'مقطع فعلی یا هدف',
      labelEn: 'Current or Target Level',
      type: 'select',
      required: true,
      options: [
        { value: 'high_school', labelFa: 'دبیرستان / مدرسه', labelEn: 'High school' },
        { value: 'bachelor', labelFa: 'کارشناسی', labelEn: 'Bachelor' },
        { value: 'master', labelFa: 'کارشناسی ارشد', labelEn: 'Master' },
        { value: 'phd', labelFa: 'دکترا و پژوهش', labelEn: 'PhD / Research' },
      ],
    },
    {
      key: 'ageGroup',
      labelFa: 'رده سنی (برای اعمال حفاظت افراد زیر ۱۸ سال)',
      labelEn: 'Age Group (for minor protection safeguards)',
      type: 'select',
      required: true,
      options: [
        { value: 'UNDER_18', labelFa: 'زیر ۱۸ سال (حفاظت ویژه فعال)', labelEn: 'Under 18 (minor safeguards enabled)' },
        { value: 'ADULT', labelFa: '۱۸ سال و بالاتر', labelEn: '18 or older' },
      ],
    },
    {
      key: 'notes',
      labelFa: 'اهداف، علایق یا سوال تحصیلی (بدون کد ملی، شماره پاسپورت یا اطلاعات حساس)',
      labelEn: 'Goals, interests, or academic question (no national IDs/passports)',
      type: 'textarea',
      required: false,
    },
  ],
  verifiedResources: OFFICIAL_ACADEMIC_SOURCES.slice(0, 6).map((s) => ({
    titleFa: s.titleFa,
    titleEn: s.titleEn,
    sourceName: s.organization,
    url: s.url,
    official: true,
    lastUpdated: s.lastVerified,
  })),
  distinguishesPersonAndFamily: false,
  minorSafeguard: true,
  descriptiveAnalyticsOnly: false,
  medicalDisclaimerRequired: false,
  legalReferralRequired: false,
  emergencyEscalationEnabled: false,
  limitationNoticeFa:
    'این دپارتمان راهنمایی آموزشی ارائه می‌دهد و تصمیم رسمی پذیرش یا بورسیه نیست. هیچ شرایط پذیرش یا بورسیه‌ای ساخته نمی‌شود و قبولی تضمین نمی‌گردد.',
  limitationNoticeEn:
    'Provides educational guidance only — not official academic decisions. Never fabricates admission criteria or scholarships and never guarantees admission or awards.',
  referralRuleFa:
    'پیش از ثبت‌نام یا ارسال مدارک، شرایط پذیرش، شهریه و مهلت را مستقیماً در وب‌سایت رسمی دانشگاه یا دولت تأیید کنید.',
  referralRuleEn:
    'Always confirm official admission requirements, tuition, and deadlines directly on university or government portals before applying.',
  knowledgeLastUpdated: '2026-12-21',
};
