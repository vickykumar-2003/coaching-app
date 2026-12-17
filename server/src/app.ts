import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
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

export function createApp(queue: JobQueueManager) {
  const app = express();

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: env.corsOrigin === '*' ? true : env.corsOrigin, credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: '5mb' }));

  app.get('/health', (_req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ok',
        database: 'mongodb',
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

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'API route not found' }
    });
  });

  app.use(errorHandler);
  return app;
}
