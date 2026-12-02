import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');

const TABLES_FK_SAFE_ORDER = [
  'announcements',
  'user_blocks',
  'reports',
  'notifications',
  'notification_preferences',
  'messages',
  'item_claims',
  'conversations',
  'lost_items',
  'found_items',
  'password_resets',
  'admin_roles',
  'users',
  'campus_locations',
  'categories',
];

let cachedModulesPromise = null;

async function loadServerModules() {
  if (!cachedModulesPromise) {
    cachedModulesPromise = (async () => {
      const { register } = await import('tsx/esm/api');
      const unregister = register();
      try {
        const [appMod, dbMod, expressMod] = await Promise.all([
          import('../../server/app.ts'),
          import('../../server/db.ts'),
          import('express'),
        ]);
        return {
          createCampusApp: appMod.createCampusApp,
          createDatabase: dbMod.createDatabase,
          express: expressMod.default,
        };
      } finally {
        unregister();
      }
    })();
  }
  return cachedModulesPromise;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function rmDirWithRetry(dirPath, attempts = 15, delayMs = 100) {
  if (!dirPath || !fs.existsSync(dirPath)) return;
  let lastErr = null;
  for (let i = 0; i < attempts; i++) {
    try {
      fs.rmSync(dirPath, { recursive: true, force: true });
      if (!fs.existsSync(dirPath)) return;
    } catch (err) {
      lastErr = err;
    }
    await sleep(delayMs);
  }
  if (fs.existsSync(dirPath) && lastErr) {
    throw lastErr;
  }
}

function clearDirectoryContents(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
    return;
  }
  for (const entry of fs.readdirSync(dirPath)) {
    fs.rmSync(path.join(dirPath, entry), { recursive: true, force: true });
  }
}

export async function startTestServer(options = {}) {
  const indexHtmlPath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error(
      `Built frontend not found at "${indexHtmlPath}". Run "npm.cmd run build" before running E2E tests.`
    );
  }

  const prevNodeEnv = process.env.NODE_ENV;
  const targetNodeEnv = options.nodeEnv ?? 'test';
  process.env.NODE_ENV = targetNodeEnv;

  const { createCampusApp, createDatabase, express } = await loadServerModules();

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-lf-e2e-'));
  const dbPath = path.join(tmpDir, 'campus_lf.db');
  const uploadsDir = path.join(tmpDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const instance = createCampusApp({ dbPath, uploadsDir });

  // Under NODE_ENV !== 'production', server/app.ts skips mounting dist/ so we mount it explicitly here.
  if (targetNodeEnv !== 'production') {
    instance.app.use(express.static(DIST_DIR));
    instance.app.get('/{*splat}', (_req, res) => {
      res.sendFile(indexHtmlPath);
    });
  }

  const sockets = new Set();
  instance.server.on('connection', (sock) => {
    sockets.add(sock);
    sock.on('close', () => sockets.delete(sock));
  });

  await new Promise((resolve, reject) => {
    const onError = (err) => {
      instance.server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      instance.server.off('error', onError);
      resolve();
    };
    instance.server.once('error', onError);
    instance.server.once('listening', onListening);
    instance.server.listen(0, '127.0.0.1');
  });

  const address = instance.server.address();
  if (!address || typeof address === 'string') {
    throw new Error(`Unexpected server address: ${String(address)}`);
  }

  const port = address.port;
  const baseUrl = `http://127.0.0.1:${port}`;
  let closed = false;

  async function resetDb() {
    if (closed) {
      throw new Error('Cannot resetDb() after test server has been closed');
    }
    const deleteSql = [
      'BEGIN;',
      ...TABLES_FK_SAFE_ORDER.map((table) => `DELETE FROM ${table};`),
      'COMMIT;',
    ].join('\n');

    instance.db.exec(deleteSql);

    // Re-run createDatabase(dbPath) to execute seedDatabaseIfEmpty(db) cleanly.
    const seeded = createDatabase(dbPath);
    seeded.close();

    clearDirectoryContents(uploadsDir);
  }

  async function close() {
    if (closed) return;
    closed = true;

    for (const sock of [...sockets]) {
      try {
        sock.destroy();
      } catch {}
    }
    sockets.clear();

    try {
      instance.server.closeAllConnections?.();
    } catch {}

    await instance.close();

    if (prevNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = prevNodeEnv;
    }

    await rmDirWithRetry(tmpDir);
  }

  return {
    baseUrl,
    port,
    dbPath,
    uploadsDir,
    tmpDir,
    resetDb,
    close,
  };
}
