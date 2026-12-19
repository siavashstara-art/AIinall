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
    },
  };
}
