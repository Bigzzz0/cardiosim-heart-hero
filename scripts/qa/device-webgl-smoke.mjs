// Production client artifacts only. No backend, live target or browser profile.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

assert.equal(process.argv.length, 2, 'Run from the repository root after npm run build; no target URL is accepted.');
const root = resolve('dist');
const host = 'https://cardiosim.test';
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2' };
const files = new Map();
// Hash and serve the very same bytes. The fingerprint can be compared across release runs.
for (const item of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (item.isDirectory()) continue;
  assert(item.isFile(), 'Only regular files are expected in dist');
  const path = join(item.parentPath, item.name);
  files.set('/' + relative(root, path).split(sep).join('/'), readFileSync(path));
}
for (const entry of ['/index.html', '/game.html']) assert(files.has(entry), 'Missing ' + entry);
const digest = createHash('sha256');
for (const key of [...files.keys()].sort()) {
  digest.update(key).update('\0').update(createHash('sha256').update(files.get(key)).digest());
}
console.log('dist SHA-256:', digest.digest('hex'), '(' + files.size + ' files)');
const browser = await chromium.launch({
  executablePath: process.env.CARDIOSIM_CHROMIUM || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  for (const [id, start, rotated] of [
    ['case-01', { width: 768, height: 1024 }, { width: 1024, height: 768 }],
    ['case-02', { width: 390, height: 844 }, { width: 844, height: 390 }],
  ]) {
    const context = await browser.newContext({ baseURL: host, serviceWorkers: 'block',
      isMobile: true, hasTouch: true, deviceScaleFactor: 2, viewport: start });
    const problems = [];
    try {
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== host || route.request().method() !== 'GET') {
          if (!['https://fonts.googleapis.com', 'https://fonts.gstatic.com'].includes(url.origin))
            problems.push('Unexpected request: ' + route.request().resourceType());
          return route.abort();
        }
        const name = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
        const body = files.get(name);
        if (!body) { problems.push('Missing shipped file: ' + name); return route.fulfill({ status: 404, body: '' }); }
        return route.fulfill({ body, contentType: mime[extname(name)] || 'application/octet-stream' });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      page.on('pageerror', e => problems.push(e.message));
      await page.goto('/game.html?case=' + id);
      const canvas = page.locator('#root:not([inert]) .phaser-host canvas');
      await canvas.waitFor();
      const brand = await page.locator('.brand').getAttribute('aria-label');
      assert(brand.includes(id.toUpperCase()), id + ': wrong bedside case');
      await page.locator('.mission-panel .full-primary').tap();
      const room = page.locator('main[data-mission="PATIENT_INFORMATION"]');
      await room.waitFor();
      const firstCanvas = await canvas.elementHandle();
      const renderer = await canvas.evaluate(el => {
        const gl = el.getContext('webgl') || el.getContext('webgl2');
        if (!gl || gl.isContextLost()) return null;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      });
      assert.match(renderer || '', /SwiftShader/i, id + ': shipped Phaser canvas did not use SwiftShader WebGL');
      const tool = room.locator('[data-tool-id="interview"]');
      await tool.tap();
      async function checkLayout(size) {
        await page.setViewportSize(size);
        await page.waitForFunction(({ width, height }) => {
          const el = document.querySelector('.phaser-host canvas');
          const rect = el?.getBoundingClientRect();
          const gl = el?.getContext('webgl') || el?.getContext('webgl2');
          return innerWidth === width && innerHeight === height && rect?.width > 100 && rect.height > 100 &&
            Math.abs(rect.width - el.width) <= 2 && Math.abs(rect.height - el.height) <= 2 &&
            gl && !gl.isContextLost() && gl.drawingBufferWidth === el.width && gl.drawingBufferHeight === el.height &&
            document.documentElement.scrollWidth <= innerWidth + 1;
        }, size);
        assert.equal(await canvas.count(), 1);
        assert(await canvas.evaluate((el, same) => el === same, firstCanvas), 'rotation must not restart the room');
      }
      await checkLayout(rotated);
      assert.equal(await tool.getAttribute('aria-pressed'), 'true', 'selection after rotation');
      await room.locator('[data-patient-hotspot="head"]').tap();
      const sheet = room.getByRole('region', { name: 'ซักประวัติผู้ป่วย' });
      const question = sheet.locator('[data-question="ask-1"]');
      const counts = () => Promise.all(['data-attempts','data-mistakes'].map(async n => {
        const v = await room.getAttribute(n); assert.match(v ?? '', /^\d+$/); return Number(v);
      }));
      const initial = await counts();
      await question.tap();
      await sheet.locator('[data-question="ask-1"][aria-pressed=true]').waitFor();
      const answer = await sheet.getByRole('status').innerText();
      assert(answer.trim(), 'empty interview reply');
      const before = await counts();
      assert.deepEqual(before, [initial[0] + 1, initial[1]], 'one fresh reply is one attempt');
      await checkLayout(start);
      assert.equal(await question.getAttribute('aria-pressed'), 'true');
      assert.equal(await sheet.getByRole('status').innerText(), answer);
      assert.deepEqual(await counts(), before);
      if (id === 'case-02' && process.env.CARDIOSIM_DEVICE_SMOKE_SHOT)
        await page.screenshot({ path: process.env.CARDIOSIM_DEVICE_SMOKE_SHOT, animations: 'disabled' });
      assert.deepEqual(problems, []);
      console.log('PASS', id, start.width + '×' + start.height + ' → ' + rotated.width + '×' + rotated.height +
        ' → original; touch reply/counters retained; ' + renderer);
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
