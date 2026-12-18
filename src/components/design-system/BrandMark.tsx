import React from 'react';

interface BrandMarkProps {
  compact?: boolean;
  subtitle?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ compact = false, subtitle }) => {
  return (
    <div className="inline-flex items-center gap-3 shrink-0">
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-br from-[#16213B] to-[#090F1E]"
        aria-hidden="true"
      >
        <svg viewBox="0 0 36 36" className="h-5 w-5" fill="none">
          <defs>
            <linearGradient id="tavana-mark-grad" x1="4" y1="6" x2="32" y2="30" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#9B82FF" />
              <stop offset="58%" stopColor="#7C5CFF" />
              <stop offset="100%" stopColor="#2DD4BF" />
            </linearGradient>
          </defs>
          <path d="M5 8H31V12.5H20.4V29H15.6V12.5H5V8Z" fill="url(#tavana-mark-grad)" />
          <path d="M10.2 18.5L15.6 29H11.1L7.4 21.8L10.2 18.5Z" fill="#2DD4BF" fillOpacity="0.9" />
          <path d="M25.8 18.5L20.4 29H24.9L28.6 21.8L25.8 18.5Z" fill="#7C5CFF" fillOpacity="0.8" />
        </svg>
      </div>
      {!compact && (
        <div className="min-w-0">
          <div className="bidi-ltr text-left text-[15px] font-bold tracking-[0.06em] text-[#F1F5FD] whitespace-nowrap">
            TAVANA AI
          </div>
          {subtitle && (
            <div className="truncate text-[11px] text-[#8A99BA]">{subtitle}</div>
          )}
        </div>
      )}
    </div>
  );
};
