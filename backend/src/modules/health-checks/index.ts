import type { FastifyInstance } from 'fastify';
import type { DataStore } from '../database/types.js';
import type { ProviderRegistry } from '../providers/contracts.js';
import type { StaleRequestSweeper } from '../routing/sweeper.js';

export function registerHealthRoutes(
  app: FastifyInstance,
  store: DataStore,
  providers: ProviderRegistry,
  sweeper?: StaleRequestSweeper,
): void {
  app.get('/api/v1/health/live', async () => {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  });

  app.get('/api/v1/health/ready', async (_req, reply) => {
    const dbHealth = await store.healthCheck();
    const statusCode = dbHealth.healthy ? 200 : 503;
    return reply.status(statusCode).send({
      status: dbHealth.healthy ? 'ready' : 'degraded',
      timestamp: new Date().toISOString(),
      storage: {
        driver: store.driverName,
        authoritative: store.driverName === 'prisma',
        healthy: dbHealth.healthy,
        latencyMs: dbHealth.latencyMs,
      },
      providersConnected: providers.hasConnectedProviders(),
    });
  });

  app.get('/api/v1/health', async (_req, reply) => {
    const [dbHealth, providerReports] = await Promise.all([
      store.healthCheck(),
      providers.getHealthReports(),
    ]);
    const statusCode = dbHealth.healthy ? 200 : 503;
    const sweeperStatus = sweeper?.getStatus() ?? null;
    return reply.status(statusCode).send({
      service: 'tavana-ai-backend',
      status: dbHealth.healthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      storage: {
        driver: store.driverName,
        authoritative: store.driverName === 'prisma',
        healthy: dbHealth.healthy,
        latencyMs: dbHealth.latencyMs,
      },
      providers: providerReports,
      workers: {
        staleRequestSweeper: sweeperStatus
          ? {
              started: sweeperStatus.started,
              running: sweeperStatus.running,
              intervalMs: sweeperStatus.intervalMs,
              lastRunAt: sweeperStatus.lastRunAt,
              totalRuns: sweeperStatus.totalRuns,
            }
          : null,
      },
    });
  });
}
