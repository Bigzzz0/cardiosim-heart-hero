// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-recovery-mobile.ts
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { getGameCase } from '../src/game/cases';
import { CaseEngine } from '../src/game/core/CaseEngine';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert.ok(address && typeof address !== 'string');
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });

  for (const [caseId, width, height] of [['case-01', 667, 375], ['case-02', 568, 320]] as const) {
    const game = new CaseEngine(getGameCase(caseId));
    game.mission.jumpTo('PATIENT_STABILIZED');
    const page = await browser.newPage({
      viewport: { width: height, height: width }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(15_000);
    await page.addInitScript(saved => {
      localStorage.setItem(`cardiosim.phaser.checkpoint.${saved.caseId}.v2`, JSON.stringify(saved));
    }, game.checkpoint());
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`);
    await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก', exact: true }).tap();
    await page.locator('.recovery-plaque__wait').waitFor();
    await page.setViewportSize({ width, height });

    // The card's middle could still be tapped while the blue results label was covered.
    for (const state of ['wait', 'result']) {
      const label = page.locator(`.recovery-plaque__${state}`);
      await label.waitFor();
      const clear = await label.evaluate(node => {
        const note = document.querySelector('.mission-collapsed')!.getBoundingClientRect();
        const card = node.closest('button')!.getBoundingClientRect();
        const monitor = document.querySelector('.monitor-zoom-btn')!.getBoundingClientRect();
        return card.bottom <= note.top && monitor.bottom <= card.top && note.bottom <= innerHeight;
      });
      assert.ok(clear, `${caseId} ${width}×${height}: recovery ${state} overlaps the nurse note or monitor`);
    }
    await page.locator('.mission-toggle').tap();
    await page.locator('.mission-toggle[aria-expanded=true]').tap();
    await page.locator('.recovery-plaque__result').tap();
    await page.locator('main[data-mission=CASE_SUMMARY] .result-card').waitFor();
    console.log(`${caseId} ${width}×${height}: recovery controls clear, results tappable`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
