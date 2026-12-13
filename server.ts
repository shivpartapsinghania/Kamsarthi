import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { config, validateEnvironment } from './src/server/config/env.ts';
import { createKaamSaathiServer } from './src/server/app.ts';
import { db } from './src/server/database/db.ts';
import { closeDatabaseConnections } from './src/server/database/supabase.ts';
import { BackgroundJobService } from './src/server/services/backgroundJobs.ts';
import { logger } from './src/server/services/logger.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrap() {
  // Validate required environment variables (fails securely in production if missing)
  const envCheck = validateEnvironment(config.isProduction);
  for (const warning of envCheck.warnings) {
    logger.warn(`[EnvCheck] ${warning}`, { context: 'Bootstrap' });
  }

  // Hydrate persistent state from PostgreSQL / Supabase / Dev Store
  await db.initializeFromRemote();

  // Initialize background scheduler registry (webhook-first in production)
  BackgroundJobService.init();

  const { app, server, close } = createKaamSaathiServer();

  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');
    if (!fs.existsSync(indexHtmlPath)) {
      throw new Error(
        `Production frontend bundle missing at ${indexHtmlPath}. Run "npm run build" before "npm start".`
      );
    }

    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(indexHtmlPath);
    });
  }

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`Received ${signal}. Starting graceful shutdown...`, { context: 'ServerShutdown' });
    try {
      BackgroundJobService.shutdown();
      await close();
      await closeDatabaseConnections();
      logger.info('Graceful shutdown completed cleanly.', { context: 'ServerShutdown' });
      process.exit(0);
    } catch (err) {
      logger.error('Error during graceful shutdown', err, { context: 'ServerShutdown' });
      process.exit(1);
    }
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  server.listen(config.port, '0.0.0.0', () => {
    logger.info(
      `KaamSaathi AI server + WebSocket running on port ${config.port} [backend=${db.getStorageBackend()}, env=${config.nodeEnv}]`,
      { context: 'ServerBootstrap' }
    );
  });
}

bootstrap().catch((err) => {
  logger.error('Fatal server startup failure', err, { context: 'ServerBootstrap' });
  process.exit(1);
});
