import pino from 'pino';
import type { FastifyLoggerOptions } from 'fastify';
import type { PinoLoggerOptions } from 'fastify/types/logger.js';
import type { AppConfig } from './env.js';

export const REDACTED_LOG_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.token',
  '*.tokenHash',
  '*.secret',
  '*.sessionSecret',
  '*.apiKey',
  '*.api_key',
  '*.authorization',
  '*.rawKey',
  '*.GEMINI_API_KEY',
  '*.OPENAI_COMPAT_API_KEY',
  '*.OPENROUTER_API_KEY',
  '*.OPENROUTER_BYOK_ENCRYPTION_SECRET',
  '*.byokKey',
  '*.UPSTREAM_ZHARF_API_KEY',
  '*.databaseUrl',
  '*.DATABASE_URL',
];

export function createLoggerOptions(
  config: Pick<AppConfig, 'logLevel' | 'nodeEnv'>,
): FastifyLoggerOptions & PinoLoggerOptions {
  return {
    level: config.nodeEnv === 'test' ? 'silent' : config.logLevel,
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: REDACTED_LOG_PATHS,
      censor: '[REDACTED]',
    },
    base: {
      service: 'tavana-ai-backend',
      env: config.nodeEnv,
    },
  };
}
