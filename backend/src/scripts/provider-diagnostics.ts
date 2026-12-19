import 'dotenv/config';
import crypto from 'node:crypto';
import {
  classifyProviderError,
  redactSecrets,
  type ProviderAdapter,
} from '../modules/providers/contracts.js';
import {
  createGeminiProviderIfConfigured,
  getGeminiConfigStatus,
} from '../modules/providers/gemini-adapter.js';
import {
  createOpenAICompatibleProviderIfConfigured,
  getOpenAICompatibleConfigStatus,
} from '../modules/providers/openai-compatible-adapter.js';

interface CliOptions {
  live: boolean;
  maxSpendMinor: bigint | null;
  providerFilter: string | null;
  modelOverride: string | null;
  timeoutMs: number;
}

function parseCliArgs(argv: string[]): CliOptions {
  let live = false;
  let maxSpendMinor: bigint | null = null;
  let providerFilter: string | null = null;
  let modelOverride: string | null = null;
  let timeoutMs = 15_000;

  for (const arg of argv) {
    if (arg === '--live') {
      live = true;
    } else if (arg.startsWith('--max-spend-minor=')) {
      const raw = arg.slice('--max-spend-minor='.length).trim();
      if (/^\d+$/.test(raw)) {
        maxSpendMinor = BigInt(raw);
      }
    } else if (arg.startsWith('--provider=')) {
      providerFilter = arg.slice('--provider='.length).trim() || null;
    } else if (arg.startsWith('--model=')) {
      modelOverride = arg.slice('--model='.length).trim() || null;
    } else if (arg.startsWith('--timeout-ms=')) {
      const parsed = Number.parseInt(arg.slice('--timeout-ms='.length).trim(), 10);
      if (Number.isFinite(parsed) && parsed >= 1_000 && parsed <= 60_000) {
        timeoutMs = parsed;
      }
    }
  }

  return { live, maxSpendMinor, providerFilter, modelOverride, timeoutMs };
}

function safeHostOnly(rawUrl: string | undefined): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return '[INVALID_URL]';
  }
}

async function runDiagnostics(): Promise<void> {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.live && (opts.maxSpendMinor === null || opts.maxSpendMinor <= 0n)) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          error:
            'Live provider calls require explicit opt-in with BOTH --live AND --max-spend-minor=<positive integer>.',
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
    return;
  }

  const geminiStatus = getGeminiConfigStatus({
    enabled:
      process.env.GEMINI_ENABLED !== undefined
        ? !['false', '0', 'no'].includes(process.env.GEMINI_ENABLED.trim().toLowerCase())
        : true,
    apiKey: process.env.GEMINI_API_KEY,
    defaultModel: process.env.GEMINI_MODEL,
  });
  const openAiStatus = getOpenAICompatibleConfigStatus({
    enabled:
      process.env.OPENAI_COMPAT_ENABLED !== undefined
        ? !['false', '0', 'no'].includes(process.env.OPENAI_COMPAT_ENABLED.trim().toLowerCase())
        : true,
    providerCode: process.env.OPENAI_COMPAT_PROVIDER_CODE,
    displayName: process.env.OPENAI_COMPAT_DISPLAY_NAME,
    baseUrl: process.env.OPENAI_COMPAT_BASE_URL,
    apiKey: process.env.OPENAI_COMPAT_API_KEY,
    defaultModel: process.env.OPENAI_COMPAT_MODEL,
    requireHttps: process.env.NODE_ENV === 'production',
  });

  const adapters: Array<{
    type: 'gemini' | 'openai-compatible';
    host: string | null;
    credentialPresent: boolean;
    configReady: boolean;
    missingFields: string[];
    issues: string[];
    adapter: ProviderAdapter | null;
  }> = [
    {
      type: 'gemini',
      host: 'https://generativelanguage.googleapis.com',
      credentialPresent: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
      configReady: geminiStatus.ready,
      missingFields: geminiStatus.missingFields,
      issues: geminiStatus.issues,
      adapter: createGeminiProviderIfConfigured(process.env),
    },
    {
      type: 'openai-compatible',
      host: safeHostOnly(process.env.OPENAI_COMPAT_BASE_URL),
      credentialPresent: Boolean(
        process.env.OPENAI_COMPAT_API_KEY && process.env.OPENAI_COMPAT_API_KEY.trim().length > 0,
      ),
      configReady: openAiStatus.ready,
      missingFields: openAiStatus.missingFields,
      issues: openAiStatus.issues,
      adapter: createOpenAICompatibleProviderIfConfigured(process.env),
    },
  ];

  const filtered = opts.providerFilter
    ? adapters.filter(
        (a) => a.type === opts.providerFilter || a.adapter?.providerCode === opts.providerFilter,
      )
    : adapters;

  const results = [];
  for (const entry of filtered) {
    const supportedModels = entry.adapter?.listSupportedModels?.() ?? [];
    const selectedUpstreamModel =
      opts.modelOverride ?? entry.adapter?.defaultModel ?? null;

    if (!opts.live) {
      results.push({
        adapterType: entry.type,
        providerCode: entry.adapter?.providerCode ?? null,
        configuredHost: entry.host,
        credentialPresent: entry.credentialPresent,
        configReady: entry.configReady,
        missingFields: entry.missingFields,
        issues: entry.issues,
        supportedModelIds: [...supportedModels],
        selectedUpstreamModel,
        liveTestExecuted: false,
        note: 'Offline diagnostic mode. Pass --live --max-spend-minor=<N> to send a minimal real request.',
      });
      continue;
    }

    if (!entry.adapter || !entry.configReady || !selectedUpstreamModel) {
      results.push({
        adapterType: entry.type,
        providerCode: entry.adapter?.providerCode ?? null,
        configuredHost: entry.host,
        credentialPresent: entry.credentialPresent,
        configReady: entry.configReady,
        missingFields: entry.missingFields,
        issues: entry.issues,
        supportedModelIds: [...supportedModels],
        selectedUpstreamModel,
        liveTestExecuted: false,
        succeeded: false,
        errorCode: 'PROVIDER_NOT_CONNECTED',
        outcomeUncertain: false,
      });
      continue;
    }

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Diagnostic timeout exceeded.')), opts.timeoutMs);
    timer.unref?.();

    try {
      const response = await entry.adapter.chatComplete({
        requestId: `diag-${crypto.randomUUID()}`,
        correlationId: `diag-${crypto.randomUUID()}`,
        upstreamModelId: selectedUpstreamModel,
        messages: [
          {
            role: 'user',
            content: [{ type: 'text', text: 'Reply with exactly: OK' }],
          },
        ],
        maxOutputTokens: 16,
        stream: false,
        signal: controller.signal,
      });

      results.push({
        adapterType: entry.type,
        providerCode: entry.adapter.providerCode,
        configuredHost: entry.host,
        credentialPresent: entry.credentialPresent,
        supportedModelIds: [...supportedModels],
        selectedUpstreamModel,
        liveTestExecuted: true,
        succeeded: true,
        providerRequestId: response.providerRequestIdReported ?? null,
        usage: response.usage,
        latencyMs: Date.now() - startedAt,
        outcomeUncertain: false,
        maxSpendGuardMinor: opts.maxSpendMinor?.toString() ?? null,
      });
    } catch (err) {
      const classified = classifyProviderError(err, entry.adapter.providerCode, [
        process.env.GEMINI_API_KEY,
        process.env.OPENAI_COMPAT_API_KEY,
      ]);
      results.push({
        adapterType: entry.type,
        providerCode: entry.adapter.providerCode,
        configuredHost: entry.host,
        credentialPresent: entry.credentialPresent,
        supportedModelIds: [...supportedModels],
        selectedUpstreamModel,
        liveTestExecuted: true,
        succeeded: false,
        errorCode: classified.code,
        httpStatus: classified.httpStatus,
        providerRequestId: classified.providerRequestId,
        errorMessage: redactSecrets(classified.message),
        latencyMs: Date.now() - startedAt,
        outcomeUncertain: classified.outcomeUncertain,
        maxSpendGuardMinor: opts.maxSpendMinor?.toString() ?? null,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  console.log(
    JSON.stringify(
      {
        mode: opts.live ? 'LIVE' : 'OFFLINE',
        maxSpendMinor: opts.maxSpendMinor?.toString() ?? null,
        checkedAt: new Date().toISOString(),
        providers: results,
      },
      null,
      2,
    ),
  );
}

void runDiagnostics().catch((err) => {
  console.error(
    JSON.stringify({
      ok: false,
      error: err instanceof Error ? redactSecrets(err.message) : 'unknown_error',
    }),
  );
  process.exitCode = 1;
});
