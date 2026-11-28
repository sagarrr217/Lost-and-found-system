import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { attachAuth, RateLimiter } from './auth.js';
import { createDatabase } from './db.js';
import { setupRealtimeHub, type RealtimeHub } from './realtime.js';
import { createAdminRouter } from './routes/admin.js';
import { createAuthRouter } from './routes/auth.js';
import { createChatRouter } from './routes/chat.js';
import { createClaimsRouter } from './routes/claims.js';
import { createItemsRouter } from './routes/items.js';
import { createNotificationsRouter } from './routes/notifications.js';
import { createUploadsRouter } from './routes/uploads.js';

export interface AppInstance {
  app: express.Express;
  server: http.Server;
  db: DatabaseSync;
  realtime: RealtimeHub;
  close: () => Promise<void>;
}

export function createCampusApp(options?: { dbPath?: string; uploadsDir?: string }): AppInstance {
  const db = createDatabase(options?.dbPath);
  const uploadsDir = options?.uploadsDir ?? path.resolve(process.cwd(), 'server', 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const app = express();
  app.set('trust proxy', 1);
  const server = http.createServer(app);
  const realtime = setupRealtimeHub(server, db);
  const rateLimiter = new RateLimiter();

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use(attachAuth(db));

  // Static uploaded images
  app.use(
    '/uploads',
    express.static(uploadsDir, {
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    })
  );

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', mode: 'local-sqlite-realtime', timestamp: new Date().toISOString() });
  });

  // API routers
  app.use('/api/auth', createAuthRouter(db, rateLimiter));
  app.use('/api/uploads', createUploadsRouter(uploadsDir, rateLimiter));
  app.use('/api', createItemsRouter(db, realtime, rateLimiter));
  app.use('/api/claims', createClaimsRouter(db, realtime, rateLimiter));
  app.use('/api', createChatRouter(db, realtime, rateLimiter));
  app.use('/api/notifications', createNotificationsRouter(db));
  app.use('/api/admin', createAdminRouter(db, realtime));

  // In production, serve built Vite SPA
  const distDir = path.resolve(process.cwd(), 'dist');
  if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Centralized error fallback
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[Server Error]', err);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return {
    app,
    server,
    db,
    realtime,
    close: async () => {
      realtime.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    },
  };
}
