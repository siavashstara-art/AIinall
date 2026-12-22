import crypto from 'node:crypto';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().min(1).default('127.0.0.1'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3000,http://127.0.0.1:3000'),
  RATE_LIMIT_MAX_PER_MIN: z.coerce.number().int().min(5).max(10000).default(120),
  BACKEND_STORAGE_DRIVER: z.enum(['prisma', 'memory']).default('prisma'),
  // Independent Gemini provider configuration (server-side only)
  GEMINI_ENABLED: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
  // Independent OpenAI-compatible provider configuration (server-side only)
  OPENAI_COMPAT_ENABLED: z.string().optional(),
  OPENAI_COMPAT_PROVIDER_CODE: z.string().optional(),
  OPENAI_COMPAT_DISPLAY_NAME: z.string().optional(),
  OPENAI_COMPAT_BASE_URL: z.string().optional(),
  OPENAI_COMPAT_API_KEY: z.string().optional(),
  OPENAI_COMPAT_MODEL: z.string().optional(),
  OPENAI_COMPAT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).optional(),
  // Independent OpenRouter gateway configuration (server-side only)
  OPENROUTER_ENABLED: z.string().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_BASE_URL: z.string().optional(),
  OPENROUTER_DEFAULT_MODEL: z.string().optional(),
  OPENROUTER_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).optional(),
  OPENROUTER_HTTP_REFERER: z.string().optional(),
  OPENROUTER_APP_TITLE: z.string().optional(),
  OPENROUTER_AUTO_ROUTER_ENABLED: z.string().optional(),
  OPENROUTER_BYOK_ENABLED: z.string().optional(),
  OPENROUTER_BYOK_MONTHLY_FREE_USD_CENTS: z.coerce.number().int().min(0).optional(),
  OPENROUTER_BYOK_FEE_BPS: z.coerce.number().int().min(0).max(5000).optional(),
  OPENROUTER_BYOK_ENCRYPTION_SECRET: z.string().optional(),
  OPENROUTER_ZDR_REQUIRED: z.string().optional(),
  OPENROUTER_DATA_COLLECTION: z.enum(['allow', 'deny']).optional(),
  OPENROUTER_PROVIDER_ORDER: z.string().optional(),
  OPENROUTER_ALLOWED_PROVIDERS: z.string().optional(),
  OPENROUTER_IGNORED_PROVIDERS: z.string().optional(),
  OPENROUTER_MODEL_CACHE_TTL_MS: z.coerce.number().int().min(1000).max(86_400_000).optional(),
  // Independent Nabeghe Iranian API gateway configuration (server-side only)
  NABEGHE_ENABLED: z.string().optional(),
  NABEGHE_API_KEY: z.string().optional(),
  NABEGHE_BASE_URL: z.string().optional(),
  NABEGHE_DEFAULT_MODEL: z.string().optional(),
  NABEGHE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).optional(),
  // Telegram Bot & Webhook configuration (server-side only)
  TELEGRAM_ENABLED: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),
  TELEGRAM_WEBHOOK_URL: z.string().optional(),
  // Unified Storage configuration
  STORAGE_DIR: z.string().optional(),
  STORAGE_MAX_FILE_SIZE_BYTES: z.coerce.number().int().min(1024).max(50 * 1024 * 1024).optional(),
  // Zarinpal Payment Gateway configuration (server-side only)
  ZARINPAL_SANDBOX: z.string().optional(),
  ZARINPAL_MERCHANT_ID: z.string().optional(),
  ZARINPAL_WEBHOOK_SECRET: z.string().optional(),
  // Optional stale request sweeper tuning
  SWEEPER_INTERVAL_MS: z.coerce.number().int().min(5000).max(3_600_000).optional(),
  SWEEPER_PRE_DISPATCH_STALE_MS: z.coerce.number().int().min(1000).max(86_400_000).optional(),
  SWEEPER_IN_FLIGHT_DEADLINE_MS: z.coerce.number().int().min(1000).max(86_400_000).optional(),
});

export interface GeminiProviderConfig {
  enabled: boolean;
  apiKey: string | undefined;
  defaultModel: string;
}

export interface OpenAICompatibleProviderConfig {
  enabled: boolean;
  providerCode: string;
  displayName: string;
  baseUrl: string | undefined;
  apiKey: string | undefined;
  defaultModel: string | undefined;
  timeoutMs: number;
}

export interface OpenRouterProviderConfig {
  enabled: boolean;
  apiKey: string | undefined;
  baseUrl: string;
  defaultModel: string | undefined;
  timeoutMs: number;
  httpReferer: string | undefined;
  appTitle: string | undefined;
  autoRouterEnabled: boolean;
  byokEnabled: boolean;
  byokMonthlyFreeUsdCents: number;
  byokFeeBps: number;
  byokEncryptionSecret: string | undefined;
  zdrRequired: boolean;
  dataCollection: 'allow' | 'deny';
  providerOrder: string[];
  allowedProviders: string[];
  ignoredProviders: string[];
  modelCacheTtlMs: number;
}

export interface NabegheProviderConfig {
  enabled: boolean;
  apiKey: string | undefined;
  baseUrl: string;
  defaultModel: string;
  timeoutMs: number;
}

export interface TelegramIntegrationConfig {
  enabled: boolean;
  botToken: string | undefined;
  webhookSecret: string | undefined;
  webhookUrl: string | undefined;
}

export interface StorageConfig {
  storageDir: string;
  maxFileSizeBytes: number;
}

export interface ZarinpalPaymentConfig {
  isSandbox: boolean;
  merchantId: string | undefined;
  webhookSecret: string | undefined;
}

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  host: string;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  databaseUrl: string | undefined;
  sessionSecret: string;
  sessionTtlMs: number;
  corsAllowedOrigins: string[];
  rateLimitMaxPerMin: number;
  storageDriver: 'prisma' | 'memory';
  providers: {
    gemini: GeminiProviderConfig;
    openaiCompatible: OpenAICompatibleProviderConfig;
    openrouter: OpenRouterProviderConfig;
    nabeghe: NabegheProviderConfig;
  };
  telegram: TelegramIntegrationConfig;
  storage: StorageConfig;
  zarinpal: ZarinpalPaymentConfig;
  sweeper: {
    intervalMs: number;
    preDispatchStaleMs: number;
    inFlightDeadlineMs: number;
  };
}

function parseOptionalBoolean(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return defaultValue;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return defaultValue;
}

function sanitizeOptionalString(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function loadConfig(rawEnv: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const data = parsed.data;

  if (data.NODE_ENV === 'production') {
    if (!data.SESSION_SECRET || data.SESSION_SECRET.length < 32) {
      throw new Error('SESSION_SECRET must be set to at least 32 characters in production.');
    }
    if (data.BACKEND_STORAGE_DRIVER === 'prisma' && !data.DATABASE_URL) {
      throw new Error('DATABASE_URL is required when BACKEND_STORAGE_DRIVER=prisma in production.');
    }
  }

  const sessionSecret =
    data.SESSION_SECRET && data.SESSION_SECRET.length >= 16
      ? data.SESSION_SECRET
      : crypto.randomBytes(32).toString('hex');

  const corsAllowedOrigins = data.CORS_ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== '*');

  if (corsAllowedOrigins.length === 0) {
    throw new Error('CORS_ALLOWED_ORIGINS must contain at least one explicit origin (wildcard "*" is forbidden).');
  }

  const geminiApiKey = sanitizeOptionalString(data.GEMINI_API_KEY);
  const geminiEnabled = parseOptionalBoolean(data.GEMINI_ENABLED, Boolean(geminiApiKey));

  const openAiBaseUrl = sanitizeOptionalString(data.OPENAI_COMPAT_BASE_URL);
  const openAiApiKey = sanitizeOptionalString(data.OPENAI_COMPAT_API_KEY);
  const openAiModel = sanitizeOptionalString(data.OPENAI_COMPAT_MODEL);
  const openAiEnabled = parseOptionalBoolean(
    data.OPENAI_COMPAT_ENABLED,
    Boolean(openAiBaseUrl || openAiApiKey || openAiModel),
  );

  const parseCsvSlugs = (raw: string | undefined): string[] =>
    raw
      ? raw
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
      : [];

  const openRouterApiKey = sanitizeOptionalString(data.OPENROUTER_API_KEY);
  const openRouterEnabled = parseOptionalBoolean(
    data.OPENROUTER_ENABLED,
    Boolean(openRouterApiKey),
  );

  return {
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    host: data.HOST,
    logLevel: data.LOG_LEVEL,
    databaseUrl: data.DATABASE_URL,
    sessionSecret,
    sessionTtlMs: data.SESSION_TTL_HOURS * 60 * 60 * 1000,
    corsAllowedOrigins,
    rateLimitMaxPerMin: data.RATE_LIMIT_MAX_PER_MIN,
    storageDriver: data.BACKEND_STORAGE_DRIVER,
    providers: {
      gemini: {
        enabled: geminiEnabled,
        apiKey: geminiApiKey,
        defaultModel: sanitizeOptionalString(data.GEMINI_MODEL) ?? 'gemini-4-hydrogen',
      },
      openaiCompatible: {
        enabled: openAiEnabled,
        providerCode: sanitizeOptionalString(data.OPENAI_COMPAT_PROVIDER_CODE) ?? 'openai-compatible',
        displayName: sanitizeOptionalString(data.OPENAI_COMPAT_DISPLAY_NAME) ?? 'OpenAI-Compatible Provider',
        baseUrl: openAiBaseUrl,
        apiKey: openAiApiKey,
        defaultModel: openAiModel,
        timeoutMs: data.OPENAI_COMPAT_TIMEOUT_MS ?? 30000,
      },
      openrouter: {
        enabled: openRouterEnabled,
        apiKey: openRouterApiKey,
        baseUrl: sanitizeOptionalString(data.OPENROUTER_BASE_URL) ?? 'https://openrouter.ai/api/v1',
        defaultModel: sanitizeOptionalString(data.OPENROUTER_DEFAULT_MODEL),
        timeoutMs: data.OPENROUTER_TIMEOUT_MS ?? 30000,
        httpReferer: sanitizeOptionalString(data.OPENROUTER_HTTP_REFERER),
        appTitle: sanitizeOptionalString(data.OPENROUTER_APP_TITLE) ?? 'AIinALL',
        autoRouterEnabled: parseOptionalBoolean(data.OPENROUTER_AUTO_ROUTER_ENABLED, false),
        byokEnabled: parseOptionalBoolean(data.OPENROUTER_BYOK_ENABLED, false),
        byokMonthlyFreeUsdCents: data.OPENROUTER_BYOK_MONTHLY_FREE_USD_CENTS ?? 2_500_000,
        byokFeeBps: data.OPENROUTER_BYOK_FEE_BPS ?? 500,
        byokEncryptionSecret: sanitizeOptionalString(data.OPENROUTER_BYOK_ENCRYPTION_SECRET),
        zdrRequired: parseOptionalBoolean(data.OPENROUTER_ZDR_REQUIRED, false),
        dataCollection: data.OPENROUTER_DATA_COLLECTION ?? 'deny',
        providerOrder: parseCsvSlugs(data.OPENROUTER_PROVIDER_ORDER),
        allowedProviders: parseCsvSlugs(data.OPENROUTER_ALLOWED_PROVIDERS),
        ignoredProviders: parseCsvSlugs(data.OPENROUTER_IGNORED_PROVIDERS),
        modelCacheTtlMs: data.OPENROUTER_MODEL_CACHE_TTL_MS ?? 3_600_000,
      },
      nabeghe: {
        enabled: parseOptionalBoolean(data.NABEGHE_ENABLED, Boolean(data.NABEGHE_API_KEY)),
        apiKey: sanitizeOptionalString(data.NABEGHE_API_KEY),
        baseUrl: sanitizeOptionalString(data.NABEGHE_BASE_URL) ?? 'https://nabegheapi.ir/v1',
        defaultModel: sanitizeOptionalString(data.NABEGHE_DEFAULT_MODEL) ?? 'gpt-4o-mini',
        timeoutMs: data.NABEGHE_TIMEOUT_MS ?? 30000,
      },
    },
    telegram: {
      enabled: parseOptionalBoolean(data.TELEGRAM_ENABLED, Boolean(data.TELEGRAM_BOT_TOKEN)),
      botToken: sanitizeOptionalString(data.TELEGRAM_BOT_TOKEN),
      webhookSecret: sanitizeOptionalString(data.TELEGRAM_WEBHOOK_SECRET),
      webhookUrl: sanitizeOptionalString(data.TELEGRAM_WEBHOOK_URL),
    },
    storage: {
      storageDir: sanitizeOptionalString(data.STORAGE_DIR) ?? './storage_uploads',
      maxFileSizeBytes: data.STORAGE_MAX_FILE_SIZE_BYTES ?? 20 * 1024 * 1024,
    },
    zarinpal: {
      isSandbox: parseOptionalBoolean(data.ZARINPAL_SANDBOX, true),
      merchantId: sanitizeOptionalString(data.ZARINPAL_MERCHANT_ID),
      webhookSecret: sanitizeOptionalString(data.ZARINPAL_WEBHOOK_SECRET),
    },
    sweeper: {
      intervalMs: data.SWEEPER_INTERVAL_MS ?? 60_000,
      preDispatchStaleMs: data.SWEEPER_PRE_DISPATCH_STALE_MS ?? 5 * 60_000,
      inFlightDeadlineMs: data.SWEEPER_IN_FLIGHT_DEADLINE_MS ?? 2 * 60_000,
    },
  };
}
