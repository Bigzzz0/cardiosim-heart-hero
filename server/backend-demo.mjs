// Synthetic-only loopback harness. Never use it as a production server.
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer as viteServer } from 'vite';
import { createBackendAuth } from './backend-auth.mjs';
import { createBackendStore } from './backend-store.mjs';
import { handleBackendRequest } from './backend-api.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export async function startPrototype({ port = 0, dbPath, seedAdminPreview } = {}) {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo is disabled in production');
  if (seedAdminPreview && dbPath) throw new Error('Preview data requires a temporary database');
  const dir = await mkdtemp(join(tmpdir(), 'cardiosim-backend-'));
  const server = createServer();
  const vite = await viteServer({
    root, cacheDir: join(dir, 'vite'),
    server: { middlewareMode: true, hmr: seedAdminPreview ? { server } : false, allowedHosts: ['127.0.0.1'] },
    appType: 'spa',
  });
  let previewTime;
  const store = createBackendStore(dbPath || join(dir, 'demo.sqlite'), {
    scope: 'demo', now: () => previewTime ?? new Date(),
  });
  let auth, origin;
  server.on('request', async (req, res) => {
    if (!origin || req.headers.host !== new URL(origin).host) {
      res.writeHead(421).end(); return;
    }
    if (seedAdminPreview && req.method === 'GET' && req.url === '/admin-preview') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`<!doctype html><html lang="th"><title>CardioSim · Admin preview</title>
        <p>กำลังเปิดแดชบอร์ดข้อมูลจำลอง…</p>
        <script type="module">
          import { chooseFixture } from '/src/backend/session.ts';
          try {
            await chooseFixture('admin');
            location.replace('/?backend-admin=1');
          } catch {
            location.replace('/?backend=1');
          }
        </script></html>`);
      return;
    }
    if (!req.url?.startsWith('/api/cardiosim/v1/')) {
      vite.middlewares(req, res, () => res.writeHead(404).end()); return;
    }
    try {
      if (await auth.handleAuthRequest(req, res)) return;
      if (await handleBackendRequest(req, res, { store, origin, authenticate: auth.authenticate })) return;
      if (!res.headersSent) res.writeHead(404, { 'Cache-Control': 'no-store' }).end();
    } catch {
      if (!res.headersSent) res.writeHead(500, { 'Cache-Control': 'no-store' }).end();
      else res.destroy();
    }
  });
  const close = async () => {
    const closed = new Promise(resolve => server.close(resolve));
    server.closeAllConnections();
    await Promise.all([closed, vite.close()]);
    store.close();
    await rm(dir, { recursive: true, force: true });
  };
  try {
    seedAdminPreview?.(store, date => { previewTime = date; });
    previewTime = undefined;
    await new Promise((ok, fail) => {
      server.once('error', fail);
      server.listen(port, '127.0.0.1', ok);
    });
    origin = 'http://127.0.0.1:' + server.address().port;
    auth = createBackendAuth({ origin, demo: true });
    return { origin, close };
  } catch (error) {
    await close();
    throw error;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const demo = await startPrototype({ port: Number(process.env.BACKEND_PORT ?? '4179') });
  console.log('CardioSim prototype (synthetic only): ' + demo.origin + '/?backend=1');
  process.once('SIGINT', () => void demo.close());
  process.once('SIGTERM', () => void demo.close());
}
