import { randomUUID } from 'node:crypto';
import type { DataStore } from '../database/types.js';
import type { AuditLogService } from '../audit-logs/service.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import { AppError } from '../configuration/errors.js';

export type GoldenScriptCategory =
  | 'PROMPT_ENGINEERING'
  | 'MONETIZATION'
  | 'ACADEMIC_WRITING'
  | 'LEGAL_CORPORATE'
  | 'CODING_ARCHITECTURE'
  | 'STUDIO_MEDIA'
  | 'FINANCIAL_GROWTH';

export interface GoldenAiScript {
  id: string;
  titleFa: string;
  titleEn: string;
  category: GoldenScriptCategory;
  categoryLabelFa: string;
  categoryLabelEn: string;
  efficiencyBoostFa: string;
  efficiencyBoostEn: string;
  recommendedModels: string[];
  masterScriptFa: string;
  masterScriptEn: string;
  parameters: Array<{ key: string; labelFa: string; labelEn: string; defaultValue: string }>;
  sampleUsageFa: string;
  usageCount: number;
  badgeLabel: string;
}

const GOLDEN_SCRIPTS_CATALOG: GoldenAiScript[] = [
  {
    id: 'script-meta-prompt-architect',
    titleFa: 'اسکریپت مهندسی پرامپت سطح استاد (Master Meta-Prompting)',
    titleEn: 'Master Meta-Prompting Engine',
    category: 'PROMPT_ENGINEERING',
    categoryLabelFa: 'مهندسی پرامپت و حداکثر IQ',
    categoryLabelEn: 'Meta-Prompting & Max IQ',
    efficiencyBoostFa: 'افزایش ۱۰ برابری دقت، حذف توهمات مدل و استخراج عمیق‌ترین استدلال تحلیلی',
    efficiencyBoostEn: '10x reasoning depth, eliminates hallucinations, forces chain-of-thought decomposition.',
    recommendedModels: ['Claude 3.5 Sonnet', 'DeepSeek R1', 'GPT-4o', 'Gemini 2.5 Pro'],
    parameters: [
      { key: 'TOPIC', labelFa: 'موضوع یا هدف پروژه', labelEn: 'Topic or Goal', defaultValue: 'طراحی استراتژی هوش مصنوعی' },
      { key: 'OUTPUT_FORMAT', labelFa: 'فرمت خروجی مطلوب', labelEn: 'Desired Output Format', defaultValue: 'جدول تحلیلی و سند اجرایی مرحله‌به‌مرحله' },
    ],
    masterScriptFa: `شما یک مهندس ارشد فرامدل و دانشمند ارشد هوش مصنوعی هستید.
من می‌خواهم در خصوص «{{TOPIC}}» به بالاترین سطح خروجی کیفی دست پیدا کنم.
لطفاً پیش از ارائه هرگونه پاسخ، مراحل زیر را گام‌به‌گام در ذهن خود انجام دهید (Chain of Thought):
۱. تمام فرضیات پنهان، ابهامات و زوایای مغفول‌مانده در این موضوع را شفاف کنید.
۲. با متدولوژی تفکر از اصول اولیه (First Principles Thinking)، مسئله را به عناصر بنیادین تجزیه کنید.
۳. سه سناریوی متضاد و چالش‌برانگیز در این رابطه را بررسی و نقاط ریسک را احصا نمایید.
۴. پاسخ نهایی را در قالب «{{OUTPUT_FORMAT}}» با نهایت دقت، بدون کلی‌گویی و با فرمول‌های اجرایی، اعداد تخمینی و استانداردهای جهانی ارائه فرمایید.`,
    masterScriptEn: `You are an elite Meta-Prompt Engineer and Principal AI Scientist.
Regarding the topic of "{{TOPIC}}", I need the maximum cognitive depth and flawless reasoning.
Before generating the final output, execute these internal steps:
1. Deconstruct all hidden assumptions, blind spots, and boundary constraints.
2. Apply First Principles Thinking to isolate fundamental variables.
3. Stress-test three adversarial scenarios and outline mitigation vectors.
4. Formulate the final deliverable formatted as "{{OUTPUT_FORMAT}}" with concrete metrics, zero fluff, and production-ready depth.`,
    sampleUsageFa: 'مناسب برای تدوین نقشه راه‌های حساس، معماری سیستم و پروژه‌های میلیاردی.',
    usageCount: 2340,
    badgeLabel: 'شاهکار فرامدل',
  },
  {
    id: 'script-viral-monetization-funnel',
    titleFa: 'اسکریپت سناریونویسی و قیف فروش پولساز (Viral Monetization Funnel)',
    titleEn: 'Viral Monetization & Copy Funnel Script',
    category: 'MONETIZATION',
    categoryLabelFa: 'پولسازی و فروش تضمینی',
    categoryLabelEn: 'Monetization & Sales Copy',
    efficiencyBoostFa: 'تبدیل مخاطب سرد به خریدار قطعی با تکنیک‌های روانشناسی عصبی-بازاریابی',
    efficiencyBoostEn: 'Converts cold audiences into eager buyers through neuromarketing hook frameworks.',
    recommendedModels: ['GPT-4o', 'Claude 3.5 Sonnet', 'Dorna 8B'],
    parameters: [
      { key: 'PRODUCT_SERVICE', labelFa: 'محصول یا خدمت شما', labelEn: 'Product or Service', defaultValue: 'سرورهای ابری GPU و استودیو هوش مصنوعی' },
      { key: 'TARGET_AUDIENCE', labelFa: 'مخاطب هدف', labelEn: 'Target Audience', defaultValue: 'استودیوهای تولید ویدیو و طراحان' },
    ],
    masterScriptFa: `شما نابغه کپی‌رایتینگ تحلیلی و متخصص قیف‌های فروش با بازدهی بالا (High-Converting Funnel) هستید.
برای محصول «{{PRODUCT_SERVICE}}» با جامعه مخاطبان «{{TARGET_AUDIENCE}}»، یک بسته محتوای پولساز و روان‌شناختی به شرح زیر خلق کنید:
۱. سه قلاب ذهنی شوکه‌کننده (Pattern-Interrupt Hooks) که توجه مخاطب را در ۳ ثانیه اول قفل کند.
۲. بازآفرینی درد عمیق فعلی مخاطب (Agitation) و هزینه‌های گزاف پنهانی که هم‌اکنون به خاطر نداشتن این راهکار متحمل می‌شود.
۳. معرفی محصول به عنوان تنها پل رهایی و میانبر قطعی، همراه با پیشنهاد مقاومت‌ناپذیر (Grand Slam Offer).
۴. فراخوان به اقدام (CTA) فوری با ایجاد اضطرار منطقی (Urgency) و گارانتی ریسک صفر.`,
    masterScriptEn: `You are a world-class Direct-Response Copywriter and Neuromarketing Strategist.
For the product "{{PRODUCT_SERVICE}}" addressing "{{TARGET_AUDIENCE}}", craft a high-converting conversion funnel:
1. Three disruptive pattern-interrupt hooks capturing attention within 3 seconds.
2. Agitation of the audience's bleeding-neck problem and hidden operational costs.
3. Position the product as the undeniable Grand Slam Offer with zero risk.
4. An urgent call-to-action (CTA) with authentic scarcity.`,
    sampleUsageFa: 'ایجاد کمپین‌های فروش، سناریوهای اینستاگرام، ریلز، لندینگ پیج و ایمیل مارکتینگ.',
    usageCount: 1890,
    badgeLabel: 'پولساز فوق‌العاده',
  },
  {
    id: 'script-high-stake-legal-analysis',
    titleFa: 'اسکریپت ممیزی حقوقی و خنثی‌سازی ریسک قراردادها (Legal Fortress)',
    titleEn: 'High-Stakes Legal Fortress Auditor',
    category: 'LEGAL_CORPORATE',
    categoryLabelFa: 'حقوقی و داوری قراردادها',
    categoryLabelEn: 'Legal & Risk Audit',
    efficiencyBoostFa: 'شناسایی بندهای دام، تضامین نامتقارن و ایجاد مصونیت حقوقی در معاملات',
    efficiencyBoostEn: 'Identifies toxic penalty clauses, asymmetrical liabilities, and contract traps.',
    recommendedModels: ['DeepSeek R1', 'OpenRouter Claude', 'Dorna PartAI'],
    parameters: [
      { key: 'CONTRACT_TYPE', labelFa: 'نوع قرارداد', labelEn: 'Contract Type', defaultValue: 'قرارداد مشارکت در توسعه نرم‌افزار و هوش مصنوعی' },
      { key: 'CLIENT_ROLE', labelFa: 'جایگاه شما در قرارداد', labelEn: 'Your Role in Contract', defaultValue: 'توسعه‌دهنده و پیمانکار ارشد' },
    ],
    masterScriptFa: `شما مستشار عالی‌رتبه حقوقی و وکیل تراز اول بین‌المللی با تسلط کامل بر حقوق تجارت، قانون مدنی و داوری تجاری هستید.
با توجه به اینکه جایگاه موکل در این قرارداد «{{CLIENT_ROLE}}» در یک «{{CONTRACT_TYPE}}» است:
۱. متن قرارداد را کلمه به کلمه برای کشف «بندهای سمی»، تضامین بانکی یکطرفه و تعهدات غیرقابل پیش‌بینی اسکن کنید.
۲. سقف مسئولیت مالی (Cap on Liability) و شرایط وقوع فورس‌ماژور را متناسب با نوسانات ارزی و قطعی زیرساخت بهینه‌سازی کنید.
۳. بند حل‌وفصل اختلافات را به داوری سریع و تخصصی متمرکز کنید و پیش‌نویس ماده قانونی جایگزین را به صورت شفاف و نفوذناپذیر تدوین نمایید.`,
    masterScriptEn: `You are a Senior Corporate Legal Counsel and Arbitration Expert.
Representing "{{CLIENT_ROLE}}" in a "{{CONTRACT_TYPE}}":
1. Audit all clauses for toxic asymmetric liabilities, penalty traps, and IP forfeiture risks.
2. Formulate bulletproof indemnity caps and infrastructure force-majeure provisions.
3. Draft airtight replacement clauses safeguarding client assets and operational continuity.`,
    sampleUsageFa: 'ممیزی قراردادهای سرمایه‌گذاری، پیمانکاری، استارتاپی و عدم افشای اطلاعات (NDA).',
    usageCount: 1540,
    badgeLabel: 'سپر حقوقی',
  },
  {
    id: 'script-scholarly-academic-essay',
    titleFa: 'اسکریپت نگارش مقالات علمی-پژوهشی و متون فاخر (Scholarly Synthesis)',
    titleEn: 'Scholarly Academic & Literary Synthesis',
    category: 'ACADEMIC_WRITING',
    categoryLabelFa: 'نگارش آکادمیک و متون ادبی',
    categoryLabelEn: 'Scholarly Research',
    efficiencyBoostFa: 'حذف واژگان تکراری، استوارسازی ساختار متن و ارتقای مقاله به تراز ژورنال‌های ISI',
    efficiencyBoostEn: 'Transforms drafts into high-impact academic discourse with rigorous methodology.',
    recommendedModels: ['Dorna PartAI', 'Claude 3.5 Sonnet', 'Maral 7B'],
    parameters: [
      { key: 'RESEARCH_TOPIC', labelFa: 'موضوع مقاله یا متن', labelEn: 'Research Subject', defaultValue: 'تاثیر مدل‌های زبانی فارسی بر بهره‌وری سیستم‌های قضایی' },
      { key: 'TARGET_STYLE', labelFa: 'سبک نگارش', labelEn: 'Target Style', defaultValue: 'مقاله علمی پژوهشی با بیان فاخر آکادمیک' },
    ],
    masterScriptFa: `شما یک دانشمند برجسته، ویراستار متون تراز اول دانشگاهی و ادیب مسلط به زبان و ادبیات فارسی و استانداردهای پژوهشی هستید.
درباره موضوع «{{RESEARCH_TOPIC}}» و در قالب «{{TARGET_STYLE}}»:
۱. مقدمه‌ای اثرگذار با مدل ساختاری قیفی (از بستر عمومی موضوع تا صورت‌بندی دقیق شکاف پژوهشی) تدوین کنید.
۲. بیان مسئله، چارچوب روش‌شناسی (Methodology) و نوآوری کلیدی تحقیق را بدون حشو و اضافات بنویسید.
۳. واژگان را از منظر دقت لغوی، انسجام دستوری و تناسب با هنجارهای علمی صیقل دهید تا شایسته چاپ در برترین ژورنال‌ها باشد.`,
    masterScriptEn: `You are an Academic Peer-Reviewer and Senior Scholarly Essayist.
For the topic "{{RESEARCH_TOPIC}}" in "{{TARGET_STYLE}}":
1. Compose a rigorous introduction establishing the research gap and theoretical framework.
2. Articulate the methodology and novel contributions with precise scholarly vocabulary.
3. Eliminate redundant syntax and elevate tone to peer-reviewed international publication standards.`,
    sampleUsageFa: 'تدوین مقالات ISI، رساله‌های دکتری، کتاب‌های تخصصی و نامه‌های اداری حساس.',
    usageCount: 1670,
    badgeLabel: 'پژوهش تراز اول',
  },
  {
    id: 'script-senior-fullstack-debugger',
    titleFa: 'اسکریپت معمار ارشد سیستم و دیباگر خودکار کد (System Architect & Debugger)',
    titleEn: 'Senior Architect & Zero-Flaw Debugger',
    category: 'CODING_ARCHITECTURE',
    categoryLabelFa: 'معماری نرم‌افزار و کدنویسی',
    categoryLabelEn: 'Software Architecture',
    efficiencyBoostFa: 'کشف باگ‌های حافظه، ریسک‌های امنیتی OWASP و بهینه‌سازی سرعت تا ۳۰۰٪',
    efficiencyBoostEn: 'Pinpoints memory leaks, race conditions, OWASP vulnerabilities, and 3x performance optimizations.',
    recommendedModels: ['Claude 3.5 Sonnet', 'GPT-4o', 'DeepSeek Coder'],
    parameters: [
      { key: 'TECH_STACK', labelFa: 'استک فنی و زبان', labelEn: 'Tech Stack', defaultValue: 'TypeScript, React 19, FastAPI, PostgreSQL' },
      { key: 'PROBLEM_STATEMENT', labelFa: 'چالش یا کد مورد نظر', labelEn: 'Problem or Code Snippet', defaultValue: 'بهینه‌سازی کوئری‌های همزمان با ردیس و جلوگیری از Deadlock' },
    ],
    masterScriptFa: `شما معمار ارشد نرم‌افزار با سابقه مدیریت سیستم‌های مقیاس‌بالا (High-Throughput Distributed Systems) هستید.
با توجه به استک فنی «{{TECH_STACK}}» و چالش «{{PROBLEM_STATEMENT}}»:
۱. معماری فعلی را از منظر پیچیدگی زمانی، الگوهای طراحی و آسیب‌پذیری‌های امنیتی بررسی کنید.
۲. ریشه اصلی خطا یا افت کارایی (Root Cause) را با اثبات منطقی تشریح کنید.
۳. نسخه نهایی کد را به صورت کامل، تایپ‌شده (Strict TypeScript)، دارای کامنت‌های مستندسازی و هندلینگ استثنائات ارائه دهید.`,
    masterScriptEn: `You are a Principal Software Architect specializing in high-throughput distributed systems.
Given stack "{{TECH_STACK}}" and challenge "{{PROBLEM_STATEMENT}}":
1. Audit architecture for time complexity, design pattern misuse, and security vectors.
2. Isolate the exact root cause with rigorous mechanical sympathy.
3. Deliver the complete, production-grade, strictly typed solution with comprehensive error handling.`,
    sampleUsageFa: 'حل خطاهای پیچیده سرور، بازطراحی دیتابیس، ایمن‌سازی API و تست‌نویسی خودکار.',
    usageCount: 2890,
    badgeLabel: 'معمار کد',
  },
  {
    id: 'script-hollywood-cinematic-visual',
    titleFa: 'اسکریپت تولید پرامپت‌های سینمایی هالیوودی (Hollywood Cinematic Vision)',
    titleEn: 'Hollywood Cinematic Vision & Flux Prompt Generator',
    category: 'STUDIO_MEDIA',
    categoryLabelFa: 'تصویر و ویدیوی هوش مصنوعی',
    categoryLabelEn: 'Generative Media & Flux',
    efficiencyBoostFa: 'تنظیم متغیرهای لنز، نورپردازی Volumetric، زاویه دوربین و رنگ‌آمیزی حرفه‌ای',
    efficiencyBoostEn: 'Engineers precise anamorphic lenses, volumetric lighting, and color grading prompts.',
    recommendedModels: ['Flux.1 Pro', 'Stable Diffusion XL', 'Midjourney v6', 'Wan2.1'],
    parameters: [
      { key: 'SCENE_CONCEPT', labelFa: 'ایده صحنه یا سوژه', labelEn: 'Scene Concept', defaultValue: 'استودیو مدرن هوش مصنوعی در برج میلاد هنگام غروب آفتاب با انعکاس نور نئون' },
      { key: 'MOOD_LIGHTING', labelFa: 'اتمسفر و نورپردازی', labelEn: 'Mood & Lighting', defaultValue: 'سینمایی، نور نئون سایبرپانک با کنتراست بالا و مه رقیق' },
    ],
    masterScriptFa: `یک پرامپت استودیویی فوق‌العاده با رزولوشن 8K برای مدل‌های تصویرسازی (Flux.1 / Midjourney) و ویدیو (Wan2.1 / Sora) پیرامون «{{SCENE_CONCEPT}}» با اتمسفر «{{MOOD_LIGHTING}}» خلق کنید:
شامل:
- مشخصات لنز: 35mm Anamorphic Lens, f/1.4 aperture, shallow depth of field.
- نورپردازی: Volumetric cinematic lighting, ray-tracing, golden hour neon rim light.
- جزئیات سنسور: Kodak Vision3 500T color grade, hyper-realistic micro-textures, 8k octane render.
- پارامترهای منفی (Negative Prompt) دقیق برای حذف هرگونه اعوجاج، دست‌های ناقص یا بلور ناخواسته.`,
    masterScriptEn: `Craft an ultra-photorealistic 8K cinematic prompt for Flux.1, Midjourney v6, and Wan2.1 video based on "{{SCENE_CONCEPT}}" with mood "{{MOOD_LIGHTING}}":
Include exact anamorphic focal lengths, 35mm aperture, volumetric neon rim lighting, Octane render textures, and strict negative prompts eliminating blur and distortion.`,
    sampleUsageFa: 'تولید تصاویر پوستر، کارهای تبلیغاتی، کاور موزیک، انیمیشن و رندرهای معماری.',
    usageCount: 3120,
    badgeLabel: 'کیفیت سینمایی',
  },
];

const GOLDEN_SCRIPTS_STORAGE_KEY = 'lab_store.iranian_ai_hub.golden_scripts.v1';

export class GoldenAiScriptsService {
  constructor(
    private store: DataStore | null,
    private providers: ProviderRegistry | null,
    private audit: AuditLogService | null,
    private memoryScripts: GoldenAiScript[] = [...GOLDEN_SCRIPTS_CATALOG]
  ) {}

  private async loadScripts(): Promise<GoldenAiScript[]> {
    if (!this.store) return this.memoryScripts;
    const cfg = await this.store.findSystemConfig(GOLDEN_SCRIPTS_STORAGE_KEY);
    if (!cfg || !Array.isArray(cfg.valueJson) || cfg.valueJson.length === 0) {
      return this.memoryScripts;
    }
    return cfg.valueJson as GoldenAiScript[];
  }

  private async saveScripts(items: GoldenAiScript[]): Promise<void> {
    if (!this.store) {
      this.memoryScripts.length = 0;
      this.memoryScripts.push(...items);
      return;
    }
    await this.store.upsertSystemConfig({
      key: GOLDEN_SCRIPTS_STORAGE_KEY,
      category: 'OPERATIONS',
      valueJson: items,
      description: 'Golden AI Master Prompts and High-Yield Scripts Catalog',
      isSensitive: false,
      updatedByUserId: null,
    });
  }

  public async listScripts(category?: string): Promise<GoldenAiScript[]> {
    const all = await this.loadScripts();
    if (!category || category === 'ALL') return all;
    return all.filter((s) => s.category === category);
  }

  public async trackUsage(scriptId: string): Promise<void> {
    const all = await this.loadScripts();
    const script = all.find((s) => s.id === scriptId);
    if (script) {
      script.usageCount = (script.usageCount || 0) + 1;
      await this.saveScripts(all);
    }
  }

  public async executeScriptWithCustomInputs(
    scriptId: string,
    inputs: Record<string, string>,
    locale: 'fa' | 'en' = 'fa'
  ): Promise<{ resolvedPrompt: string; script: GoldenAiScript }> {
    const all = await this.loadScripts();
    const script = all.find((s) => s.id === scriptId);
    if (!script) {
      throw new AppError(404, 'NOT_FOUND', 'Golden script not found.');
    }

    let template = locale === 'fa' ? script.masterScriptFa : script.masterScriptEn;

    script.parameters.forEach((param) => {
      const val = inputs[param.key] || param.defaultValue;
      template = template.replaceAll(`{{${param.key}}}`, val);
    });

    await this.trackUsage(scriptId);

    return {
      resolvedPrompt: template,
      script,
    };
  }
}
