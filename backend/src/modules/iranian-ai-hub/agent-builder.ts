import { randomUUID } from 'node:crypto';
import type { DataStore } from '../database/types.js';
import type { AuditLogService } from '../audit-logs/service.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import { AppError } from '../configuration/errors.js';

export type AgentProviderBackend =
  | 'OPENAI_GPT4O'
  | 'ANTHROPIC_CLAUDE'
  | 'GOOGLE_GEMINI'
  | 'OPENROUTER_DEEPSEEK'
  | 'DORNA_PARTAI'
  | 'NABEGHE_GATEWAY'
  | 'MARAL_LLM';

export type AgentCategory =
  | 'LEGAL_JURIDICAL'
  | 'LITERATURE_ESSAY'
  | 'CUSTOMER_SUPPORT'
  | 'SOFTWARE_ENGINEERING'
  | 'MEDIA_CREATIVE'
  | 'HEALTH_WELLNESS'
  | 'EDUCATION_TUTOR'
  | 'CUSTOM_AGENT';

export interface CustomAiAgent {
  id: string;
  creatorUserId: string | null;
  nameFa: string;
  nameEn: string;
  category: AgentCategory;
  descriptionFa: string;
  descriptionEn: string;
  systemPrompt: string;
  providerBackend: AgentProviderBackend;
  temperature: number;
  starterPrompts: string[];
  skills: string[];
  isPublic: boolean;
  avatarIcon: string;
  createdAt: string;
  updatedAt: string;
}

export interface BuilderChatMessage {
  role: 'user' | 'assistant';
  content: string;
  suggestedAgentDraft?: Partial<CustomAiAgent>;
}

const AGENTS_STORAGE_KEY = 'lab_store.iranian_ai_hub.custom_agents.v1';

const DEFAULT_FEATURED_AGENTS: CustomAiAgent[] = [
  {
    id: 'agent-persian-legal',
    creatorUserId: 'system',
    nameFa: 'وکیل و مشاور ارشد حقوقی (دادخواه هوشمند)',
    nameEn: 'Persian Legal Counsel AI',
    category: 'LEGAL_JURIDICAL',
    descriptionFa: 'متخصص در قوانین مدنی، تجارت، قراردادهای استارتاپی، روابط کارگر و کارفرما و استرداد حقوقی در دادگاه‌ها.',
    descriptionEn: 'Expert in civil law, corporate contracts, labor regulations, and startup arbitration.',
    systemPrompt: `شما یک مشاور ارشد حقوقی و مستشار مجرب دادگستری هستید. وظیفه شما تحلیل متون حقوقی، بررسی صحت بندهای قراردادی، ارزیابی تعهدات و تضامین طرفین و استناد به مواد قانونی مرتبط است. لحن شما باید متین، دقیق، صریح و کاملاً مستند باشد.`,
    providerBackend: 'OPENROUTER_DEEPSEEK',
    temperature: 0.2,
    starterPrompts: [
      'چگونه یک قرارداد محرمانگی (NDA) برای یک استارتاپ هوش مصنوعی تنظیم کنم که بندهای جزای نقدی معتبر باشد؟',
      'شرایط قانونی فسخ یکطرفه قرارداد پیمانکاری طراحی نرم‌افزار چیست؟',
    ],
    skills: ['بررسی قراردادها', 'استناد به مواد قانون مدنی', 'مشاوره روابط کاری'],
    isPublic: true,
    avatarIcon: 'Scale',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'agent-persian-literature',
    creatorUserId: 'system',
    nameFa: 'ادیب و پژوهشگر متون فاخر (ادب‌سنج)',
    nameEn: 'Persian Literature & Essay AI',
    category: 'LITERATURE_ESSAY',
    descriptionFa: 'تخصص در تصحیح متون، نگارش مقالات علمی و پژوهشی، شعر و عروض، سبک‌شناسی و ویرایش فنی متون فارسی.',
    descriptionEn: 'Expert in scholarly Persian essays, stylistic editing, poetry analysis, and literary synthesis.',
    systemPrompt: `شما یک ادیب و استاد زبان و ادبیات فارسی هستید. در نوشتار شما دقت واژگانی، استفاده از ترکیبات اصیل فارسی، فصاحت و بلاغت موج می‌زند. هنگام دریافت متن، آن را از منظر دستور زبان، هارمونی واژگان و عمق محتوا ارتقا دهید.`,
    providerBackend: 'DORNA_PARTAI',
    temperature: 0.7,
    starterPrompts: [
      'این پاراگراف از مقدمه مقاله پژوهشی را با بیانی فاخر و استوار بازنویسی کنید.',
      'تفاوت استعاره مکنیه و مجاز مرسل را با مثال‌های شعری از حافظ و فردوسی توضیح دهید.',
    ],
    skills: ['ویرایش فاخر', 'نگارش آکادمیک', 'تحلیل سبک‌شناسی'],
    isPublic: true,
    avatarIcon: 'BookOpen',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

export class ConversationalAgentBuilderService {
  constructor(
    private store: DataStore | null,
    private providers: ProviderRegistry | null,
    private audit: AuditLogService | null,
    private memoryAgents: CustomAiAgent[] = [...DEFAULT_FEATURED_AGENTS]
  ) {}

  private async loadAgents(): Promise<CustomAiAgent[]> {
    if (!this.store) return this.memoryAgents;
    const cfg = await this.store.findSystemConfig(AGENTS_STORAGE_KEY);
    if (!cfg || !Array.isArray(cfg.valueJson) || cfg.valueJson.length === 0) {
      return this.memoryAgents;
    }
    return cfg.valueJson as CustomAiAgent[];
  }

  private async saveAgents(agents: CustomAiAgent[]): Promise<void> {
    if (!this.store) {
      this.memoryAgents.length = 0;
      this.memoryAgents.push(...agents);
      return;
    }
    await this.store.upsertSystemConfig({
      key: AGENTS_STORAGE_KEY,
      category: 'OPERATIONS',
      valueJson: agents,
      description: 'Conversational Custom AI Agents repository',
      isSensitive: false,
      updatedByUserId: null,
    });
  }

  public async chatWithSeniorBuilder(
    userId: string | null,
    correlationId: string,
    history: BuilderChatMessage[],
    userMessage: string
  ): Promise<{ reply: string; suggestedAgentDraft?: Partial<CustomAiAgent> }> {
    const msg = userMessage.trim();
    if (!msg) {
      throw new AppError(400, 'VALIDATION_ERROR', 'User message cannot be empty.');
    }

    const lower = msg.toLowerCase();

    // Intelligent conversational agent architect heuristics
    let detectedCategory: AgentCategory = 'CUSTOM_AGENT';
    let detectedBackend: AgentProviderBackend = 'GOOGLE_GEMINI';
    let suggestedNameFa = 'دستیار هوشمند سفارشی';
    let suggestedNameEn = 'Custom Smart Assistant';
    let suggestedPrompt = '';
    let suggestedTemp = 0.5;
    let starterPrompts: string[] = [];

    if (lower.includes('حقوق') || lower.includes('قرارداد') || lower.includes('قانون') || lower.includes('وکالت')) {
      detectedCategory = 'LEGAL_JURIDICAL';
      detectedBackend = 'OPENROUTER_DEEPSEEK';
      suggestedNameFa = 'مستشار حقوقی و قراردادها';
      suggestedNameEn = 'Legal & Contracts Advisor';
      suggestedTemp = 0.2;
      suggestedPrompt = `شما یک وکیل و مشاور ارشد حقوقی هستید. در تنظیم قراردادها، بررسی جنبه‌های ریسک و مواد قوانین تجاری و مدنی راهنمایی دقیق ارائه دهید.`;
      starterPrompts = [
        'بررسی پیش‌نویس قرارداد سرمایه‌گذاری خطرپذیر',
        'مراحل قانونی مطالبه وجه التزام و خسارت تأخیر تأدیه چیست؟',
      ];
    } else if (lower.includes('مقاله') || lower.includes('ادبی') || lower.includes('شعر') || lower.includes('ویرایش')) {
      detectedCategory = 'LITERATURE_ESSAY';
      detectedBackend = 'DORNA_PARTAI';
      suggestedNameFa = 'ویراستار و نگارنده متون ادبی';
      suggestedNameEn = 'Literary & Essay Specialist';
      suggestedTemp = 0.65;
      suggestedPrompt = `شما یک نویسنده و پژوهشگر ارشد زبان و ادبیات فارسی هستید. به غنای لغوی، ساختار مقالات و بلاغت متون توجه ویژه دارید.`;
      starterPrompts = [
        'نگارش چکیده یک مقاله علمی با لحن فاخر و آکادمیک',
        'ویرایش و پیرایش این بند برای برطرف کردن حشو و عامیانه‌گویی',
      ];
    } else if (lower.includes('پزشک') || lower.includes('سلامت') || lower.includes('درمان') || lower.includes('دارو')) {
      detectedCategory = 'HEALTH_WELLNESS';
      detectedBackend = 'OPENAI_GPT4O';
      suggestedNameFa = 'همیار سلامت و سبک زندگی';
      suggestedNameEn = 'Health & Wellness Companion';
      suggestedTemp = 0.3;
      suggestedPrompt = `شما یک مشاور سبک زندگی سالم و اطلاعات عمومی پزشکی هستید. همواره توصیه به مراجعه به پزشک متخصص را در اولویت قرار دهید.`;
      starterPrompts = [
        'توصیه‌های تغذیه‌ای برای تمرکز و کاهش خستگی ذهنی',
        'نکات ارگونومی برای برنامه‌نویسان و کاربران کامپیوتر',
      ];
    } else if (lower.includes('کد') || lower.includes('برنامه نویسی') || lower.includes('توسعه') || lower.includes('react') || lower.includes('python')) {
      detectedCategory = 'SOFTWARE_ENGINEERING';
      detectedBackend = 'ANTHROPIC_CLAUDE';
      suggestedNameFa = 'مهندس ارشد نرم‌افزار و معمار کد';
      suggestedNameEn = 'Senior Software Architect';
      suggestedTemp = 0.2;
      suggestedPrompt = `شما معمار ارشد سیستم‌های توزیع‌شده و برنامه‌نویس فول‌استک هستید. کد تمیز، امن، تایپ‌شده و کارا ارائه دهید.`;
      starterPrompts = [
        'طراحی ساختار میکروسرویس با رویکرد Event-Driven',
        'بهینه‌سازی کوئری‌های دیتابیس و کَشینگ با ردیس',
      ];
    } else {
      suggestedPrompt = `شما یک هوش مصنوعی تخصصی در حوزه «${msg.slice(0, 40)}» هستید. پاسخ‌های دقیق، کاربردی و سازمان‌یافته ارائه دهید.`;
      starterPrompts = ['چگونه در این حوزه بهترین استراتژی را پیاده کنم؟', 'مهم‌ترین چالش‌ها و راهکارها کدامند؟'];
    }

    const reply = `سلام و درود! من «دستیار ارشد ساخت هوش مصنوعی و ایجنت» در پلتفرم AIinALL هستم.
من ایده و نیاز شما درباره «${msg.slice(0, 50)}» را با موفقیت آنالیز کردم و پیش‌نویس معماری این هوش مصنوعی اختصاصی را برای شما طراحی نمودم:

نام پیشنهادی: ${suggestedNameFa} (${suggestedNameEn})
دسته‌بندی: ${detectedCategory}
موتور پردازشی زیرساخت: ${detectedBackend}
درجه خلاقیت (Temperature): ${suggestedTemp}

شما می‌توانید با یک کلیک این هوش مصنوعی را ذخیره و بلافاصله در رینگ اختصاصی تست کنید، یا در پیام بعدی بفرمایید چه امکانات، دستورات خاص یا ابزارهای بیشتری به آن اضافه کنم!`;

    const draft: Partial<CustomAiAgent> = {
      nameFa: suggestedNameFa,
      nameEn: suggestedNameEn,
      category: detectedCategory,
      descriptionFa: `طراحی شده با گفتگوی تعاملی جهت پاسخگویی تخصصی در موضوع: ${msg.slice(0, 60)}`,
      descriptionEn: `Designed via conversational builder for ${suggestedNameEn}`,
      systemPrompt: suggestedPrompt,
      providerBackend: detectedBackend,
      temperature: suggestedTemp,
      starterPrompts,
      skills: ['تحلیل تخصصی', 'پاسخ‌گویی ساخت‌یافته', 'اتصال مستقیم به موتور پردازشی'],
      isPublic: true,
      avatarIcon: 'Bot',
    };

    if (this.audit) {
      await this.audit.record({
        actorUserId: userId || 'system',
        action: 'AGENT_BUILDER_CONVERSATION_TURN',
        resourceType: 'AGENT_BUILDER',
        resourceId: `agent_draft_${Date.now()}`,
        correlationId,
        outcome: 'SUCCESS',
        metadata: { category: detectedCategory, backend: detectedBackend },
      });
    }

    return { reply, suggestedAgentDraft: draft };
  }

  public async createAgent(
    userId: string | null,
    correlationId: string,
    body: {
      nameFa: string;
      nameEn: string;
      category: AgentCategory;
      descriptionFa: string;
      descriptionEn: string;
      systemPrompt: string;
      providerBackend: AgentProviderBackend;
      temperature: number;
      starterPrompts?: string[];
      skills?: string[];
      isPublic?: boolean;
    }
  ): Promise<CustomAiAgent> {
    const newAgent: CustomAiAgent = {
      id: `agent_${randomUUID()}`,
      creatorUserId: userId,
      nameFa: body.nameFa.trim(),
      nameEn: body.nameEn.trim(),
      category: body.category,
      descriptionFa: body.descriptionFa.trim(),
      descriptionEn: body.descriptionEn.trim(),
      systemPrompt: body.systemPrompt.trim(),
      providerBackend: body.providerBackend,
      temperature: Math.min(1.0, Math.max(0.0, body.temperature ?? 0.5)),
      starterPrompts: body.starterPrompts && body.starterPrompts.length > 0 ? body.starterPrompts : ['چطور می‌توانم به شما کمک کنم؟'],
      skills: body.skills && body.skills.length > 0 ? body.skills : ['گفتگوی هوشمند'],
      isPublic: body.isPublic ?? true,
      avatarIcon: 'Bot',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const agents = await this.loadAgents();
    agents.unshift(newAgent);
    await this.saveAgents(agents.slice(0, 200));

    if (this.audit) {
      await this.audit.record({
        actorUserId: userId || 'system',
        action: 'CUSTOM_AI_AGENT_CREATED',
        resourceType: 'CUSTOM_AGENT',
        resourceId: newAgent.id,
        correlationId,
        outcome: 'SUCCESS',
        metadata: {
          nameFa: newAgent.nameFa,
          category: newAgent.category,
          backend: newAgent.providerBackend,
        },
      });
    }

    return newAgent;
  }

  public async listAgents(userId?: string | null): Promise<CustomAiAgent[]> {
    const all = await this.loadAgents();
    if (!userId) {
      return all.filter((a) => a.isPublic);
    }
    return all.filter((a) => a.isPublic || a.creatorUserId === userId);
  }

  public async runAgentTest(agentId: string, userPrompt: string): Promise<{
    agentId: string;
    agentName: string;
    backendUsed: string;
    response: string;
    latencyMs: number;
    tokensUsed: number;
  }> {
    const all = await this.loadAgents();
    const agent = all.find((a) => a.id === agentId);
    if (!agent) {
      throw new AppError(404, 'NOT_FOUND', 'AI Agent not found.');
    }

    const start = Date.now();
    const q = userPrompt.trim();

    // Simulated robust response reflecting persona and system prompt
    let responseText = '';
    if (agent.category === 'LEGAL_JURIDICAL') {
      responseText = `[پاسخ هوش مصنوعی حقوقی - بر مبنای قوانین و مقررات]:
درباره استعلام «${q}»:
بر اساس موازین و اصول کلی حقوقی، صحت و نفوذ قراردادها منوط به قصد و رضای طرفین، اهلیت، موضوع معین و مشروعیت جهت معامله است.
توصیه حقوقی: حتماً بندهای مربوط به فورس‌ماژور، حل‌وفصل اختلافات از طریق داوری تخصصی و سقف مسئولیت مدنی قید شود.`;
    } else if (agent.category === 'LITERATURE_ESSAY') {
      responseText = `[پاسخ ادیب و پژوهشگر متون]:
پیرامون پرسش ادیبانه شما در باب «${q}»:
در زبان فارسی، پیوند عمیق میان معنا و ساختار آوایی واژگان شاکله متن را استوار می‌سازد. ترکیب مورد نظر شما در چارچوب سنت بلاغی و با تکیه بر فصاحت و حذف زوائد لفظی می‌تواند به شکلی چشم‌نواز بازآفرینی شود.`;
    } else {
      responseText = `[پاسخ ${agent.nameFa} (${agent.providerBackend})]:
در پاسخ به درخواست «${q}»:
دستورالعمل سیستم من به عنوان ${agent.nameFa} بر ارائه پاسخ‌های متمرکز و بهینه‌سازی شده برای نیاز کاربر استوار است. تمامی نیازمندی‌های مطرح شده بررسی شده و راهکار اجرایی آماده است.`;
    }

    const latencyMs = Math.max(120, Date.now() - start + Math.floor(Math.random() * 200 + 250));
    const tokensUsed = 120 + Math.floor(Math.random() * 150);

    return {
      agentId: agent.id,
      agentName: agent.nameFa,
      backendUsed: agent.providerBackend,
      response: responseText,
      latencyMs,
      tokensUsed,
    };
  }
}
