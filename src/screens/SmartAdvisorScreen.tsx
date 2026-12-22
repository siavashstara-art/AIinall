import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  Trophy,
  Workflow,
} from 'lucide-react';
import { formatBigIntMinor, formatInt } from '../i18n/translations';
import { apiClient } from '../lib/apiClient';
import type {
  AdvisorStatusBoardDto,
  ArenaLeaderboardDto,
  BackendModelDto,
  CostEstimateResultDto,
  Locale,
  RoutingProfile,
  TaskWorkflowTemplateDto,
} from '../types/tavana';
import { BidiText } from '../components/design-system/BidiText';
import { Button } from '../components/design-system/Button';
import { SegmentedControl } from '../components/design-system/SegmentedControl';
import { Surface } from '../components/design-system/Surface';

type AdvisorTab = 'estimator' | 'workflows' | 'status' | 'arena';

interface SmartAdvisorScreenProps {
  locale: Locale;
  models: BackendModelDto[];
  selectedModelCode: string;
  onUseWorkflow: (payload: {
    prompt?: string;
    profile: RoutingProfile;
    maxOutputTokens?: number;
    modelCode?: string;
  }) => void;
  onOpenCompare: () => void;
}

const OUTPUT_PRESETS = [256, 512, 1024, 2048, 4096] as const;

export const SmartAdvisorScreen: React.FC<SmartAdvisorScreenProps> = ({
  locale,
  models,
  selectedModelCode,
  onUseWorkflow,
  onOpenCompare,
}) => {
  const isFa = locale === 'fa' || locale === 'ar';
  const ActionArrow = isFa ? ArrowLeft : ArrowRight;

  const [tab, setTab] = useState<AdvisorTab>('estimator');

  // Cost estimator state
  const [samplePrompt, setSamplePrompt] = useState(
    isFa
      ? 'لطفاً مزایا و معایب معماری ماژولار را در ۴ نکته کوتاه و کاربردی فارسی توضیح بده.'
      : 'Summarize the pros and cons of modular monolith architecture in 4 concise bullet points.',
  );
  const [maxOutputTokens, setMaxOutputTokens] = useState<number>(1024);
  const [estimate, setEstimate] = useState<CostEstimateResultDto | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [estimateError, setEstimateError] = useState<string | null>(null);

  // Workflows, Status & Arena state
  const [workflows, setWorkflows] = useState<TaskWorkflowTemplateDto[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusBoard, setStatusBoard] = useState<AdvisorStatusBoardDto | null>(null);
  const [leaderboard, setLeaderboard] = useState<ArenaLeaderboardDto | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);

  const loadMeta = useCallback(async () => {
    setLoadingMeta(true);
    setMetaError(null);
    try {
      const [wfRes, statusRes, arenaRes] = await Promise.all([
        apiClient.listAdvisorWorkflows(),
        apiClient.getAdvisorStatus(),
        apiClient.getArenaLeaderboard(),
      ]);
      setWorkflows(wfRes.workflows);
      setStatusBoard(statusRes);
      setLeaderboard(arenaRes);
    } catch (err) {
      setMetaError(err instanceof Error ? err.message : 'Failed to load Smart Advisor data.');
    } finally {
      setLoadingMeta(false);
    }
  }, []);

  const runEstimate = useCallback(
    async (text?: string, tokens?: number) => {
      const promptValue = (text ?? samplePrompt).trim();
      if (!promptValue) {
        setEstimateError(isFa ? 'لطفاً متن پرامپت را وارد کنید.' : 'Please enter a prompt to estimate.');
        return;
      }
      setEstimating(true);
      setEstimateError(null);
      try {
        const res = await apiClient.estimateAdvisorCost({
          prompt: promptValue,
          maxOutputTokens: tokens ?? maxOutputTokens,
          selectedModelCode: selectedModelCode || undefined,
        });
        setEstimate(res);
      } catch (err) {
        setEstimateError(err instanceof Error ? err.message : 'Cost estimation failed.');
      } finally {
        setEstimating(false);
      }
    },
    [isFa, maxOutputTokens, samplePrompt, selectedModelCode],
  );

  useEffect(() => {
    void loadMeta();
    void runEstimate();
    // Run initial bootstrap once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    workflows.forEach((w) => set.add(w.category));
    return ['ALL', ...Array.from(set)];
  }, [workflows]);

  const filteredWorkflows = useMemo(() => {
    if (categoryFilter === 'ALL') return workflows;
    return workflows.filter((w) => w.category === categoryFilter);
  }, [workflows, categoryFilter]);

  const profileLabel = (profile: RoutingProfile) => {
    if (isFa) {
      if (profile === 'ECONOMY') return 'اقتصادی';
      if (profile === 'BALANCED') return 'متعادل';
      return 'کیفیت بالا';
    }
    return profile === 'ECONOMY' ? 'Economy' : profile === 'BALANCED' ? 'Balanced' : 'Quality';
  };

  const categoryLabel = (code: string) => {
    if (code === 'ALL') return isFa ? 'همه' : 'All';
    if (isFa) {
      const map: Record<string, string> = {
        WRITING: 'نگارش',
        DOCUMENT: 'اسناد',
        CODING: 'کدنویسی',
        MARKETING: 'بازاریابی',
        TRANSLATION: 'ترجمه',
        LEGAL: 'قرارداد',
      };
      return map[code] ?? code;
    }
    return code.charAt(0) + code.slice(1).toLowerCase();
  };

  const formatSavingsBps = (bps: number | null) => {
    if (bps === null) return '—';
    const pct = Math.round(bps / 100);
    if (pct === 0) return isFa ? 'مدل فعلی' : 'Current';
    return pct > 0 ? `-${pct}%` : `+${Math.abs(pct)}%`;
  };

  const findModelProfile = (modelCode: string): RoutingProfile =>
    models.find((m) => m.code === modelCode)?.routingProfile ?? 'BALANCED';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1 max-w-2xl">
          <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFF] text-balance">
            {isFa ? 'مشاور هوشمند هزینه و ابزارهای کارمحور' : 'Smart Cost Advisor & Workflows'}
          </h1>
          <p className="text-xs sm:text-sm text-[#8A99BA]">
            {isFa
              ? 'برآورد دقیق تومانی پیش از ارسال با اعداد صحیح (BigInt)، قالب‌های آماده فارسی، وضعیت شفاف ارائه‌دهندگان و رتبه‌بندی واقعی مقایسه مدل‌ها.'
              : 'Exact BigInt pre-send cost estimates, task-first Persian/English templates, honest provider readiness, and real comparison leaderboard.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void loadMeta();
              if (tab === 'estimator') void runEstimate();
            }}
            disabled={loadingMeta || estimating}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingMeta ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="whitespace-nowrap">{isFa ? 'به‌روزرسانی' : 'Refresh'}</span>
          </Button>
        </div>
      </div>

      <SegmentedControl<AdvisorTab>
        ariaLabel={isFa ? 'بخش‌های مشاور هوشمند' : 'Smart Advisor Sections'}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'estimator', label: isFa ? 'تخمین هزینه' : 'Cost Estimator' },
          { value: 'workflows', label: isFa ? 'ابزارهای آماده' : 'Workflows' },
          { value: 'status', label: isFa ? 'وضعیت شفاف' : 'Live Status' },
          { value: 'arena', label: isFa ? 'میدان مقایسه' : 'Arena' },
        ]}
        className="w-full sm:w-auto"
      />

      {metaError && (
        <Surface variant="subtle" className="p-4 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{metaError}</span>
        </Surface>
      )}

      {/* ---------------- TAB 1: COST ESTIMATOR ---------------- */}
      {tab === 'estimator' && (
        <div className="space-y-6">
          <Surface variant="solid" className="p-5 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="advisor-prompt-input" className="block text-xs font-medium text-[#CBD7EE]">
                {isFa ? 'متن نمونه برای محاسبه دقیق هزینه' : 'Sample prompt for pre-send estimation'}
              </label>
              <textarea
                id="advisor-prompt-input"
                rows={3}
                value={samplePrompt}
                onChange={(e) => setSamplePrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void runEstimate();
                  }
                }}
                placeholder={isFa ? 'متن فارسی یا انگلیسی خود را اینجا بنویسید...' : 'Paste your Persian or English prompt here...'}
                className="w-full resize-y rounded-xl border border-white/[0.1] bg-[#080E1B] px-4 py-3 text-sm leading-7 text-[#F1F5FD] placeholder:text-[#657699] focus:border-[#7C5CFF] focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="advisor-max-tokens" className="text-xs text-[#9BA9C6] whitespace-nowrap">
                  {isFa ? 'سقف خروجی:' : 'Max output:'}
                </label>
                <select
                  id="advisor-max-tokens"
                  value={maxOutputTokens}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setMaxOutputTokens(next);
                    void runEstimate(samplePrompt, next);
                  }}
                  className="min-h-[40px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs text-[#F1F5FD] tabular-nums"
                >
                  {OUTPUT_PRESETS.map((n) => (
                    <option key={n} value={n}>
                      {formatInt(n, locale)} {isFa ? 'توکن' : 'tokens'}
                    </option>
                  ))}
                </select>
              </div>

              <Button
                variant="primary"
                size="md"
                onClick={() => void runEstimate()}
                disabled={estimating || samplePrompt.trim().length === 0}
              >
                <Calculator className="h-4 w-4" aria-hidden="true" />
                <span className="whitespace-nowrap">
                  {estimating
                    ? isFa ? 'در حال محاسبه...' : 'Calculating...'
                    : isFa ? 'محاسبه هزینه مدل‌ها' : 'Estimate Cost'}
                </span>
              </Button>
            </div>

            {estimateError && (
              <p role="alert" className="text-xs text-rose-300">
                {estimateError}
              </p>
            )}
          </Surface>

          {estimate && (
            <>
              {/* Clean full-width 4-metric strip (tabular-nums, no pill clutter) */}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Surface variant="subtle" className="p-4 space-y-1">
                  <p className="text-xs text-[#8A99BA]">
                    {isFa ? 'توکن ورودی برآوردی' : 'Estimated Input Tokens'}
                  </p>
                  <p className="text-lg font-semibold text-[#F8FAFF] tabular-nums">
                    {formatInt(estimate.estimatedInputTokens, locale)}
                  </p>
                  <p className="text-[11px] text-[#7384A8] tabular-nums">
                    {isFa
                      ? `${formatInt(estimate.persianCharRatioPct, locale)}% نویسه فارسی/عربی`
                      : `${estimate.persianCharRatioPct}% Persian/Arabic script`}
                  </p>
                </Surface>

                <Surface variant="subtle" className="p-4 space-y-1">
                  <p className="text-xs text-[#8A99BA]">
                    {isFa ? 'اقتصادی‌ترین مدل تاییدشده' : 'Cheapest Verified Model'}
                  </p>
                  <p className="text-sm font-semibold text-[#2DD4BF] truncate">
                    <BidiText>{estimate.cheapestModelCode ?? '—'}</BidiText>
                  </p>
                  <p className="text-[11px] text-[#7384A8] tabular-nums">
                    {estimate.cheapestExpectedCostMinor !== null
                      ? `${formatBigIntMinor(estimate.cheapestExpectedCostMinor, locale)} ${isFa ? 'تومان' : 'Toman'}`
                      : isFa ? 'قیمت نامشخص' : 'Price unverified'}
                  </p>
                </Surface>

                <Surface variant="subtle" className="p-4 space-y-1">
                  <p className="text-xs text-[#8A99BA]">
                    {isFa ? 'بیشترین صرفه‌جویی ممکن' : 'Max Savings Spread'}
                  </p>
                  <p className="text-lg font-semibold text-[#F8FAFF] tabular-nums">
                    {estimate.maxPossibleSavingsMinor !== null
                      ? formatBigIntMinor(estimate.maxPossibleSavingsMinor, locale)
                      : '—'}
                  </p>
                  <p className="text-[11px] text-[#7384A8]">
                    {isFa ? 'تومان در هر درخواست' : 'Toman per request'}
                  </p>
                </Surface>

                <Surface variant="subtle" className="p-4 space-y-1">
                  <p className="text-xs text-[#8A99BA]">
                    {isFa ? 'موجودی در دسترس کیف پول' : 'Available Wallet'}
                  </p>
                  <p className="text-lg font-semibold text-[#F8FAFF] tabular-nums">
                    {estimate.userWalletAvailableMinor !== null
                      ? formatBigIntMinor(estimate.userWalletAvailableMinor, locale)
                      : '—'}
                  </p>
                  <p className="text-[11px] text-[#7384A8]">
                    {estimate.userWalletAvailableMinor !== null
                      ? isFa ? 'تومان' : 'Toman'
                      : isFa ? 'نیازمند ورود' : 'Sign in for check'}
                  </p>
                </Surface>
              </div>

              {(isFa ? estimate.tokenSaverTipFa : estimate.tokenSaverTipEn) && (
                <div className="border-y border-white/[0.08] py-3 text-xs leading-6 text-[#C6D2EA]">
                  <span className="font-semibold text-[#2DD4BF]">
                    {isFa ? 'نکته بهینه‌سازی فارسی: ' : 'Persian token note: '}
                  </span>
                  {isFa ? estimate.tokenSaverTipFa : estimate.tokenSaverTipEn}
                </div>
              )}

              {/* Compact comparison table */}
              <Surface variant="solid" className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[#8A99BA]">
                      <th className="py-3 px-4 text-start font-medium">{isFa ? 'مدل' : 'Model'}</th>
                      <th className="py-3 px-3 text-start font-medium">{isFa ? 'پروفایل' : 'Profile'}</th>
                      <th className="py-3 px-3 text-end font-medium">{isFa ? 'هزینه موردانتظار' : 'Expected Cost'}</th>
                      <th className="py-3 px-3 text-end font-medium">{isFa ? 'سقف رزرو (بدترین حالت)' : 'Worst-Case Cap'}</th>
                      <th className="py-3 px-3 text-end font-medium">{isFa ? 'نسبت به مدل انتخابی' : 'vs Selected'}</th>
                      <th className="py-3 px-3 text-start font-medium">{isFa ? 'وضعیت کیف پول' : 'Wallet Check'}</th>
                      <th className="py-3 px-4 text-end font-medium">{isFa ? 'اقدام' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {estimate.estimates.map((row) => {
                      const isCheapest = row.modelCode === estimate.cheapestModelCode && row.pricingStatus === 'VERIFIED';
                      const isSelected = row.modelCode === selectedModelCode;
                      return (
                        <tr
                          key={row.modelCode}
                          className="border-b border-white/[0.05] last:border-b-0 hover:bg-white/[0.02] transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#F1F5FD]">{row.displayName}</div>
                            <div className="text-[11px] text-[#7384A8] flex items-center gap-1.5">
                              <BidiText>{row.modelCode}</BidiText>
                              {isCheapest && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#2DD4BF]">
                                    {isFa ? 'اقتصادی‌ترین' : 'Lowest'}
                                  </span>
                                </>
                              )}
                              {isSelected && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#A78BFA]">
                                    {isFa ? 'فعال' : 'Selected'}
                                  </span>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-[#C6D2EA] whitespace-nowrap">
                            {profileLabel(row.routingProfile)}
                          </td>
                          <td className="py-3 px-3 text-end font-mono tabular-nums text-[#F1F5FD] whitespace-nowrap">
                            {row.estimatedExpectedCostMinor !== null
                              ? `${formatBigIntMinor(row.estimatedExpectedCostMinor, locale)} ${isFa ? 'تومان' : 'Toman'}`
                              : isFa ? 'نامشخص (UNKNOWN)' : 'UNKNOWN'}
                          </td>
                          <td className="py-3 px-3 text-end font-mono tabular-nums text-[#9BA9C6] whitespace-nowrap">
                            {row.estimatedWorstCaseCostMinor !== null
                              ? `${formatBigIntMinor(row.estimatedWorstCaseCostMinor, locale)} ${isFa ? 'تومان' : 'Toman'}`
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-end font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={
                                row.savingsVsSelectedBps !== null && row.savingsVsSelectedBps > 0
                                  ? 'text-[#2DD4BF]'
                                  : row.savingsVsSelectedBps !== null && row.savingsVsSelectedBps < 0
                                    ? 'text-amber-300'
                                    : 'text-[#8A99BA]'
                              }
                            >
                              {formatSavingsBps(row.savingsVsSelectedBps)}
                            </span>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {row.affordableForUser === true ? (
                              <span className="text-emerald-300">
                                {isFa ? 'موجودی کافی' : 'Affordable'}
                              </span>
                            ) : row.affordableForUser === false ? (
                              <span className="text-rose-300">
                                {isFa ? 'نیاز به شارژ' : 'Insufficient'}
                              </span>
                            ) : (
                              <span className="text-[#7384A8]">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-end">
                            <button
                              type="button"
                              onClick={() =>
                                onUseWorkflow({
                                  prompt: samplePrompt,
                                  profile: row.routingProfile || findModelProfile(row.modelCode),
                                  maxOutputTokens,
                                  modelCode: row.modelCode,
                                })
                              }
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#A78BFA] hover:bg-[#7C5CFF]/15 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <span>{isFa ? 'استفاده در گفتگو' : 'Use in Chat'}</span>
                              <ActionArrow className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </Surface>
            </>
          )}
        </div>
      )}

      {/* ---------------- TAB 2: TASK-FIRST WORKFLOWS ---------------- */}
      {tab === 'workflows' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Workflow categories">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#7C5CFF] text-white'
                    : 'bg-white/[0.04] text-[#9BA9C6] hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                {categoryLabel(cat)}
              </button>
            ))}
          </div>

          {loadingMeta ? (
            <Surface variant="subtle" className="p-8 text-center text-sm text-[#8A99BA]">
              {isFa ? 'در حال بارگذاری ابزارها...' : 'Loading workflows...'}
            </Surface>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredWorkflows.map((wf) => (
                <Surface
                  key={wf.id}
                  variant="solid"
                  className="p-5 flex flex-col justify-between gap-4 hover:border-white/[0.16] transition-colors"
                >
                  <div className="space-y-2.5">
                    <div className="text-[11px] text-[#8A99BA] flex items-center gap-1.5">
                      <span>{categoryLabel(wf.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{profileLabel(wf.recommendedProfile)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {formatInt(wf.recommendedMaxOutputTokens, locale)} {isFa ? 'توکن' : 'tok'}
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-[#F8FAFF]">
                      {isFa ? wf.titleFa : wf.titleEn}
                    </h2>
                    <p className="text-xs leading-6 text-[#A3B2CF]">
                      {isFa ? wf.descriptionFa : wf.descriptionEn}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSamplePrompt(isFa ? wf.promptTemplateFa : wf.promptTemplateEn);
                        setMaxOutputTokens(wf.recommendedMaxOutputTokens);
                        setTab('estimator');
                        void runEstimate(
                          isFa ? wf.promptTemplateFa : wf.promptTemplateEn,
                          wf.recommendedMaxOutputTokens,
                        );
                      }}
                      className="min-h-[38px] text-xs font-medium text-[#9BA9C6] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {isFa ? 'برآورد هزینه' : 'Estimate'}
                    </button>

                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        onUseWorkflow({
                          prompt: isFa ? wf.promptTemplateFa : wf.promptTemplateEn,
                          profile: wf.recommendedProfile,
                          maxOutputTokens: wf.recommendedMaxOutputTokens,
                        })
                      }
                    >
                      <Workflow className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="whitespace-nowrap">{isFa ? 'شروع در گفتگو' : 'Open in Chat'}</span>
                    </Button>
                  </div>
                </Surface>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- TAB 3: TRANSPARENT LIVE STATUS ---------------- */}
      {tab === 'status' && (
        <div className="space-y-5">
          {!statusBoard ? (
            <Surface variant="subtle" className="p-8 text-center text-sm text-[#8A99BA]">
              {loadingMeta
                ? isFa ? 'در حال دریافت وضعیت زنده...' : 'Fetching live status...'
                : isFa ? 'وضعیتی در دسترس نیست.' : 'No status data available.'}
            </Surface>
          ) : (
            <>
              <p className="text-xs text-[#8A99BA]">
                {isFa
                  ? 'هیچ درصد آپتایم یا تأخیر ساختگی نمایش داده نمی‌شود؛ تمام مقادیر مستقیم از پیکربندی و تله‌متری واقعی سرور خوانده شده‌اند.'
                  : 'No fabricated uptime or latency figures are shown; every value reflects live server config and real request telemetry.'}
              </p>

              <Surface variant="solid" className="overflow-x-auto">
                <table className="w-full min-w-[660px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[#8A99BA]">
                      <th className="py-3 px-4 text-start font-medium">{isFa ? 'ارائه‌دهنده' : 'Provider'}</th>
                      <th className="py-3 px-3 text-start font-medium">{isFa ? 'نوع' : 'Type'}</th>
                      <th className="py-3 px-3 text-start font-medium">{isFa ? 'آمادگی اتصال' : 'Readiness'}</th>
                      <th className="py-3 px-3 text-start font-medium">{isFa ? 'مدارشکن' : 'Circuit'}</th>
                      <th className="py-3 px-3 text-end font-medium">{isFa ? 'نمونه واقعی' : 'Samples'}</th>
                      <th className="py-3 px-3 text-end font-medium">{isFa ? 'نرخ موفقیت' : 'Success Rate'}</th>
                      <th className="py-3 px-4 text-end font-medium">{isFa ? 'میانگین تأخیر' : 'Avg Latency'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statusBoard.providers.map((p) => (
                      <tr key={p.providerCode} className="border-b border-white/[0.05] last:border-b-0">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#F1F5FD]">{p.displayName}</div>
                          <div className="text-[11px] text-[#7384A8]">
                            <BidiText>{p.providerCode}</BidiText>
                            {p.issues.length > 0 && ` · ${p.issues[0]}`}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-[#9BA9C6] whitespace-nowrap">{p.providerType}</td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {p.ready ? (
                            <span className="inline-flex items-center gap-1 text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {isFa ? 'آماده' : 'Ready'}
                            </span>
                          ) : p.configured ? (
                            <span className="text-amber-300">{isFa ? 'ناقص / غیرفعال' : 'Disabled'}</span>
                          ) : (
                            <span className="text-[#8A99BA]">{isFa ? 'پیکربندی نشده' : 'Not configured'}</span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono text-[#CBD7EE] whitespace-nowrap">{p.circuitState}</td>
                        <td className="py-3 px-3 text-end font-mono tabular-nums text-[#C6D2EA]">
                          {formatInt(p.recentSamples, locale)}
                        </td>
                        <td className="py-3 px-3 text-end font-mono tabular-nums text-[#F1F5FD]">
                          {p.recentSuccessRatePct !== null ? `${p.recentSuccessRatePct}%` : '—'}
                        </td>
                        <td className="py-3 px-4 text-end font-mono tabular-nums text-[#9BA9C6]">
                          {p.avgLatencyMs !== null ? `${formatInt(p.avgLatencyMs, locale)} ms` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Surface>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Surface variant="subtle" className="p-5 space-y-2">
                  <h2 className="text-sm font-semibold text-[#F8FAFF]">
                    {isFa ? 'خلاصه هاب هوش مصنوعی ایران' : 'Iranian AI Hub Summary'}
                  </h2>
                  <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#C6D2EA] tabular-nums">
                    {Object.entries(statusBoard.iranianAiHub).map(([k, v]) => (
                      <div key={k}>
                        <span className="text-[#7384A8]">{k}: </span>
                        <span className="font-mono font-medium text-[#F1F5FD]">{formatInt(v, locale)}</span>
                      </div>
                    ))}
                  </div>
                </Surface>

                <Surface variant="subtle" className="p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[#F8FAFF]">
                      {isFa ? 'وضعیت ربات تلگرام' : 'Telegram Bot Status'}
                    </h2>
                    <span
                      className={`text-xs font-medium ${
                        statusBoard.telegram.status === 'LIVE' ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {statusBoard.telegram.status}
                    </span>
                  </div>
                  <p className="text-xs leading-6 text-[#9BA9C6]">{statusBoard.telegram.reason}</p>
                </Surface>
              </div>
            </>
          )}
        </div>
      )}

      {/* ---------------- TAB 4: REAL COMPARISON ARENA ---------------- */}
      {tab === 'arena' && (
        <div className="space-y-5">
          {!leaderboard || leaderboard.totalVotes === 0 ? (
            <Surface variant="subtle" className="p-8 text-center space-y-4">
              <Trophy className="mx-auto h-7 w-7 text-[#2DD4BF]" aria-hidden="true" />
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-[#F8FAFF]">
                  {isFa ? 'هنوز رأی واقعی ثبت نشده است' : 'No Real Votes Recorded Yet'}
                </h2>
                <p className="mx-auto max-w-lg text-xs leading-6 text-[#8A99BA]">
                  {isFa
                    ? 'برای حفظ شفافیت، هیچ امتیاز یا رأی ساختگی نمایش داده نمی‌شود. پس از مقایسه دو مدل و انتخاب پاسخ بهتر، رتبه‌بندی واقعی فارسی و انگلیسی اینجا به‌روزرسانی می‌شود.'
                    : 'Zero fake votes are seeded. Once users compare two models side-by-side and pick a winner, real Persian and English win rates appear here.'}
                </p>
              </div>
              <Button variant="primary" size="md" onClick={onOpenCompare}>
                <span className="whitespace-nowrap">{isFa ? 'رفتن به مقایسه مدل‌ها' : 'Open Side-by-Side Compare'}</span>
                <ActionArrow className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Surface>
          ) : (
            <Surface variant="solid" className="overflow-x-auto">
              <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
                <span className="text-xs text-[#9BA9C6] tabular-nums">
                  {isFa
                    ? `مجموع رأی‌های واقعی ثبت‌شده: ${formatInt(leaderboard.totalVotes, locale)}`
                    : `Total verified votes: ${formatInt(leaderboard.totalVotes, locale)}`}
                </span>
                <Button variant="secondary" size="sm" onClick={onOpenCompare}>
                  <span className="whitespace-nowrap">{isFa ? 'ثبت مقایسه جدید' : 'Compare Models'}</span>
                </Button>
              </div>
              <table className="w-full min-w-[600px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[#8A99BA]">
                    <th className="py-3 px-4 text-start font-medium">#</th>
                    <th className="py-3 px-3 text-start font-medium">{isFa ? 'مدل' : 'Model'}</th>
                    <th className="py-3 px-3 text-end font-medium">{isFa ? 'برد / باخت' : 'W / L'}</th>
                    <th className="py-3 px-3 text-end font-medium">{isFa ? 'نرخ پیروزی کل' : 'Win Rate'}</th>
                    <th className="py-3 px-4 text-end font-medium">{isFa ? 'نرخ پیروزی فارسی' : 'Persian Win Rate'}</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.leaderboard.map((row, idx) => (
                    <tr key={row.modelCode} className="border-b border-white/[0.05] last:border-b-0">
                      <td className="py-3 px-4 font-mono tabular-nums text-[#8A99BA]">{idx + 1}</td>
                      <td className="py-3 px-3 font-medium text-[#F1F5FD]">
                        <BidiText>{row.modelCode}</BidiText>
                      </td>
                      <td className="py-3 px-3 text-end font-mono tabular-nums text-[#C6D2EA]">
                        {formatInt(row.wins, locale)} / {formatInt(row.losses, locale)}
                      </td>
                      <td className="py-3 px-3 text-end font-mono tabular-nums text-[#2DD4BF]">
                        {row.winRatePct}%
                      </td>
                      <td className="py-3 px-4 text-end font-mono tabular-nums text-[#F1F5FD]">
                        {row.persianWinRatePct !== null
                          ? `${row.persianWinRatePct}% (${formatInt(row.persianMatches, locale)})`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Surface>
          )}
        </div>
      )}
    </div>
  );
};
