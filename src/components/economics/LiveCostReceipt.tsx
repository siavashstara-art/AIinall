import React, { useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Cpu,
  Receipt,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { formatBigIntMinor, formatInt } from '../../i18n/translations';
import type { Locale } from '../../types/tavana';
import { BidiText } from '../design-system/BidiText';

interface LiveCostReceiptProps {
  locale: Locale;
  modelCode?: string;
  providerCode?: string;
  latencyMs?: number;
  costMinor?: string;
  estimatedInputTokens?: number;
  estimatedOutputTokens?: number;
  correlationId?: string;
  compact?: boolean;
}

export const LiveCostReceipt: React.FC<LiveCostReceiptProps> = ({
  locale,
  modelCode,
  providerCode,
  latencyMs,
  costMinor,
  estimatedInputTokens,
  estimatedOutputTokens,
  correlationId,
  compact = false,
}) => {
  const isFa = locale === 'fa' || locale === 'ar';
  const [detailsOpen, setDetailsOpen] = useState(false);

  if (!costMinor && !latencyMs && !modelCode) {
    return null;
  }

  // Calculate estimated savings compared to standard proxy markup
  let costNum = 0;
  if (costMinor) {
    try {
      costNum = Number(BigInt(costMinor)) / 100;
    } catch {
      costNum = 0;
    }
  }
  const standardCost = costNum * 2.8;
  const savings = Math.max(0, Math.round(standardCost - costNum));

  if (compact) {
    return (
      <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-2.5 py-1 text-[11px] text-[#A7F3D0]">
        <Receipt className="h-3 w-3 text-[#2DD4BF]" />
        <span>{isFa ? 'رسید شفاف:' : 'Receipt:'}</span>
        {costMinor && (
          <BidiText className="font-semibold text-[#34D399]">
            {formatBigIntMinor(costMinor, locale)} {isFa ? 'تومان' : 'TMN'}
          </BidiText>
        )}
        {latencyMs !== undefined && (
          <span className="text-[#86EFAC]/70">· {latencyMs}ms</span>
        )}
      </div>
    );
  }

  return (
    <div className="mt-2.5 overflow-hidden rounded-xl border border-emerald-500/25 bg-gradient-to-br from-[#061814] via-[#091E19] to-[#0A1826] p-3 text-xs shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/15 pb-2">
        <div className="flex items-center gap-2">
          <div className="flex h-5 w-5 items-center justify-center rounded-md bg-emerald-500/20 text-[#34D399]">
            <Receipt className="h-3.5 w-3.5" />
          </div>
          <span className="font-semibold text-[#E6FDF4]">
            {isFa ? 'رسید شفاف اقتصادی AIinALL' : 'AIinALL Transparent Economics Receipt'}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-[#6EE7B7]">
            <ShieldCheck className="h-2.5 w-2.5" />
            {isFa ? 'محاسبه مستقیم تومانی' : 'Zero Hidden Fee'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setDetailsOpen(!detailsOpen)}
          className="flex items-center gap-1 text-[11px] font-medium text-[#6EE7B7] hover:text-[#A7F3D0] cursor-pointer"
        >
          <span>{detailsOpen ? (isFa ? 'بستن جزییات' : 'Less') : (isFa ? 'جزییات توکن' : 'Details')}</span>
          {detailsOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-lg bg-black/25 p-2">
          <p className="text-[10px] text-[#6EE7B7]/80">{isFa ? 'هزینه کل پردازش' : 'Total Processing Cost'}</p>
          <div className="mt-0.5 flex items-baseline gap-1">
            <BidiText className="text-sm font-bold text-[#34D399]">
              {costMinor ? formatBigIntMinor(costMinor, locale) : '۰'}
            </BidiText>
            <span className="text-[10px] text-[#6EE7B7]/80">{isFa ? 'تومان' : 'TMN'}</span>
          </div>
        </div>

        <div className="rounded-lg bg-black/25 p-2">
          <p className="text-[10px] text-[#93C5FD]/80">{isFa ? 'صرفه‌جویی تخمینی' : 'Est. Savings'}</p>
          <div className="mt-0.5 flex items-baseline gap-1">
            <BidiText className="text-sm font-bold text-[#60A5FA]">
              +{formatInt(savings, locale)}
            </BidiText>
            <span className="text-[10px] text-[#93C5FD]/80">{isFa ? 'تومان' : 'TMN'}</span>
          </div>
        </div>

        <div className="rounded-lg bg-black/25 p-2">
          <p className="text-[10px] text-[#CBD5E1]/80">{isFa ? 'مدل اجراشده' : 'Executed Model'}</p>
          <p className="mt-0.5 truncate font-mono text-[11px] font-medium text-[#E2E8F0]">
            {modelCode || 'Dynamic Balanced'}
          </p>
        </div>

        <div className="rounded-lg bg-black/25 p-2">
          <p className="text-[10px] text-[#FDE68A]/80">{isFa ? 'زمان تأخیر' : 'Latency'}</p>
          <div className="mt-0.5 flex items-baseline gap-1">
            <BidiText className="text-sm font-bold text-[#FBBF24]">
              {latencyMs !== undefined ? latencyMs : '—'}
            </BidiText>
            <span className="text-[10px] text-[#FDE68A]/80">ms</span>
          </div>
        </div>
      </div>

      {detailsOpen && (
        <div className="mt-2.5 border-t border-emerald-500/15 pt-2 text-[11px] text-[#94A3B8] space-y-1 font-mono">
          <div className="flex justify-between">
            <span>{isFa ? 'تأمین‌کننده زیرساخت:' : 'Provider Gateway:'}</span>
            <span className="text-[#E2E8F0]">{providerCode || 'Tavana Gateway / OpenRouter'}</span>
          </div>
          {correlationId && (
            <div className="flex justify-between">
              <span>{isFa ? 'شناسه ردیابی مالی:' : 'Audit Correlation ID:'}</span>
              <span className="text-[#CBD5E1] truncate max-w-[200px]">{correlationId}</span>
            </div>
          )}
          <div className="flex justify-between text-emerald-400">
            <span>{isFa ? 'تضمین تسویه لجر:' : 'Ledger Integrity:'}</span>
            <span>{isFa ? 'تراکنش اتمیک ثبت‌شده در دفترکل' : 'Atomic double-entry reservation'}</span>
          </div>
        </div>
      )}
    </div>
  );
};
