import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  PlugZap,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
} from 'lucide-react';
import { apiClient } from '../lib/apiClient';
import type { Locale } from '../types/tavana';
import { BidiText } from '../components/design-system/BidiText';
import { Button } from '../components/design-system/Button';
import { SegmentedControl } from '../components/design-system/SegmentedControl';
import { Surface } from '../components/design-system/Surface';
import { IranianAiNetworkPanel } from '../components/iranian-ai/IranianAiNetworkPanel';
import { GpuBrokeragePanel } from '../components/iranian-ai/GpuBrokeragePanel';
import { AiBattleArenaPanel } from '../components/iranian-ai/AiBattleArenaPanel';
import { ChatAgentBuilderPanel } from '../components/iranian-ai/ChatAgentBuilderPanel';
import { SponsoredAdsPanel } from '../components/iranian-ai/SponsoredAdsPanel';
import { GoldenScriptsPanel } from '../components/iranian-ai/GoldenScriptsPanel';

type HubTab =
  | 'network'
  | 'agent-builder'
  | 'golden-scripts'
  | 'gpu-brokerage'
  | 'battle-arena'
  | 'sponsored-ads'
  | 'providers'
  | 'media-edit'
  | 'open-models'
  | 'compare'
  | 'telegram';

const MEDIA_EDIT_OPS = [
  'REMOVE_BG',
  'INPAINT',
  'UPSCALE',
  'FACE_RESTORE',
  'PROMPT_EDIT',
  'IMAGE_TO_VIDEO',
  'VIDEO_EDIT',
  'VIDEO_SUBTITLE_DUB',
] as const;

interface IranianAiHubScreenProps {
  locale: Locale;
}

function safeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const IranianAiHubScreen: React.FC<IranianAiHubScreenProps> = ({ locale }) => {
  const isFa = locale === 'fa' || locale === 'ar';
  const [tab, setTab] = useState<HubTab>('network');
  const [search, setSearch] = useState('');
  const [connectionFilter, setConnectionFilter] = useState('ALL');
  const [pricingFilter, setPricingFilter] = useState('ALL');
  const [openOnlyProduction, setOpenOnlyProduction] = useState(false);

  const [providers, setProviders] = useState<Array<Record<string, any>>>([]);
  const [openModels, setOpenModels] = useState<Array<Record<string, any>>>([]);
  const [comparison, setComparison] = useState<{
    providers: Array<Record<string, any>>;
    summary: Record<string, number>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Telegram Bot state
  const [tgStatus, setTgStatus] = useState<{
    status: 'LIVE' | 'BLOCKED' | 'NOT_CONFIGURED';
    configuredUrl: string | null;
    reason: string;
  } | null>(null);
  const [tgLink, setTgLink] = useState<{
    linked: boolean;
    link: {
      telegramUserId: string;
      telegramUsername: string | null;
      locale: 'fa' | 'en';
      notificationsEnabled: boolean;
      lowBalanceAlerts: boolean;
    } | null;
  } | null>(null);
  const [generatedToken, setGeneratedToken] = useState<{
    token: string;
    expiresAt: string;
    commandExample: string;
  } | null>(null);
  const [tgBusy, setTgBusy] = useState(false);
  const [tgError, setTgError] = useState<string | null>(null);

  // Media Edit Connectors state
  const [mediaOpFilter, setMediaOpFilter] = useState<string>('ALL');
  const [mediaCatalog, setMediaCatalog] = useState<{
    freeOpenEngines: Array<Record<string, any>>;
    iranianMediaProviders: Array<Record<string, any>>;
    registeredConnectors: Array<Record<string, any>>;
    summary: Record<string, number>;
  } | null>(null);
  const [copiedCmdId, setCopiedCmdId] = useState<string | null>(null);
  const [connCode, setConnCode] = useState('');
  const [connName, setConnName] = useState('');
  const [connKind, setConnKind] = useState<'OPEN_WEIGHT_SELF_HOSTED' | 'IRANIAN_FREE_API' | 'IRANIAN_PAID_API'>('IRANIAN_FREE_API');
  const [connBaseUrl, setConnBaseUrl] = useState('');
  const [connAuthMode, setConnAuthMode] = useState<'NONE' | 'BEARER' | 'X_API_KEY'>('NONE');
  const [connApiKey, setConnApiKey] = useState('');
  const [connOps, setConnOps] = useState<string[]>(['REMOVE_BG', 'UPSCALE']);
  const [connNote, setConnNote] = useState('');
  const [connBusy, setConnBusy] = useState(false);
  const [connMsg, setConnMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadMediaCatalog = () => {
    apiClient
      .getIranianMediaEditCatalog()
      .then(setMediaCatalog)
      .catch(() => {
        // Handled quietly so other Hub tabs remain available
      });
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      apiClient.listIranianHubProviders(),
      apiClient.listIranianHubOpenModels(),
      apiClient.getIranianHubComparison(),
      apiClient.getTelegramStatus().catch(() => null),
      apiClient.getIranianMediaEditCatalog().catch(() => null),
    ])
      .then(([provRes, openRes, cmpRes, tgRes, mediaRes]) => {
        if (!active) return;
        setProviders(provRes.providers);
        setOpenModels(openRes.models);
        setComparison(cmpRes);
        if (tgRes) setTgStatus(tgRes);
        if (mediaRes) setMediaCatalog(mediaRes);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load Iranian AI Hub.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    if (apiClient.getSessionToken()) {
      apiClient
        .getTelegramLink()
        .then((res) => {
          if (active) setTgLink(res);
        })
        .catch(() => {
          // Non-fatal if session isn't active
        });
    }

    return () => {
      active = false;
    };
  }, []);

  const filteredProviders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return providers.filter((p) => {
      if (connectionFilter !== 'ALL' && p.connectionMethod !== connectionFilter) return false;
      if (pricingFilter !== 'ALL' && p.pricingModel !== pricingFilter) return false;
      if (!q) return true;
      return (
        String(p.nameFa ?? '').toLowerCase().includes(q) ||
        String(p.nameEn ?? '').toLowerCase().includes(q) ||
        String(p.code ?? '').toLowerCase().includes(q) ||
        String(p.descriptionFa ?? '').toLowerCase().includes(q) ||
        String(p.descriptionEn ?? '').toLowerCase().includes(q)
      );
    });
  }, [providers, search, connectionFilter, pricingFilter]);

  const filteredOpenModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return openModels.filter((m) => {
      if (openOnlyProduction && (!m.productionDependencyAllowed || m.experimentalOnly)) return false;
      if (!q) return true;
      return (
        String(m.nameFa ?? '').toLowerCase().includes(q) ||
        String(m.nameEn ?? '').toLowerCase().includes(q) ||
        String(m.modelId ?? '').toLowerCase().includes(q)
      );
    });
  }, [openModels, search, openOnlyProduction]);

  const handleGenerateToken = async () => {
    setTgBusy(true);
    setTgError(null);
    try {
      const res = await apiClient.createTelegramLinkToken();
      setGeneratedToken(res);
    } catch (err) {
      setTgError(err instanceof Error ? err.message : 'Unable to generate link token.');
    } finally {
      setTgBusy(false);
    }
  };

  const handleUnlink = async () => {
    setTgBusy(true);
    setTgError(null);
    try {
      await apiClient.unlinkTelegram();
      setTgLink({ linked: false, link: null });
      setGeneratedToken(null);
    } catch (err) {
      setTgError(err instanceof Error ? err.message : 'Unable to unlink Telegram.');
    } finally {
      setTgBusy(false);
    }
  };

  const pricingLabel = (code: string) => {
    if (isFa) {
      if (code === 'FREE') return 'رایگان';
      if (code === 'LIMITED_FREE') return 'رایگان محدود';
      if (code === 'PAID_TOMAN') return 'پرداخت تومانی';
      if (code === 'PAID_USD') return 'پرداخت دلاری';
      return 'نامشخص (UNKNOWN)';
    }
    if (code === 'FREE') return 'Free';
    if (code === 'LIMITED_FREE') return 'Limited Free';
    if (code === 'PAID_TOMAN') return 'Paid (Toman)';
    if (code === 'PAID_USD') return 'Paid (USD)';
    return 'UNKNOWN';
  };

  const connectionLabel = (code: string) => {
    if (isFa) {
      if (code === 'DIRECT_API') return 'کاندیدای اتصال مستقیم API';
      if (code === 'OPEN_WEIGHT_DOWNLOAD') return 'دانلود وزن متن‌باز';
      if (code === 'OFFICIAL_APP_ACCESS') return 'اپلیکیشن رسمی (خارجی)';
      return 'دسترسی وب رسمی (خارج از AIinALL)';
    }
    if (code === 'DIRECT_API') return 'Direct API Candidate';
    if (code === 'OPEN_WEIGHT_DOWNLOAD') return 'Open-Weight Download';
    if (code === 'OFFICIAL_APP_ACCESS') return 'Official App (External)';
    return 'Official Web Access (Leaves AIinALL)';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFF] flex items-center gap-2">
            <Globe className="h-6 w-6 text-[#2DD4BF]" aria-hidden="true" />
            <span>{isFa ? 'هاب هوش مصنوعی ایران و مدل‌های آزاد' : 'Iranian AI Hub & Open Models'}</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#8A99BA]">
            {isFa
              ? 'کشف، مقایسه شفاف وضعیت صحت‌سنجی، دسترسی رسمی سرویس‌های ایرانی، مدل‌های متن‌باز و اتصال ربات تلگرام به حساب مشترک AIinALL.'
              : 'Discover and compare verified Iranian AI services, free/open models, and Telegram bot linking over one shared AIinALL account.'}
          </p>
        </div>
      </div>

      <SegmentedControl<HubTab>
        ariaLabel="Iranian AI Hub Sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'network', label: isFa ? 'خانواده هوش مصنوعی ایران' : 'Iranian AI Network' },
          { value: 'agent-builder', label: isFa ? 'دستیار ساخت ایجنت' : 'AI Agent Builder' },
          { value: 'golden-scripts', label: isFa ? 'اسکریپت‌های طلایی ⭐' : 'Golden Scripts ⭐' },
          { value: 'gpu-brokerage', label: isFa ? 'مشاوره و فروش GPU' : 'GPU Brokerage' },
          { value: 'battle-arena', label: isFa ? 'جنگ هوش مصنوعی (Arena)' : 'AI Battle Arena' },
          { value: 'sponsored-ads', label: isFa ? 'تبلیغات و اسپانسرینگ' : 'Sponsored Ads' },
          { value: 'providers', label: isFa ? 'سرویس‌های ایرانی' : 'Iranian Services' },
          { value: 'media-edit', label: isFa ? 'ویرایش تصویر و ویدیو' : 'Image & Video Edit' },
          { value: 'open-models', label: isFa ? 'مدل‌های آزاد و رایگان' : 'Free & Open' },
          { value: 'compare', label: isFa ? 'مقایسه' : 'Compare' },
          { value: 'telegram', label: isFa ? 'ربات تلگرام' : 'Telegram Bot' },
        ]}
        className="w-full sm:w-auto"
      />

      {tab === 'network' && <IranianAiNetworkPanel locale={locale} />}
      {tab === 'agent-builder' && <ChatAgentBuilderPanel isFa={isFa} />}
      {tab === 'golden-scripts' && <GoldenScriptsPanel isFa={isFa} />}
      {tab === 'gpu-brokerage' && <GpuBrokeragePanel isFa={isFa} />}
      {tab === 'battle-arena' && <AiBattleArenaPanel isFa={isFa} />}
      {tab === 'sponsored-ads' && <SponsoredAdsPanel isFa={isFa} />}

      {error && (
        <Surface variant="subtle" className="p-4 border border-amber-500/30 text-sm text-amber-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </Surface>
      )}

      {(tab === 'providers' || tab === 'open-models') && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-[#7384A8]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isFa ? 'جستجو نام سرویس یا مدل...' : 'Search provider or model...'}
              className="w-full min-h-[42px] rounded-xl border border-white/[0.1] bg-[#0D1426] ps-9 pe-3 text-sm text-[#F1F5FD] placeholder:text-[#657699] focus:border-[#7C5CFF] focus:outline-none"
            />
          </div>

          {tab === 'providers' && (
            <>
              <select
                value={connectionFilter}
                onChange={(e) => setConnectionFilter(e.target.value)}
                className="min-h-[42px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#E6ECF8]"
              >
                <option value="ALL">{isFa ? 'همه روش‌های اتصال' : 'All Access Types'}</option>
                <option value="DIRECT_API">{isFa ? 'کاندیدای API مستقیم' : 'Direct API'}</option>
                <option value="OFFICIAL_WEB_ACCESS">{isFa ? 'وب رسمی (خارجی)' : 'Official Web'}</option>
                <option value="OPEN_WEIGHT_DOWNLOAD">{isFa ? 'وزن متن‌باز' : 'Open Weight'}</option>
              </select>
              <select
                value={pricingFilter}
                onChange={(e) => setPricingFilter(e.target.value)}
                className="min-h-[42px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#E6ECF8]"
              >
                <option value="ALL">{isFa ? 'همه تعرفه‌ها' : 'All Pricing'}</option>
                <option value="FREE">{isFa ? 'رایگان' : 'Free'}</option>
                <option value="LIMITED_FREE">{isFa ? 'رایگان محدود' : 'Limited Free'}</option>
                <option value="PAID_TOMAN">{isFa ? 'پرداخت تومانی' : 'Paid Toman'}</option>
                <option value="UNKNOWN">{isFa ? 'نامشخص' : 'UNKNOWN'}</option>
              </select>
            </>
          )}

          {tab === 'open-models' && (
            <label className="inline-flex items-center gap-2 text-xs text-[#C6D2EA] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={openOnlyProduction}
                onChange={(e) => setOpenOnlyProduction(e.target.checked)}
                className="rounded border-white/20 bg-[#0D1426]"
              />
              <span>{isFa ? 'فقط مناسب استقرار عملیاتی' : 'Production-eligible only'}</span>
            </label>
          )}
        </div>
      )}

      {tab === 'providers' && (
        loading ? (
          <Surface variant="subtle" className="p-8 text-center text-sm text-[#8A99BA]">
            {isFa ? 'در حال بارگذاری دایرکتوری...' : 'Loading directory...'}
          </Surface>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredProviders.map((p) => {
              const siteUrl = safeExternalUrl(p.officialWebsite);
              const docsUrl = safeExternalUrl(p.officialDocsUrl);
              const leavesPlatform = p.connectionMethod !== 'DIRECT_API';
              return (
                <Surface key={p.id} variant="solid" className="p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-base font-semibold text-[#F8FAFF]">
                          {isFa ? p.nameFa : p.nameEn}
                        </h2>
                        <BidiText className="text-xs text-[#8A99BA]">{p.providerType}</BidiText>
                      </div>
                      <span className="text-[11px] font-medium text-[#2DD4BF] whitespace-nowrap">
                        {p.verificationStatus}
                      </span>
                    </div>

                    <p className="text-xs leading-relaxed text-[#B6C3DE]">
                      {isFa ? p.descriptionFa : p.descriptionEn}
                    </p>

                    <div className="grid grid-cols-2 gap-2 text-[11px] text-[#9BA9C6]">
                      <div>
                        <span className="text-[#6E7FA3]">{isFa ? 'روش اتصال: ' : 'Access: '}</span>
                        <span className="text-[#E6ECF8]">{connectionLabel(p.connectionMethod)}</span>
                      </div>
                      <div>
                        <span className="text-[#6E7FA3]">{isFa ? 'وضعیت هزینه: ' : 'Pricing: '}</span>
                        <span className="text-[#E6ECF8]">{pricingLabel(p.pricingModel)}</span>
                      </div>
                      <div>
                        <span className="text-[#6E7FA3]">{isFa ? 'پشتیبانی فارسی: ' : 'Persian: '}</span>
                        <span className="text-[#E6ECF8]">{p.persianSupportLevel}</span>
                      </div>
                      <div>
                        <span className="text-[#6E7FA3]">{isFa ? 'مجوز تجاری: ' : 'Commercial: '}</span>
                        <span className="text-[#E6ECF8]">
                          {p.commercialUsePermitted === true
                            ? isFa ? 'تاییدشده' : 'Allowed'
                            : p.commercialUsePermitted === false
                              ? isFa ? 'غیرمجاز' : 'Restricted'
                              : isFa ? 'تاییدنشده (UNVERIFIED)' : 'UNVERIFIED'}
                        </span>
                      </div>
                    </div>

                    {p.verifiedQuotaDescription && (
                      <p className="text-[11px] text-[#9BA9C6]">
                        <span className="text-[#6E7FA3]">{isFa ? 'سهمیه/توضیح: ' : 'Quota: '}</span>
                        {p.verifiedQuotaDescription}
                      </p>
                    )}

                    {(p.routingWarningFa || p.routingWarningEn) && (
                      <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200 flex items-start gap-2">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{isFa ? p.routingWarningFa : p.routingWarningEn}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
                    <span className="text-[10px] text-[#6E7FA3] bidi-ltr">
                      {isFa ? 'بروزرسانی: ' : 'Verified: '}
                      {String(p.lastVerifiedAt ?? '').slice(0, 10)}
                    </span>
                    <div className="flex items-center gap-3">
                      {docsUrl && (
                        <a
                          href={docsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-[#A78BFA] hover:underline"
                        >
                          <span>{isFa ? 'مستندات' : 'Docs'}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {siteUrl && (
                        <a
                          href={siteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-[#2DD4BF] hover:underline"
                        >
                          <span>
                            {leavesPlatform
                              ? isFa ? 'وب‌سایت رسمی (خروج)' : 'Official Site (External)'
                              : isFa ? 'وب‌سایت رسمی' : 'Official Site'}
                          </span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </Surface>
              );
            })}
          </div>
        )
      )}

      {tab === 'media-edit' && (
        <div className="space-y-6">
          <div className="space-y-2">
            <p className="text-xs leading-6 text-[#A3B2CF] max-w-3xl">
              {isFa
                ? 'برای اتصال امن، قانونی و رایگان به ابزارهای ویرایش تصویر و ویدیو می‌توانید از موتورهای متن‌باز خودمیزبان (بدون هزینه API) استفاده کنید یا هر سرویس ایرانی دارای API رسمی را از طریق فرم اتصال سریع به همین هاب متصل کنید. سرویس‌های فاقد API رایگان به‌صورت شفاف به‌عنوان وب‌سایت رسمی علامت‌گذاری شده‌اند.'
                : 'Connect free open-weight self-hosted engines (zero API fee) or plug in any verified Iranian image/video editing HTTP API. Services without an official free API are clearly marked as external web access.'}
            </p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Edit operations">
              {(['ALL', ...MEDIA_EDIT_OPS] as const).map((op) => {
                const labelMap: Record<string, string> = isFa
                  ? {
                      ALL: 'همه قابلیت‌ها',
                      REMOVE_BG: 'حذف پس‌زمینه',
                      INPAINT: 'حذف شیء',
                      UPSCALE: 'افزایش کیفیت',
                      FACE_RESTORE: 'ترمیم چهره',
                      PROMPT_EDIT: 'ویرایش با پرامپت',
                      IMAGE_TO_VIDEO: 'تصویر به ویدیو',
                      VIDEO_EDIT: 'ویرایش ویدیو',
                      VIDEO_SUBTITLE_DUB: 'زیرنویس و دوبله',
                    }
                  : {
                      ALL: 'All',
                      REMOVE_BG: 'Remove BG',
                      INPAINT: 'Inpaint',
                      UPSCALE: 'Upscale',
                      FACE_RESTORE: 'Face Restore',
                      PROMPT_EDIT: 'Prompt Edit',
                      IMAGE_TO_VIDEO: 'Image to Video',
                      VIDEO_EDIT: 'Video Edit',
                      VIDEO_SUBTITLE_DUB: 'Subtitles/Dub',
                    };
                return (
                  <button
                    key={op}
                    type="button"
                    onClick={() => setMediaOpFilter(op)}
                    className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      mediaOpFilter === op
                        ? 'bg-[#7C5CFF] text-white'
                        : 'bg-white/[0.04] text-[#9BA9C6] hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    {labelMap[op] ?? op}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1. Free Open-Weight Self-Hosted Engines */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#F8FAFF]">
              {isFa ? 'موتورهای رایگان متن‌باز برای ویرایش تصویر و ویدیو' : 'Free Open-Weight Editing Engines'}
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {(mediaCatalog?.freeOpenEngines ?? [])
                .filter((e) => mediaOpFilter === 'ALL' || (Array.isArray(e.operations) && e.operations.includes(mediaOpFilter)))
                .map((eng) => {
                  const engUrl = safeExternalUrl(eng.officialUrl);
                  return (
                    <Surface key={eng.id} variant="solid" className="p-5 flex flex-col justify-between gap-3">
                      <div className="space-y-2">
                        <div className="text-[11px] text-[#8A99BA] flex flex-wrap items-center gap-1.5">
                          <span className="text-[#2DD4BF]">{eng.mediaType}</span>
                          <span aria-hidden="true">·</span>
                          <span>{eng.license}</span>
                          <span aria-hidden="true">·</span>
                          <span>{eng.requiresGpu ? (isFa ? 'نیازمند GPU' : 'GPU') : (isFa ? 'مناسب CPU' : 'CPU OK')}</span>
                        </div>
                        <h3 className="text-sm font-semibold text-[#F8FAFF]">
                          {isFa ? eng.nameFa : eng.nameEn}
                        </h3>
                        <p className="text-xs leading-6 text-[#B6C3DE]">
                          {isFa ? eng.costNoteFa : eng.costNoteEn}
                        </p>
                        <p className="text-[11px] leading-5 text-[#8A99BA]">
                          {isFa ? eng.setupHintFa : eng.setupHintEn}
                        </p>
                        {eng.dockerHint && (
                          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#080E1B] px-2.5 py-2 border border-white/[0.06]">
                            <code className="text-[10px] text-[#2DD4BF] truncate bidi-ltr">
                              {eng.dockerHint}
                            </code>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(String(eng.dockerHint)).then(() => {
                                  setCopiedCmdId(String(eng.id));
                                  window.setTimeout(() => setCopiedCmdId((prev) => (prev === String(eng.id) ? null : prev)), 1600);
                                });
                              }}
                              className="shrink-0 text-[#8A99BA] hover:text-white cursor-pointer"
                              aria-label="Copy setup command"
                            >
                              {copiedCmdId === String(eng.id) ? (
                                <Check className="h-3.5 w-3.5 text-[#2DD4BF]" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#7384A8]">
                          {eng.experimentalOnly
                            ? isFa ? 'آزمایشی' : 'Experimental'
                            : eng.commercialUsePermitted === true
                              ? isFa ? 'مجاز تجاری' : 'Commercial OK'
                              : isFa ? 'نیاز به بررسی لایسنس' : 'Check license'}
                        </span>
                        {engUrl && (
                          <a
                            href={engUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[#2DD4BF] hover:underline"
                          >
                            <span>{isFa ? 'مخزن رسمی' : 'Source'}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </Surface>
                  );
                })}
            </div>
          </div>

          {/* 2. Iranian Media Providers */}
          {(mediaCatalog?.iranianMediaProviders ?? []).length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-[#F8FAFF]">
                {isFa ? 'سرویس‌های تصویر و ویدیوی ایرانی در دایرکتوری' : 'Iranian Image & Video Services'}
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {(mediaCatalog?.iranianMediaProviders ?? []).map((p) => {
                  const siteUrl = safeExternalUrl(p.officialWebsite);
                  return (
                    <Surface key={p.code} variant="subtle" className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#F8FAFF]">
                          {isFa ? p.nameFa : p.nameEn}
                        </h3>
                        <span className="text-[11px] text-amber-300 whitespace-nowrap">
                          {p.activeInLiveRouting ? 'LIVE' : p.connectionMethod === 'DIRECT_API' ? (isFa ? 'در انتظار کلید' : 'Awaiting Key') : (isFa ? 'وب رسمی' : 'Web Only')}
                        </span>
                      </div>
                      <p className="text-xs text-[#9BA9C6]">
                        {isFa ? p.routingWarningFa : p.routingWarningEn}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-[#7384A8]">
                        <span>{pricingLabel(String(p.pricingModel))}</span>
                        {siteUrl && (
                          <a
                            href={siteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#2DD4BF] hover:underline"
                          >
                            <span>{isFa ? 'باز کردن سایت رسمی' : 'Official Site'}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </Surface>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Plug-in Connector Manager */}
          <Surface variant="solid" className="p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[#F8FAFF] flex items-center gap-2">
                <PlugZap className="h-4 w-4 text-[#2DD4BF]" aria-hidden="true" />
                <span>{isFa ? 'اتصال سریع سرویس ویرایش تصویر/ویدیو (مخصوص مدیر)' : 'Plug-in Media Connector Manager (Admin)'}</span>
              </h2>
              <p className="text-xs text-[#8A99BA]">
                {isFa
                  ? 'نشانی پایه هر سرویس ایرانی دارای API رسمی یا سرور خودمیزبان Rembg / IOPaint / FFmpeg را ثبت و سلامت آن را بررسی کنید. کلید API هرگز در رابط کاربری بازگردانده نمی‌شود.'
                  : 'Register any verified Iranian REST API or self-hosted Rembg/IOPaint/FFmpeg server and test connectivity. API keys are never echoed back.'}
              </p>
            </div>

            {(mediaCatalog?.registeredConnectors ?? []).length > 0 && (
              <div className="space-y-2 border-y border-white/[0.06] py-3">
                {(mediaCatalog?.registeredConnectors ?? []).map((c) => (
                  <div key={String(c.id)} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-medium text-[#F1F5FD]">{String(c.displayName)}</span>
                      <span className="text-[#7384A8] mx-1.5">·</span>
                      <BidiText className="text-[#9BA9C6]">{String(c.baseUrl)}</BidiText>
                      <span className="text-[#7384A8] mx-1.5">·</span>
                      <span className={c.lastHealthStatus === 'HEALTHY' ? 'text-emerald-300' : 'text-amber-300'}>
                        {String(c.lastHealthStatus)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={connBusy}
                        onClick={() => {
                          setConnBusy(true);
                          setConnMsg(null);
                          void apiClient
                            .testIranianMediaConnector(String(c.id))
                            .then((res) => {
                              setConnMsg({
                                type: res.connector.lastHealthStatus === 'HEALTHY' ? 'ok' : 'err',
                                text: `${res.connector.lastHealthStatus}${res.connector.lastError ? `: ${res.connector.lastError}` : ''}`,
                              });
                              loadMediaCatalog();
                            })
                            .catch((err) => setConnMsg({ type: 'err', text: err instanceof Error ? err.message : 'Test failed.' }))
                            .finally(() => setConnBusy(false));
                        }}
                      >
                        {isFa ? 'تست اتصال' : 'Test'}
                      </Button>
                      <button
                        type="button"
                        disabled={connBusy}
                        onClick={() => {
                          setConnBusy(true);
                          void apiClient
                            .removeIranianMediaConnector(String(c.id))
                            .then(() => loadMediaCatalog())
                            .catch((err) => setConnMsg({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' }))
                            .finally(() => setConnBusy(false));
                        }}
                        className="min-h-[34px] px-2 text-[#8A99BA] hover:text-rose-300 cursor-pointer"
                        aria-label="Remove connector"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!connCode.trim() || !connName.trim() || !connBaseUrl.trim() || connOps.length === 0) {
                  setConnMsg({
                    type: 'err',
                    text: isFa ? 'کد، نام، نشانی URL و حداقل یک قابلیت را وارد کنید.' : 'Fill code, name, URL, and at least one operation.',
                  });
                  return;
                }
                setConnBusy(true);
                setConnMsg(null);
                void apiClient
                  .registerIranianMediaConnector({
                    code: connCode.trim(),
                    displayName: connName.trim(),
                    kind: connKind,
                    baseUrl: connBaseUrl.trim(),
                    authMode: connAuthMode,
                    apiKey: connAuthMode === 'NONE' ? null : connApiKey.trim(),
                    supportedOperations: connOps,
                    freeTierNote: connNote.trim() || null,
                  })
                  .then(() => {
                    setConnMsg({
                      type: 'ok',
                      text: isFa ? 'اتصال‌دهنده با موفقیت ثبت شد.' : 'Connector registered.',
                    });
                    setConnCode('');
                    setConnName('');
                    setConnBaseUrl('');
                    setConnApiKey('');
                    setConnNote('');
                    loadMediaCatalog();
                  })
                  .catch((err) => {
                    setConnMsg({
                      type: 'err',
                      text: err instanceof Error ? err.message : 'Registration failed (Admin permission required).',
                    });
                  })
                  .finally(() => setConnBusy(false));
              }}
            >
              <input
                type="text"
                value={connCode}
                onChange={(e) => setConnCode(e.target.value)}
                placeholder={isFa ? 'کد یکتا (مثلاً rembg-local)' : 'Code (e.g. rembg-local)'}
                className="min-h-[40px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs text-[#F1F5FD] bidi-ltr"
              />
              <input
                type="text"
                value={connName}
                onChange={(e) => setConnName(e.target.value)}
                placeholder={isFa ? 'نام نمایشی سرویس' : 'Display name'}
                className="min-h-[40px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs text-[#F1F5FD]"
              />
              <input
                type="url"
                value={connBaseUrl}
                onChange={(e) => setConnBaseUrl(e.target.value)}
                placeholder="https://media-api.example.ir"
                className="min-h-[40px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs text-[#F1F5FD] bidi-ltr"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={connKind}
                  onChange={(e) => setConnKind(e.target.value as any)}
                  className="min-h-[40px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-2.5 text-xs text-[#F1F5FD]"
                >
                  <option value="IRANIAN_FREE_API">{isFa ? 'API رایگان ایرانی' : 'Iranian Free API'}</option>
                  <option value="OPEN_WEIGHT_SELF_HOSTED">{isFa ? 'متن‌باز خودمیزبان' : 'Open Self-Hosted'}</option>
                  <option value="IRANIAN_PAID_API">{isFa ? 'API تومانی ایرانی' : 'Iranian Paid API'}</option>
                </select>
                <select
                  value={connAuthMode}
                  onChange={(e) => setConnAuthMode(e.target.value as any)}
                  className="min-h-[40px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-2.5 text-xs text-[#F1F5FD]"
                >
                  <option value="NONE">{isFa ? 'بدون کلید' : 'No Auth'}</option>
                  <option value="BEARER">Bearer Token</option>
                  <option value="X_API_KEY">X-API-Key</option>
                </select>
              </div>
              {connAuthMode !== 'NONE' && (
                <input
                  type="password"
                  value={connApiKey}
                  onChange={(e) => setConnApiKey(e.target.value)}
                  placeholder={isFa ? 'کلید API (فقط در سرور ذخیره می‌شود)' : 'API key (server-side only)'}
                  className="min-h-[40px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs text-[#F1F5FD] bidi-ltr sm:col-span-2"
                />
              )}
              <input
                type="text"
                value={connNote}
                onChange={(e) => setConnNote(e.target.value)}
                placeholder={isFa ? 'توضیح سهمیه رایگان یا شرایط استفاده (اختیاری)' : 'Free quota / terms note (optional)'}
                className="min-h-[40px] rounded-xl border border-white/[0.1] bg-[#080E1B] px-3 text-xs text-[#F1F5FD] sm:col-span-2"
              />
              <div className="sm:col-span-2 flex flex-wrap gap-3 text-[11px] text-[#C6D2EA]">
                {MEDIA_EDIT_OPS.map((op) => {
                  const checked = connOps.includes(op);
                  return (
                    <label key={op} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setConnOps((prev) =>
                            prev.includes(op) ? prev.filter((item) => item !== op) : [...prev, op],
                          )
                        }
                      />
                      <span>{op}</span>
                    </label>
                  );
                })}
              </div>
              <div className="sm:col-span-2 flex items-center justify-between gap-3 pt-1">
                {connMsg ? (
                  <span className={`text-xs ${connMsg.type === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {connMsg.text}
                  </span>
                ) : (
                  <span />
                )}
                <Button type="submit" variant="primary" size="sm" disabled={connBusy}>
                  <span className="whitespace-nowrap">{isFa ? 'ثبت اتصال‌دهنده' : 'Register Connector'}</span>
                </Button>
              </div>
            </form>
          </Surface>
        </div>
      )}

      {tab === 'open-models' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredOpenModels.map((m) => {
            const url = safeExternalUrl(m.officialUrl);
            return (
              <Surface key={m.id} variant="solid" className="p-5 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[#F8FAFF] flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-[#A78BFA] shrink-0" />
                      <span>{isFa ? m.nameFa : m.nameEn}</span>
                    </h2>
                    <span className="text-[10px] font-medium text-[#2DD4BF]">{m.accessCategory}</span>
                  </div>
                  <BidiText className="text-xs text-[#8A99BA]">{m.modelId}</BidiText>
                  <p className="text-xs text-[#B6C3DE]">{isFa ? m.actualCostLabelFa : m.actualCostLabelEn}</p>
                  <p className="text-[11px] text-[#9BA9C6]">
                    <span className="text-[#6E7FA3]">{isFa ? 'سهمیه: ' : 'Quota: '}</span>
                    {isFa ? m.quotaLabelFa : m.quotaLabelEn}
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#9BA9C6]">
                    <span>{isFa ? 'لایسنس: ' : 'License: '}{m.license}</span>
                    <span>{isFa ? 'فارسی: ' : 'Persian: '}{m.persianCapability}</span>
                    <span>
                      {m.experimentalOnly
                        ? isFa ? 'آزمایشی / غیرعملیاتی' : 'Experimental Only'
                        : isFa ? 'مناسب استقرار خودمیزبان' : 'Production Eligible'}
                    </span>
                  </div>
                </div>
                {url && (
                  <div className="pt-2 border-t border-white/[0.06]">
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#2DD4BF] hover:underline"
                    >
                      <span>{isFa ? 'مشاهده منبع رسمی' : 'Open Official Source'}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </Surface>
            );
          })}
        </div>
      )}

      {tab === 'compare' && comparison && (
        <Surface variant="solid" className="p-5 overflow-x-auto">
          <table className="w-full text-xs text-start border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#8A99BA]">
                <th className="py-2.5 px-2 text-start">{isFa ? 'سرویس' : 'Provider'}</th>
                <th className="py-2.5 px-2 text-start">{isFa ? 'روش اتصال' : 'Access'}</th>
                <th className="py-2.5 px-2 text-start">{isFa ? 'مسیریابی زنده' : 'Live Routing'}</th>
                <th className="py-2.5 px-2 text-start">{isFa ? 'امتیاز فارسی' : 'Persian'}</th>
                <th className="py-2.5 px-2 text-start">{isFa ? 'تعرفه' : 'Pricing'}</th>
                <th className="py-2.5 px-2 text-start">{isFa ? 'وضعیت تایید' : 'Status'}</th>
              </tr>
            </thead>
            <tbody>
              {comparison.providers.map((item) => (
                <tr key={item.provider.id} className="border-b border-white/[0.05] text-[#DCE6FA]">
                  <td className="py-2.5 px-2 font-medium">
                    {isFa ? item.provider.nameFa : item.provider.nameEn}
                  </td>
                  <td className="py-2.5 px-2 text-[#9BA9C6]">{connectionLabel(item.provider.connectionMethod)}</td>
                  <td className="py-2.5 px-2">
                    {item.eligibleForLiveRouting
                      ? isFa ? 'فعال و تاییدشده' : 'Live Eligible'
                      : isFa ? 'مسدود تا تایید زنده' : 'Blocked (Unverified)'}
                  </td>
                  <td className="py-2.5 px-2">{item.persianRating}/5</td>
                  <td className="py-2.5 px-2">{pricingLabel(item.provider.pricingModel)}</td>
                  <td className="py-2.5 px-2 text-[#2DD4BF] bidi-ltr">{item.provider.verificationStatus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Surface>
      )}

      {tab === 'telegram' && (
        <Surface variant="solid" className="p-6 space-y-5 max-w-2xl">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-[#F8FAFF] flex items-center gap-2">
                <Send className="h-5 w-5 text-[#2DD4BF]" />
                <span>{isFa ? 'اتصال ربات تلگرام AIinALL' : 'AIinALL Telegram Bot'}</span>
              </h2>
              <p className="text-xs text-[#9BA9C6]">
                {isFa
                  ? 'ربات تلگرام از همان حساب، کیف‌پول، اشتراک و مسیریاب مرکزی AIinALL استفاده می‌کند. هیچ کیف‌پول جداگانه‌ای وجود ندارد.'
                  : 'Telegram uses your exact same AIinALL account, wallet, subscription, quotas, and central Smart Router.'}
              </p>
            </div>
            {tgStatus && (
              <span className="text-xs font-medium text-amber-300 whitespace-nowrap">
                {tgStatus.status}
              </span>
            )}
          </div>

          {tgStatus && (
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 text-xs text-[#C6D2EA] flex items-start gap-2">
              <ShieldCheck className="h-4 w-4 text-[#2DD4BF] shrink-0 mt-0.5" />
              <span>{tgStatus.reason}</span>
            </div>
          )}

          {tgError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {tgError}
            </div>
          )}

          {tgLink?.linked && tgLink.link ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-1.5 text-xs text-[#DCE6FA]">
                <p className="font-semibold text-emerald-300">
                  {isFa ? 'حساب تلگرام شما متصل است' : 'Telegram account linked'}
                </p>
                <p>
                  ID: <BidiText>{tgLink.link.telegramUserId}</BidiText>
                  {tgLink.link.telegramUsername ? ` (@${tgLink.link.telegramUsername})` : ''}
                </p>
              </div>
              <Button variant="secondary" onClick={() => void handleUnlink()} disabled={tgBusy}>
                <Unlink className="h-4 w-4" />
                <span>{isFa ? 'قطع اتصال تلگرام' : 'Unlink Telegram'}</span>
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <Button variant="primary" onClick={() => void handleGenerateToken()} disabled={tgBusy}>
                <Link2 className="h-4 w-4" />
                <span>{isFa ? 'ایجاد توکن اتصال یک‌بارمصرف' : 'Generate One-Time Link Token'}</span>
              </Button>

              {generatedToken && (
                <div className="rounded-xl border border-[#7C5CFF]/35 bg-[#7C5CFF]/10 p-4 space-y-2 text-xs text-[#F1F5FD]">
                  <p className="text-[#C6D2EA]">
                    {isFa
                      ? 'این دستور را ظرف ۱۰ دقیقه در ربات تلگرام AIinALL ارسال کنید (فقط یک‌بار قابل استفاده است):'
                      : 'Send this command to the AIinALL Telegram bot within 10 minutes (single-use):'}
                  </p>
                  <code className="block rounded-lg bg-[#070B14] px-3 py-2 text-[#2DD4BF] bidi-ltr select-all">
                    {generatedToken.commandExample}
                  </code>
                </div>
              )}
            </div>
          )}
        </Surface>
      )}
    </div>
  );
};
