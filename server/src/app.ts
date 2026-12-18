import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import type { JobQueueManager } from './services/queue.service.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createInstituteRouter } from './routes/institute.routes.js';
import { createBatchRouter } from './routes/batch.routes.js';
import { createStudentRouter } from './routes/student.routes.js';
import { createFeeRouter } from './routes/fee.routes.js';
import { createAttendanceRouter } from './routes/attendance.routes.js';
import { createWhatsappRouter } from './routes/whatsapp.routes.js';
import { createDashboardRouter } from './routes/dashboard.routes.js';
import { createWebhookRouter } from './routes/webhook.routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseCorsOrigin(raw: string): boolean | string[] {
  if (!raw || raw.trim() === '*') return true;
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function createApp(queue: JobQueueManager) {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: parseCorsOrigin(env.corsOrigin), credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: '5mb' }));

  app.get('/health', (_req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    res.status(dbReady ? 200 : 503).json({
      success: dbReady,
      data: {
        status: dbReady ? 'ok' : 'degraded',
        database: 'mongodb',
        dbConnected: dbReady,
        environment: env.nodeEnv,
        timestamp: new Date().toISOString()
      }
    });
  });

  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/institute', createInstituteRouter());
  app.use('/api/v1/batches', createBatchRouter());
  app.use('/api/v1/students', createStudentRouter());
  app.use('/api/v1/fees', createFeeRouter(queue));
  app.use('/api/v1/attendance', createAttendanceRouter(queue));
  app.use('/api/v1/whatsapp', createWhatsappRouter(queue));
  app.use('/api/v1/dashboard', createDashboardRouter());
  app.use('/api/v1/webhooks', createWebhookRouter(queue));

  // Optional single-service production mode: serve built React client if enabled
  const clientDistCandidates = [
    path.resolve(__dirname, '../../../client/dist'),
    path.resolve(process.cwd(), '../client/dist')
  ];
  const clientDist = env.serveClient
    ? clientDistCandidates.find((p) => fs.existsSync(path.join(p, 'index.html')))
    : undefined;

  if (clientDist) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api|\/health).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'API route not found' }
    });
  });

  app.use(errorHandler);
  return app;
}
