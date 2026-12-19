import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AppError } from '../configuration/errors.js';

export interface WorkspaceTreeNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  sizeBytes?: number;
  language?: string;
  children?: WorkspaceTreeNode[];
}

export interface SearchMatch {
  path: string;
  line: number;
  column: number;
  snippet: string;
}

export interface FileDiagnostic {
  path: string;
  line: number;
  column: number;
  severity: 'error' | 'warning';
  message: string;
  source: string;
}

export interface SandboxCommandResult {
  command: string;
  argv: string[];
  exitCode: number;
  timedOut: boolean;
  durationMs: number;
  stdout: string;
  stderr: string;
  passed: boolean;
  diagnostics: FileDiagnostic[];
}

const DEFAULT_SANDBOX_ROOT = path.resolve(os.tmpdir(), 'aiinall-code-studio-sandboxes');
const MAX_SINGLE_FILE_BYTES = 512 * 1024; // 512 KiB per editable source file
const MAX_OUTPUT_BYTES = 64 * 1024; // 64 KiB stdout/stderr cap per execution
const BLOCKED_SEGMENTS = new Set(['.git', 'node_modules', '.env', '.env.local', '.env.production']);

const SECRET_REDACTION_PATTERNS: RegExp[] = [
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /ghp_[0-9A-Za-z]{20,}/g,
  /gho_[0-9A-Za-z]{20,}/g,
  /github_pat_[0-9A-Za-z_]{20,}/g,
  /tvnk_[0-9A-Za-z_\-]{12,}/g,
  /tvns_[0-9A-Za-z_\-]{12,}/g,
  /sk-[0-9A-Za-z\-_]{16,}/g,
  /postgresql:\/\/[^\s'"]+/gi,
];

export function redactSensitiveText(text: string): string {
  let out = text;
  for (const rx of SECRET_REDACTION_PATTERNS) {
    out = out.replace(rx, '[REDACTED_SECRET]');
  }
  return out;
}

export function detectLanguageFromPath(relPath: string): string {
  const ext = path.extname(relPath).toLowerCase();
  const map: Record<string, string> = {
    '.ts': 'typescript',
    '.tsx': 'typescript',
    '.mts': 'typescript',
    '.js': 'javascript',
    '.jsx': 'javascript',
    '.mjs': 'javascript',
    '.cjs': 'javascript',
    '.py': 'python',
    '.java': 'java',
    '.kt': 'kotlin',
    '.kts': 'kotlin',
    '.gradle': 'gradle',
    '.go': 'go',
    '.rs': 'rust',
    '.json': 'json',
    '.css': 'css',
    '.html': 'html',
    '.md': 'markdown',
    '.sql': 'sql',
    '.yml': 'yaml',
    '.yaml': 'yaml',
    '.sh': 'shell',
  };
  return map[ext] ?? 'plaintext';
}

/**
 * Generates a clean unified line-by-line diff between two file contents without external binaries.
 */
export function generateUnifiedDiff(filePath: string, beforeContent: string, afterContent: string): string {
  const oldLines = beforeContent.replace(/\r\n/g, '\n').split('\n');
  const newLines = afterContent.replace(/\r\n/g, '\n').split('\n');

  // Myers/LCS dynamic programming capped cleanly for source files
  const m = oldLines.length;
  const n = newLines.length;
  if (m * n > 250_000) {
    return [
      `--- a/${filePath}`,
      `+++ b/${filePath}`,
      `@@ -1,${m} +1,${n} @@`,
      ...oldLines.slice(0, 60).map((l) => `-${l}`),
      ...newLines.slice(0, 60).map((l) => `+${l}`),
    ].join('\n');
  }

  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    const row = dp[i];
    const nextRow = dp[i + 1];
    if (!row || !nextRow) continue;
    for (let j = n - 1; j >= 0; j--) {
      if (oldLines[i] === newLines[j]) {
        row[j] = (nextRow[j + 1] ?? 0) + 1;
      } else {
        const opt1 = nextRow[j] ?? 0;
        const opt2 = row[j + 1] ?? 0;
        row[j] = opt1 >= opt2 ? opt1 : opt2;
      }
    }
  }

  const ops: Array<{ type: ' ' | '-' | '+'; text: string }> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    const oldLine = oldLines[i] ?? '';
    const newLine = newLines[j] ?? '';
    const nextRowVal = dp[i + 1]?.[j] ?? 0;
    const currRowVal = dp[i]?.[j + 1] ?? 0;
    if (oldLine === newLine) {
      ops.push({ type: ' ', text: oldLine });
      i++;
      j++;
    } else if (nextRowVal >= currRowVal) {
      ops.push({ type: '-', text: oldLine });
      i++;
    } else {
      ops.push({ type: '+', text: newLine });
      j++;
    }
  }
  while (i < m) ops.push({ type: '-', text: oldLines[i++] ?? '' });
  while (j < n) ops.push({ type: '+', text: newLines[j++] ?? '' });

  const hasChanges = ops.some((o) => o.type !== ' ');
  if (!hasChanges) {
    return `--- a/${filePath}\n+++ b/${filePath}\n(no changes)`;
  }

  const lines = [`--- a/${filePath}`, `+++ b/${filePath}`, `@@ -1,${m} +1,${n} @@`];
  for (const op of ops) {
    lines.push(`${op.type}${op.text}`);
  }
  return lines.join('\n');
}

export type StarterTemplateId = 'node-ts-bugfix' | 'python-unittest' | 'blank';

const STARTER_TEMPLATES: Record<StarterTemplateId, Record<string, string>> = {
  'node-ts-bugfix': {
    'package.json': JSON.stringify(
      {
        name: 'invoice-ledger-service',
        version: '1.0.0',
        type: 'module',
        scripts: {
          test: 'node --test tests/invoice.test.mjs',
          build: 'node --check src/invoice.mjs',
        },
      },
      null,
      2,
    ),
    'README.md':
      '# Invoice Ledger Service\n\nA real Node.js workspace with an intentional off-by-one / discount rounding defect in `src/invoice.mjs` so you can test AI Coding Agent diagnosis, Diff review, and real `node --test` execution.\n',
    'src/invoice.mjs': [
      '/**',
      ' * Calculates the total invoice amount in integer Toman minor units.',
      ' * Applies percentage discount and 9% VAT.',
      ' */',
      'export function calculateInvoiceTotal(items, discountPercent = 0) {',
      '  if (!Array.isArray(items) || items.length === 0) {',
      '    throw new Error("Invoice must contain at least one line item");',
      '  }',
      '  if (discountPercent < 0 || discountPercent > 100) {',
      '    throw new RangeError("discountPercent must be between 0 and 100");',
      '  }',
      '',
      '  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);',
      '  // BUG: Adds discount instead of subtracting it!',
      '  const discounted = Math.round(subtotal * (1 + discountPercent / 100));',
      '  const vat = Math.round(discounted * 0.09);',
      '  return {',
      '    subtotal,',
      '    discounted,',
      '    vat,',
      '    total: discounted + vat,',
      '  };',
      '}',
      '',
    ].join('\n'),
    'tests/invoice.test.mjs': [
      'import assert from "node:assert/strict";',
      'import { describe, it } from "node:test";',
      'import { calculateInvoiceTotal } from "../src/invoice.mjs";',
      '',
      'describe("calculateInvoiceTotal", () => {',
      '  it("computes subtotal, 10% discount, and 9% VAT accurately", () => {',
      '    const result = calculateInvoiceTotal(',
      '      [',
      '        { sku: "API-PRO", unitPrice: 100000, qty: 2 },',
      '        { sku: "VOICE-PACK", unitPrice: 50000, qty: 1 },',
      '      ],',
      '      10,',
      '    );',
      '    assert.equal(result.subtotal, 250000);',
      '    assert.equal(result.discounted, 225000);',
      '    assert.equal(result.vat, 20250);',
      '    assert.equal(result.total, 245250);',
      '  });',
      '',
      '  it("rejects invalid discount percentage", () => {',
      '    assert.throws(() => calculateInvoiceTotal([{ unitPrice: 1000, qty: 1 }], 150), RangeError);',
      '  });',
      '});',
      '',
    ].join('\n'),
  },
  'python-unittest': {
    'README.md': '# Python Rate Limiter Workspace\n\nIncludes a real `unittest` suite runnable via `python3 -m unittest discover -s tests`.\n',
    'src/quota.py': [
      'def remaining_quota(limit: int, used: int) -> int:',
      '    if limit < 0 or used < 0:',
      '        raise ValueError("limit and used must be non-negative")',
      '    # BUG: forgets to clamp at zero when used exceeds limit',
      '    return limit - used',
      '',
    ].join('\n'),
    'tests/test_quota.py': [
      'import unittest',
      'from src.quota import remaining_quota',
      '',
      'class TestQuota(unittest.TestCase):',
      '    def test_standard_remaining(self):',
      '        self.assertEqual(remaining_quota(100, 35), 65)',
      '',
      '    def test_clamps_to_zero_when_exceeded(self):',
      '        self.assertEqual(remaining_quota(50, 75), 0)',
      '',
      'if __name__ == "__main__":',
      '    unittest.main()',
      '',
    ].join('\n'),
  },
  blank: {
    'README.md': '# New AIinALL Code Studio Workspace\n\nCreate or upload source files to begin.\n',
    'src/index.mjs': 'export function greet(name) {\n  return `Hello, ${name}!`;\n}\n',
  },
};

export interface AllowedCommandSpec {
  id: string;
  label: string;
  runType: 'SANDBOX_BUILD' | 'SANDBOX_TEST' | 'SANDBOX_LINT' | 'SANDBOX_CMD';
  command: string;
  args: string[];
}

/**
 * Strictly parses a requested sandbox command against an explicit safe allowlist.
 * NEVER uses shell=true, pipes, redirects, command chaining, or arbitrary binaries.
 */
export function parseAllowedSandboxCommand(rawCommand: string): {
  binary: string;
  args: string[];
  runType: 'SANDBOX_BUILD' | 'SANDBOX_TEST' | 'SANDBOX_LINT' | 'SANDBOX_CMD';
  normalized: string;
} {
  const trimmed = rawCommand.trim();
  if (!trimmed || trimmed.length > 240) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Command must be between 1 and 240 characters.');
  }

  // Strictly block shell metacharacters, subshells, chaining, redirection, traversal
  if (/[;&|`$<>\\!\n\r]/.test(trimmed) || trimmed.includes('..')) {
    throw new AppError(
      403,
      'COMMAND_NOT_ALLOWED',
      'Shell metacharacters, command chaining, redirection, and parent path traversal are strictly forbidden in the sandbox.',
    );
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const cmd = tokens[0];
  const rest = tokens.slice(1);

  const safePathArg = (arg: string) =>
    /^[a-zA-Z0-9._/@\-]+$/.test(arg) && !arg.startsWith('/') && !arg.includes('..');

  // 1. node --test [files...] or node --check <file>
  if (cmd === 'node') {
    if (rest[0] === '--test' && rest.slice(1).every(safePathArg)) {
      return {
        binary: process.execPath,
        args: ['--test', ...rest.slice(1)],
        runType: 'SANDBOX_TEST',
        normalized: ['node', '--test', ...rest.slice(1)].join(' '),
      };
    }
    if (rest[0] === '--check' && rest.length >= 2 && rest.slice(1).every(safePathArg)) {
      return {
        binary: process.execPath,
        args: ['--check', ...rest.slice(1)],
        runType: 'SANDBOX_LINT',
        normalized: ['node', '--check', ...rest.slice(1)].join(' '),
      };
    }
    throw new AppError(
      403,
      'COMMAND_NOT_ALLOWED',
      'Only `node --test` and `node --check <file>` are permitted for Node.js sandbox runs.',
    );
  }

  // 2. tsc --noEmit (uses project-installed TypeScript compiler safely)
  if (cmd === 'tsc') {
    if (rest.length === 1 && rest[0] === '--noEmit') {
      const localTsc = path.resolve(process.cwd(), 'node_modules/.bin/tsc');
      return {
        binary: fs.existsSync(localTsc) ? localTsc : 'tsc',
        args: ['--noEmit'],
        runType: 'SANDBOX_BUILD',
        normalized: 'tsc --noEmit',
      };
    }
    throw new AppError(403, 'COMMAND_NOT_ALLOWED', 'Only `tsc --noEmit` is permitted for TypeScript checks.');
  }

  // 3. python3 -m unittest ... or python3 -m py_compile <files...>
  if (cmd === 'python3') {
    if (rest[0] === '-m' && rest[1] === 'unittest' && rest.slice(2).every((a) => /^-[svf]$/.test(a) || a === 'discover' || safePathArg(a))) {
      return {
        binary: 'python3',
        args: rest,
        runType: 'SANDBOX_TEST',
        normalized: ['python3', ...rest].join(' '),
      };
    }
    if (rest[0] === '-m' && rest[1] === 'py_compile' && rest.length >= 3 && rest.slice(2).every(safePathArg)) {
      return {
        binary: 'python3',
        args: rest,
        runType: 'SANDBOX_LINT',
        normalized: ['python3', ...rest].join(' '),
      };
    }
    throw new AppError(
      403,
      'COMMAND_NOT_ALLOWED',
      'Only `python3 -m unittest` and `python3 -m py_compile` are permitted for Python sandbox runs.',
    );
  }

  // 4. git status / git diff (read-only inspection)
  if (cmd === 'git') {
    if (
      (rest.length === 1 && (rest[0] === 'status' || rest[0] === 'diff')) ||
      (rest.length === 2 && rest[0] === 'status' && rest[1] === '--short')
    ) {
      return {
        binary: 'git',
        args: rest,
        runType: 'SANDBOX_CMD',
        normalized: ['git', ...rest].join(' '),
      };
    }
    throw new AppError(403, 'COMMAND_NOT_ALLOWED', 'Only read-only `git status` and `git diff` are allowed in terminal.');
  }

  // 5. Safe preset shorthands: "test", "build", "lint"
  if (cmd === 'npm' && rest.length >= 1) {
    throw new AppError(
      403,
      'COMMAND_NOT_ALLOWED',
      'Arbitrary `npm` scripts are restricted in the sandbox to prevent untrusted lifecycle hooks. Use allowlisted `node --test`, `node --check`, `tsc --noEmit`, or `python3 -m unittest`.',
    );
  }

  throw new AppError(
    403,
    'COMMAND_NOT_ALLOWED',
    `Command "${cmd}" is not permitted in the Code Studio sandbox. Allowed commands: node --test, node --check <file>, tsc --noEmit, python3 -m unittest, python3 -m py_compile <file>, git status, git diff.`,
  );
}

function parseDiagnosticsFromOutput(output: string): FileDiagnostic[] {
  const diagnostics: FileDiagnostic[] = [];
  const lines = output.split(/\r?\n/);

  for (const line of lines) {
    // TypeScript format: src/app.ts(12,5): error TS2322: ...
    const tsMatch = /^([^\s(]+)\((\d+),(\d+)\):\s+(error|warning)\s+(.+)$/.exec(line.trim());
    if (tsMatch) {
      diagnostics.push({
        path: tsMatch[1] ?? 'unknown',
        line: Number(tsMatch[2] ?? '1'),
        column: Number(tsMatch[3] ?? '1'),
        severity: (tsMatch[4] ?? 'error') as 'error' | 'warning',
        message: tsMatch[5] ?? 'TypeScript compilation issue',
        source: 'tsc',
      });
      continue;
    }

    // Node.js SyntaxError format: /path/to/file.mjs:14
    const nodeMatch = /([a-zA-Z0-9._/\-]+\.(?:mjs|js|cjs|ts|tsx)):(\d+)(?::(\d+))?/.exec(line);
    if (nodeMatch && /Error|AssertionError|SyntaxError|TypeError|ReferenceError/.test(output)) {
      const capturedPath = nodeMatch[1] ?? 'unknown';
      const normalized = capturedPath.replace(/^.*\/(src|tests|lib|app)\//, '$1/');
      diagnostics.push({
        path: normalized,
        line: Number(nodeMatch[2] ?? '1'),
        column: nodeMatch[3] ? Number(nodeMatch[3]) : 1,
        severity: 'error',
        message: line.trim().slice(0, 220),
        source: 'node',
      });
    }
  }

  return diagnostics.slice(0, 30);
}

export class CodeStudioSandboxManager {
  private readonly sandboxRoot: string;

  constructor(sandboxRoot?: string) {
    this.sandboxRoot = path.resolve(sandboxRoot ?? DEFAULT_SANDBOX_ROOT);
  }

  private getWorkspaceDir(userId: string, workspaceId: string): string {
    const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeWs = workspaceId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeUser || !safeWs) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid workspace identifier.');
    }
    const base = path.resolve(this.sandboxRoot, safeUser, safeWs);
    if (!base.startsWith(this.sandboxRoot + path.sep)) {
      throw new AppError(403, 'PATH_OUTSIDE_WORKSPACE', 'Workspace path escaped sandbox root.');
    }
    return base;
  }

  /**
   * Resolves a user-supplied relative path strictly inside the user's isolated workspace directory.
   */
  public resolveSafeFilePath(userId: string, workspaceId: string, relativePath: string): {
    absolutePath: string;
    normalizedRelative: string;
  } {
    const wsDir = this.getWorkspaceDir(userId, workspaceId);
    const cleaned = relativePath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (!cleaned || cleaned.includes('\0')) {
      throw new AppError(400, 'VALIDATION_ERROR', 'File path must be a non-empty relative path.');
    }

    const segments = cleaned.split('/').filter(Boolean);
    if (segments.length === 0 || segments.some((s) => s === '.' || s === '..' || BLOCKED_SEGMENTS.has(s))) {
      throw new AppError(
        403,
        'PATH_OUTSIDE_WORKSPACE',
        `Path "${relativePath}" contains forbidden or traversal segments.`,
      );
    }

    const normalizedRelative = segments.join('/');
    const absolutePath = path.resolve(wsDir, normalizedRelative);
    if (!absolutePath.startsWith(wsDir + path.sep)) {
      throw new AppError(403, 'PATH_OUTSIDE_WORKSPACE', 'Resolved path escapes workspace sandbox.');
    }
    return { absolutePath, normalizedRelative };
  }

  public async ensureWorkspaceInitialized(
    userId: string,
    workspaceId: string,
    template: StarterTemplateId = 'blank',
    initialFiles?: Array<{ path: string; content: string }>,
  ): Promise<void> {
    const wsDir = this.getWorkspaceDir(userId, workspaceId);
    await fsp.mkdir(wsDir, { recursive: true, mode: 0o700 });

    const filesMap: Record<string, string> = initialFiles && initialFiles.length > 0
      ? Object.fromEntries(initialFiles.map((f) => [f.path, f.content]))
      : STARTER_TEMPLATES[template] ?? STARTER_TEMPLATES.blank;

    for (const [relPath, content] of Object.entries(filesMap)) {
      const { absolutePath } = this.resolveSafeFilePath(userId, workspaceId, relPath);
      await fsp.mkdir(path.dirname(absolutePath), { recursive: true, mode: 0o700 });
      await fsp.writeFile(absolutePath, content, 'utf8');
    }
  }

  public async removeWorkspace(userId: string, workspaceId: string): Promise<void> {
    const wsDir = this.getWorkspaceDir(userId, workspaceId);
    await fsp.rm(wsDir, { recursive: true, force: true });
  }

  public async getWorkspaceSizeBytes(userId: string, workspaceId: string): Promise<number> {
    const wsDir = this.getWorkspaceDir(userId, workspaceId);
    if (!fs.existsSync(wsDir)) return 0;
    let total = 0;
    const walk = async (dir: string) => {
      const entries = await fsp.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (BLOCKED_SEGMENTS.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
        } else if (entry.isFile()) {
          const st = await fsp.stat(full);
          total += st.size;
        }
      }
    };
    await walk(wsDir);
    return total;
  }

  public async listFileTree(userId: string, workspaceId: string): Promise<WorkspaceTreeNode[]> {
    const wsDir = this.getWorkspaceDir(userId, workspaceId);
    await fsp.mkdir(wsDir, { recursive: true, mode: 0o700 });

    const buildTree = async (dir: string, relPrefix: string): Promise<WorkspaceTreeNode[]> => {
      const entries = await fsp.readdir(dir, { withFileTypes: true });
      const sorted = entries
        .filter((e) => !BLOCKED_SEGMENTS.has(e.name))
        .sort((a, b) => {
          if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
          return a.name.localeCompare(b.name);
        });

      const nodes: WorkspaceTreeNode[] = [];
      for (const entry of sorted) {
        const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          nodes.push({
            name: entry.name,
            path: rel,
            type: 'directory',
            children: await buildTree(full, rel),
          });
        } else if (entry.isFile()) {
          const st = await fsp.stat(full);
          nodes.push({
            name: entry.name,
            path: rel,
            type: 'file',
            sizeBytes: st.size,
            language: detectLanguageFromPath(rel),
          });
        }
      }
      return nodes;
    };

    return buildTree(wsDir, '');
  }

  public async readFile(userId: string, workspaceId: string, relativePath: string): Promise<{
    path: string;
    content: string;
    language: string;
    sizeBytes: number;
  }> {
    const { absolutePath, normalizedRelative } = this.resolveSafeFilePath(userId, workspaceId, relativePath);
    if (!fs.existsSync(absolutePath)) {
      throw new AppError(404, 'NOT_FOUND', `File "${normalizedRelative}" not found in workspace.`);
    }
    const st = await fsp.stat(absolutePath);
    if (!st.isFile()) {
      throw new AppError(400, 'VALIDATION_ERROR', `"${normalizedRelative}" is not a file.`);
    }
    if (st.size > MAX_SINGLE_FILE_BYTES) {
      throw new AppError(413, 'VALIDATION_ERROR', `File exceeds ${MAX_SINGLE_FILE_BYTES} bytes limit.`);
    }
    const content = await fsp.readFile(absolutePath, 'utf8');
    return {
      path: normalizedRelative,
      content,
      language: detectLanguageFromPath(normalizedRelative),
      sizeBytes: st.size,
    };
  }

  public async writeFile(
    userId: string,
    workspaceId: string,
    relativePath: string,
    content: string,
    maxRepoSizeMb: number,
  ): Promise<{ path: string; previousContent: string | null; unifiedDiff: string; sizeBytes: number }> {
    const byteSize = Buffer.byteLength(content, 'utf8');
    if (byteSize > MAX_SINGLE_FILE_BYTES) {
      throw new AppError(413, 'VALIDATION_ERROR', `File content exceeds ${MAX_SINGLE_FILE_BYTES} bytes limit.`);
    }

    const currentTotal = await this.getWorkspaceSizeBytes(userId, workspaceId);
    const maxBytes = Math.max(1, maxRepoSizeMb) * 1024 * 1024;
    if (currentTotal + byteSize > maxBytes) {
      throw new AppError(
        403,
        'CODE_STUDIO_QUOTA_EXCEEDED',
        `Workspace storage limit (${maxRepoSizeMb} MB) exceeded for your subscription tier.`,
      );
    }

    const { absolutePath, normalizedRelative } = this.resolveSafeFilePath(userId, workspaceId, relativePath);
    const previousContent = fs.existsSync(absolutePath)
      ? await fsp.readFile(absolutePath, 'utf8')
      : null;

    await fsp.mkdir(path.dirname(absolutePath), { recursive: true, mode: 0o700 });
    await fsp.writeFile(absolutePath, content, 'utf8');

    const unifiedDiff = generateUnifiedDiff(normalizedRelative, previousContent ?? '', content);
    return {
      path: normalizedRelative,
      previousContent,
      unifiedDiff,
      sizeBytes: byteSize,
    };
  }

  public async createDirectory(userId: string, workspaceId: string, relativePath: string): Promise<string> {
    const { absolutePath, normalizedRelative } = this.resolveSafeFilePath(userId, workspaceId, relativePath);
    await fsp.mkdir(absolutePath, { recursive: true, mode: 0o700 });
    return normalizedRelative;
  }

  public async deletePath(userId: string, workspaceId: string, relativePath: string): Promise<void> {
    const { absolutePath, normalizedRelative } = this.resolveSafeFilePath(userId, workspaceId, relativePath);
    if (!fs.existsSync(absolutePath)) {
      throw new AppError(404, 'NOT_FOUND', `Path "${normalizedRelative}" does not exist.`);
    }
    await fsp.rm(absolutePath, { recursive: true, force: true });
  }

  public async searchFiles(userId: string, workspaceId: string, query: string): Promise<SearchMatch[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const needle = trimmed.toLowerCase();
    const wsDir = this.getWorkspaceDir(userId, workspaceId);
    if (!fs.existsSync(wsDir)) return [];

    const matches: SearchMatch[] = [];
    const walk = async (dir: string, relPrefix: string) => {
      if (matches.length >= 100) return;
      const entries = await fsp.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (matches.length >= 100) break;
        if (BLOCKED_SEGMENTS.has(entry.name)) continue;
        const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full, rel);
        } else if (entry.isFile()) {
          const st = await fsp.stat(full);
          if (st.size > MAX_SINGLE_FILE_BYTES) continue;
          const text = await fsp.readFile(full, 'utf8');
          const lines = text.split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            const currentLine = lines[i] ?? '';
            const idx = currentLine.toLowerCase().indexOf(needle);
            if (idx !== -1) {
              matches.push({
                path: rel,
                line: i + 1,
                column: idx + 1,
                snippet: currentLine.trim().slice(0, 180),
              });
              if (matches.length >= 100) break;
            }
          }
        }
      }
    };
    await walk(wsDir, '');
    return matches;
  }

  public async readAllTextFiles(
    userId: string,
    workspaceId: string,
    maxFiles = 40,
    maxTotalChars = 80_000,
  ): Promise<Array<{ path: string; content: string; language: string }>> {
    const wsDir = this.getWorkspaceDir(userId, workspaceId);
    if (!fs.existsSync(wsDir)) return [];

    const files: Array<{ path: string; content: string; language: string }> = [];
    let totalChars = 0;

    const walk = async (dir: string, relPrefix: string) => {
      if (files.length >= maxFiles || totalChars >= maxTotalChars) return;
      const entries = await fsp.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (files.length >= maxFiles || totalChars >= maxTotalChars) break;
        if (BLOCKED_SEGMENTS.has(entry.name)) continue;
        const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full, rel);
        } else if (entry.isFile()) {
          const st = await fsp.stat(full);
          if (st.size > 128 * 1024) continue;
          const content = await fsp.readFile(full, 'utf8');
          const remaining = maxTotalChars - totalChars;
          const clipped = content.length > remaining ? content.slice(0, remaining) : content;
          totalChars += clipped.length;
          files.push({ path: rel, content: clipped, language: detectLanguageFromPath(rel) });
        }
      }
    };
    await walk(wsDir, '');
    return files;
  }

  /**
   * Executes an allowlisted build/test/lint command strictly inside the isolated user workspace
   * with shell:false, zero inherited host secrets, timeout enforcement, and real exit codes.
   */
  public async executeAllowedCommand(
    userId: string,
    workspaceId: string,
    rawCommand: string,
    timeoutSec: number,
  ): Promise<SandboxCommandResult & { runType: 'SANDBOX_BUILD' | 'SANDBOX_TEST' | 'SANDBOX_LINT' | 'SANDBOX_CMD' }> {
    const parsed = parseAllowedSandboxCommand(rawCommand);
    const wsDir = this.getWorkspaceDir(userId, workspaceId);
    if (!fs.existsSync(wsDir)) {
      throw new AppError(404, 'NOT_FOUND', 'Workspace directory is not initialized.');
    }

    // Minimal sanitized environment — NEVER passes GEMINI_API_KEY, DATABASE_URL, SESSION_SECRET, or GitHub tokens!
    const safeEnv: NodeJS.ProcessEnv = {
      PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
      HOME: wsDir,
      TMPDIR: wsDir,
      NODE_ENV: 'test',
      PYTHONDONTWRITEBYTECODE: '1',
      PYTHONPATH: wsDir,
      LANG: 'C.UTF-8',
    };

    const startedAt = Date.now();

    return new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let timedOut = false;

      const child = spawn(parsed.binary, parsed.args, {
        cwd: wsDir,
        env: safeEnv,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      const timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGKILL');
      }, Math.max(2, timeoutSec) * 1000);

      child.stdout.on('data', (chunk: Buffer) => {
        if (stdout.length < MAX_OUTPUT_BYTES) {
          stdout += chunk.toString('utf8').slice(0, MAX_OUTPUT_BYTES - stdout.length);
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < MAX_OUTPUT_BYTES) {
          stderr += chunk.toString('utf8').slice(0, MAX_OUTPUT_BYTES - stderr.length);
        }
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        const durationMs = Date.now() - startedAt;
        const safeErr = redactSensitiveText(err.message);
        resolve({
          command: parsed.normalized,
          argv: [parsed.binary, ...parsed.args],
          runType: parsed.runType,
          exitCode: 127,
          timedOut: false,
          durationMs,
          stdout: redactSensitiveText(stdout),
          stderr: safeErr,
          passed: false,
          diagnostics: parseDiagnosticsFromOutput(safeErr),
        });
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        const durationMs = Date.now() - startedAt;
        const exitCode = timedOut ? 124 : (code ?? 1);
        const cleanStdout = redactSensitiveText(stdout);
        const cleanStderr = redactSensitiveText(stderr);
        const combined = `${cleanStdout}\n${cleanStderr}`;
        resolve({
          command: parsed.normalized,
          argv: [parsed.binary, ...parsed.args],
          runType: parsed.runType,
          exitCode,
          timedOut,
          durationMs,
          stdout: cleanStdout,
          stderr: cleanStderr,
          passed: !timedOut && exitCode === 0,
          diagnostics: parseDiagnosticsFromOutput(combined),
        });
      });
    });
  }
}
