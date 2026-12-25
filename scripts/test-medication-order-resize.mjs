// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-medication-order-resize.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-order-resize-'));
let browser, server;
try {
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  await server.listen();
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  for (const [width, height] of [[1280, 800], [800, 1280]]) {
    const id = 'case-01';
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(12_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    const engine = new CaseEngine(getGameCase(id));
    assert(engine.mission.jumpTo('MEDICATION'));
    const save = engine.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/game.html?case=' + id,
      { waitUntil: 'domcontentloaded' });
    await page.locator('.saved-round-resume').click();
    const main = page.locator('main[data-mission="MEDICATION"]');
    const order = main.locator('.medication-order-card');
    const heading = order.locator('summary');
    const wide = width >= 1200;
    assert.equal(await order.evaluate(node => node.open), false, 'the bench is never pushed out of view before the reader asks');
    // Open the file on desktop; explicitly leave it closed on the tablet.
    // In the latter case, first verify that the reader really operated the disclosure.
    await heading.press('Enter');
    if (!wide) await heading.press('Enter');
    const photo = order.locator('.med-pack');
    if (wide) await photo.press('Enter');
    const focused = wide ? photo : heading;
    const clock = await page.locator('.hud-clock').textContent();
    await page.setViewportSize({ width: height, height: width });
    // Wait for native resize and a real game repaint. The game also re-renders on clock ticks.
    await page.waitForFunction(w => innerWidth === w, height);
    await page.waitForFunction(last => document.querySelector('.hud-clock')?.textContent !== last, clock);
    const state = () => order.evaluate(node => ({ open: node.open, focused: node.contains(document.activeElement) }));
    const after = await state();
    assert.equal(after.open, wide, 'rotation must not change the order the reader left open/closed');
    assert(after.focused, 'rotating while reading must not strand focus in the room');
    assert(await focused.evaluate(n => n === document.activeElement));
    if (wide) {
      if (process.env.CARDIOSIM_ORDER_SCREENSHOT) {
        await photo.scrollIntoViewIfNeeded();
        await page.screenshot({ path: process.env.CARDIOSIM_ORDER_SCREENSHOT });
      }
      await order.locator('.pack-expand').press('Enter');
      await page.getByRole('dialog', { name: /ภาพบรรจุภัณฑ์/ }).waitFor();
      await page.keyboard.press('Escape');
      assert(await order.locator('.pack-expand').evaluate(n => n === document.activeElement));
    } else {
      await heading.press('Enter');
      await photo.waitFor();
    }
    assert.equal(await main.getAttribute('data-attempts'), '0');
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    assert.deepEqual(errors, []);
    console.log(id + ' · ' + width + '×' + height + ' → ' + height + '×' + width + ': order state and reading focus retained');
    await page.close();
  }
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir, { recursive: true, force: true });
}
