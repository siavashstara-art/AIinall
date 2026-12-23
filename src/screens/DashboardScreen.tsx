import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Cpu,
  Film,
  Flame,
  GitCompareArrows,
  Globe,
  KeyRound,
  Layers,
  MessageSquare,
  Mic,
  Music,
  Receipt,
  RefreshCw,
  Scale,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { formatBigIntMinor, formatInt, type CopyDictionary } from '../i18n/translations';
import type {
  BackendModelDto,
  ChatAttachment,
  HealthDto,
  Locale,
  MediaEntitlementDto,
  RoutingProfile,
  ScreenId,
  UsageSummaryDto,
  VoiceEntitlementDto,
  WalletDto,
} from '../types/tavana';
import { PromptComposer } from '../components/composer/PromptComposer';
import { BidiText } from '../components/design-system/BidiText';
import { Button } from '../components/design-system/Button';
import { NoticeBanner } from '../components/design-system/NoticeBanner';
import { StatusText } from '../components/design-system/StatusText';
import { Surface } from '../components/design-system/Surface';

interface DashboardScreenProps {
  locale: Locale;
  t: CopyDictionary;
  wallet: WalletDto | null;
  usage: UsageSummaryDto | null;
  voiceEntitlement: VoiceEntitlementDto | null;
  mediaEntitlement: MediaEntitlementDto | null;
  models: BackendModelDto[];
  health: HealthDto | null;
  isLoadingData: boolean;
  dataError: string | null;
  onRefresh: () => void;
  onNavigate: (screen: ScreenId) => void;
  prompt: string;
  onChangePrompt: (value: string) => void;
  profile: RoutingProfile;
  onChangeProfile: (profile: RoutingProfile) => void;
  selectedModelCode: string;
  onChangeModelCode: (code: string) => void;
  maxOutputTokens: number;
  attachments: ChatAttachment[];
  onAddAttachment: (attachment: ChatAttachment) => void;
  onRemoveAttachment: (id: string) => void;
  onQuickSendToChat: () => void;
  isSubmittingChat: boolean;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  locale,
  t,
  wallet,
  usage,
  voiceEntitlement,
  mediaEntitlement,
  models,
  health,
  isLoadingData,
  dataError,
  onRefresh,
  onNavigate,
  prompt,
  onChangePrompt,
  profile,
  onChangeProfile,
  selectedModelCode,
  onChangeModelCode,
  maxOutputTokens,
  attachments,
  onAddAttachment,
  onRemoveAttachment,
  onQuickSendToChat,
  isSubmittingChat,
}) => {
  const isFa = locale === 'fa' || locale === 'ar';
  const providerReady = Boolean(health?.providers?.some((p) => p.status === 'HEALTHY'));

  // Calculator State
  const [calcTokens, setCalcTokens] = useState<number>(1000);
  const [calcModel, setCalcModel] = useState<string>(selectedModelCode || 'openai/gpt-4o-mini');

  const selectedModelObj = models.find((m) => m.code === (calcModel || selectedModelCode)) || models[0];
  const inputRate = selectedModelObj?.pricing ? Number(selectedModelObj.pricing.inputPricePer1MMinor) / 100 : 25000;
  const outputRate = selectedModelObj?.pricing ? Number(selectedModelObj.pricing.outputPricePer1MMinor) / 100 : 75000;
  const calculatedCost = Math.max(1, Math.round(((calcTokens * 0.4 * inputRate) + (calcTokens * 0.6 * outputRate)) / 1_000_000));
  const proxyCost = Math.round(calculatedCost * 2.8);
  const calculatedSavings = Math.max(0, proxyCost - calculatedCost);

  const activeQuickItems: Array<{
    id: ScreenId;
    titleFa: string;
    titleEn: string;
    descFa: string;
    descEn: string;
    badgeFa: string;
    badgeEn: string;
    badgeColor: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'chat',
      titleFa: 'گفتگو و دستیار هوشمند',
      titleEn: 'Multi-Model AI Chat',
      descFa: 'چت زنده با چندین مدل با صدور رسید شفاف تومانی.',
      descEn: 'Live chat with multi-model routing & transparent receipts.',
      badgeFa: 'عملیاتی',
      badgeEn: 'Live',
      badgeColor: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
      Icon: MessageSquare,
    },
    {
      id: 'models',
      titleFa: 'کاتالوگ و تعرفه مدل‌ها',
      titleEn: 'Model Catalog & Pricing',
      descFa: 'مشاهده مدل‌های فعال، ظرفیت کانتکس و نرخ دقیق توکن.',
      descEn: 'Browse active models, context limits, and exact token rates.',
      badgeFa: 'عملیاتی',
      badgeEn: 'Live',
      badgeColor: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
      Icon: Cpu,
    },
    {
      id: 'smart-advisor',
      titleFa: 'مشاور اقتصادی و هزینه',
      titleEn: 'Smart Cost Advisor',
      descFa: 'پیشنهاد بهینه‌ترین مدل متناسب با بودجه تومانی.',
      descEn: 'Model recommendations optimized for your Toman budget.',
      badgeFa: 'عملیاتی',
      badgeEn: 'Live',
      badgeColor: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
      Icon: Sparkles,
    },
    {
      id: 'iranian-hub',
      titleFa: 'هاب هوش مصنوعی ایران',
      titleEn: 'Iranian AI Hub',
      descFa: 'بنچمارک زنده مدل‌های بومی و اتصال پژوهشگران.',
      descEn: 'Live Iranian AI model benchmarks & developer registry.',
      badgeFa: 'عملیاتی',
      badgeEn: 'Live',
      badgeColor: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
      Icon: Globe,
    },
    {
      id: 'compare',
      titleFa: 'مقایسه زنده دو مدل',
      titleEn: 'Side-by-Side Compare',
      descFa: 'مقایسه هم‌زمان کیفیت و هزینه پاسخ دو هوش مصنوعی.',
      descEn: 'Compare answers, speeds, and costs between two models.',
      badgeFa: 'عملیاتی',
      badgeEn: 'Live',
      badgeColor: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
      Icon: GitCompareArrows,
    },
    {
      id: 'wallet',
      titleFa: 'کیف پول و لجر تومانی',
      titleEn: 'Toman Wallet & Ledger',
      descFa: 'شارژ شتاب، بدون کارمزد مخفی، با محاسبات اتمیک.',
      descEn: 'Instant Toman deposits with immutable double-entry ledger.',
      badgeFa: 'عملیاتی',
      badgeEn: 'Live',
      badgeColor: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
      Icon: Wallet,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Streamlined Hero Section */}
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              providerReady
                ? 'border-emerald-500/30 bg-emerald-500/10 text-[#6EE7B7]'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
            }`}>
              <span className={`h-2 w-2 rounded-full ${providerReady ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              {providerReady
                ? isFa ? 'درگاه هوش مصنوعی متصل' : 'AI Gateway Connected'
                : isFa ? 'هسته عملیاتی · در انتظار اتصال کلید API' : 'Core Live · Awaiting AI API Key'}
            </span>
            <span className="text-xs text-[#8A99BA]">
              {isFa ? 'پلتفرم جامع هوش مصنوعی AIinALL' : 'AIinALL Multi-Model AI Platform'}
            </span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {t.dashboard.title}
          </h1>
          <p className="max-w-2xl text-xs sm:text-sm text-[#9BA9C6]">
            {isFa
              ? 'دسترسی بی‌واسطه به پیشرفته‌ترین مدل‌های هوش مصنوعی جهان و ایران با شفاف‌ترین تعرفه تومانی، لجر بانکی دقیق و بدون نیاز به کارت‌های ارزی.'
              : 'Direct access to global and Iranian AI models with exact Toman pricing, bank-grade ledger, and zero foreign payment blockers.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onRefresh} disabled={isLoadingData}>
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingData ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t.retry}</span>
          </Button>
        </div>
      </div>

      {dataError && (
        <div
          role="alert"
          className="rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/10 px-4 py-3 text-xs text-[#FECDD3]"
        >
          {dataError}
        </div>
      )}

      {health && !health.storage.authoritative && (
        <NoticeBanner
          title={t.memoryStorageNoticeTitle}
          body={t.memoryStorageNoticeBody}
          tone="caution"
        />
      )}

      {/* Clutter-Free Financial Balance Grid */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Surface variant="solid" className="p-4 space-y-2 border-emerald-500/20 bg-emerald-950/20">
          <div className="flex items-center justify-between text-xs text-[#8A99BA]">
            <span className="text-[#A7F3D0]">{t.dashboard.walletAvailable}</span>
            <button
              type="button"
              onClick={() => onNavigate('wallet')}
              className="text-[#34D399] hover:underline cursor-pointer font-medium"
            >
              {t.dashboard.openWallet}
            </button>
          </div>
          <div className="flex items-baseline gap-1.5">
            <BidiText className="text-2xl font-bold text-[#34D399]">
              {wallet ? formatBigIntMinor(wallet.availableMinor, locale) : '۰'}
            </BidiText>
            <span className="text-xs text-[#8A99BA]">{t.currencyUnit}</span>
          </div>
        </Surface>

        <Surface variant="solid" className="p-4 space-y-2">
          <p className="text-xs text-[#8A99BA]">{t.dashboard.walletReserved}</p>
          <div className="flex items-baseline gap-1.5">
            <BidiText className="text-2xl font-bold text-[#CBD5E1]">
              {wallet ? formatBigIntMinor(wallet.reservedMinor, locale) : '۰'}
            </BidiText>
            <span className="text-xs text-[#8A99BA]">{t.currencyUnit}</span>
          </div>
        </Surface>

        <Surface variant="solid" className="p-4 space-y-2">
          <p className="text-xs text-[#8A99BA]">{t.dashboard.usageRequests}</p>
          <BidiText className="text-2xl font-bold text-[#E6ECF8]">
            {usage ? formatInt(usage.summary.recordCount, locale) : '۰'}
          </BidiText>
        </Surface>

        <Surface variant="solid" className="p-4 space-y-2">
          <p className="text-xs text-[#8A99BA]">{t.dashboard.usageTokens}</p>
          <BidiText className="text-2xl font-bold text-[#A78BFA]">
            {usage ? formatInt(usage.summary.totalTokens, locale) : '۰'}
          </BidiText>
        </Surface>
      </section>

      {/* Centerpiece Prompt Composer with direct send to chat */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#DCE6FA]">{t.dashboard.composerTitle}</h2>
          <span className="text-[11px] text-[#8A99BA]">
            {isFa ? 'ارسال سریع به موتور گفتگو با رسید شفاف' : 'Quick launch with instant Toman receipt'}
          </span>
        </div>
        <PromptComposer
          prompt={prompt}
          onChangePrompt={onChangePrompt}
          profile={profile}
          onChangeProfile={onChangeProfile}
          models={models}
          selectedModelCode={selectedModelCode}
          onChangeModelCode={onChangeModelCode}
          maxOutputTokens={maxOutputTokens}
          attachments={attachments}
          onAddAttachment={onAddAttachment}
          onRemoveAttachment={onRemoveAttachment}
          onSubmit={onQuickSendToChat}
          isSubmitting={isSubmittingChat}
          locale={locale}
          t={t}
        />
      </section>

      {/* FEATURED: Live Interactive Token & Savings Calculator (The Creative Competitive Edge) */}
      <section className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#061814] via-[#09221C] to-[#0A1626] p-5 shadow-lg">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-[#34D399]">
                <Calculator className="h-4 w-4" />
              </div>
              <h3 className="text-base font-bold text-[#ECFDF5]">
                {isFa ? 'محاسبه‌گر زنده هزینه و صرفه‌جویی تومانی' : 'Live Toman Cost & Savings Calculator'}
              </h3>
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-[#6EE7B7]">
                {isFa ? 'بدون کارمزد دلاری' : 'Zero USD Markup'}
              </span>
            </div>
            <p className="max-w-xl text-xs leading-5 text-[#94A3B8]">
              {isFa
                ? 'در AIinALL هزینه به ریال و تومان واقعی محاسبه می‌شود؛ بدون واسطه و بدون خرید گیفت‌کارت‌های گران‌قیمت خارجی.'
                : 'Direct Toman computation based on exact raw tokens without expensive gift-card premiums.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-white/[0.08] bg-black/40 px-3 py-2 text-start">
              <span className="text-[10px] text-[#8A99BA]">{isFa ? 'هزینه شما در AIinALL' : 'Your Cost in AIinALL'}</span>
              <p className="text-lg font-bold text-[#34D399]">
                {formatInt(calculatedCost, locale)} <span className="text-xs text-[#8A99BA]">{t.currencyUnit}</span>
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-black/40 px-3 py-2 text-start">
              <span className="text-[10px] text-[#8A99BA]">{isFa ? 'سود شما نسبت به پروکسی دلاری' : 'Savings vs Proxy'}</span>
              <p className="text-lg font-bold text-[#60A5FA]">
                +{formatInt(calculatedSavings, locale)} <span className="text-xs text-[#8A99BA]">{t.currencyUnit}</span>
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-emerald-500/15 pt-4 sm:grid-cols-2">
          <div>
            <label className="text-[11px] font-medium text-[#CBD5E1]">
              {isFa ? 'انتخاب مدل هوش مصنوعی:' : 'Select AI Model:'}
            </label>
            <select
              aria-label={isFa ? 'مدل هوش مصنوعی برای محاسبه هزینه' : 'AI Model for cost calculation'}
              value={calcModel}
              onChange={(e) => setCalcModel(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#0A1224] px-3 py-2 text-xs text-[#E2E8F0]"
            >
              {models.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.displayName} ({m.routingProfile})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-medium text-[#CBD5E1]">
              <span>{isFa ? 'تعداد تخمینی توکن ورودی و خروجی:' : 'Estimated Tokens:'}</span>
              <span className="font-bold text-[#34D399]">{calcTokens} {isFa ? 'توکن' : 'tokens'}</span>
            </div>
            <input
              type="range"
              min="200"
              max="8000"
              step="200"
              value={calcTokens}
              onChange={(e) => setCalcTokens(Number(e.target.value))}
              aria-label={isFa ? 'اسلایدر تعداد توکن تخمینی' : 'Estimated tokens slider'}
              className="mt-2.5 w-full accent-[#34D399] cursor-pointer"
            />
          </div>
        </div>
      </section>

      {/* Operational Core Capabilities Grid (🟢 قابلیت‌های فعال و آماده) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-[#DCE6FA]">
              {isFa ? 'امکانات آماده و عملیاتی پلتفرم' : 'Operational Platform Capabilities'}
            </h2>
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-[#34D399]">
              {isFa ? '🟢 ۶ ماژول فعال' : '🟢 6 Active Modules'}
            </span>
          </div>
          <span className="text-xs text-[#8A99BA]">
            {isFa ? 'آماده برای استفاده روزمره' : 'Ready for daily production use'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activeQuickItems.map((item) => {
            const Icon = item.Icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="group flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0D1426]/80 p-4 text-start transition-all hover:border-[#7C5CFF]/45 hover:bg-[#121B33] cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#7C5CFF]/15 text-[#A78BFA] group-hover:scale-105 transition-transform">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${item.badgeColor}`}>
                      {isFa ? item.badgeFa : item.badgeEn}
                    </span>
                  </div>
                  <h4 className="mt-3 text-sm font-semibold text-white group-hover:text-[#A78BFA] transition-colors">
                    {isFa ? item.titleFa : item.titleEn}
                  </h4>
                  <p className="mt-1 text-xs leading-5 text-[#8A99BA]">
                    {isFa ? item.descFa : item.descEn}
                  </p>
                </div>

                <div className="mt-4 flex items-center gap-1 text-[11px] font-medium text-[#7C5CFF] group-hover:text-[#A78BFA]">
                  <span>{isFa ? 'ورود به ماژول' : 'Launch'}</span>
                  <ArrowRight className="h-3 w-3 rtl:rotate-180" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Secondary Labs Callout: Cleanly moving heavy future capabilities into sub-menu without deleting them */}
      <section className="overflow-hidden rounded-2xl border border-[#7C5CFF]/30 bg-gradient-to-r from-[#110D26] via-[#161332] to-[#0D1426] p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#7C5CFF]/25 px-2 py-0.5 text-[10px] font-semibold text-[#C4B5FD]">
                <Sparkles className="h-2.5 w-2.5" />
                {isFa ? '🟣 آزمایشگاه قابلیت‌های آینده و در دست کدنویسی' : '🟣 Future Roadmap & Active Labs'}
              </span>
            </div>
            <h3 className="text-base font-bold text-white">
              {isFa ? 'شورای مهندسی، دپارتمان‌ها، موسیقی، ترجمه ویدیو و مارکت‌پلیس' : 'Councils, Departments, Music, Video & Marketplace'}
            </h3>
            <p className="max-w-2xl text-xs leading-5 text-[#9BA9C6]">
              {isFa
                ? 'هیچ قابلیتی حذف نشده است؛ برای خلوت ماندن صفحه اصلی، بخش‌های «در دست کدنویسی» و «قابلیت‌های آینده» در منوی فرعی آزمایشگاه قرار گرفته‌اند.'
                : 'Nothing was deleted; in-coding and future modules live cleanly inside the secondary Labs menu so the main screen stays fast and uncluttered.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('council')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 transition-colors cursor-pointer"
            >
              <span>{isFa ? 'شورای مهندسی (در دست کدنویسی)' : 'Council (In Coding)'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('labs')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#7C5CFF] px-4 text-xs font-semibold text-white shadow-md shadow-[#7C5CFF]/20 hover:bg-[#6D4CEB] transition-colors cursor-pointer"
            >
              <span>{isFa ? 'آزمایشگاه قابلیت‌های آینده' : 'Future Labs'}</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
