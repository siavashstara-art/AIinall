import React from 'react';
import { FlaskConical } from 'lucide-react';
import { FutureLabsPanel } from '../components/ecosystem/FutureLabsPanel';
import type { Locale } from '../types/tavana';

interface FutureLabsScreenProps {
  locale: Locale;
  userTier?: string;
  onNavigateToWallet: () => void;
}

export const FutureLabsScreen: React.FC<FutureLabsScreenProps> = ({
  locale,
  userTier = 'FREE',
  onNavigateToWallet,
}) => {
  const isFa = locale === 'fa' || locale === 'ar';

  return (
    <div className="space-y-6">
      <div className="space-y-1.5 border-b border-white/[0.08] pb-5">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#7C5CFF]/35 bg-[#7C5CFF]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#C4B5FD]">
          <FlaskConical className="h-3.5 w-3.5" />
          <span>{isFa ? 'آزمایشگاه قابلیت‌های در دست ساخت و آینده' : 'In-Progress & Future Capabilities Lab'}</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {isFa ? 'آزمایشگاه و نقشه راه آینده AIinALL' : 'AIinALL Future Labs & Roadmap'}
        </h1>
        <p className="max-w-3xl text-sm leading-6 text-[#9BA9C6]">
          {isFa
            ? 'تمام ماژول‌های جدید بدون حذف در این منوی فرعی سازمان‌دهی شده‌اند تا صفحه اصلی خلوت، سریع و ۱۰۰٪ متمرکز بر امکانات عملیاتی بماند.'
            : 'All upcoming and in-progress modules are preserved inside this secondary menu so the main dashboard stays clean and focused on live features.'}
        </p>
      </div>

      <FutureLabsPanel
        locale={locale}
        userTier={userTier}
        onNavigateToWallet={onNavigateToWallet}
      />
    </div>
  );
};
