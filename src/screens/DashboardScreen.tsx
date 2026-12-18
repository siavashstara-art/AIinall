import React from 'react';
import {
  ArrowUpRight,
  Cpu,
  Film,
  GitCompareArrows,
  Image as ImageIcon,
  KeyRound,
  MessageSquare,
  Mic,
  RefreshCw,
  Settings,
  Wallet,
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
  const providerSummary = health?.providers?.[0];
  const providerReady = providerSummary && providerSummary.status === 'HEALTHY';

  const quickItems: Array<{
    id: Exclude<ScreenId, 'welcome' | 'dashboard'>;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'chat', Icon: MessageSquare },
    { id: 'models', Icon: Cpu },
    { id: 'compare', Icon: GitCompareArrows },
    { id: 'wallet', Icon: Wallet },
    { id: 'developer', Icon: KeyRound },
    { id: 'settings', Icon: Settings },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFF]">{t.dashboard.title}</h1>
        <Button variant="secondary" size="sm" onClick={onRefresh} disabled={isLoadingData}>
          <RefreshCw className={`h-3.5 w-3.5 ${isLoadingData ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t.retry}</span>
        </Button>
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

      {/* Wallet & Recorded Usage Summary */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Surface variant="solid" className="p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#8A99BA]">
            <span>{t.dashboard.walletAvailable}</span>
            <button
              type="button"
              onClick={() => onNavigate('wallet')}
              className="text-[#A78BFA] hover:underline cursor-pointer"
            >
              {t.dashboard.openWallet}
            </button>
          </div>
          <div className="flex items-baseline gap-1.5">
            <BidiText className="text-2xl font-bold text-[#2DD4BF]">
              {wallet ? formatBigIntMinor(wallet.availableMinor, locale) : '—'}
            </BidiText>
            <span className="text-xs text-[#8A99BA]">{t.currencyUnit}</span>
          </div>
        </Surface>

        <Surface variant="solid" className="p-4 space-y-2">
          <p className="text-xs text-[#8A99BA]">{t.dashboard.walletReserved}</p>
          <div className="flex items-baseline gap-1.5">
            <BidiText className="text-2xl font-bold text-[#E6ECF8]">
              {wallet ? formatBigIntMinor(wallet.reservedMinor, locale) : '—'}
            </BidiText>
            <span className="text-xs text-[#8A99BA]">{t.currencyUnit}</span>
          </div>
        </Surface>

        <Surface variant="solid" className="p-4 space-y-2">
          <p className="text-xs text-[#8A99BA]">{t.dashboard.usageRequests}</p>
          <BidiText className="text-2xl font-bold text-[#E6ECF8]">
            {usage ? formatInt(usage.summary.recordCount, locale) : '—'}
          </BidiText>
        </Surface>

        <Surface variant="solid" className="p-4 space-y-2">
          <p className="text-xs text-[#8A99BA]">{t.dashboard.usageTokens}</p>
          <BidiText className="text-2xl font-bold text-[#E6ECF8]">
            {usage ? formatInt(usage.summary.totalTokens, locale) : '—'}
          </BidiText>
        </Surface>
      </section>

      {/* Subscription Entitlements Overview: Voice + Independent Image & Video Quotas */}
      {(voiceEntitlement || mediaEntitlement) && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {voiceEntitlement && (
            <Surface variant="glass" className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#7C5CFF]/30 bg-[#7C5CFF]/15 text-[#A78BFA]">
                    <Mic className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#EEF3FC]">
                      {t.voice.dashboardCardTitle}
                    </p>
                    <p className="text-[11px] text-[#2DD4BF]">
                      {t.voice.tierLabels[voiceEntitlement.tierCode]} ·{' '}
                      <BidiText>{formatInt(voiceEntitlement.rollingWindowHours, locale)}</BidiText>{' '}
                      {t.voice.hoursUnit}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('wallet')}
                  className="text-[11px] font-medium text-[#A78BFA] hover:underline cursor-pointer"
                >
                  {t.voice.dashboardManageLink}
                </button>
              </div>
              <div className="flex items-baseline gap-1.5">
                <BidiText className="text-xl font-bold text-[#F8FAFF]">
                  {formatInt(Math.round(voiceEntitlement.remainingIncludedMinutes), locale)}
                </BidiText>
                <span className="text-xs text-[#8A99BA]">
                  / <BidiText>{formatInt(Math.round(voiceEntitlement.includedMinutes), locale)}</BidiText>{' '}
                  {t.voice.minutesUnit}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7C5CFF] to-[#2DD4BF]"
                  style={{
                    width: `${
                      voiceEntitlement.includedSeconds > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (voiceEntitlement.remainingIncludedSeconds /
                                voiceEntitlement.includedSeconds) *
                                100,
                            ),
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
            </Surface>
          )}

          {mediaEntitlement && (
            <>
              <Surface variant="glass" className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#2DD4BF]/30 bg-[#2DD4BF]/12 text-[#2DD4BF]">
                      <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#EEF3FC]">
                        {t.media.imageQuotaTitle}
                      </p>
                      <p className="text-[11px] text-[#8A99BA]">
                        <BidiText>
                          {formatInt(mediaEntitlement.image.resetPeriodHours, locale)}
                        </BidiText>{' '}
                        {t.voice.hoursUnit}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('wallet')}
                    className="text-[11px] font-medium text-[#A78BFA] hover:underline cursor-pointer"
                  >
                    {t.voice.dashboardManageLink}
                  </button>
                </div>
                {mediaEntitlement.image.enabled ? (
                  <>
                    <div className="flex items-baseline gap-1.5">
                      <BidiText className="text-xl font-bold text-[#2DD4BF]">
                        {formatInt(mediaEntitlement.image.remainingUnits, locale)}
                      </BidiText>
                      <span className="text-xs text-[#8A99BA]">
                        / <BidiText>{formatInt(mediaEntitlement.image.quotaLimit, locale)}</BidiText>{' '}
                        {t.media.unitsUnit}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full rounded-full bg-[#2DD4BF]"
                        style={{
                          width: `${
                            mediaEntitlement.image.quotaLimit > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (mediaEntitlement.image.remainingUnits /
                                      mediaEntitlement.image.quotaLimit) *
                                      100,
                                  ),
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </>
                ) : (
                  <p className="text-xs leading-5 text-[#8A99BA]">{t.media.disabledForTier}</p>
                )}
              </Surface>

              <Surface variant="glass" className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#7C5CFF]/30 bg-[#7C5CFF]/15 text-[#A78BFA]">
                      <Film className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#EEF3FC]">
                        {t.media.videoQuotaTitle}
                      </p>
                      <p className="text-[11px] text-[#8A99BA]">
                        <BidiText>
                          {formatInt(mediaEntitlement.video.resetPeriodHours, locale)}
                        </BidiText>{' '}
                        {t.voice.hoursUnit}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('wallet')}
                    className="text-[11px] font-medium text-[#A78BFA] hover:underline cursor-pointer"
                  >
                    {t.voice.dashboardManageLink}
                  </button>
                </div>
                {mediaEntitlement.video.enabled ? (
                  <>
                    <div className="flex items-baseline gap-1.5">
                      <BidiText className="text-xl font-bold text-[#A78BFA]">
                        {formatInt(mediaEntitlement.video.remainingUnits, locale)}
                      </BidiText>
                      <span className="text-xs text-[#8A99BA]">
                        / <BidiText>{formatInt(mediaEntitlement.video.quotaLimit, locale)}</BidiText>{' '}
                        {t.media.unitsUnit}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full rounded-full bg-[#7C5CFF]"
                        style={{
                          width: `${
                            mediaEntitlement.video.quotaLimit > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (mediaEntitlement.video.remainingUnits /
                                      mediaEntitlement.video.quotaLimit) *
                                      100,
                                  ),
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </>
                ) : (
                  <p className="text-xs leading-5 text-[#8A99BA]">{t.media.disabledForTier}</p>
                )}
              </Surface>
            </>
          )}
        </section>
      )}

      {/* Centerpiece Prompt Composer */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold text-[#DCE6FA]">{t.dashboard.composerTitle}</h2>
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

      {/* Quick Access + Live Health */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="lg:col-span-7 space-y-3">
          <h2 className="text-sm font-semibold text-[#DCE6FA]">{t.dashboard.quickAccess}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {quickItems.map(({ id, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className="flex min-h-[76px] flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0D1426]/90 p-4 text-start transition-colors hover:border-[#7C5CFF]/45 hover:bg-[#121B33] cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <Icon className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
                  <ArrowUpRight className="h-3.5 w-3.5 text-[#6E7FA3]" aria-hidden="true" />
                </div>
                <span className="text-xs sm:text-sm font-medium text-[#E6ECF8]">
                  {t.nav[id]}
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#DCE6FA]">{t.dashboard.systemStatusTitle}</h2>
          <Surface variant="subtle" className="p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#8A99BA]">{t.dashboard.storageLabel}</span>
              <StatusText
                tone={health?.storage.authoritative ? 'positive' : 'pending'}
                label={
                  health?.storage.authoritative
                    ? t.dashboard.authoritativeDb
                    : t.dashboard.nonPersistentFallback
                }
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#8A99BA]">{t.dashboard.providerLabel}</span>
              <StatusText
                tone={providerReady ? 'positive' : 'pending'}
                label={
                  providerReady
                    ? t.dashboard.providerConnected
                    : t.dashboard.providerUnconfigured
                }
              />
            </div>
            {providerSummary && (
              <p className="border-t border-white/[0.07] pt-3 text-xs leading-6 text-[#8A99BA]">
                <BidiText className="text-[#CBD7EE]">{providerSummary.providerCode}</BidiText>
                {' — '}
                {providerSummary.message}
              </p>
            )}
          </Surface>
        </section>
      </div>
    </div>
  );
};
