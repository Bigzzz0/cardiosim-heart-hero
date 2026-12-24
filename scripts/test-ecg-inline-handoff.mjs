// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-ecg-inline-handoff.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardio-ecg-handoff-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--disable-webgl'], executablePath: process.env.CARDIOSIM_CHROMIUM || undefined });
  for (const [id, width, height] of [['case-01', 390, 844], ['case-02', 844, 390]]) {
    const game = new CaseEngine(getGameCase(id));
    game.mission.jumpTo('ECG_PLACEMENT');
    // Skin preparation comes first; these checks start at the leads.
    for (const item of ['cotton', 'alcohol', 'gel']) { game.selectECGPreparation(item); game.completeECGPreparation(); }
    const save = game.checkpoint();
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: checkpointKey(save.caseId), save });
    await page.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.abort());
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/game.html?case=${id}`);
    await page.locator('.saved-round-resume').click();
    const main = page.locator('main[data-mission=ECG_PLACEMENT]');
    const inline = main.locator(':scope > .ecg-mobile-procedure');
    const launch = main.locator('.ecg-keyboard-launch');
    const drawer = main.locator('.ecg-keyboard-dialog:modal');
    const focused = control => control.and(page.locator(':focus')).waitFor({ timeout: 3500 });
    const target = surface => surface.locator('[data-mobile-ecg-target="V3"]');
    const desktop = { width: 1280, height: 800 };
    const compact = { width, height };

    await inline.locator('[data-ecg-tray-lead="V2"]').press('Enter');
    await focused(inline.locator('[data-mobile-ecg-target="RA"]'));
    await page.keyboard.press('ArrowDown');
    await focused(inline.locator('[data-mobile-ecg-target="V1"]'));
    await page.keyboard.press('ArrowDown');
    await focused(target(inline));
    await page.setViewportSize(desktop);
    await focused(launch);
    assert.equal(await drawer.count(), 0, 'resizing must not open a modal');
    await launch.press('Enter');
    await focused(target(drawer));
    assert.equal(await drawer.locator('[data-ecg-tray-lead="V2"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await main.getAttribute('data-ecg-placed'), '0');
    if (process.env.CARDIOSIM_ECG_HANDOFF_SHOT && id === 'case-01')
      await page.screenshot({ path: process.env.CARDIOSIM_ECG_HANDOFF_SHOT });
    await page.keyboard.press('Enter');
    assert.equal(await target(drawer).getAttribute('data-occupied'), 'V2', 'only explicit confirmation places the draft');
    await page.keyboard.press('Escape');
    await focused(launch);
    await page.setViewportSize(compact);
    await focused(inline.locator('[data-ecg-tray-lead="V1"]'));
    assert.equal(await target(inline).getAttribute('data-occupied'), 'V2');

    const other = page.getByRole('button', { name: 'พักเกม', exact: true });
    await other.focus();
    await page.setViewportSize(desktop);
    await focused(other);
    assert.equal(await main.getAttribute('data-attempts'), '0');
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    assert.deepEqual(errors, []);
    console.log(id, width, height, 'inline keyboard → desktop launcher → original draft target; unrelated focus retained');
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
