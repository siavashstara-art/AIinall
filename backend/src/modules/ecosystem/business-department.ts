import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type { DataStore, SubscriptionTierCode } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import type { AdvisoryDepartmentSpec } from './departments.js';

export const BUSINESS_DEPARTMENT_CODE = 'business-trade';
export const BUSINESS_DEPARTMENT_NUMBER = '02';

export type BusinessLang = 'fa' | 'en';
export type BusinessTier = 'PLUS' | 'PRO';

export interface BusinessModuleSpec {
  number: number;
  code: string;
  titleFa: string;
  titleEn: string;
  minTier: BusinessTier;
}

export const BUSINESS_MODULES: readonly BusinessModuleSpec[] = [
  { number: 1, code: 'idea-evaluation', titleFa: 'ارزیابی ایده کسب‌وکار', titleEn: 'Business Idea Evaluation', minTier: 'PLUS' },
  { number: 2, code: 'business-plan', titleFa: 'تدوین طرح کسب‌وکار (BP)', titleEn: 'Business Plan Development', minTier: 'PLUS' },
  { number: 3, code: 'market-research', titleFa: 'تحقیقات بازار (منابع رسمی)', titleEn: 'Market Research', minTier: 'PRO' },
  { number: 4, code: 'competitor-analysis', titleFa: 'تحلیل رقبا', titleEn: 'Competitor Analysis', minTier: 'PRO' },
  { number: 5, code: 'business-model-design', titleFa: 'طراحی مدل کسب‌وکار', titleEn: 'Business Model Design', minTier: 'PLUS' },
  { number: 6, code: 'startup-planning', titleFa: 'برنامه‌ریزی استارتاپ', titleEn: 'Startup Planning', minTier: 'PLUS' },
  { number: 7, code: 'import-export-education', titleFa: 'آموزش واردات و صادرات', titleEn: 'Import and Export Education', minTier: 'PRO' },
  { number: 8, code: 'trade-documentation', titleFa: 'راهنمای اسناد تجاری', titleEn: 'Trade Documentation Guidance', minTier: 'PRO' },
  { number: 9, code: 'pricing-cost-analysis', titleFa: 'محاسبه قیمت، حاشیه سود و نقطه سربه‌سر', titleEn: 'Pricing and Cost Analysis', minTier: 'PLUS' },
  { number: 10, code: 'financial-planning-edu', titleFa: 'آموزش برنامه‌ریزی مالی', titleEn: 'Financial Planning Education', minTier: 'PLUS' },
  { number: 11, code: 'investment-risk-analysis', titleFa: 'تحلیل و مقایسه ریسک سرمایه‌گذاری', titleEn: 'Investment Risk Analysis', minTier: 'PRO' },
  { number: 12, code: 'entrepreneurship-guidance', titleFa: 'راهنمایی کارآفرینی', titleEn: 'Entrepreneurship Guidance', minTier: 'PLUS' },
  { number: 13, code: 'digital-business', titleFa: 'توسعه کسب‌وکار دیجیتال', titleEn: 'Digital Business Development', minTier: 'PLUS' },
  { number: 14, code: 'small-business-mgmt', titleFa: 'مدیریت کسب‌وکار کوچک', titleEn: 'Small Business Management', minTier: 'PLUS' },
] as const;

export const OFFICIAL_BUSINESS_TRADE_SOURCES = [
  {
    id: 'biz-world-bank',
    titleFa: 'داده‌های باز اقتصادی بانک جهانی',
    titleEn: 'World Bank Open Data',
    organization: 'World Bank',
    url: 'https://data.worldbank.org/',
    official: true,
    lastVerified: '2026-12-21',
  },
  {
    id: 'biz-imf',
    titleFa: 'پورتال آماری صندوق بین‌المللی پول (IMF)',
    titleEn: 'IMF Data Portal',
    organization: 'IMF',
    url: 'https://data.imf.org/',
    official: true,
    lastVerified: '2026-12-21',
  },
  {
    id: 'biz-un-comtrade',
    titleFa: 'آمار رسمی تجارت جهانی سازمان ملل (UN Comtrade)',
    titleEn: 'UN Comtrade Official Trade Statistics',
    organization: 'United Nations',
    url: 'https://comtradeplus.un.org/',
    official: true,
    lastVerified: '2026-12-21',
  },
  {
    id: 'biz-wto',
    titleFa: 'پورتال رسمی سازمان تجارت جهانی (WTO)',
    titleEn: 'World Trade Organization Official Data',
    organization: 'WTO',
    url: 'https://www.wto.org/',
    official: true,
    lastVerified: '2026-12-21',
  },
  {
    id: 'biz-icc-incoterms',
    titleFa: 'مرجع رسمی قواعد اینکوترمز (ICC)',
    titleEn: 'ICC Official Incoterms Rules Reference',
    organization: 'International Chamber of Commerce',
    url: 'https://iccwbo.org/business-solutions/incoterms-rules/',
    official: true,
    lastVerified: '2026-12-21',
  },
] as const;

export const TRADE_DOCUMENTS_CHECKLIST = [
  { code: 'commercial_invoice', titleFa: 'فاکتور تجاری (Commercial Invoice)', titleEn: 'Commercial Invoice', purposeFa: 'مشخصات فروشنده، خریدار، کالا، کد HS، قیمت واحد و شرایط تحویل.', purposeEn: 'Official seller/buyer details, HS code, unit pricing, and Incoterms.' },
  { code: 'packing_list', titleFa: 'فهرست عدل‌بندی (Packing List)', titleEn: 'Packing List', purposeFa: 'وزن خالص و ناخالص، ابعاد، تعداد بسته و کد بسته‌بندی.', purposeEn: 'Net/gross weights, dimensions, package count, and marks.' },
  { code: 'certificate_of_origin', titleFa: 'گواهی مبدأ (Certificate of Origin)', titleEn: 'Certificate of Origin', purposeFa: 'اثبات کشور سازنده کالا برای محاسبه تعرفه گمرکی.', purposeEn: 'Confirms country of manufacture for customs tariff assessment.' },
  { code: 'bill_of_lading', titleFa: 'بارنامه (Bill of Lading / Air Waybill)', titleEn: 'Bill of Lading / AWB', purposeFa: 'قرارداد حمل و رسید دریافت کالا بین فرستنده و حمل‌کننده.', purposeEn: 'Carriage contract and shipment receipt issued by the carrier.' },
  { code: 'hs_code_verification', titleFa: 'تأیید رسمی تعرفه و کد HS', titleEn: 'Official HS Code & Customs Tariff Check', purposeFa: 'کد تعرفه و ممنوعیت‌ها/مجوزهای صادرات و واردات باید از گمرک رسمی کشور مبدأ و مقصد تأیید شود.', purposeEn: 'Always verify live HS codes, duties, and restrictions directly with official customs authorities.' },
] as const;

export const BUSINESS_DEPARTMENT_SPEC: AdvisoryDepartmentSpec = {
  code: BUSINESS_DEPARTMENT_CODE,
  pillar: 'AI_ADVISORY',
  minTier: 'PLUS',
  category: 'MARKET_INTELLIGENCE',
  titleFa: 'دپارتمان ۰۲: تجارت، کسب‌وکار و سرمایه‌گذاری',
  titleEn: 'Department 02: Business, Trade & Investment Intelligence',
  mottoFa: 'تحلیل شفاف، محاسبه دقیق و آگاهی از ریسک — بدون تضمین سود و بدون داده جعلی.',
  mottoEn: 'Transparent unit economics and risk-aware business education — zero profit guarantees or fabricated prices.',
  missionFa: 'پشتیبانی آموزشی و تصمیم‌یاری برای ارزیابی ایده، طرح کسب‌وکار، محاسبات قیمت و نقطه سربه‌سر، آموزش صادرات/واردات و تحلیل ریسک سرمایه‌گذاری.',
  missionEn: 'Educational business decision-support covering idea evaluation, business plans, break-even math, trade documentation, and investment risk awareness.',
  scopeFa: ['ارزیابی ایده و طرح کسب‌وکار', 'محاسبه قیمت، حاشیه سود و نقطه سربه‌سر', 'مدل‌سازی سناریو و تحلیل ریسک (Pro)', 'آموزش واردات/صادرات و اسناد تجاری (Pro)'],
  scopeEn: ['Idea evaluation & business plans', 'Pricing, margins & break-even calculators', 'Scenario modeling & risk comparisons (Pro)', 'Import/export & trade docs education (Pro)'],
  systemInstructions:
    'Distinguish general business/financial education from regulated investment, tax, or legal advice. Never guarantee profits or returns. Never fabricate market prices or historical performance. Never execute transactions or access financial accounts.',
  intakeFields: [
    {
      key: 'focus',
      labelFa: 'حوزه اصلی',
      labelEn: 'Primary Focus',
      type: 'select',
      required: true,
      options: [
        { value: 'idea', labelFa: 'ارزیابی ایده و طرح کسب‌وکار', labelEn: 'Idea & Business Plan' },
        { value: 'pricing', labelFa: 'قیمت‌گذاری و نقطه سربه‌سر', labelEn: 'Pricing & Break-Even' },
        { value: 'trade', labelFa: 'واردات و صادرات', labelEn: 'Import & Export' },
        { value: 'risk', labelFa: 'آموزش ریسک سرمایه‌گذاری', labelEn: 'Investment Risk Education' },
      ],
    },
    {
      key: 'notes',
      labelFa: 'توضیح ایده، بازار یا محاسبه مورد نظر',
      labelEn: 'Brief Idea, Market, or Calculation Context',
      type: 'textarea',
      required: true,
    },
  ],
  verifiedResources: OFFICIAL_BUSINESS_TRADE_SOURCES.map((s) => ({
    titleFa: s.titleFa,
    titleEn: s.titleEn,
    sourceName: s.organization,
    url: s.url,
    official: true,
    lastUpdated: s.lastVerified,
  })),
  distinguishesPersonAndFamily: false,
  minorSafeguard: false,
  descriptiveAnalyticsOnly: true,
  medicalDisclaimerRequired: false,
  legalReferralRequired: true,
  emergencyEscalationEnabled: false,
  limitationNoticeFa:
    'این دپارتمان آموزش و ابزار محاسبه ارائه می‌دهد و مشاوره مالی، سرمایه‌گذاری، مالیاتی یا حقوقی دارای مجوز نیست. هیچ سودی تضمین نمی‌شود و هیچ تراکنش مالی اجرا نمی‌گردد.',
  limitationNoticeEn:
    'Educational decision-support only — NOT regulated investment, tax, or legal advice. Never guarantees returns, fabricates prices, or executes financial transactions.',
  referralRuleFa:
    'پیش از سرمایه‌گذاری، عقد قرارداد، صادرات/واردات یا امور مالیاتی با مشاور رسمی و مراجع قانونی کشور مبدأ و مقصد مشورت کنید.',
  referralRuleEn:
    'Verify regulations and consult licensed financial, tax, customs, or legal professionals in each target country.',
  knowledgeLastUpdated: '2026-12-21',
};

const PROHIBITED_FINANCE_RE =
  /guarantee (profit|return)|100% risk[- ]free profit|execute (trade|transfer|transaction)|access my bank account|تضمین سود|سود تضمینی|بدون ریسک|اجرای تراکنش|ورود به حساب بانکی/i;

export interface BusinessPlanRecord {
  id: string;
  userId: string;
  title: string;
  language: BusinessLang;
  problemStatement: string;
  targetCustomer: string;
  valueProposition: string;
  revenueModel: string;
  keyAssumptions: string[];
  riskFactors: string[];
  reportMarkdown: string;
  createdAt: string;
}

function tierSatisfies(userTier: SubscriptionTierCode, minTier: BusinessTier): boolean {
  return minTier === 'PLUS' ? userTier === 'PLUS' || userTier === 'PRO' : userTier === 'PRO';
}

function requireTier(userTier: SubscriptionTierCode, minTier: BusinessTier, featureName: string) {
  if (!tierSatisfies(userTier, minTier)) {
    throw new AppError(403, 'FORBIDDEN', `${featureName} requires an active ${minTier} subscription.`, {
      requiredTier: minTier,
      currentTier: userTier,
    });
  }
}

export class BusinessTradeService {
  private readonly plans = new Map<string, BusinessPlanRecord>();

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
    return {
      departmentNumber: BUSINESS_DEPARTMENT_NUMBER,
      departmentCode: BUSINESS_DEPARTMENT_CODE,
      department: BUSINESS_DEPARTMENT_SPEC,
      activeLanguages: ['fa', 'en'],
      userTier,
      requiresPaidExternalApi: false,
      aiGatewayStatus: readyProviders.length > 0 ? 'LIVE' : 'NOT_CONNECTED',
      modules: BUSINESS_MODULES.map((m) => ({
        ...m,
        entitledForUser: tierSatisfies(userTier, m.minTier),
      })),
      officialSources: OFFICIAL_BUSINESS_TRADE_SOURCES,
      boundaries: {
        regulatedInvestmentAdvice: false,
        guaranteesProfitOrReturns: false,
        fabricatesMarketPrices: false,
        executesTransactions: false,
      },
      savedPlanCount: userId ? this.listBusinessPlans(userId).length : 0,
    };
  }

  // Exact deterministic pricing, margin & break-even calculator (PLUS+)
  public async calculateUnitEconomics(
    userId: string,
    input: {
      unitPrice: number;
      variableCostPerUnit: number;
      fixedMonthlyCosts: number;
      expectedMonthlyUnits: number;
      currency: string;
    },
  ) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Pricing & Cost Analysis');

    const contributionMargin = input.unitPrice - input.variableCostPerUnit;
    const grossMarginPct =
      input.unitPrice > 0 ? Number(((contributionMargin / input.unitPrice) * 100).toFixed(2)) : null;
    const markupPct =
      input.variableCostPerUnit > 0
        ? Number(((contributionMargin / input.variableCostPerUnit) * 100).toFixed(2))
        : null;

    const profitablePerUnit = contributionMargin > 0;
    const breakEvenUnits = profitablePerUnit
      ? Math.ceil(input.fixedMonthlyCosts / contributionMargin)
      : null;
    const breakEvenRevenue =
      breakEvenUnits !== null ? Number((breakEvenUnits * input.unitPrice).toFixed(2)) : null;

    const monthlyRevenue = Number((input.unitPrice * input.expectedMonthlyUnits).toFixed(2));
    const monthlyVariableCost = Number((input.variableCostPerUnit * input.expectedMonthlyUnits).toFixed(2));
    const monthlyTotalCost = Number((monthlyVariableCost + input.fixedMonthlyCosts).toFixed(2));
    const monthlyOperatingProfit = Number((monthlyRevenue - monthlyTotalCost).toFixed(2));

    return {
      currency: input.currency,
      contributionMarginPerUnit: Number(contributionMargin.toFixed(2)),
      grossMarginPct,
      markupPct,
      profitablePerUnit,
      breakEvenUnits,
      breakEvenRevenue,
      expectedMonthly: {
        units: input.expectedMonthlyUnits,
        revenue: monthlyRevenue,
        variableCost: monthlyVariableCost,
        fixedCost: input.fixedMonthlyCosts,
        totalCost: monthlyTotalCost,
        operatingProfit: monthlyOperatingProfit,
        operatingMarginPct:
          monthlyRevenue > 0 ? Number(((monthlyOperatingProfit / monthlyRevenue) * 100).toFixed(2)) : null,
      },
      warning: profitablePerUnit
        ? null
        : 'Unit price is less than or equal to variable cost per unit; break-even is mathematically impossible at this price.',
      disclaimerFa: 'محاسبه آموزشی بر اساس ورودی‌های خود شما است و قیمت بازار یا سود واقعی را تضمین نمی‌کند.',
      disclaimerEn: 'Calculated strictly from your provided inputs. Does not fabricate prices or guarantee real-world profits.',
    };
  }

  // Scenario modeling Bear / Base / Bull (PRO only)
  public async runScenarioModeling(
    userId: string,
    input: {
      unitPrice: number;
      variableCostPerUnit: number;
      fixedMonthlyCosts: number;
      baseMonthlyUnits: number;
      currency: string;
    },
  ) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PRO', 'Scenario Modeling & Advanced Financial Calculations');

    const scenarios = [
      { code: 'CONSERVATIVE', labelFa: 'بدبینانه (-۲۵٪ حجم، -۱۰٪ قیمت)', labelEn: 'Conservative (-25% vol, -10% price)', volFactor: 0.75, priceFactor: 0.9 },
      { code: 'BASE', labelFa: 'پایه (ورودی شما)', labelEn: 'Base Case (your inputs)', volFactor: 1.0, priceFactor: 1.0 },
      { code: 'OPTIMISTIC', labelFa: 'خوش‌بینانه (+۲۵٪ حجم، +۵٪ قیمت)', labelEn: 'Optimistic (+25% vol, +5% price)', volFactor: 1.25, priceFactor: 1.05 },
    ].map((s) => {
      const units = Math.round(input.baseMonthlyUnits * s.volFactor);
      const price = Number((input.unitPrice * s.priceFactor).toFixed(2));
      const revenue = Number((units * price).toFixed(2));
      const totalCost = Number((units * input.variableCostPerUnit + input.fixedMonthlyCosts).toFixed(2));
      const operatingProfit = Number((revenue - totalCost).toFixed(2));
      return {
        code: s.code,
        labelFa: s.labelFa,
        labelEn: s.labelEn,
        units,
        unitPrice: price,
        revenue,
        totalCost,
        operatingProfit,
        operatingMarginPct: revenue > 0 ? Number(((operatingProfit / revenue) * 100).toFixed(2)) : null,
      };
    });

    return {
      currency: input.currency,
      scenarios,
      assumptionsExplicit: true,
      profitGuaranteed: false,
    };
  }

  // Idea Evaluation & Business Plan Generator (PLUS+)
  public async createBusinessPlan(
    userId: string,
    input: {
      title: string;
      language: BusinessLang;
      problemStatement: string;
      targetCustomer: string;
      valueProposition: string;
      revenueModel: string;
      estimatedMonthlyFixedCost?: number;
      keyAssumptions?: string[];
    },
    correlationId: string,
  ): Promise<BusinessPlanRecord> {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PLUS', 'Business Plan Development');

    const combined = `${input.title} ${input.problemStatement} ${input.valueProposition}`;
    if (PROHIBITED_FINANCE_RE.test(combined)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Guaranteed profit promises or automated bank/transaction execution requests are prohibited.',
      );
    }

    const assumptions = input.keyAssumptions?.filter(Boolean) ?? [
      'Customer willingness to pay has been validated with real interviews.',
      'Unit cost estimates include logistics, payment fees, and taxes.',
    ];
    const risks = [
      'Customer acquisition cost (CAC) higher than modeled.',
      'Regulatory, licensing, or tax compliance changes in target jurisdiction.',
      'Supplier or currency volatility affecting unit margins.',
    ];

    const isFa = input.language === 'fa';
    const reportMarkdown = [
      `# ${input.title}`,
      isFa ? '_گزارش آموزشی طرح کسب‌وکار — فاقد پیش‌بینی تضمینی سود_' : '_Educational Business Plan — No guaranteed returns or fabricated prices_',
      '',
      `## ${isFa ? '۱. مسئله' : '1. Problem Statement'}`,
      input.problemStatement,
      '',
      `## ${isFa ? '۲. مشتری هدف' : '2. Target Customer'}`,
      input.targetCustomer,
      '',
      `## ${isFa ? '۳. ارزش پیشنهادی' : '3. Value Proposition'}`,
      input.valueProposition,
      '',
      `## ${isFa ? '۴. مدل درآمدی' : '4. Revenue Model'}`,
      input.revenueModel,
      '',
      `## ${isFa ? '۵. فرضیات کلیدی نیازمند راستی‌آزمایی' : '5. Key Assumptions to Validate'}`,
      ...assumptions.map((a) => `- ${a}`),
      '',
      `## ${isFa ? '۶. ریسک‌ها و عدم قطعیت‌ها' : '6. Risks & Uncertainties'}`,
      ...risks.map((r) => `- ${r}`),
    ].join('\n');

    const record: BusinessPlanRecord = {
      id: `bp_${crypto.randomUUID()}`,
      userId,
      title: input.title.trim(),
      language: input.language,
      problemStatement: input.problemStatement.trim(),
      targetCustomer: input.targetCustomer.trim(),
      valueProposition: input.valueProposition.trim(),
      revenueModel: input.revenueModel.trim(),
      keyAssumptions: assumptions,
      riskFactors: risks,
      reportMarkdown,
      createdAt: new Date().toISOString(),
    };
    this.plans.set(record.id, record);
    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.business.plan_created',
      resourceType: 'business_plan',
      resourceId: record.id,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { language: record.language },
    });
    return record;
  }

  public listBusinessPlans(userId: string): BusinessPlanRecord[] {
    return [...this.plans.values()]
      .filter((p) => p.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public exportBusinessPlan(userId: string, planId: string) {
    const plan = this.plans.get(planId);
    if (!plan) throw new AppError(404, 'NOT_FOUND', 'Business plan not found.');
    if (plan.userId !== userId) throw new AppError(403, 'FORBIDDEN', 'Access denied to another user business plan.');
    const safeName = plan.title.replace(/[^a-zA-Z0-9_-]/g, '_') || 'business_plan';
    return {
      filename: `${safeName}.md`,
      contentType: 'text/markdown; charset=utf-8',
      body: plan.reportMarkdown,
    };
  }

  public deleteBusinessPlan(userId: string, planId: string) {
    const plan = this.plans.get(planId);
    if (!plan) throw new AppError(404, 'NOT_FOUND', 'Business plan not found.');
    if (plan.userId !== userId) throw new AppError(403, 'FORBIDDEN', 'You may only delete your own business plans.');
    this.plans.delete(planId);
    return { deleted: true, id: planId };
  }

  // Import/Export & Trade Documentation Guidance (PRO only)
  public async getTradeGuidance(userId: string, targetCountry: string) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PRO', 'Export & International Trade Research');

    return {
      targetCountry: targetCountry.trim(),
      documentsChecklist: TRADE_DOCUMENTS_CHECKLIST,
      officialSources: OFFICIAL_BUSINESS_TRADE_SOURCES.filter((s) =>
        ['biz-un-comtrade', 'biz-wto', 'biz-icc-incoterms'].includes(s.id),
      ),
      regulatoryWarningFa:
        `پیش از هر اقدام صادراتی یا وارداتی با کشور «${targetCountry.trim()}»، مقررات گمرکی، تعرفه‌ها، محدودیت‌های ارزی/تحریمی و مجوزهای رسمی را مستقیم از مراجع قانونی بررسی کنید.`,
      regulatoryWarningEn:
        `Always verify live customs duties, import/export permits, sanctions, and tax regulations for '${targetCountry.trim()}' directly with official authorities and licensed customs brokers.`,
      fabricatedTariffsUsed: false,
    };
  }

  // Educational Investment Risk Comparison (PRO only, never guarantees returns)
  public async compareInvestmentRisks(userId: string) {
    const userTier = await this.getUserTier(userId);
    requireTier(userTier, 'PRO', 'Investment Risk Comparison');

    return {
      educationalOnly: true,
      regulatedFinancialAdvice: false,
      profitGuaranteed: false,
      fabricatedPricesUsed: false,
      assetClasses: [
        { code: 'cash_deposit', labelFa: 'سپرده و ابزارهای نقدی', labelEn: 'Cash & Short-Term Deposits', volatility: 'LOW', liquidity: 'HIGH', inflationRisk: 'HIGH', typicalHorizon: 'SHORT' },
        { code: 'fixed_income', labelFa: 'اوراق درآمد ثابت', labelEn: 'Fixed-Income Bonds', volatility: 'LOW_TO_MEDIUM', liquidity: 'MEDIUM_TO_HIGH', inflationRisk: 'MEDIUM', typicalHorizon: 'MEDIUM' },
        { code: 'equities', labelFa: 'سهام و صندوق‌های سهامی', labelEn: 'Public Equities / Index Funds', volatility: 'HIGH', liquidity: 'HIGH', inflationRisk: 'LOW_LONG_TERM', typicalHorizon: 'LONG' },
        { code: 'real_estate', labelFa: 'املاک و مستغلات', labelEn: 'Real Estate', volatility: 'MEDIUM', liquidity: 'LOW', inflationRisk: 'LOW_LONG_TERM', typicalHorizon: 'LONG' },
        { code: 'digital_assets', labelFa: 'دارایی‌های دیجیتال', labelEn: 'Digital Assets / Crypto', volatility: 'VERY_HIGH', liquidity: 'HIGH', inflationRisk: 'HIGH_UNCERTAINTY', typicalHorizon: 'SPECULATIVE' },
      ],
      disclaimerFa: 'این جدول صرفاً آموزشی و کیفی است؛ هیچ قیمت، بازده آتی یا توصیه خرید و فروش ارائه نمی‌شود.',
      disclaimerEn: 'Qualitative educational comparison only. No market prices, future return estimates, or buy/sell recommendations.',
    };
  }

  // Full deletion right for FREE, PLUS, PRO
  public async deleteAllUserData(userId: string, correlationId: string) {
    let removedPlans = 0;
    for (const [id, p] of this.plans) {
      if (p.userId === userId) {
        this.plans.delete(id);
        removedPlans += 1;
      }
    }
    await this.audit.record({
      actorUserId: userId,
      action: 'ecosystem.business.data_erased',
      resourceType: 'business_data',
      resourceId: userId,
      correlationId,
      outcome: 'SUCCESS',
      metadata: { removedPlans },
    });
    return { erased: true, removedPlans };
  }
}
