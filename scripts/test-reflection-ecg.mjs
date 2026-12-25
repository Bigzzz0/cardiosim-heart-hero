// Serial, bounded ECG-only acceptance. Fixtures enter the ECG stage; changes use real UI controls.
// node --import tsx scripts/test-reflection-ecg.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { fingerLift } from '../src/game/dragFeel.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const taskRoot = process.env.CARDIOSIM_T6_CACHE || 'D:/CodexTaskCache/cardiosim-heart-hero/t6-ecg';
const shots = process.env.CARDIOSIM_T6_SHOTS || 'screenshots/qa/reflection-2026-12-22/ecg/round3';
execFileSync('git', ['check-ignore', '--', join(shots, 'probe.png')]);
await mkdir(taskRoot, { recursive: true }); await mkdir(shots, { recursive: true });
// Child-process-local temp only; neither Windows user/system variables nor other servers change.
process.env.TEMP = taskRoot; process.env.TMP = taskRoot;
const run = await mkdtemp(join(taskRoot, 'run-'));
const server = await createServer({ cacheDir: join(run, 'vite'), server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let context;
let passed = 0;
try {
  await server.listen();
  const address = server.httpServer.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const executablePath = process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  console.log(`Owned Vite: ${origin}; cache/profile: ${run}; browser: ${executablePath || 'Playwright default'}`);
  for (const caseId of ['case-01', 'case-02']) for (const [width, height, touch] of [
    [1280, 800, false], [1024, 768, true], [768, 1024, true], [844, 390, true],
  ]) {
    if (process.env.CARDIOSIM_T6_SMOKE === '1' && (caseId !== 'case-02' || ![1280, 844].includes(width))) continue;
    const name = `${caseId}-${width}x${height}`;
    context = await chromium.launchPersistentContext(join(run, name), { executablePath, headless: true,
      args: ['--disable-webgl', '--disk-cache-size=10485760'], viewport: { width, height }, hasTouch: touch,
      isMobile: touch, reducedMotion: 'reduce' });
    const page = context.pages()[0];
    page.setDefaultTimeout(10000); page.setDefaultNavigationTimeout(15000);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    const fixture = new CaseEngine(getGameCase(caseId)); fixture.mission.jumpTo('ECG_PLACEMENT');
    const key = checkpointKey(fixture.config.id), save = fixture.checkpoint();
    await page.addInitScript(({ key, save }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save)); }, { key, save });
    const activate = async locator => touch ? locator.tap() : locator.press('Enter');
    const resume = async () => { await page.locator('.saved-round-resume').waitFor(); await activate(page.locator('.saved-round-resume')); await page.locator('main[data-mission=ECG_PLACEMENT]').waitFor(); };
    const reload = async () => { await page.reload(); await resume(); };
    const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    await page.goto(`${origin}/game.html?case=${caseId}`); await resume();
    const main = page.locator('main');
    assert.equal(await main.getAttribute('data-ecg-placed'), '0');
    assert.equal(await page.locator('[data-ecg-tray-lead]:visible').count(), 0, 'leads cannot be operated before prep');
    await activate(page.locator('[data-ecg-preparation=gel]'));
    assert.match(await page.locator('.ecg-preparation-feedback').innerText(), /สำลี/);
    assert.equal((await stored()).ecgPreparation.completed.length, 0);
    for (const [i, step] of ['cotton', 'alcohol', 'gel'].entries()) {
      const tool = page.locator(`[data-ecg-preparation=${step}]`);
      await activate(tool);
      assert.equal((await stored()).ecgPreparation.completed.length, i, 'pickup does not grant completion');
      if (i === 0) {
        await reload();
        assert.equal(await page.locator('[data-ecg-apply]').isDisabled(), true, 'refresh does not convert pickup into readiness');
        await activate(page.locator(`[data-ecg-preparation=${step}]`));
      }
      for (let press = 1; press <= 5; press += 1) {
        await activate(page.locator('[data-ecg-apply]'));
        if (press < 5) assert.equal((await stored()).ecgPreparation.completed.length, i, 'a step needs every electrode site');
      }
      await page.waitForFunction(({ key, count }) => JSON.parse(localStorage.getItem(key)).ecgPreparation.completed.length === count, { key, count: i + 1 });
      if (i === 0) {
        await activate(page.locator('[data-ecg-preparation=gel]'));
        assert.match(await page.locator('.ecg-preparation-feedback').innerText(), /แอลกอฮอล์/);
      }
      await page.screenshot({ path: join(shots, `${name}-prep-${i + 1}.png`) });
      await reload();
    }
    assert.equal(await main.getAttribute('data-attempts'), '0', 'preparation never charges or counts a graded attempt');
    const launch = page.locator('.ecg-keyboard-launch');
    if (await launch.isVisible()) await activate(launch);
    const board = page.locator('.ecg-mobile-procedure'); await board.waitFor();
    const lead = id => board.locator(`[data-ecg-tray-lead=${id}]`);
    const target = id => board.locator(`[data-mobile-ecg-target=${id}]`);
    const place = async (id, destination) => { await activate(lead(id)); await activate(target(destination)); };
    for (const id of fixture.ecg.targets.map(t => t.id)) assert.doesNotMatch(await target(id).getAttribute('aria-label'), /V[1-6]|\b(?:RA|LA|RL|LL)\b/);
    await place('V1', 'V2'); await place('V2', 'V1');
    for (const id of ['V3', 'V4', 'V5', 'V6', 'RA', 'LA', 'RL', 'LL']) await place(id, id);
    assert.equal(await main.getAttribute('data-ecg-placed'), '10');
    for (const [id, destination] of [['V1', 'V2'], ['V2', 'V1'], ['V3', 'V3'], ['V4', 'V4'], ['V5', 'V5'], ['V6', 'V6'],
      ['RA', 'RA'], ['LA', 'LA'], ['RL', 'RL'], ['LL', 'LL']]) {
      assert.equal(await board.locator(`[data-wire-lead=${id}]`).getAttribute('data-wire-target'), destination);
      assert.equal(await board.locator(`[data-ecg-attached=${id}] b`).textContent(), id);
      assert.match(await target(destination).getAttribute('aria-label'), new RegExp(`มีสาย ${id}`));
    }
    await activate(lead('V5'));
    assert.equal(await board.locator('[data-wire-lead=V5]').getAttribute('class'), 'selected');
    await page.screenshot({ path: join(shots, `${name}-wrong-draft.png`) });
    if (await page.locator('dialog:modal').count()) {
      await activate(page.getByRole('button', { name: 'ปิดแผงติดสาย ECG' }));
      await page.screenshot({ path: join(shots, `${name}-native-draft.png`) });
      await activate(launch);
    }
    await page.keyboard.press('Escape');
    if (touch) {
      // Real Chromium touch drag, including captured-pointer release onto a letter proxy.
      // The lead floats above the fingertip, and it lands where it is seen.
      await activate(lead('V6')); await activate(board.getByRole('button', { name: 'คืน V6 เข้าถาด' }));
      const from = await lead('V6').boundingBox(), to = await target('V6').boundingBox(); assert(from && to);
      const cdp = await context.newCDPSession(page);
      const a = { x: from.x + from.width / 2, y: from.y + from.height / 2 }, b = { x: to.x + to.width / 2, y: to.y + to.height / 2 + fingerLift };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
      await target('V6').and(page.locator('[data-occupied=V6]')).waitFor();
    }
    // Rotate with the wrong draft intact; keyboard dialog/inline control retains safe focus.
    await lead('V4').focus(); await page.keyboard.press('Enter');
    await page.setViewportSize(width === 1280 ? { width: 700, height: 800 } : { width: height, height: width });
    await page.locator('main[data-ecg-placed="10"]').waitFor();
    assert.equal((await stored()).leadPlacements.V1, 'V2');
    await page.waitForFunction(() => document.activeElement instanceof HTMLButtonElement &&
      !!document.activeElement.closest('.ecg-mobile-procedure, .ecg-keyboard-launch'));
    const held = await stored(); assert.equal(held.leadPlacements.V4, 'V4');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width, height });
    if (await launch.isVisible() && !await page.locator('dialog:modal').count()) await activate(launch);
    await board.waitFor();
    await reload();
    assert.equal((await stored()).leadPlacements.V1, 'V2', 'wrong tentative draft survives refresh');
    if (await launch.isVisible()) await activate(launch);
    await activate(board.getByRole('button', { name: 'ยืนยัน ECG' }));
    assert.equal(await main.getAttribute('data-ecg-placed'), '8');
    assert.equal(await main.getAttribute('data-mistakes'), '1', 'wrong set retains the existing single -3 grade');
    await place('V1', 'V1'); await place('V2', 'V2');
    await activate(board.getByRole('button', { name: 'ยืนยัน ECG' }));
    assert.equal(await main.getAttribute('data-ecg-confirmed'), 'true');
    assert.equal(await main.getAttribute('data-mistakes'), '1');
    await page.screenshot({ path: join(shots, `${name}-confirmed.png`) });
    const record = board.getByRole('button', { name: 'บันทึก ECG', exact: true });
    assert.equal(await record.isDisabled(), false, 'confirmed ECG can be recorded and continued');
    await activate(record);
    await page.locator('main[data-mission=ECG_INTERPRETATION]').waitFor();
    assert.deepEqual(errors, []);
    console.log(`PASS ${name}: ordered preparation/refresh, wrong draft identities, touch or keyboard placement, rotate/cancel, correction and confirmation`);
    passed++; await context.close(); context = undefined;
  }
  console.log(`ECG scoped browser scenarios: ${passed}/${process.env.CARDIOSIM_T6_SMOKE === '1' ? 2 : 8} passed`);
} finally {
  await context?.close(); await server.close();
  assert.equal(dirname(resolve(run)), resolve(taskRoot), 'cleanup stays within the authorized task cache');
  await rm(run, { recursive: true, force: true });
  console.log(`Cleaned task-owned Vite, Chromium context and ${run}`);
}
