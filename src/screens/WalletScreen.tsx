import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Film, History, Image as ImageIcon, Mic, RefreshCw, Wallet as WalletIcon } from 'lucide-react';
import { formatBigIntMinor, formatInt, type CopyDictionary } from '../i18n/translations';
import { ApiClientError, apiClient } from '../lib/apiClient';
import type {
  LedgerTransactionDto,
  Locale,
  MediaEntitlementDto,
  MediaGenerationType,
  MediaPreflightDto,
  SubscriptionSnapshotDto,
  VoiceEntitlementDto,
  VoicePreflightDto,
  WalletDto,
} from '../types/tavana';
import { BidiText } from '../components/design-system/BidiText';
import { Button } from '../components/design-system/Button';
import { NoticeBanner } from '../components/design-system/NoticeBanner';
import { SegmentedControl } from '../components/design-system/SegmentedControl';
import { StatusText } from '../components/design-system/StatusText';
import { Surface } from '../components/design-system/Surface';

interface WalletScreenProps {
  locale: Locale;
  t: CopyDictionary;
  wallet: WalletDto | null;
  transactions: LedgerTransactionDto[];
  voiceEntitlement: VoiceEntitlementDto | null;
  mediaEntitlement: MediaEntitlementDto | null;
  subscriptionSnapshots: SubscriptionSnapshotDto[];
  isLoading: boolean;
  onRefresh: () => void;
  onWalletUpdated: (wallet: WalletDto) => void;
}

type TxFilter = 'ALL' | 'CREDIT' | 'DEBIT';

export const WalletScreen: React.FC<WalletScreenProps> = ({
  locale,
  t,
  wallet,
  transactions,
  voiceEntitlement,
  mediaEntitlement,
  subscriptionSnapshots,
  isLoading,
  onRefresh,
  onWalletUpdated,
}) => {
  const [capInput, setCapInput] = useState('');
  const [isSavingCap, setIsSavingCap] = useState(false);
  const [capFeedback, setCapFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [txFilter, setTxFilter] = useState<TxFilter>('ALL');

  // Voice Preflight Estimator state
  const [selectedVoiceModel, setSelectedVoiceModel] = useState('');
  const [requestedMinutes, setRequestedMinutes] = useState('10');
  const [isPreflighting, setIsPreflighting] = useState(false);
  const [preflightResult, setPreflightResult] = useState<VoicePreflightDto | null>(null);
  const [preflightError, setPreflightError] = useState<string | null>(null);

  // Media Preflight Estimator state
  const [mediaPreflightLoading, setMediaPreflightLoading] = useState<MediaGenerationType | null>(null);
  const [mediaPreflightResults, setMediaPreflightResults] = useState<
    Partial<Record<MediaGenerationType, MediaPreflightDto>>
  >({});
  const [mediaPreflightError, setMediaPreflightError] = useState<string | null>(null);

  useEffect(() => {
    setCapInput(wallet?.monthlySpendCapMinor ?? '');
  }, [wallet?.monthlySpendCapMinor]);

  useEffect(() => {
    if (!voiceEntitlement?.models.length) return;
    setSelectedVoiceModel((prev) => {
      if (prev && voiceEntitlement.models.some((m) => m.code === prev)) return prev;
      const firstAllowed = voiceEntitlement.models.find((m) => m.allowedForTier);
      return firstAllowed?.code ?? voiceEntitlement.models[0].code;
    });
  }, [voiceEntitlement]);

  const filteredTransactions = useMemo(() => {
    if (txFilter === 'ALL') return transactions;
    if (txFilter === 'CREDIT') {
      return transactions.filter(
        (tx) => tx.transactionType === 'TOPUP' || tx.transactionType === 'RELEASE_HOLD',
      );
    }
    return transactions.filter(
      (tx) => tx.transactionType === 'RESERVE_HOLD' || tx.transactionType === 'SETTLE_CHARGE',
    );
  }, [transactions, txFilter]);

  const handleSaveCap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingCap) return;
    setCapFeedback(null);

    const trimmed = capInput.trim();
    if (trimmed !== '' && !/^\d+$/.test(trimmed)) {
      setCapFeedback({ type: 'err', text: t.wallet.monthlyCapPlaceholder });
      return;
    }

    setIsSavingCap(true);
    try {
      const updated = await apiClient.updateSpendCap(trimmed === '' ? null : trimmed);
      onWalletUpdated(updated);
      setCapFeedback({ type: 'ok', text: t.saved });
    } catch (err) {
      setCapFeedback({
        type: 'err',
        text: err instanceof ApiClientError ? err.payload.message : t.chat.statusError,
      });
    } finally {
      setIsSavingCap(false);
    }
  };

  const handleVoicePreflight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreflighting || !selectedVoiceModel) return;
    setPreflightError(null);
    setPreflightResult(null);

    const parsedMin = Number(requestedMinutes);
    if (!Number.isFinite(parsedMin) || parsedMin < 1 || parsedMin > 1440) {
      setPreflightError('1–1440');
      return;
    }

    setIsPreflighting(true);
    try {
      const result = await apiClient.preflightVoiceSession({
        voiceModelCode: selectedVoiceModel,
        requestedSeconds: Math.round(parsedMin * 60),
      });
      setPreflightResult(result);
    } catch (err) {
      setPreflightError(
        err instanceof ApiClientError ? err.payload.message : t.chat.statusError,
      );
    } finally {
      setIsPreflighting(false);
    }
  };

  const handleMediaPreflight = async (mediaType: MediaGenerationType) => {
    if (mediaPreflightLoading) return;
    setMediaPreflightError(null);
    setMediaPreflightLoading(mediaType);
    try {
      const res = await apiClient.preflightMediaGeneration({ mediaType });
      setMediaPreflightResults((prev) => ({ ...prev, [mediaType]: res }));
    } catch (err) {
      setMediaPreflightError(
        err instanceof ApiClientError ? err.payload.message : t.chat.statusError,
      );
    } finally {
      setMediaPreflightLoading(null);
    }
  };

  const usedPercent =
    voiceEntitlement && voiceEntitlement.includedSeconds > 0
      ? Math.min(
          100,
          Math.round(
            ((voiceEntitlement.usedIncludedSeconds + voiceEntitlement.reservedIncludedSeconds) /
              voiceEntitlement.includedSeconds) *
              100,
          ),
        )
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFF]">{t.wallet.title}</h1>
          <p className="text-xs sm:text-sm text-[#8A99BA]">{t.wallet.subtitle}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={onRefresh} disabled={isLoading}>
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t.retry}</span>
        </Button>
      </div>

      {/* Explicit Honest Deposit Notice — No Fake Top-ups */}
      <NoticeBanner
        title={t.wallet.depositNoticeTitle}
        body={t.wallet.depositNoticeBody}
        tone="info"
      />

      {/* Balance Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Surface variant="glass" className="p-5 space-y-2">
          <p className="text-xs text-[#8A99BA]">{t.wallet.availableBalance}</p>
          <div className="flex items-baseline gap-2">
            <BidiText className="text-2xl sm:text-3xl font-bold text-[#2DD4BF]">
              {wallet ? formatBigIntMinor(wallet.availableMinor, locale) : '—'}
            </BidiText>
            <span className="text-xs text-[#8A99BA]">{t.currencyUnit}</span>
          </div>
        </Surface>

        <Surface variant="solid" className="p-5 space-y-2">
          <p className="text-xs text-[#8A99BA]">{t.wallet.reservedHold}</p>
          <div className="flex items-baseline gap-2">
            <BidiText className="text-2xl sm:text-3xl font-bold text-[#E6ECF8]">
              {wallet ? formatBigIntMinor(wallet.reservedMinor, locale) : '—'}
            </BidiText>
            <span className="text-xs text-[#8A99BA]">{t.currencyUnit}</span>
          </div>
        </Surface>

        <Surface variant="solid" className="p-5 space-y-3">
          <form onSubmit={handleSaveCap} className="space-y-2.5">
            <label htmlFor="monthly-spend-cap" className="block text-xs font-medium text-[#CBD7EE]">
              {t.wallet.monthlyCapTitle}
            </label>
            <input
              id="monthly-spend-cap"
              type="text"
              inputMode="numeric"
              dir="ltr"
              value={capInput}
              onChange={(e) => setCapInput(e.target.value)}
              placeholder={t.wallet.monthlyCapPlaceholder}
              className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-left text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#7D8EAE]">
                {wallet?.monthlySpendCapMinor
                  ? `${formatBigIntMinor(wallet.monthlySpendCapMinor, locale)} ${t.currencyUnit}`
                  : t.wallet.monthlyCapNone}
              </span>
              <Button type="submit" variant="primary" size="sm" disabled={isSavingCap}>
                {isSavingCap ? t.saving : t.wallet.saveCap}
              </Button>
            </div>
            {capFeedback && (
              <p
                className={`text-xs ${
                  capFeedback.type === 'ok' ? 'text-[#2DD4BF]' : 'text-[#FDA4AF]'
                }`}
              >
                {capFeedback.text}
              </p>
            )}
          </form>
        </Surface>
      </div>

      {/* Tiered Voice Quota & Rolling 24-Hour Entitlement */}
      {voiceEntitlement && (
        <section className="space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Mic className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
              <h2 className="text-sm sm:text-base font-semibold text-[#EEF3FC]">
                {t.voice.sectionTitle}
              </h2>
            </div>
            <p className="text-xs text-[#8A99BA]">{t.voice.sectionSubtitle}</p>
          </div>

          {/* Tier & Rolling Quota Metrics */}
          <Surface variant="glass" className="p-5 space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="space-y-1">
                <p className="text-xs text-[#8A99BA]">{t.voice.currentTierLabel}</p>
                <p className="text-base font-bold text-[#A78BFA]">
                  {t.voice.tierLabels[voiceEntitlement.tierCode]}
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-xs text-[#8A99BA]">{t.voice.includedAllowanceLabel}</p>
                <p className="text-base font-bold text-[#F8FAFF]">
                  <BidiText>{formatInt(Math.round(voiceEntitlement.includedMinutes), locale)}</BidiText>{' '}
                  <span className="text-xs font-normal text-[#8A99BA]">{t.voice.minutesUnit}</span>
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-xs text-[#8A99BA]">{t.voice.usedMinutesLabel}</p>
                <p className="text-base font-bold text-[#E6ECF8]">
                  <BidiText>{voiceEntitlement.usedIncludedMinutes}</BidiText>{' '}
                  <span className="text-xs font-normal text-[#8A99BA]">{t.voice.minutesUnit}</span>
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-xs text-[#8A99BA]">{t.voice.reservedMinutesLabel}</p>
                <p className="text-base font-bold text-[#FBBF24]">
                  <BidiText>{voiceEntitlement.reservedIncludedMinutes}</BidiText>{' '}
                  <span className="text-xs font-normal text-[#8A99BA]">{t.voice.minutesUnit}</span>
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-xs text-[#8A99BA]">{t.voice.remainingMinutesLabel}</p>
                <p className="text-base font-bold text-[#2DD4BF]">
                  <BidiText>{voiceEntitlement.remainingIncludedMinutes}</BidiText>{' '}
                  <span className="text-xs font-normal text-[#8A99BA]">{t.voice.minutesUnit}</span>
                </p>
              </div>
            </div>

            {/* Quota Utilization Bar */}
            <div className="space-y-2">
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7C5CFF] to-[#2DD4BF] transition-all"
                  style={{ width: `${usedPercent}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8A99BA]">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#7C5CFF]" aria-hidden="true" />
                    {t.voice.rollingWindowLabel}:{' '}
                    <BidiText className="text-[#CBD7EE]">
                      {formatInt(voiceEntitlement.rollingWindowHours, locale)}
                    </BidiText>{' '}
                    {t.voice.hoursUnit}
                  </span>
                  <span className="text-[#566484]">·</span>
                  <span>
                    {t.voice.maxSessionLabel}:{' '}
                    <BidiText className="text-[#CBD7EE]">
                      {formatInt(Math.round(voiceEntitlement.maxSessionMinutes), locale)}
                    </BidiText>{' '}
                    {t.voice.minutesUnit}
                  </span>
                </div>
                <div>
                  {voiceEntitlement.nextResetAt ? (
                    <span>
                      {t.voice.nextResetLabel}:{' '}
                      <BidiText className="text-[#CBD7EE]">
                        {new Date(voiceEntitlement.nextResetAt).toLocaleString()}
                      </BidiText>
                    </span>
                  ) : (
                    <span>{t.voice.noActiveWindowUsage}</span>
                  )}
                </div>
              </div>
            </div>
          </Surface>

          {/* Voice Model Access Policy + Paid Overage Estimator */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Voice Model Access List */}
            <Surface variant="solid" className="lg:col-span-6 p-5 space-y-3">
              <h3 className="text-xs sm:text-sm font-semibold text-[#EEF3FC]">
                {t.voice.modelsSectionTitle}
              </h3>
              <div className="divide-y divide-white/[0.06]">
                {voiceEntitlement.models.map((model) => (
                  <div
                    key={model.code}
                    className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium text-[#EEF3FC]">
                        {model.displayName}
                      </p>
                      <p className="text-[11px] text-[#7D8EAE]">
                        <BidiText>{model.code}</BidiText> · {t.voice.qualityLabels[model.qualityTier]}
                      </p>
                    </div>
                    <div className="flex flex-col items-start gap-1 text-xs sm:items-end">
                      <StatusText
                        tone={model.allowedForTier ? 'positive' : 'neutral'}
                        label={model.allowedForTier ? t.voice.modelAllowed : t.voice.modelRestricted}
                      />
                      <StatusText
                        tone={model.adapterConfigured ? 'positive' : 'pending'}
                        label={
                          model.adapterConfigured
                            ? t.voice.modelProviderReady
                            : t.voice.modelProviderUnconfigured
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Surface>

            {/* Paid Overage via Existing Wallet + Preflight Estimator */}
            <Surface variant="solid" className="lg:col-span-6 p-5 space-y-4">
              <div className="space-y-1">
                <h3 className="text-xs sm:text-sm font-semibold text-[#EEF3FC]">
                  {t.voice.overageSectionTitle}
                </h3>
                <p className="text-xs text-[#8A99BA]">
                  {voiceEntitlement.allowPaidOverage
                    ? t.voice.overageWalletNote
                    : t.voice.overageDisabledNote}
                </p>
                <p className="text-xs text-[#CBD7EE] pt-1">
                  {t.voice.overageRateLabel}:{' '}
                  <BidiText className="font-semibold text-[#2DD4BF]">
                    {formatBigIntMinor(voiceEntitlement.overagePricePerMinuteMinor, locale)}
                  </BidiText>{' '}
                  {t.currencyUnit} / {t.voice.minutesUnit}
                </p>
              </div>

              <form onSubmit={handleVoicePreflight} className="space-y-3 border-t border-white/[0.06] pt-3">
                <p className="text-xs font-medium text-[#DCE6FA]">{t.voice.preflightTitle}</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="voice-preflight-model"
                      className="block text-[11px] text-[#8A99BA]"
                    >
                      {t.voice.preflightModelLabel}
                    </label>
                    <select
                      id="voice-preflight-model"
                      value={selectedVoiceModel}
                      onChange={(e) => setSelectedVoiceModel(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs text-[#F1F5FD]"
                    >
                      {voiceEntitlement.models.map((m) => (
                        <option key={m.code} value={m.code}>
                          {m.displayName} ({t.voice.qualityLabels[m.qualityTier]})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="voice-preflight-minutes"
                      className="block text-[11px] text-[#8A99BA]"
                    >
                      {t.voice.preflightMinutesLabel}
                    </label>
                    <input
                      id="voice-preflight-minutes"
                      type="number"
                      min={1}
                      max={Math.max(1, Math.round(voiceEntitlement.maxSessionMinutes))}
                      dir="ltr"
                      value={requestedMinutes}
                      onChange={(e) => setRequestedMinutes(e.target.value)}
                      className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-left text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
                    />
                  </div>
                </div>

                <Button type="submit" variant="secondary" size="sm" disabled={isPreflighting}>
                  {isPreflighting ? t.loading : t.voice.preflightAction}
                </Button>

                {preflightError && (
                  <p className="text-xs text-[#FDA4AF]" role="alert">
                    {preflightError}
                  </p>
                )}

                {preflightResult && (
                  <div className="rounded-xl border border-white/[0.08] bg-[#080D19] p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[#8A99BA]">{t.voice.preflightIncludedSplit}</span>
                      <BidiText className="font-semibold text-[#E6ECF8]">
                        {Math.round((preflightResult.includedSecondsToUse / 60) * 100) / 100}{' '}
                        {t.voice.minutesUnit}
                      </BidiText>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#8A99BA]">{t.voice.preflightOverageSplit}</span>
                      <BidiText className="font-semibold text-[#E6ECF8]">
                        {Math.round((preflightResult.overageSecondsToUse / 60) * 100) / 100}{' '}
                        {t.voice.minutesUnit}
                      </BidiText>
                    </div>
                    <div className="flex items-center justify-between border-t border-white/[0.06] pt-2">
                      <span className="text-[#8A99BA]">{t.voice.preflightEstimatedCost}</span>
                      <span className="font-semibold text-[#2DD4BF]">
                        <BidiText>
                          {formatBigIntMinor(preflightResult.estimatedOverageCostMinor, locale)}
                        </BidiText>{' '}
                        {t.currencyUnit}
                      </span>
                    </div>
                    <div className="pt-1 space-y-1">
                      <StatusText
                        tone={preflightResult.walletSufficientForOverage ? 'positive' : 'negative'}
                        label={
                          preflightResult.walletSufficientForOverage
                            ? t.voice.preflightWalletSufficient
                            : t.voice.preflightWalletInsufficient
                        }
                      />
                      {!preflightResult.providerAdapterVerified && (
                        <p className="text-[11px] leading-5 text-[#FBBF24]">
                          {t.voice.preflightProviderBlocked}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </form>
            </Surface>
          </div>
        </section>
      )}

      {/* Independent Image & Video Generation Entitlements */}
      {mediaEntitlement && (
        <section className="space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-[#2DD4BF]" aria-hidden="true" />
              <h2 className="text-sm sm:text-base font-semibold text-[#EEF3FC]">
                {t.media.sectionTitle}
              </h2>
            </div>
            <p className="text-xs text-[#8A99BA]">{t.media.sectionSubtitle}</p>
          </div>

          {mediaPreflightError && (
            <p className="text-xs text-[#FDA4AF]" role="alert">
              {mediaPreflightError}
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {([mediaEntitlement.image, mediaEntitlement.video] as const).map((bucket) => {
              const isImage = bucket.mediaType === 'IMAGE';
              const preflight = mediaPreflightResults[bucket.mediaType];
              const pct =
                bucket.enabled && bucket.quotaLimit > 0
                  ? Math.min(100, Math.round((bucket.remainingUnits / bucket.quotaLimit) * 100))
                  : 0;
              return (
                <Surface key={bucket.mediaType} variant="solid" className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                          isImage
                            ? 'border-[#2DD4BF]/30 bg-[#2DD4BF]/12 text-[#2DD4BF]'
                            : 'border-[#7C5CFF]/30 bg-[#7C5CFF]/15 text-[#A78BFA]'
                        }`}
                      >
                        {isImage ? (
                          <ImageIcon className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Film className="h-4 w-4" aria-hidden="true" />
                        )}
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-[#EEF3FC]">
                          {isImage ? t.media.imageQuotaTitle : t.media.videoQuotaTitle}
                        </h3>
                        <p className="text-[11px] text-[#8A99BA]">
                          {t.media.resetPeriodLabel}:{' '}
                          <BidiText className="text-[#CBD7EE]">
                            {formatInt(bucket.resetPeriodHours, locale)}
                          </BidiText>{' '}
                          {t.voice.hoursUnit}
                        </p>
                      </div>
                    </div>
                    <StatusText
                      tone={bucket.enabled ? 'positive' : 'neutral'}
                      label={bucket.enabled ? t.media.enabledForTier : t.media.disabledForTier}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-xs">
                    <div className="rounded-xl border border-white/[0.06] bg-[#080D19] p-3">
                      <p className="text-[11px] text-[#8A99BA]">{t.media.remainingOfTotal}</p>
                      <p className="mt-1 text-base font-bold text-[#2DD4BF]">
                        <BidiText>{formatInt(bucket.remainingUnits, locale)}</BidiText>{' '}
                        <span className="text-xs font-normal text-[#8A99BA]">
                          / <BidiText>{formatInt(bucket.quotaLimit, locale)}</BidiText>
                        </span>
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/[0.06] bg-[#080D19] p-3">
                      <p className="text-[11px] text-[#8A99BA]">{t.media.usedUnitsLabel}</p>
                      <p className="mt-1 text-base font-bold text-[#EEF3FC]">
                        <BidiText>{formatInt(bucket.usedUnits, locale)}</BidiText>
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/[0.06] bg-[#080D19] p-3">
                      <p className="text-[11px] text-[#8A99BA]">{t.media.reservedUnitsLabel}</p>
                      <p className="mt-1 text-base font-bold text-[#FBBF24]">
                        <BidiText>
                          {formatInt(bucket.reservedUnits + bucket.pendingReconciliationUnits, locale)}
                        </BidiText>
                      </p>
                    </div>
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className={`h-full rounded-full ${isImage ? 'bg-[#2DD4BF]' : 'bg-[#7C5CFF]'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="space-y-1.5 text-xs text-[#8A99BA]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>{t.media.overageRateLabel}</span>
                      {bucket.allowPaidOverage ? (
                        <span className="font-semibold text-[#E6ECF8]">
                          <BidiText>{formatBigIntMinor(bucket.overagePriceMinor, locale)}</BidiText>{' '}
                          {t.currencyUnit}
                        </span>
                      ) : (
                        <span className="text-[#7D8EAE]">{t.media.overageDisabled}</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusText
                        tone={bucket.engineAvailable ? 'positive' : 'pending'}
                        label={
                          bucket.engineAvailable ? t.media.engineReady : t.media.engineUnconfigured
                        }
                      />
                      {bucket.nextResetAt && (
                        <span>
                          {t.media.nextResetLabel}:{' '}
                          <BidiText className="text-[#CBD7EE]">
                            {new Date(bucket.nextResetAt).toLocaleString()}
                          </BidiText>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-1">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={mediaPreflightLoading === bucket.mediaType}
                      onClick={() => void handleMediaPreflight(bucket.mediaType)}
                    >
                      {mediaPreflightLoading === bucket.mediaType
                        ? t.loading
                        : isImage
                          ? t.media.preflightImageAction
                          : t.media.preflightVideoAction}
                    </Button>
                  </div>

                  {preflight && (
                    <div className="rounded-xl border border-white/[0.08] bg-[#080D19] p-3.5 space-y-1.5 text-xs">
                      <p className="font-medium text-[#EEF3FC]">
                        {preflight.willUseIncludedUnit
                          ? t.media.preflightIncludedReady
                          : t.media.preflightRequiresOverage}
                      </p>
                      {!preflight.willUseIncludedUnit && preflight.allowPaidOverage && (
                        <p className="text-[#9BA9C6]">
                          <BidiText>{formatBigIntMinor(preflight.overagePriceMinor, locale)}</BidiText>{' '}
                          {t.currencyUnit} ·{' '}
                          <span
                            className={
                              preflight.walletSufficientForOverage
                                ? 'text-[#2DD4BF]'
                                : 'text-[#FDA4AF]'
                            }
                          >
                            {preflight.walletSufficientForOverage
                              ? t.voice.preflightWalletSufficient
                              : t.voice.preflightWalletInsufficient}
                          </span>
                        </p>
                      )}
                      {!preflight.engineAvailable && (
                        <p className="text-[11px] leading-5 text-[#FBBF24]">
                          {t.media.preflightEngineBlocked}
                        </p>
                      )}
                    </div>
                  )}
                </Surface>
              );
            })}
          </div>
        </section>
      )}

      {/* Subscription Purchase History & Entitlement Snapshots */}
      <section className="space-y-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
            <h2 className="text-sm sm:text-base font-semibold text-[#EEF3FC]">
              {t.media.snapshotsTitle}
            </h2>
          </div>
          <p className="text-xs text-[#8A99BA]">{t.media.snapshotsSubtitle}</p>
        </div>

        {subscriptionSnapshots.length === 0 ? (
          <Surface variant="subtle" className="p-6 text-center text-xs text-[#8A99BA]">
            {t.media.snapshotsEmpty}
          </Surface>
        ) : (
          <Surface variant="solid" className="divide-y divide-white/[0.06] overflow-hidden">
            {subscriptionSnapshots.map((snap) => (
              <div
                key={snap.id}
                className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                    <span className="font-semibold text-[#A78BFA]">
                      {snap.previousTierCode
                        ? `${snap.previousTierCode} → ${snap.tierCode}`
                        : snap.tierCode}
                    </span>
                    <span className="text-[#7384A8]">·</span>
                    <span className="text-xs text-[#CBD7EE]">{snap.reason}</span>
                  </div>
                  <p className="text-[11px] text-[#8A99BA]">
                    {t.voice.dashboardCardTitle}:{' '}
                    <BidiText>{formatInt(Math.round(snap.voiceIncludedSeconds / 60), locale)}</BidiText>{' '}
                    {t.voice.minutesUnit} · {t.media.imageQuotaTitle}:{' '}
                    <BidiText>{formatInt(snap.imageQuotaLimit, locale)}</BidiText> ·{' '}
                    {t.media.videoQuotaTitle}:{' '}
                    <BidiText>{formatInt(snap.videoQuotaLimit, locale)}</BidiText>
                  </p>
                  <p className="text-[11px] text-[#7384A8]">
                    <BidiText>{new Date(snap.effectiveFrom).toLocaleString()}</BidiText>
                  </p>
                </div>
                <div className="text-end text-xs">
                  <span className="text-[#8A99BA]">{t.media.snapshotPurchaseAmount}: </span>
                  <BidiText className="font-semibold text-[#2DD4BF]">
                    {formatBigIntMinor(snap.purchaseAmountMinor, locale)}
                  </BidiText>{' '}
                  <span className="text-[#8A99BA]">{t.currencyUnit}</span>
                </div>
              </div>
            ))}
          </Surface>
        )}
      </section>

      {/* Double-Entry Ledger Transactions */}
      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm sm:text-base font-semibold text-[#EEF3FC]">
            {t.wallet.transactionsTitle}
          </h2>
          <SegmentedControl<TxFilter>
            ariaLabel="Filter ledger transactions"
            value={txFilter}
            onChange={setTxFilter}
            options={[
              { value: 'ALL', label: t.wallet.filterAll },
              { value: 'CREDIT', label: t.wallet.filterCredit },
              { value: 'DEBIT', label: t.wallet.filterDebit },
            ]}
            className="w-full sm:w-auto"
          />
        </div>

        {filteredTransactions.length === 0 ? (
          <Surface variant="subtle" className="p-8 text-center space-y-2">
            <WalletIcon className="mx-auto h-6 w-6 text-[#7384A8]" aria-hidden="true" />
            <p className="text-xs sm:text-sm text-[#8A99BA]">{t.wallet.emptyTransactions}</p>
          </Surface>
        ) : (
          <Surface variant="solid" className="divide-y divide-white/[0.06] overflow-hidden">
            {filteredTransactions.map((tx) => {
              const primaryAmount = tx.entries[0]?.amountMinor ?? '0';
              const isCredit =
                tx.transactionType === 'TOPUP' || tx.transactionType === 'RELEASE_HOLD';
              return (
                <div
                  key={tx.id}
                  className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                      <span className="font-semibold text-[#EEF3FC]">
                        {t.wallet.txTypes[tx.transactionType]}
                      </span>
                      <span className="text-[#7384A8]">·</span>
                      <span className="text-xs text-[#9BA9C6]">{tx.reason}</span>
                    </div>
                    <p className="text-[11px] text-[#7384A8]">
                      <BidiText>{new Date(tx.createdAt).toLocaleString()}</BidiText>
                    </p>
                  </div>
                  <div className="text-end">
                    <BidiText
                      className={`text-sm font-semibold ${
                        isCredit ? 'text-[#2DD4BF]' : 'text-[#E6ECF8]'
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {formatBigIntMinor(primaryAmount, locale)}
                    </BidiText>{' '}
                    <span className="text-xs text-[#8A99BA]">{t.currencyUnit}</span>
                  </div>
                </div>
              );
            })}
          </Surface>
        )}
      </section>
    </div>
  );
};

