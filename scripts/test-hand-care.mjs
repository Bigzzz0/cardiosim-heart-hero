// Washing hands, comforting the patient, and examinations that record as soon as the tool is placed.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { verticalSlice } from '../src/game/cases/verticalSlice.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';
import { performWorkbenchStep } from './workbench-browser-helpers.mjs';

const shots = process.env.SHOTS;
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
const saved = (mission, steps = 0) => {
  const game = new CaseEngine(verticalSlice);
  game.mission.jumpTo(mission);
  if (steps) game.activitySteps = game.mission.current.activity.steps.slice(0, steps).map(step => step.id);
  return game.checkpoint();
};
try {
  await server.listen();
  browser = await chromium.launch({
    args: ['--disable-webgl'], channel: process.env.CARDIOSIM_BROWSER_CHANNEL || undefined,
    executablePath: process.env.CARDIOSIM_BROWSER_CHANNEL ? undefined : process.env.CARDIOSIM_CHROMIUM || undefined,
  });
  const open = async (save, viewport, reducedMotion = 'no-preference') => {
    const page = await browser.newPage({ viewport, reducedMotion });
    page.setDefaultTimeout(12_000);
    page.errors = [];
    page.on('pageerror', error => page.errors.push(error.message));
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: checkpointKey(save.caseId), save });
    await page.goto(server.resolvedUrls.local[0] + 'game.html');
    await page.locator('.saved-round-resume').click();
    return page;
  };
  const close = async page => { assert.deepEqual(page.errors, []); await page.close(); };
  const examine = async (width, height) => {
    const page = await open(saved('ASSESSMENT'), { width, height });
    const tests = [['stethoscope', 'chest'], ['bp', 'arm'], ['spo2', 'finger'], ['palpate', 'leg']];
    for (const [tool, target] of tests) {
      await page.locator(`.tray-tools-group [data-tool-id="${tool}"]`).click();
      await page.locator(`[data-patient-hotspot="${target}"]`).click();
      await page.waitForFunction(() => document.querySelector('main').dataset.interactionPending === 'false', null, { timeout: 4000 });
    }
    await page.locator('main[data-mistakes="0"]').waitFor();
    await close(page);
    console.log(`PASS ${width}x${height}: four examinations with nothing in between.`);
  };
  const hands = async (width, height) => {
    const page = await open(saved('MEDICATION', 2), { width, height });
    await page.locator('[data-workbench-object="aseptic-review"]').click();
    const stage = page.locator('.scrub-stage');
    await stage.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    const box = await stage.boundingBox();
    if (shots) await page.screenshot({ path: `${shots}/${width}-scrub.jpg`, type: 'jpeg', quality: 75 });
    await page.mouse.move(box.x + 12, box.y + box.height * .3);
    await page.mouse.down();
    for (const y of [.32, .5, .62, .72]) for (const x of [.85, .15, .85, .15]) await page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 14 });
    await page.mouse.up();
    await page.locator('[data-workbench-object="aseptic-review"].reviewed').waitFor();
    await close(page);
    const byButton = await open(saved('MEDICATION', 2), { width, height });
    await performWorkbenchStep(byButton, 'step_handwash_prep');
    await close(byButton);
    console.log(`PASS ${width}x${height}: hand washing.`);
  };
  const comfort = async (width, height) => {
    const page = await open(saved('PATIENT_STABILIZED'), { width, height });
    await page.locator('.comfort-touch').click();
    await page.locator('.patient-vn-speech', { hasText: 'ขอบคุณ' }).waitFor();
    if (shots) { await page.waitForTimeout(900); await page.screenshot({ path: `${shots}/${width}-comfort.jpg`, type: 'jpeg', quality: 75 }); }
    assert(await page.locator('.recovery-plaque__card').evaluate(card => { const a = card.getBoundingClientRect(), b = document.querySelector('.comfort-touch').getBoundingClientRect(); return a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top; }), 'the continue plaque stays clear');
    await close(page);
    console.log(`PASS ${width}x${height}: comforting the patient.`);
  };
  const jobs = [() => examine(1280, 800), () => examine(390, 844), () => examine(844, 390), () => hands(1024, 768), () => hands(390, 844), async () => { for (const size of [[1024, 768], [390, 844], [844, 390], [768, 1024]]) await comfort(...size); }];
  const only = process.env.ONLY?.split(',').map(Number);
  let failed = 0;
  for (const [i, job] of jobs.entries()) if (!only || only.includes(i)) await job().catch(error => { failed += 1; console.error(i, error.message); });
  if (failed) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
