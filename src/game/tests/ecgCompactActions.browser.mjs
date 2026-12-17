// Run after npm run build: node --import tsx src/game/tests/ecgCompactActions.browser.mjs
import assert from 'node:assert/strict';
import { runBuildChecks } from '../../../scripts/qa/browser.mjs';
import { CaseEngine } from '../core/CaseEngine.ts';
import { getGameCase } from '../cases/index.ts';
import { checkpointKey } from '../../types/courseProgress.ts';

await runBuildChecks([
  ['case-01', 480, 270], ['case-02', 480, 280], ['case-02', 568, 320],
].map(([caseId, width, height]) => ({
  name: `Short ECG placement controls • ${caseId} • ${width}×${height}`,
  options: { viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' },
  async run(page) {
    const game = new CaseEngine(getGameCase(caseId));
    game.mission.jumpTo('ECG_PLACEMENT');
    const save = game.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto('/game.html?case=' + caseId);
    await page.locator('.saved-round-resume').tap();
    const main = page.locator('main[data-mission="ECG_PLACEMENT"]');
    const board = main.locator('.ecg-mobile-procedure');
    await board.waitFor();

    const leadId = game.config.ecg.targets[0].id;
    const lead = board.locator(`[data-ecg-tray-lead="${leadId}"]`);
    const target = board.locator(`[data-mobile-ecg-target="${leadId}"]`);
    const cancel = board.getByRole('button', { name: 'ยกเลิกการเลือก ' + leadId, exact: true });
    const restore = board.getByRole('button', { name: 'คืน ' + leadId + ' เข้าถาด', exact: true });

    async function tapInPlace(control) {
      await control.waitFor();
      const layout = await control.evaluate(node => {
        const r = node.getBoundingClientRect();
        const pane = node.closest('.ecg-mobile-procedure').getBoundingClientRect();
        const x = r.x + r.width / 2;
        const y = r.y + r.height / 2;
        return { x, y, fits: r.top >= pane.top && r.bottom <= pane.bottom && r.left >= pane.left &&
          r.right <= pane.right && r.width >= 44 && r.height >= 44,
          reachable: node.contains(document.elementFromPoint(x, y)) };
      });
      assert.ok(layout.fits && layout.reachable, `Can't tap "${await control.innerText()}" without scrolling`);
      // Actual Chromium touch, without Playwright scrolling the button into view.
      await page.touchscreen.tap(layout.x, layout.y);
    }

    async function checkActionRows() {
      const layout = await board.evaluate(node => {
        const status = node.querySelector('.lead-status').getBoundingClientRect();
        const actions = node.querySelector('.ecg-mobile-actions').getBoundingClientRect();
        return { scrollTop: node.scrollTop, statusBottom: status.bottom, actionsTop: actions.top,
          actionsBottom: actions.bottom, boardBottom: node.getBoundingClientRect().bottom };
      });
      assert.ok(layout.scrollTop === 0 && layout.statusBottom <= layout.actionsTop &&
        layout.actionsBottom <= layout.boardBottom, 'Action rows must fit without overlap: ' + JSON.stringify(layout));
    }

    await tapInPlace(lead);
    await cancel.waitFor();
    await checkActionRows();
    await tapInPlace(cancel);
    await cancel.waitFor({ state: 'hidden' });
    assert.equal(await lead.getAttribute('aria-pressed'), 'false');

    await tapInPlace(lead);
    await tapInPlace(target);
    await target.and(page.locator(`[data-occupied="${leadId}"]`)).waitFor();
    await tapInPlace(target);
    await restore.waitFor();
    await checkActionRows();
    if (process.env.CARDIOSIM_ECG_SCREENSHOT && caseId === 'case-02' && height === 280) {
      await page.screenshot({ path: process.env.CARDIOSIM_ECG_SCREENSHOT });
    }
    await tapInPlace(restore);
    await restore.waitFor({ state: 'hidden' });
    assert.equal(await target.getAttribute('data-occupied'), null);
    assert.equal(await main.getAttribute('data-ecg-placed'), '0');
    assert.equal(await main.getAttribute('data-attempts'), '0');
    assert.equal(await main.getAttribute('data-mistakes'), '0');
  },
})));
