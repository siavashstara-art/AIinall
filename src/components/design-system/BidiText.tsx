import React from 'react';

interface BidiTextProps {
  children: React.ReactNode;
  mono?: boolean;
  className?: string;
}

export const BidiText: React.FC<BidiTextProps> = ({
  children,
  mono = true,
  className = '',
}) => {
  return (
    <span
      dir="ltr"
      className={`bidi-ltr inline-block tavana-tabular ${mono ? 'font-mono' : ''} ${className}`}
    >
      {children}
    </span>
  );
};
