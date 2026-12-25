// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-io-care-undo-focus.mjs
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
  const { port } = server.httpServer.address();
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  for (const [id, width, height, initial, first, second, finalKey] of [
    ['case-01', 1280, 800, '', 2, 4, 'Enter'],
    ['case-02', 390, 844, '1234', 1, 4, 'Space'],
  ]) {
    const game = new CaseEngine(getGameCase(id));
    assert(game.mission.jumpTo('IO_BALANCE'));
    if (initial) game.setResponse('care', initial);
    const save = game.checkpoint();
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${port}/game.html?case=${id}`, { waitUntil: 'domcontentloaded' });
    await page.locator('.saved-round-resume').click();
    const main = page.locator('main[data-mission=IO_BALANCE]');
    const choices = main.locator('.io-care button');
    const undo = main.getByRole('button', { name: 'ย้อนการเลือกการดูแล' });
    const selected = () => choices.evaluateAll(buttons => buttons.map((b, i) =>
      b.getAttribute('aria-pressed') === 'true' ? String(i + 1) : '').join(''));
    const focused = button => button.evaluate(b => b === document.activeElement);
    // On phones the parts open one after another; care may be opened early by its title.
    const care = main.locator('[data-io-stage=care] > .iob-stage-head button[aria-expanded=false]');
    if (await care.count()) await care.click();
    assert(await undo.isDisabled());
    assert.equal(await selected(), initial);
    await choices.nth(first).press('Enter');
    const afterFirst = await selected();
    assert.notEqual(afterFirst, initial);
    await choices.nth(second).press('Space');
    assert.notEqual(await selected(), afterFirst);
    await undo.press('Enter');
    assert.equal(await selected(), afterFirst);
    assert(await focused(undo), 'several edits: keep Undo focused for another undo');
    await page.keyboard.press(finalKey);
    assert.equal(await selected(), initial);
    assert(await undo.isDisabled());
    assert(await focused(choices.nth(first)), 'final undo: focus the affected choice rather than the page body');
    if (process.env.CARDIOSIM_IO_UNDO_SCREENSHOT && id === 'case-01') {
      await page.screenshot({ path: process.env.CARDIOSIM_IO_UNDO_SCREENSHOT });
    }
    await page.keyboard.press('Enter');
    assert.equal(await selected(), afterFirst, 'the next activation edits that choice without a fresh Tab traversal');
    await undo.click();
    assert.equal(await selected(), initial);
    assert(!(await focused(choices.nth(first))), 'a pointer undo must not refocus the choice');
    assert.equal(await main.getAttribute('data-attempts'), '0');
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    assert.equal(await main.getAttribute('data-decision-confirmed'), 'false');
    console.log(`${id} · ${width}×${height}: undo chain, final focus, continued edit, pointer and unsubmitted draft verified`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
