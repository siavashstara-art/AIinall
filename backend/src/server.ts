import 'dotenv/config';
import { buildBackendApp } from './app.js';

async function start(): Promise<void> {
  const { app, config, store, services } = await buildBackendApp();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, 'Graceful shutdown initiated');
    try {
      await app.close();
      await store.close();
      app.log.info('Shutdown completed cleanly');
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'Error during graceful shutdown');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: config.port, host: config.host });
  services.sweeper.start(config.sweeper.intervalMs);
  void services.sweeper
    .runOnce()
    .then((summary) => {
      app.log.info(
        {
          releasedPreDispatchCount: summary.releasedPreDispatchCount,
          markedUnknownInFlightCount: summary.markedUnknownInFlightCount,
          errorCount: summary.errors.length,
        },
        'Startup stale-request recovery pass completed',
      );
    })
    .catch((err) => {
      app.log.error(
        { error: err instanceof Error ? err.message : 'unknown_error' },
        'Startup stale-request recovery pass failed',
      );
    });
  app.log.info(
    {
      host: config.host,
      port: config.port,
      storage: store.driverName,
      sweeperIntervalMs: config.sweeper.intervalMs,
    },
    'TAVANA AI backend listening',
  );
}

start().catch((err) => {
  console.error('Fatal startup error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
