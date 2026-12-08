import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import type { ApiRequest, ApiResponse } from './lib/http.ts';
import authSessionHandler from './api/auth/session.ts';
import healthHandler from './api/health.ts';
import oauthGoogleCallbackHandler from './api/oauth/google/callback.ts';
import oauthGoogleDisconnectHandler from './api/oauth/google/disconnect.ts';
import oauthGoogleStartHandler from './api/oauth/google/start.ts';
import sheetsConfigHandler from './api/sheets/config.ts';
import sheetsLiveHandler from './api/sheets/live.ts';
import sheetsStatusHandler from './api/sheets/status.ts';
import sheetsSyncHandler from './api/sheets/sync.ts';
import sheetsTestHandler from './api/sheets/test.ts';

const ROOT_DIR = path.resolve(process.cwd());

function wrapHandler(fn: (req: ApiRequest, res: ApiResponse) => Promise<void>) {
  return (req: Request, res: Response, next: (err?: unknown) => void) => {
    fn(req as unknown as ApiRequest, res as unknown as ApiResponse).catch(next);
  };
}

export async function createAppServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.all('/api/health', wrapHandler(healthHandler));
  app.all('/api/auth/session', wrapHandler(authSessionHandler));
  app.all('/api/oauth/google/start', wrapHandler(oauthGoogleStartHandler));
  app.all('/api/oauth/google/callback', wrapHandler(oauthGoogleCallbackHandler));
  app.all('/api/oauth/google/disconnect', wrapHandler(oauthGoogleDisconnectHandler));
  app.all('/api/sheets/status', wrapHandler(sheetsStatusHandler));
  app.all('/api/sheets/config', wrapHandler(sheetsConfigHandler));
  app.all('/api/sheets/test', wrapHandler(sheetsTestHandler));
  app.all('/api/sheets/sync', wrapHandler(sheetsSyncHandler));
  app.all('/api/sheets/live', wrapHandler(sheetsLiveHandler));

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  return app;
}

const isMainEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isMainEntry) {
  const port = Number(process.env.PORT || 3000);
  createAppServer()
    .then((app) => {
      app.listen(port, '0.0.0.0', () => {
        console.log(`GoSolid Transport BI server listening on http://0.0.0.0:${port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start GoSolid server:', err);
      process.exit(1);
    });
}
