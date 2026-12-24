import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import test from 'node:test';
import { verifyLiveStaging } from '../scripts/verify-staging-live.mjs';
import { handleBackendRequest } from './backend-api.mjs';
import { createAuthStartLimiter, createBackendAuth, createClientIpResolver } from './backend-auth.mjs';
import { createBackendStore } from './backend-store.mjs';

test('Phase 5D: verifyLiveStaging validates headers, immutable asset cache, PKCE OAuth start, and disabled demo without creating players', async t => {
  const httpsOrigin = 'https://staging.cardiosim.invalid';
  const host = new URL(httpsOrigin).host;
  const store = createBackendStore(':memory:', { scope: 'demo' });
  const auth = createBackendAuth({
    origin: httpsOrigin,
    limitAuthStart: createAuthStartLimiter(),
    getClientIp: createClientIpResolver('x-forwarded-for'),
    isAdminRevoked: s => store.isAdminRevoked(s),
    google: { clientId: 'staging-client', clientSecret: 'staging-secret' },
  });

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
    res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    res.setHeader('Cache-Control', 'no-store');
    if (req.url.startsWith('/api/cardiosim/v1/')) {
      if (await auth.handleAuthRequest(req, res)) return;
      if (await handleBackendRequest(req, res, { store, origin: httpsOrigin, authenticate: auth.authenticate })) return;
      res.writeHead(404).end();
      return;
    }
    const url = new URL(req.url, httpsOrigin);
    if (url.pathname === '/' && !url.searchParams.has('backend') && !url.searchParams.has('research')) {
      res.writeHead(303, { Location: '/?backend=1' }).end();
      return;
    }
    if (url.searchParams.has('research')) {
      res.writeHead(404).end();
      return;
    }
    if (url.pathname === '/assets/main-AbCd1234.js') {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' }).end();
      return;
    }
    if (url.pathname.startsWith('/assets/')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      .end('<!doctype html><div id="root"></div><script type="module" src="/assets/main-AbCd1234.js"></script>');
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  const { port } = server.address();

  // Route https://staging.cardiosim.invalid/* to the local loopback server with exact Host header
  const localFetcher = (targetUrl, init = {}) => new Promise((resolve, reject) => {
    const u = new URL(targetUrl);
    const req = request({
      host: '127.0.0.1',
      port,
      path: u.pathname + u.search,
      method: init.method ?? 'GET',
      agent: false,
      headers: { host, ...(init.headers ?? {}) },
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        const headers = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          if (Array.isArray(v)) for (const item of v) headers.append(k, item);
          else if (v !== undefined) headers.set(k, v);
        }
        resolve({
          status: res.statusCode,
          headers,
          text: async () => text,
          json: async () => JSON.parse(text),
        });
      });
    });
    req.on('error', reject);
    req.end(init.body);
  });

  const report = await verifyLiveStaging({ origin: httpsOrigin, fetcher: localFetcher });
  assert.equal(report.ok, true, JSON.stringify(report.checks.filter(c => !c.ok)));
  assert.equal(report.passed, 9);
  assert.equal(report.total, 9);
  assert.equal(store.players().total, 0, 'Live verification must never create player records');

  // Non-HTTPS origins must be rejected by default
  await assert.rejects(() => verifyLiveStaging({ origin: 'http://example.invalid' }), /must use https/);
});
