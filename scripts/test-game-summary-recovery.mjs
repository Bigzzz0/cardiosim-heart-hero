import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-summary-recovery-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY, args: ['--disable-webgl'] });
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.route('https://fonts.gstatic.com/**', route => route.abort());
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(server.resolvedUrls.local[0]);

  const engine = new CaseEngine(getGameCase('case-01'));
  engine.mission.jumpTo('PATIENT_STABILIZED');
  const checkpoint = { ...engine.checkpoint(), phaseElapsed: 7000, elapsed: 90000 };
  const fixture = await page.evaluate(async checkpoint => {
    const { saveRound, start, activeKey, runKey } = await import('/src/course/session.ts');
    const { checkpointKey } = await import('/src/types/courseProgress.ts');
    const round = start({ name: 'Demo learner', studentId: 'QA-SUMMARY' });
    round.step = 'cases';
    round.sent = { pre: round.created, before: round.created, lessons: round.created };
    await saveRound(round);
    sessionStorage.setItem(activeKey, round.id);
    const key = checkpointKey(checkpoint.caseId, runKey(round.id));
    localStorage.setItem(key, JSON.stringify(checkpoint));
    return { id: round.id, key };
  }, checkpoint);
  const resume = page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' });
  const finish = page.getByRole('button', { name: 'ดูผลภารกิจ' });
  const getRound = () => page.evaluate(async id => (await import('/src/course/session.ts')).loadRound(id), fixture.id);
  const getBridge = () => page.evaluate(async () => (await import('/src/types/cardioGameBridge.ts')).readGameReturn());
  await page.reload();
  await page.locator('.scenario-cta').first().click();
  await page.waitForURL('**/game.html?case=case-01&from=web');
  await resume.click();
  const launched = await getBridge();
  // Precisely the window after the durable result is recorded but before the
  // transient session bridge can be updated. The bridge remains stale.
  await page.evaluate(() => {
    const put = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === sessionStorage && key === 'cardiosim.game.return.v1')
        throw new DOMException('Test bridge quota', 'QuotaExceededError');
      return put.call(this, key, value);
    };
  });
  await finish.click();
  await page.waitForFunction(async id => Boolean((await (await import('/src/course/session.ts')).loadRound(id)).telemetry.caseResults['case-01']), fixture.id);
  const committed = await getRound();
  assert.equal((await getBridge()).roundRevision, launched.roundRevision);
  const receipt = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).completion, fixture.key);
  assert.equal(committed.caseCompletions['case-01'], receipt.id);
  assert.equal(committed.telemetry.gameResult.completedAt, receipt.at);

  await page.reload();
  await resume.click();
  await page.waitForFunction(async version => (await (await import('/src/types/cardioGameBridge.ts')).readGameReturn()).roundRevision === version,
    committed.writeRevision);
  assert.deepEqual(await getRound(), committed, 'opening a completed checkpoint must not change the revision, score, duration or timestamp');
  assert.equal(await page.getByRole('alert').filter({ hasText: 'ผลเคสนี้ยังไม่ได้บันทึก' }).count(), 0);
  assert.ok(await page.locator('.result-posttest').isVisible());

  const stale = await page.evaluate(async ({ id, expected, previous }) => {
    const { loadRound, saveCaseReturn } = await import('/src/course/session.ts');
    const round = await loadRound(id);
    try {
      await saveCaseReturn(round, { result: previous, elapsedSeconds: 90, completionId: 'different-attempt' }, expected);
      return false;
    } catch (error) {
      return error.constructor.name === 'RoundConflict';
    }
  }, { id: fixture.id, expected: launched.roundRevision, previous: committed.telemetry.gameResult });
  assert.ok(stale, 'a receipt does not allow a different attempt through a stale revision');
  assert.deepEqual(await getRound(), committed);

  const restartAndResume = async () => {
    await Promise.all([page.waitForEvent('domcontentloaded'), page.getByRole('button', { name: 'เล่นซ้ำ', exact: true }).click()]);
    await page.locator('main[data-mission="CASE_INTRO"]').waitFor();
    await page.evaluate(({ fixture, checkpoint }) => localStorage.setItem(fixture.key, JSON.stringify(checkpoint)), { fixture, checkpoint });
    await page.reload();
    await resume.click();
  };

  // Explicitly start over, then finish a truly new game in that same slot.
  await restartAndResume();
  await finish.click();
  await page.waitForFunction(async ({id, version}) => (await (await import('/src/course/session.ts')).loadRound(id)).writeRevision === version + 1,
    { id: fixture.id, version: committed.writeRevision });
  const replay = await getRound();
  assert.notEqual(replay.caseCompletions['case-01'], receipt.id);
  assert.notEqual(replay.telemetry.gameResult.completedAt, committed.telemetry.gameResult.completedAt);
  assert.ok(replay.telemetry.totalTimeSeconds - committed.telemetry.totalTimeSeconds >= 90);
  const receipts = await page.evaluate(async ({ id, outcome }) => {
    const { loadRound, saveRound, saveCaseReturn, start } = await import('/src/course/session.ts');
    const trial = await saveRound(start({ name: 'Receipt isolation', studentId: 'QA-OTHER' }));
    const main = { result: outcome, elapsedSeconds: 90, completionId: 'same-completion' };
    const responses = await Promise.all([
      saveCaseReturn(trial, main, trial.writeRevision),
      saveCaseReturn(trial, main, trial.writeRevision),
    ]);
    const countedOnce = await loadRound(trial.id);
    const retry = { ...main, completionId: 'separate-retry' };
    const afterRetry = await saveCaseReturn(countedOnce, retry, countedOnce.writeRevision, 7);
    const oldSummary = await saveCaseReturn(afterRetry, main, trial.writeRevision);
    const original = await loadRound(id);
    return { versions: responses.map(r => r.writeRevision), countedOnce, afterRetry, oldSummary, original };
  }, { id: fixture.id, outcome: replay.telemetry.gameResult });
  assert.deepEqual(receipts.versions, [2, 2], 'same receipt submitted concurrently resolves both without a second write');
  assert.equal(receipts.countedOnce.telemetry.totalTimeSeconds, 90);
  assert.equal(receipts.afterRetry.telemetry.totalTimeSeconds, 180, 'retry and original resumable checkpoint have separate lanes');
  assert.deepEqual(receipts.oldSummary, receipts.afterRetry, 'old original summary cannot add time after a retry');
  assert.deepEqual(receipts.original, replay, 'receipts are scoped to the course round and owner');
  // Quota can reject the summary checkpoint while the course result still
  // commits. Recovery shows the previous station, with the same attempt ID.
  await restartAndResume();
  const station = await page.evaluate(key => {
    const snapshot = JSON.parse(localStorage.getItem(key));
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (slot, value) {
      if (this === localStorage && slot === key && JSON.parse(value).mission === 'CASE_SUMMARY')
        throw new DOMException('Test summary quota', 'QuotaExceededError');
      return write.call(this, slot, value);
    };
    return snapshot;
  }, fixture.key);
  assert.equal(station.mission, 'PATIENT_STABILIZED');
  assert.ok(station.attemptId);
  await finish.click();
  await page.waitForFunction(async ({id, version}) => (await (await import('/src/types/cardioGameBridge.ts')).readGameReturn()).roundRevision === version + 1
    && (await (await import('/src/course/session.ts')).loadRound(id)).writeRevision === version + 1,
    { id: fixture.id, version: replay.writeRevision });
  const quotaAccepted = await getRound();
  assert.equal(quotaAccepted.caseCompletions['case-01'], station.attemptId);
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).mission, fixture.key), 'PATIENT_STABILIZED');
  await page.reload();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      const response = write.call(this, key, value);
      if (this === sessionStorage && key === 'cardiosim.game.return.v1') window.recoveryReplied = true;
      return response;
    };
  });
  await resume.click();
  await finish.click();
  await page.waitForFunction(() => window.recoveryReplied === true);
  assert.deepEqual(await getRound(), quotaAccepted, 'finishing a restored station after summary quota failure counts nothing twice');
  assert.deepEqual(errors, []);
  console.log('PASS completed checkpoint reopens read-only after a stale bridge; a real replay counts separately.');
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
