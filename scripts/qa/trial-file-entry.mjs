// Run against the extracted ZIP, not a dev server; no real network or account data.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [folder] = process.argv.slice(2);
assert(folder && process.argv.length === 3, 'Usage: node scripts/qa/trial-file-entry.mjs <extracted-trial>');
const root = resolve(folder);
assert(existsSync(join(root, 'trial-manifest.json')) && existsSync(join(root, 'play-trial.py')), 'Extract the trial ZIP first');
const browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
  await page.route(/^https?:\/\//, route => route.abort());
  const url = pathToFileURL(join(root, 'game.html'));
  // A fresh double-click and a saved file URL for the second case have the same recovery path.
  for (const query of ['', '?case=case-02']) {
    url.search = query;
    await page.goto(url.href, { waitUntil: 'load' });
    assert.equal(await page.evaluate(() => location.protocol), 'file:');
    const recovery = page.locator('#room-boot');
    await recovery.getByRole('status').waitFor();
    assert.match(await recovery.innerText(), /py -3 play-trial\.py/);
    assert.match(await recovery.innerText(), /python3 play-trial\.py/);
    assert.equal(await recovery.getByRole('button').count(), 0, 'A reload cannot start a disk copy');
    assert.equal(await recovery.getByRole('link').count(), 0, 'The home route must not point to the disk root');
    assert.equal(await recovery.locator('.boot-track').isVisible(), false, 'The unsupported launch is not loading');
    assert.ok(await recovery.evaluate(el => el.scrollWidth <= el.clientWidth), 'Recovery must fit at 320 px');
  }
  console.log('PASS: extracted game file shows platform-specific launcher instructions, no retry or broken home link.');
} finally {
  await browser.close();
}
