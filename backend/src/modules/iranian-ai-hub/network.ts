import { randomUUID } from 'node:crypto';
import { AppError } from '../configuration/errors.js';
import type { AuditLogService } from '../audit-logs/service.js';
import type { DataStore } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';

export type NetworkActorType =
  | 'MODEL_CREATOR'
  | 'AI_SERVICE_PLATFORM'
  | 'API_PROVIDER_AGGREGATOR'
  | 'INFRASTRUCTURE_CLOUD_GPU'
  | 'RESEARCH_ACADEMIC_TEAM'
  | 'STARTUP_INNOVATOR'
  | 'OFFICIAL_PARTNER';

export type NetworkConnectionStatus =
  | 'LISTED'
  | 'VERIFIED_PROFILE'
  | 'API_DOCUMENTED'
  | 'AWAITING_API_ACCESS'
  | 'TECHNICALLY_CONNECTED'
  | 'LIVE_TESTED'
  | 'OFFICIAL_PARTNER';

export type NetworkRequestType =
  | 'PLATFORM_INTRODUCTION'
  | 'MODEL_OR_API_INTRODUCTION'
  | 'TECHNICAL_CONNECTION'
  | 'COMMERCIAL_PARTNERSHIP'
  | 'RESEARCH_COLLABORATION'
  | 'ACHIEVEMENT_OR_PRODUCT'
  | 'PROFILE_CORRECTION';

export type NetworkModerationStatus =
  | 'PENDING_REVIEW'
  | 'NEEDS_CLARIFICATION'
  | 'APPROVED_VERIFIED'
  | 'REJECTED';

export interface NetworkStatEntry {
  labelFa: string;
  labelEn: string;
  value: string | null; // null => render "آمار رسمی منتشر نشده است"
  metricScope: 'REGISTERED_USERS' | 'ACTIVE_USERS' | 'DOWNLOADS' | 'MODELS_COUNT' | 'STORE_RATING' | 'OTHER';
  platform: 'WEB' | 'GOOGLE_PLAY' | 'CAFE_BAZAAR' | 'MYKET' | 'HUGGING_FACE' | 'GITHUB' | 'GENERAL';
  sourceUrl: string | null;
  lastUpdated: string | null;
}

export interface NetworkStoreLink {
  platform: 'GOOGLE_PLAY' | 'CAFE_BAZAAR' | 'MYKET' | 'APP_STORE' | 'WEB_APP';
  labelFa: string;
  labelEn: string;
  url: string;
  ratingText: string | null; // Keep each store's rating strictly separate; null when unverified
  lastUpdated: string | null;
}

export interface IranianNetworkProfile {
  id: string;
  slug: string;
  providerCode: string | null; // Links to authoritative ProviderRegistry when applicable
  nameFa: string;
  nameEn: string;
  country: 'IRAN' | 'GLOBAL';
  actorType: NetworkActorType;
  serviceTypes: string[];
  connectionStatus: NetworkConnectionStatus;
  baselineConnectionStatus: NetworkConnectionStatus;
  adapterImplemented: boolean;
  runtimeConfigured: boolean;
  officialPartnerApproved: boolean;
  honorTitleFa: string | null;
  honorTitleEn: string | null;
  shortIntroFa: string;
  shortIntroEn: string;
  specialtyFa: string;
  specialtyEn: string;
  foundingInfoFa: string | null; // null when unverified
  foundingInfoEn: string | null;
  foundersVerifiedFa: string | null; // null when not officially verified
  foundersVerifiedEn: string | null;
  productsAndServices: Array<{ nameFa: string; nameEn: string; kind: string }>;
  technologiesAndModels: string[];
  innovationsFa?: string[];
  innovationsEn?: string[];
  tributeNoteFa?: string | null;
  tributeNoteEn?: string | null;
  officialWebsite: string;
  apiDocsUrl: string | null;
  apiBaseUrl: string | null;
  openSourceUrl: string | null;
  collaborationContact: string | null;
  storeLinks: NetworkStoreLink[];
  awards: string[];
  papers: string[];
  stats: NetworkStatEntry[];
  statsNoticeFa: string;
  statsNoticeEn: string;
  sourceNotesFa: string;
  sourceNotesEn: string;
  sourceUrls: string[];
  lastVerifiedAt: string;
  isPubliclyVerified: boolean;
}

export interface NetworkCollaborationRequest {
  id: string;
  submittedByUserId: string;
  requestType: NetworkRequestType;
  organizationName: string;
  contactName: string;
  contactEmailOrHandle: string;
  officialWebsite: string;
  apiDocsUrl: string | null;
  actorType: NetworkActorType;
  country: 'IRAN' | 'GLOBAL';
  summary: string;
  evidenceUrls: string[];
  requestedProfileId: string | null;
  moderationStatus: NetworkModerationStatus;
  adminReviewNote: string | null;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SolidarityCharterSection {
  id: string;
  titleFa: string;
  titleEn: string;
  mottoFa: string;
  mottoEn: string;
  bodyFa: string;
}

export interface SolidarityManifesto {
  id: string;
  titleFa: string;
  titleEn: string;
  sloganFa: string;
  sloganEn: string;
  contentFa: string;
  contentEn: string;
  sourceNoticeFa: string;
  sourceNoticeEn: string;
  charters: SolidarityCharterSection[];
  learningGuides: Array<{
    id: string;
    titleFa: string;
    titleEn: string;
    levelFa: string;
    levelEn: string;
    summaryFa: string;
    summaryEn: string;
    contentFa: string;
  }>;
  principles: Array<{ titleFa: string; titleEn: string; bodyFa: string; bodyEn: string }>;
  version: string;
  updatedAt: string;
}

export const STATS_NOT_PUBLISHED_FA = 'آمار رسمی منتشر نشده است';
export const STATS_NOT_PUBLISHED_EN = 'Official statistics not published';

const NETWORK_REQUESTS_CONFIG_KEY = 'lab_store.iranian_ai_network.requests';

export const SOLIDARITY_MANIFESTO: SolidarityManifesto = {
  id: 'aiinall-solidarity-manifesto-v1',
  titleFa: 'بیانیه همبستگی و هم‌افزایی AIinALL',
  titleEn: 'AIinALL Solidarity & Synergy Manifesto',
  sloganFa: 'هوش مصنوعی برای همه جهان و همگان',
  sloganEn: 'AIinALL | Together, We Build the Future',
  contentFa:
    'هوش مصنوعی برای همه جهان و همگان\n\n' +
    'ما باور داریم که داستان هوش مصنوعی تازه آغاز شده است.\n' +
    'اقیانوس‌های پهناور و کهکشان‌های ناشناخته‌ای پیش روی این فناوری قرار دارند. ما هنوز در نخستین فصل از کتابی هستیم که فصل‌های بی‌شمار آن در آینده نوشته خواهند شد.\n' +
    'در این جهان گسترده، برای اندیشه، خلاقیت، پژوهش، برنامه‌نویسی، تولید خدمات، کارآفرینی و فعالیت اقتصادی، تا افق‌های دوردست فرصت وجود دارد.\n' +
    'هیچ تیمی مجبور نیست برای رشد خود، مانع رشد دیگری شود. هیچ مجموعه‌ای برای درخشیدن، نیازی به خاموش‌کردن ستاره دیگری ندارد.\n' +
    'ما، اهالی این کشتی بزرگ، در اقیانوسی مشترک سفر می‌کنیم.\n' +
    'باور داریم که باید از تمام ظرفیت‌های علمی، فنی، انسانی و اقتصادی یکدیگر با دوستی، احترام، تعامل سازنده و همکاری صمیمانه بهره بگیریم.\n' +
    'اگر مردم و فعالان یک کشور در عرصه علم و فناوری موفق شوند، این موفقیت می‌تواند به پیشرفت جامعه جهانی نیز کمک کند. دانش مرز نمی‌شناسد و دستاوردهای ارزشمند، دیر یا زود می‌توانند زندگی انسان‌های بسیاری را بهبود ببخشند.\n' +
    'از همین رو، ما در AIinALL دست دوستی به سوی تمام فعالان این عرصه دراز می‌کنیم:\n' +
    'به سوی بنیان‌گذاران و کارآفرینان؛\n' +
    'به سوی برنامه‌نویسان و توسعه‌دهندگان؛\n' +
    'به سوی پژوهشگران و دانشمندان؛\n' +
    'به سوی شرکت‌های بزرگ و استارتاپ‌های نوپا؛\n' +
    'به سوی صاحبان مدل‌ها، پلتفرم‌ها و خدمات هوش مصنوعی در ایران و سراسر جهان.\n' +
    'ما دستاوردهای یکدیگر را ارج می‌نهیم، موفقیت دیگران را جشن می‌گیریم، فرصت‌های همکاری را گسترش می‌دهیم و برای ساختن آینده‌ای بهتر، از توانایی‌های یکدیگر بهره می‌گیریم.\n' +
    'ما نمی‌خواهیم جهان هوش مصنوعی را به جزیره‌های جداگانه تبدیل کنیم. می‌خواهیم پلی میان سازندگان، خدمات‌دهندگان و کاربران باشیم.\n' +
    'بیایید دست دوستی، یاری، صمیمیت و همدلی به یکدیگر بدهیم؛ برای یک هدف مشترک و بزرگ‌تر از منافع هر مجموعه به‌تنهایی:\n' +
    'هوش مصنوعی برای همه جهان و همگان.\n\n' +
    'AIinALL | Together, We Build the Future',
  contentEn:
    'We believe the story of artificial intelligence has only just begun. Vast oceans and uncharted galaxies lie ahead, with boundless opportunity for thought, creativity, research, engineering, entrepreneurship, and shared progress.\n\n' +
    'No team needs to block another’s growth to rise. No organization needs to dim another star to shine. We travel the same ocean together, honoring builders, researchers, startups, enterprises, platforms, and model creators in Iran and across the world.\n\n' +
    'AIinALL | Together, We Build the Future.',
  sourceNoticeFa: 'متن رسمی اعلام‌شده توسط مالک پلتفرم AIinALL (با اصلاح صرفاً تایپی «ر۸شد» به «رشد»).',
  sourceNoticeEn: 'Official verbatim text supplied by the AIinALL platform owner.',
  charters: [
    {
      id: 'friendship-respect-charter',
      titleFa: 'منشور دوستی، احترام و هم‌افزایی AIinALL',
      titleEn: 'AIinALL Charter of Friendship, Respect & Synergy',
      mottoFa: '«با هم می‌سازیم، با هم رشد می‌کنیم و موفقیت یکدیگر را جشن می‌گیریم.»',
      mottoEn: '“Together we build, together we grow, and we celebrate each other’s success.”',
      bodyFa:
        'ما باور داریم آینده هوش مصنوعی با تلاش یک شرکت یا یک تیم ساخته نمی‌شود؛ حاصل اندیشه، خلاقیت و کوشش هزاران انسان در سراسر جهان است.\n' +
        'AIinALL خود را عضوی از این خانواده بزرگ می‌داند.\n' +
        'ما دستاوردهای دیگران را ارج می‌نهیم، سازندگان را به نام خودشان معرفی می‌کنیم، از موفقیت همکاران خوشحال می‌شویم و برای رشد مجموعه‌های نوپا و پیشگامان این صنعت به یک اندازه احترام قائلیم.\n' +
        'ما به‌دنبال رابطه‌ای مبتنی بر اعتماد، دوستی، تعامل سازنده، همکاری فنی و فرصت‌های مشترک هستیم.\n' +
        'در AIinALL، رقابت به معنای تخریب دیگران نیست؛ پیشرفت خودمان را در کنار پیشرفت جامعه فناوری ارزشمند می‌دانیم.\n' +
        'ما می‌خواهیم از دوستان و همراهان خوش‌نام، قابل اعتماد و دوست‌داشتنی جامعه هوش مصنوعی باشیم.',
    },
    {
      id: 'service-synergy-charter',
      titleFa: 'منشور خدمت و هم‌افزایی AIinALL',
      titleEn: 'AIinALL Charter of Service & Synergy',
      mottoFa: '«هوش مصنوعی برای همه؛ فرصت برای همه؛ انتخاب با انسان.»',
      mottoEn: '“AI for everyone; opportunity for everyone; choice remains human.”',
      bodyFa:
        'AIinALL برای محدودکردن انتخاب کاربران ساخته نشده است؛ برای گسترش انتخاب‌های آن‌ها ساخته شده است.\n' +
        'ما خود را در برابر رشد دیگر فعالان صنعت هوش مصنوعی تعریف نمی‌کنیم. پلتفرم‌های ایرانی و بین‌المللی، مدل‌های مستقل، توسعه‌دهندگان، پژوهشگران و ارائه‌دهندگان خدمات را بخشی از یک اکوسیستم بزرگ‌تر می‌دانیم.\n' +
        'وظیفه ما معرفی منصفانه، تسهیل دسترسی، ایجاد امکان اتصال و کمک به انتخاب آگاهانه کاربران است.\n' +
        'ما دستاورد دیگران را پنهان نمی‌کنیم تا بزرگ‌تر دیده شویم. باور داریم اعتبار پایدار از خدمت واقعی، شفافیت و احترام به تلاش دیگران به دست می‌آید.',
    },
  ],
  learningGuides: [
    {
      id: 'guide-persian-nlp',
      titleFa: 'راهنمای جامع پردازش زبان طبیعی فارسی (NLP)',
      titleEn: 'Persian NLP Guide & Best Practices',
      levelFa: 'مقدماتی تا پیشرفته',
      levelEn: 'Beginner to Advanced',
      summaryFa: 'آشنایی با ابزارهای پاکسازی متن (هضم)، استخراج اسناد (الفبا) و مدل‌های زبانی بومی.',
      summaryEn: 'Learn about text normalization (Hazm), OCR (Alefba), and open-weight Persian LLMs.',
      contentFa:
        'پردازش زبان طبیعی فارسی نیازمند دقت در پیش‌پردازش متن، استانداردسازی حروف (مانند نیم‌فاصله‌ها و ی/ک عربی) و استفاده از ابزارهای بومی مانند هضم و ParsBERT است.\n' +
        'توسعه‌دهندگان می‌توانند با بهره‌گیری از مدل‌های متن‌باز وزن‌دار مانند دُرنا و مارال، اپلیکیشن‌های هوشمند کاملاً بومی و امن روی سرورهای داخلی پیاده‌سازی کنند.',
    },
    {
      id: 'guide-legal-ai',
      titleFa: 'کاربرد هوش مصنوعی در حقوق، قراردادها و تحلیل پرونده‌ها',
      titleEn: 'Legal AI, Contracts & Case Analysis',
      levelFa: 'حقوقی و سازمانی',
      levelEn: 'Legal & Enterprise',
      summaryFa: 'بررسی نحوه استفاده از مدل‌های زبانی در تحلیل متون حقوقی، استخراج مفاد قرارداد و جستجوی قوانین.',
      summaryEn: 'Exploring how LLMs assist in contract review, legal research, and regulatory compliance.',
      contentFa:
        'هوش مصنوعی حقوقی به وکلا، پژوهشگران و سازمان‌ها کمک می‌کند تا حجم انبوهی از قوانین، آرای دادگاه‌ها و قراردادها را در کسری از ثانیه جستجو و تحلیل کنند.\n' +
        'با بهره‌گیری از مدل‌های دقیق و امن، می‌توان ریسک‌های قراردادها را شناسایی کرد و پیش‌نویس اوراق قضایی را با بالاترین دقت تنظیم نمود.',
    },
    {
      id: 'guide-literary-academic-writing',
      titleFa: 'هوش مصنوعی در نگارش مقالات علمی، پژوهشی و متون ادبی',
      titleEn: 'AI for Academic Papers & Literary Writing',
      levelFa: 'پژوهشی و ادبی',
      levelEn: 'Academic & Literary',
      summaryFa: 'راهکارهای هوشمند برای ساختاردهی مقالات علمی، ویراستاری ادبی و تحلیل متون کهن فارسی.',
      summaryEn: 'Smart workflows for structuring academic research papers, stylistic editing, and classical Persian prose/poetry analysis.',
      contentFa:
        'در حوزه مقالات علمی و پژوهشی، هوش مصنوعی به‌عنوان دستیاری توانمند در ساختاردهی، پیشنهاد منابع، چکیده‌نویسی و رفع اشکالات نگارشی عمل می‌کند.\n' +
        'همچنین در متون ادبی، ابزارهای پردازش متن بومی می‌توانند به تحلیل ساختار بلاغی، وزن شعر، واژه‌گزینی و پاکسازی دقیق متن‌های کهن کمک شایانی نمایند.',
    },
    {
      id: 'guide-api-routing',
      titleFa: 'راهنمای اتصال به درگاه‌ها و روتینگ هوشمند',
      titleEn: 'Multi-Model API Gateway & Smart Routing',
      levelFa: 'توسعه‌دهندگان',
      levelEn: 'For Developers',
      summaryFa: 'نحوه استفاده از ساختار استاندارد OpenAI جهت اتصال به درگاه‌های ایرانی و جهانی.',
      summaryEn: 'How to use OpenAI-compatible endpoints with Iranian and international AI gateways.',
      contentFa:
        'بیشتر درگاه‌های مدرن ایرانی (مانند نابغه، گپ‌جی‌پی‌تی، اول‌آی و دیپ‌فا) و بین‌المللی از ساختار استاندارد /v1/chat/completions پشتیبانی می‌کنند.\n' +
        'با تغییر Base URL و استفاده از کلید API مجاز سمت سرور، برنامه‌های شما می‌توانند بدون قطعی و با مدیریت هزینه‌ها به پایدارترین مدل‌ها متصل شوند.',
    },
    {
      id: 'guide-rag-enterprise',
      titleFa: 'پیاده‌سازی جستجوی معنایی و RAG سازمانی',
      titleEn: 'Enterprise RAG & Document Intelligence',
      levelFa: 'سازمانی و پیشرفته',
      levelEn: 'Enterprise',
      summaryFa: 'راهکارهای اتصال اسناد داخلی سازمان به مدل‌های هوش مصنوعی با حفظ محرمانگی داده‌ها.',
      summaryEn: 'Connecting internal enterprise documents securely to LLMs using semantic search and vector stores.',
      contentFa:
        'برای پیاده‌سازی هوش مصنوعی در سازمان‌ها، استفاده از معماری RAG (تولید مبتنی بر بازیابی اطلاعات) و ابزارهای استخراج متن مانند الفبا و فهم روشان بسیار کارآمد است.\n' +
        'این روش به مدل اجازه می‌دهد بدون آموزش مجدد، به اسناد محرمانه داخلی دسترسی داشته باشد و پاسخ‌های دقیق و مستند ارائه دهد.',
    },
  ],
  principles: [
    {
      titleFa: 'احترام و هم‌افزایی',
      titleEn: 'Respect & Synergy',
      bodyFa: 'معرفی همه سازندگان و پلتفرم‌ها با لحنی حرفه‌ای، مثبت و عاری از تخریب یا رتبه‌بندی غیرمنصفانه.',
      bodyEn: 'Represent every builder and platform respectfully, without disparagement or unfair ranking.',
    },
    {
      titleFa: 'شفافیت فنی و صداقت وضعیت',
      titleEn: 'Honest Connection Status',
      bodyFa: 'تفکیک دقیق معرفی در دایرکتوری، مستندات API، اتصال فنی، تست زنده و شراکت رسمی.',
      bodyEn: 'Clear separation between listing, API docs, technical integration, live test, and official partnership.',
    },
    {
      titleFa: 'مستندسازی و پرهیز از آمار ساختگی',
      titleEn: 'Source-Backed Facts Only',
      bodyFa: 'هیچ آمار، تاریخ تأسیس، امتیاز یا لوگویی حدس زده نمی‌شود؛ در نبود منبع رسمی عبارت «آمار رسمی منتشر نشده است» درج می‌شود.',
      bodyEn: 'Zero fabricated stats, dates, or ratings; unpublished figures are explicitly marked.',
    },
    {
      titleFa: 'حاکمیت انسان و امنیت داده‌ها',
      titleEn: 'Human Control & Security',
      bodyFa: 'کلیدهای API صرفاً در سمت سرور نگهداری می‌شوند و هرگونه درخواست معرفی یا اصلاح پیش از انتشار نیازمند بررسی مدیر است.',
      bodyEn: 'API keys remain strictly server-side, and public submissions require admin moderation before listing.',
    },
  ],
  version: '1.1',
  updatedAt: '2026-12-22T00:00:00Z',
};

const STATIC_NETWORK_PROFILES: IranianNetworkProfile[] = [
  {
    id: 'net-ivira',
    slug: 'ivira',
    providerCode: null,
    nameFa: 'ویرا (IVIRA — مرکز تحقیقات هوش مصنوعی پارت)',
    nameEn: 'IVIRA (Part AI Research Center)',
    country: 'IRAN',
    actorType: 'MODEL_CREATOR',
    serviceTypes: ['TEXT_CHAT', 'IMAGE_GEN', 'VOICE_SPEECH', 'PERSIAN_NLP'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'پیشگامان نوآوری',
    honorTitleEn: 'Innovation Pioneers',
    shortIntroFa: 'پلتفرم جامع هوش مصنوعی فارسی با ابزارهای بومی صدا، متن و تصویر و دسترسی یکپارچه برای کاربران فارسی‌زبان.',
    shortIntroEn: 'Comprehensive Persian AI platform offering localized speech, text, and image tools developed by Part AI Research Center.',
    specialtyFa: 'پردازش زبان و گفتار فارسی (تبدیل گفتار به متن و متن به گفتار)، تصویرسازی و چت‌بات فارسی',
    specialtyEn: 'Persian NLP, speech-to-text, text-to-speech, image generation, and conversational assistant',
    foundingInfoFa: 'پاییز ۱۴۰۲ (آبان ۱۴۰۲ / Fall 2023) — معرفی رسمی در وب‌سایت ویرا',
    foundingInfoEn: 'Autumn 2023 (Aban 1402) — officially introduced per ivira.ai',
    foundersVerifiedFa: 'توسعه‌یافته در مرکز تحقیقات هوش مصنوعی پارت (شرکت پردازش اطلاعات مالی پارت)',
    foundersVerifiedEn: 'Developed by Part Artificial Intelligence Research Center (Part Financial Information Processing Co.)',
    productsAndServices: [
      { nameFa: 'دانیار (Daniyar)', nameEn: 'Daniyar', kind: 'Persian Conversational AI' },
      { nameFa: 'ایماژ (Imaj)', nameEn: 'Imaj', kind: 'Text-to-Image' },
      { nameFa: 'آوانگار (Avangar)', nameEn: 'Avangar', kind: 'Persian Speech-to-Text' },
      { nameFa: 'آواشو (Avasho)', nameEn: 'Avasho', kind: 'Persian Text-to-Speech' },
    ],
    technologiesAndModels: ['Persian ASR/TTS', 'Persian Conversational Models', 'Multi-Model Interface'],
    innovationsFa: [
      'ارائه مجموعه یکپارچه ابزارهای بومی گفتار فارسی (آوانگار و آواشو) متناسب با لهجه‌های فارسی',
      'ترکیب چت‌بات فارسی (دانیار) و تصویرسازی (ایماژ) در یک پلتفرم در دسترس عموم',
      'عرضه اپلیکیشن اندروید در استورهای ایرانی و بین‌المللی برای سهولت دسترسی هموطنان',
    ],
    innovationsEn: [
      'Unified suite of localized Persian speech tools (Avangar ASR & Avasho TTS)',
      'Combined Persian chat (Daniyar) and image generation (Imaj) in one accessible interface',
      'Mobile app availability across domestic and global app stores',
    ],
    tributeNoteFa: 'با سپاس از تلاش ارزشمند تیم مرکز تحقیقات هوش مصنوعی پارت در بومی‌سازی صدا، متن و تصویر برای فارسی‌زبانان.',
    tributeNoteEn: 'Honoring Part AI Research Center for advancing localized Persian speech, text, and image tools.',
    officialWebsite: 'https://ivira.ai',
    apiDocsUrl: null,
    apiBaseUrl: null,
    openSourceUrl: null,
    collaborationContact: 'https://ivira.ai',
    storeLinks: [
      {
        platform: 'CAFE_BAZAAR',
        labelFa: 'اپلیکیشن اندروید در کافه‌بازار (جستجو: ویرا / ViraGPT)',
        labelEn: 'Cafe Bazaar Android Listing (ViraGPT)',
        url: 'https://cafebazaar.ir',
        ratingText: null,
        lastUpdated: '2026-12-22',
      },
      {
        platform: 'GOOGLE_PLAY',
        labelFa: 'صفحه گوگل‌پلی (جستجو: ویرا / IVIRA)',
        labelEn: 'Google Play Store (IVIRA)',
        url: 'https://play.google.com',
        ratingText: null,
        lastUpdated: '2026-12-22',
      },
    ],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد کاربران فعال / ثبت‌نامی',
        labelEn: 'Registered / Active Users',
        value: null,
        metricScope: 'ACTIVE_USERS',
        platform: 'WEB',
        sourceUrl: 'https://ivira.ai',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه اطلاعات عمومی منتشرشده در وب‌سایت رسمی ivira.ai؛ نشانی دقیق مستندات عمومی REST API نیازمند استعلام رسمی است.',
    sourceNotesEn: 'Based on publicly listed information on ivira.ai; direct REST API base URL requires official partner inquiry.',
    sourceUrls: ['https://ivira.ai'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-partai-dorna',
    slug: 'partai-dorna',
    providerCode: null,
    nameFa: 'دُرنا (PartAI / Dorna Persian LLM)',
    nameEn: 'Dorna (PartAI Open-Weight Models)',
    country: 'IRAN',
    actorType: 'MODEL_CREATOR',
    serviceTypes: ['OPEN_WEIGHT', 'TEXT_CHAT', 'PERSIAN_NLP'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'پژوهشگران و توسعه‌دهندگان برجسته',
    honorTitleEn: 'Distinguished Builders & Researchers',
    shortIntroFa: 'خانواده مدل‌های زبانی فارسی مبتنی بر Meta Llama 3 و 3.1 که با هدف تقویت اکوسیستم متن‌باز فارسی منتشر شده‌اند.',
    shortIntroEn: 'Persian fine-tuned LLM family built on Meta Llama 3 and 3.1, published with open weights on Hugging Face.',
    specialtyFa: 'فاین‌تیون مدل‌های زبانی بزرگ فارسی و انتشار وزن‌های قابل استقرار محلی (شامل GGUF / Ollama)',
    specialtyEn: 'Persian LLM fine-tuning and self-hostable open-weight releases including GGUF',
    foundingInfoFa: 'تأسیس مرکز تحقیقات پارت: ۱۳۹۶ — انتشار متن‌باز سری درنا: ۱۴۰۳ (۲۰۲۴)',
    foundingInfoEn: 'Part AI Center founded 1396 (2017/18) — Dorna open-weight series released 1403 (2024)',
    foundersVerifiedFa: 'مرکز تحقیقات هوش مصنوعی پارت (PartAI)',
    foundersVerifiedEn: 'Part AI Research Center (PartAI)',
    productsAndServices: [
      { nameFa: 'Dorna-Llama3-8B-Instruct', nameEn: 'Dorna-Llama3-8B-Instruct', kind: 'Open-Weight LLM' },
      { nameFa: 'Dorna2-Llama3.1-8B-Instruct', nameEn: 'Dorna2-Llama3.1-8B-Instruct', kind: 'Open-Weight LLM' },
    ],
    technologiesAndModels: ['Meta Llama 3 8B', 'Meta Llama 3.1 8B', 'GGUF / Ollama'],
    innovationsFa: [
      'انتشار عمومی وزن‌های مدل زبانی فارسی برای پژوهشگران و اجرای محلی (GGUF / Ollama)',
      'ارتقای مستمر نسل‌های مدل از Llama 3 به Llama 3.1 در دسترس جامعه متن‌باز ایران و جهان',
    ],
    innovationsEn: [
      'Open-weight Persian LLM releases for researchers and local deployment (GGUF / Ollama)',
      'Continuous model iteration from Llama 3 to Llama 3.1 for the global Persian NLP community',
    ],
    tributeNoteFa: 'یکی از افتخارات متن‌باز اکوسیستم هوش مصنوعی ایران که امکان آزمایش و یادگیری بومی را برای همگان فراهم کرده است.',
    tributeNoteEn: 'A proud open-weight contribution enabling accessible local Persian AI experimentation.',
    officialWebsite: 'https://partdp.ai',
    apiDocsUrl: 'https://huggingface.co/partai/dorna-llama3-8b-instruct',
    apiBaseUrl: null,
    openSourceUrl: 'https://huggingface.co/partai',
    collaborationContact: 'https://huggingface.co/partai',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد دانلود وزن مدل (Hugging Face)',
        labelEn: 'Model Downloads (Hugging Face)',
        value: null,
        metricScope: 'DOWNLOADS',
        platform: 'HUGGING_FACE',
        sourceUrl: 'https://huggingface.co/partai',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه مخزن رسمی PartAI در Hugging Face؛ این مدل به صورت وزن متن‌باز ارائه می‌شود و API لایو در AIinALL ندارد.',
    sourceNotesEn: 'Sourced from the official PartAI Hugging Face organization; distributed as open weights, not a live routed API.',
    sourceUrls: ['https://partdp.ai', 'https://huggingface.co/partai'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-nabeghe',
    slug: 'nabeghe-api',
    providerCode: 'nabeghe',
    nameFa: 'نابغه API (Nabeghe API)',
    nameEn: 'Nabeghe API Gateway',
    country: 'IRAN',
    actorType: 'API_PROVIDER_AGGREGATOR',
    serviceTypes: ['API_GATEWAY', 'TEXT_CHAT', 'IMAGE_GEN', 'VIDEO_GEN', 'CODING'],
    connectionStatus: 'AWAITING_API_ACCESS',
    baselineConnectionStatus: 'AWAITING_API_ACCESS',
    adapterImplemented: true,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'نام‌های درخشان',
    honorTitleEn: 'Notable Ecosystem Gateways',
    shortIntroFa: 'درگاه تجمیع‌کننده و روتر API سازگار با استاندارد OpenAI با پرداخت ریالی برای دسترسی توسعه‌دهندگان به مدل‌های متعدد.',
    shortIntroEn: 'OpenAI-compatible Iranian API router offering unified Toman-billed access to multiple global AI models.',
    specialtyFa: 'واسط API واحد سازگار با OpenAI و گزارش هزینه ریالی در متادیتای پاسخ',
    specialtyEn: 'Unified OpenAI-compatible API gateway with Rial billing metadata',
    foundingInfoFa: null,
    foundingInfoEn: null,
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'درگاه API نابغه', nameEn: 'Nabeghe API Router', kind: 'API Aggregator' },
    ],
    technologiesAndModels: ['OpenAI-Compatible REST API', 'Multi-Model Routing'],
    innovationsFa: [
      'ارائه درگاه یکپارچه سازگار با OpenAI و گزارش شفاف هزینه ریالی در متادیتای پاسخ',
      'پشتیبانی از شارژ تومانی برای تسهیل توسعه پروژه‌های هوش مصنوعی در ایران',
    ],
    innovationsEn: [
      'Unified OpenAI-compatible router with transparent Rial billing metadata',
      'Local Toman billing simplifying AI API usage for Iranian builders',
    ],
    tributeNoteFa: 'با قدردانی از تلاش تیم نابغه در ساده‌سازی دسترسی ریالی توسعه‌دهندگان به مدل‌های روز دنیا.',
    tributeNoteEn: 'Appreciating Nabeghe API for streamlining Toman-billed developer access.',
    officialWebsite: 'https://nabegheapi.ir',
    apiDocsUrl: 'https://nabegheapi.ir/api-docs',
    apiBaseUrl: 'https://nabegheapi.ir/v1',
    openSourceUrl: null,
    collaborationContact: 'https://nabegheapi.ir',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد مشتریان و درخواست‌ها',
        labelEn: 'Customers / Request Volume',
        value: null,
        metricScope: 'ACTIVE_USERS',
        platform: 'WEB',
        sourceUrl: 'https://nabegheapi.ir',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'مستندات و آداپتور فنی در AIinALL پیاده‌سازی شده، اما تا زمان تنظیم کلید NABEGHE_API_KEY و اجرای تست زنده، در وضعیت انتظار دسترسی API قرار دارد.',
    sourceNotesEn: 'Technical adapter exists in AIinALL, but stays Awaiting API Access until NABEGHE_API_KEY is configured and live-tested.',
    sourceUrls: ['https://nabegheapi.ir', 'https://nabegheapi.ir/api-docs'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-gapgpt',
    slug: 'gapgpt',
    providerCode: null,
    nameFa: 'گپ‌جی‌پی‌تی (GapGPT)',
    nameEn: 'GapGPT',
    country: 'IRAN',
    actorType: 'API_PROVIDER_AGGREGATOR',
    serviceTypes: ['API_GATEWAY', 'TEXT_CHAT', 'IMAGE_GEN', 'DOC_PROCESSING'],
    connectionStatus: 'API_DOCUMENTED',
    baselineConnectionStatus: 'API_DOCUMENTED',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'نام‌های درخشان',
    honorTitleEn: 'Notable Ecosystem Platforms',
    shortIntroFa: 'پلتفرم و درگاه API ایرانی برای دسترسی یکپارچه به مدل‌های جهانی (GPT، Claude، Gemini و DeepSeek) با مستندات فارسی.',
    shortIntroEn: 'Iranian AI platform and OpenAI-compatible API aggregator offering unified access to GPT, Claude, Gemini, and DeepSeek with Persian documentation.',
    specialtyFa: 'سرویس چت فارسی و درگاه API سازگار با استاندارد OpenAI برای توسعه‌دهندگان',
    specialtyEn: 'Persian AI assistant and OpenAI-compatible developer API gateway',
    foundingInfoFa: '۱۴۰۳ (۲۰۲۴) — واحد فناور مستقر در پارک علم و فناوری دانشگاه صنعتی شریف',
    foundingInfoEn: '1403 (2024) — Tech unit hosted at Sharif University Science & Technology Park',
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'دستیار هوشمند گپ‌جی‌پی‌تی', nameEn: 'GapGPT Assistant', kind: 'Multi-Model Web & App' },
      { nameFa: 'API گپ‌جی‌پی‌تی', nameEn: 'GapGPT API', kind: 'OpenAI-Compatible Gateway' },
    ],
    technologiesAndModels: ['OpenAI-Compatible API', 'Upstream: GPT / Claude / Gemini / DeepSeek'],
    innovationsFa: [
      'ارائه دسترسی پایدار به چندین مدل پیشرفته جهانی با مستندات فارسی و بدون نیاز به پرداخت ارزی',
      'استقرار به‌عنوان واحد فناور در پارک علم و فناوری دانشگاه صنعتی شریف',
      'انتشار اپلیکیشن اندروید در کافه‌بازار و مایکت برای استفاده روزمره هموطنان',
    ],
    innovationsEn: [
      'Unified multi-model access with Persian developer documentation and local billing',
      'Hosted as a technology unit at Sharif University Science & Technology Park',
      'Android availability across Cafe Bazaar and Myket',
    ],
    tributeNoteFa: 'با احترام به تلاش تیم گپ‌جی‌پی‌تی در هموارکردن دسترسی فارسی‌زبانان و برنامه‌نویسان به ابزارهای هوشمند روز دنیا.',
    tributeNoteEn: 'Recognizing GapGPT for simplifying AI and API access for Persian-speaking users and developers.',
    officialWebsite: 'https://gapgpt.ir',
    apiDocsUrl: 'https://gapgpt.ir',
    apiBaseUrl: 'https://api.gapgpt.ir/v1',
    openSourceUrl: null,
    collaborationContact: 'https://gapgpt.ir',
    storeLinks: [
      {
        platform: 'CAFE_BAZAAR',
        labelFa: 'اپلیکیشن اندروید در کافه‌بازار (جستجو: گپ جی‌پی‌تی)',
        labelEn: 'Cafe Bazaar Listing (GapGPT)',
        url: 'https://cafebazaar.ir',
        ratingText: null,
        lastUpdated: '2026-12-22',
      },
      {
        platform: 'MYKET',
        labelFa: 'اپلیکیشن اندروید در مایکت (جستجو: گپ جی‌پی‌تی)',
        labelEn: 'Myket Listing (GapGPT)',
        url: 'https://myket.ir',
        ratingText: null,
        lastUpdated: '2026-12-22',
      },
    ],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد کاربران فعال / ثبت‌نامی',
        labelEn: 'Registered / Active Users',
        value: null,
        metricScope: 'ACTIVE_USERS',
        platform: 'WEB',
        sourceUrl: 'https://gapgpt.ir',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'تفکیک شفاف: گپ‌جی‌پی‌تی یک پلتفرم خدماتی و تجمیع‌کننده API است (نه سازنده مدل پایه داخلی). مستندات رسمی بررسی شده و اتصال فنی در AIinALL هنوز انجام نشده است.',
    sourceNotesEn: 'Clear classification: multi-model service & API aggregator (not a domestic foundation model creator). API documented; not connected in AIinALL.',
    sourceUrls: ['https://gapgpt.ir'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-avalai',
    slug: 'avalai',
    providerCode: null,
    nameFa: 'اول‌آی (AvalAI)',
    nameEn: 'AvalAI',
    country: 'IRAN',
    actorType: 'API_PROVIDER_AGGREGATOR',
    serviceTypes: ['API_GATEWAY', 'TEXT_CHAT', 'VOICE_SPEECH', 'DOC_PROCESSING'],
    connectionStatus: 'API_DOCUMENTED',
    baselineConnectionStatus: 'API_DOCUMENTED',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'نام‌های درخشان',
    honorTitleEn: 'Notable Ecosystem Gateways',
    shortIntroFa: 'درگاه تجمیع‌کننده APIهای هوش مصنوعی سازگار با ساختار OpenAI برای متن، صوت، فایل و استنتاج.',
    shortIntroEn: 'OpenAI-compatible AI API aggregator providing unified endpoints for chat, responses, files, audio, and usage reporting.',
    specialtyFa: 'مستندات جامع REST و پشتیبانی از مسیرهای استاندارد /v1/chat/completions، /v1/responses، /v1/files و /v1/audio/*',
    specialtyEn: 'Comprehensive OpenAI-compatible endpoints including chat, responses, files, audio, and billing metadata',
    foundingInfoFa: 'تیرماه ۱۴۰۲ (Summer 2023) — شرکت فراست پرداز اول',
    foundingInfoEn: 'Tir 1402 (Summer 2023) — Farasat Pardaz Aval Co.',
    foundersVerifiedFa: 'شرکت فراست پرداز اول',
    foundersVerifiedEn: 'Farasat Pardaz Aval Co.',
    productsAndServices: [
      { nameFa: 'AvalAI API Gateway', nameEn: 'AvalAI API Gateway', kind: 'API Aggregator' },
    ],
    technologiesAndModels: ['OpenAI-Compatible API', 'Audio / Speech Endpoints', 'File Management API'],
    innovationsFa: [
      'ارائه مستندات دقیق و استاندارد برای مسیرهای چت، پاسخ، فایل و صوت سازگار با OpenAI',
      'تسهیل گزارش‌گیری مصرف، موجودی و مدیریت حساب برای توسعه‌دهندگان و استارتاپ‌ها',
    ],
    innovationsEn: [
      'Comprehensive OpenAI-compatible docs covering chat, responses, files, and audio endpoints',
      'Transparent usage and billing endpoints for developers and startups',
    ],
    tributeNoteFa: 'با قدردانی از استانداردسازی فنی و مستندسازی شفاف تیم اول‌آی برای جامعه توسعه‌دهندگان ایران.',
    tributeNoteEn: 'Appreciating AvalAI’s engineering discipline and transparent developer documentation.',
    officialWebsite: 'https://avalai.ir',
    apiDocsUrl: 'https://avalai.ir',
    apiBaseUrl: 'https://api.avalai.ir/v1',
    openSourceUrl: null,
    collaborationContact: 'https://avalai.ir',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد کاربران و حجم مصرف',
        labelEn: 'Users / API Volume',
        value: null,
        metricScope: 'ACTIVE_USERS',
        platform: 'WEB',
        sourceUrl: 'https://avalai.ir',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه مستندات عمومی AvalAI. آدرس پایه api.avalai.ir/v1 مستندسازی شده اما اتصال فنی یا کلید API در AIinALL ثبت نشده است.',
    sourceNotesEn: 'Verified from public AvalAI docs (api.avalai.ir/v1). Not yet connected or live-tested in AIinALL.',
    sourceUrls: ['https://avalai.ir'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-deepfa',
    slug: 'deepfa',
    providerCode: null,
    nameFa: 'دیپ‌فا (DeepFA)',
    nameEn: 'DeepFA',
    country: 'IRAN',
    actorType: 'API_PROVIDER_AGGREGATOR',
    serviceTypes: ['API_GATEWAY', 'TEXT_CHAT', 'IMAGE_GEN', 'VIDEO_GEN', 'VOICE_SPEECH'],
    connectionStatus: 'API_DOCUMENTED',
    baselineConnectionStatus: 'API_DOCUMENTED',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'ستاره‌های نوظهور',
    honorTitleEn: 'Rising Innovators',
    shortIntroFa: 'پلتفرم و درگاه API هوش مصنوعی با تعرفه ریالی، مستندات OpenAPI و افزونه رسمی وردپرس/ووکامرس.',
    shortIntroEn: 'Multi-model AI platform and OpenAI-compatible Rial-billed API with OpenAPI docs and WordPress/WooCommerce plugin.',
    specialtyFa: 'دسترسی یکپارچه به مدل‌های متنی و چندرسانه‌ای و ادغام ساده با وب‌سایت‌ها و وردپرس',
    specialtyEn: 'Unified text/media API endpoints and turnkey WordPress/WooCommerce integration',
    foundingInfoFa: 'فروردین ۱۴۰۳ (March/April 2024)',
    foundingInfoEn: 'Farvardin 1403 (March/April 2024)',
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'API چندمدلی دیپ‌فا', nameEn: 'DeepFA Multi-Model API', kind: 'API Aggregator' },
      { nameFa: 'افزونه وردپرس و ووکامرس', nameEn: 'WordPress/WooCommerce Plugin', kind: 'Plugin Integration' },
    ],
    technologiesAndModels: ['OpenAI-Compatible REST API', 'OpenAPI Specification', 'WordPress Plugin'],
    innovationsFa: [
      'انتشار مستندات استاندارد OpenAPI و سازگاری با ابزارهای عمومی توسعه‌دهندگان',
      'ارائه افزونه رسمی وردپرس و ووکامرس برای اتصال سریع فروشگاه‌ها و سایت‌های فارسی به هوش مصنوعی',
    ],
    innovationsEn: [
      'Published OpenAPI specifications and OpenAI-compatible REST endpoints',
      'Shipped an official WordPress/WooCommerce plugin for Persian site owners',
    ],
    tributeNoteFa: 'با احترام به خلاقیت تیم دیپ‌فا در پیونددادن هوش مصنوعی با کسب‌وکارهای آنلاین و وردپرسی ایران.',
    tributeNoteEn: 'Honoring DeepFA for bringing practical AI integrations to Persian online businesses.',
    officialWebsite: 'https://deepfa.ir',
    apiDocsUrl: 'https://deepfa.ir/docs-fa?api-docs-fa.json',
    apiBaseUrl: 'https://deepfa.ir/api/v1',
    openSourceUrl: null,
    collaborationContact: 'https://deepfa.ir',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد مشتریان و نصب فعال',
        labelEn: 'Customers / Active Installs',
        value: null,
        metricScope: 'ACTIVE_USERS',
        platform: 'WEB',
        sourceUrl: 'https://deepfa.ir',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه مستندات عمومی deepfa.ir و مخزن رسمی WordPress.org. هنوز اتصال فنی یا تست زنده در AIinALL انجام نشده است.',
    sourceNotesEn: 'Verified from public deepfa.ir OpenAPI docs and WordPress.org listing; not connected inside AIinALL.',
    sourceUrls: ['https://deepfa.ir', 'https://deepfa.ir/docs-fa?api-docs-fa.json'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-liara-ai',
    slug: 'liara-ai',
    providerCode: null,
    nameFa: 'لیارا (Liara Cloud & AI API)',
    nameEn: 'Liara Cloud & AI API',
    country: 'IRAN',
    actorType: 'INFRASTRUCTURE_CLOUD_GPU',
    serviceTypes: ['INFRASTRUCTURE', 'API_GATEWAY', 'TEXT_CHAT'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'نام‌های درخشان',
    honorTitleEn: 'Notable Cloud Infrastructure',
    shortIntroFa: 'ارائه‌دهنده زیرساخت ابری ایرانی (PaaS/IaaS و فضای ذخیره‌سازی) با سرویس متمرکز AI API برای تیم‌های توسعه.',
    shortIntroEn: 'Leading Iranian cloud platform (PaaS, IaaS, Object Storage) offering centralized AI API access and usage monitoring for teams.',
    specialtyFa: 'میزبانی سرویس‌های نرم‌افزاری، پایش مصرف توکن و مدیریت کلیدهای تیمی هوش مصنوعی',
    specialtyEn: 'Cloud hosting, object storage, team API key governance, and token/latency monitoring',
    foundingInfoFa: 'پاییز ۱۳۹۷ (Autumn 2018)',
    foundingInfoEn: 'Autumn 2018 (1397)',
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'سرویس AI API لیارا', nameEn: 'Liara AI API', kind: 'Managed LLM API' },
      { nameFa: 'پلتفرم ابری PaaS و ذخیره‌سازی', nameEn: 'Cloud PaaS & Object Storage', kind: 'Cloud Infrastructure' },
    ],
    technologiesAndModels: ['Managed Open-Source & Global LLM Access', 'S3-Compatible Object Storage'],
    innovationsFa: [
      'بیش از هشت سال تجربه در توسعه زیرساخت ابری بومی (PaaS، IaaS و فضای ذخیره‌سازی)',
      'افزودن سرویس متمرکز AI API با پایش مصرف توکن، زمان پاسخ و مدیریت تیمی',
    ],
    innovationsEn: [
      'Over 8 years building Iranian cloud PaaS, IaaS, and object storage infrastructure',
      'Centralized AI API gateway with latency, token usage, and team governance tools',
    ],
    tributeNoteFa: 'یکی از ستون‌های خوش‌نام زیرساخت ابری کشور که کار استارتاپ‌ها و برنامه‌نویسان ایرانی را ساده‌تر کرده است.',
    tributeNoteEn: 'A respected pillar of Iran’s cloud ecosystem simplifying deployment for thousands of developers.',
    officialWebsite: 'https://liara.ir',
    apiDocsUrl: null,
    apiBaseUrl: null,
    openSourceUrl: null,
    collaborationContact: 'https://liara.ir',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد تیم‌ها و پروژه‌های فعال',
        labelEn: 'Active Teams / Projects',
        value: null,
        metricScope: 'ACTIVE_USERS',
        platform: 'WEB',
        sourceUrl: 'https://liara.ir',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه صفحات رسمی liara.ir؛ نشانی دقیق Base URL عمومی سرویس AI API نیازمند استعلام حساب رسمی است.',
    sourceNotesEn: 'Verified from liara.ir public product pages; exact AI API base URL requires account documentation.',
    sourceUrls: ['https://liara.ir'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-hooshang',
    slug: 'hooshang-ai',
    providerCode: null,
    nameFa: 'هوشنگ (Hooshang)',
    nameEn: 'Hooshang AI',
    country: 'IRAN',
    actorType: 'AI_SERVICE_PLATFORM',
    serviceTypes: ['TEXT_CHAT', 'IMAGE_GEN', 'DOC_PROCESSING'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'ستاره‌های نوظهور',
    honorTitleEn: 'Rising Platforms',
    shortIntroFa: 'دستیار و پلتفرم هوش مصنوعی فارسی با قابلیت گفت‌وگو، تولید محتوا و تصویر، تحلیل فایل و پژوهش عمیق.',
    shortIntroEn: 'Persian AI assistant platform featuring smart chat, text/image generation, file analysis, and deep research workflows.',
    specialtyFa: 'تجربه کاربری فارسی برای چت، تحلیل اسناد و خلق محتوای چندرسانه‌ای',
    specialtyEn: 'Persian-first conversational assistant, file comprehension, and multimodal creation',
    foundingInfoFa: '۱۴۰۰ (۲۰۲۱–۲۰۲۲) — بر پایه سوابق رسمی سازمانی',
    foundingInfoEn: '1400 (2021–2022) — per public company profile',
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'دستیار هوشنگ', nameEn: 'Hooshang Assistant', kind: 'Web & Mobile AI Platform' },
    ],
    technologiesAndModels: ['Persian Assistant Workflows', 'Document & Image Tools'],
    innovationsFa: [
      'طراحی تجربه کاربری فارسی برای چت، تحلیل فایل و پژوهش عمیق',
      'ارائه دسترسی موبایل از طریق کافه‌بازار در کنار نسخه وب',
    ],
    innovationsEn: [
      'Persian-first conversational assistant with file analysis and deep research workflows',
      'Web and Android app access via Cafe Bazaar',
    ],
    tributeNoteFa: 'با احترام به تلاش تیم هوشنگ در توسعه دستیار فارسی و تولید محتوای هوشمند برای کاربران ایران.',
    tributeNoteEn: 'Honoring Hooshang’s efforts in Persian AI assistance and multimodal workflows.',
    officialWebsite: 'https://hooshang.ai',
    apiDocsUrl: null,
    apiBaseUrl: null,
    openSourceUrl: null,
    collaborationContact: 'https://hooshang.ai',
    storeLinks: [
      {
        platform: 'CAFE_BAZAAR',
        labelFa: 'اپلیکیشن اندروید (کافه‌بازار)',
        labelEn: 'Android App (Cafe Bazaar)',
        url: 'https://cafebazaar.ir',
        ratingText: null,
        lastUpdated: '2026-12-22',
      },
    ],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد کاربران فعال / نصب',
        labelEn: 'Active Users / Installs',
        value: null,
        metricScope: 'ACTIVE_USERS',
        platform: 'WEB',
        sourceUrl: 'https://hooshang.ai',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه وب‌سایت رسمی hooshang.ai. مستندات API عمومی تأیید نشده و اتصال مستقیم داخل AIinALL ندارد.',
    sourceNotesEn: 'Verified from hooshang.ai; no public developer API documentation verified or integrated.',
    sourceUrls: ['https://hooshang.ai'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-kokabtak',
    slug: 'kokabtak',
    providerCode: null,
    nameFa: 'کوکب‌تک (KokabTak)',
    nameEn: 'KokabTak',
    country: 'IRAN',
    actorType: 'STARTUP_INNOVATOR',
    serviceTypes: ['OPEN_WEIGHT', 'PERSIAN_NLP'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'سازندگان آینده',
    honorTitleEn: 'Builders of Tomorrow',
    shortIntroFa: 'تیم توسعه‌دهنده و سازمان فعال در Hugging Face با تمرکز بر مدل‌های بومی (سری kokb1) و ابزارهای تعاملی فارسی.',
    shortIntroEn: 'Iranian AI builder team on Hugging Face publishing native models (kokb1 series) and interactive Spaces.',
    specialtyFa: 'مدل‌های بومی، ابزارهای آزمایشی و فضاهای تعاملی منتشرشده در جامعه متن‌باز',
    specialtyEn: 'Native experimental models, community tools, and Hugging Face Spaces',
    foundingInfoFa: null,
    foundingInfoEn: null,
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'سری مدل‌های kokb1', nameEn: 'kokb1 Model Series', kind: 'Community Open Models' },
    ],
    technologiesAndModels: ['Hugging Face Spaces', 'Persian NLP Experiments'],
    innovationsFa: [
      'انتشار فعال مدل‌های بومی سری kokb1 و دموهای تعاملی روی Hugging Face',
      'مشارکت ارزشمند و پویا در زیست‌بوم متن‌باز فارسی',
    ],
    innovationsEn: [
      'Active publication of native kokb1 series models and interactive Hugging Face Spaces',
      'Vibrant community contribution to open-source Persian AI',
    ],
    tributeNoteFa: 'با آرزوی درخشش بیشتر برای سازندگان جوان و پرتلاش کوکب‌تک در دنیای متن‌باز.',
    tributeNoteEn: 'Celebrating KokabTak’s open-source creativity and Persian AI experiments.',
    officialWebsite: 'https://huggingface.co/kokabtak',
    apiDocsUrl: null,
    apiBaseUrl: null,
    openSourceUrl: 'https://huggingface.co/kokabtak',
    collaborationContact: 'https://huggingface.co/kokabtak',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد دانلودها / دنبال‌کنندگان',
        labelEn: 'Downloads / Followers',
        value: null,
        metricScope: 'DOWNLOADS',
        platform: 'HUGGING_FACE',
        sourceUrl: 'https://huggingface.co/kokabtak',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه صفحه عمومی سازمان در Hugging Face. معرفی در این شبکه به‌معنای اتصال API نیست.',
    sourceNotesEn: 'Verified from public Hugging Face organization page; showcase only, no connected API.',
    sourceUrls: ['https://huggingface.co/kokabtak'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-maral',
    slug: 'maral-gpt',
    providerCode: null,
    nameFa: 'مارال (MaralGPT / MaralNN)',
    nameEn: 'MaralGPT (Open-Source Persian LLM)',
    country: 'IRAN',
    actorType: 'RESEARCH_ACADEMIC_TEAM',
    serviceTypes: ['OPEN_WEIGHT', 'TEXT_CHAT', 'PERSIAN_NLP'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'پیشگامان نوآوری',
    honorTitleEn: 'Open-Source Pioneers',
    shortIntroFa: 'یکی از نخستین پروژه‌های جامعه‌محور و متن‌باز فارسی بر پایه معماری Mistral-7B و دیتاست‌های دستوری فارسی.',
    shortIntroEn: 'Pioneer community open-weight Persian LLM initiative fine-tuned from Mistral-7B on Persian instruction datasets.',
    specialtyFa: 'تحقیق و توسعه مدل‌های متن‌باز مکالمه فارسی برای اجرا و آزمایش آزاد',
    specialtyEn: 'Community-driven open-weight Persian instruction-tuned models',
    foundingInfoFa: 'دی ۱۴۰۲ (دسامبر ۲۰۲۳ / ژانویه ۲۰۲۴)',
    foundingInfoEn: 'Dey 1402 (Dec 2023 / Jan 2024)',
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'Maral-7B-alpha', nameEn: 'Maral-7B-alpha', kind: 'Open-Weight LLM' },
    ],
    technologiesAndModels: ['Mistral-7B', 'Alpaca-Persian', 'Apache-2.0'],
    innovationsFa: [
      'یکی از نخستین حرکت‌های پیشگام جامعه‌محور برای ساخت مدل زبانی دوزبانه فارسی-انگلیسی متن‌باز',
      'انتشار آزاد وزن‌ها تحت مجوز Apache-2.0 برای آموزش و پژوهش آزاد',
    ],
    innovationsEn: [
      'One of the earliest community-driven bilingual Persian-English open-weight LLMs',
      'Freely published under Apache-2.0 for open research and experimentation',
    ],
    tributeNoteFa: 'ادای احترام به پیشگامان جامعه متن‌باز فارسی که مسیر مدل‌سازی آزاد را برای نسل بعد گشودند.',
    tributeNoteEn: 'Celebrating community pioneers who opened the road for open-source Persian LLMs.',
    officialWebsite: 'https://huggingface.co/MaralNN',
    apiDocsUrl: 'https://huggingface.co/MaralNN/maral-7b-alpha',
    apiBaseUrl: null,
    openSourceUrl: 'https://huggingface.co/MaralNN/maral-7b-alpha',
    collaborationContact: 'https://huggingface.co/MaralNN',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد دانلود مدل (Hugging Face)',
        labelEn: 'Model Downloads (Hugging Face)',
        value: null,
        metricScope: 'DOWNLOADS',
        platform: 'HUGGING_FACE',
        sourceUrl: 'https://huggingface.co/MaralNN',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه مخزن عمومی Hugging Face. به صورت وزن متن‌باز منتشر شده و API میزبانی‌شده در AIinALL ندارد.',
    sourceNotesEn: 'Verified from public Hugging Face repository; distributed as open weights only.',
    sourceUrls: ['https://huggingface.co/MaralNN', 'https://huggingface.co/MaralNN/maral-7b-alpha'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-roshan',
    slug: 'roshan-ai',
    providerCode: null,
    nameFa: 'روشان (راهکار پردازش ژرف)',
    nameEn: 'Roshan AI (Rahkar Pardazesh Zharf)',
    country: 'IRAN',
    actorType: 'MODEL_CREATOR',
    serviceTypes: ['PERSIAN_NLP', 'DOC_PROCESSING', 'VOICE_SPEECH'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'پیشگامان نوآوری',
    honorTitleEn: 'Persian NLP Pioneers',
    shortIntroFa: 'شرکت دانش‌بنیان پیشگام در پردازش زبان طبیعی، اسناد و گفتار فارسی با محصولات شاخص الفبا، هضم، فهم و حرف.',
    shortIntroEn: 'Knowledge-based Iranian AI pioneer specializing in Persian OCR, NLP normalization, document intelligence, and speech recognition.',
    specialtyFa: 'تبدیل تصویر اسناد فارسی به متن (الفبا)، پاکسازی متن فارسی (هضم)، گفت‌وگو با اسناد (فهم) و گفتار به متن (حرف)',
    specialtyEn: 'Persian OCR (Alefba), text normalization (Hazm), document LLM (Fahm), and ASR (Harf)',
    foundingInfoFa: '۱۳۹۵ (۲۰۱۶–۲۰۱۷) — شرکت دانش‌بنیان راهکار پردازش ژرف',
    foundingInfoEn: '1395 (2016–2017) — Rahkar Pardazesh Zharf',
    foundersVerifiedFa: 'شرکت راهکار پردازش ژرف (روشان)',
    foundersVerifiedEn: 'Rahkar Pardazesh Zharf (Roshan)',
    productsAndServices: [
      { nameFa: 'الفبا (Alefba)', nameEn: 'Alefba', kind: 'Persian OCR' },
      { nameFa: 'هضم (Hazm)', nameEn: 'Hazm', kind: 'Persian Text Normalization' },
      { nameFa: 'فهم (Fahm)', nameEn: 'Fahm', kind: 'Document Intelligence & LLM' },
      { nameFa: 'حرف (Harf)', nameEn: 'Harf', kind: 'Persian Speech-to-Text' },
    ],
    technologiesAndModels: ['Persian OCR', 'Persian NLP Pipeline', 'Document Q&A', 'Persian ASR'],
    innovationsFa: [
      'بیش از یک دهه تلاش علمی و محصولی در ابزارهای بنیادین پردازش متن و اسناد فارسی',
      'معرفی اکوسیستم یکپارچه الفبا، هضم، فهم و حرف برای سازمان‌ها و پژوهشگران',
    ],
    innovationsEn: [
      'Nearly a decade of foundational R&D in Persian text and document intelligence',
      'Cohesive suite of Alefba, Hazm, Fahm, and Harf powering enterprise workflows',
    ],
    tributeNoteFa: 'با افتخار به سال‌ها کوشش علمی و محصولی روشان در خدمت به زبان و ادبیات فارسی در دنیای دیجیتال.',
    tributeNoteEn: 'Honoring Roshan’s years of foundational engineering for the Persian language.',
    officialWebsite: 'https://roshan-ai.ir',
    apiDocsUrl: 'https://roshan-ai.ir',
    apiBaseUrl: null,
    openSourceUrl: null,
    collaborationContact: 'https://roshan-ai.ir',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد کاربران و اسناد پردازش‌شده',
        labelEn: 'Users / Processed Documents',
        value: null,
        metricScope: 'ACTIVE_USERS',
        platform: 'WEB',
        sourceUrl: 'https://roshan-ai.ir',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه وب‌سایت رسمی roshan-ai.ir؛ معرفی رسمی در شبکه و فاقد اتصال API لایو در AIinALL.',
    sourceNotesEn: 'Verified from official roshan-ai.ir website; showcase only without live API wiring.',
    sourceUrls: ['https://roshan-ai.ir'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-zigap',
    slug: 'zigap',
    providerCode: null,
    nameFa: 'زیگپ (ZiGap)',
    nameEn: 'ZiGap Persian AI Assistant',
    country: 'IRAN',
    actorType: 'AI_SERVICE_PLATFORM',
    serviceTypes: ['TEXT_CHAT', 'IMAGE_GEN', 'VOICE_SPEECH', 'PERSIAN_NLP'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'نام‌های درخشان',
    honorTitleEn: 'Bright Persian AI Platforms',
    shortIntroFa: 'یکی از نخستین دستیارهای هوش مصنوعی فارسی با گفت‌وگوی متنی و صوتی، تصویرسازی، آموزش، مجله هوش مصنوعی و راهکار سازمانی.',
    shortIntroEn: 'One of Iran’s earliest generative Persian AI assistants featuring text/voice chat, image creation, learning tools, AI magazine, and enterprise services.',
    specialtyFa: 'دسترسی آسان کاربران فارسی‌زبان به ابزارهای مولد، آموزش، ترجمه و تولید محتوای خلاقانه',
    specialtyEn: 'Accessible Persian conversational AI, voice interaction, image generation, and educational tools',
    foundingInfoFa: 'اوایل ۱۴۰۲ (بهار ۲۰۲۳)',
    foundingInfoEn: 'Early 1402 (Spring 2023)',
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'دستیار وب و اندروید زیگپ', nameEn: 'ZiGap Web & Android App', kind: 'AI Assistant' },
      { nameFa: 'زیگپ سازمانی', nameEn: 'ZiGap Enterprise', kind: 'Enterprise AI' },
      { nameFa: 'مجله هوش مصنوعی زیگپ', nameEn: 'ZiGap AI Magazine', kind: 'Education & News' },
    ],
    technologiesAndModels: ['Multi-Model Conversational AI', 'Voice Chat', 'Text-to-Image'],
    innovationsFa: [
      'آغاز به کار از نخستین ماه‌های موج جهانی هوش مصنوعی مولد در بهار ۱۴۰۲',
      'معرفی پروژه خلاقانه نخستین آلبوم موسیقی هوش مصنوعی فارسی',
      'ارائه مجله آموزشی هوش مصنوعی و راهکارهای تخصصی سازمانی برای هموطنان',
    ],
    innovationsEn: [
      'Launched during the first wave of generative AI in Spring 2023',
      'Introduced a pioneering Persian AI music album initiative',
      'Built an educational Persian AI magazine and enterprise offerings',
    ],
    tributeNoteFa: 'با سپاس از نقش مؤثر زیگپ در آشنایی میلیون‌ها فارسی‌زبان با دنیای شگفت‌انگیز هوش مصنوعی مولد.',
    tributeNoteEn: 'Thanking ZiGap for helping introduce generative AI to Persian-speaking communities.',
    officialWebsite: 'https://zigap.ir',
    apiDocsUrl: null,
    apiBaseUrl: null,
    openSourceUrl: null,
    collaborationContact: 'https://zigap.ir',
    storeLinks: [
      {
        platform: 'CAFE_BAZAAR',
        labelFa: 'اپلیکیشن اندروید (کافه‌بازار / وب‌سایت رسمی)',
        labelEn: 'Android App (Cafe Bazaar / Official Site)',
        url: 'https://zigap.ir',
        ratingText: null,
        lastUpdated: '2026-12-22',
      },
    ],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد کاربران فعال / نصب اپلیکیشن',
        labelEn: 'Active Users / App Installs',
        value: null,
        metricScope: 'ACTIVE_USERS',
        platform: 'WEB',
        sourceUrl: 'https://zigap.ir',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه وب‌سایت رسمی zigap.ir؛ پل دسترسی مستقیم به وب‌سایت رسمی فعال است و اتصال API لایو در AIinALL ثبت نشده است.',
    sourceNotesEn: 'Verified from zigap.ir; direct official web bridge only without live API wiring.',
    sourceUrls: ['https://zigap.ir'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-arvancloud-ai',
    slug: 'arvancloud-ai',
    providerCode: null,
    nameFa: 'ابر آروان (سرور GPU و AIaaS)',
    nameEn: 'ArvanCloud (GPU Servers & AIaaS)',
    country: 'IRAN',
    actorType: 'INFRASTRUCTURE_CLOUD_GPU',
    serviceTypes: ['INFRASTRUCTURE', 'API_GATEWAY'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'افتخارآفرینان فناوری',
    honorTitleEn: 'Technology Pillars',
    shortIntroFa: 'زیرساخت ابری ایرانی ارائه‌دهنده سرورهای گرافیکی (GPU) و پلتفرم هوش مصنوعی به‌عنوان سرویس (AIaaS و RAG).',
    shortIntroEn: 'Iranian cloud leader delivering GPU compute servers (RTX 4060 / NVIDIA A30) and enterprise AIaaS/RAG platforms.',
    specialtyFa: 'پردازش ابری سنگین GPU، میزبانی مدل‌های زبانی و زیرساخت RAG سازمانی داخل کشور',
    specialtyEn: 'Pay-as-you-go GPU compute, LLM hosting infrastructure, and enterprise RAG',
    foundingInfoFa: 'تیم اولیه ۱۳۹۳ — ثبت رسمی دی‌ماه ۱۳۹۴ (۲۰۱۵–۲۰۱۶)',
    foundingInfoEn: 'Team formed 1393 (2014) — officially registered Dey 1394 (2015–2016)',
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'سرورهای ابری GPU', nameEn: 'Cloud GPU Servers', kind: 'Compute Infrastructure' },
      { nameFa: 'سرویس هوش مصنوعی AIaaS', nameEn: 'AIaaS & RAG Platform', kind: 'Enterprise AI Platform' },
    ],
    technologiesAndModels: ['NVIDIA A30 / RTX 4060', 'Pay-as-you-go GPU', 'Enterprise RAG'],
    innovationsFa: [
      'فراهم‌سازی سرورهای GPU داخلی با پرداخت بر اساس مصرف برای استارتاپ‌ها و پژوهشگران',
      'توسعه پلتفرم AIaaS و RAG برای استقرار امن راهکارهای هوش مصنوعی در سازمان‌های ایرانی',
    ],
    innovationsEn: [
      'Domestic pay-as-you-go GPU servers enabling local AI training and inference',
      'Enterprise AIaaS and RAG platform for domestic organizations',
    ],
    tributeNoteFa: 'با قدردانی از نقش بزرگ ابر آروان در ساخت زیرساخت ابری و پردازشی مورد نیاز زیست‌بوم هوش مصنوعی ایران.',
    tributeNoteEn: 'Honoring ArvanCloud’s foundational role in Iran’s cloud and GPU ecosystem.',
    officialWebsite: 'https://arvancloud.ir',
    apiDocsUrl: null,
    apiBaseUrl: null,
    openSourceUrl: null,
    collaborationContact: 'https://arvancloud.ir',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'آمار مشتریان و ظرفیت GPU',
        labelEn: 'Customers / GPU Capacity',
        value: null,
        metricScope: 'OTHER',
        platform: 'WEB',
        sourceUrl: 'https://arvancloud.ir',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه صفحات رسمی arvancloud.ir؛ دسترسی مستقیم از طریق پل وب رسمی.',
    sourceNotesEn: 'Verified from arvancloud.ir product pages; direct web bridge only.',
    sourceUrls: ['https://arvancloud.ir'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-hooshvare-parsbert',
    slug: 'parsbert-hooshvare',
    providerCode: null,
    nameFa: 'آزمایشگاه هوش‌ورز (ParsBERT)',
    nameEn: 'HooshvareLab (ParsBERT)',
    country: 'IRAN',
    actorType: 'RESEARCH_ACADEMIC_TEAM',
    serviceTypes: ['OPEN_WEIGHT', 'PERSIAN_NLP'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'پژوهشگران و توسعه‌دهندگان برجسته',
    honorTitleEn: 'Foundational Research Pioneers',
    shortIntroFa: 'خالق مدل تاریخی و پرکاربرد ParsBERT؛ یکی از پایه‌ای‌ترین مدل‌های ترنسفورمری زبان فارسی در جهان.',
    shortIntroEn: 'Creators of ParsBERT, one of the most influential foundational Transformer/BERT models for Persian NLP.',
    specialtyFa: 'پردازش زبان فارسی، تحلیل احساسات، دسته‌بندی متن و بازشناسی موجودیت‌های نامدار',
    specialtyEn: 'Persian language understanding, sentiment analysis, classification, and NER',
    foundingInfoFa: 'انتشار مقاله و نسخه اولیه ParsBERT: ۱۳۹۹ (۲۰۲۰)',
    foundingInfoEn: 'ParsBERT paper and initial release: 2020 (1399)',
    foundersVerifiedFa: 'تیم پژوهشی HooshvareLab',
    foundersVerifiedEn: 'HooshvareLab Research Team',
    productsAndServices: [
      { nameFa: 'مدل ParsBERT', nameEn: 'ParsBERT', kind: 'Open-Source Transformer' },
    ],
    technologiesAndModels: ['BERT Architecture', 'Hugging Face Open Weights', 'arXiv Research Paper'],
    innovationsFa: [
      'ارائه نخستین مدل پایه ترنسفورمری استاندارد فارسی که مرجع هزاران پروژه علمی و صنعتی شد',
      'انتشار کاملاً آزاد و متن‌باز در Hugging Face و arXiv',
    ],
    innovationsEn: [
      'Delivered the benchmark Persian Transformer model cited across academia and industry',
      'Freely released open weights and paper on Hugging Face and arXiv',
    ],
    tributeNoteFa: 'یادگار علمی ماندگار جامعه پژوهشی ایران که سنگ‌بنای بسیاری از محصولات فارسی بعدی شد.',
    tributeNoteEn: 'A lasting academic milestone that powered countless subsequent Persian NLP applications.',
    officialWebsite: 'https://huggingface.co/HooshvareLab',
    apiDocsUrl: 'https://arxiv.org/abs/2005.12515',
    apiBaseUrl: null,
    openSourceUrl: 'https://huggingface.co/HooshvareLab',
    collaborationContact: 'https://huggingface.co/HooshvareLab',
    storeLinks: [],
    awards: [],
    papers: ['ParsBERT: Transformer-based Model for Persian Language Understanding (arXiv:2005.12515, 2020)'],
    stats: [
      {
        labelFa: 'تعداد دانلود و ارجاعات علمی',
        labelEn: 'Downloads / Citations',
        value: null,
        metricScope: 'DOWNLOADS',
        platform: 'HUGGING_FACE',
        sourceUrl: 'https://huggingface.co/HooshvareLab',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه مخزن رسمی HooshvareLab در Hugging Face و مقاله arXiv.',
    sourceNotesEn: 'Verified from Hugging Face and arXiv; open-weight research resource.',
    sourceUrls: ['https://huggingface.co/HooshvareLab', 'https://arxiv.org/abs/2005.12515'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-persianmind',
    slug: 'persianmind-ut',
    providerCode: null,
    nameFa: 'پرشین‌مایند (PersianMind — دانشگاه تهران)',
    nameEn: 'PersianMind (University of Tehran)',
    country: 'IRAN',
    actorType: 'RESEARCH_ACADEMIC_TEAM',
    serviceTypes: ['OPEN_WEIGHT', 'TEXT_CHAT', 'PERSIAN_NLP'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'پژوهشگران و توسعه‌دهندگان برجسته',
    honorTitleEn: 'Academic AI Excellence',
    shortIntroFa: 'مدل زبانی بزرگ دوزبانه فارسی-انگلیسی توسعه یافته توسط پژوهشگران دانشگاه تهران بر پایه معماری LLaMA.',
    shortIntroEn: 'Bilingual Persian-English large language model created by University of Tehran researchers on top of LLaMA.',
    specialtyFa: 'تحقیق دانشگاهی در زمینه درک و تولید دوزبانه فارسی و انگلیسی در مدل‌های بزرگ',
    specialtyEn: 'Academic bilingual Persian-English LLM research and open weights',
    foundingInfoFa: 'انتشار مقاله و نسخه اولیه: دی ۱۴۰۲ (ژانویه ۲۰۲۴)',
    foundingInfoEn: 'Published January 2024 (Dey 1402)',
    foundersVerifiedFa: 'پژوهشگران دانشگاه تهران (University of Tehran)',
    foundersVerifiedEn: 'University of Tehran Researchers',
    productsAndServices: [
      { nameFa: 'PersianMind-v1.0', nameEn: 'PersianMind-v1.0', kind: 'Open-Weight Bilingual LLM' },
    ],
    technologiesAndModels: ['LLaMA Architecture', 'Bilingual Persian-English', 'Open Weights'],
    innovationsFa: [
      'مشارکت ارزشمند دانشگاهی ایران در موج جهانی مدل‌های زبانی بزرگ دوزبانه',
      'انتشار عمومی وزن‌ها و مقاله علمی برای جامعه پژوهشی جهان',
    ],
    innovationsEn: [
      'Notable Iranian university contribution to bilingual open-weight LLMs',
      'Public research publication and open weights for global peers',
    ],
    tributeNoteFa: 'با افتخار به همت اساتید و دانشجویان دانشگاه تهران در پیشبرد مرزهای دانش هوش مصنوعی.',
    tributeNoteEn: 'Celebrating University of Tehran scholars advancing open Persian AI research.',
    officialWebsite: 'https://huggingface.co/universitytehran/PersianMind-v1.0',
    apiDocsUrl: 'https://huggingface.co/universitytehran/PersianMind-v1.0',
    apiBaseUrl: null,
    openSourceUrl: 'https://huggingface.co/universitytehran/PersianMind-v1.0',
    collaborationContact: 'https://huggingface.co/universitytehran/PersianMind-v1.0',
    storeLinks: [],
    awards: [],
    papers: ['PersianMind: A Cross-lingual Persian-English Large Language Model (Jan 2024)'],
    stats: [
      {
        labelFa: 'تعداد دانلود وزن مدل (Hugging Face)',
        labelEn: 'Model Downloads (Hugging Face)',
        value: null,
        metricScope: 'DOWNLOADS',
        platform: 'HUGGING_FACE',
        sourceUrl: 'https://huggingface.co/universitytehran/PersianMind-v1.0',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه مخزن دانشگاه تهران در Hugging Face و مقاله پژوهشی منتشرشده.',
    sourceNotesEn: 'Verified from University of Tehran Hugging Face repository and published paper.',
    sourceUrls: ['https://huggingface.co/universitytehran/PersianMind-v1.0'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-metisai',
    slug: 'metis-ai',
    providerCode: null,
    nameFa: 'متیس (Metis AI)',
    nameEn: 'Metis AI',
    country: 'IRAN',
    actorType: 'API_PROVIDER_AGGREGATOR',
    serviceTypes: ['API_GATEWAY', 'TEXT_CHAT', 'CODING', 'IMAGE_GEN', 'VOICE_SPEECH'],
    connectionStatus: 'API_DOCUMENTED',
    baselineConnectionStatus: 'API_DOCUMENTED',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'ستاره‌های نوظهور',
    honorTitleEn: 'Rising Developer Platforms',
    shortIntroFa: 'پلتفرم زیرساخت و درگاه API هوش مصنوعی برای دسترسی توسعه‌دهندگان و کسب‌وکارها به مدل‌های متنی، کدنویسی، تصویر و صوت.',
    shortIntroEn: 'Developer-focused Iranian AI infrastructure and API gateway unifying LLM, coding, image, and audio endpoints.',
    specialtyFa: 'پنل فنی API و مستندات اختصاصی جهت ساخت محصولات و عامل‌های هوش مصنوعی',
    specialtyEn: 'Unified developer API panel and documentation for AI-powered applications',
    foundingInfoFa: 'فعالیت رسمی و مستندات عمومی ۱۴۰۳–۱۴۰۵',
    foundingInfoEn: 'Active public platform & docs (1403–1405 / 2024–2026)',
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'پنل و API متیس', nameEn: 'Metis API Platform', kind: 'Developer API Gateway' },
    ],
    technologiesAndModels: ['REST API Gateway', 'Multi-Model Text/Code/Image/Audio'],
    innovationsFa: [
      'ارائه مستندات مستقل و ساختاریافته برای توسعه‌دهندگان در docs.metisai.ir',
      'پشتیبانی از کاربردهای متنوع متن، کد، تصویر و صوت زیر یک پنل یکپارچه',
    ],
    innovationsEn: [
      'Dedicated developer documentation hosted at docs.metisai.ir',
      'Unified access spanning text, coding, image, and audio workflows',
    ],
    tributeNoteFa: 'با آرزوی درخشش و موفقیت روزافزون برای تیم فنی متیس در توانمندسازی برنامه‌نویسان ایران.',
    tributeNoteEn: 'Wishing continued growth to Metis AI in empowering Iranian developers.',
    officialWebsite: 'https://metisai.ir',
    apiDocsUrl: 'https://docs.metisai.ir',
    apiBaseUrl: 'https://api.metisai.ir/v1/chat',
    openSourceUrl: null,
    collaborationContact: 'https://metisai.ir',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد توسعه‌دهندگان / درخواست‌ها',
        labelEn: 'Developers / Requests',
        value: null,
        metricScope: 'ACTIVE_USERS',
        platform: 'WEB',
        sourceUrl: 'https://metisai.ir',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه وب‌سایت رسمی metisai.ir و مستندات docs.metisai.ir؛ هنوز آداپتور لایو در AIinALL فعال نشده است.',
    sourceNotesEn: 'Verified from metisai.ir and docs.metisai.ir; no live adapter enabled inside AIinALL yet.',
    sourceUrls: ['https://metisai.ir', 'https://docs.metisai.ir'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-talkbot',
    slug: 'talkbot',
    providerCode: null,
    nameFa: 'تاک‌بات (TalkBot)',
    nameEn: 'TalkBot AI',
    country: 'IRAN',
    actorType: 'API_PROVIDER_AGGREGATOR',
    serviceTypes: ['API_GATEWAY', 'TEXT_CHAT', 'IMAGE_GEN', 'VOICE_SPEECH'],
    connectionStatus: 'API_DOCUMENTED',
    baselineConnectionStatus: 'API_DOCUMENTED',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'ستاره‌های نوظهور',
    honorTitleEn: 'Rising AI Platforms',
    shortIntroFa: 'پلتفرم جامع خدمات هوش مصنوعی ایرانی با چت چندمدلی، تولید تصویر، گفتار، ابزار پژوهش و API سازگار با OpenAI.',
    shortIntroEn: 'Comprehensive Iranian AI services platform offering multi-model chat, image/speech tools, research helpers, and an OpenAI-compatible API.',
    specialtyFa: 'سرویس چت تحت وب و ارائه وب‌سرویس استاندارد /v1/chat/completions برای اتصال به برنامه‌ها و سایت‌ها',
    specialtyEn: 'Web assistant and OpenAI-compatible /v1/chat/completions endpoint for integrations',
    foundingInfoFa: 'گسترش جدی فعالیت از مهر ۱۴۰۳ (پاییز ۲۰۲۴)',
    foundingInfoEn: 'Expanded public launch in Mehr 1403 (Autumn 2024)',
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'پلتفرم وب تاک‌بات', nameEn: 'TalkBot Web Platform', kind: 'Multi-Model Platform' },
      { nameFa: 'API تاک‌بات', nameEn: 'TalkBot API', kind: 'OpenAI-Compatible Gateway' },
    ],
    technologiesAndModels: ['OpenAI-Compatible API', 'Multi-Model Chat', 'Text-to-Speech & Image'],
    innovationsFa: [
      'ارائه راهنمای مدل‌به‌مدل API و سازگاری با ساختار استاندارد OpenAI',
      'تلفیق ابزارهای پژوهشی، بازنویسی متن، تصویرسازی و صوت در یک محیط فارسی',
    ],
    innovationsEn: [
      'Per-model API documentation following OpenAI-compatible schemas',
      'Combines research, rewriting, speech, and image tools in Persian',
    ],
    tributeNoteFa: 'با سپاس از تلاش‌های خلاقانه تیم تاک‌بات در گسترش دسترسی ساده و فارسی به هوش مصنوعی.',
    tributeNoteEn: 'Appreciating TalkBot’s efforts in broadening accessible Persian AI tools.',
    officialWebsite: 'https://talkbot.ir',
    apiDocsUrl: 'https://talkbot.ir',
    apiBaseUrl: 'https://api.talkbot.ir/v1/chat/completions',
    openSourceUrl: null,
    collaborationContact: 'https://talkbot.ir',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'تعداد کاربران فعال / درخواست‌ها',
        labelEn: 'Active Users / Requests',
        value: null,
        metricScope: 'ACTIVE_USERS',
        platform: 'WEB',
        sourceUrl: 'https://talkbot.ir',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه وب‌سایت رسمی talkbot.ir؛ آدرس API مستند شده اما اتصال فنی یا تست زنده در AIinALL انجام نشده است.',
    sourceNotesEn: 'Verified from talkbot.ir; API documented, not connected or live-tested in AIinALL.',
    sourceUrls: ['https://talkbot.ir'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-hiva-ai',
    slug: 'hiva-ai',
    providerCode: null,
    nameFa: 'هیوا (Hiva AI — پردازش هوشمند علائم)',
    nameEn: 'Hiva AI (Smart Sign Processing Co.)',
    country: 'IRAN',
    actorType: 'AI_SERVICE_PLATFORM',
    serviceTypes: ['PERSIAN_NLP', 'VOICE_SPEECH', 'INFRASTRUCTURE'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'نام‌های درخشان',
    honorTitleEn: 'Enterprise AI Pioneers',
    shortIntroFa: 'شرکت تخصصی ارائه‌دهنده راهکارهای هوش مصنوعی سازمانی در حوزه‌های پردازش زبان طبیعی (NLP)، بینایی ماشین و صوت.',
    shortIntroEn: 'Specialized Iranian AI enterprise company delivering NLP, computer vision, and speech solutions.',
    specialtyFa: 'پردازش زبان طبیعی فارسی، بینایی ماشین، پردازش صوت و تحلیل سری‌های زمانی سازمانی',
    specialtyEn: 'Persian NLP, computer vision, speech processing, and time-series analytics',
    foundingInfoFa: '۱۳۹۹ (۲۰۲۰) — تأسیس توسط تیم متخصصان هوش مصنوعی',
    foundingInfoEn: '2020 (1399) — founded by AI experts',
    foundersVerifiedFa: 'شرکت پردازش هوشمند علائم (هوش مصنوعی هیوا)',
    foundersVerifiedEn: 'Smart Sign Processing Co. (Hiva AI)',
    productsAndServices: [
      { nameFa: 'راهکارهای سازمانی هوش مصنوعی هیوا', nameEn: 'Hiva Enterprise AI Solutions', kind: 'Enterprise AI & API' },
    ],
    technologiesAndModels: ['NLP Pipelines', 'Computer Vision', 'Speech Processing'],
    innovationsFa: [
      'توسعه راهکارهای سفارشی‌سازی‌شده و API‌های تخصصی هوش مصنوعی برای سازمان‌ها و صنایع',
      'پیشبرد پردازش گفتار و بینایی ماشین در پروژه‌های صنعتی بومی',
    ],
    innovationsEn: [
      'Customized enterprise AI solutions and APIs for industries',
      'Advanced speech and computer vision deployments in domestic projects',
    ],
    tributeNoteFa: 'با تقدیر از تلاش تیم تخصصی هیوا در ورود هوش مصنوعی به چرخه صنایع و سازمان‌های کشور.',
    tributeNoteEn: 'Honoring Hiva AI for bringing practical AI solutions to domestic enterprises.',
    officialWebsite: 'https://heyvaai.com',
    apiDocsUrl: null,
    apiBaseUrl: null,
    openSourceUrl: null,
    collaborationContact: 'https://heyvaai.com',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'پروژه‌های سازمانی / مشتریان',
        labelEn: 'Enterprise Projects / Clients',
        value: null,
        metricScope: 'OTHER',
        platform: 'WEB',
        sourceUrl: 'https://heyvaai.com',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه اطلاعات عمومی و سوابق رسمی شرکت heyvaai.com؛ معرفی در شبکه و فاقد اتصال API لایو در AIinALL.',
    sourceNotesEn: 'Verified from public company records; showcase only without live API wiring.',
    sourceUrls: ['https://heyvaai.com'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-hooshyar',
    slug: 'hooshyar',
    providerCode: null,
    nameFa: 'هوشیار (Hooshyar AI)',
    nameEn: 'Hooshyar AI Agent Platform',
    country: 'IRAN',
    actorType: 'STARTUP_INNOVATOR',
    serviceTypes: ['TEXT_CHAT', 'AI_SERVICE_PLATFORM'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: 'ستاره‌های نوظهور',
    honorTitleEn: 'Rising AI Platforms',
    shortIntroFa: 'پلتفرم ایرانی دستیارهای هوشمند، چت‌بات‌های تخصصی و اتوماسیون فرآیندها با هوش مصنوعی.',
    shortIntroEn: 'Iranian AI platform offering specialized intelligent assistants and conversational automation.',
    specialtyFa: 'دستیارهای هوشمند چت و اتوماسیون پاسخگویی برای کاربران و کسب‌وکارها',
    specialtyEn: 'Conversational AI assistants and support automation',
    foundingInfoFa: 'مهر ۱۴۰۳ (October 2024) — شرکت فناوران هوش مصنوعی هوشیار',
    foundingInfoEn: 'Mehr 1403 (October 2024) — Hooshyar AI Technologies Co.',
    foundersVerifiedFa: 'شرکت فناوران هوش مصنوعی هوشیار',
    foundersVerifiedEn: 'Hooshyar AI Technologies Co.',
    productsAndServices: [
      { nameFa: 'دستیار هوشمند هوشیار', nameEn: 'Hooshyar Assistant', kind: 'Conversational Platform' },
    ],
    technologiesAndModels: ['Conversational AI Agents', 'Persian Assistant UI'],
    innovationsFa: [
      'راه‌اندازی چت‌بات‌ها و دستیارهای هوشمند فارسی برای دسترسی روان هموطنان',
      'توسعه ابزارهای اتوماسیون مبتنی بر عامل‌های هوش مصنوعی',
    ],
    innovationsEn: [
      'Deployed Persian conversational agents for seamless user support',
      'Developed AI agent automation workflows',
    ],
    tributeNoteFa: 'با آرزوی موفقیت برای تیم خلاق هوشیار در توسعه دستیارهای هوشمند فارسی.',
    tributeNoteEn: 'Wishing success to Hooshyar AI in developing smart assistant solutions.',
    officialWebsite: 'https://houshyar24.ir',
    apiDocsUrl: null,
    apiBaseUrl: null,
    openSourceUrl: null,
    collaborationContact: 'https://houshyar24.ir',
    storeLinks: [
      {
        platform: 'CAFE_BAZAAR',
        labelFa: 'اپلیکیشن در کافه‌بازار',
        labelEn: 'Cafe Bazaar Listing',
        url: 'https://cafebazaar.ir',
        ratingText: null,
        lastUpdated: '2026-12-22',
      },
    ],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'کاربران فعال / نصب',
        labelEn: 'Active Users / Installs',
        value: null,
        metricScope: 'ACTIVE_USERS',
        platform: 'WEB',
        sourceUrl: 'https://houshyar24.ir',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بر پایه سوابق ثبتی و استورهای ایرانی؛ معرفی رسمی در شبکه بدون اتصال API لایو.',
    sourceNotesEn: 'Verified from registration records and domestic app stores; showcase only.',
    sourceUrls: ['https://houshyar24.ir'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-google-gemini',
    slug: 'google-gemini',
    providerCode: 'google-gemini',
    nameFa: 'گوگل جمنای (Google Gemini)',
    nameEn: 'Google Gemini API',
    country: 'GLOBAL',
    actorType: 'MODEL_CREATOR',
    serviceTypes: ['API_GATEWAY', 'TEXT_CHAT', 'CODING', 'IMAGE_GEN'],
    connectionStatus: 'AWAITING_API_ACCESS',
    baselineConnectionStatus: 'AWAITING_API_ACCESS',
    adapterImplemented: true,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: null,
    honorTitleEn: null,
    shortIntroFa: 'خانواده مدل‌های چندوجهی گوگل؛ آداپتور رسمی آن در مسیریاب هوشمند AIinALL پیاده‌سازی شده است.',
    shortIntroEn: 'Google multimodal foundation model family integrated through AIinALL’s single Provider Registry.',
    specialtyFa: 'درک متن، کدنویسی، استدلال و پردازش چندوجهی با آداپتور متصل سمت سرور',
    specialtyEn: 'Multimodal text, reasoning, and coding models via server-side adapter',
    foundingInfoFa: null,
    foundingInfoEn: null,
    foundersVerifiedFa: 'Google',
    foundersVerifiedEn: 'Google',
    productsAndServices: [
      { nameFa: 'Gemini Developer API', nameEn: 'Gemini Developer API', kind: 'Foundation Model API' },
    ],
    technologiesAndModels: ['Google GenAI SDK', 'Multimodal Reasoning'],
    officialWebsite: 'https://ai.google.dev',
    apiDocsUrl: 'https://ai.google.dev/gemini-api/docs',
    apiBaseUrl: 'https://generativelanguage.googleapis.com',
    openSourceUrl: null,
    collaborationContact: 'https://ai.google.dev',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'آمار جهانی مصرف',
        labelEn: 'Global Usage Statistics',
        value: null,
        metricScope: 'OTHER',
        platform: 'GENERAL',
        sourceUrl: 'https://ai.google.dev',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'وضعیت اتصال به‌صورت پویا از ProviderRegistry مرکزی خوانده می‌شود (بدون شبیه‌سازی یا ادعای شراکت رسمی).',
    sourceNotesEn: 'Connection status is computed dynamically from the single central ProviderRegistry.',
    sourceUrls: ['https://ai.google.dev'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-openrouter',
    slug: 'openrouter',
    providerCode: 'openrouter',
    nameFa: 'اوپن‌روتر (OpenRouter)',
    nameEn: 'OpenRouter',
    country: 'GLOBAL',
    actorType: 'API_PROVIDER_AGGREGATOR',
    serviceTypes: ['API_GATEWAY', 'TEXT_CHAT', 'CODING'],
    connectionStatus: 'AWAITING_API_ACCESS',
    baselineConnectionStatus: 'AWAITING_API_ACCESS',
    adapterImplemented: true,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: null,
    honorTitleEn: null,
    shortIntroFa: 'دروازه جهانی تجمیع مدل‌های هوش مصنوعی؛ آداپتور آن در AIinALL موجود و منتظر تنظیم کلید API است.',
    shortIntroEn: 'Global unified model router whose adapter is already integrated in AIinALL’s Provider Registry.',
    specialtyFa: 'دسترسی یکپارچه به ده‌ها مدل بین‌المللی و متن‌باز با کلید واحد سمت سرور',
    specialtyEn: 'Unified multi-provider routing via a single server-side API key',
    foundingInfoFa: null,
    foundingInfoEn: null,
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'OpenRouter API', nameEn: 'OpenRouter API', kind: 'Global API Router' },
    ],
    technologiesAndModels: ['OpenAI-Compatible API', 'Multi-Model Catalog'],
    officialWebsite: 'https://openrouter.ai',
    apiDocsUrl: 'https://openrouter.ai/docs',
    apiBaseUrl: 'https://openrouter.ai/api/v1',
    openSourceUrl: null,
    collaborationContact: 'https://openrouter.ai',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'آمار جهانی مصرف',
        labelEn: 'Global Usage Statistics',
        value: null,
        metricScope: 'OTHER',
        platform: 'GENERAL',
        sourceUrl: 'https://openrouter.ai',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'وضعیت اتصال به‌صورت پویا از ProviderRegistry مرکزی خوانده می‌شود.',
    sourceNotesEn: 'Connection status is computed dynamically from the single central ProviderRegistry.',
    sourceUrls: ['https://openrouter.ai'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
  {
    id: 'net-huggingface',
    slug: 'hugging-face',
    providerCode: null,
    nameFa: 'هاگینگ‌فیس (Hugging Face)',
    nameEn: 'Hugging Face',
    country: 'GLOBAL',
    actorType: 'INFRASTRUCTURE_CLOUD_GPU',
    serviceTypes: ['OPEN_WEIGHT', 'INFRASTRUCTURE', 'PERSIAN_NLP'],
    connectionStatus: 'VERIFIED_PROFILE',
    baselineConnectionStatus: 'VERIFIED_PROFILE',
    adapterImplemented: false,
    runtimeConfigured: false,
    officialPartnerApproved: false,
    honorTitleFa: null,
    honorTitleEn: null,
    shortIntroFa: 'میلیون‌ها مدل و دیتاست متن‌باز جهانی از جمله دُرنا، مارال و کوکب‌تک روی این بستر میزبانی می‌شوند.',
    shortIntroEn: 'Global open-source AI platform hosting Iranian and international open-weight models including Dorna, Maral, and KokabTak.',
    specialtyFa: 'میزبانی وزن‌های متن‌باز، دیتاست‌ها و دموهای پژوهشی Spaces',
    specialtyEn: 'Hosting open weights, datasets, and collaborative Spaces',
    foundingInfoFa: null,
    foundingInfoEn: null,
    foundersVerifiedFa: null,
    foundersVerifiedEn: null,
    productsAndServices: [
      { nameFa: 'Hugging Face Hub', nameEn: 'Hugging Face Hub', kind: 'Open-Weight Registry' },
    ],
    technologiesAndModels: ['Transformers', 'Model Hub', 'Datasets'],
    officialWebsite: 'https://huggingface.co',
    apiDocsUrl: 'https://huggingface.co/docs',
    apiBaseUrl: null,
    openSourceUrl: 'https://huggingface.co',
    collaborationContact: 'https://huggingface.co',
    storeLinks: [],
    awards: [],
    papers: [],
    stats: [
      {
        labelFa: 'آمار جهانی',
        labelEn: 'Global Statistics',
        value: null,
        metricScope: 'OTHER',
        platform: 'HUGGING_FACE',
        sourceUrl: 'https://huggingface.co',
        lastUpdated: null,
      },
    ],
    statsNoticeFa: STATS_NOT_PUBLISHED_FA,
    statsNoticeEn: STATS_NOT_PUBLISHED_EN,
    sourceNotesFa: 'بستر میزبانی مدل‌های متن‌باز؛ معرفی صرف و فاقد ادعای همکاری رسمی.',
    sourceNotesEn: 'Open-weight ecosystem reference; no official partnership claimed.',
    sourceUrls: ['https://huggingface.co'],
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    isPubliclyVerified: true,
  },
];

export interface NetworkFilterQuery {
  search?: string;
  actorType?: NetworkActorType;
  country?: 'IRAN' | 'GLOBAL';
  serviceType?: string;
  connectionStatus?: NetworkConnectionStatus;
}

export interface CreateNetworkRequestInput {
  requestType: NetworkRequestType;
  organizationName: string;
  contactName: string;
  contactEmailOrHandle: string;
  officialWebsite: string;
  apiDocsUrl?: string | null;
  actorType: NetworkActorType;
  country: 'IRAN' | 'GLOBAL';
  summary: string;
  evidenceUrls?: string[];
  requestedProfileId?: string | null;
}

export function assertSafeHttpUrl(raw: string, fieldName: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} must be a valid HTTP or HTTPS URL.`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} only permits HTTP/HTTPS URLs.`);
  }
  return parsed.toString();
}

export function buildNetworkProfiles(registry?: ProviderRegistry | null): IranianNetworkProfile[] {
  return STATIC_NETWORK_PROFILES.map((base) => {
    if (!base.providerCode || !registry) {
      return { ...base };
    }
    const adapter = registry.getAdapter(base.providerCode);
    const ready = Boolean(registry.getReadyAdapter(base.providerCode));
    const adapterImplemented = Boolean(adapter) || base.adapterImplemented;

    let connectionStatus: NetworkConnectionStatus = base.baselineConnectionStatus;
    if (ready) {
      // Never auto-promote to LIVE_TESTED or OFFICIAL_PARTNER solely from config presence.
      connectionStatus = 'TECHNICALLY_CONNECTED';
    } else if (adapterImplemented) {
      connectionStatus = 'AWAITING_API_ACCESS';
    }

    return {
      ...base,
      adapterImplemented,
      runtimeConfigured: ready,
      connectionStatus,
    };
  });
}

export function filterNetworkProfiles(
  profiles: IranianNetworkProfile[],
  filters?: NetworkFilterQuery,
): IranianNetworkProfile[] {
  let result = profiles;
  if (filters?.search) {
    const q = filters.search.trim().toLowerCase();
    result = result.filter(
      (p) =>
        p.nameFa.toLowerCase().includes(q) ||
        p.nameEn.toLowerCase().includes(q) ||
        p.shortIntroFa.toLowerCase().includes(q) ||
        p.shortIntroEn.toLowerCase().includes(q) ||
        p.specialtyFa.toLowerCase().includes(q) ||
        p.specialtyEn.toLowerCase().includes(q) ||
        p.technologiesAndModels.some((t) => t.toLowerCase().includes(q)),
    );
  }
  if (filters?.actorType) {
    result = result.filter((p) => p.actorType === filters.actorType);
  }
  if (filters?.country) {
    result = result.filter((p) => p.country === filters.country);
  }
  if (filters?.serviceType) {
    result = result.filter((p) => p.serviceTypes.includes(filters.serviceType!));
  }
  if (filters?.connectionStatus) {
    result = result.filter((p) => p.connectionStatus === filters.connectionStatus);
  }
  return result;
}

export function summarizeNetworkProfiles(profiles: IranianNetworkProfile[]) {
  const iranianProfiles = profiles.filter((p) => p.country === 'IRAN');
  return {
    total: profiles.length,
    iranianCount: iranianProfiles.length,
    globalCount: profiles.filter((p) => p.country === 'GLOBAL').length,
    modelCreatorsCount: iranianProfiles.filter((p) => p.actorType === 'MODEL_CREATOR').length,
    apiDocumentedCount: profiles.filter((p) =>
      ['API_DOCUMENTED', 'AWAITING_API_ACCESS', 'TECHNICALLY_CONNECTED', 'LIVE_TESTED'].includes(
        p.connectionStatus,
      ),
    ).length,
    technicallyConnectedCount: profiles.filter((p) =>
      ['TECHNICALLY_CONNECTED', 'LIVE_TESTED'].includes(p.connectionStatus),
    ).length,
    liveTestedCount: profiles.filter((p) => p.connectionStatus === 'LIVE_TESTED').length,
    officialPartnersCount: profiles.filter((p) => p.officialPartnerApproved).length,
  };
}

export class NetworkRequestRepository {
  private readonly memoryFallback: NetworkCollaborationRequest[] = [];

  constructor(
    private readonly store?: DataStore | null,
    private readonly audit?: AuditLogService | null,
  ) {}

  private async loadAll(): Promise<NetworkCollaborationRequest[]> {
    if (!this.store) {
      return [...this.memoryFallback];
    }
    const existing = await this.store.findSystemConfig(NETWORK_REQUESTS_CONFIG_KEY);
    if (!existing || !Array.isArray(existing.valueJson)) {
      return [];
    }
    return existing.valueJson as NetworkCollaborationRequest[];
  }

  private async saveAll(items: NetworkCollaborationRequest[], actorUserId: string | null): Promise<void> {
    if (!this.store) {
      this.memoryFallback.length = 0;
      this.memoryFallback.push(...items);
      return;
    }
    const isUuid = actorUserId ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actorUserId) : false;
    await this.store.upsertSystemConfig({
      key: NETWORK_REQUESTS_CONFIG_KEY,
      category: 'OPERATIONS',
      valueJson: items,
      description: 'Iranian AI Network collaboration, introduction, and correction requests (moderated).',
      isSensitive: false,
      updatedByUserId: isUuid ? actorUserId : null,
    });
  }

  public async createRequest(
    userId: string,
    input: CreateNetworkRequestInput,
    correlationId: string,
  ): Promise<NetworkCollaborationRequest> {
    const safeWebsite = assertSafeHttpUrl(input.officialWebsite, 'officialWebsite');
    const safeDocsUrl = input.apiDocsUrl ? assertSafeHttpUrl(input.apiDocsUrl, 'apiDocsUrl') : null;
    const safeEvidenceUrls = (input.evidenceUrls ?? []).map((u, idx) =>
      assertSafeHttpUrl(u, `evidenceUrls[${idx}]`),
    );

    // Reject accidental secret pastes inside summary text
    if (/(sk-[a-zA-Z0-9]{16,}|AIza[a-zA-Z0-9_-]{20,}|ghp_[a-zA-Z0-9]{20,})/.test(input.summary)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Do not submit API keys or secret tokens in public collaboration requests.',
      );
    }

    const now = new Date().toISOString();
    const record: NetworkCollaborationRequest = {
      id: `netreq_${randomUUID()}`,
      submittedByUserId: userId,
      requestType: input.requestType,
      organizationName: input.organizationName.trim(),
      contactName: input.contactName.trim(),
      contactEmailOrHandle: input.contactEmailOrHandle.trim(),
      officialWebsite: safeWebsite,
      apiDocsUrl: safeDocsUrl,
      actorType: input.actorType,
      country: input.country,
      summary: input.summary.trim(),
      evidenceUrls: safeEvidenceUrls,
      requestedProfileId: input.requestedProfileId?.trim() || null,
      // Strict moderation gate: NEVER auto-approve or auto-publish unverified submissions.
      moderationStatus: 'PENDING_REVIEW',
      adminReviewNote: null,
      reviewedByUserId: null,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const items = await this.loadAll();
    items.unshift(record);
    await this.saveAll(items.slice(0, 500), userId);

    if (this.audit) {
      await this.audit.record({
        actorUserId: userId,
        action: 'IRANIAN_AI_NETWORK_REQUEST_CREATED',
        resourceType: 'NETWORK_REQUEST',
        resourceId: record.id,
        correlationId,
        outcome: 'SUCCESS',
        metadata: {
          requestType: record.requestType,
          organizationName: record.organizationName,
          moderationStatus: record.moderationStatus,
        },
      });
    }

    return record;
  }

  public async listMine(userId: string): Promise<NetworkCollaborationRequest[]> {
    const items = await this.loadAll();
    return items.filter((item) => item.submittedByUserId === userId);
  }

  public async listForAdmin(statusFilter?: NetworkModerationStatus): Promise<NetworkCollaborationRequest[]> {
    const items = await this.loadAll();
    if (!statusFilter) return items;
    return items.filter((item) => item.moderationStatus === statusFilter);
  }

  public async reviewRequest(
    requestId: string,
    adminUserId: string,
    patch: { moderationStatus: NetworkModerationStatus; adminReviewNote?: string | null },
    correlationId: string,
  ): Promise<NetworkCollaborationRequest> {
    const items = await this.loadAll();
    const index = items.findIndex((item) => item.id === requestId);
    const current = index >= 0 ? items[index] : undefined;
    if (!current) {
      throw new AppError(404, 'NOT_FOUND', `Network collaboration request '${requestId}' not found.`);
    }

    const now = new Date().toISOString();
    const updated: NetworkCollaborationRequest = {
      ...current,
      moderationStatus: patch.moderationStatus,
      adminReviewNote: patch.adminReviewNote?.trim() || null,
      reviewedByUserId: adminUserId,
      reviewedAt: now,
      updatedAt: now,
    };
    items[index] = updated;
    await this.saveAll(items, adminUserId);

    if (this.audit) {
      await this.audit.record({
        actorUserId: adminUserId,
        action: 'IRANIAN_AI_NETWORK_REQUEST_REVIEWED',
        resourceType: 'NETWORK_REQUEST',
        resourceId: updated.id,
        correlationId,
        outcome: 'SUCCESS',
        metadata: {
          moderationStatus: updated.moderationStatus,
        },
      });
    }

    return updated;
  }
}
