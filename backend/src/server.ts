import http from 'http';
import { env } from './config/env';
import { initDatabase, closeDatabase } from './config/database';
import { logger } from './config/logger';
import { createApp } from './app';
import { wsHub } from './events/wsHub';

const app = createApp();

async function bootstrap() {
  await initDatabase();
  const server = http.createServer(app);
  wsHub.attach(server);

  server.listen(env.port, () => {
    logger.info(`AURA backend listening on http://localhost:${env.port}`);
  });

  const shutdown = async () => {
    logger.info('Shutting down AURA backend...');
    wsHub.close();
    server.close();
    await closeDatabase();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

// In Vercel serverless runtime, export Express app without calling server.listen()
if (!process.env.VERCEL) {
  bootstrap().catch((err) => {
    logger.error('Failed to start AURA backend', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });
}

export default app;
