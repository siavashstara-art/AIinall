import React from 'react';
import {
  Bot,
  CheckCircle2,
  Code2,
  Cpu,
  Layers,
  Scale,
  ShieldCheck,
  Sparkles,
  Terminal,
  Users,
} from 'lucide-react';
import { EngineeringCouncilPanel } from '../components/council/EngineeringCouncilPanel';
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

  return (
    <div className="space-y-6">
      {/* Hero Header */}
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#6EE7B7]">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              {isFa ? '🟢 فعال و عملیاتی' : '🟢 Live & Operational'}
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
              ? 'محیط مهندسی چندمدله بر پایه همکاری همزمان ۳ غول هوش مصنوعی جهان با تفکیک تخصصی مسئولیت‌ها: کلود برای کدنویسی، دیپ‌سیک برای معماری، و چت‌جی‌پی‌تی برای ممیزی کیفیت و امنیت.'
              : 'Real multi-model engineering workspace orchestrating Claude, DeepSeek, and ChatGPT with strict role boundaries: development, architecture, and security quality assurance.'}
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

      {/* 3 Pillars Overview Banner */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-amber-500/20 bg-gradient-to-br from-amber-500/[0.08] to-transparent p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-[#FBBF24]">
              <Code2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#FDE68A]">Claude 3.5 Sonnet</p>
              <p className="text-[11px] text-[#CBD5E1]">
                {isFa ? 'مهندس ارشد و پیاده‌سازی کد' : 'Lead Software Developer'}
              </p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] leading-5 text-[#94A3B8]">
            {isFa
              ? 'تولید کدهای تایپ‌اسکریپت و ماژولار با معماری ایزوله و تست‌های جامع.'
              : 'Implementation of high-quality modular code with zero synthetic mocks.'}
          </p>
        </div>

        <div className="rounded-2xl border border-blue-500/20 bg-gradient-to-br from-blue-500/[0.08] to-transparent p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/20 text-[#60A5FA]">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#BFDBFE]">DeepSeek V3 / R1</p>
              <p className="text-[11px] text-[#CBD5E1]">
                {isFa ? 'معمار فنی و تحلیلگر منطقی' : 'Architecture & Logic Specialist'}
              </p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] leading-5 text-[#94A3B8]">
            {isFa
              ? 'بررسی پیچیدگی الگوریتم، اعتبارسنجی فرضیات فنی و انتخاب ساختار داده بهینه.'
              : 'Algorithmic efficiency, time complexity analysis, and architectural review.'}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/[0.08] to-transparent p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-[#34D399]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#A7F3D0]">ChatGPT (OpenAI o3/4o)</p>
              <p className="text-[11px] text-[#CBD5E1]">
                {isFa ? 'ممیز امنیت و کنترل کیفیت' : 'Security Auditor & Final QA'}
              </p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] leading-5 text-[#94A3B8]">
            {isFa
              ? 'ممیزی سختگیرانه حریم خصوصی، کشف آسیب‌پذیری‌ها و اعتبارسنجی ورودی‌ها.'
              : 'Security penetration reviews, OWASP compliance, and validation audits.'}
          </p>
        </div>
      </div>

      {/* Interactive Panel */}
      <EngineeringCouncilPanel
        locale={locale}
        userTier={userTier}
        onNavigateToWallet={onNavigateToWallet}
      />
    </div>
  );
};
