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
  browser = await chromium.launch({ args: ['--disable-webgl'], executablePath: process.env.CARDIOSIM_CHROMIUM });
  for (const viewport of [{ width: 1200, height: 850 }, { width: 1024, height: 768 }, { width: 844, height: 390 }, { width: 390, height: 844 }]) {
    const inlineTouch = viewport.width <= 844;
    const page = await browser.newPage({ viewport, hasTouch: inlineTouch, isMobile: inlineTouch, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(7000);
    const caseId = viewport.width === 844 ? 'case-02' : 'case-01';
    const game = new CaseEngine(getGameCase(caseId));
    game.mission.jumpTo('ECG_PLACEMENT');
    // Skin preparation comes first; these checks start at the leads.
    for (const item of ['cotton', 'alcohol', 'gel']) { game.selectECGPreparation(item); game.completeECGPreparation(); }
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), {
      key: checkpointKey(game.checkpoint().caseId), save: game.checkpoint(),
    });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`);
    await page.locator('.saved-round-resume').click();
    const launch = page.locator('.ecg-keyboard-launch');
    await page.locator('main[data-mission=ECG_PLACEMENT]').waitFor();
    if (await launch.isVisible()) await launch.click();
    const board = page.locator('.ecg-mobile-procedure');
    const lead = board.locator('[data-ecg-tray-lead=V1]');
    const target = board.locator('[data-mobile-ecg-target=V1]');
    const main = page.locator('main');
    const center = async el => {
      const box = await el.boundingBox();
      assert(box);
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    async function hold() {
      await lead.focus();
      const from = await center(lead), to = await center(target);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await page.locator('.lead-ghost').waitFor({state:'attached'});
    }
    await hold();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.equal(await main.getAttribute('data-ecg-placed'), '0', 'releasing a cancelled lead over its target must not place it');
    assert.equal(await lead.getAttribute('aria-pressed'), 'false');
    await page.locator('.lead-ghost').waitFor({state:'detached'});
    // A release back on the source may synthesize a click. It must not
    // re-arm the lead.
    await hold();
    await page.keyboard.press('Escape');
    const from = await center(lead);
    await page.mouse.move(from.x, from.y);
    await page.mouse.up();
    assert.equal(await lead.getAttribute('aria-pressed'), 'false');
    // Keyboard activation immediately after a cancelled pointer is still valid.
    await lead.press('Enter');
    // Focus goes to the first free site, which is a limb site now.
    await board.locator('.ecg-mobile-target').first().and(page.locator(':focus')).waitFor();
    assert.equal(await lead.getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Escape');
    assert.equal(await lead.getAttribute('aria-pressed'), 'false');
    if (inlineTouch) {
      const cdp = await page.context().newCDPSession(page);
      const to = await center(target);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
      await page.locator('.lead-ghost').waitFor({ state: 'attached' });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      assert.equal(await lead.getAttribute('aria-pressed'), 'false', 'OS-cancelled touch must not leave a lead armed');
      await page.locator('.lead-ghost').waitFor({ state: 'detached' });
      assert.equal(await main.getAttribute('data-ecg-placed'), '0');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
      // Older browsers deliver a MouseEvent click with no pointer ID. Even
      // if the OS assigned a different ID, a fresh primary press starts over.
      const freshClickAllowed = await board.evaluate(node => node.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })));
      assert(freshClickAllowed, 'a cancelled finger must not swallow a new finger’s ID-less compatibility click');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await target.tap();
    } else {
      await hold();
      await page.mouse.up();
    }
    assert.equal(await main.getAttribute('data-ecg-placed'), '1', 'a fresh, deliberate placement still works');
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    assert.equal(await main.getAttribute('data-attempts'), '0');
    assert.deepEqual(errors, []);
    console.log(`${caseId} · ${viewport.width} × ${viewport.height}: cancelled leads stay put; fresh placement works`);
    await page.close();
  }
} finally { await browser?.close(); await server.close(); }
