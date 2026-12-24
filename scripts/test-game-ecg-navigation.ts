import assert from 'node:assert/strict';
import { chromium, type Locator, type Page } from 'playwright';
import { createServer } from 'vite';
import { verticalSlice } from '../src/game/cases/verticalSlice';
import { CaseEngine } from '../src/game/core/CaseEngine';

const checkpointKey = `cardiosim.phaser.checkpoint.${verticalSlice.id}.v2`;
const game = new CaseEngine(verticalSlice);
game.mission.jumpTo('ECG_PLACEMENT');
// Skin preparation comes first; these checks start at the leads.
for (const item of ['cotton', 'alcohol', 'gel'] as const) { game.selectECGPreparation(item); game.completeECGPreparation(); }

async function focused(button: Locator) {
  const page = button.page();
  try {
    await button.and(page.locator(':focus')).waitFor({ timeout: 4000 });
  } catch (error) {
    const active = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    throw new Error(`Expected ${await button.getAttribute('aria-label')} to have focus; active: ${active}`, { cause: error });
  }
}

async function placements(page: Page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) || '{}').leadPlacements, checkpointKey);
}

const server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert.ok(address && typeof address !== 'string');
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_BROWSER_EXECUTABLE,
  });
  for (const width of [390, 1200]) {
    const mobile = width < 760;
    const page = await browser.newPage({ viewport: { width, height: 850 }, hasTouch: mobile });
    const errors: Error[] = [];
    page.on('pageerror', error => errors.push(error));
    await page.addInitScript(({ key, checkpoint }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(checkpoint));
    }, { key: checkpointKey, checkpoint: game.checkpoint() });
    await page.goto(`http://127.0.0.1:${address.port}/game.html`);
    await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก', exact: true }).click();

    const launch = page.locator('.ecg-keyboard-launch');
    if (!mobile) {
      await launch.focus();
      await page.keyboard.press('Enter');
    }
    const board = page.locator('.ecg-mobile-procedure');
    await board.waitFor();
    const firstLead = board.getByRole('button', { name: /^เลือกสาย V1/ });
    const secondLead = board.getByRole('button', { name: /^เลือกสาย V2/ });
    // Focus follows the letters on the board, so it starts at A and B whatever lead is held.
    const firstTarget = board.locator('[data-mobile-ecg-target="RA"]');
    const secondTarget = board.locator('[data-mobile-ecg-target="LA"]');
    if (mobile) await firstLead.focus();
    await focused(firstLead);

    await page.keyboard.press('Enter');
    await focused(firstTarget);
    await page.keyboard.press('ArrowRight');
    await focused(secondTarget);
    await page.keyboard.press('Enter');
    await focused(secondLead);
    assert.deepEqual(await placements(page), { V1: 'LA' });

    await page.keyboard.press('ArrowLeft');
    await focused(firstLead);
    await page.keyboard.press('Enter');
    await focused(secondTarget);
    await page.keyboard.press('Escape');
    await focused(firstLead);
    assert.equal(await firstLead.getAttribute('aria-pressed'), 'false');
    assert.deepEqual(await placements(page), { V1: 'LA' });
    assert.equal(await board.isVisible(), true);

    await page.keyboard.press('Enter');
    const cancel = board.getByRole('button', { name: 'ยกเลิกการเลือก V1', exact: true });
    if (mobile) await cancel.tap();
    else await cancel.press('Enter');
    await cancel.waitFor({ state: 'hidden' });
    assert.deepEqual(await placements(page), { V1: 'LA' });

    const hint = board.getByRole('button', { name: 'ใบ้', exact: true });
    await firstLead.evaluate(button => {
      (button as HTMLButtonElement).click();
      button.closest('.ecg-mobile-procedure')?.querySelector<HTMLButtonElement>('.ecg-mobile-actions button')?.focus();
    });
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await focused(hint);

    await firstLead.focus();
    await page.keyboard.press('Enter');
    await focused(secondTarget);
    await board.getByRole('button', { name: 'คืน V1 เข้าถาด', exact: true }).press('Enter');
    await focused(firstLead);
    assert.deepEqual(await placements(page), {});

    if (!mobile) {
      // The existing return action keeps the lead selected for immediate reuse.
      await page.keyboard.press('Escape');
      await cancel.waitFor({ state: 'hidden' });
      await page.keyboard.press('Escape');
      await focused(launch);
    }
    assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log('ECG keyboard navigation and selection cancellation passed on desktop and compact touch layouts.');
} finally {
  await browser?.close();
  await server.close();
}
