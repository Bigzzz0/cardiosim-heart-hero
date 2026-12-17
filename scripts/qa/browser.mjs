import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

// Only serve files actually shipped in dist. No port collisions, real account
// state, analytics calls, network fonts, or writable browser profiles.
export const origin = 'https://cardiosim.test';
function buildFiles() {
  const root = resolve('dist');
  const files = new Map();
  for (const item of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!item.isFile()) continue;
    const file = join(item.parentPath, item.name);
    files.set('/' + relative(root, file).split(sep).join('/'), file);
  }
  for (const entry of ['/index.html', '/game.html']) {
    assert(files.has(entry), 'Run npm run build before testing: missing ' + entry);
  }
  return files;
}

export async function runBuildChecks(scenarios) {
  const files = buildFiles();
  const browser = await chromium.launch({
    executablePath: process.env.CARDIOSIM_CHROMIUM || undefined,
    args: ['--disable-webgl'],
  });
  try {
    for (const { name, options, run } of scenarios) {
      const context = await browser.newContext({ ...options, baseURL: origin, serviceWorkers: 'block' });
      try {
        const problems = new Set();
        await context.route('**/*', async route => {
          const request = route.request();
          const { origin: host, pathname } = new URL(request.url());
          // External fonts are decoration. Treat any other network dependency
          // as a defect, but never make real requests from a test run.
          if (host !== origin || request.method() !== 'GET') {
            if (host !== 'https://fonts.googleapis.com' && host !== 'https://fonts.gstatic.com')
              problems.add('Unexpected external or non-GET request: ' + request.resourceType());
            return route.abort();
          }
          const file = files.get(pathname === '/' ? '/index.html' : decodeURIComponent(pathname));
          if (!file) {
            problems.add('Missing production asset: ' + pathname);
            return route.fulfill({ status: 404, body: 'Not found' });
          }
          return route.fulfill({ path: file });
        });
        const page = await context.newPage();
        page.setDefaultTimeout(12_000);
        page.on('pageerror', error => problems.add('Uncaught: ' + error.message));
        await run(page, files);
        assert.deepEqual([...problems], [], name);
        console.log('✓ ' + name);
      } catch (error) {
        throw new Error('Production QA failed: ' + name, { cause: error });
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
