import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { env } from './config/env';
import { registerEventHandlers } from './events/registerEventHandlers';
import v1Routes from './routes/v1';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

export function createApp() {
  registerEventHandlers();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use('/uploads', express.static(env.uploadDir));
  app.use('/api/v1', v1Routes);

  // Serve compiled frontend SPA in single-origin production mode if present
  const frontendDist = path.resolve(process.cwd(), '../frontend/dist');
  if (fs.existsSync(frontendDist) && process.env.NODE_ENV !== 'test') {
    app.use(express.static(frontendDist));
    app.get(/^\/(?!api|uploads|ws).*/, (_req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
