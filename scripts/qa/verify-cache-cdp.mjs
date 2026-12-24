// Phase 6A Chrome CDP Cache Verification (local HTTP server applying exact Cloudflare `_headers` rules).
// Uses a fresh persistent Chrome profile with NO request interception so native disk/memory cache is exercised.
import assert from 'node:assert/strict';
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

function parseCloudflareHeaders(content) {
  const rules = [];
  let current = null;
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (!/^\s/.test(rawLine)) {
      current = { pattern: trimmed, operations: [] };
      rules.push(current);
      continue;
    }
    if (trimmed.startsWith('!')) {
      current.operations.push({ type: 'detach', name: trimmed.slice(1).trim().toLowerCase() });
    } else {
      const idx = trimmed.indexOf(':');
      current.operations.push({
        type: 'append',
        name: trimmed.slice(0, idx).trim().toLowerCase(),
        value: trimmed.slice(idx + 1).trim(),
      });
    }
  }
  return rules;
}

function resolveHeadersForPath(rules, pathname) {
  const map = new Map();
  for (const rule of rules) {
    const re = new RegExp('^' + rule.pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    if (!re.test(pathname)) continue;
    for (const op of rule.operations) {
      if (op.type === 'detach') map.delete(op.name);
      else {
        const prev = map.get(op.name);
        map.set(op.name, prev ? `${prev}, ${op.value}` : op.value);
      }
    }
  }
  return Object.fromEntries(map);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

function startStaticWithHeaders(rootDir, headersText) {
  const rules = parseCloudflareHeaders(headersText);
  const hits = new Map();
  return new Promise((resolveServer) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      hits.set(url.pathname, (hits.get(url.pathname) ?? 0) + 1);
      if (url.pathname === '/api/cardiosim/v1/session') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify({ user: null, expiresAt: null, demo: false, google: true }));
        return;
      }
      const pathname = url.pathname === '/' ? '/index.html' : url.pathname === '/game' ? '/game.html' : url.pathname;
      const fullPath = resolve(rootDir, '.' + pathname);
      if (!fullPath.startsWith(resolve(rootDir)) || !existsSync(fullPath) || !statSync(fullPath).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
        res.end('Not found');
        return;
      }
      const cfHeaders = resolveHeadersForPath(rules, url.pathname);
      res.writeHead(200, {
        ...cfHeaders,
        'Content-Type': MIME[extname(fullPath)] ?? 'application/octet-stream',
      });
      createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolveServer({ server, hits, origin: `http://127.0.0.1:${port}` });
    });
  });
}

async function runTwoVisits(label, headersText) {
  const rootDir = resolve('tmp/cf-pages-dist');
  const { server, hits, origin } = await startStaticWithHeaders(rootDir, headersText);
  const profileDir = mkdtempSync(join(tmpdir(), `cardiosim-cache-cdp-${label}-`));
  const executablePath = process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;
  let context;
  try {
    context = await chromium.launchPersistentContext(profileDir, { headless: true, executablePath });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');

    // Seed a valid local Guest handoff so game.html boots normally without request interception
    await page.goto(`${origin}/?backend=1`, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      sessionStorage.setItem('cardiosim.backend.tab.v1', 'guest');
      sessionStorage.setItem('cardiosim.game.return.v1', JSON.stringify({
        student: { studentId: 'cardiosim-guest:prototype', name: 'Guest' },
        telemetry: { student: { studentId: 'cardiosim-guest:prototype', name: 'Guest' }, caseResults: {} },
        roundId: 'cache-test-round',
        roundRevision: 1,
        gameStorageId: 'cache-test-storage',
      }));
    });

    const visits = [];
    for (const visitNum of [1, 2]) {
      const hitsBefore = new Map(hits);
      const byRequestId = new Map();
      const onResp = (ev) => {
        const u = new URL(ev.response.url);
        const existing = byRequestId.get(ev.requestId) ?? {};
        byRequestId.set(ev.requestId, {
          ...existing,
          path: u.pathname,
          status: ev.response.status,
          fromDiskCache: Boolean(ev.response.fromDiskCache),
          fromMemoryCache: Boolean(ev.response.fromMemoryCache),
          cacheControl: ev.response.headers['cache-control'] || ev.response.headers['Cache-Control'] || '',
          encodedDataLength: existing.encodedDataLength ?? 0,
        });
      };
      const onCached = (ev) => {
        const rec = byRequestId.get(ev.requestId) ?? {};
        rec.servedFromCache = true;
        byRequestId.set(ev.requestId, rec);
      };
      const onDone = (ev) => {
        const rec = byRequestId.get(ev.requestId);
        if (rec) rec.encodedDataLength = ev.encodedDataLength;
      };
      cdp.on('Network.responseReceived', onResp);
      cdp.on('Network.requestServedFromCache', onCached);
      cdp.on('Network.loadingFinished', onDone);

      await page.goto(`${origin}/game.html?case=case-01&from=web`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);
      const perfMap = await page.evaluate(() => {
        const out = {};
        for (const e of performance.getEntriesByType('resource')) {
          const p = new URL(e.name).pathname;
          out[p] = { transferSize: e.transferSize, encodedBodySize: e.encodedBodySize };
        }
        return out;
      });
      cdp.off('Network.responseReceived', onResp);
      cdp.off('Network.requestServedFromCache', onCached);
      cdp.off('Network.loadingFinished', onDone);

      const tracked = [...byRequestId.values()]
        .filter(r =>
          r.path && (
            r.path.startsWith('/assets/phaser-') ||
            r.path.startsWith('/assets/main-') ||
            r.path.startsWith('/assets/game-') ||
            r.path === '/game.html'
          ),
        )
        .map(r => ({
          ...r,
          serverHitsThisVisit: (hits.get(r.path) ?? 0) - (hitsBefore.get(r.path) ?? 0),
          perfTransferSize: perfMap[r.path]?.transferSize ?? null,
        }));
      visits.push({ visit: visitNum, resources: tracked });
    }
    return { label, visits };
  } finally {
    await context?.close();
    server.close();
    rmSync(profileDir, { recursive: true, force: true });
  }
}

const OLD_BROKEN_HEADERS = `/*
  Cache-Control: no-store

/assets/*
  Cache-Control: public, max-age=3600

/assets/*.js
  Cache-Control: public, max-age=31536000, immutable

/assets/*.css
  Cache-Control: public, max-age=31536000, immutable
`;

const NEW_HEADERS = readFileSync(resolve('tmp/cf-pages-dist/_headers'), 'utf8');

const before = await runTwoVisits('before-broken', OLD_BROKEN_HEADERS);
const after = await runTwoVisits('after-fixed', NEW_HEADERS);

// Assertions on BEFORE visit 2 (proving the bug caused full re-downloads):
const beforeV2 = before.visits[1].resources;
const beforePhaserV2 = beforeV2.find(r => r.path.startsWith('/assets/phaser-'));
assert.ok(beforePhaserV2 && beforePhaserV2.serverHitsThisVisit === 1 && beforePhaserV2.encodedDataLength > 1_000_000,
  `Expected broken headers to re-download Phaser on visit 2: ${JSON.stringify(beforePhaserV2)}`);

// Assertions on AFTER visit 2 (proving cache hits with 0 server hits and 0 bytes transferred):
const afterV2 = after.visits[1].resources;
const phaserV2 = afterV2.find(r => r.path.startsWith('/assets/phaser-'));
const mainJsV2 = afterV2.find(r => /^\/assets\/main-.*\.js$/.test(r.path));
const mainCssV2 = afterV2.find(r => /^\/assets\/main-.*\.css$/.test(r.path));
const gameHtmlV2 = afterV2.find(r => r.path === '/game.html');

const isCacheHit = r => Boolean(r && (r.fromDiskCache || r.fromMemoryCache || r.servedFromCache) && r.encodedDataLength === 0 && r.serverHitsThisVisit === 0);
assert.ok(isCacheHit(phaserV2), `Expected Phaser to hit browser cache on visit 2: ${JSON.stringify(phaserV2)}`);
assert.ok(isCacheHit(mainJsV2), `Expected main JS to hit browser cache on visit 2: ${JSON.stringify(mainJsV2)}`);
assert.ok(isCacheHit(mainCssV2), `Expected main CSS to hit browser cache on visit 2: ${JSON.stringify(mainCssV2)}`);
assert.ok(gameHtmlV2 && gameHtmlV2.serverHitsThisVisit === 1 && !gameHtmlV2.fromDiskCache && !gameHtmlV2.fromMemoryCache && gameHtmlV2.cacheControl === 'no-store',
  `Expected game.html to stay no-store on visit 2: ${JSON.stringify(gameHtmlV2)}`);

console.log(JSON.stringify({ ok: true, before, after }, null, 2));
