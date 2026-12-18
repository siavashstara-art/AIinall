import React from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'turquoise' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#7C5CFF] text-white border border-[#967DFF]/40 hover:bg-[#6D4AF5] active:scale-[0.99] shadow-[0_8px_24px_-10px_rgba(124,92,255,0.65)]',
  secondary:
    'bg-[#131C33] text-[#E6ECF8] border border-white/[0.1] hover:bg-[#192543] hover:border-white/[0.16]',
  ghost:
    'bg-transparent text-[#A8B6D3] border border-transparent hover:bg-white/[0.05] hover:text-[#F1F5FD]',
  turquoise:
    'bg-[#2DD4BF]/12 text-[#5EEAD4] border border-[#2DD4BF]/30 hover:bg-[#2DD4BF]/20',
  danger:
    'bg-[#FB7185]/12 text-[#FDA4AF] border border-[#FB7185]/30 hover:bg-[#FB7185]/20',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[40px] px-3.5 py-2 text-xs',
  md: 'min-h-[44px] px-4 py-2.5 text-sm',
  lg: 'min-h-[48px] px-6 py-3 text-sm',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  disabled,
  type = 'button',
  children,
  ...rest
}) => {
  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium whitespace-nowrap shrink-0 transition-[background-color,border-color,color,transform,opacity] duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
