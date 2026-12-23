import React, { useEffect, useState } from 'react';
import { Cpu, Server, ShieldCheck, Zap, Send, CheckCircle2, Sparkles } from 'lucide-react';
import { apiClient } from '../../lib/apiClient';
import { Button } from '../design-system/Button';
import { Surface } from '../design-system/Surface';

interface GpuProduct {
  id: string;
  nameFa: string;
  nameEn: string;
  category: string;
  vramGb: number;
  architecture: string;
  bestForFa: string;
  bestForEn: string;
  hourlyRateToman: number;
  monthlyRateToman: number;
  specsSummaryFa: string;
  specsSummaryEn: string;
  stockStatus: string;
}

export const GpuBrokeragePanel: React.FC<{ isFa: boolean }> = ({ isFa }) => {
  const [products, setProducts] = useState<GpuProduct[]>([]);
  const [myRequests, setMyRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [clientName, setClientName] = useState('');
  const [organization, setOrganization] = useState('');
  const [emailOrPhone, setEmailOrPhone] = useState('');
  const [targetWorkload, setTargetWorkload] = useState('IMAGE_GEN_COMFYUI');
  const [preferredGpuId, setPreferredGpuId] = useState('gpu-rtx-4090');
  const [quantity, setQuantity] = useState(1);
  const [durationMonths, setDurationMonths] = useState(3);
  const [additionalNotes, setAdditionalNotes] = useState('');

  const loadData = () => {
    setLoading(true);
    apiClient
      .getGpuCatalog()
      .then((res) => {
        const list = (res.products || []) as GpuProduct[];
        setProducts(list);
        if (list.length > 0) {
          setPreferredGpuId(list[0].id);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    if (apiClient.getSessionToken()) {
      apiClient
        .listMyGpuRequests()
        .then((res) => setMyRequests(res.requests || []))
        .catch(() => {});
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !organization.trim() || !emailOrPhone.trim()) {
      setErrorMsg(isFa ? 'لطفاً نام، نام سازمان و اطلاعات تماس را کامل وارد کنید.' : 'Please fill in name, organization and contact info.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await apiClient.submitGpuConsultationRequest({
        clientName,
        organization,
        emailOrPhone,
        targetWorkload,
        preferredGpuId,
        quantity: Number(quantity),
        durationMonths: Number(durationMonths),
        additionalNotes,
      });
      setSuccessMsg(
        isFa
          ? 'درخواست مشاوره و استعلام قیمت سرور ابری و GPU شما با موفقیت ثبت شد. تیم مهندسی به زودی با شما تماس می‌گیرد.'
          : 'Your GPU and Cloud Server advisory request has been successfully submitted.'
      );
      setClientName('');
      setOrganization('');
      setEmailOrPhone('');
      setAdditionalNotes('');
      loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 py-4">
      {/* Hero Banner */}
      <Surface className="p-6 bg-gradient-to-r from-emerald-950/40 via-teal-950/30 to-slate-900 border border-emerald-500/30 rounded-2xl">
        <div className="flex flex-col md:flex-row items-center gap-6">
          <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl text-emerald-400">
            <Cpu className="w-12 h-12 animate-pulse" />
          </div>
          <div className="flex-1 space-y-2 text-right rtl:text-right">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isFa ? 'مشاوره و تامین سخت‌افزار تخصصی هوش مصنوعی' : 'Specialized AI Hardware Brokerage & Advisory'}</span>
            </div>
            <h2 className="text-2xl font-bold text-white">
              {isFa ? 'مرکز مشاوره، تأمین و اجاره GPU و سرورهای ابری تصویر و ویدیو' : 'GPU & Cloud Server Brokerage for AI Image & Video Production'}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {isFa
                ? 'تأمین قدرتمندترین شتاب‌دهنده‌های سخت‌افزاری (NVIDIA H100, A100, RTX 4090, L40S) به همراه مشاوره تخصصی رایگان برای استقرار مدل‌های تولید تصویر (Flux, Stable Diffusion) و ویدیو (Sora/Wan2.1) و آموزش LoRA.'
                : 'Acquire high-performance GPUs (H100, A100, RTX 4090, L40S) with expert engineering advisory for image & video generative workloads.'}
            </p>
          </div>
        </div>
      </Surface>

      {/* GPU Catalog & Pricing */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <Server className="w-5 h-5 text-emerald-400" />
          <span>{isFa ? 'لیست محصولات و تعرفه اجاره/خرید GPU' : 'GPU Products & Rental/Purchase Catalog'}</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {products.map((gpu) => (
            <Surface key={gpu.id} className="p-5 flex flex-col justify-between border border-slate-800 hover:border-emerald-500/40 transition-all rounded-xl bg-slate-900/60">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold px-2.5 py-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    {gpu.vramGb}GB VRAM • {gpu.architecture}
                  </span>
                  <span className={`text-xs font-medium px-2 py-0.5 rounded ${gpu.stockStatus === 'AVAILABLE' ? 'bg-green-500/10 text-green-400' : 'bg-amber-500/10 text-amber-400'}`}>
                    {gpu.stockStatus === 'AVAILABLE' ? (isFa ? 'موجود و آماده تحویل' : 'Available') : (isFa ? 'نیاز به رزرو' : 'Reservation')}
                  </span>
                </div>
                <div>
                  <h4 className="text-base font-bold text-white">{isFa ? gpu.nameFa : gpu.nameEn}</h4>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">{isFa ? gpu.bestForFa : gpu.bestForEn}</p>
                </div>
                <p className="text-xs text-slate-300 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">{isFa ? gpu.specsSummaryFa : gpu.specsSummaryEn}</p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-400 block">{isFa ? 'تعرفه ساعتی' : 'Hourly Rate'}</span>
                  <span className="text-sm font-bold text-emerald-400">{gpu.hourlyRateToman.toLocaleString()} {isFa ? 'تومان' : 'Tomans'}</span>
                </div>
                <Button
                  variant={preferredGpuId === gpu.id ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => {
                    setPreferredGpuId(gpu.id);
                    const formEl = document.getElementById('consultation-form');
                    formEl?.scrollIntoView({ behavior: 'smooth' });
                  }}
                >
                  {isFa ? 'انتخاب برای مشاوره' : 'Select GPU'}
                </Button>
              </div>
            </Surface>
          ))}
        </div>
      </div>

      {/* Consultation & Brokerage Request Form */}
      <div id="consultation-form" className="grid grid-cols-1 lg:grid-cols-3 gap-8 pt-4">
        <Surface className="lg:col-span-2 p-6 border border-slate-800 rounded-2xl bg-slate-900/80 space-y-6">
          <div className="border-b border-slate-800 pb-4">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Zap className="w-5 h-5 text-emerald-400" />
              <span>{isFa ? 'ثبت درخواست مشاوره تخصصی و پیش‌فاکتور سرور ابری' : 'Request GPU Advisory & Cloud Server Quote'}</span>
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              {isFa ? 'کارشناسان ما پس از بررسی دقیق بار پردازشی شما، بهترین کلاستر سخت‌افزاری با کمترین پینگ و بیشترین پایداری را پیشنهاد خواهند داد.' : 'Our engineers will review your workload and propose the optimal hardware cluster.'}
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

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'نام و نام خانوادگی' : 'Full Name'}</label>
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder={isFa ? 'مثال: سیاوش ستاره' : 'e.g. Siavash Stara'}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'نام شرکت / استارتاپ' : 'Organization / Studio'}</label>
                <input
                  type="text"
                  required
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder={isFa ? 'مثال: استودیو هوش مصنوعی پارسی' : 'e.g. Persian AI Studio'}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'شماره تماس یا ایمیل' : 'Email or Phone'}</label>
                <input
                  type="text"
                  required
                  value={emailOrPhone}
                  onChange={(e) => setEmailOrPhone(e.target.value)}
                  placeholder="09123456789 / contact@domain.ir"
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'نوع کاربرد اصلی (Workload)' : 'Primary AI Workload'}</label>
                <select
                  value={targetWorkload}
                  onChange={(e) => setTargetWorkload(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-emerald-500"
                >
                  <option value="IMAGE_GEN_COMFYUI">{isFa ? 'تولید تصویر / ComfyUI / Stable Diffusion' : 'Image Gen / ComfyUI / SD'}</option>
                  <option value="VIDEO_GENERATION">{isFa ? 'تولید ویدیو و انیمیشن (Sora / Wan2.1)' : 'Video Generation (Sora / Wan2.1)'}</option>
                  <option value="LLM_TRAINING_FINETUNE">{isFa ? 'آموزش و Fine-tune مدل‌های زبانی' : 'LLM Training & Fine-tune'}</option>
                  <option value="ENTERPRISE_INFERENCE">{isFa ? 'اینفرنس و API سرور سازمانی' : 'Enterprise Inference API'}</option>
                  <option value="GENERAL_CLOUD">{isFa ? 'سرور ابری عمومی هوش مصنوعی' : 'General AI Cloud Server'}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'مدل GPU انتخابی' : 'Preferred GPU'}</label>
                <select
                  value={preferredGpuId}
                  onChange={(e) => setPreferredGpuId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-emerald-500"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{isFa ? p.nameFa : p.nameEn} ({p.vramGb}GB)</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'تعداد کارت / نود' : 'Quantity / Nodes'}</label>
                <input
                  type="number"
                  min={1}
                  max={64}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">{isFa ? 'مدت زمان قرارداد (ماه)' : 'Duration (Months)'}</label>
                <input
                  type="number"
                  min={1}
                  max={36}
                  value={durationMonths}
                  onChange={(e) => setDurationMonths(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">{isFa ? 'توضیحات تکمیلی یا جزئیات پروژه' : 'Project Details & Requirements'}</label>
              <textarea
                rows={3}
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
                placeholder={isFa ? 'مثال: نیاز به ComfyUI آماده با پکیج‌های کنترل‌نت و انیمیت‌دیف داریم...' : 'Describe specific models, workflow needs...'}
                className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-white text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <Button type="submit" variant="primary" disabled={submitting} className="w-full py-3 flex items-center justify-center gap-2">
              <Send className="w-4 h-4" />
              <span>{submitting ? (isFa ? 'در حال ارسال درخواست...' : 'Submitting Request...') : (isFa ? 'ثبت درخواست مشاوره و استعلام قیمت' : 'Submit Consultation Request')}</span>
            </Button>
          </form>
        </Surface>

        {/* My Requests & Advisory Status */}
        <Surface className="p-6 border border-slate-800 rounded-2xl bg-slate-900/80 space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <span>{isFa ? 'درخواست‌های فعال شما' : 'Your Active Requests'}</span>
          </h3>

          {myRequests.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              {isFa ? 'هنوز درخواست مشاوره‌ای ثبت نکرده‌اید.' : 'No active GPU consultation requests found.'}
            </p>
          ) : (
            <div className="space-y-3 max-h-[400px] overflow-y-auto pr-1">
              {myRequests.map((req) => (
                <div key={req.id} className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-400">{req.organization}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/10 text-amber-400">{req.status}</span>
                  </div>
                  <p className="text-xs text-slate-300">
                    {isFa ? 'تعداد:' : 'Qty:'} {req.quantity}x {req.preferredGpuId} ({req.durationMonths} {isFa ? 'ماه' : 'mo'})
                  </p>
                  {req.adminNotes && (
                    <p className="text-[11px] text-slate-400 bg-slate-900 p-2 rounded border border-slate-800/60">
                      {req.adminNotes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 pt-4 border-t border-slate-800 text-xs text-slate-400 space-y-2">
            <div className="flex items-center gap-2 text-emerald-400 font-medium">
              <Zap className="w-4 h-4" />
              <span>{isFa ? 'مزایای سرویس‌های ابری AIinALL:' : 'AIinALL Cloud Benefits:'}</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-slate-300 text-[11px]">
              <li>{isFa ? 'اتصال مستقیم با پینگ زیر ۵ میلی‌ثانیه در داخل کشور' : 'Sub-5ms domestic latency'}</li>
              <li>{isFa ? 'نصب رایگان ComfyUI، استیبل دیفیوژن و داکر' : 'Free ComfyUI & Docker setup'}</li>
              <li>{isFa ? 'پشتیبانی فنی ۲۴ ساعته توسط متخصصان هوش مصنوعی' : '24/7 AI engineering support'}</li>
            </ul>
          </div>
        </Surface>
      </div>
    </div>
  );
};
