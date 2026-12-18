import React from 'react';
import { CheckCircle2, Clock, AlertCircle, MinusCircle } from 'lucide-react';

type StatusTone = 'positive' | 'pending' | 'negative' | 'neutral';

interface StatusTextProps {
  tone: StatusTone;
  label: string;
  showIcon?: boolean;
}

const TONE_MAP: Record<StatusTone, { color: string; Icon: React.ComponentType<{ className?: string }> }> = {
  positive: { color: 'text-[#2DD4BF]', Icon: CheckCircle2 },
  pending: { color: 'text-[#F59E0B]', Icon: Clock },
  negative: { color: 'text-[#FB7185]', Icon: AlertCircle },
  neutral: { color: 'text-[#9BA9C6]', Icon: MinusCircle },
};

export const StatusText: React.FC<StatusTextProps> = ({ tone, label, showIcon = true }) => {
  const { color, Icon } = TONE_MAP[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${color}`}>
      {showIcon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
};
