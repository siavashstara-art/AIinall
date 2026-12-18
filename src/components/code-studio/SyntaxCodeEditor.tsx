import React, { useMemo, useRef } from 'react';
import type { CodeStudioDiagnosticDto } from '../../types/tavana';

interface SyntaxCodeEditorProps {
  value: string;
  language: string;
  filePath: string;
  diagnostics?: CodeStudioDiagnosticDto[];
  onChange: (next: string) => void;
  onSaveShortcut?: () => void;
  readOnly?: boolean;
}

type TokenKind = 'plain' | 'keyword' | 'string' | 'comment' | 'number' | 'type';

interface TokenSegment {
  kind: TokenKind;
  text: string;
}

const KEYWORD_SET = new Set([
  'import', 'export', 'from', 'default', 'function', 'return', 'const', 'let', 'var',
  'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue', 'try', 'catch',
  'finally', 'throw', 'new', 'async', 'await', 'class', 'extends', 'implements', 'interface',
  'type', 'enum', 'public', 'private', 'protected', 'readonly', 'static', 'true', 'false',
  'null', 'undefined', 'def', 'elif', 'pass', 'raise', 'with', 'as', 'yield', 'lambda',
  'None', 'True', 'False', 'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'UPDATE', 'DELETE',
  'CREATE', 'TABLE', 'INDEX', 'JOIN', 'ON', 'AND', 'OR', 'NOT', 'ORDER', 'BY', 'LIMIT',
  'fun', 'val', 'package', 'void', 'final',
]);

const TOKEN_CLASS: Record<TokenKind, string> = {
  plain: 'text-[#E2E8F0]',
  keyword: 'text-[#C4B5FD]',
  string: 'text-[#5EEAD4]',
  comment: 'text-[#64748B] italic',
  number: 'text-[#FDBA74]',
  type: 'text-[#7DD3FC]',
};

function tokenizeLine(line: string, language: string): TokenSegment[] {
  if (!line) return [{ kind: 'plain', text: ' ' }];
  const trimmed = line.trimStart();

  // Single-line full comment fast paths
  if (
    (language === 'python' || language === 'shell' || language === 'yaml') &&
    trimmed.startsWith('#')
  ) {
    return [{ kind: 'comment', text: line }];
  }
  if (trimmed.startsWith('//') || trimmed.startsWith('-- ')) {
    return [{ kind: 'comment', text: line }];
  }

  const segments: TokenSegment[] = [];
  const tokenRegex =
    /(\/\/.*$|#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > cursor) {
      segments.push({ kind: 'plain', text: line.slice(cursor, match.index) });
    }
    const [full, commentMatch, stringMatch, numMatch, wordMatch] = match;
    if (commentMatch) {
      if (commentMatch.startsWith('#') && !['python', 'shell', 'yaml'].includes(language)) {
        segments.push({ kind: 'plain', text: full });
      } else {
        segments.push({ kind: 'comment', text: full });
      }
    } else if (stringMatch) {
      segments.push({ kind: 'string', text: full });
    } else if (numMatch) {
      segments.push({ kind: 'number', text: full });
    } else if (wordMatch) {
      if (KEYWORD_SET.has(wordMatch)) {
        segments.push({ kind: 'keyword', text: full });
      } else if (/^[A-Z][A-Za-z0-9_]+$/.test(wordMatch)) {
        segments.push({ kind: 'type', text: full });
      } else {
        segments.push({ kind: 'plain', text: full });
      }
    }
    cursor = match.index + full.length;
  }

  if (cursor < line.length) {
    segments.push({ kind: 'plain', text: line.slice(cursor) });
  }
  return segments;
}

export const SyntaxCodeEditor: React.FC<SyntaxCodeEditorProps> = ({
  value,
  language,
  filePath,
  diagnostics = [],
  onChange,
  onSaveShortcut,
  readOnly = false,
}) => {
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const lines = useMemo(() => value.replace(/\r\n/g, '\n').split('\n'), [value]);

  const diagnosticLineMap = useMemo(() => {
    const map = new Map<number, CodeStudioDiagnosticDto>();
    for (const d of diagnostics) {
      if (d.path === filePath || filePath.endsWith(d.path) || d.path.endsWith(filePath)) {
        map.set(d.line, d);
      }
    }
    return map;
  }, [diagnostics, filePath]);

  const highlightedLines = useMemo(
    () => lines.map((line) => tokenizeLine(line, language)),
    [lines, language],
  );

  const handleScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const target = e.currentTarget;
    if (preRef.current) {
      preRef.current.scrollTop = target.scrollTop;
      preRef.current.scrollLeft = target.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = target.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onSaveShortcut?.();
      return;
    }
    if (e.key === 'Tab' && !readOnly) {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChange(updated);
      requestAnimationFrame(() => {
        target.selectionStart = start + 2;
        target.selectionEnd = start + 2;
      });
    }
  };

  return (
    <div
      dir="ltr"
      className="relative flex h-[380px] sm:h-[440px] w-full overflow-hidden rounded-xl border border-white/[0.09] bg-[#060A13] font-mono text-[13px] leading-[1.6]"
    >
      {/* Line numbers gutter */}
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="w-12 shrink-0 select-none overflow-hidden border-r border-white/[0.07] bg-[#090F1E] py-3 text-right text-[11px] text-[#5B6B8B]"
      >
        {lines.map((_, idx) => {
          const lineNum = idx + 1;
          const diag = diagnosticLineMap.get(lineNum);
          return (
            <div
              key={lineNum}
              title={diag ? `${diag.severity}: ${diag.message}` : undefined}
              className={`px-2.5 leading-[20.8px] ${
                diag
                  ? diag.severity === 'error'
                    ? 'bg-rose-500/20 text-rose-300 font-semibold'
                    : 'bg-amber-500/15 text-amber-300'
                  : ''
              }`}
            >
              {lineNum}
            </div>
          );
        })}
      </div>

      {/* Layered syntax highlight pre + transparent interactive textarea */}
      <div className="relative flex-1 min-w-0 overflow-hidden">
        <pre
          ref={preRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre p-3 font-mono text-[13px] leading-[20.8px]"
        >
          {highlightedLines.map((segments, lineIdx) => {
            const diag = diagnosticLineMap.get(lineIdx + 1);
            return (
              <div
                key={lineIdx}
                className={
                  diag
                    ? diag.severity === 'error'
                      ? 'bg-rose-500/10'
                      : 'bg-amber-500/10'
                    : undefined
                }
              >
                {segments.map((seg, segIdx) => (
                  <span key={segIdx} className={TOKEN_CLASS[seg.kind]}>
                    {seg.text}
                  </span>
                ))}
              </div>
            );
          })}
        </pre>

        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={handleScroll}
          onKeyDown={handleKeyDown}
          readOnly={readOnly}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label={`Code editor for ${filePath}`}
          className="absolute inset-0 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent p-3 font-mono text-[13px] leading-[20.8px] text-transparent caret-[#38BDF8] outline-none selection:bg-[#7C5CFF]/35"
        />
      </div>
    </div>
  );
};
