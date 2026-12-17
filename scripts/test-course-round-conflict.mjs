import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';

// Other browser suites/worktrees share node_modules; keep Vite's generated
// dependency files private to this run and independent of network fonts.
const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-round-conflict-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, open: false, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY, args: ['--disable-webgl'] });
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  await context.route('https://fonts.googleapis.com/**', route => route.abort());
  await context.route('https://fonts.gstatic.com/**', route => route.abort());
  const errors = [];
  const tabs = [];
  async function page() {
    const tab = await context.newPage();
    tabs.push(tab);
    tab.setDefaultTimeout(15000);
    tab.on('pageerror', e => errors.push(e.message));
    // Make the visibility interleaving explicit rather than depend on headless OS focus.
    await tab.addInitScript(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }));
    await tab.goto(origin);
    return tab;
  }
  const saved = tab => tab.getByText('✓ บันทึกแล้ว', { exact: true });
  const read = (tab, id) => tab.evaluate(async id => (await import('/src/course/session.ts')).loadRound(id), id);
  const conflict = tab => tab.getByRole('alert').filter({ hasText: 'อีกแท็บ' });
  const getDraft = async (tab, name) => {
    tab.once('dialog', dlg => dlg.accept());
    const [download] = await Promise.all([tab.waitForEvent('download'), tab.getByRole('button', { name }).click()]);
    return JSON.parse(await readFile(await download.path(), 'utf8'));
  };
  const a = await page(), b = await page();
  const id = await a.evaluate(async () => {
    const { activeKey, start } = await import('/src/course/session.ts');
    const round = start({ name: 'ผู้เรียนทดสอบ', studentId: 'QA-CONFLICT' });
    // Simulate pre-upgrade data: seeded with the old schema and no write version.
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('cardiosim.course', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('rounds', { keyPath: 'id' }).createIndex('owner', 'owner');
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('rounds', 'readwrite');
        tx.objectStore('rounds').put(round);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
      request.onerror = () => reject(request.error);
    });
    sessionStorage.setItem(activeKey, round.id);
    return round.id;
  });
  const original = await read(a, id);
  await a.reload();
  await saved(a).waitFor();
  await b.getByRole('button', { name: 'เล่นต่อ · ประวัติ' }).click();
  await b.getByRole('textbox', { name: 'รหัสนักศึกษา' }).fill('QA-CONFLICT');
  await b.getByRole('button', { name: 'ค้นหารอบเรียน' }).click();
  await b.getByRole('button', { name: /ผู้เรียนทดสอบ · เล่นต่อ/ }).click();
  await saved(b).waitFor();
  assert.deepEqual(await read(b, id), original, 'reload and history-open do not rewrite the record or stamp a new version');

  await b.locator('.quiz-choice').first().click();
  await b.getByRole('button', { name: 'ข้อถัดไป', exact: true }).click();
  await b.locator('.quiz-choice').first().click();
  await saved(b).waitFor();
  const current = await read(b, id);
  assert.deepEqual(current.telemetry.preTestAnswers, { 1: 'ก', 2: 'ก' });
  assert.ok(current.writeRevision > 0, 'old records acquire a version only on a real save');

  // Former passive data loss: switching away from the stale tab, without a click.
  await a.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await conflict(a).waitFor();
  assert.deepEqual(await read(a, id), current, 'passive autosave never overwrites another tab');
  // Also open a fresh pair and let B advance before A’s first, explicit save.
  await a.reload();
  await saved(a).waitFor();
  await b.getByRole('button', { name: 'ข้อถัดไป', exact: true }).click();
  await b.locator('.quiz-choice').first().click();
  await saved(b).waitFor();
  const latest = await read(b, id);
  assert.deepEqual(latest.telemetry.preTestAnswers, { 1: 'ก', 2: 'ก', 3: 'ก' });
  await a.locator('.quiz-choice').nth(1).click();
  await conflict(a).waitFor();
  assert.deepEqual(await read(a, id), latest, 'an explicit stale edit cannot erase committed answers');
  assert.deepEqual((await getDraft(a, 'สำรองข้อมูลแท็บนี้')).telemetry.preTestAnswers, { 1: 'ก', 2: 'ข' });
  if (process.env.CARDIOSIM_CONFLICT_SCREENSHOT) await a.screenshot({ path: process.env.CARDIOSIM_CONFLICT_SCREENSHOT });
  a.once('dialog', dlg => dlg.dismiss());
  await a.getByRole('button', { name: 'โหลดรอบล่าสุด' }).click();
  await conflict(a).waitFor();
  a.once('dialog', dlg => dlg.accept());
  await a.getByRole('button', { name: 'โหลดรอบล่าสุด' }).click();
  await saved(a).waitFor();
  assert.deepEqual(await read(a, id), latest, 'loading latest is also read-only');

  // Both promises start from an identical persisted revision before either
  // writes. Exactly one transaction can succeed, regardless of scheduling.
  const race = await Promise.all([0, 1].map((n) => tabs[n].evaluate(async ({ latest, n }) => {
    const { saveRound } = await import('/src/course/session.ts');
    try { await saveRound({ ...latest, cursor: n }); return 'saved'; }
    catch (error) { return error.constructor.name; }
  }, { latest, n })));
  assert.deepEqual(race.sort(), ['RoundConflict', 'saved']);

  // Actual course/game entry: a second writer updates the course during a
  // live case. Its answers and revision must survive the game result handoff.
  const game = new CaseEngine(getGameCase('case-01'));
  game.mission.jumpTo('PATIENT_STABILIZED');
  const caseId = game.config.id;
  const checkpoint = { ...game.checkpoint(), phaseElapsed: 7000, elapsed: 90000 };
  await b.evaluate(async ({ id, caseId, checkpoint }) => {
    const { loadRound, saveRound, runKey } = await import('/src/course/session.ts');
    const { checkpointKey } = await import('/src/types/courseProgress.ts');
    const round = await loadRound(id);
    await saveRound({ ...round, step: 'cases', sent: { pre: round.created, before: round.created, lessons: round.created } });
    localStorage.setItem(checkpointKey(caseId, runKey(id)), JSON.stringify(checkpoint));
  }, { id, caseId, checkpoint });
  await b.reload();
  await b.locator('main[data-course="cases"]').waitFor();
  await b.locator('.scenario-cta').first().click();
  await b.waitForURL('**/game.html?case=case-01&from=web').catch(async e => {
    console.error('game launch', b.url(), await b.locator('body').innerText(), errors);
    throw e;
  });
  await b.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).click();
  await a.evaluate(async id => {
    const { loadRound, saveRound } = await import('/src/course/session.ts');
    const round = await loadRound(id);
    await saveRound({ ...round, telemetry: { ...round.telemetry, preTestAnswers: { ...round.telemetry.preTestAnswers, 4: 'ง' } } });
  }, id);
  const courseAfter = await read(a, id);
  await b.getByRole('button', { name: 'ดูผลภารกิจ' }).click();
  await conflict(b).getByText('ผลเคสนี้ยังไม่ได้บันทึก', { exact: false }).waitFor();
  assert.equal(await b.locator('.result-posttest').count(), 0, 'no completion action while this result is only a draft');
  const pending = () => b.evaluate(async () => (await import('/src/types/cardioGameBridge.ts')).readGameReturn()?.pendingResult);
  assert.equal((await pending())?.result?.caseId, 'case-01');
  assert.deepEqual(await read(a, id), courseAfter);
  await b.getByRole('button', { name: 'กลับรอบเรียน', exact: true }).click();
  const staleCase = b.getByRole('region', { name: 'ผลเคสจากเซฟเก่า' });
  await staleCase.waitFor();
  assert.equal(await b.getByRole('button', { name: 'บันทึกผลที่ค้าง', exact: true }).count(), 0);
  assert(await b.locator('main[data-course]').evaluate(element => element.inert));
  assert.equal((await pending())?.result?.caseId, 'case-01', 'conflict never consumes the result bridge');
  assert.deepEqual(await read(b, id), courseAfter, 'return from stale game cannot overwrite committed record');
  const resultDraft = await getDraft(b, 'สำรองผลเคส');
  assert.equal(resultDraft.pendingResult.result.scoreStatus, 'demo');
  assert.equal(resultDraft.pendingResult.completionId, (await pending()).completionId);
  assert.deepEqual(errors, []);
  console.log('PASS stale course edits and passive autosave are rejected atomically; reopen is read-only and game result draft is preserved.');
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
