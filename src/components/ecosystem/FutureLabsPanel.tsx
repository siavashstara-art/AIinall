import React, { useEffect, useState } from 'react';
import {
  Download,
  FileText,
  Globe,
  Mic,
  Music,
  Send,
  Sparkles,
  Subtitles,
} from 'lucide-react';
import { apiClient, ApiClientError } from '../../lib/apiClient';
import type { Locale } from '../../types/tavana';

interface FutureLabsPanelProps {
  locale: Locale;
  userTier: string;
  onNavigateToWallet: () => void;
}

type LabTab = 'video' | 'music' | 'creative' | 'marketplace';

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const FutureLabsPanel: React.FC<FutureLabsPanelProps> = ({
  locale,
  userTier,
  onNavigateToWallet,
}) => {
  const isFa = locale === 'fa' || locale === 'ar';
  const [activeLabTab, setActiveLabTab] = useState<LabTab>('video');

  // Video Translation Studio state (Script 24)
  const [videoOverview, setVideoOverview] = useState<Record<string, any> | null>(null);
  const [videoJobs, setVideoJobs] = useState<Array<Record<string, any>>>([]);
  const [videoTitle, setVideoTitle] = useState('درسنامه هوش مصنوعی');
  const [videoDuration, setVideoDuration] = useState('10');
  const [videoDirection, setVideoDirection] = useState<'FA_TO_EN' | 'EN_TO_FA' | 'AUTO_DETECT'>('FA_TO_EN');
  const [sourceText, setSourceText] = useState('هوش مصنوعی آینده فناوری است.');
  const [videoJob, setVideoJob] = useState<Record<string, any> | null>(null);
  const [editedSubtitle, setEditedSubtitle] = useState('');
  const [videoSubmitting, setVideoSubmitting] = useState(false);
  const [videoMsg, setVideoMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Music Studio state (Script 22)
  const [musicTitle, setMusicTitle] = useState('موسیقی انگیزشی ایرانی');
  const [musicGenre, setMusicGenre] = useState('ambient');
  const [musicMood, setMusicMood] = useState('calm');
  const [musicBpm, setMusicBpm] = useState('110');
  const [musicLyrics, setMusicLyrics] = useState('');
  const [musicJob, setMusicJob] = useState<Record<string, any> | null>(null);
  const [vocalTitle, setVocalTitle] = useState('');
  const [vocalMode, setVocalMode] = useState<'VOCAL_REMOVAL' | 'INSTRUMENTAL_EXTRACTION'>('VOCAL_REMOVAL');
  const [vocalResult, setVocalResult] = useState<Record<string, any> | null>(null);
  const [musicSubmitting, setMusicSubmitting] = useState(false);
  const [musicMsg, setMusicMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Creative Council state (Script 21)
  const [creativeTitle, setCreativeTitle] = useState('طرح فیلمنامه کوتاه');
  const [creativeDomain, setCreativeDomain] = useState('screenplay');
  const [creativeBrief, setCreativeBrief] = useState('داستان یک مهندس جوان ایرانی در یک استارتاپ هوش مصنوعی');
  const [creativeProject, setCreativeProject] = useState<Record<string, any> | null>(null);
  const [creativeRole, setCreativeRole] = useState<'gemini' | 'claude' | 'chatgpt'>('gemini');
  const [creativeInstruction, setCreativeInstruction] = useState('');
  const [creativeSubmitting, setCreativeSubmitting] = useState(false);
  const [creativeMsg, setCreativeMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // AI Marketplace state (Script 23)
  const [marketplaceOverview, setMarketplaceOverview] = useState<Record<string, any> | null>(null);
  const [capability, setCapability] = useState('chat');
  const [preferredOrigin, setPreferredOrigin] = useState<'DOMESTIC' | 'GLOBAL' | 'ANY'>('ANY');
  const [marketResult, setMarketResult] = useState<Record<string, any> | null>(null);
  const [submitProviderName, setSubmitProviderName] = useState('');
  const [submitModelName, setSubmitModelName] = useState('');
  const [submitWebsite, setSubmitWebsite] = useState('');
  const [submitDesc, setSubmitDesc] = useState('');
  const [marketSubmitting, setMarketSubmitting] = useState(false);
  const [marketMsg, setMarketMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    void apiClient.getVideoTranslationOverview().then(setVideoOverview).catch(() => {});
    void apiClient.listVideoTranslationJobs().then((r) => setVideoJobs(r.jobs ?? [])).catch(() => {});
    void apiClient.getAiMarketplaceOverview().then(setMarketplaceOverview).catch(() => {});
  }, []);

  const handleCreateVideoJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setVideoSubmitting(true);
    setVideoMsg(null);
    try {
      const res = await apiClient.createVideoTranslationJob({
        mediaTitle: videoTitle,
        mediaDurationMinutes: Number(videoDuration) || 5,
        direction: videoDirection,
        sourceTextSample: sourceText,
      });
      setVideoJob(res.job);
      setEditedSubtitle(res.job.segments?.[0]?.translatedText ?? '');
      setVideoJobs((prev) => [res.job, ...prev]);
      void apiClient.getVideoTranslationOverview().then(setVideoOverview).catch(() => {});
      setVideoMsg({
        kind: 'ok',
        text: isFa
          ? 'کار ترجمه و زیرنویس ثبت شد. توجه: پردازش واقعی فایل صوت/ویدیو (FFmpeg/Whisper) هنوز متصل نیست و برای متن نمونه از درگاه متنی/پیش‌نمایش استفاده می‌شود.'
          : 'Translation job created. Note: real media file FFmpeg/Whisper pipeline is not yet connected; sample text uses live gateway or offline preview.',
      });
    } catch (err) {
      setVideoMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : isFa ? 'خطا در ثبت کار (اشتراک PLUS یا PRO لازم است).' : 'Failed to create job (PLUS/PRO required).',
      });
    } finally {
      setVideoSubmitting(false);
    }
  };

  const handleSaveSubtitleEdit = async () => {
    if (!videoJob || !videoJob.segments?.length) return;
    setVideoSubmitting(true);
    setVideoMsg(null);
    try {
      const updatedSegments = videoJob.segments.map((seg: Record<string, any>, idx: number) =>
        idx === 0 ? { ...seg, translatedText: editedSubtitle } : seg,
      );
      const res = await apiClient.updateVideoTranslationSubtitles(videoJob.id, updatedSegments);
      setVideoJob(res.job);
      setVideoMsg({
        kind: 'ok',
        text: isFa ? 'متن زیرنویس و خروجی‌های SRT/VTT به‌روزرسانی شد.' : 'Subtitle segments and SRT/VTT regenerated.',
      });
    } catch (err) {
      setVideoMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : isFa ? 'خطا در ذخیره ویرایش زیرنویس.' : 'Failed to update subtitles.',
      });
    } finally {
      setVideoSubmitting(false);
    }
  };

  const handleCreateMusicJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setMusicSubmitting(true);
    setMusicMsg(null);
    try {
      const res = await apiClient.createMusicJob({
        projectTitle: musicTitle,
        genre: musicGenre,
        mood: musicMood,
        tempoBpm: Number(musicBpm) || 110,
        lyrics: musicLyrics.trim() || undefined,
      });
      setMusicJob(res.job);
      setMusicMsg({
        kind: 'ok',
        text: isFa
          ? 'پروژه موسیقی ثبت شد. توجه: تولید فایل صوتی واقعی نیازمند اتصال موتور GPU صوتی در آینده است.'
          : 'Music job queued. Actual audio synthesis requires future GPU audio engine integration.',
      });
    } catch (err) {
      setMusicMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : isFa ? 'خطا در ثبت پروژه موسیقی (پلن PRO لازم است).' : 'Failed to create music job (PRO required).',
      });
    } finally {
      setMusicSubmitting(false);
    }
  };

  const handleVocalSeparation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vocalTitle.trim()) return;
    setMusicSubmitting(true);
    setMusicMsg(null);
    try {
      const res = await apiClient.processVocalSeparation({
        audioTitle: vocalTitle.trim(),
        separationMode: vocalMode,
      });
      setVocalResult(res.separation);
      setMusicMsg({
        kind: 'ok',
        text: isFa
          ? 'درخواست جداسازی صدا ثبت شد (پیش‌نمایش نقشه راه آینده تا اتصال موتور صوتی واقعی).'
          : 'Vocal separation request queued (roadmap preview until real audio stem engine is connected).',
      });
    } catch (err) {
      setMusicMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : isFa ? 'خطا در ثبت درخواست جداسازی صدا.' : 'Failed to request vocal separation.',
      });
    } finally {
      setMusicSubmitting(false);
    }
  };

  const handleCreateCreativeProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreativeSubmitting(true);
    setCreativeMsg(null);
    try {
      const res = await apiClient.createCreativeProject({
        projectTitle: creativeTitle,
        domain: creativeDomain,
        brief: creativeBrief,
      });
      setCreativeProject(res.project);
      setCreativeMsg({
        kind: 'ok',
        text: isFa ? 'پروژه شورای خلاقانه ایجاد شد. حالا می‌توانید دستور تولید محتوا بدهید.' : 'Creative Council project created. You can now send instructions.',
      });
    } catch (err) {
      setCreativeMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : isFa ? 'خطا در ثبت پروژه خلاقانه (پلن PLUS/PRO لازم است).' : 'Failed to create creative project.',
      });
    } finally {
      setCreativeSubmitting(false);
    }
  };

  const handleProduceCreative = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creativeProject || !creativeInstruction.trim()) return;
    setCreativeSubmitting(true);
    setCreativeMsg(null);
    try {
      const res = await apiClient.produceCreativeContent(creativeProject.id, {
        roleCode: creativeRole,
        instruction: creativeInstruction.trim(),
      });
      setCreativeProject(res.project);
      setCreativeInstruction('');
      setCreativeMsg({
        kind: 'ok',
        text: isFa ? 'پاسخ نقش انتخاب‌شده به پروژه اضافه شد.' : 'Council role output added to project.',
      });
    } catch (err) {
      setCreativeMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : isFa ? 'خطا در اجرای دستور شورا.' : 'Failed to produce content.',
      });
    } finally {
      setCreativeSubmitting(false);
    }
  };

  const handleRouteTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setMarketSubmitting(true);
    setMarketMsg(null);
    try {
      const res = await apiClient.routeMarketplaceTask({
        capability,
        preferredOrigin,
      });
      setMarketResult(res);
    } catch (err) {
      setMarketResult(null);
      setMarketMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : isFa ? 'خطا در مسیریابی وظیفه.' : 'Failed to route task.',
      });
    } finally {
      setMarketSubmitting(false);
    }
  };

  const handleSubmitProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setMarketSubmitting(true);
    setMarketMsg(null);
    try {
      await apiClient.submitDeveloperModel({
        providerName: submitProviderName.trim(),
        modelName: submitModelName.trim(),
        website: submitWebsite.trim(),
        capabilities: [capability],
        description: submitDesc.trim(),
      });
      setSubmitProviderName('');
      setSubmitModelName('');
      setSubmitWebsite('');
      setSubmitDesc('');
      setMarketMsg({
        kind: 'ok',
        text: isFa ? 'درخواست معرفی مدل برای بررسی فنی ثبت شد.' : 'Developer model submission recorded for review.',
      });
    } catch (err) {
      setMarketMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : isFa ? 'خطا در ثبت مدل توسعه‌دهنده.' : 'Failed to submit model.',
      });
    } finally {
      setMarketSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Honest Disclaimer Header */}
      <div className="rounded-2xl border border-[#7C5CFF]/30 bg-gradient-to-r from-[#171136] via-[#121A33] to-[#0A1020] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/40 bg-[#7C5CFF]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#DDD6FE]">
                <Sparkles className="h-3 w-3 text-[#A78BFA]" />
                {isFa ? 'منوی فرعی آزمایشگاه و قابلیت‌های آینده' : 'Secondary Menu — Future Labs & Roadmap'}
              </span>
              <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                {isFa ? `پلن فعلی: ${userTier}` : `Current tier: ${userTier}`}
              </span>
            </div>
            <h2 className="text-lg font-bold text-white">
              {isFa ? 'هیچ قابلیتی حذف نشده — همه در این منوی مجزا نگهداری می‌شوند' : 'Nothing Removed — All Upcoming & In-Progress Tools Live Here'}
            </h2>
            <p className="max-w-3xl text-xs leading-6 text-[#9BA9C6]">
              {isFa
                ? 'برچسب‌ها وضعیت واقعی هر بخش را نشان می‌دهند: «در دست کدنویسی» یعنی اتصال کامل دیتابیس/API یا مدل زنده در حال تکمیل است؛ «قابلیت آینده» یعنی نیازمند زیرساخت GPU صوتی/تصویری مجزا است.'
                : 'Badges reflect true status: "In Coding" means DB persistence or live model connections are being finalized; "Future Feature" requires dedicated GPU media infrastructure.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateToWallet}
            className="shrink-0 min-h-[40px] rounded-xl bg-white/[0.08] px-4 text-xs font-medium text-white hover:bg-white/[0.12] transition-colors cursor-pointer"
          >
            {isFa ? 'مدیریت اشتراک و کیف پول' : 'Manage Plan & Wallet'}
          </button>
        </div>
      </div>

      {/* Lab Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
        {(
          [
            { id: 'creative', fa: 'شورای تحقیق و داستان‌نویسی', en: 'Creative Council', Icon: FileText, badgeFa: 'در دست کدنویسی', badgeEn: 'In Coding', badgeCls: 'text-amber-300' },
            { id: 'marketplace', fa: 'مارکت‌پلیس مدل‌های ایرانی و جهانی', en: 'AI Marketplace', Icon: Globe, badgeFa: 'در دست کدنویسی', badgeEn: 'In Coding', badgeCls: 'text-amber-300' },
            { id: 'video', fa: 'ترجمه و زیرنویس ویدیو', en: 'Video Subtitles', Icon: Subtitles, badgeFa: 'قابلیت آینده', badgeEn: 'Future', badgeCls: 'text-purple-300' },
            { id: 'music', fa: 'استودیوی موسیقی و جداسازی وکال', en: 'Music Studio', Icon: Music, badgeFa: 'قابلیت آینده', badgeEn: 'Future', badgeCls: 'text-purple-300' },
          ] as const
        ).map(({ id, fa, en, Icon, badgeFa, badgeEn, badgeCls }) => {
          const active = activeLabTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveLabTab(id)}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-all cursor-pointer ${
                active
                  ? 'bg-[#7C5CFF] text-white shadow-md shadow-[#7C5CFF]/25'
                  : 'bg-[#0D1426] text-[#9BA9C6] border border-white/[0.06] hover:bg-white/[0.04]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{isFa ? fa : en}</span>
              <span className={`text-[10px] font-medium ${active ? 'text-white/90' : badgeCls}`}>
                ({isFa ? badgeFa : badgeEn})
              </span>
            </button>
          );
        })}
      </div>

      {/* 1. VIDEO TRANSLATION STUDIO */}
      {activeLabTab === 'video' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full border border-purple-500/30 bg-purple-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-purple-200">
                  {isFa ? 'قابلیت آینده · نیازمند FFmpeg/Whisper' : 'Future Feature · Needs FFmpeg/Whisper'}
                </span>
                <span className="text-[11px] text-[#9BA9C6]">
                  {videoOverview?.quotas
                    ? `${videoOverview.quotas.remainingMinutes ?? 0}/${videoOverview.quotas.maxMonthlyMinutes ?? 0} min`
                    : 'PLUS 120m · PRO 300m'}
                </span>
              </div>
              <h3 className="text-base font-bold text-white">
                {isFa ? 'ثبت ویدیو برای ترجمه و زیرنویس دوزبانه' : 'Video Translation & Subtitle Job'}
              </h3>
              <p className="text-xs leading-5 text-[#9BA9C6]">
                {isFa
                  ? 'در حال حاضر منطق سهمیه ماهانه، تولید و ویرایش SRT/VTT و اتصال متنی به درگاه آماده است؛ پردازش خودکار فایل‌های صوتی و تصویری آپلودی در نقشه راه آینده تکمیل می‌شود.'
                  : 'Monthly quota accounting, SRT/VTT export, and subtitle editing are ready; full uploaded media transcription runs in a future GPU pipeline.'}
              </p>

              <form onSubmit={handleCreateVideoJob} className="space-y-3 pt-2">
                <div>
                  <label className="text-xs text-[#CBD5E1]">{isFa ? 'عنوان رسانه یا ویدیو:' : 'Media Title:'}</label>
                  <input
                    type="text"
                    required
                    value={videoTitle}
                    onChange={(e) => setVideoTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-[#CBD5E1]">{isFa ? 'مدت زمان (دقیقه):' : 'Duration (min):'}</label>
                    <input
                      type="number"
                      min="1"
                      max="180"
                      value={videoDuration}
                      onChange={(e) => setVideoDuration(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#CBD5E1]">{isFa ? 'جهت ترجمه:' : 'Direction:'}</label>
                    <select
                      value={videoDirection}
                      onChange={(e) => setVideoDirection(e.target.value as 'FA_TO_EN' | 'EN_TO_FA' | 'AUTO_DETECT')}
                      className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                    >
                      <option value="FA_TO_EN">{isFa ? 'فارسی به انگلیسی' : 'Persian to English'}</option>
                      <option value="EN_TO_FA">{isFa ? 'انگلیسی به فارسی' : 'English to Persian'}</option>
                      <option value="AUTO_DETECT">{isFa ? 'تشخیص خودکار زبان' : 'Auto Detect'}</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-xs text-[#CBD5E1]">{isFa ? 'نمونه دیالوگ / متن ورودی:' : 'Sample Input Text:'}</label>
                  <textarea
                    rows={3}
                    value={sourceText}
                    onChange={(e) => setSourceText(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                  />
                </div>
                {videoMsg && (
                  <div className={`p-3 rounded-xl text-xs leading-5 ${videoMsg.kind === 'ok' ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30' : 'bg-red-500/15 text-red-200 border border-red-500/30'}`}>
                    {videoMsg.text}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={videoSubmitting}
                  className="w-full min-h-[42px] rounded-xl bg-[#7C5CFF] text-xs font-semibold text-white hover:bg-[#6D4CEB] disabled:opacity-50 cursor-pointer"
                >
                  {videoSubmitting ? (isFa ? 'در حال پردازش...' : 'Processing...') : (isFa ? 'تولید زیرنویس آزمایشی' : 'Create Translation Job')}
                </button>
              </form>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-white">
                  {isFa ? 'ویرایشگر زیرنویس و خروجی SRT / VTT' : 'Subtitle Editor & SRT / VTT Export'}
                </h4>
                {videoJob && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => downloadTextFile(`${videoJob.id}.srt`, videoJob.srtContent, 'text/plain;charset=utf-8')}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/[0.08] px-2.5 py-1.5 text-[11px] text-white hover:bg-white/[0.14] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>SRT</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadTextFile(`${videoJob.id}.vtt`, videoJob.vttContent, 'text/vtt;charset=utf-8')}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/[0.08] px-2.5 py-1.5 text-[11px] text-white hover:bg-white/[0.14] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>VTT</span>
                    </button>
                  </div>
                )}
              </div>

              {videoJob ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-[#070B14] p-3 text-xs space-y-2 border border-white/[0.06]">
                    <div className="flex justify-between text-[#8A99BA]">
                      <span>{isFa ? 'شناسه:' : 'ID:'} <strong className="text-white font-mono">{videoJob.id}</strong></span>
                      <span className="text-amber-300 font-semibold">{videoJob.status}</span>
                    </div>
                    <label className="block text-[11px] text-[#CBD5E1]">
                      {isFa ? 'ویرایش ترجمه خط اول:' : 'Edit Segment 1 Translation:'}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={editedSubtitle}
                        onChange={(e) => setEditedSubtitle(e.target.value)}
                        className="flex-1 rounded-lg border border-white/[0.1] bg-[#0D1426] px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveSubtitleEdit()}
                        disabled={videoSubmitting}
                        className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-50"
                      >
                        {isFa ? 'ذخیره' : 'Save'}
                      </button>
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#CBD5E1] mb-1">SRT:</p>
                    <pre className="rounded-xl bg-black/60 p-3 text-xs font-mono text-emerald-400 overflow-x-auto whitespace-pre-wrap">
                      {videoJob.srtContent}
                    </pre>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#CBD5E1] mb-1">WebVTT:</p>
                    <pre className="rounded-xl bg-black/60 p-3 text-xs font-mono text-blue-400 overflow-x-auto whitespace-pre-wrap">
                      {videoJob.vttContent}
                    </pre>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-white/[0.1] p-8 text-center space-y-2">
                  <Subtitles className="mx-auto h-8 w-8 text-[#7C5CFF]" />
                  <p className="text-xs text-[#8A99BA]">
                    {videoJobs.length > 0
                      ? isFa ? `${videoJobs.length} کار قبلی موجود است. برای شروع یا ساخت جدید، فرم را ارسال کنید.` : `${videoJobs.length} existing job(s) found.`
                      : isFa ? 'برای تولید و دانلود زیرنویس SRT/VTT، فرم را ارسال کنید.' : 'Submit the form to generate and download SRT/VTT subtitles.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. MUSIC STUDIO */}
      {activeLabTab === 'music' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-3">
              <span className="inline-block rounded-full border border-purple-500/30 bg-purple-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-purple-200">
                {isFa ? 'قابلیت آینده · نیازمند GPU صوتی (PRO)' : 'Future Feature · Needs Audio GPU (PRO)'}
              </span>
              <h3 className="text-base font-bold text-white">
                {isFa ? 'استودیوی ساخت موسیقی (پیش‌نمایش نقشه راه)' : 'Music Studio (Roadmap Preview)'}
              </h3>
              <form onSubmit={handleCreateMusicJob} className="space-y-3 pt-1">
                <div>
                  <label className="text-xs text-[#CBD5E1]">{isFa ? 'نام قطعه:' : 'Track Title:'}</label>
                  <input
                    type="text"
                    required
                    value={musicTitle}
                    onChange={(e) => setMusicTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-[#CBD5E1]">{isFa ? 'سبک:' : 'Genre:'}</label>
                    <select
                      value={musicGenre}
                      onChange={(e) => setMusicGenre(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                    >
                      <option value="ambient">Ambient</option>
                      <option value="cinematic">Cinematic</option>
                      <option value="lofi">Lo-Fi Beat</option>
                      <option value="traditional_iranian">Traditional Persian</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-[#CBD5E1]">{isFa ? 'حال‌وهوا:' : 'Mood:'}</label>
                    <select
                      value={musicMood}
                      onChange={(e) => setMusicMood(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                    >
                      <option value="calm">{isFa ? 'آرام' : 'Calm'}</option>
                      <option value="epic">{isFa ? 'حماسی' : 'Epic'}</option>
                      <option value="energetic">{isFa ? 'پرانرژی' : 'Energetic'}</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-[#CBD5E1]">BPM:</label>
                    <input
                      type="number"
                      min="60"
                      max="180"
                      value={musicBpm}
                      onChange={(e) => setMusicBpm(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#CBD5E1]">{isFa ? 'شعر / ترانه (اختیاری):' : 'Lyrics (optional):'}</label>
                    <input
                      type="text"
                      value={musicLyrics}
                      onChange={(e) => setMusicLyrics(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                    />
                  </div>
                </div>
                {musicMsg && (
                  <div className={`p-3 rounded-xl text-xs leading-5 ${musicMsg.kind === 'ok' ? 'bg-amber-500/15 text-amber-100 border border-amber-500/30' : 'bg-red-500/15 text-red-200 border border-red-500/30'}`}>
                    {musicMsg.text}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={musicSubmitting}
                  className="w-full min-h-[42px] rounded-xl bg-[#7C5CFF] text-xs font-semibold text-white hover:bg-[#6D4CEB] disabled:opacity-50 cursor-pointer"
                >
                  {musicSubmitting ? (isFa ? 'در حال ثبت...' : 'Submitting...') : (isFa ? 'ثبت سفارش تولید موسیقی' : 'Queue Music Job')}
                </button>
              </form>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Mic className="h-4 w-4 text-[#A78BFA]" />
                <h4 className="text-sm font-semibold text-white">
                  {isFa ? 'جداسازی وکال و بی‌کلام (PLUS / PRO — قابلیت آینده)' : 'Vocal Separation (PLUS / PRO — Future)'}
                </h4>
              </div>
              <form onSubmit={handleVocalSeparation} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  required
                  value={vocalTitle}
                  onChange={(e) => setVocalTitle(e.target.value)}
                  placeholder={isFa ? 'عنوان فایل صوتی...' : 'Audio track title...'}
                  className="flex-1 rounded-xl border border-white/[0.1] bg-[#070B14] px-3 py-2.5 text-xs text-white"
                />
                <select
                  value={vocalMode}
                  onChange={(e) => setVocalMode(e.target.value as 'VOCAL_REMOVAL' | 'INSTRUMENTAL_EXTRACTION')}
                  className="rounded-xl border border-white/[0.1] bg-[#070B14] px-3 py-2.5 text-xs text-white"
                >
                  <option value="VOCAL_REMOVAL">{isFa ? 'حذف صدای خواننده' : 'Remove Vocals'}</option>
                  <option value="INSTRUMENTAL_EXTRACTION">{isFa ? 'استخراج بی‌کلام' : 'Extract Instrumental'}</option>
                </select>
                <button
                  type="submit"
                  disabled={musicSubmitting}
                  className="rounded-xl bg-white/[0.08] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.14] cursor-pointer disabled:opacity-50"
                >
                  {isFa ? 'ثبت' : 'Queue'}
                </button>
              </form>

              {musicJob && (
                <div className="rounded-xl bg-[#070B14] p-3.5 text-xs space-y-1.5 border border-amber-500/20">
                  <div className="flex justify-between">
                    <span className="font-semibold text-white">{musicJob.projectTitle}</span>
                    <span className="text-amber-300">{isFa ? 'در انتظار موتور صوتی GPU' : 'Awaiting GPU audio engine'}</span>
                  </div>
                  <p className="text-[#9BA9C6]">{musicJob.genre} · {musicJob.mood} · {musicJob.tempoBpm} BPM</p>
                </div>
              )}

              {vocalResult && (
                <div className="rounded-xl bg-[#070B14] p-3.5 text-xs space-y-1 border border-white/[0.08]">
                  <p className="font-semibold text-white">{vocalResult.audioTitle}</p>
                  <p className="text-[#9BA9C6]">{vocalResult.separationMode} · {isFa ? 'صف پیش‌نمایش' : 'Preview queue'}</p>
                </div>
              )}

              {!musicJob && !vocalResult && (
                <div className="rounded-xl border border-dashed border-white/[0.1] p-6 text-center space-y-2">
                  <Music className="mx-auto h-7 w-7 text-[#A78BFA]" />
                  <p className="text-xs leading-5 text-[#8A99BA]">
                    {isFa
                      ? 'هیچ لینک صوتی جعلی تولید نمی‌شود؛ این بخش تا زمان اتصال موتور واقعی سنتز صوت و تفکیک صدا در وضعیت «قابلیت آینده» قرار دارد.'
                      : 'No fake audio links are shown; actual synthesis runs once dedicated GPU audio providers are connected.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. CREATIVE COUNCIL */}
      {activeLabTab === 'creative' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white">
                {isFa ? 'شورای پژوهش، نویسندگی و داستان‌نویسی (Gemini + Claude + ChatGPT)' : 'Creative & Research Council'}
              </h3>
              <span className="rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                {isFa ? 'در دست کدنویسی · متصل به درگاه در صورت فعال‌بودن کلید' : 'In Coding · Connects to Live Gateway When Configured'}
              </span>
            </div>

            <form onSubmit={handleCreateCreativeProject} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs text-[#CBD5E1]">{isFa ? 'عنوان پروژه:' : 'Project Title:'}</label>
                <input
                  type="text"
                  required
                  value={creativeTitle}
                  onChange={(e) => setCreativeTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-xs text-[#CBD5E1]">{isFa ? 'قالب محتوایی:' : 'Domain:'}</label>
                <select
                  value={creativeDomain}
                  onChange={(e) => setCreativeDomain(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                >
                  <option value="screenplay">{isFa ? 'فیلمنامه و سناریو' : 'Screenplay'}</option>
                  <option value="short_story">{isFa ? 'داستان کوتاه و رمان' : 'Short Story / Fiction'}</option>
                  <option value="technical_report">{isFa ? 'گزارش پژوهشی' : 'Research Report'}</option>
                  <option value="podcast_script">{isFa ? 'متن پادکست' : 'Podcast Script'}</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs text-[#CBD5E1]">{isFa ? 'خلاصه ایده:' : 'Brief:'}</label>
                <textarea
                  rows={2}
                  required
                  value={creativeBrief}
                  onChange={(e) => setCreativeBrief(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                />
              </div>
              {creativeMsg && (
                <div className={`sm:col-span-2 p-3 rounded-xl text-xs ${creativeMsg.kind === 'ok' ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30' : 'bg-red-500/15 text-red-200 border border-red-500/30'}`}>
                  {creativeMsg.text}
                </div>
              )}
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={creativeSubmitting}
                  className="min-h-[42px] rounded-xl bg-[#7C5CFF] px-6 text-xs font-semibold text-white hover:bg-[#6D4CEB] disabled:opacity-50 cursor-pointer"
                >
                  {creativeSubmitting ? (isFa ? 'در حال ایجاد...' : 'Creating...') : (isFa ? 'ایجاد پروژه شورا' : 'Create Council Project')}
                </button>
              </div>
            </form>

            {creativeProject && (
              <div className="space-y-4 border-t border-white/[0.08] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <strong className="text-white">{creativeProject.projectTitle}</strong>
                  <span className="font-mono text-[#9BA9C6]">{creativeProject.id}</span>
                </div>
                <form onSubmit={handleProduceCreative} className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={creativeRole}
                    onChange={(e) => setCreativeRole(e.target.value as 'gemini' | 'claude' | 'chatgpt')}
                    className="rounded-xl border border-white/[0.1] bg-[#070B14] px-3 py-2.5 text-xs text-white"
                  >
                    <option value="gemini">{isFa ? 'جمینای (پژوهش)' : 'Gemini (Research)'}</option>
                    <option value="claude">{isFa ? 'کلود (نگارش)' : 'Claude (Writing)'}</option>
                    <option value="chatgpt">{isFa ? 'چت‌جی‌پی‌تی (ویراستاری - PRO)' : 'ChatGPT (Edit - PRO)'}</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={creativeInstruction}
                    onChange={(e) => setCreativeInstruction(e.target.value)}
                    placeholder={isFa ? 'دستور خود را بنویسید...' : 'Enter instruction...'}
                    className="flex-1 rounded-xl border border-white/[0.1] bg-[#070B14] px-3 py-2.5 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={creativeSubmitting}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{isFa ? 'ارسال' : 'Run'}</span>
                  </button>
                </form>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {(creativeProject.messages ?? []).map((m: Record<string, any>) => (
                    <div key={m.id} className="rounded-xl border border-white/[0.06] bg-[#070B14] p-3 text-xs space-y-1">
                      <span className="font-semibold text-[#A78BFA] uppercase">{m.roleCode}</span>
                      <p className="whitespace-pre-wrap leading-6 text-[#DCE6FA]">{m.content}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. AI MARKETPLACE */}
      {activeLabTab === 'marketplace' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white">
                {isFa ? 'مسیریابی هوشمند بین مدل‌های ایرانی و جهانی' : 'Domestic & Global Capability Router'}
              </h3>
              <span className="rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                {isFa ? 'در دست کدنویسی' : 'In Coding'}
              </span>
            </div>

            <form onSubmit={handleRouteTask} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={capability}
                  onChange={(e) => setCapability(e.target.value)}
                  className="rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                >
                  <option value="chat">{isFa ? 'گفتگو و متن' : 'Chat / Text'}</option>
                  <option value="code">{isFa ? 'کدنویسی' : 'Coding'}</option>
                  <option value="reasoning">{isFa ? 'استدلال' : 'Reasoning'}</option>
                  <option value="vision">{isFa ? 'بینایی ماشین' : 'Vision'}</option>
                  <option value="audio">{isFa ? 'صوت و گفتار' : 'Audio / Speech'}</option>
                  <option value="persian">{isFa ? 'تخصصی فارسی' : 'Persian NLP'}</option>
                </select>
                <select
                  value={preferredOrigin}
                  onChange={(e) => setPreferredOrigin(e.target.value as 'DOMESTIC' | 'GLOBAL' | 'ANY')}
                  className="rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                >
                  <option value="ANY">{isFa ? 'هر مبدایی' : 'Any Origin'}</option>
                  <option value="DOMESTIC">{isFa ? 'مدل‌های ایرانی' : 'Iranian Domestic'}</option>
                  <option value="GLOBAL">{isFa ? 'مدل‌های جهانی' : 'Global'}</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={marketSubmitting}
                className="w-full min-h-[42px] rounded-xl bg-[#7C5CFF] px-5 text-xs font-semibold text-white hover:bg-[#6D4CEB] disabled:opacity-50 cursor-pointer"
              >
                {marketSubmitting ? (isFa ? 'در حال مسیریابی...' : 'Routing...') : (isFa ? 'یافتن بهترین مدل پیشنهادی' : 'Find Best Model')}
              </button>
            </form>

            {marketResult && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-1.5 text-xs">
                <p className="font-semibold text-emerald-300">
                  {marketResult.selected?.nameFa ?? marketResult.selected?.nameEn ?? marketResult.selected?.id ?? 'Matched'}
                </p>
                <p className="text-[#DCE6FA]">
                  {marketResult.reasonFa ?? marketResult.reasonEn ?? marketResult.selected?.providerName ?? ''}
                </p>
              </div>
            )}

            {marketplaceOverview?.models && (
              <div className="text-[11px] text-[#8A99BA]">
                {isFa
                  ? `تعداد مدل‌های ثبت‌شده در کاتالوگ آزمایشی: ${marketplaceOverview.models.length}`
                  : `Models registered in prototype catalog: ${marketplaceOverview.models.length}`}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-4">
            <h3 className="text-base font-bold text-white">
              {isFa ? 'معرفی مدل یا API جدید توسط پژوهشگران ایرانی' : 'Submit Iranian / Open Model'}
            </h3>
            <form onSubmit={handleSubmitProvider} className="space-y-2.5">
              <input
                type="text"
                required
                value={submitProviderName}
                onChange={(e) => setSubmitProviderName(e.target.value)}
                placeholder={isFa ? 'نام تیم یا شرکت ارائه‌دهنده' : 'Provider / Team Name'}
                className="w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
              />
              <input
                type="text"
                required
                value={submitModelName}
                onChange={(e) => setSubmitModelName(e.target.value)}
                placeholder={isFa ? 'نام مدل یا سرویس' : 'Model Name'}
                className="w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
              />
              <input
                type="url"
                required
                value={submitWebsite}
                onChange={(e) => setSubmitWebsite(e.target.value)}
                placeholder="https://example.ir"
                className="w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white bidi-ltr"
              />
              <textarea
                rows={2}
                required
                value={submitDesc}
                onChange={(e) => setSubmitDesc(e.target.value)}
                placeholder={isFa ? 'توضیح کوتاه درباره قابلیت‌ها و بنچمارک...' : 'Short description of capabilities...'}
                className="w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
              />
              {marketMsg && (
                <div className={`p-3 rounded-xl text-xs ${marketMsg.kind === 'ok' ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30' : 'bg-red-500/15 text-red-200 border border-red-500/30'}`}>
                  {marketMsg.text}
                </div>
              )}
              <button
                type="submit"
                disabled={marketSubmitting}
                className="w-full min-h-[40px] rounded-xl bg-white/[0.08] text-xs font-semibold text-white hover:bg-white/[0.14] cursor-pointer disabled:opacity-50"
              >
                {isFa ? 'ارسال برای ارزیابی' : 'Submit for Review'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
