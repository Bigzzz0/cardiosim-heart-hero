import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-result-retry-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY, args: ['--disable-webgl', '--disable-dev-shm-usage'] });
  const origin = server.resolvedUrls.local[0];
  const engine = new CaseEngine(getGameCase('case-01'));
  engine.mission.jumpTo('PATIENT_STABILIZED');
  const checkpoint = { ...engine.checkpoint(), phaseElapsed: 7000, elapsed: 90000 };

  async function finishWithBlockedHandoff() {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    await page.goto(origin);
    const ids = await page.evaluate(async checkpoint => {
      const { saveRound, start, activeKey, runKey } = await import('/src/course/session.ts');
      const { checkpointKey } = await import('/src/types/courseProgress.ts');
      const round = start({ name: 'ผู้เรียนทดสอบ', studentId: 'QA-RETRY' });
      round.step = 'cases';
      round.sent = { pre: round.created, before: round.created, lessons: round.created };
      await saveRound(round);
      const other = start({ name: 'อีกผู้เรียน', studentId: 'QA-OTHER' });
      await saveRound(other);
      localStorage.setItem(checkpointKey(checkpoint.caseId, runKey(round.id)), JSON.stringify(checkpoint));
      sessionStorage.setItem(activeKey, round.id);
      return { active: round.id, other: other.id };
    }, checkpoint);
    await page.reload();
    await page.locator('.scenario-cta').first().click();
    await page.waitForURL('**/game.html?case=case-01&from=web');
    await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).click();
    await page.evaluate(() => {
      const read = Storage.prototype.getItem;
      window.originalHandoff = read.call(sessionStorage, 'cardiosim.game.return.v1');
      Storage.prototype.getItem = function (key) {
        if (this === sessionStorage && key === 'cardiosim.game.return.v1')
          throw new DOMException('Test storage permission interrupted', 'SecurityError');
        return read.call(this, key);
      };
      window.restoreHandoff = () => { Storage.prototype.getItem = read; };
    });
    await page.getByRole('button', { name: 'ดูผลภารกิจ' }).click();
    const error = page.getByRole('alert').filter({ hasText: 'บันทึกผลไม่สำเร็จ' });
    await error.waitFor();
    assert.equal(await page.locator('.result-posttest').count(), 0);
    const rounds = () => page.evaluate(async ids => {
      const { loadRound } = await import('/src/course/session.ts');
      return { active: await loadRound(ids.active), other: await loadRound(ids.other) };
    }, ids);
    return { context, page, errors, ids, rounds, error };
  }

  const condition = await finishWithBlockedHandoff();
  const before = await condition.rounds();
  if (process.env.CARDIOSIM_RESULT_RETRY_SCREENSHOT) {
    await condition.page.screenshot({path:process.env.CARDIOSIM_RESULT_RETRY_SCREENSHOT,animations:'disabled'});
  }
  assert.deepEqual(before.active.telemetry.caseResults, {});
  const backup = condition.error.getByRole('button', { name: 'สำรองข้อมูล' });
  condition.page.once('dialog', dialog => dialog.accept());
  const [download] = await Promise.all([condition.page.waitForEvent('download'), backup.click()]);
  const draft = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(draft.round.roundId, condition.ids.active, 'unavailable storage must not strip the known owner from backup');
  assert.equal(draft.resultDraft.result.caseId, 'case-01');
  assert.equal(draft.resultDraft.completionId, draft.checkpoint.completion.id);

  await condition.page.evaluate(async id => {
    window.restoreHandoff();
    const other = await (await import('/src/course/session.ts')).loadRound(id);
    (await import('/src/types/cardioGameBridge.ts')).writeGameReturn({
      roundId: id, roundRevision: other.writeRevision, telemetry: other.telemetry, student: other.telemetry.student,
    });
  }, condition.ids.other);
  await condition.error.getByRole('button', { name: 'ลองอีกครั้ง' }).click();
  const mismatch = condition.page.getByRole('alert').filter({ hasText: 'รอบเรียนไม่ตรงกับเคสที่เปิดไว้' });
  await mismatch.waitFor();
  assert.deepEqual(await condition.rounds(), before, 'restored retry cannot write to a different owner or round');
  await condition.page.evaluate(() => sessionStorage.setItem('cardiosim.game.return.v1', window.originalHandoff));
  await mismatch.getByRole('button', { name: 'ลองอีกครั้ง' }).click();
  await condition.page.locator('.result-posttest').waitFor();
  const saved = await condition.rounds();
  assert.equal(saved.active.writeRevision, before.active.writeRevision + 1);
  assert.ok(saved.active.telemetry.totalTimeSeconds - before.active.telemetry.totalTimeSeconds >= 90);
  assert.equal(saved.active.telemetry.gameResult.completedAt, draft.resultDraft.result.completedAt);
  assert.deepEqual(saved.other, before.other);
  await condition.page.reload();
  await condition.page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).click();
  await condition.page.locator('.result-posttest').waitFor();
  assert.deepEqual(await condition.rounds(), saved, 'viewing the recovered result is read-only');
  assert.deepEqual(condition.errors, []);
  await condition.context.close();

  const crossTab = await finishWithBlockedHandoff();
  const another = await crossTab.context.newPage();
  await another.goto(origin);
  await another.evaluate(async id => {
    const { loadRound, saveRound } = await import('/src/course/session.ts');
    const committed = await loadRound(id);
    await saveRound({ ...committed, telemetry: { ...committed.telemetry, preTestAnswers: { 1: 'ข' } } });
  }, crossTab.ids.active);
  const newer = await crossTab.rounds();
  await crossTab.page.evaluate(async () => {
    window.restoreHandoff();
    // Even a handoff refresh to the latest revision must not authorize the
    // already-running game to overwrite a newer committed round.
    const { readGameReturn, writeGameReturn } = await import('/src/types/cardioGameBridge.ts');
    const bridge = readGameReturn();
    writeGameReturn({ ...bridge, roundRevision: bridge.roundRevision + 1 });
  });
  await crossTab.error.getByRole('button', { name: 'ลองอีกครั้ง' }).click();
  await crossTab.page.getByRole('alert').filter({ hasText: 'รอบเรียนมีข้อมูลใหม่จากอีกแท็บ' }).waitFor();
  assert.deepEqual(await crossTab.rounds(), newer);
  const pending = await crossTab.page.evaluate(async () => (await import('/src/types/cardioGameBridge.ts')).readGameReturn());
  assert.equal(pending.pendingResult.result.caseId, 'case-01');
  assert.equal(pending.roundRevision, newer.active.writeRevision - 1, 'staged result stays tied to its original revision');
  assert.deepEqual(crossTab.errors, []);
  await crossTab.context.close();
  console.log('PASS storage retry records the same attempt once; different and newer rounds remain protected.');
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
