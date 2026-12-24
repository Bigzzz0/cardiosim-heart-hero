// Real strokes on the ampoule: wipe, snap, draw up, clear the air. Also pause, a missed wipe and reduced motion.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { verticalSlice } from '../src/game/cases/verticalSlice.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';
import { clearAir } from './workbench-browser-helpers.mjs';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const { port } = server.httpServer.address();
  browser = await chromium.launch({
    args: ['--disable-webgl'], channel: process.env.CARDIOSIM_BROWSER_CHANNEL || undefined,
    executablePath: process.env.CARDIOSIM_BROWSER_CHANNEL ? undefined : process.env.CARDIOSIM_CHROMIUM || undefined,
  });
  const game = new CaseEngine(verticalSlice);
  game.mission.jumpTo('MEDICATION');
  game.activitySteps = game.mission.current.activity.steps.slice(0, 3).map(step => step.id);
  const save = game.checkpoint();
  const run = async ([width, height, touch, reducedMotion]) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${port}/game.html`);
    await page.locator('.saved-round-resume').click();
    const cdp = await context.newCDPSession(page);
    const stroke = async points => {
      if (touch) {
        for (const [i, point] of points.entries()) await cdp.send('Input.dispatchTouchEvent', { type: i ? 'touchMove' : 'touchStart', touchPoints: [{ id: 1, ...point }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await page.mouse.move(points[0].x, points[0].y);
        await page.mouse.down();
        for (const point of points.slice(1)) await page.mouse.move(point.x, point.y, { steps: 3 });
        await page.mouse.up();
      }
    };
    const art = page.locator('.ampoule-big');
    const phase = value => page.locator(`[data-ampoule-phase="${value}"]`).waitFor();
    await phase('wipe');
    await art.scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    const box = await art.boundingBox();
    const at = (x, y) => ({ x: box.x + x / 120 * box.width, y: box.y + y / 200 * box.height });
    const zigzag = y => Array.from({ length: 14 }, (_, i) => at(i % 2 ? 82 : 38, y));
    await stroke(zigzag(150));
    assert.equal(await page.locator('.ampoule-meter').getAttribute('aria-valuenow'), '0', 'wiping the body does not clean the neck');
    await stroke(zigzag(66));
    await phase('snap');
    await stroke([at(60, 30), at(75, 30)]);
    await page.waitForTimeout(150);
    await phase('snap');
    await stroke([at(60, 30), at(85, 30), at(110, 32), at(140, 34)]);
    const token = page.locator('.syringe-tool-token');
    await token.waitFor();
    await token.click();
    const grip = page.locator('[data-syringe-plunger]');
    // Pull at once, while the bench may still be settling in.
    const a = await grip.boundingBox(), track = await page.locator('[data-syringe-track]').boundingBox();
    const from = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
    await stroke(Array.from({ length: 8 }, (_, i) => ({ x: from.x + track.width * .7 * i / 7, y: from.y })));
    assert(Number(await grip.getAttribute('aria-valuenow')) > 3, `the plunger follows the pull: ${await grip.getAttribute('aria-valuenow')}`);
    await grip.focus();
    await page.keyboard.press('Home');
    for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowRight');
    await page.locator('.syringe-confirm').click();
    const barrel = page.locator('[data-syringe-barrel]');
    await barrel.waitFor();
    assert.equal(await page.locator('main').getAttribute('data-attempts'), '1', 'air is practice, not an answer');
    // Every bubble sits inside the drawn barrel.
    assert(await page.evaluate(() => {
      const art = document.querySelector('.syringe-body-art').getBoundingClientRect();
      return [...document.querySelectorAll('.syringe-bubbles i')].every(node => {
        const r = node.getBoundingClientRect(), y = (r.top + r.height / 2 - art.top) / art.height, x = (r.left + r.width / 2 - art.left) / art.width;
        return y > .23 && y < .77 && x > 65 / 420 && x < 276 / 420;
      });
    }), 'bubbles are in the barrel');
    await clearAir(page);
    await page.locator('[data-workbench-step="step_recheck_label"]').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (reducedMotion === 'reduce') assert.equal(await page.locator('.fx-piece').count(), 0, 'no flying shapes with reduced motion');
    await page.waitForTimeout(1500);
    assert.equal(await page.locator('.fx-piece').count(), 0, 'flying shapes clean up after themselves');
    assert.deepEqual(errors, []);
    console.log(`${width}x${height}${touch ? ' touch' : ''} ${reducedMotion}: wipe, snap, draw and air passed.`);
    await context.close();
  };
  const sizes = [[1440, 900, false, 'no-preference'], [1024, 768, true, 'no-preference'], [390, 844, true, 'no-preference'], [844, 390, true, 'no-preference'], [1024, 768, false, 'reduce']];
  for (const size of sizes) await run(size);
} finally {
  await browser?.close();
  await server.close();
}
