// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-abc-landscape.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [caseId, width, height, touch, reducedMotion] of [
    ['case-02', 480, 280, true, 'reduce'],
    ['case-01', 568, 320, true, 'no-preference'],
    ['case-02', 390, 844, true, 'reduce'],
    ['case-01', 1280, 800, false, 'no-preference'],
  ]) {
    const game = new CaseEngine(getGameCase(caseId));
    game.mission.jumpTo('ABC_ASSESSMENT');
    const save = game.checkpoint();
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion,
    });
    page.setDefaultTimeout(10_000);
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`);
    const activate = locator => touch ? locator.tap() : locator.click();
    await activate(page.locator('.saved-round-resume'));
    const room = page.locator('main[data-mission=ABC_ASSESSMENT]');
    const hand = room.locator('[data-tool-id=hand]');
    await activate(hand);
    await hand.and(page.locator('[aria-pressed=true]')).waitFor();
    const label = `${caseId} ${width}×${height}`;
    if (width === 480 && process.env.CARDIOSIM_ABC_SHOT) {
      await page.screenshot({ path: process.env.CARDIOSIM_ABC_SHOT });
    }
    if (height <= 320) {
      const monitor = room.getByRole('button', { name: 'ขยายดูหน้าจอมอนิเตอร์' });
      await activate(monitor);
      await activate(room.getByRole('button', { name: 'ย่อหน้าจอมอนิเตอร์' }));
      await room.locator('.monitor:not(.is-extended)').waitFor();
    }

    for (const target of ['head', 'chest', 'wrist']) {
      if (await hand.getAttribute('aria-pressed') !== 'true') await activate(hand);
      await hand.and(page.locator('[aria-pressed=true]')).waitFor();
      const button = room.locator(`[data-patient-hotspot=${target}].has-marker`);
      await button.waitFor();
      let point;
      let state;
      const deadline = Date.now() + 2_000;
      do {
        state = await button.evaluate(node => {
          const box = node.getBoundingClientRect();
          const stage = node.closest('.room-stage');
          const map = JSON.parse(stage.dataset.worldView);
          const canvas = stage.querySelector('.phaser-host canvas').getBoundingClientRect();
          const hotspot = JSON.parse(node.closest('main').dataset.patientTargets)
            .find(item => item.id === node.dataset.patientHotspot);
          const x = box.x + box.width / 2, y = box.y + box.height / 2;
          const mapped = Math.abs(x - (canvas.left + (hotspot.x - map.x) * canvas.width / map.width)) <= 1 &&
            Math.abs(y - (canvas.top + (hotspot.y - map.y) * canvas.height / map.height)) <= 1;
          const hit = document.elementFromPoint(x, y);
          return {
            x, y, mapped,
            usable: box.width >= 44 && box.height >= 44 && node.contains(hit),
            hit: hit?.className ?? 'offscreen',
          };
        });
        if (state.mapped && state.usable) {
          point = state;
          break;
        }
        await page.evaluate(() => new Promise(requestAnimationFrame));
      } while (Date.now() < deadline);
      assert(point, `${label} ${target} does not have a usable mapped touch target: ${JSON.stringify(state)}`);
      if (touch) await page.touchscreen.tap(point.x, point.y);
      else await page.mouse.click(point.x, point.y);
      // Do not trigger the next step before this assessment has been recorded.
      await button.waitFor({ state: 'hidden' });
    }
    assert.equal(await room.getAttribute('data-mistakes'), '0');
    await activate(room.getByRole('button', { name: 'เตรียมติด ECG' }));
    await page.locator('main[data-mission=ECG_PLACEMENT]').waitFor();
    console.log(`${label}: mapped A/B/C actions on the patient, zero mistakes, and ECG continues`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
