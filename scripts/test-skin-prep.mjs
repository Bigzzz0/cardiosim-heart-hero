// Skin preparation played with a real mouse or finger: rub, wipe, then dab.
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
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ channel: process.env.CARDIOSIM_BROWSER_CHANNEL, args: ['--disable-webgl'] });
  for (const [width, height, touch, caseId] of [[1440, 900, false, 'case-01'], [1024, 768, true, 'case-02'], [390, 844, true, 'case-01'], [844, 390, true, 'case-02'], [568, 320, true, 'case-01']]) {
    const name = `${caseId} ${width}x${height}`;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    await page.route('https://fonts.*/**', route => route.abort());
    const game = new CaseEngine(getGameCase(caseId));
    game.mission.jumpTo('ECG_PLACEMENT');
    const key = checkpointKey(game.config.id);
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key, save: game.checkpoint() });
    await page.goto(`${origin}/game.html?case=${caseId}`);
    await page.locator('.saved-round-resume').click();
    const chest = page.locator('.skin-prep-chest');
    await chest.waitFor();
    await page.waitForTimeout(800); // the room camera settles before the board is measured
    const completed = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)).ecgPreparation.completed, key);
    const cdp = await context.newCDPSession(page);
    const press = async (x, y) => touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }) : (await page.mouse.move(x, y), page.mouse.down());
    const move = (x, y) => touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }) : page.mouse.move(x, y);
    const release = () => touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : page.mouse.up();
    const middle = async locator => { const box = await locator.boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
    const sites = () => page.evaluate(() => [...document.querySelectorAll('[data-prep-site]')].map(site => { const at = site.getScreenCTM(); return [at.e, at.f]; }));

    // Rubbing with the wrong tool, or with none, changes nothing.
    await press(...await middle(page.locator('[data-ecg-preparation=gel]')));
    for (const [x, y] of await sites()) await move(x, y);
    await release();
    assert.equal(await page.locator('[data-prep-site][data-done]').count(), 0, `${name}: steps cannot be skipped by dragging`);

    for (const [index, step] of ['cotton', 'alcohol', 'gel'].entries()) {
      const [x, y] = await middle(page.locator(`[data-ecg-preparation=${step}]`));
      const reach = (await chest.boundingBox()).width * .05;
      await press(x, y);
      await move(x, y - 12);
      await page.locator(`.skin-prep-chest[data-prep-step=${step}]`).waitFor();
      const points = await sites();
      if (step === 'gel') {
        await release();
        for (const [px, py] of points) { await press(px, py); await release(); }
      } else {
        await move(...points[0]);
        await release();
        assert.equal((await completed()).length, index, `${name}: touching one point does not finish ${step}`);
        await press(...points[0]);
        for (const [px, py] of points) for (let pass = 0; pass < 3; pass += 1) { await move(px - reach, py); await move(px + reach, py); }
        await release();
      }
      await page.waitForFunction(({ key, count }) => JSON.parse(localStorage.getItem(key)).ecgPreparation.completed.length === count, { key, count: index + 1 }, { timeout: 6000 });
    }
    assert.equal(await page.locator('main').getAttribute('data-attempts'), '0', `${name}: preparation is not graded`);
    await page.locator('.skin-prep-panel').waitFor({ state: 'detached' });
    console.log(`PASS ${name}`);
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
