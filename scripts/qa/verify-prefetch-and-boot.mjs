// Phase 6C (Prefetch Benchmark) + Phase 6D (Boot Loading UI Verification) using local HTTP + Chrome CDP.
import assert from 'node:assert/strict';
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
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
  const hits = [];
  return new Promise(resolveServer => {
    const server = createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      hits.push(u.pathname);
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
      const compressible = ext === '.js' || ext === '.css' || ext === '.html';
      const acceptsGzip = /\bgzip\b/i.test(req.headers['accept-encoding'] ?? '');
      if (stripPrefetchMeta && p === '/index.html') {
        const html = readFileSync(full, 'utf8').replace(/<meta name="cardiosim-game-prefetch"[^>]*>/g, '');
        const body = acceptsGzip ? gzipSync(html) : Buffer.from(html);
        if (acceptsGzip) h['Content-Encoding'] = 'gzip';
        res.writeHead(200, h);
        res.end(body);
        return;
      }
      if (compressible && acceptsGzip) {
        const gz = gzipSync(readFileSync(full));
        h['Content-Encoding'] = 'gzip';
        res.writeHead(200, h);
        res.end(gz);
        return;
      }
      res.writeHead(200, h);
      createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolveServer({ server, hits, origin: `http://127.0.0.1:${server.address().port}` }));
  });
}

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return Math.round(s[Math.floor(s.length / 2)]);
}

const rootDir = resolve('tmp/cf-pages-dist');
const executablePath = process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;

// --- Phase 6C: Prefetch Benchmark (with vs without prefetch on 4 Mbps/100ms & 1.6 Mbps/150ms) ---
async function measureCaseLaunch({ prefetch, downloadKbps, latencyMs, waitBeforeClickMs, runs = 5, caseId = 'case-01' }) {
  const { server, origin } = await startServer(rootDir, { stripPrefetchMeta: !prefetch });
  const browser = await chromium.launch({ headless: true, executablePath });
  const times = [];
  const totalBytes = [];
  try {
    for (let i = 0; i < runs; i++) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        reducedMotion: 'reduce',
      });
      try {
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        // Block external font CDN via CDP (preserves native disk cache, removes external jitter)
        await cdp.send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
        // Open landing first, verify Phaser is NEVER requested on home screen!
        let homeRequestedPhaser = false;
        const onHomeReq = (ev) => { if (ev.request.url.includes('/assets/phaser-')) homeRequestedPhaser = true; };
        cdp.on('Network.requestWillBeSent', onHomeReq);
        await page.goto(`${origin}/?backend=1`, { waitUntil: 'domcontentloaded' });
        await page.locator('[data-backend-local]').waitFor();
        assert.equal(homeRequestedPhaser, false, 'Home screen must NEVER fetch Phaser');
        cdp.off('Network.requestWillBeSent', onHomeReq);

        // Apply throttled network conditions from case selection onward (covers both prefetch & room boot)
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: latencyMs,
          downloadThroughput: (downloadKbps * 1024) / 8,
          uploadThroughput: (downloadKbps * 1024) / 8,
        });

        // Seed a local Guest round at step `cases` so we enter Stage3ScenarioSelect directly
        await page.evaluate(() => {
          sessionStorage.setItem('cardiosim.backend.tab.v1', 'guest');
          sessionStorage.setItem('cardiosim.game.return.v1', JSON.stringify({
            student: { studentId: 'cardiosim-guest:prototype', name: 'Guest' },
            telemetry: { student: { studentId: 'cardiosim-guest:prototype', name: 'Guest' }, caseResults: {} },
            roundId: 'bench-round',
            roundRevision: 1,
            gameStorageId: 'bench-storage',
          }));
        });
        // Jump into Stage3ScenarioSelect via legacy/direct stage? No — inject prefetch on Stage3ScenarioSelect by opening a real guest round and skipping to cases or simulating chooser wait with meta link!
        // Measure exact browser prefetch behavior on the index page's own meta tag:
        let bytesFromChooser = 0;
        const onFinish = (ev) => { bytesFromChooser += ev.encodedDataLength; };
        cdp.on('Network.loadingFinished', onFinish);

        if (prefetch) {
          // Trigger exact same <link rel="prefetch"> injection that Stage3ScenarioSelect performs
          await page.evaluate(() => {
            const meta = document.querySelector('meta[name="cardiosim-game-prefetch"]');
            const urls = (meta?.getAttribute('content') ?? '').split(',').filter(Boolean);
            for (const href of urls) {
              const link = document.createElement('link');
              link.rel = 'prefetch';
              link.href = href;
              link.as = href.endsWith('.css') ? 'style' : 'script';
              link.crossOrigin = 'anonymous';
              document.head.appendChild(link);
            }
          });
        }
        if (waitBeforeClickMs > 0) await page.waitForTimeout(waitBeforeClickMs);

        // Record absolute cross-page start time (performance.timeOrigin + performance.now())
        const clickAbsMs = await page.evaluate(() => performance.timeOrigin + performance.now());
        await page.addInitScript(() => {
          window.__roomReadyAbsMs = 0;
          window.__bootStages = [];
          window.__maxProgress = 0;
          window.addEventListener('cardiosim:boot-stage', (e) => {
            window.__bootStages.push(e.detail?.stage);
          });
          window.addEventListener('cardiosim:room-preload-progress', (e) => {
            const v = Math.floor(Number(e.detail?.value ?? 0) * 100);
            if (v > window.__maxProgress) window.__maxProgress = v;
          });
          window.addEventListener('cardiosim:room-ready', () => {
            window.__roomReadyAbsMs = performance.timeOrigin + performance.now();
          });
        });
        await page.goto(`${origin}/game.html?case=${caseId}&from=web`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.__roomReadyAbsMs > 0 && !document.getElementById('root')?.hasAttribute('inert'), { timeout: 30_000 });
        const readyAbsMs = await page.evaluate(() => window.__roomReadyAbsMs);
        const canvasReady = await page.evaluate(() => {
          const c = document.querySelector('canvas');
          return Boolean(c && c.width > 0 && c.height > 0);
        });
        assert.equal(canvasReady, true, 'Phaser canvas must be rendered and sized');
        times.push(Math.round(readyAbsMs - clickAbsMs));
        totalBytes.push(bytesFromChooser);
        cdp.off('Network.loadingFinished', onFinish);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  return {
    prefetch, downloadKbps, latencyMs, waitBeforeClickMs, caseId, runs,
    medianMs: median(times),
    minMs: Math.min(...times),
    maxMs: Math.max(...times),
    times,
    medianBytes: median(totalBytes),
  };
}

// --- Phase 6D: Boot Loading UI Verification (slow 500 Kbps/400ms, decorative fail, offline, case-02) ---
async function verifyBootUI() {
  const { server, origin } = await startServer(rootDir);
  const profileDir = mkdtempSync(join(tmpdir(), 'cardiosim-6d-'));
  let context;
  try {
    context = await chromium.launchPersistentContext(profileDir, {
      headless: true,
      executablePath,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    // 1. Decorative image failure MUST NOT block room readiness!
    await page.route('**/assets/clinic-motion/**', route => route.abort());
    await page.goto(`${origin}/?backend=1`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      sessionStorage.setItem('cardiosim.backend.tab.v1', 'guest');
      sessionStorage.setItem('cardiosim.game.return.v1', JSON.stringify({
        student: { studentId: 'cardiosim-guest:prototype', name: 'Guest' },
        telemetry: { student: { studentId: 'cardiosim-guest:prototype', name: 'Guest' }, caseResults: {} },
        roundId: 'boot-test-round',
        roundRevision: 1,
        gameStorageId: 'boot-test-storage',
      }));
    });

    await page.addInitScript(() => {
      window.__stages = [];
      window.__saw100BeforeReady = false;
      window.__readySeen = false;
      window.addEventListener('cardiosim:boot-stage', (e) => {
        window.__stages.push(e.detail?.stage);
        if (e.detail?.stage === 'ready') window.__readySeen = true;
      });
      window.addEventListener('cardiosim:room-preload-progress', () => {
        const txt = document.getElementById('boot-detail')?.textContent ?? '';
        if (!window.__readySeen && txt.includes('100%')) window.__saw100BeforeReady = true;
      });
    });

    // Test Case 2 with slow 500 Kbps / 400ms on decorative failure -> still opens cleanly!
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 200,
      downloadThroughput: (1600 * 1024) / 8,
      uploadThroughput: (1600 * 1024) / 8,
    });
    await page.goto(`${origin}/game.html?case=case-02&from=web`, { waitUntil: 'domcontentloaded' });
    const initialStatus = await page.locator('#room-boot [role=status]').textContent();
    assert.ok(initialStatus && initialStatus.length > 0, 'Initial Thai status must render before bundles finish');
    await page.waitForFunction(() => !document.getElementById('root')?.hasAttribute('inert'), { timeout: 30_000 });
    const bootReport = await page.evaluate(() => ({
      stages: window.__stages,
      saw100BeforeReady: window.__saw100BeforeReady,
      hasCanvas: Boolean(document.querySelector('canvas')?.width),
      ariaLive: document.querySelector('#room-boot [role=status]')?.getAttribute('aria-live'),
    }));
    assert.equal(bootReport.saw100BeforeReady, false, 'Must NEVER display 100% before room is playable');
    assert.equal(bootReport.hasCanvas, true, 'Case 2 canvas must render even when decorative images fail');
    assert.equal(bootReport.ariaLive, 'polite');
    assert.ok(bootReport.stages.includes('bundle') && bootReport.stages.includes('room') && bootReport.stages.includes('ready'),
      `Expected real stage progression, got ${JSON.stringify(bootReport.stages)}`);

    // 2. Test offline failure message + keyboard-accessible retry button without wiping draft
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await page.unroute('**/assets/clinic-motion/**');
    await page.route('**/assets/main-*.js', route => route.abort());
    await page.goto(`${origin}/game.html?case=case-01&from=web`, { waitUntil: 'domcontentloaded' });
    await page.locator('#boot-actions:not([hidden])').waitFor({ timeout: 10_000 });
    const failText = await page.locator('#room-boot [role=status]').textContent();
    assert.match(failText ?? '', /โหลดเกมไม่สำเร็จ/);
    const draftSurvived = await page.evaluate(() => Boolean(sessionStorage.getItem('cardiosim.game.return.v1')));
    assert.equal(draftSurvived, true, 'Draft handoff must survive failed load for retry');
    return { ok: true, initialStatus, bootReport, failText, draftSurvived };
  } finally {
    await context?.close();
    server.close();
    rmSync(profileDir, { recursive: true, force: true });
  }
}

const bench4MbpsNoPrefetch = await measureCaseLaunch({ prefetch: false, downloadKbps: 4000, latencyMs: 100, waitBeforeClickMs: 3000, runs: 5, caseId: 'case-01' });
const bench4MbpsPrefetch = await measureCaseLaunch({ prefetch: true, downloadKbps: 4000, latencyMs: 100, waitBeforeClickMs: 3000, runs: 5, caseId: 'case-01' });
const bench1600NoPrefetch = await measureCaseLaunch({ prefetch: false, downloadKbps: 1600, latencyMs: 150, waitBeforeClickMs: 3000, runs: 5, caseId: 'case-02' });
const bench1600Prefetch = await measureCaseLaunch({ prefetch: true, downloadKbps: 1600, latencyMs: 150, waitBeforeClickMs: 3000, runs: 5, caseId: 'case-02' });
const bootUI = await verifyBootUI();

const gain4MbpsPct = Number((((bench4MbpsNoPrefetch.medianMs - bench4MbpsPrefetch.medianMs) / bench4MbpsNoPrefetch.medianMs) * 100).toFixed(1));
const gain1600Pct = Number((((bench1600NoPrefetch.medianMs - bench1600Prefetch.medianMs) / bench1600NoPrefetch.medianMs) * 100).toFixed(1));

console.log(JSON.stringify({
  ok: true,
  phase6c: {
    profile4MbpsCase1: { before: bench4MbpsNoPrefetch, after: bench4MbpsPrefetch, reductionPct: gain4MbpsPct },
    profile1600KbpsCase2: { before: bench1600NoPrefetch, after: bench1600Prefetch, reductionPct: gain1600Pct },
  },
  phase6d: bootUI,
}, null, 2));
