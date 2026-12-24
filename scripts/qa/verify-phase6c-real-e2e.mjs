// Phase 6C Real E2E Prefetch Benchmark through actual Stage3ScenarioSelect (NO manual prefetch injection).
// Measures Case 1 & Case 2, immediate click (0s) vs 3s chooser dwell, Cold vs Warm cache,
// Save-Data / 2G guards, median and p95 on local gzipped HTTP + Chrome CDP.
import assert from 'node:assert/strict';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';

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

function parseHeaders(content) {
  const rules = [];
  let cur = null;
  for (const line of content.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    if (!/^\s/.test(line)) { cur = { pattern: t, ops: [] }; rules.push(cur); continue; }
    if (t.startsWith('!')) cur.ops.push({ type: 'detach', name: t.slice(1).trim().toLowerCase() });
    else {
      const i = t.indexOf(':');
      cur.ops.push({ type: 'append', name: t.slice(0, i).trim().toLowerCase(), value: t.slice(i + 1).trim() });
    }
  }
  return rules;
}

function resolveHeaders(rules, pathname) {
  const map = new Map();
  for (const rule of rules) {
    const re = new RegExp('^' + rule.pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    if (!re.test(pathname)) continue;
    for (const op of rule.ops) {
      if (op.type === 'detach') map.delete(op.name);
      else map.set(op.name, map.has(op.name) ? `${map.get(op.name)}, ${op.value}` : op.value);
    }
  }
  return Object.fromEntries(map);
}

function startServer(rootDir, { stripPrefetchMeta = false } = {}) {
  const rules = parseHeaders(readFileSync(resolve(rootDir, '_headers'), 'utf8'));
  return new Promise(resolveServer => {
    const server = createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/api/cardiosim/v1/session') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ user: null, expiresAt: null, demo: false, google: true }));
        return;
      }
      const p = u.pathname === '/' ? '/index.html' : u.pathname === '/game' ? '/game.html' : u.pathname;
      const full = resolve(rootDir, '.' + p);
      if (!full.startsWith(resolve(rootDir)) || !existsSync(full) || !statSync(full).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
        res.end('Not found');
        return;
      }
      const ext = extname(full);
      const h = { ...resolveHeaders(rules, u.pathname), 'Content-Type': MIME[ext] ?? 'application/octet-stream' };
      const acceptsGzip = /\bgzip\b/i.test(req.headers['accept-encoding'] ?? '');
      if (stripPrefetchMeta && p === '/index.html') {
        const html = readFileSync(full, 'utf8').replace(/<meta name="cardiosim-game-prefetch"[^>]*>/g, '');
        const body = acceptsGzip ? gzipSync(html) : Buffer.from(html);
        if (acceptsGzip) h['Content-Encoding'] = 'gzip';
        res.writeHead(200, h);
        res.end(body);
        return;
      }
      if ((ext === '.js' || ext === '.css' || ext === '.html') && acceptsGzip) {
        h['Content-Encoding'] = 'gzip';
        res.writeHead(200, h);
        res.end(gzipSync(readFileSync(full)));
        return;
      }
      res.writeHead(200, h);
      createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolveServer({ server, origin: `http://127.0.0.1:${server.address().port}` }));
  });
}

function stats(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const p = q => Math.round(s[Math.min(s.length - 1, Math.ceil((q / 100) * s.length) - 1)]);
  return { runs: arr.length, medianMs: p(50), p95Ms: p(95), minMs: s[0], maxMs: s[s.length - 1], samplesMs: arr };
}

// Seed a real Guest CourseSession at step='cases' in IndexedDB so the actual React app opens Stage3ScenarioSelect.
async function seedGuestAtCases(page, roundId) {
  await page.evaluate(async (id) => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('cardiosim.course', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('rounds')) {
          req.result.createObjectStore('rounds', { keyPath: 'id' }).createIndex('owner', 'owner');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const now = new Date().toISOString();
    const record = {
      id,
      schema: 2,
      writeRevision: 3,
      versions: { knowledge: 'final-1', confidence: 'rev-2', satisfaction: '1' },
      owner: 'cardiosim-guest:prototype',
      created: now,
      updated: now,
      step: 'cases',
      cursor: 0,
      reviewed: [1, 2, 3, 4, 5, 6],
      selectedLesson: 6,
      sent: { pre: now, before: now, lessons: now },
      telemetry: {
        student: { studentId: 'cardiosim-guest:prototype', name: 'Guest' },
        preTestAnswers: {},
        postTestAnswers: {},
        surveyScores: {},
        feedbackText: '',
        confidenceBefore: {},
        confidenceAfter: {},
        caseResults: {},
        totalTimeSeconds: 60,
        discoveredHotspots: [],
      },
    };
    await new Promise((resolve, reject) => {
      const tx = db.transaction('rounds', 'readwrite');
      tx.objectStore('rounds').put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    sessionStorage.setItem('cardiosim.backend.tab.v1', 'guest');
    sessionStorage.setItem('cardiosim.active.v2', id);
  }, roundId);
}

const rootDir = resolve('tmp/cf-pages-dist');
const executablePath = process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;

async function runRealScenarioSelectBench({ prefetchEnabled, caseNumber, waitMs, warm, downloadKbps = 4000, latencyMs = 100, runs = 5 }) {
  const { server, origin } = await startServer(rootDir, { stripPrefetchMeta: !prefetchEnabled });
  const browser = await chromium.launch({ headless: true, executablePath });
  const times = [];
  let prefetchLinksObserved = 0;
  let warmPhaserTransfer = null;
  try {
    const sharedWarmContext = warm
      ? await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
      : null;

    if (sharedWarmContext) {
      // Prime browser cache once by opening Case 1 cleanly
      const primePage = await sharedWarmContext.newPage();
      const primeCdp = await sharedWarmContext.newCDPSession(primePage);
      await primeCdp.send('Network.enable');
      await primeCdp.send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
      await primePage.goto(`${origin}/?backend=1`, { waitUntil: 'domcontentloaded' });
      await primePage.locator('[data-backend-local]').waitFor();
      await seedGuestAtCases(primePage, 'warm-prime');
      await primePage.goto(`${origin}/?backend=1`, { waitUntil: 'domcontentloaded' });
      await primePage.locator('#scenario-heading').waitFor();
      await primePage.getByRole('button', { name: `เริ่มเล่นสถานการณ์ที่ ${caseNumber}`, exact: true }).click();
      await primePage.waitForURL(/\/game\.html/);
      await primePage.waitForFunction(() => !document.getElementById('root')?.hasAttribute('inert'), { timeout: 25_000 });
      await primePage.close();
    }

    for (let i = 0; i < runs; i++) {
      const context = sharedWarmContext ?? await browser.newContext({
        viewport: { width: 390, height: 844 },
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      try {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });

        // First open anonymous home screen and verify ZERO Phaser/prefetch on home!
        await page.goto(`${origin}/?backend=1`, { waitUntil: 'domcontentloaded' });
        await page.locator('[data-backend-local]').waitFor();
        const homePrefetchCount = await page.locator('link[rel="prefetch"]').count();
        assert.equal(homePrefetchCount, 0, 'Home screen must NEVER inject game prefetch links');

        await seedGuestAtCases(page, `bench-round-${i}`);

        // Apply throttled network BEFORE loading Stage3ScenarioSelect so real prefetch runs under throttled network!
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: latencyMs,
          downloadThroughput: (downloadKbps * 1024) / 8,
          uploadThroughput: (downloadKbps * 1024) / 8,
        });

        await page.addInitScript(() => {
          window.__roomReadyAbsMs = 0;
          window.addEventListener('cardiosim:room-ready', () => {
            window.__roomReadyAbsMs = performance.timeOrigin + performance.now();
          });
        });

        // Navigate into REAL Stage3ScenarioSelect (NO manual prefetch link injection!)
        await page.goto(`${origin}/?backend=1`, { waitUntil: 'domcontentloaded' });
        await page.locator('#scenario-heading').waitFor();
        if (waitMs > 0) await page.waitForTimeout(waitMs);

        prefetchLinksObserved = await page.locator('link[rel="prefetch"]').count();
        if (prefetchEnabled && waitMs >= 1000) {
          assert.ok(prefetchLinksObserved >= 3, `Expected Stage3ScenarioSelect to insert >=3 prefetch links, got ${prefetchLinksObserved}`);
        } else if (!prefetchEnabled) {
          assert.equal(prefetchLinksObserved, 0, 'Control run must have 0 prefetch links');
        }

        // Click the real Case button inside Stage3ScenarioSelect and measure until cardiosim:room-ready
        const cta = page.getByRole('button', { name: `เริ่มเล่นสถานการณ์ที่ ${caseNumber}`, exact: true });
        const clickAbsMs = await page.evaluate(() => performance.timeOrigin + performance.now());
        await cta.click();
        await page.waitForURL(/\/game\.html/);
        await page.waitForFunction(() => window.__roomReadyAbsMs > 0 && !document.getElementById('root')?.hasAttribute('inert'), { timeout: 30_000 });
        const readyAbsMs = await page.evaluate(() => window.__roomReadyAbsMs);
        times.push(Math.round(readyAbsMs - clickAbsMs));

        if (warm && i === 0) {
          warmPhaserTransfer = await page.evaluate(() => {
            const phaser = performance.getEntriesByType('resource').find(e => e.name.includes('/assets/phaser-'));
            return phaser ? phaser.transferSize : null;
          });
          assert.equal(warmPhaserTransfer, 0, `Expected warm cache Phaser transferSize=0, got ${warmPhaserTransfer}`);
        }
      } finally {
        await page.close();
        if (!sharedWarmContext) await context.close();
      }
    }
    if (sharedWarmContext) await sharedWarmContext.close();
  } finally {
    await browser.close();
    server.close();
  }
  return {
    prefetchEnabled,
    caseNumber,
    waitMs,
    cache: warm ? 'warm' : 'cold',
    network: `${downloadKbps}Kbps/${latencyMs}ms`,
    prefetchLinksByApp: prefetchLinksObserved,
    ...(warm ? { warmPhaserTransferBytes: warmPhaserTransfer } : {}),
    ...stats(times),
  };
}

// Verify Save-Data and slow-network (2g / slow-2g) guards suppress prefetch inside real Stage3ScenarioSelect!
async function verifyNetworkGuards() {
  const { server, origin } = await startServer(rootDir, { stripPrefetchMeta: false });
  const browser = await chromium.launch({ headless: true, executablePath });
  const outcomes = {};
  try {
    for (const [label, connObj] of [
      ['saveDataTrue', { saveData: true, effectiveType: '4g' }],
      ['effectiveType2g', { saveData: false, effectiveType: '2g' }],
      ['effectiveTypeSlow2g', { saveData: false, effectiveType: 'slow-2g' }],
    ]) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      await page.addInitScript((conn) => {
        Object.defineProperty(navigator, 'connection', { configurable: true, get: () => conn });
      }, connObj);
      await page.goto(`${origin}/?backend=1`, { waitUntil: 'domcontentloaded' });
      await page.locator('[data-backend-local]').waitFor();
      await seedGuestAtCases(page, `guard-${label}`);
      await page.goto(`${origin}/?backend=1`, { waitUntil: 'domcontentloaded' });
      await page.locator('#scenario-heading').waitFor();
      await page.waitForTimeout(800);
      const count = await page.locator('link[rel="prefetch"]').count();
      assert.equal(count, 0, `Guard ${label} must suppress prefetch links, got ${count}`);
      outcomes[label] = { prefetchLinks: count, suppressed: true };
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  return outcomes;
}

const guards = await verifyNetworkGuards();
const case1ColdNoPrefetch3s = await runRealScenarioSelectBench({ prefetchEnabled: false, caseNumber: 1, waitMs: 3000, warm: false, runs: 5 });
const case1ColdPrefetch0s = await runRealScenarioSelectBench({ prefetchEnabled: true, caseNumber: 1, waitMs: 0, warm: false, runs: 5 });
const case1ColdPrefetch3s = await runRealScenarioSelectBench({ prefetchEnabled: true, caseNumber: 1, waitMs: 3000, warm: false, runs: 5 });
const case2ColdPrefetch3s = await runRealScenarioSelectBench({ prefetchEnabled: true, caseNumber: 2, waitMs: 3000, warm: false, runs: 5 });
const case1Warm = await runRealScenarioSelectBench({ prefetchEnabled: true, caseNumber: 1, waitMs: 0, warm: true, runs: 5 });

const reductionCase1Pct = Number((((case1ColdNoPrefetch3s.medianMs - case1ColdPrefetch3s.medianMs) / case1ColdNoPrefetch3s.medianMs) * 100).toFixed(1));

console.log(JSON.stringify({
  ok: true,
  environment: 'LOCAL_HTTP_GZIP_PLUS_CHROME_CDP (distinct from live Cloudflare Pages)',
  networkGuards: guards,
  results: {
    case1ColdNoPrefetch3s,
    case1ColdPrefetch0s,
    case1ColdPrefetch3s,
    case2ColdPrefetch3s,
    case1Warm,
    case1MedianReduction3sPct: reductionCase1Pct,
  },
}, null, 2));
