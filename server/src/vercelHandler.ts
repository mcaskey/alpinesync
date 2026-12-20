import cors from 'cors';
import express, { type Express } from 'express';
import { createAuthRouter } from './routes/auth.js';
import { createCopilotRouter } from './routes/copilot.js';
import { createDownloadsRouter } from './routes/downloads.js';
import { createGroupsRouter } from './routes/groups.js';
import { createOpsRouter } from './routes/ops.js';
import { createResortsRouter } from './routes/resorts.js';
import { createRoutingRouter } from './routes/routing.js';
import { createRunsRouter } from './routes/runs.js';
import { createShareRouter } from './routes/share.js';
import { MemoryStore, type MemoryStoreOptions } from './store.js';

export interface VercelAppOptions extends MemoryStoreOptions {
  fetchImpl?: typeof fetch;
}

export function createVercelApp(options: VercelAppOptions = {}): Express {
  const app = express();
  const store = new MemoryStore({
    snapshotPath: options.snapshotPath,
  });

  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'alpinesync-server',
      realtimeMode: 'poll',
      simulatorEnabled: false,
      timestampMs: Date.now(),
    });
  });

  app.use('/api', createAuthRouter(options.fetchImpl));
  app.use('/api', createResortsRouter());
  app.use('/api', createRoutingRouter(store));
  app.use('/api', createGroupsRouter(store));
  app.use('/api', createShareRouter(store));
  app.use('/api', createOpsRouter(store));
  app.use('/api', createRunsRouter(store));
  app.use('/api', createDownloadsRouter(options.fetchImpl));
  app.use('/api/copilot', createCopilotRouter({ fetchImpl: options.fetchImpl }));

  return app;
}

const app = createVercelApp();
export default app;
