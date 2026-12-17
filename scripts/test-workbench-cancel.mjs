import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { verticalSlice } from '../src/game/cases/verticalSlice.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({
    headless: true,
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(12_000);
  const game = new CaseEngine(verticalSlice);
  game.mission.jumpTo('MEDICATION');
  game.activitySteps = ['step_order_check'];
  await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), {
    key: checkpointKey(game.checkpoint().caseId), save: game.checkpoint(),
  });
  await page.goto(`http://127.0.0.1:${address.port}/game.html`);
  await page.locator('.saved-round-resume').click();
  const bench = page.locator('[data-workbench-step=step_label_check]');
  const ampoule = bench.locator('[data-workbench-object=ampoule]');
  const reader = bench.locator('[data-workbench-target=label-reader]');
  await ampoule.scrollIntoViewIfNeeded();
  const a = await ampoule.boundingBox(), b = await reader.boundingBox();
  assert(a && b);
  const from = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  const to = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const dragToReader = async () => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await bench.locator('.workbench-ghost').waitFor();
  };

  await dragToReader();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await ampoule.evaluate(element => element.classList.contains('reviewed')), false,
    'Escape during a held pointer must cancel even when it is released over the correct target');
  await ampoule.and(page.locator('[aria-pressed=false]:focus')).waitFor();
  await bench.locator('.workbench-ghost').waitFor({ state: 'detached' });

  await dragToReader();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.mouse.move(from.x, from.y);
  await page.mouse.up();
  assert.equal(await ampoule.getAttribute('aria-pressed'), 'false', 'focus loss must not arm a trailing click');
  await bench.locator('.workbench-ghost').waitFor({ state: 'detached' });
  assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0', 'cancelling gestures is not scored');

  await dragToReader();
  await page.mouse.up();
  await ampoule.and(bench.locator('.reviewed')).waitFor();
  console.log('Case 1 workbench Escape and blur cancel a held drag; a new drag still places it.');
} finally {
  await browser?.close();
  await server.close();
}
