// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-workbench-pickup.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-workbench-pickup-'));
let server;
let browser;
try {
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  for (const [step, width, height, touch] of [
    ['step_label_check', 568, 320, true],
    ['step_handwash_prep', 568, 320, true],
    ['step_label_check', 1440, 900, false],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(10_000);
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const game = new CaseEngine(getGameCase('case-01'));
    assert(game.mission.jumpTo('MEDICATION'));
    const steps = game.mission.current.activity.steps;
    const index = steps.findIndex(item => item.id === step);
    assert(index >= 0);
    game.activitySteps = steps.slice(0, index).map(item => item.id);
    const save = game.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html`, { waitUntil: 'domcontentloaded' });
    const activate = locator => touch ? locator.tap() : locator.click();
    await activate(page.locator('.saved-round-resume'));
    const main = page.locator('main[data-mission=MEDICATION]');
    const bench = main.locator(`[data-workbench-step="${step}"]`);
    const item = bench.locator('[data-workbench-movable=true]').first();
    const target = bench.locator('[data-workbench-target]').first();
    const cancel = bench.getByRole('button', { name: 'ยกเลิกการหยิบ' });
    const hittable = locator => locator.evaluate(node => {
      const rect = node.getBoundingClientRect();
      return rect.width >= 44 && rect.height >= 44 &&
        node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    });
    const checkPicked = async () => {
      await item.and(page.locator('[aria-pressed=true]')).waitFor();
      assert(await hittable(target), 'picking up a piece makes its drop target reachable without manually scrolling');
      assert(await hittable(cancel), 'Cancel is a visible tap target next to the drop');
      assert.equal(await bench.locator('.workbench-object.reviewed').count(), 0, 'pickup is not a placement');
    };

    if (touch) {
      await item.tap();
      await checkPicked();
      if (process.env.CARDIOSIM_WORKBENCH_PICKUP_SCREENSHOT && step === 'step_handwash_prep') {
        await page.screenshot({ path: process.env.CARDIOSIM_WORKBENCH_PICKUP_SCREENSHOT });
      }
      await cancel.tap();
      assert.equal(await item.getAttribute('aria-pressed'), 'false');
      assert(await hittable(item), 'cancel returns to the unplaced piece');
      assert.equal(await bench.locator('.workbench-object.reviewed').count(), 0);
      await item.tap();
      await checkPicked();
      await target.tap();
    } else {
      await item.press('Enter');
      await target.and(page.locator(':focus')).waitFor();
      await checkPicked();
      await page.keyboard.press('Tab');
      await cancel.and(page.locator(':focus')).waitFor();
      await page.keyboard.press('Enter');
      await item.and(page.locator('[aria-pressed=false]:focus')).waitFor();

      // Reject a real drop outside the tray while keeping the pickup recoverable.
      await item.scrollIntoViewIfNeeded();
      const from = await item.boundingBox();
      assert(from);
      const to = { x: 10, y: Math.round(from.y + from.height / 2) };
      assert(await page.evaluate(({ x, y }) => !document.elementFromPoint(x, y)?.closest('[data-workbench-target]'), to));
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await bench.locator('.workbench-ghost').waitFor();
      await page.mouse.up();
      await bench.locator('.workbench-ghost').waitFor({ state: 'detached' });
      await checkPicked();
      await target.press('Enter');
      await bench.locator('.workbench-object:not(.reviewed):focus').waitFor();
    }
    await item.and(page.locator('.reviewed')).waitFor();
    await cancel.waitFor({ state: 'detached' });
    assert.equal(await bench.locator('.workbench-object.reviewed').count(), 1);
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    assert.equal(await main.getAttribute('data-attempts'), '0');
    assert.deepEqual(errors, []);
    console.log(`${step} ${width}×${height}: pickup, reachable target, cancel, and real placement (${touch ? 'touch' : 'mouse/keyboard'}).`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir, { recursive: true, force: true });
}
