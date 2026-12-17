import { env } from './config/env.js';
import { connectMongoDatabase } from './db/mongo.js';
import { ensureDemoSeed } from './db/seed.js';
import { JobQueueManager } from './services/queue.service.js';
import { createApp } from './app.js';

async function bootstrap() {
  const mongo = await connectMongoDatabase({
    mongodbUri: env.mongodbUri,
    dataDir: env.mongoDataDir
  });

  await ensureDemoSeed();

  const queue = new JobQueueManager();
  await queue.start();

  const app = createApp(queue);
  const server = app.listen(env.port, () => {
    console.log(`[API] Coaching Institute SaaS API (MongoDB) listening on http://localhost:${env.port}`);
  });

  const shutdown = async () => {
    console.log('\n[API] Shutting down gracefully...');
    server.close();
    await queue.stop();
    await mongo.stop();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

bootstrap().catch((err) => {
  console.error('[API] Fatal startup error:', err);
  process.exit(1);
});
