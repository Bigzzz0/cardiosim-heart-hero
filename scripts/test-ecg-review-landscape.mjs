// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-ecg-review-landscape.mjs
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
  for (const [id, width, height, touch, reduced] of [
    ['case-01', 568, 320, true, true],
    ['case-02', 844, 390, true, true],
    ['case-02', 390, 844, true, true],
    ['case-01', 820, 1180, true, true],
    ['case-02', 1280, 800, false, false],
    ['case-01', 1366, 400, false, true],
  ]) {
    const g = new CaseEngine(getGameCase(id));
    g.mission.jumpTo('ECG_INTERPRETATION');
    const save = g.checkpoint();
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: touch, hasTouch: touch,
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(10_000);
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${id}`);
    const activate = locator => touch ? locator.tap() : locator.press('Enter');
    await activate(page.locator('.saved-round-resume'));
    const panel = page.locator('.mission-panel.mode-ecg-console');
    const monitor = panel.getByRole('dialog', { name: 'จอทบทวนคลื่น ECG' });
    const slider = monitor.getByRole('slider', { name: 'ตำแหน่งในคลื่น ECG' });
    const zoom = monitor.getByRole('button', { name: 'ขยายจอ ECG', exact: true });
    const collapse = monitor.getByRole('button', { name: 'ย่อจอ ECG', exact: true });
    // Answer cards, or a menu where a sideways phone has no room for them.
    const cards = !(width > height && height <= 450);
    const answer = cards ? panel.locator('.rhythm-cards label').first() : panel.getByRole('combobox');
    const drafted = () => cards ? answer.getByRole('radio').isChecked() : answer.inputValue();
    const videoSelector = '.ecg-monitor-unit video';
    await page.waitForFunction(selector => document.querySelector(selector)?.readyState >= 1, videoSelector);
    const video = page.locator(videoSelector);
    const snapshot = () => video.evaluate(v => ({ time: v.currentTime, paused: v.paused }));
    const hit = async (element, name) => {
      const node = await element.elementHandle();
      try {
        await page.waitForFunction(node => {
          const r = node.getBoundingClientRect();
          return r.width >= 44 && r.height >= 44 &&
            node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }, node, { timeout: 1_500 });
      } catch (error) {
        assert.fail(`${id} at ${width}×${height}: ${name} should be hittable without scrolling; box=${JSON.stringify(await element.boundingBox())}`);
      } finally {
        await node?.dispose();
      }
    };
    await hit(slider, 'ECG seek');
    await hit(zoom, 'enlarge');
    await hit(answer, 'rhythm selection');
    await hit(panel.locator('.full-primary'), 'confirmation');
    await hit(panel.locator('.hint-button'), 'hint');
    if (height <= 450) assert(await panel.evaluate(element => {
      const utilities = document.querySelector('.hud-utilities').getBoundingClientRect();
      const clock = document.querySelector('.hud-clock').getBoundingClientRect();
      const alert = document.querySelector('.hud-emergency').getBoundingClientRect();
      const objective = document.querySelector('.header-center').getBoundingClientRect();
      return element.getBoundingClientRect().top >= Math.max(utilities.bottom, alert.bottom) &&
        clock.right <= utilities.left &&
        [objective, clock, utilities].every(r => alert.right <= r.left || r.right <= alert.left);
    }), 'short landscape must leave the HUD and clock unobstructed');
    if (reduced) assert.deepEqual(await snapshot(), { time: 0, paused: true });
    else await page.waitForFunction(selector => document.querySelector(selector)?.currentTime > 0.3, videoSelector);

    // A draft must survive spotlight view without committing an answer.
    await (cards ? answer.getByRole('radio').check() : answer.selectOption({ index: 1 }));
    const draft = await drafted();
    if (touch) {
      const { width, height } = await slider.boundingBox();
      await slider.tap({ position: { x: width * 0.65, y: height / 2 } });
    } else {
      await zoom.focus();
      await page.keyboard.press('Shift+Tab');
      await slider.and(page.locator(':focus')).waitFor();
      await slider.press('Home');
      for (let n = 0; n < 4; n++) await slider.press('ArrowRight');
      await page.keyboard.press('Tab');
      await zoom.and(page.locator(':focus')).waitFor();
    }
    const held = await snapshot();
    assert.ok(held.paused && held.time > 0, 'seeking must hold the displayed frame');
    await activate(zoom);
    await page.locator('dialog.ecg-monitor-unit:modal').waitFor();
    await hit(collapse, 'collapse enlarged strip');
    assert.deepEqual(await snapshot(), held);
    if (touch) await collapse.tap();
    else await page.keyboard.press('Escape');
    await zoom.and(page.locator(':focus')).waitFor();
    assert.deepEqual(await snapshot(), held);
    assert.equal(await drafted(), draft);
    await activate(monitor.getByRole('button', { name: 'เล่นต่อ', exact: true }));
    await page.waitForFunction(({ selector, time }) => {
      const v = document.querySelector(selector);
      return v && !v.paused && Math.abs(v.currentTime - time) > 0.1;
    }, { selector: videoSelector, time: held.time });
    if (height <= 450) {
      await activate(panel.locator('.hint-button'));
      await panel.locator('.feedback').waitFor();
      await hit(slider, 'ECG seek with feedback showing');
      await hit(answer, 'rhythm selection with feedback showing');
      await hit(panel.locator('.full-primary'), 'confirmation with feedback showing');
    }
    assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
    assert.equal(await page.locator('main').getAttribute('data-attempts'), '0');
    assert.deepEqual(errors, []);
    console.log(`${id} ${width}×${height}: ECG review by ${touch ? 'touch' : 'keyboard'}, held frame and draft preserved`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
