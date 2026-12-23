import React, { useEffect, useState } from 'react';
import {
  Megaphone,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  DollarSign,
  Send,
  Zap,
  TrendingUp,
  Cpu,
  Server,
  Star,
  Award,
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { Button } from '../design-system/Button';
import { Surface } from '../design-system/Surface';

interface SponsorBanner {
  id: string;
  sponsorNameFa: string;
  sponsorNameEn: string;
  category: string;
  headlineFa: string;
  headlineEn: string;
  descriptionFa: string;
  descriptionEn: string;
  badgeLabelFa: string;
  badgeLabelEn: string;
  tier: 'PLATINUM_HERO' | 'GOLD_FEATURED' | 'SILVER_VENDOR';
  ctaTextFa: string;
  ctaTextEn: string;
  targetUrl: string;
  bannerGradient: string;
  verifiedSponsor: boolean;
  clicksCount: number;
  impressionsCount: number;
}

export const SponsoredAdsPanel: React.FC<{ isFa: boolean }> = ({ isFa }) => {
  const [banners, setBanners] = useState<SponsorBanner[]>([]);
  const [myRequests, setMyRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Form State
  const [companyName, setCompanyName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contactEmailOrPhone, setContactEmailOrPhone] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [requestedTier, setRequestedTier] = useState<'PLATINUM_HERO' | 'GOLD_FEATURED' | 'SILVER_VENDOR'>('GOLD_FEATURED');
  const [category, setCategory] = useState<'GPU_HARDWARE' | 'CLOUD_DATACENTER' | 'AI_STARTUP' | 'DEVELOPER_TOOLS'>('GPU_HARDWARE');
  const [proposedHeadline, setProposedHeadline] = useState('');
  const [proposedDescription, setProposedDescription] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [budgetMonths, setBudgetMonths] = useState(3);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = () => {
    setLoading(true);
    apiClient
      .listSponsoredBanners()
      .then((res) => {
        setBanners((res.banners || []) as SponsorBanner[]);
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    if (apiClient.getSessionToken()) {
      apiClient
        .listMyAdCampaigns()
        .then((res) => setMyRequests(res.requests || []))
        .catch(() => {});
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleBannerClick = async (b: SponsorBanner) => {
    try {
      await apiClient.trackSponsoredBannerClick(b.id);
    } catch {}
    if (b.targetUrl) {
      window.open(b.targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSubmitAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim() || !contactPerson.trim() || !contactEmailOrPhone.trim()) {
      setErrorMsg(isFa ? 'لطفاً مشخصات شرکت و اطلاعات تماس را کامل وارد کنید.' : 'Please enter company and contact details.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await apiClient.submitAdCampaignRequest({
        companyName,
        contactPerson,
        contactEmailOrPhone,
        websiteUrl: websiteUrl.startsWith('http') ? websiteUrl : `https://${websiteUrl}`,
        requestedTier,
        category,
        proposedHeadline,
        proposedDescription,
        targetUrl: targetUrl.startsWith('http') ? targetUrl : `https://${targetUrl}`,
        budgetMonths: Number(budgetMonths),
      });

      setSuccessMsg(
        isFa
          ? 'درخواست کمپین تبلیغاتی و اسپانسرینگ شما با موفقیت ثبت شد. تیم بازاریابی و امور مالی AIinALL جهت نهایی‌سازی و پرداخت با شما تماس خواهند گرفت.'
          : 'Your advertising and sponsorship request was submitted successfully!'
      );
      setCompanyName('');
      setContactPerson('');
      setContactEmailOrPhone('');
      setWebsiteUrl('');
      setProposedHeadline('');
      setProposedDescription('');
      setTargetUrl('');
      loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit campaign request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 py-4">
      {/* Hero Banner */}
      <Surface className="p-6 bg-gradient-to-r from-amber-950/40 via-yellow-950/30 to-slate-900 border border-amber-500/30 rounded-2xl">
        <div className="flex flex-col md:flex-row items-center gap-6">
          <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl text-amber-400">
            <Megaphone className="w-12 h-12 animate-pulse" />
          </div>
          <div className="flex-1 space-y-2 text-right rtl:text-right">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isFa ? 'مرکز تبلیغات، اسپانسرینگ و درآمدزایی B2B پلتفرم' : 'B2B Ads & Sponsor Monetization Hub'}</span>
            </div>
            <h2 className="text-2xl font-bold text-white">
              {isFa ? 'جایگاه ویژه تبلیغات سرورهای ابری، فروشندگان GPU و فعالین هوش مصنوعی' : 'Promote Cloud Servers, GPU Suppliers & AI Solutions'}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {isFa
                ? 'کسب‌وکارهای فعال در حوزه سخت‌افزار، دیتاسنتر، سرورهای ابری و استارتاپ‌های هوش مصنوعی می‌توانند با اجاره جایگاه‌های ویژه اسپانسرینگ، خدمات خود را مستقیماً به هزاران کاربر، مهندس و استودیوی خلاق هوش مصنوعی معرفی کرده و لیدهای تجاری پایدار دریافت نمایند.'
                : 'Connect directly with AI studios, developers, and enterprises. Secure featured placements for your cloud instances, GPU rental clusters, and AI tools.'}
            </p>
          </div>
        </div>
      </Surface>

      {/* Featured Sponsored Banners */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <Award className="w-5 h-5 text-amber-400" />
          <span>{isFa ? 'اسپانسرهای ویژه و برگزیده (Featured Sponsors)' : 'Featured Sponsors & Partners'}</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {banners.map((b) => (
            <Surface
              key={b.id}
              className={`p-6 flex flex-col justify-between border rounded-2xl bg-gradient-to-b ${b.bannerGradient} border-slate-800 hover:border-amber-500/50 transition-all shadow-xl`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                    <Star className="w-3 h-3 fill-amber-300" />
                    <span>{isFa ? b.badgeLabelFa : b.badgeLabelEn}</span>
                  </span>
                  {b.verifiedSponsor && (
                    <span className="text-[10px] font-semibold text-emerald-400 flex items-center gap-1 bg-emerald-500/10 px-2 py-0.5 rounded">
                      <ShieldCheck className="w-3 h-3" />
                      <span>{isFa ? 'تأیید شده' : 'Verified'}</span>
                    </span>
                  )}
                </div>

                <div>
                  <h4 className="text-base font-bold text-white">{isFa ? b.sponsorNameFa : b.sponsorNameEn}</h4>
                  <p className="text-xs font-semibold text-amber-300/90 mt-1">{isFa ? b.headlineFa : b.headlineEn}</p>
                </div>

                <p className="text-xs text-slate-300 bg-slate-950/70 p-3 rounded-xl border border-slate-800/80 leading-relaxed">
                  {isFa ? b.descriptionFa : b.descriptionEn}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-center justify-between">
                <span className="text-[10px] text-slate-400">
                  {b.clicksCount} {isFa ? 'کلیک موفق' : 'clicks'}
                </span>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleBannerClick(b)}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold border-none"
                >
                  <span>{isFa ? b.ctaTextFa : b.ctaTextEn}</span>
                  <ExternalLink className="w-3 h-3 ms-1" />
                </Button>
              </div>
            </Surface>
          ))}
        </div>
      </div>

      {/* Ad Placement Booking & Submission Form (Monetization Engine) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 pt-4">
        <Surface className="lg:col-span-2 p-6 border border-slate-800 rounded-2xl bg-slate-900/80 space-y-6">
          <div className="border-b border-slate-800 pb-4">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-amber-400" />
              <span>{isFa ? 'ثبت سفارش تبلیغات و اسپانسرینگ فعالین هوش مصنوعی' : 'Book a Sponsorship & Ad Campaign'}</span>
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              {isFa
                ? 'فروشندگان سرور و GPU، مراکز داده، توسعه‌دهندگان مدل‌ها و فعالین حوزه هوش مصنوعی می‌توانند با تکمیل فرم زیر درخواست معرفی رسمی و نمایش بنر را ثبت نمایند.'
                : 'Promote your hardware, cloud servers, and AI software to thousands of qualified developers.'}
            </p>
          </div>

          {successMsg && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmitAd} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'نام شرکت / برند تجاری' : 'Company / Brand Name'}</label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder={isFa ? 'مثال: ابر پردازش هوشمند البرز' : 'e.g. Alborz Cloud'}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'نام مسئول هماهنگی' : 'Contact Person'}</label>
                <input
                  type="text"
                  required
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder={isFa ? 'مثال: مهندس راد' : 'e.g. Alex Rad'}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'تلفن تماس یا ایمیل' : 'Email or Phone'}</label>
                <input
                  type="text"
                  required
                  value={contactEmailOrPhone}
                  onChange={(e) => setContactEmailOrPhone(e.target.value)}
                  placeholder="09121234567 / ads@company.ir"
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'آدرس وب‌سایت رسمی' : 'Website URL'}</label>
                <input
                  type="text"
                  required
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://company.ir"
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'پلن اسپانسرینگ' : 'Sponsorship Tier'}</label>
                <select
                  value={requestedTier}
                  onChange={(e) => setRequestedTier(e.target.value as any)}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-amber-500"
                >
                  <option value="PLATINUM_HERO">{isFa ? 'پلاتینیوم (بنر بالای صفحه + حداکثر بازدید)' : 'Platinum Hero'}</option>
                  <option value="GOLD_FEATURED">{isFa ? 'طلایی (کارت ویژه بخش سخت‌افزار)' : 'Gold Featured'}</option>
                  <option value="SILVER_VENDOR">{isFa ? 'نقره‌ای (فهرست فروشندگان معتبر)' : 'Silver Vendor'}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'دسته‌بندی حوزه کاری' : 'Category'}</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as any)}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-amber-500"
                >
                  <option value="GPU_HARDWARE">{isFa ? 'فروش و اجاره GPU' : 'GPU Hardware'}</option>
                  <option value="CLOUD_DATACENTER">{isFa ? 'دیتاسنتر و سرور ابری' : 'Cloud Datacenter'}</option>
                  <option value="AI_STARTUP">{isFa ? 'استارتاپ و سرویس هوش مصنوعی' : 'AI Startup'}</option>
                  <option value="DEVELOPER_TOOLS">{isFa ? 'ابزار توسعه‌دهندگان و API' : 'Developer Tools'}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'مدت زمان کمپین (ماه)' : 'Duration (Months)'}</label>
                <input
                  type="number"
                  min={1}
                  max={36}
                  value={budgetMonths}
                  onChange={(e) => setBudgetMonths(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">{isFa ? 'تیتر پیشنهادی بنر تبلیغاتی' : 'Banner Headline'}</label>
              <input
                type="text"
                required
                value={proposedHeadline}
                onChange={(e) => setProposedHeadline(e.target.value)}
                placeholder={isFa ? 'مثال: سرورهای ابری RTX 4090 با پینگ زیر ۴ میلی‌ثانیه برای ComfyUI' : 'Headline highlighting your offering'}
                className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">{isFa ? 'متن توضیحات و مزایای رقابتی' : 'Description & Competitive Edge'}</label>
              <textarea
                rows={3}
                required
                value={proposedDescription}
                onChange={(e) => setProposedDescription(e.target.value)}
                placeholder={isFa ? 'توضیحات خدمات، تخفیف‌های ویژه یا سهمیه‌های اختصاصی برای کاربران...' : 'Describe benefits, SLA, free trials...'}
                className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">{isFa ? 'لینک مقصد کلیک بنر (Target Landing URL)' : 'Target Landing URL'}</label>
              <input
                type="text"
                required
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://company.ir/landing-ai"
                className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-amber-500"
              />
            </div>

            <Button type="submit" variant="primary" disabled={submitting} className="w-full py-3 flex items-center justify-center gap-2 bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 text-slate-950 font-bold rounded-xl">
              <Send className="w-4 h-4" />
              <span>{submitting ? (isFa ? 'در حال ارسال درخواست...' : 'Submitting Campaign...') : (isFa ? 'ثبت نهایی درخواست رزرو تبلیغات و صدور پیش‌فاکتور' : 'Submit Ad Booking Request')}</span>
            </Button>
          </form>
        </Surface>

        {/* Campaign Benefits & Active User Campaigns */}
        <Surface className="p-6 border border-slate-800 rounded-2xl bg-slate-900/80 space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-amber-400" />
            <span>{isFa ? 'کمپین‌های فعال شما' : 'Your Booked Campaigns'}</span>
          </h3>

          {myRequests.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              {isFa ? 'هنوز کمپین تبلیغاتی ثبت نکرده‌اید.' : 'No active ad campaigns booked.'}
            </p>
          ) : (
            <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1">
              {myRequests.map((req) => (
                <div key={req.id} className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-400">{req.companyName}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400">{req.status}</span>
                  </div>
                  <p className="text-xs text-slate-300 line-clamp-1">{req.proposedHeadline}</p>
                  <span className="text-[10px] text-slate-400 block">{req.requestedTier} • {req.budgetMonths} {isFa ? 'ماه' : 'months'}</span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 pt-4 border-t border-slate-800 text-xs text-slate-400 space-y-2">
            <div className="flex items-center gap-2 text-amber-400 font-medium">
              <Zap className="w-4 h-4" />
              <span>{isFa ? 'مزایای تبلیغات در AIinALL:' : 'Why Advertise on AIinALL:'}</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-slate-300 text-[11px]">
              <li>{isFa ? 'دسترسی به بیش از ۱۰۰ استودیوی تولید محتوای تصویری و ویدیویی' : 'Reach 100+ production studios'}</li>
              <li>{isFa ? 'لیدهای هدفمند برای فروش کارت گرافیک و سرور ابری' : 'Direct leads for GPU & servers'}</li>
              <li>{isFa ? 'گزارش شفاف تعداد کلیک و بازدید بنرها' : 'Transparent click & impression reporting'}</li>
            </ul>
          </div>
        </Surface>
      </div>
    </div>
  );
};
