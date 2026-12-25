// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-worksheet-landscape.mjs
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
  for (const [caseId, mission, width, height, mobile = true] of [
    ['case-01', 'IO_BALANCE', 568, 320],
    ['case-02', 'IO_BALANCE', 844, 390],
    ['case-02', 'MEDICATION', 568, 320],
    ['case-02', 'IO_BALANCE', 390, 844],
    ['case-02', 'IO_BALANCE', 820, 1180],
    ['case-02', 'IO_BALANCE', 1280, 800, false],
    ['case-02', 'MEDICATION', 1920, 1080, false],
  ]) {
    const game = new CaseEngine(getGameCase(caseId));
    game.mission.jumpTo(mission);
    const save = game.checkpoint();
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(10_000);
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`);
    const activate = locator => mobile ? locator.tap() : locator.click();
    await activate(page.locator('.saved-round-resume'));
    const main = page.locator(`main[data-mission=${mission}]`);
    const worksheet = main.locator('.in-room-activity-surface');
    await worksheet.waitFor();

    const bounds = await worksheet.evaluate(surface => {
      const rect = surface.getBoundingClientRect();
      const clock = document.querySelector('.hud-clock').getBoundingClientRect();
      const objective = document.querySelector('.header-center').getBoundingClientRect();
      const pause = document.querySelector('.hud-utilities').getBoundingClientRect();
      const clearClock = clock.right <= pause.left || clock.bottom <= pause.top;
      const clearObjective = objective.right <= pause.left || objective.bottom <= pause.top;
      const footer = surface.parentElement.querySelector('.mission-actions');
      const helpButton = footer.querySelector('.hint-button');
      const help = helpButton.getBoundingClientRect();
      return { body: surface.clientHeight >= 124 && rect.bottom <= innerHeight,
        scrolls: surface.scrollHeight > surface.clientHeight,
        clearHud: clearClock && clearObjective && pause.bottom <= rect.top,
        footer: rect.bottom <= help.top && help.bottom <= innerHeight &&
          helpButton.contains(document.elementFromPoint(help.x + help.width / 2, help.y + help.height / 2)),
      };
    });
    for (const [check, passed] of Object.entries(bounds)) {
      if (check !== 'scrolls' || height <= 450) {
        assert(passed, `${caseId} ${mission} at ${width}×${height}: ${check}`);
      }
    }

    if (mission === 'IO_BALANCE') {
      const token = worksheet.locator('.io-item-token').first();
      // On entry the player must be able to spot and pick up a source item.
      assert(await token.evaluate(button => {
        const rect = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }), 'source item must be visible before scrolling');
      await activate(token);
      await activate(worksheet.locator('.io-zone').first());
      await token.and(page.locator('.placed')).waitFor();
      // On phones the sums wait behind their title until every card is poured.
      const sums = worksheet.locator('[data-io-stage=sum] > .iob-stage-head button[aria-expanded=false]');
      if (await sums.count()) await activate(sums);
      await activate(worksheet.locator('.io-calculation-panel input').first());
    } else {
      const order = worksheet.locator('.medication-order-card');
      const wasOpen = await order.evaluate(node => node.open);
      await activate(order.locator('summary'));
      assert.notEqual(await order.evaluate(node => node.open), wasOpen);
    }
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    console.log(`${caseId} ${mission} ${width}×${height}: worksheet and footer usable by ${mobile ? 'touch' : 'mouse'}`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
