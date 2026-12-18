import React from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
}: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#090F1E]/90 p-1 ${className}`}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={`min-h-[38px] flex-1 rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-medium whitespace-nowrap transition-[background-color,color] duration-150 cursor-pointer ${
              active
                ? 'bg-[#7C5CFF] text-white shadow-[0_4px_14px_-6px_rgba(124,92,255,0.85)]'
                : 'text-[#9BA9C6] hover:text-[#F1F5FD] hover:bg-white/[0.04]'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
