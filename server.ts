import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBackendApp } from './backend/src/app.ts';
import {
  formatClearOAuthStateCookie,
  GITHUB_STATE_COOKIE_NAME,
  parseCookieHeader,
  renderOAuthCallbackHtml,
} from './backend/src/modules/code-studio/github.ts';
import { loadConfig } from './backend/src/modules/configuration/env.ts';
import { createGeminiProviderIfConfigured } from './backend/src/modules/providers/gemini-adapter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer(): Promise<void> {
  const port = Number.parseInt(process.env.PORT || '3000', 10);
  const isProd = process.env.NODE_ENV === 'production';

  // Authoritative PostgreSQL is used whenever DATABASE_URL is configured;
  // otherwise fall back transparently to InMemoryTransactionalStore for preview execution.
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
  const storageDriver =
    process.env.BACKEND_STORAGE_DRIVER === 'memory' || !hasDatabaseUrl ? 'memory' : 'prisma';

  const allowedOrigins = new Set<string>([
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);
  if (process.env.APP_URL) {
    try {
      allowedOrigins.add(new URL(process.env.APP_URL).origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }
  if (process.env.CORS_ALLOWED_ORIGINS) {
    for (const o of process.env.CORS_ALLOWED_ORIGINS.split(',')) {
      const trimmed = o.trim();
      if (trimmed && trimmed !== '*') allowedOrigins.add(trimmed);
    }
  }

  const backendConfig = loadConfig({
    ...process.env,
    NODE_ENV: isProd ? 'production' : 'development',
    BACKEND_STORAGE_DRIVER: storageDriver,
    CORS_ALLOWED_ORIGINS: [...allowedOrigins].join(','),
    // In dev/preview without explicit SESSION_SECRET, let loadConfig generate ephemeral crypto secret
    ...(isProd && !process.env.SESSION_SECRET ? { NODE_ENV: 'development' } : {}),
  });

  const backend = await buildBackendApp({
    config: backendConfig,
    seedDefaults: storageDriver === 'memory',
  });

  // Register real Gemini Interactions API provider automatically when GEMINI_API_KEY is configured
  const geminiAdapter = createGeminiProviderIfConfigured(process.env);
  if (geminiAdapter) {
    backend.services.providers.register(geminiAdapter);
  }

  await backend.app.ready();

  const app = express();
  app.set('trust proxy', 1);

  // GitHub OAuth 2.0 popup callback endpoints (with and without trailing slash)
  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    try {
      const cookies = parseCookieHeader(req.headers.cookie);
      const outcome = await backend.services.codeStudio.github.completeOAuthCallback({
        code: typeof req.query['code'] === 'string' ? req.query['code'] : undefined,
        state: typeof req.query['state'] === 'string' ? req.query['state'] : undefined,
        error: typeof req.query['error'] === 'string' ? req.query['error'] : undefined,
        cookieNonce: cookies[GITHUB_STATE_COOKIE_NAME],
      });

      res.setHeader('Set-Cookie', formatClearOAuthStateCookie());
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(outcome.statusCode).send(
        renderOAuthCallbackHtml({
          success: outcome.success,
          login: outcome.login,
          errorMessage: outcome.errorMessage,
        }),
      );
    } catch (err) {
      res.setHeader('Set-Cookie', formatClearOAuthStateCookie());
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(500).send(
        renderOAuthCallbackHtml({
          success: false,
          errorMessage: err instanceof Error ? err.message : 'Unexpected OAuth callback error.',
        }),
      );
    }
  });

  // Route all /api/v1/* traffic directly through the real Fastify modular monolith
  app.use((req, res, next) => {
    if (req.url.startsWith('/api/v1')) {
      backend.app.server.emit('request', req, res);
      return;
    }
    next();
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
        return;
      }
      res.status(404).send('Frontend build not found. Run npm run build first.');
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(
      `TAVANA AI full-stack server listening on http://0.0.0.0:${port} (storage=${storageDriver}, authoritativePostgreSQL=${storageDriver === 'prisma'})`,
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down TAVANA AI server...`);
    server.close(async () => {
      await backend.app.close();
      await backend.store.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Failed to start TAVANA AI server:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
