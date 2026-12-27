// Real Chromium verification of the built Cloudflare Pages output (`tmp/cf-pages-dist`)
// with its exact generated `_headers` (including SHA-256 CSP), `functions/index.js`,
// `functions/admin.js`, `functions/game.js`, and genuine `404.html`.
import assert from 'node:assert/strict';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { chromium } from 'playwright';
import { parseCloudflareHeaders, resolveHeadersForPath } from '../server/cf-headers.test.mjs';
import { onRequest as indexHandler } from '../functions/index.js';
import { onRequest as adminHandler } from '../functions/admin.js';
import { onRequest as gameHandler } from '../functions/game.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.ico': 'image/x-icon',
};

const rootDir = resolve('tmp/cf-pages-dist');
assert.ok(existsSync(resolve(rootDir, '_headers')), 'Run `npm run build && npm run cf:prepare` first.');
const rules = parseCloudflareHeaders(readFileSync(resolve(rootDir, '_headers'), 'utf8'));

function serveStatic(res, pathname) {
  const mapped = pathname === '/' ? '/index.html'
    : pathname === '/admin' ? '/admin.html'
      : pathname === '/game' ? '/game.html'
        : pathname;
  const fullPath = resolve(rootDir, '.' + mapped);
  const exists = fullPath.startsWith(rootDir) && existsSync(fullPath) && statSync(fullPath).isFile();
  if (!exists) {
    const h = resolveHeadersForPath(rules, '/404.html');
    res.writeHead(404, { ...h, 'Content-Type': 'text/html; charset=utf-8' });
    createReadStream(resolve(rootDir, '404.html')).pipe(res);
    return;
  }
  const h = resolveHeadersForPath(rules, pathname);
  res.writeHead(200, { ...h, 'Content-Type': MIME[extname(fullPath)] ?? 'application/octet-stream' });
  createReadStream(fullPath).pipe(res);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/api/cardiosim/v1/session') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ user: null, expiresAt: null, demo: false, google: true }));
    return;
  }
  const handler = url.pathname === '/' ? indexHandler
    : url.pathname === '/admin' ? adminHandler
      : url.pathname === '/game' || url.pathname === '/game.html' ? gameHandler
        : null;
  if (handler) {
    let fellThrough = false;
    const cfRes = await handler({
      request: new Request('https://staging.cardiosim.invalid' + url.pathname + url.search, { method: req.method }),
      env: {},
      next: () => { fellThrough = true; return new Response(null); },
    });
    if (!fellThrough) {
      const headers = Object.fromEntries(cfRes.headers.entries());
      res.writeHead(cfRes.status, headers);
      res.end(await cfRes.text());
      return;
    }
  }
  serveStatic(res, url.pathname);
});

await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });

try {
  const context = await browser.newContext();
  await context.route('https://fonts.googleapis.com/**', route => route.abort());
  await context.route('https://fonts.gstatic.com/**', route => route.abort());

  const page = await context.newPage();
  const cspViolations = [];
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));
  page.on('console', msg => {
    if (msg.type() === 'error' && /content security policy/i.test(msg.text())) {
      cspViolations.push(msg.text());
    }
  });
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', e => {
      window.__cspViolations.push(`${e.violatedDirective}: ${e.blockedURI}`);
    });
  });

  // 1. Clean root `/` renders cover -> sign-in without `?backend=1` and with ZERO CSP violations
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  assert.equal(new URL(page.url()).pathname, '/');
  assert.equal(new URL(page.url()).search, '');
  await page.getByRole('button', { name: /START/i }).waitFor({ timeout: 10000 });
  await page.getByRole('button', { name: /START/i }).click();
  await page.locator('[data-login="kku"]').waitFor({ timeout: 10000 });
  assert.equal(await page.locator('[data-backend-local]').count(), 0, 'Guest button must stay removed');
  assert.equal(new URL(page.url()).search, '', 'URL must stay clean without ?backend=1');

  // 2. Tampered query params (`?backend=2`, `?backend=1`, `?debug=true`, `?backend-admin=2`) redirect to clean `/`
  for (const tampered of ['/?backend=2', '/?backend=1', '/?backend=0', '/?backend-admin=2', '/?debug=true']) {
    await page.goto(origin + tampered, { waitUntil: 'domcontentloaded' });
    assert.equal(new URL(page.url()).pathname, '/', `Expected redirect to / for ${tampered}`);
    assert.equal(new URL(page.url()).search, '', `Expected clean query string for ${tampered}`);
  }

  // 3. Legacy `/?backend-admin=1` redirects to clean `/admin` and renders AdminDashboard signed-out guard linking to `/`
  await page.goto(origin + '/?backend-admin=1', { waitUntil: 'domcontentloaded' });
  assert.equal(new URL(page.url()).pathname, '/admin');
  assert.equal(new URL(page.url()).search, '');
  await page.locator('[data-testid="admin-dashboard"]').waitFor({ timeout: 10000 });
  const backHref = await page.locator('.ca-bar a.ca-btn').getAttribute('href');
  assert.equal(backHref, '/', 'Admin back link must point to clean `/` on strict auth');

  // 4. Unauthenticated `/game` (even with `&backend=2&debug=true`) redirects to clean `/`
  await page.goto(origin + '/game?case=case-01&from=web&backend=2&debug=true', { waitUntil: 'domcontentloaded' });
  assert.equal(new URL(page.url()).pathname, '/');
  assert.equal(new URL(page.url()).search, '');

  // 5. `/?research=1` and missing assets return genuine HTTP 404
  const researchRes = await fetch(origin + '/?research=1', { redirect: 'manual' });
  assert.equal(researchRes.status, 404);
  const missingAssetRes = await fetch(origin + '/assets/__missing_probe_12345678.js', { redirect: 'manual' });
  assert.equal(missingAssetRes.status, 404);

  const domViolations = await page.evaluate(() => window.__cspViolations);
  assert.deepEqual(domViolations, [], `Unexpected CSP violations: ${JSON.stringify(domViolations)}`);
  assert.deepEqual(cspViolations, [], `Unexpected console CSP errors: ${JSON.stringify(cspViolations)}`);
  assert.deepEqual(pageErrors, [], `Unexpected page errors: ${JSON.stringify(pageErrors)}`);

  console.log(JSON.stringify({ ok: true, checks: 6, cspViolations: 0, pageErrors: 0 }));
} finally {
  await browser.close();
  server.close();
}
