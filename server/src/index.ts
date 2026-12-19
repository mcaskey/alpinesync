import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type Express } from 'express';
import { createDatabase, type AlpineStore } from './db.js';
import { createDownloadsRouter } from './routes/downloads.js';
import { createGroupsRouter } from './routes/groups.js';
import { createOpsRouter } from './routes/ops.js';
import { createResortsRouter } from './routes/resorts.js';
import { createRoutingRouter } from './routes/routing.js';
import { createRunsRouter } from './routes/runs.js';
import { createShareRouter } from './routes/share.js';
import { MountainSimulator } from './simulator.js';
import { AlpineWsHub } from './ws.js';

export interface AppServerOptions {
  dbPath?: string;
  startSimulator?: boolean;
  simulatorIntervalMs?: number;
  clientDistPath?: string;
}

export interface AppServerInstance {
  app: Express;
  server: http.Server;
  db: AlpineStore;
  wsHub: AlpineWsHub;
  simulator: MountainSimulator;
  close: () => Promise<void>;
}

function resolveDefaultClientDist(): string {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(dir, '..', '..', 'client', 'dist'),
    path.resolve(dir, '..', '..', '..', 'client', 'dist'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

export function createAppServer(
  options: AppServerOptions = {},
): AppServerInstance {
  const app = express();
  const server = http.createServer(app);
  const db = createDatabase(options.dbPath);
  const wsHub = new AlpineWsHub(server, db);

  const simulator = new MountainSimulator(db, {
    onMemberUpdate: (groupCode, member) => {
      wsHub.broadcastMemberUpdate(groupCode, member);
    },
    onOpsUpdate: (resortId, edgeId, status) => {
      wsHub.broadcastOpsUpdate(resortId, edgeId, status);
    },
  });

  simulator.seedDefaultGroup();
  if (options.startSimulator) {
    simulator.start(options.simulatorIntervalMs ?? 2500);
  }

  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'alpinesync-server',
      realtimeMode: 'ws',
      simulatorEnabled: simulator.isEnabled(),
      timestampMs: Date.now(),
    });
  });

  app.use('/api', createResortsRouter());
  app.use('/api', createRoutingRouter(db));
  app.use('/api', createGroupsRouter(db, wsHub));
  app.use('/api', createShareRouter(db, wsHub));
  app.use('/api', createOpsRouter(db, wsHub, simulator));
  app.use('/api', createRunsRouter(db));
  app.use('/api', createDownloadsRouter());

  const clientDistPath = options.clientDistPath ?? resolveDefaultClientDist();
  if (fs.existsSync(clientDistPath)) {
    app.use(express.static(clientDistPath));
    const indexHtml = path.join(clientDistPath, 'index.html');
    app.use((req, res, next) => {
      if (
        req.method !== 'GET' ||
        req.path.startsWith('/api') ||
        req.path.startsWith('/ws')
      ) {
        next();
        return;
      }
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
        return;
      }
      next();
    });
  }

  const close = async (): Promise<void> => {
    simulator.stop();
    await wsHub.close();
    await new Promise<void>((resolve, reject) => {
      if (!server.listening) {
        resolve();
        return;
      }
      server.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
    db.close();
  };

  return { app, server, db, wsHub, simulator, close };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const port = Number(process.env.PORT ?? 3001);
  const startSimulator = process.env.ALPINESYNC_SIMULATOR !== 'false';
  const instance = createAppServer({ startSimulator });

  instance.server.listen(port, () => {
    console.log(`AlpineSync server listening on http://localhost:${port}`);
  });

  const shutdown = async () => {
    await instance.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
