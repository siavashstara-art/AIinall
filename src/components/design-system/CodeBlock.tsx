import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CodeBlockProps {
  language: string;
  code: string;
  copyLabel: string;
  copiedLabel: string;
}

export const CodeBlock: React.FC<CodeBlockProps> = ({
  language,
  code,
  copyLabel,
  copiedLabel,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts; keep UI honest without fake success
      setCopied(false);
    }
  };

  return (
    <div
      dir="ltr"
      className="bidi-ltr my-3 overflow-hidden rounded-xl border border-white/[0.08] bg-[#060A13] text-left"
    >
      <div className="flex items-center justify-between border-b border-white/[0.07] bg-white/[0.02] px-3.5 py-2">
        <span className="font-mono text-xs text-[#8A99BA]">{language}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#A8B6D3] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#2DD4BF]" />
              <span className="text-[#2DD4BF]">{copiedLabel}</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>{copyLabel}</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[12.5px] leading-6 text-[#DCE6FA]">
        <code>{code}</code>
      </pre>
    </div>
  );
};
