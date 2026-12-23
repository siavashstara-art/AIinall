import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  ExternalLink,
  Globe,
  GraduationCap,
  Handshake,
  HeartHandshake,
  Info,
  Layers,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import type { Locale } from '../../types/tavana';
import { BidiText } from '../design-system/BidiText';
import { Button } from '../design-system/Button';
import { Surface } from '../design-system/Surface';

type NetworkSubTab = 'directory' | 'manifesto' | 'learning' | 'playground' | 'collaborate' | 'admin';

interface IranianAiNetworkPanelProps {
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

const ACTOR_LABELS: Record<string, { fa: string; en: string }> = {
  MODEL_CREATOR: { fa: 'سازنده مدل پایه / بومی', en: 'Model Creator' },
  AI_SERVICE_PLATFORM: { fa: 'پلتفرم خدمات هوش مصنوعی', en: 'AI Service Platform' },
  API_PROVIDER_AGGREGATOR: { fa: 'ارائه‌دهنده / تجمیع‌کننده API', en: 'API Provider / Aggregator' },
  INFRASTRUCTURE_CLOUD_GPU: { fa: 'زیرساخت، ابر و GPU', en: 'Cloud / GPU Infrastructure' },
  RESEARCH_ACADEMIC_TEAM: { fa: 'تیم پژوهشی و دانشگاهی', en: 'Research & Academic Team' },
  STARTUP_INNOVATOR: { fa: 'استارتاپ و نوآور', en: 'Startup & Innovator' },
  OFFICIAL_PARTNER: { fa: 'شریک رسمی', en: 'Official Partner' },
};

const CONNECTION_LABELS: Record<string, { fa: string; en: string; tone: string }> = {
  LISTED: { fa: 'معرفی‌شده', en: 'Listed', tone: 'text-slate-300 border-slate-500/30 bg-slate-500/10' },
  VERIFIED_PROFILE: { fa: 'پروفایل بررسی‌شده', en: 'Verified Profile', tone: 'text-sky-300 border-sky-500/30 bg-sky-500/10' },
  API_DOCUMENTED: { fa: 'دارای مستندات API', en: 'API Documented', tone: 'text-cyan-300 border-cyan-500/30 bg-cyan-500/10' },
  AWAITING_API_ACCESS: { fa: 'در انتظار کلید / دسترسی API', en: 'Awaiting API Access', tone: 'text-amber-300 border-amber-500/30 bg-amber-500/10' },
  TECHNICALLY_CONNECTED: { fa: 'متصل فنی (نیازمند تست زنده)', en: 'Technically Connected', tone: 'text-indigo-300 border-indigo-500/30 bg-indigo-500/10' },
  LIVE_TESTED: { fa: 'تست زنده موفق', en: 'Live Tested', tone: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10' },
  OFFICIAL_PARTNER: { fa: 'همکار رسمی تأییدشده', en: 'Official Partner', tone: 'text-teal-300 border-teal-500/30 bg-teal-500/10' },
};

const REQUEST_TYPE_LABELS: Record<string, { fa: string; en: string }> = {
  PLATFORM_INTRODUCTION: { fa: 'معرفی پلتفرم / مجموعه', en: 'Platform Introduction' },
  MODEL_OR_API_INTRODUCTION: { fa: 'معرفی مدل یا API', en: 'Model or API Introduction' },
  TECHNICAL_CONNECTION: { fa: 'درخواست اتصال فنی API', en: 'Technical API Connection' },
  COMMERCIAL_PARTNERSHIP: { fa: 'درخواست همکاری تجاری', en: 'Commercial Partnership' },
  RESEARCH_COLLABORATION: { fa: 'همکاری پژوهشی و علمی', en: 'Research Collaboration' },
  ACHIEVEMENT_OR_PRODUCT: { fa: 'ثبت دستاورد یا محصول جدید', en: 'New Achievement or Product' },
  PROFILE_CORRECTION: { fa: 'اصلاح اطلاعات پروفایل', en: 'Profile Correction' },
};

const MODERATION_LABELS: Record<string, { fa: string; en: string; tone: string }> = {
  PENDING_REVIEW: { fa: 'در صف بررسی مدیر', en: 'Pending Review', tone: 'text-amber-300' },
  NEEDS_CLARIFICATION: { fa: 'نیازمند توضیحات تکمیلی', en: 'Needs Clarification', tone: 'text-sky-300' },
  APPROVED_VERIFIED: { fa: 'تأیید و راستی‌آزمایی شد', en: 'Approved / Verified', tone: 'text-emerald-300' },
  REJECTED: { fa: 'رد شده', en: 'Rejected', tone: 'text-rose-300' },
};

export const IranianAiNetworkPanel: React.FC<IranianAiNetworkPanelProps> = ({ locale }) => {
  const isFa = locale === 'fa' || locale === 'ar';
  const [subTab, setSubTab] = useState<NetworkSubTab>('directory');
  const [profiles, setProfiles] = useState<Array<Record<string, any>>>([]);
  const [summary, setSummary] = useState<Record<string, number> | null>(null);
  const [manifesto, setManifesto] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [countryFilter, setCountryFilter] = useState<'ALL' | 'IRAN' | 'GLOBAL'>('ALL');
  const [actorFilter, setActorFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedProfile, setSelectedProfile] = useState<Record<string, any> | null>(null);

  // Playground state
  const [playgroundProvider, setPlaygroundProvider] = useState('nabeghe');
  const [playgroundPrompt, setPlaygroundPrompt] = useState('سلام! لطفاً یک ایده خلاقانه برای هوش مصنوعی بگو.');
  const [playgroundOutput, setPlaygroundOutput] = useState<string | null>(null);
  const [playgroundBusy, setPlaygroundBusy] = useState(false);

  // Collaboration Form
  const [reqType, setReqType] = useState('PLATFORM_INTRODUCTION');
  const [orgName, setOrgName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactHandle, setContactHandle] = useState('');
  const [website, setWebsite] = useState('');
  const [apiDocsUrl, setApiDocsUrl] = useState('');
  const [reqActorType, setReqActorType] = useState('AI_SERVICE_PLATFORM');
  const [reqCountry, setReqCountry] = useState<'IRAN' | 'GLOBAL'>('IRAN');
  const [reqSummary, setReqSummary] = useState('');
  const [reqProfileId, setReqProfileId] = useState<string | null>(null);
  const [reqBusy, setReqBusy] = useState(false);
  const [reqMessage, setReqMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [myRequests, setMyRequests] = useState<Array<Record<string, any>>>([]);

  // Admin moderation state
  const [adminRequests, setAdminRequests] = useState<Array<Record<string, any>>>([]);
  const [adminFilter, setAdminFilter] = useState('ALL');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminNoteMap, setAdminNoteMap] = useState<Record<string, string>>({});
  const [adminBusyId, setAdminBusyId] = useState<string | null>(null);

  const isSignedIn = Boolean(apiClient.getSessionToken());

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      apiClient.listIranianAiNetwork(),
      apiClient.getIranianAiManifesto(),
    ])
      .then(([netRes, manRes]) => {
        if (!active) return;
        setProfiles(netRes.profiles);
        setSummary(netRes.summary);
        setManifesto(manRes.manifesto);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load Iranian AI Network.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadMyRequests = () => {
    if (!apiClient.getSessionToken()) return;
    apiClient
      .listMyIranianNetworkRequests()
      .then((res) => setMyRequests(res.requests))
      .catch(() => {
        // Ignored quietly when unauthenticated
      });
  };

  const loadAdminRequests = (status = adminFilter) => {
    if (!apiClient.getSessionToken()) {
      setAdminError(isFa ? 'برای مشاهده صف بررسی مدیر ابتدا وارد حساب مدیر شوید.' : 'Sign in as an administrator to view the moderation queue.');
      return;
    }
    setAdminError(null);
    apiClient
      .listAdminIranianNetworkRequests(status)
      .then((res) => setAdminRequests(res.requests))
      .catch((err) => {
        setAdminError(
          err instanceof Error
            ? err.message
            : isFa
              ? 'دسترسی مدیریت برای این بخش فعال نیست.'
              : 'Administrator permission required for moderation.',
        );
      });
  };

  useEffect(() => {
    if (subTab === 'collaborate') loadMyRequests();
    if (subTab === 'admin') loadAdminRequests(adminFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, adminFilter]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (countryFilter !== 'ALL' && p.country !== countryFilter) return false;
      if (actorFilter !== 'ALL' && p.actorType !== actorFilter) return false;
      if (statusFilter !== 'ALL' && p.connectionStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        String(p.nameFa ?? '').toLowerCase().includes(q) ||
        String(p.nameEn ?? '').toLowerCase().includes(q) ||
        String(p.shortIntroFa ?? '').toLowerCase().includes(q) ||
        String(p.shortIntroEn ?? '').toLowerCase().includes(q) ||
        String(p.specialtyFa ?? '').toLowerCase().includes(q) ||
        String(p.specialtyEn ?? '').toLowerCase().includes(q)
      );
    });
  }, [profiles, search, countryFilter, actorFilter, statusFilter]);

  const openCorrectionFor = (profile: Record<string, any>) => {
    setReqType('PROFILE_CORRECTION');
    setOrgName(isFa ? String(profile.nameFa ?? '') : String(profile.nameEn ?? ''));
    setWebsite(String(profile.officialWebsite ?? ''));
    setApiDocsUrl(String(profile.apiDocsUrl ?? ''));
    setReqActorType(String(profile.actorType ?? 'AI_SERVICE_PLATFORM'));
    setReqCountry(profile.country === 'GLOBAL' ? 'GLOBAL' : 'IRAN');
    setReqProfileId(String(profile.id ?? ''));
    setSelectedProfile(null);
    setSubTab('collaborate');
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqBusy(true);
    setReqMessage(null);
    try {
      await apiClient.submitIranianNetworkRequest({
        requestType: reqType,
        organizationName: orgName,
        contactName,
        contactEmailOrHandle: contactHandle,
        officialWebsite: website,
        apiDocsUrl: apiDocsUrl.trim() ? apiDocsUrl.trim() : null,
        actorType: reqActorType,
        country: reqCountry,
        summary: reqSummary,
        requestedProfileId: reqProfileId,
      });
      setReqMessage({
        type: 'ok',
        text: isFa
          ? 'درخواست شما ثبت شد و تا پیش از بررسی و تأیید مدیر در فهرست عمومی منتشر نمی‌شود.'
          : 'Your request was submitted and remains pending admin review before public listing.',
      });
      setOrgName('');
      setContactName('');
      setContactHandle('');
      setWebsite('');
      setApiDocsUrl('');
      setReqSummary('');
      setReqProfileId(null);
      loadMyRequests();
    } catch (err) {
      setReqMessage({
        type: 'err',
        text: err instanceof Error ? err.message : isFa ? 'خطا در ثبت درخواست.' : 'Failed to submit request.',
      });
    } finally {
      setReqBusy(false);
    }
  };

  const handleRunPlayground = async () => {
    setPlaygroundBusy(true);
    setPlaygroundOutput(null);
    try {
      const res = await apiClient.submitChat(
        {
          modelCode: playgroundProvider === 'nabeghe' ? 'nabeghe/gpt-4o-mini' : 'gemini-4-hydrogen',
          maxOutputTokens: 1024,
          stream: false,
          messages: [{ role: 'user', text: playgroundPrompt }],
        },
        'play_' + Math.random().toString(36).slice(2),
      );
      setPlaygroundOutput(res.outputText ?? JSON.stringify(res, null, 2));
    } catch (err) {
      setPlaygroundOutput(
        err instanceof Error
          ? err.message
          : isFa
            ? 'خطا در اجرای آزمایشی درخواست. لطفاً از فعال بودن کلید API مربوطه در تنظیمات سرور اطمینان حاصل کنید.'
            : 'Execution failed. Ensure the corresponding upstream provider key is configured on the server.',
      );
    } finally {
      setPlaygroundBusy(false);
    }
  };

  const handleAdminReview = async (requestId: string, moderationStatus: string) => {
    setAdminBusyId(requestId);
    setAdminError(null);
    try {
      await apiClient.reviewIranianNetworkRequest(requestId, {
        moderationStatus,
        adminReviewNote: adminNoteMap[requestId]?.trim() || null,
      });
      loadAdminRequests(adminFilter);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Unable to update review status.');
    } finally {
      setAdminBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner */}
      <Surface variant="solid" className="p-5 sm:p-6 border border-[#2DD4BF]/20 bg-gradient-to-br from-[#0E182E] to-[#0B1221]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#2DD4BF]">
              <HeartHandshake className="h-4 w-4 shrink-0" />
              <span>{isFa ? 'خانواده هوش مصنوعی ایران | Iranian AI Network' : 'Iranian AI Network | خانواده هوش مصنوعی ایران'}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[#F8FAFF]">
              {isFa ? 'هوش مصنوعی برای همه جهان و همگان' : 'AIinALL | Together, We Build the Future'}
            </h2>
            <p className="text-xs sm:text-sm text-[#B6C3DE] leading-relaxed">
              {isFa
                ? 'پلی شفاف، محترمانه و مستند برای معرفی سازندگان، پژوهشگران، مدل‌ها و پلتفرم‌های هوش مصنوعی ایران و جهان همراه با مرجع آموزشی و محیط آزمایشی توسعه‌دهندگان.'
                : 'A transparent, respectful, source-backed showcase connecting Iranian and global AI builders, researchers, models, and platforms, complete with an AI Learning Hub and Developer Playground.'}
            </p>
          </div>
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-center">
                <div className="text-base font-bold text-[#F8FAFF]">{summary.iranianCount ?? 0}</div>
                <div className="text-[11px] text-[#9BA9C6]">{isFa ? 'مجموعه ایرانی' : 'Iranian'}</div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-center">
                <div className="text-base font-bold text-cyan-300">{summary.apiDocumentedCount ?? 0}</div>
                <div className="text-[11px] text-[#9BA9C6]">{isFa ? 'مستند API' : 'API Docs'}</div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-center">
                <div className="text-base font-bold text-indigo-300">{summary.technicallyConnectedCount ?? 0}</div>
                <div className="text-[11px] text-[#9BA9C6]">{isFa ? 'اتصال فنی' : 'Connected'}</div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-center">
                <div className="text-base font-bold text-emerald-300">{summary.officialPartnersCount ?? 0}</div>
                <div className="text-[11px] text-[#9BA9C6]">{isFa ? 'شریک رسمی' : 'Partners'}</div>
              </div>
            </div>
          )}
        </div>

        {/* Sub-navigation */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-white/[0.07] pt-4">
          <Button
            variant={subTab === 'directory' ? 'primary' : 'secondary'}
            onClick={() => setSubTab('directory')}
            className="text-xs px-3 py-2"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{isFa ? 'دایرکتوری و افتخارات' : 'Directory & Honors'}</span>
          </Button>
          <Button
            variant={subTab === 'manifesto' ? 'primary' : 'secondary'}
            onClick={() => setSubTab('manifesto')}
            className="text-xs px-3 py-2"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>{isFa ? 'بیانیه و منشورها' : 'Manifesto & Charters'}</span>
          </Button>
          <Button
            variant={subTab === 'learning' ? 'primary' : 'secondary'}
            onClick={() => setSubTab('learning')}
            className="text-xs px-3 py-2"
          >
            <GraduationCap className="h-3.5 w-3.5" />
            <span>{isFa ? 'مرجع آموزش هوش مصنوعی' : 'AI Learning Hub'}</span>
          </Button>
          <Button
            variant={subTab === 'playground' ? 'primary' : 'secondary'}
            onClick={() => setSubTab('playground')}
            className="text-xs px-3 py-2"
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>{isFa ? 'محیط تست (Playground)' : 'API Playground'}</span>
          </Button>
          <Button
            variant={subTab === 'collaborate' ? 'primary' : 'secondary'}
            onClick={() => setSubTab('collaborate')}
            className="text-xs px-3 py-2"
          >
            <Handshake className="h-3.5 w-3.5" />
            <span>{isFa ? 'معرفی و همکاری' : 'Submit & Collaborate'}</span>
          </Button>
          <Button
            variant={subTab === 'admin' ? 'primary' : 'secondary'}
            onClick={() => setSubTab('admin')}
            className="text-xs px-3 py-2"
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            <span>{isFa ? 'بررسی مدیر' : 'Admin Review'}</span>
          </Button>
        </div>
      </Surface>

      {error && (
        <Surface variant="subtle" className="p-4 border border-amber-500/30 text-sm text-amber-200">
          {error}
        </Surface>
      )}

      {/* DIRECTORY */}
      {subTab === 'directory' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-[#7384A8]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isFa ? 'جستجو نام، تخصص یا مدل...' : 'Search name, specialty, model...'}
                className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] ps-9 pe-3 text-xs text-[#F1F5FD] placeholder:text-[#657699] focus:border-[#7C5CFF] focus:outline-none"
              />
            </div>
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value as 'ALL' | 'IRAN' | 'GLOBAL')}
              className="min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#E6ECF8]"
            >
              <option value="ALL">{isFa ? 'ایران و جهان (همه)' : 'Iran & Global (All)'}</option>
              <option value="IRAN">{isFa ? 'فقط ایران' : 'Iran Only'}</option>
              <option value="GLOBAL">{isFa ? 'بین‌المللی' : 'Global Only'}</option>
            </select>
            <select
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#E6ECF8]"
            >
              <option value="ALL">{isFa ? 'همه دسته‌بندی‌ها' : 'All Actor Types'}</option>
              {Object.entries(ACTOR_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {isFa ? v.fa : v.en}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#E6ECF8]"
            >
              <option value="ALL">{isFa ? 'همه وضعیت‌های اتصال' : 'All Connection Statuses'}</option>
              {Object.entries(CONNECTION_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {isFa ? v.fa : v.en}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <Surface variant="subtle" className="p-8 text-center text-sm text-[#8A99BA]">
              {isFa ? 'در حال بارگذاری شبکه...' : 'Loading network directory...'}
            </Surface>
          ) : filteredProfiles.length === 0 ? (
            <Surface variant="subtle" className="p-8 text-center text-sm text-[#8A99BA]">
              {isFa ? 'موردی با فیلترهای انتخاب‌شده یافت نشد.' : 'No profiles match your selected filters.'}
            </Surface>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredProfiles.map((p) => {
                const actor = ACTOR_LABELS[p.actorType] ?? { fa: p.actorType, en: p.actorType };
                const conn = CONNECTION_LABELS[p.connectionStatus] ?? CONNECTION_LABELS.LISTED;
                const siteUrl = safeExternalUrl(p.officialWebsite);
                const docsUrl = safeExternalUrl(p.apiDocsUrl);
                return (
                  <Surface key={p.id} variant="solid" className="p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <h3 className="text-base font-semibold text-[#F8FAFF]">
                            {isFa ? p.nameFa : p.nameEn}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#9BA9C6]">
                            <span>{p.country === 'IRAN' ? (isFa ? 'ایران' : 'Iran') : isFa ? 'جهانی' : 'Global'}</span>
                            <span>•</span>
                            <span>{isFa ? actor.fa : actor.en}</span>
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-lg border px-2 py-1 text-[10px] font-medium ${conn.tone}`}>
                          {isFa ? conn.fa : conn.en}
                        </span>
                      </div>

                      {(p.honorTitleFa || p.honorTitleEn || p.foundingInfoFa || p.foundingInfoEn) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                          {(p.honorTitleFa || p.honorTitleEn) && (
                            <span className="inline-flex items-center gap-1.5 text-amber-200">
                              <Award className="h-3.5 w-3.5 shrink-0" />
                              <span>{isFa ? p.honorTitleFa : p.honorTitleEn}</span>
                            </span>
                          )}
                          {(p.foundingInfoFa || p.foundingInfoEn) && (
                            <span className="text-[#9BA9C6]">
                              {isFa ? `آغاز / تأسیس: ${p.foundingInfoFa}` : `Est.: ${p.foundingInfoEn}`}
                            </span>
                          )}
                        </div>
                      )}

                      <p className="text-xs leading-relaxed text-[#C6D2EA]">
                        {isFa ? p.shortIntroFa : p.shortIntroEn}
                      </p>

                      {((isFa ? p.innovationsFa : p.innovationsEn) ?? []).length > 0 && (
                        <div className="rounded-xl border border-amber-500/15 bg-amber-500/[0.04] px-3 py-2 space-y-1 text-[11px] text-[#DCE6FA]">
                          <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                            <Sparkles className="h-3.5 w-3.5 shrink-0" />
                            <span>{isFa ? 'دستاوردها و نوآوری‌ها' : 'Innovations & Highlights'}</span>
                          </div>
                          <ul className="space-y-0.5 list-disc list-inside text-[#C6D2EA]">
                            {((isFa ? p.innovationsFa : p.innovationsEn) as string[]).slice(0, 2).map((item, i) => (
                              <li key={i}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11px] text-[#9BA9C6]">
                        <strong className="text-[#DCE6FA]">{isFa ? 'تخصص: ' : 'Focus: '}</strong>
                        {isFa ? p.specialtyFa : p.specialtyEn}
                      </div>

                      <div className="text-[11px] text-[#8A99BA]">
                        <strong className="text-[#B6C3DE]">{isFa ? 'وضعیت آمار: ' : 'Stats: '}</strong>
                        {isFa ? p.statsNoticeFa : p.statsNoticeEn}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        {siteUrl && (
                          <a
                            href={siteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#2DD4BF] font-medium hover:underline"
                          >
                            <span>{isFa ? 'پل اتصال به سایت رسمی' : 'Bridge to Official Site'}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {docsUrl && (
                          <a
                            href={docsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                          >
                            <span>{isFa ? 'مستندات API / مخزن' : 'API Docs / Repo'}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      <Button
                        variant="secondary"
                        onClick={() => setSelectedProfile(p)}
                        className="text-xs px-3 py-1.5"
                      >
                        <Info className="h-3.5 w-3.5" />
                        <span>{isFa ? 'پرونده کامل' : 'Full Dossier'}</span>
                      </Button>
                    </div>
                  </Surface>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MANIFESTO & CHARTERS */}
      {subTab === 'manifesto' && manifesto && (
        <div className="space-y-5">
          <Surface variant="solid" className="p-6 sm:p-8 space-y-5 border border-[#2DD4BF]/20">
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-[#F8FAFF]">{isFa ? manifesto.titleFa : manifesto.titleEn}</h2>
              <p className="text-sm font-medium text-[#2DD4BF]">
                {isFa ? manifesto.sloganFa : manifesto.sloganEn}
              </p>
            </div>
            <div className="whitespace-pre-line text-sm leading-8 text-[#DCE6FA] border-t border-white/[0.08] pt-4">
              {isFa ? manifesto.contentFa : manifesto.contentEn}
            </div>
            <p className="text-[11px] text-[#8A99BA]">
              {isFa ? manifesto.sourceNoticeFa : manifesto.sourceNoticeEn}
            </p>
          </Surface>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {(manifesto.charters ?? []).map((ch: Record<string, any>) => (
              <Surface key={ch.id} variant="solid" className="p-6 space-y-4">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-[#F8FAFF]">
                    {isFa ? ch.titleFa : ch.titleEn}
                  </h3>
                  <p className="text-xs font-medium text-amber-200">
                    {isFa ? ch.mottoFa : ch.mottoEn}
                  </p>
                </div>
                <p className="whitespace-pre-line text-xs sm:text-sm leading-7 text-[#C6D2EA]">
                  {ch.bodyFa}
                </p>
              </Surface>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(manifesto.principles ?? []).map((pr: Record<string, any>, idx: number) => (
              <Surface key={idx} variant="subtle" className="p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F8FAFF]">
                  <ShieldCheck className="h-4 w-4 text-[#2DD4BF]" />
                  <span>{isFa ? pr.titleFa : pr.titleEn}</span>
                </div>
                <p className="text-xs text-[#9BA9C6] leading-relaxed">
                  {isFa ? pr.bodyFa : pr.bodyEn}
                </p>
              </Surface>
            ))}
          </div>
        </div>
      )}

      {/* LEARNING HUB */}
      {subTab === 'learning' && manifesto && (
        <div className="space-y-5">
          <Surface variant="solid" className="p-6 border border-cyan-500/20 space-y-2">
            <h3 className="text-lg font-bold text-[#F8FAFF] flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-cyan-300" />
              <span>{isFa ? 'مرجع آموزش و دانش هوش مصنوعی' : 'AI Learning Hub & Guides'}</span>
            </h3>
            <p className="text-xs text-[#9BA9C6]">
              {isFa
                ? 'مقالات آموزشی، راهنماهای کاربردی پردازش زبان طبیعی فارسی و معماری‌های نوین RAG برای دانشجویان و توسعه‌دهندگان.'
                : 'Educational guides, Persian NLP best practices, and enterprise RAG architecture tutorials for students and builders.'}
            </p>
          </Surface>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {(manifesto.learningGuides ?? []).map((g: Record<string, any>) => (
              <Surface key={g.id} variant="solid" className="p-6 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-300 border border-cyan-500/25">
                      {isFa ? g.levelFa : g.levelEn}
                    </span>
                    <Layers className="h-4 w-4 text-[#7384A8]" />
                  </div>
                  <h4 className="text-base font-bold text-[#F8FAFF]">{isFa ? g.titleFa : g.titleEn}</h4>
                  <p className="text-xs text-[#C6D2EA]">{isFa ? g.summaryFa : g.summaryEn}</p>
                  <p className="text-xs leading-relaxed text-[#9BA9C6] border-t border-white/[0.06] pt-2.5 whitespace-pre-line">
                    {g.contentFa}
                  </p>
                </div>
              </Surface>
            ))}
          </div>
        </div>
      )}

      {/* DEVELOPER PLAYGROUND */}
      {subTab === 'playground' && (
        <Surface variant="solid" className="p-6 sm:p-8 space-y-5">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[#F8FAFF] flex items-center gap-2">
              <Terminal className="h-5 w-5 text-[#2DD4BF]" />
              <span>{isFa ? 'محیط آزمایشی و تست API (Playground)' : 'Developer API Playground'}</span>
            </h3>
            <p className="text-xs text-[#9BA9C6]">
              {isFa
                ? 'تست زنده درخواست‌های متنی با استفاده از آداپتورهای متصل در سیستم (مانند نابغه، گوگل جمنای و اوپن‌روتر).'
                : 'Test prompts live using configured server-side adapters (Nabeghe, Google Gemini, OpenRouter).'}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="space-y-1 text-xs text-[#C6D2EA]">
              <span>{isFa ? 'انتخاب ارائه‌دهنده / درگاه' : 'Provider / Gateway'}</span>
              <select
                value={playgroundProvider}
                onChange={(e) => setPlaygroundProvider(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#F1F5FD]"
              >
                <option value="nabeghe">نابغه (Nabeghe API)</option>
                <option value="google-gemini">گوگل جمنای (Google Gemini)</option>
                <option value="openrouter">اوپن‌روتر (OpenRouter)</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1 text-xs text-[#C6D2EA]">
            <span>{isFa ? 'پرامپت آزمایشی' : 'Test Prompt'}</span>
            <textarea
              rows={3}
              value={playgroundPrompt}
              onChange={(e) => setPlaygroundPrompt(e.target.value)}
              className="w-full rounded-xl border border-white/[0.1] bg-[#0D1426] p-3 text-xs text-[#F1F5FD]"
            />
          </label>

          <Button variant="primary" onClick={() => void handleRunPlayground()} disabled={playgroundBusy}>
            <Code2 className="h-4 w-4" />
            <span>{playgroundBusy ? (isFa ? 'در حال ارسال درخواست...' : 'Running request...') : isFa ? 'ارسال تست زنده' : 'Run Live Test'}</span>
          </Button>

          {playgroundOutput && (
            <div className="space-y-2 border-t border-white/[0.08] pt-4">
              <div className="text-xs font-semibold text-[#2DD4BF]">{isFa ? 'خروجی پاسخ مدل:' : 'Model Output Response:'}</div>
              <pre className="rounded-xl border border-white/[0.1] bg-[#070B14] p-4 text-xs text-[#DCE6FA] whitespace-pre-wrap bidi-ltr overflow-x-auto">
                {playgroundOutput}
              </pre>
            </div>
          )}
        </Surface>
      )}

      {/* COLLABORATION & SUBMISSION FORM */}
      {subTab === 'collaborate' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <Surface variant="solid" className="p-6 lg:col-span-3 space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-[#F8FAFF]">
                {isFa ? 'ثبت درخواست معرفی، اصلاح اطلاعات یا همکاری' : 'Submit Introduction, Correction, or Collaboration'}
              </h3>
              <p className="text-xs text-[#9BA9C6]">
                {isFa
                  ? 'هیچ کلید API یا رمز محرمانه‌ای در این فرم وارد نکنید. تمامی درخواست‌ها پیش از انتشار توسط مدیر بررسی و راستی‌آزمایی می‌شوند.'
                  : 'Never paste API keys or secrets here. All submissions remain Pending Review until verified by an administrator.'}
              </p>
            </div>

            {!isSignedIn && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                {isFa
                  ? 'برای ثبت درخواست رسمی و پیگیری وضعیت آن، ابتدا وارد حساب کاربری خود شوید.'
                  : 'Please sign in first to submit and track collaboration requests.'}
              </div>
            )}

            {reqMessage && (
              <div
                className={`rounded-xl border p-3 text-xs ${
                  reqMessage.type === 'ok'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                }`}
              >
                {reqMessage.text}
              </div>
            )}

            <form onSubmit={handleSubmitRequest} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs text-[#C6D2EA]">
                  <span>{isFa ? 'نوع درخواست' : 'Request Type'}</span>
                  <select
                    value={reqType}
                    onChange={(e) => setReqType(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#F1F5FD]"
                  >
                    {Object.entries(REQUEST_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {isFa ? v.fa : v.en}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-xs text-[#C6D2EA]">
                  <span>{isFa ? 'دسته‌بندی مجموعه' : 'Actor Category'}</span>
                  <select
                    value={reqActorType}
                    onChange={(e) => setReqActorType(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#F1F5FD]"
                  >
                    {Object.entries(ACTOR_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {isFa ? v.fa : v.en}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs text-[#C6D2EA]">
                  <span>{isFa ? 'نام مجموعه / تیم / محصول' : 'Organization / Product Name'}</span>
                  <input
                    required
                    minLength={2}
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#F1F5FD]"
                  />
                </label>
                <label className="space-y-1 text-xs text-[#C6D2EA]">
                  <span>{isFa ? 'کشور / دامنه' : 'Region'}</span>
                  <select
                    value={reqCountry}
                    onChange={(e) => setReqCountry(e.target.value as 'IRAN' | 'GLOBAL')}
                    className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#F1F5FD]"
                  >
                    <option value="IRAN">{isFa ? 'ایران' : 'Iran'}</option>
                    <option value="GLOBAL">{isFa ? 'بین‌المللی' : 'Global'}</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs text-[#C6D2EA]">
                  <span>{isFa ? 'نام رابط' : 'Contact Name'}</span>
                  <input
                    required
                    minLength={2}
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#F1F5FD]"
                  />
                </label>
                <label className="space-y-1 text-xs text-[#C6D2EA]">
                  <span>{isFa ? 'ایمیل یا راه ارتباطی' : 'Email or Handle'}</span>
                  <input
                    required
                    minLength={3}
                    value={contactHandle}
                    onChange={(e) => setContactHandle(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#F1F5FD] bidi-ltr"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs text-[#C6D2EA]">
                  <span>{isFa ? 'وب‌سایت رسمی (https://...)' : 'Official Website (https://...)'}</span>
                  <input
                    required
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://example.ir"
                    className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#F1F5FD] bidi-ltr"
                  />
                </label>
                <label className="space-y-1 text-xs text-[#C6D2EA]">
                  <span>{isFa ? 'نشانی مستندات API (اختیاری)' : 'API Docs URL (Optional)'}</span>
                  <input
                    type="url"
                    value={apiDocsUrl}
                    onChange={(e) => setApiDocsUrl(e.target.value)}
                    placeholder="https://docs.example.ir"
                    className="w-full min-h-[40px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#F1F5FD] bidi-ltr"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs text-[#C6D2EA]">
                <span>{isFa ? 'توضیح درخواست و منابع قابل استناد' : 'Summary & Verifiable Sources'}</span>
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={reqSummary}
                  onChange={(e) => setReqSummary(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.1] bg-[#0D1426] p-3 text-xs text-[#F1F5FD]"
                />
              </label>

              <Button type="submit" variant="primary" disabled={reqBusy || !isSignedIn}>
                <Send className="h-4 w-4" />
                <span>{reqBusy ? (isFa ? 'در حال ثبت...' : 'Submitting...') : isFa ? 'ارسال برای بررسی مدیر' : 'Submit for Review'}</span>
              </Button>
            </form>
          </Surface>

          <Surface variant="solid" className="p-6 lg:col-span-2 space-y-4">
            <h3 className="text-sm font-bold text-[#F8FAFF]">
              {isFa ? 'درخواست‌های ثبت‌شده من' : 'My Submitted Requests'}
            </h3>
            {myRequests.length === 0 ? (
              <p className="text-xs text-[#8A99BA]">
                {isFa ? 'هنوز درخواستی ثبت نکرده‌اید.' : 'No requests submitted yet.'}
              </p>
            ) : (
              <div className="space-y-3">
                {myRequests.map((r) => {
                  const st = MODERATION_LABELS[r.moderationStatus] ?? MODERATION_LABELS.PENDING_REVIEW;
                  return (
                    <div key={r.id} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#F1F5FD]">{r.organizationName}</span>
                        <span className={`font-medium ${st.tone}`}>{isFa ? st.fa : st.en}</span>
                      </div>
                      <p className="text-[11px] text-[#9BA9C6]">
                        {isFa ? REQUEST_TYPE_LABELS[r.requestType]?.fa : REQUEST_TYPE_LABELS[r.requestType]?.en}
                      </p>
                      {r.adminReviewNote && (
                        <p className="text-[11px] text-amber-200 border-t border-white/[0.06] pt-1.5">
                          {isFa ? 'یادداشت مدیر: ' : 'Admin note: '}{r.adminReviewNote}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Surface>
        </div>
      )}

      {/* ADMIN MODERATION */}
      {subTab === 'admin' && (
        <Surface variant="solid" className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-[#F8FAFF]">
                {isFa ? 'صف بررسی و تأیید درخواست‌ها (مدیر)' : 'Admin Moderation Queue'}
              </h3>
              <p className="text-xs text-[#9BA9C6]">
                {isFa
                  ? 'هیچ درخواست تأییدنشده به‌صورت خودکار وارد فهرست عمومی نمی‌شود.'
                  : 'Unverified submissions are never auto-published.'}
              </p>
            </div>
            <select
              value={adminFilter}
              onChange={(e) => setAdminFilter(e.target.value)}
              className="min-h-[38px] rounded-xl border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#E6ECF8]"
            >
              <option value="ALL">{isFa ? 'همه وضعیت‌ها' : 'All Statuses'}</option>
              {Object.entries(MODERATION_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {isFa ? v.fa : v.en}
                </option>
              ))}
            </select>
          </div>

          {adminError && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              {adminError}
            </div>
          )}

          {adminRequests.length === 0 && !adminError ? (
            <p className="text-xs text-[#8A99BA]">
              {isFa ? 'درخواستی در این صف وجود ندارد.' : 'No requests in this queue.'}
            </p>
          ) : (
            <div className="space-y-3">
              {adminRequests.map((r) => {
                const st = MODERATION_LABELS[r.moderationStatus] ?? MODERATION_LABELS.PENDING_REVIEW;
                const siteUrl = safeExternalUrl(r.officialWebsite);
                return (
                  <div key={r.id} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#F8FAFF]">{r.organizationName}</span>
                        <span className="mx-2 text-[#64748B]">•</span>
                        <span className="text-[#9BA9C6]">{r.contactName} ({r.contactEmailOrHandle})</span>
                      </div>
                      <span className={`font-medium ${st.tone}`}>{isFa ? st.fa : st.en}</span>
                    </div>
                    <p className="text-[#C6D2EA] leading-relaxed">{r.summary}</p>
                    {siteUrl && (
                      <a href={siteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#2DD4BF] hover:underline">
                        <BidiText>{siteUrl}</BidiText>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-white/[0.06]">
                      <input
                        type="text"
                        value={adminNoteMap[r.id] ?? r.adminReviewNote ?? ''}
                        onChange={(e) => setAdminNoteMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                        placeholder={isFa ? 'یادداشت بررسی مدیر...' : 'Admin review note...'}
                        className="flex-1 min-h-[36px] rounded-lg border border-white/[0.1] bg-[#0D1426] px-3 text-xs text-[#F1F5FD]"
                      />
                      <Button
                        variant="primary"
                        className="text-xs px-3 py-1.5"
                        disabled={adminBusyId === r.id}
                        onClick={() => void handleAdminReview(r.id, 'APPROVED_VERIFIED')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isFa ? 'تأیید' : 'Approve'}</span>
                      </Button>
                      <Button
                        variant="secondary"
                        className="text-xs px-3 py-1.5"
                        disabled={adminBusyId === r.id}
                        onClick={() => void handleAdminReview(r.id, 'NEEDS_CLARIFICATION')}
                      >
                        <span>{isFa ? 'نیازمند اصلاح' : 'Clarify'}</span>
                      </Button>
                      <Button
                        variant="secondary"
                        className="text-xs px-3 py-1.5 text-rose-300"
                        disabled={adminBusyId === r.id}
                        onClick={() => void handleAdminReview(r.id, 'REJECTED')}
                      >
                        <span>{isFa ? 'رد' : 'Reject'}</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Surface>
      )}

      {/* DOSSIER MODAL */}
      {selectedProfile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <Surface variant="solid" className="w-full max-w-2xl max-h-[88vh] overflow-y-auto p-6 space-y-5 border border-white/[0.14]">
            <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-[#F8FAFF]">
                  {isFa ? selectedProfile.nameFa : selectedProfile.nameEn}
                </h3>
                <p className="text-xs text-[#9BA9C6]">
                  {isFa ? ACTOR_LABELS[selectedProfile.actorType]?.fa : ACTOR_LABELS[selectedProfile.actorType]?.en}
                  {' • '}
                  {isFa ? CONNECTION_LABELS[selectedProfile.connectionStatus]?.fa : CONNECTION_LABELS[selectedProfile.connectionStatus]?.en}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProfile(null)}
                className="rounded-lg p-1.5 text-[#9BA9C6] hover:bg-white/[0.08] hover:text-white"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-[#DCE6FA]">
              <p className="leading-relaxed">{isFa ? selectedProfile.shortIntroFa : selectedProfile.shortIntroEn}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-white/[0.03] p-3 space-y-1">
                  <div className="text-[#8A99BA]">{isFa ? 'تاریخ تأسیس / سابقه' : 'Founding'}</div>
                  <div>{selectedProfile.foundingInfoFa ? (isFa ? selectedProfile.foundingInfoFa : selectedProfile.foundingInfoEn) : isFa ? 'تأیید رسمی نشده است' : 'Not officially verified'}</div>
                </div>
                <div className="rounded-xl bg-white/[0.03] p-3 space-y-1">
                  <div className="text-[#8A99BA]">{isFa ? 'توسعه‌دهنده / بنیان‌گذار' : 'Organization / Founders'}</div>
                  <div>{selectedProfile.foundersVerifiedFa ? (isFa ? selectedProfile.foundersVerifiedFa : selectedProfile.foundersVerifiedEn) : isFa ? 'تأیید رسمی نشده است' : 'Not officially verified'}</div>
                </div>
              </div>

              {(selectedProfile.tributeNoteFa || selectedProfile.tributeNoteEn) && (
                <div className="rounded-xl border border-[#2DD4BF]/25 bg-[#2DD4BF]/[0.06] p-3 text-xs leading-relaxed text-[#DCE6FA]">
                  <strong className="text-[#2DD4BF]">{isFa ? 'پیام احترام و همبستگی: ' : 'Tribute: '}</strong>
                  {isFa ? selectedProfile.tributeNoteFa : selectedProfile.tributeNoteEn}
                </div>
              )}

              {((isFa ? selectedProfile.innovationsFa : selectedProfile.innovationsEn) ?? []).length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-amber-200 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{isFa ? 'نوآوری‌ها، تلاش‌ها و افتخارات' : 'Innovations & Achievements'}</span>
                  </div>
                  <ul className="space-y-1 list-disc list-inside text-[#C6D2EA]">
                    {((isFa ? selectedProfile.innovationsFa : selectedProfile.innovationsEn) as string[]).map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(selectedProfile.productsAndServices ?? []).length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#F8FAFF]">{isFa ? 'محصولات و خدمات' : 'Products & Services'}</div>
                  <ul className="space-y-1 list-disc list-inside text-[#C6D2EA]">
                    {selectedProfile.productsAndServices.map((item: Record<string, any>, idx: number) => (
                      <li key={idx}>
                        {isFa ? item.nameFa : item.nameEn} <span className="text-[#8A99BA]">({item.kind})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="font-semibold text-[#F8FAFF]">{isFa ? 'آمار و شاخص‌ها' : 'Statistics'}</div>
                {(selectedProfile.stats ?? []).map((st: Record<string, any>, idx: number) => (
                  <div key={idx} className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 flex items-center justify-between gap-2">
                    <span>{isFa ? st.labelFa : st.labelEn}</span>
                    <span className="text-amber-200">{st.value ?? (isFa ? 'آمار رسمی منتشر نشده است' : 'Not published')}</span>
                  </div>
                ))}
              </div>

              {(selectedProfile.storeLinks ?? []).length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#F8FAFF]">{isFa ? 'استورها (تفکیک‌شده)' : 'Store Links (Separated)'}</div>
                  <div className="flex flex-wrap gap-3">
                    {selectedProfile.storeLinks.map((lnk: Record<string, any>, idx: number) => {
                      const safeUrl = safeExternalUrl(lnk.url);
                      return safeUrl ? (
                        <a key={idx} href={safeUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#2DD4BF] hover:underline">
                          <span>{isFa ? lnk.labelFa : lnk.labelEn}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null;
                    })}
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11px] text-[#9BA9C6] space-y-1">
                <div>{isFa ? selectedProfile.sourceNotesFa : selectedProfile.sourceNotesEn}</div>
                <div className="bidi-ltr text-[#7384A8]">
                  {isFa ? 'آخرین بررسی: ' : 'Last verified: '}{selectedProfile.lastVerifiedAt}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.08] pt-3">
              <Button variant="secondary" onClick={() => openCorrectionFor(selectedProfile)} className="text-xs">
                {isFa ? 'درخواست اصلاح / همکاری' : 'Request Correction / Collaborate'}
              </Button>
              <Button variant="primary" onClick={() => setSelectedProfile(null)} className="text-xs">
                {isFa ? 'بستن' : 'Close'}
              </Button>
            </div>
          </Surface>
        </div>
      )}
    </div>
  );
};
