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
});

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
  };
}
