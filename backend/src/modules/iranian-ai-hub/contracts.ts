export type IranianVerificationStatus =
  | 'LIVE_API_VERIFIED'
  | 'DOCUMENTATION_VERIFIED'
  | 'OFFICIAL_WEB_ACCESS_ONLY'
  | 'OFFICIAL_APP_ACCESS_ONLY'
  | 'FREE_QUOTA_VERIFIED'
  | 'PAID_API'
  | 'OPEN_SOURCE_MODEL'
  | 'AGGREGATOR'
  | 'UNVERIFIED'
  | 'UNAVAILABLE';

export type IranianConnectionMethod =
  | 'DIRECT_API'
  | 'OFFICIAL_WEB_ACCESS'
  | 'OFFICIAL_APP_ACCESS'
  | 'OPEN_WEIGHT_DOWNLOAD';

export type IranianModelModality =
  | 'TEXT_CHAT'
  | 'REASONING'
  | 'CODING'
  | 'IMAGE_GEN'
  | 'IMAGE_EDIT'
  | 'VIDEO_GEN'
  | 'VIDEO_EDIT'
  | 'VOICE_SPEECH'
  | 'DOC_PROCESSING'
  | 'EMBEDDINGS';

export interface IranianProviderEntry {
  id: string;
  code: string;
  nameFa: string;
  nameEn: string;
  providerType: 'IRANIAN_API_GATEWAY' | 'IRANIAN_DEVELOPED_MODEL' | 'OPEN_WEIGHT_HOST' | 'AI_APPLICATION';
  connectionMethod: IranianConnectionMethod;
  verificationStatus: IranianVerificationStatus;
  officialWebsite: string;
  officialDocsUrl: string | null;
  officialAppUrl: string | null;
  apiBaseUrl: string | null;
  persianSupportLevel: 'NATIVE' | 'STRONG' | 'MODERATE' | 'BASIC';
  modalities: IranianModelModality[];
  pricingModel: 'FREE' | 'LIMITED_FREE' | 'PAID_TOMAN' | 'PAID_USD' | 'UNKNOWN';
  verifiedQuotaDescription: string | null;
  rateLimitDescription: string | null;
  commercialUsePermitted: boolean | 'UNVERIFIED';
  dataPrivacyPolicySummary: string;
  descriptionFa: string;
  descriptionEn: string;
  lastVerifiedAt: string;
  activeInLiveRouting: boolean;
  routingWarningFa?: string;
  routingWarningEn?: string;
}

export type OpenModelAccessCategory =
  | 'OPEN_SOURCE_MODEL'
  | 'OPEN_WEIGHT_MODEL'
  | 'FREE_HOSTED_INFERENCE'
  | 'FREE_TRIAL'
  | 'PROMOTIONAL_CREDITS'
  | 'PAID_API'
  | 'FREE_WEB_INTERFACE';

export interface FreeOpenModelEntry {
  id: string;
  modelId: string;
  nameFa: string;
  nameEn: string;
  accessCategory: OpenModelAccessCategory;
  hostingProvider: string;
  origin: 'IRANIAN' | 'PERSIAN_CAPABLE_GLOBAL' | 'GLOBAL_OPEN';
  license: string;
  commercialUsePermitted: boolean | 'UNVERIFIED';
  experimentalOnly: boolean;
  apiAvailable: boolean;
  actualCostLabelFa: string;
  actualCostLabelEn: string;
  quotaLabelFa: string;
  quotaLabelEn: string;
  persianCapability: 'NATIVE' | 'STRONG' | 'MODERATE' | 'UNVERIFIED';
  officialUrl: string;
  productionDependencyAllowed: boolean;
  lastVerifiedAt: string;
}

export interface IranianModelEntry {
  id: string;
  providerCode: string;
  modelCode: string;
  nameFa: string;
  nameEn: string;
  architecture: string;
  modality: IranianModelModality;
  contextWindow: number;
  openSourceType: 'OPEN_SOURCE' | 'OPEN_WEIGHT' | 'PROPRIETARY' | 'AGGREGATED';
  huggingFaceUrl: string | null;
  license: string;
  commercialUse: 'ALLOWED' | 'RESTRICTED' | 'UNVERIFIED';
  pricingTomanPer1MTokens?: {
    inputMinor: string;
    outputMinor: string;
  };
  verifiedCostDescriptionFa: string;
  verifiedCostDescriptionEn: string;
  activeInSmartRouter: boolean;
}

export const IRANIAN_AI_PROVIDERS: IranianProviderEntry[] = [
  {
    id: 'prov-nabeghe',
    code: 'nabeghe',
    nameFa: 'نابغه (Nabeghe API)',
    nameEn: 'Nabeghe API Gateway',
    providerType: 'IRANIAN_API_GATEWAY',
    connectionMethod: 'DIRECT_API',
    verificationStatus: 'AGGREGATOR',
    officialWebsite: 'https://nabegheapi.ir',
    officialDocsUrl: 'https://nabegheapi.ir/api-docs',
    officialAppUrl: 'https://nabeghestudio.ir',
    apiBaseUrl: 'https://nabegheapi.ir/v1',
    persianSupportLevel: 'STRONG',
    modalities: ['TEXT_CHAT', 'CODING', 'REASONING', 'IMAGE_GEN', 'IMAGE_EDIT', 'VIDEO_GEN', 'VIDEO_EDIT', 'EMBEDDINGS'],
    pricingModel: 'PAID_TOMAN',
    verifiedQuotaDescription: 'شارژ تومانی با کارت شتاب، سهمیه روزانه متغیر، گزارش هزینه در متادیتای _nabeghe.cost_rial',
    rateLimitDescription: 'نیازمند استعلام زنده از حساب API',
    commercialUsePermitted: 'UNVERIFIED',
    dataPrivacyPolicySummary: 'پردازش از طریق سرورهای داخلی و پروکسی به مدل‌های بین‌المللی؛ حفظ داده طبق قوانین حریم خصوصی نابغه.',
    descriptionFa: 'دروازه پرداخت ریالی و تجمیع‌کننده مدل‌های بین‌المللی و متن‌باز با سازگاری با پروتکل OpenAI و متادیتای هزینه به ریال (_nabeghe.cost_rial).',
    descriptionEn: 'OpenAI-compatible Iranian API gateway candidate with Toman payment and _nabeghe.cost_rial usage metadata.',
    lastVerifiedAt: '2026-12-21T00:00:00Z',
    activeInLiveRouting: false,
    routingWarningFa: 'آداپتور کدنویسی شده است، اما تا پیش از ثبت کلید معتبر (NABEGHE_API_KEY) و تایید زنده، به مسیریاب لایو متصل نمی‌شود.',
    routingWarningEn: 'Adapter implemented (CODE_ONLY); excluded from live routing until valid NABEGHE_API_KEY and live terms are verified.',
  },
  {
    id: 'prov-zharf',
    code: 'zharf',
    nameFa: 'ژرف (Zharf / ژرف‌یار)',
    nameEn: 'Zharf AI (Zharphar)',
    providerType: 'IRANIAN_API_GATEWAY',
    connectionMethod: 'DIRECT_API',
    verificationStatus: 'DOCUMENTATION_VERIFIED',
    officialWebsite: 'https://zharf.ai',
    officialDocsUrl: 'https://docs.zharf.ai',
    officialAppUrl: null,
    apiBaseUrl: 'https://api.zharf.ai/v1',
    persianSupportLevel: 'STRONG',
    modalities: ['TEXT_CHAT', 'CODING', 'EMBEDDINGS', 'DOC_PROCESSING'],
    pricingModel: 'UNKNOWN',
    verifiedQuotaDescription: 'نامشخص (UNKNOWN) — تعرفه رسمی حساب باید پیش از فعال‌سازی تایید شود.',
    rateLimitDescription: 'نیازمند استعلام زنده از حساب API',
    commercialUsePermitted: 'UNVERIFIED',
    dataPrivacyPolicySummary: 'میزبانی داخلی برای داده‌های حساس؛ عدم استفاده از پرامپت‌ها در آموزش مدل‌ها (نیازمند تایید قرارداد).',
    descriptionFa: 'پلتفرم میزبانی و پردازش هوش مصنوعی با دستیار فارسی «ژرف‌یار» و تمرکز بر حفظ حریم داده‌ها در زیرساخت ابری داخل ایران.',
    descriptionEn: 'Iranian cloud AI hosting platform with Zharphar assistant and OpenAI-compatible API.',
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    activeInLiveRouting: false,
    routingWarningFa: 'تا پیش از تایید زنده کلید API و شرایط تجاری، در مسیریابی خودکار لایو قرار نمی‌گیرد.',
    routingWarningEn: 'Excluded from live routing until API credentials and commercial terms are verified.',
  },
  {
    id: 'prov-gisoo',
    code: 'gisoo',
    nameFa: 'گیسو (Gisoo AI)',
    nameEn: 'Gisoo AI',
    providerType: 'IRANIAN_API_GATEWAY',
    connectionMethod: 'OFFICIAL_WEB_ACCESS',
    verificationStatus: 'DOCUMENTATION_VERIFIED',
    officialWebsite: 'https://gisoo.ai',
    officialDocsUrl: 'https://gisoo.ai/docs',
    officialAppUrl: null,
    apiBaseUrl: 'https://api.gisoo.ai/v1',
    persianSupportLevel: 'NATIVE',
    modalities: ['TEXT_CHAT', 'REASONING', 'DOC_PROCESSING'],
    pricingModel: 'LIMITED_FREE',
    verifiedQuotaDescription: 'اعتبار رایگان اولیه با احراز هویت؛ پلن‌های اشتراکی برای مصارف بالاتر.',
    rateLimitDescription: '۳۰ درخواست در دقیقه برای کاربران عمومی.',
    commercialUsePermitted: 'UNVERIFIED',
    dataPrivacyPolicySummary: 'پردازش متن در سرورهای ابری ایرانی.',
    descriptionFa: 'سرویس هوش مصنوعی ایرانی با تمرکز بر پردازش زبان طبیعی فارسی و خلاصه‌سازی اسناد.',
    descriptionEn: 'Persian NLP service focusing on document comprehension and localized conversational intelligence.',
    lastVerifiedAt: '2026-12-19T15:00:00Z',
    activeInLiveRouting: false,
    routingWarningFa: 'جهت دسترسی به پنل رسمی گیسو، به وب‌سایت رسمی مراجعه نمایید؛ اتصال مستقیم API در حالت بررسی اسناد قرار دارد.',
    routingWarningEn: 'Direct API is in verification mode; use official web access link for active services.',
  },
  {
    id: 'prov-dorna',
    code: 'dorna',
    nameFa: 'دُرنا (Dorna / پارت)',
    nameEn: 'Dorna (Part AI)',
    providerType: 'IRANIAN_DEVELOPED_MODEL',
    connectionMethod: 'OPEN_WEIGHT_DOWNLOAD',
    verificationStatus: 'OPEN_SOURCE_MODEL',
    officialWebsite: 'https://partdp.ai',
    officialDocsUrl: 'https://huggingface.co/partai/dorna-llama3-8b-instruct',
    officialAppUrl: null,
    apiBaseUrl: null,
    persianSupportLevel: 'NATIVE',
    modalities: ['TEXT_CHAT', 'REASONING', 'CODING'],
    pricingModel: 'FREE',
    verifiedQuotaDescription: 'وزن‌های متن‌باز قابل دانلود روی Hugging Face؛ بدون هزینه لایسنس برای تحقیقات.',
    rateLimitDescription: 'بسته به زیرساخت میزبانی خود میزبان (Self-hosted).',
    commercialUsePermitted: true,
    dataPrivacyPolicySummary: 'مدل متن‌باز؛ داده‌ها روی سرور محلی کاربر پردازش می‌شود و هیچ داده‌ای ارسال نمی‌گردد.',
    descriptionFa: 'مدل بومی‌سازی‌شده بر پایه متا لاما ۳ با بهینه‌سازی گسترده برای دستورات و ادبیات زبان فارسی توسط مرکز تحقیقات پارت.',
    descriptionEn: 'High-performance Persian LLM fine-tuned on Meta Llama 3 by Part AI Research Center.',
    lastVerifiedAt: '2026-12-19T14:00:00Z',
    activeInLiveRouting: false,
    routingWarningFa: 'این مدل به صورت وزن متن‌باز ارائه شده و برای استقرار محلی یا میزبانی اختصاصی در دسترس است.',
    routingWarningEn: 'Open-weight model downloadable for on-premises deployment.',
  },
  {
    id: 'prov-maral',
    code: 'maral',
    nameFa: 'مارال (Maral 7B/8B)',
    nameEn: 'Maral Persian LLM',
    providerType: 'OPEN_WEIGHT_HOST',
    connectionMethod: 'OPEN_WEIGHT_DOWNLOAD',
    verificationStatus: 'OPEN_SOURCE_MODEL',
    officialWebsite: 'https://huggingface.co/MaralNN',
    officialDocsUrl: 'https://huggingface.co/MaralNN/maral-7b-alpha',
    officialAppUrl: null,
    apiBaseUrl: null,
    persianSupportLevel: 'NATIVE',
    modalities: ['TEXT_CHAT', 'REASONING'],
    pricingModel: 'FREE',
    verifiedQuotaDescription: 'مدل کامپیوتر متن‌باز منتشر شده تحت پروانه آپاچی ۲.۰.',
    rateLimitDescription: 'وابسته به زیرساخت محلی یا Hugging Face Inference API.',
    commercialUsePermitted: true,
    dataPrivacyPolicySummary: 'کامل محلی و فاقد ردیابی داده توسط اشخاص ثالث.',
    descriptionFa: 'یکی از نخستین مدل‌های زبانی متن‌باز فاین‌تیون‌شده برای مکالمه زبان فارسی بر مبنای Mistral 7B.',
    descriptionEn: 'Community open-weights model fine-tuned for conversational Persian on Mistral architecture.',
    lastVerifiedAt: '2026-12-19T13:00:00Z',
    activeInLiveRouting: false,
    routingWarningFa: 'دسترسی از طریق Hugging Face Spaces و وزن‌های متن‌باز فراهم است.',
    routingWarningEn: 'Available via Hugging Face weights and open inference points.',
  },
  {
    id: 'prov-ibnsina',
    code: 'ibnsina',
    nameFa: 'ابن‌سینا (Ibn Sina AI / سلامت)',
    nameEn: 'Ibn Sina AI & Medical NLP',
    providerType: 'AI_APPLICATION',
    connectionMethod: 'OFFICIAL_WEB_ACCESS',
    verificationStatus: 'OFFICIAL_WEB_ACCESS_ONLY',
    officialWebsite: 'https://ibnsina.ai',
    officialDocsUrl: null,
    officialAppUrl: null,
    apiBaseUrl: null,
    persianSupportLevel: 'STRONG',
    modalities: ['TEXT_CHAT', 'DOC_PROCESSING'],
    pricingModel: 'LIMITED_FREE',
    verifiedQuotaDescription: 'سهمیه دسترسی پژوهشی از طریق پورتال وب.',
    rateLimitDescription: 'نامشخص در پرتال عمومی.',
    commercialUsePermitted: false,
    dataPrivacyPolicySummary: 'پایگاه داده پزشکی و ارزیابی محتوای سلامت با نظارت بالینی.',
    descriptionFa: 'سامانه تخصصی هوش مصنوعی فارسی با الهام از نام ابوعلی سینا، با تمرکز بر متون پزشکی، زیست‌شناسی و تحلیل داده‌های سلامت.',
    descriptionEn: 'Specialized Iranian medical and biomedical conversational NLP platform inspired by Avicenna.',
    lastVerifiedAt: '2026-12-22T00:00:00Z',
    activeInLiveRouting: false,
    routingWarningFa: 'این سرویس فاقد وب‌سرویس مستقیم عمومی برای شخص ثالث است و دسترسی از طریق پورتال وب رسمی انجام می‌شود.',
    routingWarningEn: 'Public third-party API is not available; access via official web portal.',
  },
  {
    id: 'prov-diba',
    code: 'diba',
    nameFa: 'دیبا (Diba Vision)',
    nameEn: 'Diba Persian Vision',
    providerType: 'AI_APPLICATION',
    connectionMethod: 'OFFICIAL_WEB_ACCESS',
    verificationStatus: 'OFFICIAL_WEB_ACCESS_ONLY',
    officialWebsite: 'https://diba.ai',
    officialDocsUrl: null,
    officialAppUrl: null,
    apiBaseUrl: null,
    persianSupportLevel: 'STRONG',
    modalities: ['IMAGE_GEN', 'IMAGE_EDIT', 'DOC_PROCESSING'],
    pricingModel: 'LIMITED_FREE',
    verifiedQuotaDescription: 'تولید تصویر با اعتبار اولیه حساب کاربری وب.',
    rateLimitDescription: '۵ تولید همزمان در پرتال وب.',
    commercialUsePermitted: 'UNVERIFIED',
    dataPrivacyPolicySummary: 'پردازش تصویر در سرورهای ابری ایرانی.',
    descriptionFa: 'پروژه هوش مصنوعی مولد با درک دستورات متنی فارسی برای تصویرسازی و پردازش اسناد گرافیکی.',
    descriptionEn: 'Generative image and vision project supporting Persian prompt understanding.',
    lastVerifiedAt: '2026-12-19T11:00:00Z',
    activeInLiveRouting: false,
    routingWarningFa: 'اتصال مستقیم API تایید نشده است؛ انتقال به وب‌سایت رسمی برای استفاده از استودیوی تحت وب.',
    routingWarningEn: 'Direct API unverified; access via official creative studio.',
  },
];

export const IRANIAN_AI_MODELS: IranianModelEntry[] = [
  {
    id: 'mod-dorna-llama3-8b',
    providerCode: 'dorna',
    modelCode: 'dorna-llama3-8b-instruct',
    nameFa: 'درنا ۸ بی لاما ۳',
    nameEn: 'Dorna Llama 3 8B Instruct',
    architecture: 'Meta-Llama-3-8B',
    modality: 'TEXT_CHAT',
    contextWindow: 8192,
    openSourceType: 'OPEN_WEIGHT',
    huggingFaceUrl: 'https://huggingface.co/partai/dorna-llama3-8b-instruct',
    license: 'Llama 3 Community License',
    commercialUse: 'ALLOWED',
    verifiedCostDescriptionFa: 'رایگان (متن‌باز و قابل دانلود)',
    verifiedCostDescriptionEn: 'Free (Open-weight weights available)',
    activeInSmartRouter: false,
  },
  {
    id: 'mod-maral-7b-alpha',
    providerCode: 'maral',
    modelCode: 'maral-7b-alpha',
    nameFa: 'مارال ۷ بی آلفا',
    nameEn: 'Maral 7B Alpha',
    architecture: 'Mistral-7B-v0.1',
    modality: 'TEXT_CHAT',
    contextWindow: 4096,
    openSourceType: 'OPEN_WEIGHT',
    huggingFaceUrl: 'https://huggingface.co/MaralNN/maral-7b-alpha',
    license: 'Apache-2.0',
    commercialUse: 'ALLOWED',
    verifiedCostDescriptionFa: 'رایگان تحت لایسنس آپاچی ۲.۰',
    verifiedCostDescriptionEn: 'Free under Apache 2.0 license',
    activeInSmartRouter: false,
  },
  {
    id: 'mod-nabeghe-gpt4o-mini',
    providerCode: 'nabeghe',
    modelCode: 'nabeghe/gpt-4o-mini',
    nameFa: 'جی‌پی‌تی-۴اُ مینی (دروازه نابغه)',
    nameEn: 'GPT-4o Mini (Nabeghe Gateway)',
    architecture: 'GPT-4o-Mini-Upstream',
    modality: 'TEXT_CHAT',
    contextWindow: 128000,
    openSourceType: 'AGGREGATED',
    huggingFaceUrl: null,
    license: 'Upstream Commercial API',
    commercialUse: 'UNVERIFIED',
    verifiedCostDescriptionFa: 'نامشخص (UNKNOWN) — نیاز به استعلام حساب زنده و _nabeghe.cost_rial',
    verifiedCostDescriptionEn: 'UNKNOWN — requires live account verification and _nabeghe.cost_rial',
    activeInSmartRouter: false,
  },
  {
    id: 'mod-zharf-qwen-25-72b',
    providerCode: 'zharf',
    modelCode: 'zharf/qwen-2.5-72b',
    nameFa: 'کیوون ۲.۵ ۷۲ بی (سرور ژرف)',
    nameEn: 'Qwen 2.5 72B (Zharf Hosted)',
    architecture: 'Qwen2.5-72B-Instruct',
    modality: 'REASONING',
    contextWindow: 32768,
    openSourceType: 'OPEN_WEIGHT',
    huggingFaceUrl: 'https://huggingface.co/Qwen/Qwen2.5-72B-Instruct',
    license: 'Qwen License',
    commercialUse: 'UNVERIFIED',
    verifiedCostDescriptionFa: 'نامشخص (UNKNOWN) — تعرفه رسمی حساب باید پیش از فعال‌سازی تایید شود',
    verifiedCostDescriptionEn: 'UNKNOWN — official account pricing must be verified before activation',
    activeInSmartRouter: false,
  },
];

export const FREE_OPEN_AI_MODELS: FreeOpenModelEntry[] = [
  {
    id: 'open-dorna-llama3-8b',
    modelId: 'partai/dorna-llama3-8b-instruct',
    nameFa: 'درنا ۸ بی (پارت AI)',
    nameEn: 'Dorna Llama 3 8B Instruct',
    accessCategory: 'OPEN_WEIGHT_MODEL',
    hostingProvider: 'Hugging Face (Self-Hosted Weights)',
    origin: 'IRANIAN',
    license: 'Llama 3 Community License',
    commercialUsePermitted: true,
    experimentalOnly: false,
    apiAvailable: false,
    actualCostLabelFa: 'وزن رایگان (هزینه سرور و GPU نامشخص / بر عهده میزبان)',
    actualCostLabelEn: 'Free weights (hosting/GPU cost depends on infrastructure)',
    quotaLabelFa: 'وابسته به سخت‌افزار خودمیزبان',
    quotaLabelEn: 'Depends on self-hosted hardware',
    persianCapability: 'NATIVE',
    officialUrl: 'https://huggingface.co/partai/dorna-llama3-8b-instruct',
    productionDependencyAllowed: true,
    lastVerifiedAt: '2026-12-21T00:00:00Z',
  },
  {
    id: 'open-maral-7b',
    modelId: 'MaralNN/maral-7b-alpha',
    nameFa: 'مارال ۷ بی آلفا',
    nameEn: 'Maral 7B Alpha',
    accessCategory: 'OPEN_WEIGHT_MODEL',
    hostingProvider: 'Hugging Face (Self-Hosted Weights)',
    origin: 'IRANIAN',
    license: 'Apache-2.0',
    commercialUsePermitted: true,
    experimentalOnly: false,
    apiAvailable: false,
    actualCostLabelFa: 'وزن رایگان تحت لایسنس Apache 2.0 (هزینه میزبانی جداگانه)',
    actualCostLabelEn: 'Free weights under Apache 2.0 (hosting cost separate)',
    quotaLabelFa: 'وابسته به سخت‌افزار خودمیزبان',
    quotaLabelEn: 'Depends on self-hosted hardware',
    persianCapability: 'NATIVE',
    officialUrl: 'https://huggingface.co/MaralNN/maral-7b-alpha',
    productionDependencyAllowed: true,
    lastVerifiedAt: '2026-12-21T00:00:00Z',
  },
  {
    id: 'open-hf-inference-free',
    modelId: 'Qwen/Qwen2.5-7B-Instruct',
    nameFa: 'کیوون ۲.۵ (استنتاج محدود Hugging Face)',
    nameEn: 'Qwen 2.5 7B (HF Serverless Tier)',
    accessCategory: 'FREE_HOSTED_INFERENCE',
    hostingProvider: 'Hugging Face Inference Providers',
    origin: 'PERSIAN_CAPABLE_GLOBAL',
    license: 'Apache-2.0',
    commercialUsePermitted: 'UNVERIFIED',
    experimentalOnly: true,
    apiAvailable: true,
    actualCostLabelFa: 'سهمیه محدود و موقت — تضمینی برای رایگان‌ماندن دائمی نیست',
    actualCostLabelEn: 'Limited temporary free allowance — not guaranteed permanently free',
    quotaLabelFa: 'نامشخص / محدودیت نرخ بر اساس پلن HF',
    quotaLabelEn: 'UNKNOWN / rate-limited by HF account tier',
    persianCapability: 'STRONG',
    officialUrl: 'https://huggingface.co/Qwen/Qwen2.5-7B-Instruct',
    productionDependencyAllowed: false,
    lastVerifiedAt: '2026-12-21T00:00:00Z',
  },
  {
    id: 'open-hf-spaces-zerogpu',
    modelId: 'huggingface-spaces/zerogpu-demo',
    nameFa: 'دموهای Hugging Face Spaces / ZeroGPU',
    nameEn: 'Hugging Face Spaces / ZeroGPU Demos',
    accessCategory: 'FREE_WEB_INTERFACE',
    hostingProvider: 'Hugging Face Spaces',
    origin: 'GLOBAL_OPEN',
    license: 'Per-Space Terms',
    commercialUsePermitted: false,
    experimentalOnly: true,
    apiAvailable: false,
    actualCostLabelFa: 'رایگان صرفاً برای آزمایش و دمو',
    actualCostLabelEn: 'Free strictly for demos and experimentation',
    quotaLabelFa: 'سهمیه اشتراکی GPU — برای تولید مجاز نیست',
    quotaLabelEn: 'Shared GPU quota — not permitted as production dependency',
    persianCapability: 'UNVERIFIED',
    officialUrl: 'https://huggingface.co/spaces',
    productionDependencyAllowed: false,
    lastVerifiedAt: '2026-12-21T00:00:00Z',
  },
  {
    id: 'open-openrouter-free-models',
    modelId: 'openrouter/free-tier-catalog',
    nameFa: 'مدل‌های برچسب‌دار :free در OpenRouter',
    nameEn: 'OpenRouter :free Catalog Models',
    accessCategory: 'FREE_TRIAL',
    hostingProvider: 'OpenRouter',
    origin: 'PERSIAN_CAPABLE_GLOBAL',
    license: 'Per-Model Terms',
    commercialUsePermitted: 'UNVERIFIED',
    experimentalOnly: true,
    apiAvailable: true,
    actualCostLabelFa: 'صفر صرفاً در فهرست لحظه‌ای — ممکن است دارای محدودیت حریم داده یا توقف باشد',
    actualCostLabelEn: 'Listed $0 only at snapshot time — may have retention or rate limits',
    quotaLabelFa: 'سهمیه محدود روزانه و در دقیقه (متغیر)',
    quotaLabelEn: 'Daily/RPM quota limits (subject to change)',
    persianCapability: 'UNVERIFIED',
    officialUrl: 'https://openrouter.ai/models?max_price=0',
    productionDependencyAllowed: false,
    lastVerifiedAt: '2026-12-21T00:00:00Z',
  },
  {
    id: 'open-fal-replicate-media',
    modelId: 'fal-ai/replicate-paid-media',
    nameFa: 'کاندیداهای تصویر و ویدیو (fal.ai / Replicate)',
    nameEn: 'Image & Video Candidates (fal.ai / Replicate)',
    accessCategory: 'PAID_API',
    hostingProvider: 'fal.ai / Replicate',
    origin: 'GLOBAL_OPEN',
    license: 'Per-Model / Commercial API Terms',
    commercialUsePermitted: 'UNVERIFIED',
    experimentalOnly: false,
    apiAvailable: true,
    actualCostLabelFa: 'نامشخص (UNKNOWN) — نیازمند حساب فعال و اعتبار سنجش‌شده',
    actualCostLabelEn: 'UNKNOWN — requires active account & verified pricing',
    quotaLabelFa: 'سهمیه محدود در پلن‌های Plus/Pro (غیرفعال برای Free)',
    quotaLabelEn: 'Limited quotas on Plus/Pro tiers (disabled on Free)',
    persianCapability: 'UNVERIFIED',
    officialUrl: 'https://fal.ai/models',
    productionDependencyAllowed: false,
    lastVerifiedAt: '2026-12-21T00:00:00Z',
  },
];

export type MediaEditOperation =
  | 'REMOVE_BG'
  | 'INPAINT'
  | 'UPSCALE'
  | 'FACE_RESTORE'
  | 'PROMPT_EDIT'
  | 'IMAGE_TO_VIDEO'
  | 'VIDEO_EDIT'
  | 'VIDEO_SUBTITLE_DUB';

export type MediaConnectorKind =
  | 'OPEN_WEIGHT_SELF_HOSTED'
  | 'IRANIAN_FREE_API'
  | 'IRANIAN_PAID_API'
  | 'OFFICIAL_WEB_TOOL';

export interface FreeMediaEditEngineEntry {
  id: string;
  code: string;
  nameFa: string;
  nameEn: string;
  kind: MediaConnectorKind;
  mediaType: 'IMAGE' | 'VIDEO' | 'BOTH';
  operations: MediaEditOperation[];
  license: string;
  commercialUsePermitted: boolean | 'UNVERIFIED';
  costNoteFa: string;
  costNoteEn: string;
  setupHintFa: string;
  setupHintEn: string;
  officialUrl: string;
  dockerHint: string | null;
  requiresGpu: boolean;
  experimentalOnly: boolean;
  lastVerifiedAt: string;
}

/**
 * Verified open-weight / free-license image and video editing engines.
 * No API license fee when self-hosted; hardware/server cost belongs to the operator.
 */
export const DEFAULT_FREE_MEDIA_EDIT_ENGINES: FreeMediaEditEngineEntry[] = [
  {
    id: 'media-eng-rembg',
    code: 'rembg',
    nameFa: 'Rembg — حذف خودکار پس‌زمینه',
    nameEn: 'Rembg — Background Removal',
    kind: 'OPEN_WEIGHT_SELF_HOSTED',
    mediaType: 'IMAGE',
    operations: ['REMOVE_BG'],
    license: 'MIT',
    commercialUsePermitted: true,
    costNoteFa: 'نرم‌افزار رایگان (بدون هزینه API)؛ قابل اجرا روی CPU یا GPU خودمیزبان.',
    costNoteEn: 'Free MIT-licensed software (zero API fee); runs on self-hosted CPU or GPU.',
    setupHintFa: 'پس از راه‌اندازی سرویس HTTP، نشانی آن را در بخش «اتصال سرویس دلخواه» ثبت کنید.',
    setupHintEn: 'Deploy the HTTP service and register its base URL in the Plug-in Connector panel.',
    officialUrl: 'https://github.com/danielgatis/rembg',
    dockerHint: 'docker run -p 7000:7000 danielgatis/rembg s',
    requiresGpu: false,
    experimentalOnly: false,
    lastVerifiedAt: '2026-12-21T00:00:00Z',
  },
  {
    id: 'media-eng-realesrgan',
    code: 'real-esrgan',
    nameFa: 'Real-ESRGAN — افزایش کیفیت ۴ برابری',
    nameEn: 'Real-ESRGAN — 4x Image & Video Upscaler',
    kind: 'OPEN_WEIGHT_SELF_HOSTED',
    mediaType: 'BOTH',
    operations: ['UPSCALE', 'FACE_RESTORE'],
    license: 'BSD-3-Clause',
    commercialUsePermitted: true,
    costNoteFa: 'وزن و کد رایگان (BSD-3-Clause)؛ بدون محدودیت سهمیه خارجی.',
    costNoteEn: 'Free weights and code (BSD-3-Clause); no external quota limits.',
    setupHintFa: 'مناسب سرور GPU داخل ایران برای شفاف‌سازی عکس محصولات و ویدیوهای قدیمی.',
    setupHintEn: 'Ideal for domestic GPU hosting to upscale product photos and video frames.',
    officialUrl: 'https://github.com/xinntao/Real-ESRGAN',
    dockerHint: null,
    requiresGpu: true,
    experimentalOnly: false,
    lastVerifiedAt: '2026-12-21T00:00:00Z',
  },
  {
    id: 'media-eng-lama',
    code: 'lama-inpaint',
    nameFa: 'LaMa / IOPaint — حذف اشیاء و ترمیم تصویر',
    nameEn: 'LaMa / IOPaint — Object Removal & Inpainting',
    kind: 'OPEN_WEIGHT_SELF_HOSTED',
    mediaType: 'IMAGE',
    operations: ['INPAINT'],
    license: 'Apache-2.0',
    commercialUsePermitted: true,
    costNoteFa: 'رایگان تحت لایسنس Apache 2.0؛ مناسب حذف واترمارک، متن و اشیاء مزاحم.',
    costNoteEn: 'Free under Apache 2.0; ideal for clean object removal and inpainting.',
    setupHintFa: 'امکان اجرا به‌صورت سرویس داخلی REST و اتصال مستقیم به همین هاب.',
    setupHintEn: 'Run as an internal REST server and plug directly into this hub.',
    officialUrl: 'https://github.com/Sanster/IOPaint',
    dockerHint: 'pip install iopaint && iopaint start --model=lama --port=8080',
    requiresGpu: false,
    experimentalOnly: false,
    lastVerifiedAt: '2026-12-21T00:00:00Z',
  },
  {
    id: 'media-eng-ffmpeg',
    code: 'ffmpeg',
    nameFa: 'FFmpeg — برش، زیرنویس فارسی و تغییر سایز ویدیو',
    nameEn: 'FFmpeg — Video Trim, Resize & Subtitles',
    kind: 'OPEN_WEIGHT_SELF_HOSTED',
    mediaType: 'VIDEO',
    operations: ['VIDEO_EDIT', 'VIDEO_SUBTITLE_DUB'],
    license: 'LGPL-2.1+ / GPL-2.0+',
    commercialUsePermitted: true,
    costNoteFa: 'کاملاً رایگان و بدون نیاز به GPU؛ سریع‌ترین گزینه برای پردازش ویدیو ریلز و استوری.',
    costNoteEn: 'Free CPU-friendly video engine; fastest option for Reels/Shorts editing pipelines.',
    setupHintFa: 'مناسب ترکیب با خروجی صوت و زیرنویس فارسی جهت رندر نهایی ویدیو.',
    setupHintEn: 'Pairs cleanly with Persian subtitles and voiceover tracks for automated video rendering.',
    officialUrl: 'https://ffmpeg.org',
    dockerHint: null,
    requiresGpu: false,
    experimentalOnly: false,
    lastVerifiedAt: '2026-12-21T00:00:00Z',
  },
  {
    id: 'media-eng-instruct-pix2pix',
    code: 'instruct-pix2pix',
    nameFa: 'InstructPix2Pix — ویرایش تصویر با دستور متنی',
    nameEn: 'InstructPix2Pix — Prompt-Guided Image Editing',
    kind: 'OPEN_WEIGHT_SELF_HOSTED',
    mediaType: 'IMAGE',
    operations: ['PROMPT_EDIT'],
    license: 'CreativeML Open RAIL-M',
    commercialUsePermitted: 'UNVERIFIED',
    costNoteFa: 'وزن‌های متن‌باز رایگان (نیازمند بررسی شرایط CreativeML و GPU اختصاصی).',
    costNoteEn: 'Free open weights (review CreativeML Open RAIL-M terms; requires GPU).',
    setupHintFa: 'برای بهترین کیفیت، دستور فارسی ابتدا به انگلیسی فنی ترجمه و سپس ارسال می‌شود.',
    setupHintEn: 'Works best when Persian edit instructions are translated cleanly prior to dispatch.',
    officialUrl: 'https://huggingface.co/timbrooks/instruct-pix2pix',
    dockerHint: null,
    requiresGpu: true,
    experimentalOnly: true,
    lastVerifiedAt: '2026-12-21T00:00:00Z',
  },
  {
    id: 'media-eng-liveportrait',
    code: 'liveportrait',
    nameFa: 'LivePortrait — متحرک‌سازی چهره و تصویر به ویدیو',
    nameEn: 'LivePortrait — Portrait Animation & Image-to-Video',
    kind: 'OPEN_WEIGHT_SELF_HOSTED',
    mediaType: 'VIDEO',
    operations: ['IMAGE_TO_VIDEO'],
    license: 'MIT',
    commercialUsePermitted: true,
    costNoteFa: 'رایگان تحت لایسنس MIT (آزمایشی — نیازمند GPU و بررسی رضایت صاحب تصویر).',
    costNoteEn: 'Free under MIT (experimental — requires GPU and likeness consent controls).',
    setupHintFa: 'صرفاً برای آزمایش کنترل‌شده با رعایت حریم خصوصی و رضایت صاحب چهره.',
    setupHintEn: 'Use only with explicit consent controls and privacy safeguards.',
    officialUrl: 'https://github.com/KwaiVGI/LivePortrait',
    dockerHint: null,
    requiresGpu: true,
    experimentalOnly: true,
    lastVerifiedAt: '2026-12-21T00:00:00Z',
  },
];

