import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { verticalSlice } from '../src/game/cases/verticalSlice.ts';
import { openAmpoule } from './workbench-browser-helpers.mjs';
import { checkpointKey } from '../src/types/courseProgress.ts';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  const game = new CaseEngine(verticalSlice);
  game.mission.jumpTo('MEDICATION');
  const steps = game.mission.current.activity.steps;
  const index = steps.findIndex(step => step.interaction?.kind === 'syringe-withdrawal');
  assert(index >= 0);
  game.activitySteps = steps.slice(0, index).map(step => step.id);
  const save = game.checkpoint();
  for (const [width, height, start, key] of [
    [1440, 900, '.syringe-tool-token', 'Enter'],
    [390, 844, '.ampoule-drop-target', 'Space'],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 760 });
    page.setDefaultTimeout(12_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    const resume = async () => {
      await page.goto(`http://127.0.0.1:${address.port}/game.html`);
      await page.locator('.saved-round-resume').click();
    };
    await resume();
    const grip = page.locator('[data-syringe-plunger]');
    const focused = button => button.evaluate(node => document.activeElement === node);
    const value = async () => Number(await grip.getAttribute('aria-valuenow'));
    const minus = page.locator('.syringe-adjust button').first();
    const plus = page.locator('.syringe-adjust button').last();
    const confirm = page.locator('.syringe-confirm');
    const action = page.locator('[data-ampoule-action]');
    for (const phase of ['wipe', 'wipe', 'snap']) {
      await page.locator(`[data-ampoule-phase="${phase}"]`).waitFor();
      await action.press(key);
    }
    // The stars take the focus; the key goes on without waiting for them.
    const go = page.locator('[data-hands-on-next]:focus');
    await go.waitFor();
    await go.press(key);
    await page.locator('.syringe-tool-token:focus').waitFor();
    await page.locator(start).press(key);
    await grip.waitFor();
    assert(await focused(grip), 'keyboard placement hands control to the slider');
    await page.keyboard.press('ArrowRight');
    assert.equal(await value(), 0.1);
    await minus.press(key);
    assert.equal(await value(), 0);
    assert(await minus.isDisabled() && await focused(grip), 'lower limit does not lose focus');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await plus.press(key);
    assert.equal(await value(), Number(await grip.getAttribute('aria-valuemax')));
    assert(await plus.isDisabled() && await focused(grip), 'upper limit does not lose focus');
    await minus.press(key);
    assert(await focused(minus), 'non-limit adjustment remains repeatable');
    await confirm.press(key);
    await page.locator('.feedback.error').waitFor();
    assert(await focused(grip), 'rejected confirmation returns to manual adjustment');
    await page.keyboard.press('Home');
    const tenths = Math.round(steps[index].interaction.targetAmount * 10);
    for (let i = 0; i < tenths; i++) await page.keyboard.press('ArrowRight');
    await confirm.press(key);
    const barrel = page.locator('[data-syringe-barrel]');
    await barrel.waitFor();
    assert(await focused(barrel), 'the bubbles take over from the confirm button');
    for (let i = 0; i < 3; i++) await barrel.press(key);
    await page.locator('[data-syringe-push]').waitFor();
    // Held far too long: the push ends by itself and the key must not skip the stars it lands on.
    if (key === 'Space') {
      await page.keyboard.down('Space');
      for (let i = 0; i < 32; i++) { await page.waitForTimeout(100); await page.keyboard.down('Space'); }
      await page.keyboard.up('Space');
      await page.locator('.hands-on-stars').waitFor();
    } else await barrel.press(key);
    await go.waitFor();
    await go.press(key);
    const next = page.locator(`[data-workbench-step="${steps[index + 1].id}"] [data-workbench-object]`).first();
    await next.waitFor();
    assert(await focused(next), 'successful confirmation still focuses the next step');
    assert.equal(await page.locator('main').getAttribute('data-decision-confirmed'), 'false');
    await resume();
    await openAmpoule(page);
    const tool = page.locator('.syringe-tool-token');
    if (width < 760) await tool.tap();
    else await tool.click();
    await grip.waitFor();
    assert.equal(await focused(grip), false, 'pointer placement does not move focus to the slider');
    assert.equal(await value(), 0);
    const track = page.locator('[data-syringe-track]');
    if (width < 760) await track.tap();
    else await track.click();
    assert(await value() > 0 && await focused(grip), 'direct scale activation still sets and focuses the grip');
    assert.deepEqual(errors, []);
    console.log(`${width}px: keyboard placement, both limits, retry, next step and pointer placement passed.`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
