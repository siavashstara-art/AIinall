import React, { useEffect, useState } from 'react';
import { Code2, Cpu, ShieldCheck } from 'lucide-react';
import { EngineeringCouncilPanel } from '../components/council/EngineeringCouncilPanel';
import { apiClient } from '../lib/apiClient';
import type { Locale } from '../types/tavana';

interface CouncilScreenProps {
  locale: Locale;
  userTier?: string;
  onNavigateToWallet: () => void;
}

export const CouncilScreen: React.FC<CouncilScreenProps> = ({
  locale,
  userTier = 'FREE',
  onNavigateToWallet,
}) => {
  const isFa = locale === 'fa' || locale === 'ar';
  const [gatewayStatus, setGatewayStatus] = useState<'LIVE' | 'OFFLINE_READY' | 'LOADING'>('LOADING');

  useEffect(() => {
    void apiClient
      .getCouncilOverview()
      .then((res) => setGatewayStatus(res.aiGatewayStatus === 'LIVE' ? 'LIVE' : 'OFFLINE_READY'))
      .catch(() => setGatewayStatus('OFFLINE_READY'));
  }, []);

  const isLive = gatewayStatus === 'LIVE';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                isLive
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-[#6EE7B7]'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${isLive ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              {gatewayStatus === 'LOADING'
                ? isFa ? 'در حال بررسی اتصال...' : 'Checking gateway...'
                : isLive
                  ? isFa ? 'متصل به درگاه زنده' : 'Connected to Live Gateway'
                  : isFa ? 'در دست کدنویسی · پیش‌نمایش آفلاین (نیازمند API Key)' : 'In Coding · Offline Preview (API Key Needed)'}
            </span>
            <span className="text-xs text-[#9BA9C6]">
              {isFa ? 'اکوسیستم آفرینا + شهر فناورانه تناوا' : 'Afrina + Tavana City Ecosystem'}
            </span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {isFa ? 'شورای مهندسی و توسعه محصول AIinALL' : 'Engineering & Product Development Council'}
          </h1>
          <p className="max-w-3xl text-sm leading-6 text-[#9BA9C6]">
            {isFa
              ? 'محیط مهندسی سه‌نقشه با تفکیک مسئولیت: کلود (پیاده‌سازی)، دیپ‌سیک (تحلیل فنی و معماری)، و چت‌جی‌پی‌تی (ممیزی امنیت و کیفیت).'
              : 'Three-role engineering workspace: Claude (implementation), DeepSeek (architecture review), and ChatGPT (security & quality audit).'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onNavigateToWallet}
            className="min-h-[40px] rounded-xl bg-gradient-to-r from-[#7C5CFF] to-[#6366F1] px-4 text-xs font-semibold text-white shadow-lg shadow-[#7C5CFF]/20 hover:opacity-95 transition-all cursor-pointer"
          >
            {isFa ? 'ارتقا به PLUS / PRO' : 'Upgrade to PLUS / PRO'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-amber-500/20 bg-gradient-to-br from-amber-500/[0.08] to-transparent p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-[#FBBF24]">
              <Code2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#FDE68A]">Claude</p>
              <p className="text-[11px] text-[#CBD5E1]">
                {isFa ? 'مهندس ارشد و پیاده‌سازی کد' : 'Lead Software Developer'}
              </p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] leading-5 text-[#94A3B8]">
            {isFa
              ? 'طراحی ماژولار، پیاده‌سازی API و کدنویسی تمیز TypeScript.'
              : 'Modular design, API integration, and TypeScript implementation.'}
          </p>
        </div>

        <div className="rounded-2xl border border-blue-500/20 bg-gradient-to-br from-blue-500/[0.08] to-transparent p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/20 text-[#60A5FA]">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#BFDBFE]">DeepSeek</p>
              <p className="text-[11px] text-[#CBD5E1]">
                {isFa ? 'معمار فنی و تحلیلگر منطقی' : 'Architecture & Logic Specialist'}
              </p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] leading-5 text-[#94A3B8]">
            {isFa
              ? 'تحلیل الگوریتم، کارایی، کشینگ و شناسایی نقاط ضعف فنی.'
              : 'Algorithmic efficiency, edge cases, and architectural critique.'}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/[0.08] to-transparent p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-[#34D399]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#A7F3D0]">ChatGPT</p>
              <p className="text-[11px] text-[#CBD5E1]">
                {isFa ? 'ممیز امنیت و کنترل کیفیت' : 'Security Auditor & Final QA'}
              </p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] leading-5 text-[#94A3B8]">
            {isFa
              ? 'ممیزی حریم خصوصی، اعتبارسنجی ورودی‌ها و آمادگی انتشار.'
              : 'Security reviews, privacy protection, and release readiness.'}
          </p>
        </div>
      </div>

      <EngineeringCouncilPanel
        locale={locale}
        userTier={userTier}
        onNavigateToWallet={onNavigateToWallet}
      />
    </div>
  );
};
