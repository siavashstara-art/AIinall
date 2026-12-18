import React, { useCallback, useEffect, useState } from 'react';
import { LogOut, Mic, Shield, SlidersHorizontal } from 'lucide-react';
import {
  formatBigIntMinor,
  formatInt,
  SUPPORTED_LOCALES,
  type CopyDictionary,
} from '../i18n/translations';
import { ApiClientError, apiClient } from '../lib/apiClient';
import type {
  AdminVoiceModelDto,
  Locale,
  MediaTierPolicyDto,
  PublicUserDto,
  RoutingProfile,
  SubscriptionTierCode,
  VoiceEntitlementDto,
  VoiceTierPolicyDto,
} from '../types/tavana';
import { BidiText } from '../components/design-system/BidiText';
import { Button } from '../components/design-system/Button';
import { NoticeBanner } from '../components/design-system/NoticeBanner';
import { SegmentedControl } from '../components/design-system/SegmentedControl';
import { StatusText } from '../components/design-system/StatusText';
import { Surface } from '../components/design-system/Surface';
import { PWAInstallControl } from '../components/layout/PWAInstallControl';

interface SettingsScreenProps {
  locale: Locale;
  onChangeLocale: (locale: Locale) => void;
  t: CopyDictionary;
  user: PublicUserDto;
  onUserUpdated: (user: PublicUserDto) => void;
  voiceEntitlement: VoiceEntitlementDto | null;
  onRefreshWorkspace: () => void;
  profile: RoutingProfile;
  onChangeProfile: (profile: RoutingProfile) => void;
  maxOutputTokens: number;
  onChangeMaxOutputTokens: (value: number) => void;
  onLogout: () => Promise<void>;
}

const TOKEN_PRESETS = [512, 1024, 2048, 4096];
const TIER_ORDER: SubscriptionTierCode[] = ['FREE', 'BASIC_GO', 'PLUS', 'PRO'];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  locale,
  onChangeLocale,
  t,
  user,
  onUserUpdated,
  voiceEntitlement,
  onRefreshWorkspace,
  profile,
  onChangeProfile,
  maxOutputTokens,
  onChangeMaxOutputTokens,
  onLogout,
}) => {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Admin voice policy editor state (only fetched & shown when user has ADMIN role)
  const isAdmin = user.roles.includes('ADMIN');
  const [adminPolicies, setAdminPolicies] = useState<VoiceTierPolicyDto[]>([]);
  const [adminModels, setAdminModels] = useState<AdminVoiceModelDto[]>([]);
  const [selectedAdminTier, setSelectedAdminTier] = useState<SubscriptionTierCode>('BASIC_GO');
  const [draftIncludedMin, setDraftIncludedMin] = useState('180');
  const [draftWindowHours, setDraftWindowHours] = useState('24');
  const [draftMaxSessionMin, setDraftMaxSessionMin] = useState('30');
  const [draftOveragePrice, setDraftOveragePrice] = useState('1000');
  const [draftAllowOverage, setDraftAllowOverage] = useState(true);
  const [draftAllowedModels, setDraftAllowedModels] = useState<string[]>([]);
  const [isSavingPolicy, setIsSavingPolicy] = useState(false);
  const [policyFeedback, setPolicyFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  // Admin media (image & video) policy editor state
  const [adminMediaPolicies, setAdminMediaPolicies] = useState<MediaTierPolicyDto[]>([]);
  const [selectedMediaTier, setSelectedMediaTier] = useState<SubscriptionTierCode>('PLUS');
  const [draftImageEnabled, setDraftImageEnabled] = useState(true);
  const [draftImageQuota, setDraftImageQuota] = useState('8');
  const [draftImageResetHours, setDraftImageResetHours] = useState('720');
  const [draftImageOveragePrice, setDraftImageOveragePrice] = useState('6000');
  const [draftImageAllowOverage, setDraftImageAllowOverage] = useState(true);
  const [draftVideoEnabled, setDraftVideoEnabled] = useState(true);
  const [draftVideoQuota, setDraftVideoQuota] = useState('3');
  const [draftVideoResetHours, setDraftVideoResetHours] = useState('720');
  const [draftVideoOveragePrice, setDraftVideoOveragePrice] = useState('25000');
  const [draftVideoAllowOverage, setDraftVideoAllowOverage] = useState(true);
  const [isSavingMediaPolicy, setIsSavingMediaPolicy] = useState(false);
  const [mediaPolicyFeedback, setMediaPolicyFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    setDisplayName(user.displayName);
  }, [user.displayName]);

  const hydrateDraftFromPolicy = useCallback((policy: VoiceTierPolicyDto) => {
    setDraftIncludedMin(String(Math.round(policy.includedSeconds / 60)));
    setDraftWindowHours(String(policy.rollingWindowHours));
    setDraftMaxSessionMin(String(Math.round(policy.maxSessionSeconds / 60)));
    setDraftOveragePrice(policy.overagePricePerMinuteMinor);
    setDraftAllowOverage(policy.allowPaidOverage);
    setDraftAllowedModels([...policy.allowedVoiceModelCodes]);
  }, []);

  const hydrateDraftFromMediaPolicy = useCallback((policy: MediaTierPolicyDto) => {
    setDraftImageEnabled(policy.imageEnabled);
    setDraftImageQuota(String(policy.imageQuotaLimit));
    setDraftImageResetHours(String(policy.imageResetPeriodHours));
    setDraftImageOveragePrice(policy.imageOveragePriceMinor);
    setDraftImageAllowOverage(policy.imageAllowPaidOverage);
    setDraftVideoEnabled(policy.videoEnabled);
    setDraftVideoQuota(String(policy.videoQuotaLimit));
    setDraftVideoResetHours(String(policy.videoResetPeriodHours));
    setDraftVideoOveragePrice(policy.videoOveragePriceMinor);
    setDraftVideoAllowOverage(policy.videoAllowPaidOverage);
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    void Promise.all([apiClient.listAdminVoicePolicies(), apiClient.listAdminMediaPolicies()])
      .then(([voiceRes, mediaRes]) => {
        if (!active) return;
        setAdminPolicies(voiceRes.policies);
        setAdminModels(voiceRes.models);
        const initialVoice =
          voiceRes.policies.find((p) => p.tierCode === selectedAdminTier) ?? voiceRes.policies[0];
        if (initialVoice) {
          setSelectedAdminTier(initialVoice.tierCode);
          hydrateDraftFromPolicy(initialVoice);
        }

        setAdminMediaPolicies(mediaRes.policies);
        const initialMedia =
          mediaRes.policies.find((p) => p.tierCode === selectedMediaTier) ?? mediaRes.policies[0];
        if (initialMedia) {
          setSelectedMediaTier(initialMedia.tierCode);
          hydrateDraftFromMediaPolicy(initialMedia);
        }
      })
      .catch(() => {
        // Non-admin or expired session handled globally
      });
    return () => {
      active = false;
    };
  }, [
    isAdmin,
    hydrateDraftFromPolicy,
    hydrateDraftFromMediaPolicy,
    selectedAdminTier,
    selectedMediaTier,
  ]);

  const handleSelectAdminTier = (tier: SubscriptionTierCode) => {
    setSelectedAdminTier(tier);
    setPolicyFeedback(null);
    const match = adminPolicies.find((p) => p.tierCode === tier);
    if (match) {
      hydrateDraftFromPolicy(match);
    }
  };

  const handleToggleAdminModel = (code: string) => {
    setDraftAllowedModels((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  };

  const handleSaveAdminPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || isSavingPolicy) return;
    setPolicyFeedback(null);

    const includedMinutes = Number(draftIncludedMin);
    const rollingWindowHours = Number(draftWindowHours);
    const maxSessionMinutes = Number(draftMaxSessionMin);
    const overageTrimmed = draftOveragePrice.trim();

    if (
      !Number.isInteger(includedMinutes) ||
      includedMinutes < 0 ||
      !Number.isInteger(rollingWindowHours) ||
      rollingWindowHours < 1 ||
      !Number.isInteger(maxSessionMinutes) ||
      maxSessionMinutes < 1 ||
      !/^\d+$/.test(overageTrimmed)
    ) {
      setPolicyFeedback({ type: 'err', text: t.chat.statusError });
      return;
    }

    setIsSavingPolicy(true);
    try {
      const { policy } = await apiClient.updateAdminVoicePolicy(selectedAdminTier, {
        includedMinutes,
        rollingWindowHours,
        maxSessionMinutes,
        overagePricePerMinuteMinor: overageTrimmed,
        allowPaidOverage: draftAllowOverage,
        allowedVoiceModelCodes: draftAllowedModels,
      });
      setAdminPolicies((prev) => prev.map((p) => (p.tierCode === policy.tierCode ? policy : p)));
      hydrateDraftFromPolicy(policy);
      setPolicyFeedback({ type: 'ok', text: t.voice.adminSavedTier });
      onRefreshWorkspace();
    } catch (err) {
      setPolicyFeedback({
        type: 'err',
        text: err instanceof ApiClientError ? err.payload.message : t.chat.statusError,
      });
    } finally {
      setIsSavingPolicy(false);
    }
  };

  const handleSelectMediaTier = (tier: SubscriptionTierCode) => {
    setSelectedMediaTier(tier);
    setMediaPolicyFeedback(null);
    const match = adminMediaPolicies.find((p) => p.tierCode === tier);
    if (match) {
      hydrateDraftFromMediaPolicy(match);
    }
  };

  const handleSaveAdminMediaPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || isSavingMediaPolicy) return;
    setMediaPolicyFeedback(null);

    const imageQuotaLimit = Number(draftImageQuota);
    const imageResetPeriodHours = Number(draftImageResetHours);
    const videoQuotaLimit = Number(draftVideoQuota);
    const videoResetPeriodHours = Number(draftVideoResetHours);
    const imgPrice = draftImageOveragePrice.trim();
    const vidPrice = draftVideoOveragePrice.trim();

    if (
      !Number.isInteger(imageQuotaLimit) ||
      imageQuotaLimit < 0 ||
      !Number.isInteger(imageResetPeriodHours) ||
      imageResetPeriodHours < 1 ||
      !Number.isInteger(videoQuotaLimit) ||
      videoQuotaLimit < 0 ||
      !Number.isInteger(videoResetPeriodHours) ||
      videoResetPeriodHours < 1 ||
      !/^\d+$/.test(imgPrice) ||
      !/^\d+$/.test(vidPrice)
    ) {
      setMediaPolicyFeedback({ type: 'err', text: t.chat.statusError });
      return;
    }

    setIsSavingMediaPolicy(true);
    try {
      const { policy } = await apiClient.updateAdminMediaPolicy(selectedMediaTier, {
        imageEnabled: draftImageEnabled,
        imageQuotaLimit,
        imageResetPeriodHours,
        imageOveragePriceMinor: imgPrice,
        imageAllowPaidOverage: draftImageAllowOverage,
        videoEnabled: draftVideoEnabled,
        videoQuotaLimit,
        videoResetPeriodHours,
        videoOveragePriceMinor: vidPrice,
        videoAllowPaidOverage: draftVideoAllowOverage,
      });
      setAdminMediaPolicies((prev) =>
        prev.map((p) => (p.tierCode === policy.tierCode ? policy : p)),
      );
      hydrateDraftFromMediaPolicy(policy);
      setMediaPolicyFeedback({ type: 'ok', text: t.media.adminSavedMessage });
      onRefreshWorkspace();
    } catch (err) {
      setMediaPolicyFeedback({
        type: 'err',
        text: err instanceof ApiClientError ? err.payload.message : t.chat.statusError,
      });
    } finally {
      setIsSavingMediaPolicy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setFeedback(null);

    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setFeedback({ type: 'err', text: t.welcome.validationName });
      return;
    }

    setIsSaving(true);
    try {
      const updated = await apiClient.updateProfile({ displayName: trimmed, locale });
      onUserUpdated(updated);
      setFeedback({ type: 'ok', text: t.saved });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiClientError ? err.payload.message : t.chat.statusError,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogoutClick = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFF]">{t.settings.title}</h1>
        <p className="text-xs sm:text-sm text-[#8A99BA]">{t.settings.subtitle}</p>
      </div>

      {/* Account Profile */}
      <Surface variant="glass" className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#EEF3FC]">{t.settings.profileSection}</h2>
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="settings-display-name"
                className="block text-xs font-medium text-[#CBD7EE]"
              >
                {t.settings.displayNameLabel}
              </label>
              <input
                id="settings-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3.5 text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#CBD7EE]">
                {t.settings.emailLabel}
              </span>
              <div className="flex min-h-[44px] items-center rounded-xl border border-white/[0.06] bg-[#080D19] px-3.5 text-sm text-[#9BA9C6]">
                <BidiText>{user.email}</BidiText>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-xs text-[#8A99BA]">
              <Shield className="h-4 w-4 text-[#2DD4BF]" aria-hidden="true" />
              <span>{t.settings.rolesLabel}:</span>
              <BidiText className="text-[#CBD7EE]">{user.roles.join(', ')}</BidiText>
            </div>
            <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
              {isSaving ? t.saving : t.save}
            </Button>
          </div>

          {feedback && (
            <p
              className={`text-xs ${
                feedback.type === 'ok' ? 'text-[#2DD4BF]' : 'text-[#FDA4AF]'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </form>
      </Surface>

      {/* Subscription Tier & Voice Entitlement Summary */}
      {voiceEntitlement && (
        <Surface variant="solid" className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Mic className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#EEF3FC]">
              {t.voice.settingsSubscriptionSection}
            </h2>
          </div>
          <p className="text-xs text-[#8A99BA]">{t.voice.settingsSubscriptionHint}</p>
          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-4">
            <div className="rounded-xl border border-white/[0.07] bg-[#080E1B] p-3">
              <p className="text-[11px] text-[#8A99BA]">{t.voice.currentTierLabel}</p>
              <p className="mt-1 text-sm font-semibold text-[#A78BFA]">
                {t.voice.tierLabels[voiceEntitlement.tierCode]}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-[#080E1B] p-3">
              <p className="text-[11px] text-[#8A99BA]">{t.voice.includedAllowanceLabel}</p>
              <p className="mt-1 text-sm font-semibold text-[#EEF3FC]">
                <BidiText>{formatInt(Math.round(voiceEntitlement.includedMinutes), locale)}</BidiText>{' '}
                {t.voice.minutesUnit} /{' '}
                <BidiText>{formatInt(voiceEntitlement.rollingWindowHours, locale)}</BidiText>{' '}
                {t.voice.hoursUnit}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-[#080E1B] p-3">
              <p className="text-[11px] text-[#8A99BA]">{t.voice.maxSessionLabel}</p>
              <p className="mt-1 text-sm font-semibold text-[#EEF3FC]">
                <BidiText>
                  {formatInt(Math.round(voiceEntitlement.maxSessionMinutes), locale)}
                </BidiText>{' '}
                {t.voice.minutesUnit}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-[#080E1B] p-3">
              <p className="text-[11px] text-[#8A99BA]">{t.voice.overageRateLabel}</p>
              <p className="mt-1 text-sm font-semibold text-[#2DD4BF]">
                <BidiText>
                  {formatBigIntMinor(voiceEntitlement.overagePricePerMinuteMinor, locale)}
                </BidiText>{' '}
                {t.currencyUnit}
              </p>
            </div>
          </div>
        </Surface>
      )}

      {/* Administrator Voice Quota Policy Controls (ADMIN RBAC only) */}
      {isAdmin && adminPolicies.length > 0 && (
        <Surface variant="glass" className="p-5 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#2DD4BF]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#EEF3FC]">{t.voice.adminTitle}</h2>
            </div>
            <p className="text-xs text-[#8A99BA]">{t.voice.adminSubtitle}</p>
          </div>

          <SegmentedControl<SubscriptionTierCode>
            ariaLabel="Select subscription tier policy"
            value={selectedAdminTier}
            onChange={handleSelectAdminTier}
            options={TIER_ORDER.map((tier) => ({
              value: tier,
              label: tier.replace('_', ' / '),
            }))}
          />

          <form onSubmit={handleSaveAdminPolicy} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <label htmlFor="admin-included-min" className="block text-xs text-[#CBD7EE]">
                  {t.voice.adminIncludedMinutes}
                </label>
                <input
                  id="admin-included-min"
                  type="number"
                  min={0}
                  max={43200}
                  dir="ltr"
                  value={draftIncludedMin}
                  onChange={(e) => setDraftIncludedMin(e.target.value)}
                  className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-left text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-rolling-hours" className="block text-xs text-[#CBD7EE]">
                  {t.voice.adminRollingHours}
                </label>
                <input
                  id="admin-rolling-hours"
                  type="number"
                  min={1}
                  max={720}
                  dir="ltr"
                  value={draftWindowHours}
                  onChange={(e) => setDraftWindowHours(e.target.value)}
                  className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-left text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-max-session" className="block text-xs text-[#CBD7EE]">
                  {t.voice.adminMaxSessionMinutes}
                </label>
                <input
                  id="admin-max-session"
                  type="number"
                  min={1}
                  max={1440}
                  dir="ltr"
                  value={draftMaxSessionMin}
                  onChange={(e) => setDraftMaxSessionMin(e.target.value)}
                  className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-left text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-overage-price" className="block text-xs text-[#CBD7EE]">
                  {t.voice.adminOveragePrice}
                </label>
                <input
                  id="admin-overage-price"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={draftOveragePrice}
                  onChange={(e) => setDraftOveragePrice(e.target.value)}
                  className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-left text-sm text-[#F1F5FD] focus:border-[#7C5CFF] focus:outline-none"
                />
              </div>
            </div>

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-xs text-[#DCE6FA]">
              <input
                type="checkbox"
                checked={draftAllowOverage}
                onChange={(e) => setDraftAllowOverage(e.target.checked)}
                className="h-4 w-4 accent-[#7C5CFF]"
              />
              <span>{t.voice.adminAllowPaidOverage}</span>
            </label>

            <div className="space-y-2">
              <p className="text-xs font-medium text-[#CBD7EE]">{t.voice.adminAllowedModels}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {adminModels.map((model) => {
                  const checked = draftAllowedModels.includes(model.code);
                  return (
                    <label
                      key={model.code}
                      className={`flex min-h-[56px] cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                        checked
                          ? 'border-[#7C5CFF]/60 bg-[#7C5CFF]/15'
                          : 'border-white/[0.08] bg-[#080E1B]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleAdminModel(model.code)}
                        className="mt-0.5 h-4 w-4 accent-[#7C5CFF]"
                      />
                      <div className="min-w-0 space-y-0.5 text-xs">
                        <div className="font-medium text-[#EEF3FC]">{model.displayName}</div>
                        <div className="text-[11px] text-[#8A99BA]">
                          <BidiText>{model.code}</BidiText>
                        </div>
                        <StatusText
                          tone={model.adapterConfigured ? 'positive' : 'pending'}
                          label={
                            model.adapterConfigured
                              ? t.voice.modelProviderReady
                              : t.voice.modelProviderUnconfigured
                          }
                        />
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {policyFeedback ? (
                <p
                  className={`text-xs ${
                    policyFeedback.type === 'ok' ? 'text-[#2DD4BF]' : 'text-[#FDA4AF]'
                  }`}
                >
                  {policyFeedback.text}
                </p>
              ) : (
                <span />
              )}
              <Button type="submit" variant="primary" size="sm" disabled={isSavingPolicy}>
                {isSavingPolicy ? t.saving : t.voice.adminSaveTier}
              </Button>
            </div>
          </form>
        </Surface>
      )}

      {/* Administrator Image & Video Quota Policy Controls (ADMIN RBAC only) */}
      {isAdmin && adminMediaPolicies.length > 0 && (
        <Surface variant="glass" className="p-5 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#EEF3FC]">{t.media.adminTitle}</h2>
            </div>
            <p className="text-xs text-[#8A99BA]">{t.media.adminSubtitle}</p>
          </div>

          <SegmentedControl<SubscriptionTierCode>
            ariaLabel="Select subscription tier media policy"
            value={selectedMediaTier}
            onChange={handleSelectMediaTier}
            options={TIER_ORDER.map((tier) => ({
              value: tier,
              label: tier.replace('_', ' / '),
            }))}
          />

          <form onSubmit={handleSaveAdminMediaPolicy} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Image Bucket */}
              <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#080E1B] p-4">
                <p className="text-xs font-semibold text-[#2DD4BF]">{t.media.adminImageSection}</p>
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-[#DCE6FA]">
                  <input
                    type="checkbox"
                    checked={draftImageEnabled}
                    onChange={(e) => setDraftImageEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#2DD4BF]"
                  />
                  <span>{t.media.adminEnabledToggle}</span>
                </label>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label htmlFor="admin-img-quota" className="block text-[11px] text-[#8A99BA]">
                      {t.media.adminQuotaLimit}
                    </label>
                    <input
                      id="admin-img-quota"
                      type="number"
                      min={0}
                      max={10000}
                      dir="ltr"
                      value={draftImageQuota}
                      onChange={(e) => setDraftImageQuota(e.target.value)}
                      className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#070B14] px-3 text-left text-sm text-[#F1F5FD]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-img-reset" className="block text-[11px] text-[#8A99BA]">
                      {t.media.adminResetHours}
                    </label>
                    <input
                      id="admin-img-reset"
                      type="number"
                      min={1}
                      max={8760}
                      dir="ltr"
                      value={draftImageResetHours}
                      onChange={(e) => setDraftImageResetHours(e.target.value)}
                      className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#070B14] px-3 text-left text-sm text-[#F1F5FD]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-img-price" className="block text-[11px] text-[#8A99BA]">
                      {t.media.adminOveragePrice}
                    </label>
                    <input
                      id="admin-img-price"
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      value={draftImageOveragePrice}
                      onChange={(e) => setDraftImageOveragePrice(e.target.value)}
                      className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#070B14] px-3 text-left text-sm text-[#F1F5FD]"
                    />
                  </div>
                </div>
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-[#DCE6FA]">
                  <input
                    type="checkbox"
                    checked={draftImageAllowOverage}
                    onChange={(e) => setDraftImageAllowOverage(e.target.checked)}
                    className="h-4 w-4 accent-[#2DD4BF]"
                  />
                  <span>{t.media.adminAllowOverage}</span>
                </label>
              </div>

              {/* Video Bucket */}
              <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#080E1B] p-4">
                <p className="text-xs font-semibold text-[#A78BFA]">{t.media.adminVideoSection}</p>
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-[#DCE6FA]">
                  <input
                    type="checkbox"
                    checked={draftVideoEnabled}
                    onChange={(e) => setDraftVideoEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#7C5CFF]"
                  />
                  <span>{t.media.adminEnabledToggle}</span>
                </label>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label htmlFor="admin-vid-quota" className="block text-[11px] text-[#8A99BA]">
                      {t.media.adminQuotaLimit}
                    </label>
                    <input
                      id="admin-vid-quota"
                      type="number"
                      min={0}
                      max={10000}
                      dir="ltr"
                      value={draftVideoQuota}
                      onChange={(e) => setDraftVideoQuota(e.target.value)}
                      className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#070B14] px-3 text-left text-sm text-[#F1F5FD]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-vid-reset" className="block text-[11px] text-[#8A99BA]">
                      {t.media.adminResetHours}
                    </label>
                    <input
                      id="admin-vid-reset"
                      type="number"
                      min={1}
                      max={8760}
                      dir="ltr"
                      value={draftVideoResetHours}
                      onChange={(e) => setDraftVideoResetHours(e.target.value)}
                      className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#070B14] px-3 text-left text-sm text-[#F1F5FD]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-vid-price" className="block text-[11px] text-[#8A99BA]">
                      {t.media.adminOveragePrice}
                    </label>
                    <input
                      id="admin-vid-price"
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      value={draftVideoOveragePrice}
                      onChange={(e) => setDraftVideoOveragePrice(e.target.value)}
                      className="bidi-ltr min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#070B14] px-3 text-left text-sm text-[#F1F5FD]"
                    />
                  </div>
                </div>
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-[#DCE6FA]">
                  <input
                    type="checkbox"
                    checked={draftVideoAllowOverage}
                    onChange={(e) => setDraftVideoAllowOverage(e.target.checked)}
                    className="h-4 w-4 accent-[#7C5CFF]"
                  />
                  <span>{t.media.adminAllowOverage}</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {mediaPolicyFeedback ? (
                <p
                  className={`text-xs ${
                    mediaPolicyFeedback.type === 'ok' ? 'text-[#2DD4BF]' : 'text-[#FDA4AF]'
                  }`}
                >
                  {mediaPolicyFeedback.text}
                </p>
              ) : (
                <span />
              )}
              <Button type="submit" variant="primary" size="sm" disabled={isSavingMediaPolicy}>
                {isSavingMediaPolicy ? t.saving : t.media.adminSaveButton}
              </Button>
            </div>
          </form>
        </Surface>
      )}

      {/* 5-Language Interface Switcher */}
      <Surface variant="solid" className="p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[#EEF3FC]">{t.settings.languageSection}</h2>
          <p className="text-xs text-[#8A99BA]">{t.settings.languageHint}</p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {SUPPORTED_LOCALES.map((loc) => {
            const active = locale === loc.code;
            return (
              <button
                key={loc.code}
                type="button"
                onClick={() => onChangeLocale(loc.code)}
                className={`min-h-[48px] rounded-xl border px-3 py-2 text-center transition-colors cursor-pointer ${
                  active
                    ? 'border-[#7C5CFF] bg-[#7C5CFF]/20 text-white'
                    : 'border-white/[0.08] bg-[#090F1E] text-[#9BA9C6] hover:border-white/[0.16] hover:text-white'
                }`}
              >
                <div className="text-sm font-semibold">{loc.nativeLabel}</div>
                <div className="text-[10px] uppercase tracking-wider text-[#7D8EAE]">
                  {loc.code} · {loc.dir}
                </div>
              </button>
            );
          })}
        </div>

        <NoticeBanner title={t.settings.languageSection} body={t.settings.aiLanguageNote} tone="info" />
      </Surface>

      {/* Routing & Output Token Safeguards */}
      <Surface variant="solid" className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#EEF3FC]">{t.settings.routingSection}</h2>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <SegmentedControl<RoutingProfile>
            ariaLabel="Default routing profile"
            value={profile}
            onChange={onChangeProfile}
            options={[
              { value: 'ECONOMY', label: t.profiles.ECONOMY.label },
              { value: 'BALANCED', label: t.profiles.BALANCED.label },
              { value: 'QUALITY', label: t.profiles.QUALITY.label },
            ]}
          />

          <div className="flex items-center gap-2">
            <label htmlFor="settings-max-tokens" className="text-xs text-[#8A99BA]">
              {t.settings.maxTokensLabel}:
            </label>
            <select
              id="settings-max-tokens"
              value={maxOutputTokens}
              onChange={(e) => onChangeMaxOutputTokens(Number(e.target.value))}
              className="min-h-[44px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs text-[#F1F5FD]"
            >
              {TOKEN_PRESETS.map((preset) => (
                <option key={preset} value={preset}>
                  {preset}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Surface>

      {/* PWA & Session Logout */}
      <Surface variant="solid" className="p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[#EEF3FC]">{t.settings.pwaSection}</h2>
          <p className="text-xs leading-6 text-[#8A99BA]">{t.settings.pwaPrivacyNote}</p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <PWAInstallControl t={t} />
          <Button variant="danger" size="md" onClick={handleLogoutClick} disabled={isLoggingOut}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>{isLoggingOut ? t.loading : t.settings.logout}</span>
          </Button>
        </div>
      </Surface>
    </div>
  );
};

