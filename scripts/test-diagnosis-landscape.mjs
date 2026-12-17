// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-diagnosis-landscape.mjs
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
  for (const [caseId, width, height, mobile, reducedMotion] of [
    ['case-02', 568, 320, true, 'reduce'],
    ['case-01', 844, 390, true, 'no-preference'],
    ['case-02', 1280, 800, false, 'no-preference'],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: mobile, hasTouch: mobile, reducedMotion,
    });
    page.setDefaultTimeout(10_000);
    const game = new CaseEngine(getGameCase(caseId));
    game.mission.jumpTo('DIAGNOSIS');
    const save = game.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`);
    const activate = (button) => mobile ? button.tap() : button.click();
    await activate(page.locator('.saved-round-resume'));
    const main = page.locator('main[data-mission=DIAGNOSIS]');
    const board = main.locator('.matching-board');
    const pocket = board.locator('.answer-slot').first();
    const choice = board.locator('.answer-card').first();
    await main.waitFor();
    if (process.env.CARDIOSIM_DIAGNOSIS_SHOT && width === 568) {
      await page.screenshot({ path: process.env.CARDIOSIM_DIAGNOSIS_SHOT });
    }
    const layout = await board.evaluate(node => {
      const panel = node.closest('.mission-panel');
      const frame = node.closest('.in-room-decision-surface').getBoundingClientRect();
      const help = panel.querySelector('.hint-button');
      const submit = panel.querySelector('.full-primary').getBoundingClientRect();
      const utils = document.querySelector('.hud-utilities').getBoundingClientRect();
      const hits = element => {
        const r = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      };
      const evidence = panel.querySelector('.evidence-strip summary');
      return {
        playVisible: hits(node.querySelector('.answer-slot')) && hits(node.querySelector('.answer-card')),
        guideVisible: hits(panel.querySelector('.surface-guide summary')) && hits(evidence) &&
          evidence.getBoundingClientRect().bottom <= frame.bottom,
        fixedActions: hits(help) && frame.bottom <= submit.top && submit.bottom <= innerHeight,
        clearHud: utils.bottom <= panel.getBoundingClientRect().top,
        columnsScroll: [...node.querySelectorAll('.answer-slots, .answer-options')].every(
          list => list.clientHeight >= 60 && list.scrollHeight > list.clientHeight),
      };
    });
    for (const [check, passed] of Object.entries(layout)) {
      if (check !== 'columnsScroll' || mobile) assert(passed, `${caseId} ${width}×${height} ${check}`);
    }

    const evidence = main.locator('.evidence-strip');
    await activate(evidence.locator('summary'));
    await evidence.and(page.locator('[open]')).waitFor();
    await activate(evidence.locator('summary'));
    const guide = main.locator('.surface-guide');
    await activate(guide.locator('summary'));
    await guide.locator('p').waitFor();
    await activate(guide.locator('summary'));

    if (mobile) {
      await activate(pocket);
      await activate(choice);
    } else {
      await pocket.press('Enter');
      await choice.and(page.locator(':focus')).press('Enter');
    }
    await pocket.and(page.locator('.filled')).waitFor();
    assert.equal(await main.getAttribute('data-decision-confirmed'), 'false');
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    if (reducedMotion === 'reduce') {
      assert.equal(await choice.locator('.placement-receipt i').evaluate(badge =>
        getComputedStyle(badge).animationName), 'none', 'confirmed visual position does not use motion when reduced');
    }
    const remove = pocket.locator('..').locator('.answer-remove');
    const undo = board.locator('.pocket-undo');
    if (mobile) {
      await activate(remove);
      await activate(undo);
    } else {
      await remove.press('Enter');
      assert.equal(await pocket.evaluate(button => document.activeElement === button), true);
      await undo.press('Enter');
      await pocket.and(page.locator(':focus')).waitFor();
    }
    await pocket.and(page.locator('.filled')).waitFor();

    // The two scroll positions are independent; keyboard focus moves the
    // appropriate list without taking the other list or the footer with it.
    const lists = board.locator('.answer-slots,.answer-options');
    const selectedPocketScroll = await lists.first().evaluate(list => {
      const mustScroll = list.scrollHeight > list.clientHeight;
      list.querySelector('.answer-slot-wrap:last-child .answer-slot').focus();
      return { mustScroll, position: list.scrollTop };
    });
    if (selectedPocketScroll.mustScroll) {
      assert(selectedPocketScroll.position > 0, 'focus moves through the offscreen pockets');
    }
    assert.equal(await lists.last().evaluate(list => list.scrollTop), 0, 'card stack did not move');
    console.log(`${caseId} ${width}×${height}: ${mobile ? 'touch' : 'keyboard'} assignment, remove/undo and evidence/guide`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
