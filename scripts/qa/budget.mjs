import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { origin } from './browser.mjs';

// Measure unique local scripts really requested through first paint. Compressed
// bytes make this deterministic even on busy build machines and cold browsers.
export const bundleChecks = [
  ['/', '.illustrated-cover-start', 155],
  ['/game.html', '#root:not([inert]) .phaser-host canvas', 640],
].map(([url, ready, limit]) => ({
  name: url + ' • JS bundle isolation and cold-start budget',
  async run(page, files) {
    const requested = new Set();
    page.on('request', request => {
      const u = new URL(request.url());
      if (u.origin === origin && u.pathname.endsWith('.js')) requested.add(u.pathname);
    });
    await page.goto(url);
    await page.locator(ready).waitFor();
    const scripts = [...requested];
    assert.ok(scripts.length, 'Expected local application scripts');
    assert.equal(scripts.some(path => path.startsWith('/assets/phaser-')), url !== '/',
      'Only the patient room should fetch Phaser');
    const bytes = scripts.reduce((sum, path) => sum + gzipSync(readFileSync(files.get(path))).length, 0);
    console.log('  ' + url + ' • ' + bytes + ' gzip JS bytes');
    assert.ok(bytes <= limit * 1024, 'Exceeded the ' + limit + ' KiB compressed JS budget: ' + scripts.join(', '));
  },
}));
