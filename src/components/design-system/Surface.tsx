import React from 'react';

interface SurfaceProps {
  children: React.ReactNode;
  variant?: 'glass' | 'solid' | 'subtle';
  className?: string;
}

export const Surface: React.FC<SurfaceProps> = ({
  children,
  variant = 'glass',
  className = '',
}) => {
  const variantClass =
    variant === 'glass'
      ? 'tavana-glass rounded-2xl'
      : variant === 'solid'
        ? 'tavana-surface rounded-2xl'
        : 'rounded-2xl border border-white/[0.06] bg-white/[0.02]';

  return <div className={`${variantClass} ${className}`}>{children}</div>;
};
