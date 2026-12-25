// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-ecg-placement-landscape.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [id, width, height] of [['case-01', 568, 320], ['case-02', 844, 390]]) {
    const game = new CaseEngine(getGameCase(id));
    game.mission.jumpTo('ECG_PLACEMENT');
    // Skin preparation comes first; these checks start at the leads.
    for (const item of ['cotton', 'alcohol', 'gel']) { game.selectECGPreparation(item); game.completeECGPreparation(); }
    const save = game.checkpoint();
    const key = checkpointKey(save.caseId);
    const resizeStation = width === 844;
    const viewport = resizeStation ? { width: 1280, height: 800 } : { width, height };
    const page = await browser.newPage({ viewport, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    page.setDefaultTimeout(12_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key, save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${id}`);
    await page.locator('.saved-round-resume').tap();
    const main = page.locator('main[data-mission=ECG_PLACEMENT]');
    const ids = game.config.ecg.targets.map(item => item.id);
    if (resizeStation) {
      const launch = main.locator('.ecg-keyboard-launch');
      const dialog = main.locator('dialog.ecg-keyboard-dialog:modal');
      await launch.press('Enter');
      const dialLead = dialog.locator(`[data-ecg-tray-lead="${ids[0]}"]`);
      await dialLead.press('Enter');
      await page.setViewportSize({ width, height });
      await dialog.waitFor({ state: 'hidden' });
      const focused = main.locator(`.ecg-mobile-procedure [data-ecg-tray-lead="${ids[0]}"]:focus`);
      await focused.waitFor();
      assert.equal(await focused.getAttribute('aria-pressed'), 'true');
      await page.keyboard.press('Escape');
    }
    const board = main.locator('.ecg-mobile-procedure');
    const lead = id => board.locator(`[data-ecg-tray-lead="${id}"]`);
    const target = id => board.locator(`[data-mobile-ecg-target="${id}"]`);
    const hint = board.getByRole('button', { name: 'ใบ้', exact: true });
    const confirm = board.getByRole('button', { name: 'ยืนยัน ECG' });
    await board.waitFor();
    const hit = async locator => assert.ok(await locator.evaluate(node => {
      const r = node.getBoundingClientRect();
      return r.width >= 44 && r.height >= 44 &&
        node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), `${await locator.getAttribute('aria-label') ?? await locator.textContent()} at ${width}×${height} must be immediately reachable`);
    for (const id of ids) {
      await hit(lead(id));
      await hit(target(id));
      assert.doesNotMatch(await target(id).getAttribute('aria-label'), /V[1-6]|\b(?:RA|LA|RL|LL)\b/, 'targets do not name the answer');
    }
    await hit(hint);
    await hit(confirm);
    assert(await board.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      const utilities = document.querySelector('.hud-utilities').getBoundingClientRect();
      const emergency = document.querySelector('.hud-emergency').getBoundingClientRect();
      return bounds.top >= Math.max(utilities.bottom, emergency.bottom) && bounds.bottom <= innerHeight &&
        bounds.y + el.clientHeight >= el.querySelector('.ecg-mobile-actions').getBoundingClientRect().bottom;
    }), 'both HUD and bottom actions stay visible');

    if (process.env.CARDIOSIM_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.CARDIOSIM_SCREENSHOT_DIR}/cardio-r150-placement-after-${width}x${height}.png` });
    }
    await hint.tap();
    await main.locator('.ecg-mobile-procedure.show-hints').waitFor();
    assert.match(await board.locator('.ecg-mobile-feedback').textContent(), /เส้นหรือวงชี้จุดวาง/);
    await hit(lead(ids[5]));
    await hit(target(ids[5]));

    // Dispatch browser touch input (not synthetic DOM clicks/pointers) for a continuous drag.
    const cdp = await page.context().newCDPSession(page);
    const point = async el => el.evaluate(node => {
      const r = node.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    });
    const from = await point(lead(ids[0]));
    const firstTarget = game.config.ecg.targets[0];
    const image = game.config.ecg.layout.image;
    const coordinates = { x: (firstTarget.x - image.x) / image.width, y: (firstTarget.y - image.y) / image.height };
    // Check both the real anatomical hotspot and the large letter proxy on the two devices.
    const to = resizeStation ? await point(target(ids[0])) :
      await board.locator('.ecg-mobile-map > img').evaluate((img, normalized) => {
        const r = img.getBoundingClientRect();
        return { x: r.x + r.width * normalized.x, y: r.y + r.height * normalized.y };
      }, coordinates);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 6; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{
        x: from.x + (to.x - from.x) * i / 6,
        y: from.y + (to.y - from.y) * i / 6,
      }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await target(ids[0]).and(page.locator(`[data-occupied="${ids[0]}"]`)).waitFor();

    for (const id of ids.slice(1)) {
      await lead(id).tap();
      await target(id).tap();
      await target(id).and(page.locator(`[data-occupied="${id}"]`)).waitFor();
    }
    assert.equal(await main.getAttribute('data-attempts'), '0', 'placement stays tentative before confirmation');
    assert.equal(await main.getAttribute('data-ecg-placed'), '10');
    await confirm.tap();
    await board.getByRole('button', { name: 'บันทึก ECG' }).waitFor();
    assert.equal(await main.getAttribute('data-ecg-confirmed'), 'true');
    assert.equal(await main.getAttribute('data-attempts'), '1');
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    await board.getByRole('button', { name: 'บันทึก ECG' }).tap();
    await page.locator('main[data-mission=ECG_INTERPRETATION]').waitFor();
    assert.deepEqual(errors, []);
    console.log(`${id} at ${width}×${height}: touch drag, touch placement and confirmation with no scrolling passed`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
