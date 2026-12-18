import React from 'react';
import { Info } from 'lucide-react';

interface NoticeBannerProps {
  title: string;
  body: string;
  tone?: 'info' | 'caution';
}

export const NoticeBanner: React.FC<NoticeBannerProps> = ({
  title,
  body,
  tone = 'info',
}) => {
  const toneClass =
    tone === 'caution'
      ? 'border-[#F59E0B]/25 bg-[#F59E0B]/[0.06]'
      : 'border-[#7C5CFF]/25 bg-[#7C5CFF]/[0.07]';
  const iconColor = tone === 'caution' ? 'text-[#F59E0B]' : 'text-[#A78BFA]';

  return (
    <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${toneClass}`}>
      <Info className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
      <div className="min-w-0 space-y-0.5">
        <p className="text-xs sm:text-sm font-semibold text-[#EEF3FC]">{title}</p>
        <p className="text-xs leading-6 text-[#9BA9C6]">{body}</p>
      </div>
    </div>
  );
};
