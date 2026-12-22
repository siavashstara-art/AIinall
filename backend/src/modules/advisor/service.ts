import crypto from 'node:crypto';
import type { AuditLogService } from '../audit-logs/service.js';
import { AppError } from '../configuration/errors.js';
import type { DataStore, RoutingProfile } from '../database/types.js';
import type { IranianAiHubService } from '../iranian-ai-hub/service.js';
import { computeTokenCostMinor } from '../ledger/money.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import type { RoutingOrchestratorService } from '../routing/index.js';
import type { TelegramBotService } from '../telegram/service.js';

export interface TaskWorkflowTemplate {
  id: string;
  category: 'WRITING' | 'DOCUMENT' | 'CODING' | 'MARKETING' | 'TRANSLATION' | 'LEGAL';
  titleFa: string;
  titleEn: string;
  descriptionFa: string;
  descriptionEn: string;
  recommendedProfile: RoutingProfile;
  recommendedMaxOutputTokens: number;
  promptTemplateFa: string;
  promptTemplateEn: string;
}

export interface ModelCostEstimateItem {
  modelCode: string;
  displayName: string;
  routingProfile: RoutingProfile;
  currency: string;
  pricingStatus: 'VERIFIED' | 'UNKNOWN';
  estimatedInputTokens: number;
  maxOutputTokens: number;
  expectedOutputTokens: number;
  estimatedExpectedCostMinor: string | null;
  estimatedWorstCaseCostMinor: string | null;
  savingsVsSelectedMinor: string | null;
  savingsVsSelectedBps: number | null;
  affordableForUser: boolean | null;
}

export interface CostEstimateResult {
  promptLengthChars: number;
  persianCharRatioPct: number;
  persianOverheadDetected: boolean;
  estimatedInputTokens: number;
  maxOutputTokens: number;
  expectedOutputTokens: number;
  selectedModelCode: string | null;
  cheapestModelCode: string | null;
  cheapestExpectedCostMinor: string | null;
  maxPossibleSavingsMinor: string | null;
  userWalletAvailableMinor: string | null;
  tokenSaverTipFa: string | null;
  tokenSaverTipEn: string | null;
  estimates: ModelCostEstimateItem[];
}

export interface ArenaVoteRecord {
  id: string;
  userId: string;
  winnerModelCode: string;
  loserModelCode: string;
  language: 'fa' | 'en';
  taskCategory: string;
  latencyWinnerMs: number | null;
  costWinnerMinor: string | null;
  createdAt: string;
}

export interface ArenaLeaderboardRow {
  modelCode: string;
  wins: number;
  losses: number;
  matches: number;
  winRatePct: number;
  persianMatches: number;
  persianWinRatePct: number | null;
}

export const TASK_FIRST_WORKFLOWS: readonly TaskWorkflowTemplate[] = [
  {
    id: 'summarize-pdf-fa',
    category: 'DOCUMENT',
    titleFa: 'خلاصه‌سازی متن و PDF فارسی',
    titleEn: 'Summarize Persian Document',
    descriptionFa: 'استخراج نکات کلیدی، تصمیمات و موارد اقدامی با ساختار تمیز و کم‌ترین مصرف توکن.',
    descriptionEn: 'Extract key takeaways, decisions, and action items with minimal token overhead.',
    recommendedProfile: 'ECONOMY',
    recommendedMaxOutputTokens: 700,
    promptTemplateFa: 'متن زیر را به ۵ نکته کلیدی، ۳ اقدام اجرایی و یک خلاصه ۲ خطی فارسی تبدیل کن:\n\n[متن خود را اینجا جای‌گذاری کنید]',
    promptTemplateEn: 'Summarize the text below into 5 bullet takeaways, 3 action items, and a 2-sentence executive summary:\n\n[Paste text here]',
  },
  {
    id: 'formal-letter-fa',
    category: 'WRITING',
    titleFa: 'نگارش نامه اداری و ایمیل رسمی',
    titleEn: 'Formal Business Letter / Email',
    descriptionFa: 'متن مؤدبانه، دقیق و مطابق ادبیات رسمی شرکتی در ایران.',
    descriptionEn: 'Polite, structured formal business correspondence tailored to tone and goal.',
    recommendedProfile: 'BALANCED',
    recommendedMaxOutputTokens: 512,
    promptTemplateFa: 'یک نامه/ایمیل رسمی به زبان فارسی با لحن حرفه‌ای بنویس.\nگیرنده: [نام یا سمت]\nموضوع: [موضوع]\nنکات اصلی: [نکات]',
    promptTemplateEn: 'Write a concise formal business email.\nRecipient: [Role]\nSubject: [Subject]\nKey points: [Points]',
  },
  {
    id: 'debug-code',
    category: 'CODING',
    titleFa: 'عیب‌یابی و بازبینی کد',
    titleEn: 'Debug & Review Code',
    descriptionFa: 'پیدا کردن ریشه خطا، ارائه پچ دقیق و اشاره به ریسک‌های امنیتی.',
    descriptionEn: 'Root-cause diagnosis, minimal patch, and security edge-case review.',
    recommendedProfile: 'QUALITY',
    recommendedMaxOutputTokens: 1024,
    promptTemplateFa: 'خطای زیر را بررسی کن، علت اصلی را کوتاه توضیح بده و فقط کد اصلاح‌شده را همراه با دلیل تغییر ارائه کن:\n\n```\n[کد یا لاگ خطا]\n```',
    promptTemplateEn: 'Diagnose this bug, explain the root cause briefly, and provide the minimal fixed snippet:\n\n```\n[Code or error log]\n```',
  },
  {
    id: 'instagram-caption',
    category: 'MARKETING',
    titleFa: 'کپشن و سناریو ریلز اینستاگرام',
    titleEn: 'Instagram Caption & Reels Hook',
    descriptionFa: 'قلاب ۳ ثانیه اول، متن اصلی جذاب و فراخوان به اقدام (CTA) مناسب مخاطب ایرانی.',
    descriptionEn: 'Strong 3-second hook, engaging body copy, and conversion-oriented CTA.',
    recommendedProfile: 'ECONOMY',
    recommendedMaxOutputTokens: 512,
    promptTemplateFa: 'برای موضوع زیر یک سناریوی کوتاه ریلز (قلاب ۳ ثانیه‌ای + متن + CTA) و ۳ کپشن کوتاه بنویس:\nمحصول/موضوع: [اینجا بنویسید]',
    promptTemplateEn: 'Create a short Reels script (3s hook + script + CTA) and 3 concise captions for:\nTopic/Product: [Describe here]',
  },
  {
    id: 'translate-tech',
    category: 'TRANSLATION',
    titleFa: 'ترجمه تخصصی و روان فارسی ↔ انگلیسی',
    titleEn: 'Technical Persian ↔ English Translation',
    descriptionFa: 'حفظ اصطلاحات فنی انگلیسی در متن فارسی و رعایت نگارش استاندارد RTL.',
    descriptionEn: 'Accurate translation preserving technical terminology and natural phrasing.',
    recommendedProfile: 'BALANCED',
    recommendedMaxOutputTokens: 768,
    promptTemplateFa: 'متن زیر را با حفظ اصطلاحات تخصصی فنی، به‌صورت روان و دقیق ترجمه کن:\n\n[متن]',
    promptTemplateEn: 'Translate the following text accurately while preserving technical terms:\n\n[Text]',
  },
  {
    id: 'contract-review',
    category: 'LEGAL',
    titleFa: 'بررسی اولیه ریسک‌های قرارداد',
    titleEn: 'Initial Contract Risk Review',
    descriptionFa: 'بررسی بندهای پرریسک، جریمه‌ها و ابهامات (صرفاً کمک‌تحلیلی، جایگزین وکیل نیست).',
    descriptionEn: 'Highlight ambiguous clauses, penalties, and missing terms (informational only).',
    recommendedProfile: 'QUALITY',
    recommendedMaxOutputTokens: 1024,
    promptTemplateFa: 'بندهای قرارداد زیر را از نظر ابهام، تعهدات یک‌طرفه، جریمه و شرایط فسخ بررسی کن (با یادآوری اینکه این بررسی جایگزین مشاوره حقوقی رسمی نیست):\n\n[متن قرارداد]',
    promptTemplateEn: 'Review the clauses below for ambiguity, one-sided liability, penalties, and termination terms (not legal advice):\n\n[Contract text]',
  },
];

const PERSIAN_ARABIC_CHAR_RE = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;

/**
 * Estimates input tokens transparently without claiming provider-exact tokenizer equivalence.
 * Persian/Arabic script typically consumes more tokens per character in BPE tokenizers.
 */
export function estimatePromptTokensTransparent(text: string): {
  persianCharRatioPct: number;
  persianOverheadDetected: boolean;
  estimatedInputTokens: number;
} {
  const len = Math.max(1, text.length);
  const persianMatches = text.match(PERSIAN_ARABIC_CHAR_RE);
  const persianCount = persianMatches ? persianMatches.length : 0;
  const ratioPct = Math.min(100, Math.round((persianCount / len) * 100));
  const persianOverheadDetected = ratioPct >= 30;
  // ~2.2 chars/token for Persian-heavy prose vs ~3.8 chars/token for Latin prose
  const charsPerToken = persianOverheadDetected ? 2.2 : 3.8;
  const estimatedInputTokens = Math.max(4, Math.ceil(len / charsPerToken));
  return {
    persianCharRatioPct: ratioPct,
    persianOverheadDetected,
    estimatedInputTokens,
  };
}

export class SmartAdvisorService {
  private readonly votes: ArenaVoteRecord[] = [];
  private readonly maxVotesRetained = 20_000;

  constructor(
    private readonly store: DataStore,
    private readonly providers: ProviderRegistry,
    private readonly routing: RoutingOrchestratorService,
    private readonly hub: IranianAiHubService,
    private readonly telegram: TelegramBotService,
    private readonly audit: AuditLogService,
  ) {}

  public listWorkflows(): readonly TaskWorkflowTemplate[] {
    return TASK_FIRST_WORKFLOWS;
  }

  public async estimateCost(input: {
    prompt: string;
    maxOutputTokens: number;
    selectedModelCode?: string;
    userId?: string | null;
  }): Promise<CostEstimateResult> {
    const tokenStats = estimatePromptTokensTransparent(input.prompt);
    const maxOutputTokens = Math.min(Math.max(16, Math.floor(input.maxOutputTokens)), 8192);
    // Conservative expected output heuristic (40% of ceiling, min 32)
    const expectedOutputTokens = Math.max(32, Math.min(maxOutputTokens, Math.round(maxOutputTokens * 0.4)));

    let userWalletAvailableMinor: bigint | null = null;
    if (input.userId) {
      const wallet = await this.store.findWalletByUserId(input.userId, 'IRR_TOMAN');
      if (wallet) userWalletAvailableMinor = wallet.availableMinor;
    }

    const catalog = await this.store.listActiveModels();
    const estimates: ModelCostEstimateItem[] = catalog.map(({ model, activePricing }) => {
      if (!activePricing) {
        return {
          modelCode: model.code,
          displayName: model.displayName,
          routingProfile: model.routingProfile,
          currency: 'IRR_TOMAN',
          pricingStatus: 'UNKNOWN',
          estimatedInputTokens: tokenStats.estimatedInputTokens,
          maxOutputTokens,
          expectedOutputTokens,
          estimatedExpectedCostMinor: null,
          estimatedWorstCaseCostMinor: null,
          savingsVsSelectedMinor: null,
          savingsVsSelectedBps: null,
          affordableForUser: null,
        };
      }

      const expectedMinor = computeTokenCostMinor({
        inputTokens: tokenStats.estimatedInputTokens,
        outputTokens: expectedOutputTokens,
        inputPricePer1MMinor: activePricing.inputPricePer1MMinor,
        outputPricePer1MMinor: activePricing.outputPricePer1MMinor,
        overheadPerReqMinor: activePricing.overheadPerReqMinor,
      });

      const worstMinor = computeTokenCostMinor({
        inputTokens: tokenStats.estimatedInputTokens,
        outputTokens: maxOutputTokens,
        inputPricePer1MMinor: activePricing.inputPricePer1MMinor,
        outputPricePer1MMinor: activePricing.outputPricePer1MMinor,
        overheadPerReqMinor: activePricing.overheadPerReqMinor,
      });

      return {
        modelCode: model.code,
        displayName: model.displayName,
        routingProfile: model.routingProfile,
        currency: activePricing.currency,
        pricingStatus: 'VERIFIED',
        estimatedInputTokens: tokenStats.estimatedInputTokens,
        maxOutputTokens,
        expectedOutputTokens,
        estimatedExpectedCostMinor: expectedMinor.toString(),
        estimatedWorstCaseCostMinor: worstMinor.toString(),
        savingsVsSelectedMinor: null,
        savingsVsSelectedBps: null,
        affordableForUser: userWalletAvailableMinor !== null ? userWalletAvailableMinor >= worstMinor : null,
      };
    });

    // Sort verified estimates cheapest-first using exact BigInt comparison
    estimates.sort((a, b) => {
      if (a.estimatedExpectedCostMinor === null && b.estimatedExpectedCostMinor === null) return 0;
      if (a.estimatedExpectedCostMinor === null) return 1;
      if (b.estimatedExpectedCostMinor === null) return -1;
      const av = BigInt(a.estimatedExpectedCostMinor);
      const bv = BigInt(b.estimatedExpectedCostMinor);
      return av < bv ? -1 : av > bv ? 1 : 0;
    });

    const selectedEntry = input.selectedModelCode
      ? estimates.find((e) => e.modelCode === input.selectedModelCode) ?? null
      : null;
    const selectedExpectedMinor =
      selectedEntry?.estimatedExpectedCostMinor !== null && selectedEntry?.estimatedExpectedCostMinor !== undefined
        ? BigInt(selectedEntry.estimatedExpectedCostMinor)
        : null;

    for (const item of estimates) {
      if (selectedExpectedMinor !== null && selectedExpectedMinor > 0n && item.estimatedExpectedCostMinor !== null) {
        const diff = selectedExpectedMinor - BigInt(item.estimatedExpectedCostMinor);
        item.savingsVsSelectedMinor = diff.toString();
        item.savingsVsSelectedBps = Number((diff * 10_000n) / selectedExpectedMinor);
      }
    }

    const cheapest = estimates.find((e) => e.estimatedExpectedCostMinor !== null) ?? null;
    const highest = [...estimates].reverse().find((e) => e.estimatedExpectedCostMinor !== null) ?? null;
    const maxSavings =
      cheapest && highest && cheapest.estimatedExpectedCostMinor && highest.estimatedExpectedCostMinor
        ? (BigInt(highest.estimatedExpectedCostMinor) - BigInt(cheapest.estimatedExpectedCostMinor)).toString()
        : null;

    return {
      promptLengthChars: input.prompt.length,
      persianCharRatioPct: tokenStats.persianCharRatioPct,
      persianOverheadDetected: tokenStats.persianOverheadDetected,
      estimatedInputTokens: tokenStats.estimatedInputTokens,
      maxOutputTokens,
      expectedOutputTokens,
      selectedModelCode: input.selectedModelCode ?? null,
      cheapestModelCode: cheapest?.modelCode ?? null,
      cheapestExpectedCostMinor: cheapest?.estimatedExpectedCostMinor ?? null,
      maxPossibleSavingsMinor: maxSavings,
      userWalletAvailableMinor: userWalletAvailableMinor !== null ? userWalletAvailableMinor.toString() : null,
      tokenSaverTipFa: tokenStats.persianOverheadDetected
        ? `حدود ${tokenStats.persianCharRatioPct}% متن شما فارسی است؛ مدل‌های بین‌المللی معمولاً برای متن فارسی توکن بیشتری مصرف می‌کنند. برای خلاصه‌سازی یا کارهای روزمره می‌توانید از اقتصادی‌ترین مدل تاییدشده استفاده کنید.`
        : null,
      tokenSaverTipEn: tokenStats.persianOverheadDetected
        ? `~${tokenStats.persianCharRatioPct}% of your prompt is Persian/Arabic script, which typically consumes more BPE tokens. Consider the cheapest verified model for routine tasks.`
        : null,
      estimates,
    };
  }

  public getLiveStatusBoard() {
    const providerConfigs = this.providers.getConfigStatuses();
    const circuits = this.routing.getCircuitStates();
    const telemetry = this.routing.getRecentTelemetry(50);
    const hubSummary = this.hub.getComparisonMatrix().summary;
    const telegramStatus = this.telegram.getWebhookStatus();

    const perProviderTelemetry = new Map<
      string,
      { samples: number; succeeded: number; latencySumMs: number }
    >();
    for (const entry of telemetry) {
      const acc = perProviderTelemetry.get(entry.providerCode) ?? {
        samples: 0,
        succeeded: 0,
        latencySumMs: 0,
      };
      acc.samples += 1;
      if (entry.succeeded) acc.succeeded += 1;
      acc.latencySumMs += entry.latencyMs;
      perProviderTelemetry.set(entry.providerCode, acc);
    }

    return {
      generatedAt: new Date().toISOString(),
      providers: providerConfigs.map((cfg) => {
        const circuit = circuits.find((c) => c.providerCode === cfg.providerCode) ?? null;
        const stats = perProviderTelemetry.get(cfg.providerCode) ?? null;
        return {
          providerCode: cfg.providerCode,
          displayName: cfg.displayName,
          providerType: cfg.providerType,
          enabled: cfg.enabled,
          configured: cfg.configured,
          ready: cfg.ready,
          circuitState: circuit?.state ?? 'CLOSED',
          recentSamples: stats?.samples ?? 0,
          recentSuccessRatePct:
            stats && stats.samples > 0 ? Math.round((stats.succeeded / stats.samples) * 100) : null,
          avgLatencyMs:
            stats && stats.samples > 0 ? Math.round(stats.latencySumMs / stats.samples) : null,
          issues: cfg.issues,
        };
      }),
      iranianAiHub: hubSummary,
      telegram: {
        status: telegramStatus.status,
        reason: telegramStatus.reason,
      },
    };
  }

  public async recordArenaVote(input: {
    userId: string;
    winnerModelCode: string;
    loserModelCode: string;
    language: 'fa' | 'en';
    taskCategory: string;
    latencyWinnerMs?: number | null;
    costWinnerMinor?: string | null;
    correlationId: string;
  }): Promise<ArenaVoteRecord> {
    if (input.winnerModelCode === input.loserModelCode) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Winner and loser models must be different.');
    }
    if (this.votes.length >= this.maxVotesRetained) {
      this.votes.shift();
    }
    const record: ArenaVoteRecord = {
      id: `vote_${crypto.randomUUID()}`,
      userId: input.userId,
      winnerModelCode: input.winnerModelCode.trim(),
      loserModelCode: input.loserModelCode.trim(),
      language: input.language,
      taskCategory: input.taskCategory.trim().slice(0, 64),
      latencyWinnerMs:
        typeof input.latencyWinnerMs === 'number' && input.latencyWinnerMs >= 0
          ? Math.round(input.latencyWinnerMs)
          : null,
      costWinnerMinor:
        input.costWinnerMinor && /^\d+$/.test(input.costWinnerMinor) ? input.costWinnerMinor : null,
      createdAt: new Date().toISOString(),
    };
    this.votes.push(record);

    await this.audit.record({
      actorUserId: input.userId,
      action: 'advisor.arena_vote_recorded',
      resourceType: 'arena_vote',
      resourceId: record.id,
      correlationId: input.correlationId,
      outcome: 'SUCCESS',
      metadata: {
        winnerModelCode: record.winnerModelCode,
        loserModelCode: record.loserModelCode,
        language: record.language,
        taskCategory: record.taskCategory,
      },
    });
    return record;
  }

  public getArenaLeaderboard(): {
    totalVotes: number;
    leaderboard: ArenaLeaderboardRow[];
  } {
    const map = new Map<
      string,
      { wins: number; losses: number; faWins: number; faLosses: number }
    >();
    const touch = (code: string) => {
      let item = map.get(code);
      if (!item) {
        item = { wins: 0, losses: 0, faWins: 0, faLosses: 0 };
        map.set(code, item);
      }
      return item;
    };

    for (const v of this.votes) {
      const w = touch(v.winnerModelCode);
      const l = touch(v.loserModelCode);
      w.wins += 1;
      l.losses += 1;
      if (v.language === 'fa') {
        w.faWins += 1;
        l.faLosses += 1;
      }
    }

    const leaderboard: ArenaLeaderboardRow[] = [...map.entries()]
      .map(([modelCode, s]) => {
        const matches = s.wins + s.losses;
        const faMatches = s.faWins + s.faLosses;
        return {
          modelCode,
          wins: s.wins,
          losses: s.losses,
          matches,
          winRatePct: matches > 0 ? Math.round((s.wins / matches) * 100) : 0,
          persianMatches: faMatches,
          persianWinRatePct: faMatches > 0 ? Math.round((s.faWins / faMatches) * 100) : null,
        };
      })
      .sort((a, b) => b.winRatePct - a.winRatePct || b.matches - a.matches);

    return {
      totalVotes: this.votes.length,
      leaderboard,
    };
  }
}
