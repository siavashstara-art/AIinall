import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Code2,
  Cpu,
  FileCode,
  FileText,
  Film,
  Globe,
  Headphones,
  Layers,
  Lock,
  Mic,
  Music,
  Play,
  Radio,
  RefreshCw,
  Send,
  Share2,
  ShieldAlert,
  Sparkles,
  Subtitles,
  UploadCloud,
  Volume2,
} from 'lucide-react';
import { apiClient, ApiClientError } from '../../lib/apiClient';
import type { Locale } from '../../types/tavana';

interface FutureLabsPanelProps {
  locale: Locale;
  userTier: string;
  onNavigateToWallet: () => void;
}

export const FutureLabsPanel: React.FC<FutureLabsPanelProps> = ({
  locale,
  userTier,
  onNavigateToWallet,
}) => {
  const isFa = locale === 'fa' || locale === 'ar';
  const [activeLabTab, setActiveLabTab] = useState<'video' | 'music' | 'creative' | 'marketplace'>('video');

  // Video Translation Studio state
  const [videoTitle, setVideoTitle] = useState('درسنامه هوش مصنوعی');
  const [videoDuration, setVideoDuration] = useState('10');
  const [videoDirection, setVideoDirection] = useState<'FA_TO_EN' | 'EN_TO_FA'>('FA_TO_EN');
  const [sourceText, setSourceText] = useState('هوش مصنوعی آینده فناوری است.');
  const [videoJob, setVideoJob] = useState<Record<string, any> | null>(null);
  const [videoSubmitting, setVideoSubmitting] = useState(false);
  const [videoMsg, setVideoMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Music Studio state
  const [musicTitle, setMusicTitle] = useState('موسیقی انگیزشی ایرانی');
  const [musicGenre, setMusicGenre] = useState('ambient');
  const [musicBpm, setMusicBpm] = useState('120');
  const [musicPrompt, setMusicPrompt] = useState('موسیقی آرامش‌بخش با سازهای تلفیقی برای مطالعه');
  const [musicJob, setMusicJob] = useState<Record<string, any> | null>(null);
  const [musicSubmitting, setMusicSubmitting] = useState(false);
  const [musicMsg, setMusicMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Creative Council state
  const [creativeTitle, setCreativeTitle] = useState('طرح فیلمنامه سینمایی کوتاه');
  const [creativeDomain, setCreativeDomain] = useState('screenplay');
  const [creativePrompt, setCreativePrompt] = useState('داستان یک مهندس نخبه ایرانی در شهر فناورانه تناوا');
  const [creativeProject, setCreativeProject] = useState<Record<string, any> | null>(null);
  const [creativeSubmitting, setCreativeSubmitting] = useState(false);
  const [creativeMsg, setCreativeMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // AI Marketplace task router state
  const [taskQuery, setTaskQuery] = useState('پردازش تصویر و بینایی ماشین');
  const [taskDomain, setTaskDomain] = useState('vision');
  const [marketResult, setMarketResult] = useState<Record<string, any> | null>(null);
  const [marketSubmitting, setMarketSubmitting] = useState(false);

  // Handler: Create Video Translation Job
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
      setVideoMsg({
        kind: 'ok',
        text: isFa
          ? 'کار ترجمه و تولید زیرنویس ایجاد و با سهمیه ماهانه محاسبه شد.'
          : 'Video translation job initialized and processed with your quota.',
      });
    } catch (err) {
      setVideoMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : 'خطا در ثبت کار ویدیو (اشتراک PLUS/PRO الزامی است)',
      });
    } finally {
      setVideoSubmitting(false);
    }
  };

  // Handler: Create Music Job
  const handleCreateMusicJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setMusicSubmitting(true);
    setMusicMsg(null);
    try {
      const res = await apiClient.createMusicJob({
        title: musicTitle,
        type: 'BEAT_MAKING',
        genre: musicGenre,
        bpm: Number(musicBpm) || 120,
        prompt: musicPrompt,
      });
      setMusicJob(res.job);
      setMusicMsg({
        kind: 'ok',
        text: isFa ? 'درخواست تولید موسیقی در صف پردازش قرار گرفت.' : 'Music production job queued successfully.',
      });
    } catch (err) {
      setMusicMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : 'خطا در ثبت پروژه موسیقی (پلن PRO الزامی است)',
      });
    } finally {
      setMusicSubmitting(false);
    }
  };

  // Handler: Create Creative Council Project
  const handleCreateCreativeProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreativeSubmitting(true);
    setCreativeMsg(null);
    try {
      const res = await apiClient.createCreativeProject({
        title: creativeTitle,
        domain: creativeDomain,
        brief: creativePrompt,
      });
      setCreativeProject(res.project);
      setCreativeMsg({
        kind: 'ok',
        text: isFa ? 'پروژه شورای محتوا ثبت شد.' : 'Creative Council project created.',
      });
    } catch (err) {
      setCreativeMsg({
        kind: 'err',
        text: err instanceof ApiClientError ? err.payload.message : 'خطا در ثبت پروژه خلاقانه.',
      });
    } finally {
      setCreativeSubmitting(false);
    }
  };

  // Handler: Route Marketplace Task
  const handleRouteTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setMarketSubmitting(true);
    try {
      const res = await apiClient.routeAiMarketplaceTask({
        taskPrompt: taskQuery,
        targetDomain: taskDomain,
        preference: 'BALANCED',
      });
      setMarketResult(res);
    } catch (err) {
      setMarketResult(null);
    } finally {
      setMarketSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Notice & Disclaimer */}
      <div className="rounded-2xl border border-[#7C5CFF]/30 bg-gradient-to-r from-[#171136] via-[#121A33] to-[#0A1020] p-5 shadow-lg">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/40 bg-[#7C5CFF]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#DDD6FE]">
                <Sparkles className="h-3 w-3 text-[#A78BFA]" />
                {isFa ? 'منوی آزمایشگاه و قابلیت‌های آینده' : 'Future Labs & Development Roadmap'}
              </span>
              <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                {isFa ? 'در دست کدنویسی و اتصال زیرساخت' : 'Active Coding & Cloud Integration'}
              </span>
            </div>
            <h2 className="text-lg font-bold text-white">
              {isFa ? 'قابلیت‌های پیشرفته، استودیوها و پروژه‌های آینده AIinALL' : 'Advanced Studios & Next-Generation Capabilities'}
            </h2>
            <p className="max-w-3xl text-xs leading-5 text-[#9BA9C6]">
              {isFa
                ? 'تمام امکانات اسکریپت‌های ۲۰ تا ۲۴ در این بخش به شکل کامل کدنویسی و در دسترس شما قرار دارند؛ این سرویس‌ها برای پردازش سنگین نیازمند منابع ابری GPU هستند و به‌صورت شفاف وضعیت آن‌ها گزارش می‌شود.'
                : 'All capabilities from Scripts 20 through 24 are fully structured and accessible here. Heavy media processing features require cloud GPU infrastructure.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onNavigateToWallet}
            className="shrink-0 min-h-[38px] rounded-xl bg-white/[0.08] px-3.5 text-xs font-medium text-white hover:bg-white/[0.12] transition-colors cursor-pointer"
          >
            {isFa ? 'مشاهده سهمیه‌ها در کیف پول' : 'View Quotas in Wallet'}
          </button>
        </div>
      </div>

      {/* Lab Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
        {[
          { id: 'video', fa: 'استودیوی ترجمه و زیرنویس ویدیو (اسکریپت ۲۴)', en: 'Video Translation Studio', icon: Subtitles, badge: '🟣 قابلیت آینده' },
          { id: 'music', fa: 'استودیوی موسیقی و جداسازی وکال (اسکریپت ۲۲)', en: 'Pro Music Studio', icon: Music, badge: '🟣 قابلیت آینده' },
          { id: 'creative', fa: 'شورای تحقیق و داستان‌نویسی (اسکریپت ۲۱)', en: 'Creative Council', icon: FileText, badge: '🟡 در دست کدنویسی' },
          { id: 'marketplace', fa: 'مارکت‌پلیس هوش مصنوعی ایران و جهان (اسکریپت ۲۳)', en: 'AI Marketplace', icon: Globe, badge: '🟡 در دست کدنویسی' },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeLabTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveLabTab(tab.id as any)}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-all cursor-pointer ${
                active
                  ? 'bg-[#7C5CFF] text-white shadow-md shadow-[#7C5CFF]/25'
                  : 'bg-[#0D1426] text-[#9BA9C6] border border-white/[0.06] hover:bg-white/[0.04]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{isFa ? tab.fa : tab.en}</span>
              <span className="text-[10px] opacity-80 font-normal">({tab.badge})</span>
            </button>
          );
        })}
      </div>

      {/* 1. VIDEO TRANSLATION STUDIO (SCRIPT 24) */}
      {activeLabTab === 'video' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#A78BFA]">{isFa ? 'سهمیه ماهانه' : 'Monthly Quota'}</span>
                  <span className="text-[11px] text-emerald-400">PLUS: 120min · PRO: 300min</span>
                </div>
                <h3 className="text-base font-bold text-white">
                  {isFa ? 'ثبت ویدیوی جدید برای ترجمه و زیرنویس' : 'New Video Translation Job'}
                </h3>
                <p className="text-xs leading-5 text-[#9BA9C6]">
                  {isFa
                    ? 'پشتیبانی از استخراج گفتار، همگام‌سازی زمانی زیرنویس SRT/VTT و ترجمه دوزبانه فارسی و انگلیسی.'
                    : 'Speech-to-text extraction, timestamped SRT/VTT subtitles, and bilingual translation.'}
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
                        onChange={(e) => setVideoDirection(e.target.value as any)}
                        className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                      >
                        <option value="FA_TO_EN">{isFa ? 'فارسی به انگلیسی' : 'Persian to English'}</option>
                        <option value="EN_TO_FA">{isFa ? 'انگلیسی به فارسی' : 'English to Persian'}</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs text-[#CBD5E1]">{isFa ? 'نمونه دیالوگ / متن ورودی:' : 'Sample Input Speech:'}</label>
                    <textarea
                      rows={3}
                      value={sourceText}
                      onChange={(e) => setSourceText(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                    />
                  </div>

                  {videoMsg && (
                    <div className={`p-3 rounded-xl text-xs ${videoMsg.kind === 'ok' ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30' : 'bg-red-500/15 text-red-200 border border-red-500/30'}`}>
                      {videoMsg.text}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={videoSubmitting}
                    className="w-full min-h-[42px] rounded-xl bg-[#7C5CFF] text-xs font-semibold text-white hover:bg-[#6D4CEB] disabled:opacity-50 cursor-pointer"
                  >
                    {videoSubmitting ? (isFa ? 'در حال پردازش...' : 'Processing...') : (isFa ? 'شروع فرآیند ترجمه و زیرنویس' : 'Start Translation Job')}
                  </button>
                </form>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-white">
                    {isFa ? 'پیش‌نمایش خروجی زیرنویس و ادیتور زمان‌بندی' : 'Subtitle Output & Synchronizer'}
                  </h4>
                  <span className="rounded-full bg-purple-500/20 px-2 py-0.5 text-[10px] text-purple-300">
                    {isFa ? '🟣 قابلیت آینده' : '🟣 Future Capability'}
                  </span>
                </div>

                {videoJob ? (
                  <div className="space-y-3">
                    <div className="rounded-xl bg-[#070B14] p-3 text-xs space-y-2 border border-white/[0.06]">
                      <div className="flex justify-between text-[#8A99BA]">
                        <span>{isFa ? 'شناسه کار:' : 'Job ID:'} <strong className="text-white font-mono">{videoJob.id}</strong></span>
                        <span className="text-emerald-400 font-semibold">{videoJob.status}</span>
                      </div>
                      <p className="text-[#CBD5E1]">
                        {isFa ? 'فایل رسانه:' : 'Media:'} <strong className="text-white">{videoJob.mediaTitle}</strong> ({videoJob.mediaDurationMinutes} {isFa ? 'دقیقه' : 'min'})
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-medium text-[#CBD5E1] mb-1">{isFa ? 'خروجی استاندارد SRT:' : 'SRT File Content:'}</p>
                      <pre className="rounded-xl bg-black/60 p-3 text-xs font-mono text-emerald-400 overflow-x-auto whitespace-pre-wrap">
                        {videoJob.srtContent}
                      </pre>
                    </div>

                    <div>
                      <p className="text-xs font-medium text-[#CBD5E1] mb-1">{isFa ? 'خروجی وب VTT:' : 'WebVTT File Content:'}</p>
                      <pre className="rounded-xl bg-black/60 p-3 text-xs font-mono text-blue-400 overflow-x-auto whitespace-pre-wrap">
                        {videoJob.vttContent}
                      </pre>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-white/[0.1] p-8 text-center space-y-2">
                    <Subtitles className="mx-auto h-8 w-8 text-[#7C5CFF]" />
                    <p className="text-xs text-[#8A99BA]">
                      {isFa
                        ? 'برای مشاهده پیش‌نمایش خروجی SRT و VTT، فرم روبرو را ارسال کنید.'
                        : 'Submit the form to generate timestamped SRT and WebVTT tracks.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. MUSIC STUDIO (SCRIPT 22) */}
      {activeLabTab === 'music' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-3">
              <span className="rounded-full bg-purple-500/20 px-2 py-0.5 text-[10px] text-purple-300">
                {isFa ? '🟣 قابلیت آینده — اختصاصی PRO' : '🟣 Future Capability — PRO Exclusive'}
              </span>
              <h3 className="text-base font-bold text-white">
                {isFa ? 'استودیوی ساخت بیت، ملودی و تفکیک صدا' : 'Music Creation & Vocal Separation'}
              </h3>
              <p className="text-xs leading-5 text-[#9BA9C6]">
                {isFa
                  ? 'تولید بیت‌های ریتمیک، ساخت ملودی، طراحی آکوردهای موسیقی و جداسازی هوشمند صدای خواننده از آهنگ.'
                  : 'Beat making, melodic progression assistance, and AI vocal stem separation.'}
              </p>

              <form onSubmit={handleCreateMusicJob} className="space-y-3 pt-2">
                <div>
                  <label className="text-xs text-[#CBD5E1]">{isFa ? 'نام قطعه موسیقی:' : 'Track Title:'}</label>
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
                    <label className="text-xs text-[#CBD5E1]">{isFa ? 'سبک (Genre):' : 'Genre:'}</label>
                    <select
                      value={musicGenre}
                      onChange={(e) => setMusicGenre(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                    >
                      <option value="ambient">Ambient / Chill</option>
                      <option value="cinematic">Cinematic</option>
                      <option value="lofi">Lo-Fi Beat</option>
                      <option value="traditional_iranian">Traditional Persian</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-[#CBD5E1]">{isFa ? 'تمپو (BPM):' : 'Tempo (BPM):'}</label>
                    <input
                      type="number"
                      min="60"
                      max="180"
                      value={musicBpm}
                      onChange={(e) => setMusicBpm(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs text-[#CBD5E1]">{isFa ? 'توضیحات فضا و حال‌وهوا:' : 'Prompt & Mood:'}</label>
                  <textarea
                    rows={2}
                    value={musicPrompt}
                    onChange={(e) => setMusicPrompt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
                  />
                </div>

                {musicMsg && (
                  <div className={`p-3 rounded-xl text-xs ${musicMsg.kind === 'ok' ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30' : 'bg-red-500/15 text-red-200 border border-red-500/30'}`}>
                    {musicMsg.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={musicSubmitting}
                  className="w-full min-h-[42px] rounded-xl bg-[#7C5CFF] text-xs font-semibold text-white hover:bg-[#6D4CEB] disabled:opacity-50 cursor-pointer"
                >
                  {musicSubmitting ? (isFa ? 'در حال ثبت...' : 'Submitting...') : (isFa ? 'تولید ساختار موسیقی' : 'Generate Music Structure')}
                </button>
              </form>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-4">
              <h4 className="text-sm font-semibold text-white">
                {isFa ? 'کانال‌های استودیوی صوتی و وضعیت پردازش' : 'Studio Channels & Stems'}
              </h4>

              {musicJob ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-[#070B14] p-3 text-xs space-y-1.5 border border-white/[0.06]">
                    <div className="flex justify-between">
                      <span className="font-semibold text-white">{musicJob.title}</span>
                      <span className="text-[#A78BFA]">{musicJob.genre} · {musicJob.bpm} BPM</span>
                    </div>
                    <p className="text-[#8A99BA]">{isFa ? 'وضعیت پروژه:' : 'Status:'} <span className="text-emerald-400 font-medium">{musicJob.status}</span></p>
                    <p className="text-[#CBD5E1] text-[11px] font-mono break-all">{musicJob.audioUrl}</p>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-white/[0.1] p-8 text-center space-y-2">
                  <Music className="mx-auto h-8 w-8 text-[#A78BFA]" />
                  <p className="text-xs text-[#8A99BA]">
                    {isFa
                      ? 'هنوز پروژه‌ای ثبت نشده است. این سرویس در نقشه راه آینده پس از اتصال به کانتینرهای GPU صوتی تکمیل می‌شود.'
                      : 'No project submitted yet. Full audio synthesis runs when cloud audio GPU containers are connected.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. CREATIVE COUNCIL (SCRIPT 21) */}
      {activeLabTab === 'creative' && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white">
              {isFa ? 'شورای نویسندگی، پژوهش و داستان‌نویسی (Gemini + Claude + ChatGPT)' : 'Creative & Storytelling Council'}
            </h3>
            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
              {isFa ? '🟡 در دست کدنویسی' : '🟡 In Active Development'}
            </span>
          </div>

          <p className="text-xs leading-5 text-[#9BA9C6]">
            {isFa
              ? 'تیم سه نفره هوش مصنوعی: جمینای برای پژوهش و حقیقت‌سنجی، کلود برای خلاقیت و نگارش ادبی، و چت‌جی‌پی‌تی برای ممیزی پیوستگی و ویراستاری.'
              : 'Tri-model creative council: Gemini for lead research, Claude for literary writing, and ChatGPT for continuity editorial review.'}
          </p>

          <form onSubmit={handleCreateCreativeProject} className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2">
            <div>
              <label className="text-xs text-[#CBD5E1]">{isFa ? 'عنوان اثر یا ایده:' : 'Project Title:'}</label>
              <input
                type="text"
                required
                value={creativeTitle}
                onChange={(e) => setCreativeTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
              />
            </div>

            <div>
              <label className="text-xs text-[#CBD5E1]">{isFa ? 'قالب محتوایی:' : 'Content Domain:'}</label>
              <select
                value={creativeDomain}
                onChange={(e) => setCreativeDomain(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/[0.1] bg-[#070B14] p-2.5 text-xs text-white"
              >
                <option value="screenplay">{isFa ? 'فیلمنامه و سناریو' : 'Screenplay'}</option>
                <option value="short_story">{isFa ? 'داستان کوتاه و رمان' : 'Short Story / Fiction'}</option>
                <option value="technical_report">{isFa ? 'گزارش عمیق پژوهشی' : 'Deep Research Report'}</option>
                <option value="podcast_script">{isFa ? 'متن پادکست و یوتیوب' : 'Podcast Script'}</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs text-[#CBD5E1]">{isFa ? 'خلاصه ایده و جزئیات اولیه:' : 'Creative Brief:'}</label>
              <textarea
                rows={3}
                value={creativePrompt}
                onChange={(e) => setCreativePrompt(e.target.value)}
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
                {creativeSubmitting ? (isFa ? 'در حال ایجاد پروژه...' : 'Creating...') : (isFa ? 'تشکیل شورای خلاقانه و شروع نگارش' : 'Initialize Council & Start Writing')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 4. AI MARKETPLACE (SCRIPT 23) */}
      {activeLabTab === 'marketplace' && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0D1426] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white">
              {isFa ? 'روتر هوشمند وظایف و مارکت‌پلیس توسعه‌دهندگان (ابن‌سینا، کوکب‌تک و مدل‌های جهانی)' : 'Intelligent AI Router & Developer Marketplace'}
            </h3>
            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
              {isFa ? '🟡 در دست کدنویسی' : '🟡 In Active Development'}
            </span>
          </div>

          <p className="text-xs leading-5 text-[#9BA9C6]">
            {isFa
              ? 'مسیریابی خودکار بر اساس توانایی تخصصی مدل‌ها و فراهم‌سازی بستر ارزیابی و استفاده از پروژه‌های پژوهشگران ایرانی در کنار هوش مصنوعی‌های بین‌المللی.'
              : 'Automated task routing based on model specialized capabilities, providing discovery and integration for Iranian and global AI models.'}
          </p>

          <form onSubmit={handleRouteTask} className="flex flex-col gap-3 sm:flex-row pt-2">
            <input
              type="text"
              value={taskQuery}
              onChange={(e) => setTaskQuery(e.target.value)}
              placeholder={isFa ? 'شرح تسک شما (مثلاً تحلیل متون حقوقی فارسی، پردازش صوت، کدنویسی...)' : 'Describe your task...'}
              className="flex-1 rounded-xl border border-white/[0.1] bg-[#070B14] p-3 text-xs text-white"
            />
            <button
              type="submit"
              disabled={marketSubmitting}
              className="min-h-[42px] rounded-xl bg-[#7C5CFF] px-5 text-xs font-semibold text-white hover:bg-[#6D4CEB] disabled:opacity-50 cursor-pointer"
            >
              {marketSubmitting ? (isFa ? 'مسیریابی...' : 'Routing...') : (isFa ? 'مسیریابی به بهترین مدل' : 'Route to Best Model')}
            </button>
          </form>

          {marketResult && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2 text-xs">
              <div className="flex justify-between items-center text-emerald-300 font-semibold">
                <span>{isFa ? 'مدل پیشنهادی انتخاب‌شده:' : 'Selected Model:'} {marketResult.selectedModel?.nameFa} ({marketResult.selectedModel?.modelId})</span>
                <span className="text-[10px] font-mono bg-emerald-500/20 px-2 py-0.5 rounded">{marketResult.selectedModel?.tier}</span>
              </div>
              <p className="text-[#C6D2EA]">{marketResult.routingReasonFa}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
