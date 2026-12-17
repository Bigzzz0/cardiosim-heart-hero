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
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [id, width, height] of [['case-01', 1280, 800], ['case-02', 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(6_000);
    const game = new CaseEngine(getGameCase(id));
    game.mission.jumpTo('DIAGNOSIS');
    const slotId = game.mission.current.decision.slots[0].id;
    const optionId = game.mission.current.decision.options[0].id;
    const save = game.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${id}`);
    await page.locator('.saved-round-resume').click();
    const slot = page.locator(`[data-answer-slot="${slotId}"]`);
    const option = page.locator(`[data-answer-option="${optionId}"]`);
    const undo = page.locator('.pocket-undo');
    const remove = slot.locator('..').locator('.answer-remove');
    const focused = () => slot.and(page.locator(':focus')).waitFor();
    const isFilled = () => slot.evaluate(button => button.classList.contains('filled'));
    await slot.press('Enter');
    await option.and(page.locator(':focus')).press('Enter');
    assert.equal(await isFilled(), true);
    await remove.press('Enter');
    assert.equal(await isFilled(), false);
    assert.equal(await slot.evaluate(button => document.activeElement === button), true, 'remove returns focus to the pocket');
    await undo.press('Enter');
    await focused();
    assert.equal(await isFilled(), true);
    assert.equal(await undo.isDisabled(), true);
    assert.equal(await page.locator('main').getAttribute('data-decision-confirmed'), 'false');
    assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
    console.log(`${id}: keyboard remove and undo preserve draft and focus at ${width}px`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
