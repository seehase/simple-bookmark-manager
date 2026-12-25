import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { logger } from './logger.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const { app } = await createApp(config);

  app.listen(config.port, config.host, () => {
    logger.info('SBM server started', {
      version: config.version,
      env: config.nodeEnv,
      host: config.host,
      port: config.port,
      dataDir: config.dataDir,
    });
  });
}

main().catch((err) => {
  logger.error('Failed to start server', {
    message: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
