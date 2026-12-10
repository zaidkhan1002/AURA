import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { env } from './config/env';
import { initDatabase } from './config/database';
import { seedDatabase } from './config/seed';
import { registerEventHandlers } from './events/registerEventHandlers';
import v1Routes from './routes/v1';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

let dbInitPromise: Promise<unknown> | null = null;

function ensureDatabaseInitialized() {
  if (!dbInitPromise) {
    dbInitPromise = (async () => {
      const prisma = await initDatabase();
      if (process.env.NODE_ENV !== 'test') {
        const userCount = await prisma.user.count();
        if (userCount === 0) {
          await seedDatabase(prisma);
        }
      }
      return prisma;
    })().catch((err) => {
      dbInitPromise = null;
      throw err;
    });
  }
  return dbInitPromise;
}

export function createApp() {
  registerEventHandlers();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Ensure DB connection is initialized even in serverless runtimes where server.listen() is skipped
  app.use(async (_req, _res, next) => {
    try {
      await ensureDatabaseInitialized();
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use('/uploads', express.static(env.uploadDir));
  app.use('/api/v1', v1Routes);

  // Serve compiled frontend SPA in single-origin self-hosted mode (skipped on Vercel where frontend service handles '/')
  const frontendDist = path.resolve(process.cwd(), '../frontend/dist');
  if (!process.env.VERCEL && fs.existsSync(frontendDist) && process.env.NODE_ENV !== 'test') {
    app.use(express.static(frontendDist));
    app.get(/^\/(?!api|uploads|ws).*/, (_req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
