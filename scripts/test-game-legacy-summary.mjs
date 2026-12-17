import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-legacy-summary-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY, args: ['--disable-webgl'] });
  const origin = server.resolvedUrls.local[0];
  const game = new URL('/game.html?case=case-01&from=web', origin).href;
  const engine = new CaseEngine(getGameCase('case-01'));
  engine.mission.jumpTo('CASE_SUMMARY');
  const checkpoint = { ...engine.checkpoint(), elapsed: 90000, score: { ...engine.checkpoint().score, completionTime: 90000 } };

  async function seed(width, height, alreadyRecorded) {
    const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width, height } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    await page.goto(origin);
    const fixture = await page.evaluate(async ({ checkpoint, alreadyRecorded }) => {
      const { saveRound, start, activeKey, runKey } = await import('/src/course/session.ts');
      const { checkpointKey } = await import('/src/types/courseProgress.ts');
      const { writeGameReturn } = await import('/src/types/cardioGameBridge.ts');
      const round = start({ name: 'ผู้เรียนทดสอบ', studentId: 'QA-LEGACY-SUMMARY' });
      round.sent = { pre: round.created, before: round.created, lessons: round.created };
      round.step = alreadyRecorded ? 'report' : 'cases';
      if (alreadyRecorded) {
        const oldResult = { caseId: 'case-01', completedAt: '2026-11-01T00:00:00Z', clinicalStatus: 'simulation',
          durationMs: 90000, attempts: 1, mistakes: 5, hints: 0, findings: [], demoScore: 85, scoreStatus: 'demo' };
        round.telemetry = { ...round.telemetry, caseResults: { 'case-01': oldResult }, gameResult: oldResult, totalTimeSeconds: 90 };
      }
      const saved = await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
      writeGameReturn({ roundId: round.id, roundRevision: saved.writeRevision,
        student: saved.telemetry.student, telemetry: saved.telemetry });
      const key = checkpointKey(checkpoint.caseId, runKey(round.id));
      const raw = JSON.stringify(checkpoint);
      localStorage.setItem(key, raw);
      return { id: round.id, key, raw, saved };
    }, { checkpoint, alreadyRecorded });
    const read = () => page.evaluate(async id => (await import('/src/course/session.ts')).loadRound(id), fixture.id);
    const raw = () => page.evaluate(key => localStorage.getItem(key), fixture.key);
    const resume = () => page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).click();
    await page.goto(game);
    await resume();
    const panel = page.getByRole('region', { name: 'ผลจากจุดบันทึกเดิม' });
    await panel.getByText('กำลังดูผลเดิมโดยไม่บันทึก').waitFor();
    return { page, errors, fixture, read, raw, resume, panel };
  }

  const view = await seed(390, 844, true);
  await view.panel.getByText('มีผลของเคสนี้อยู่ในรอบเรียนแล้ว', { exact: false }).waitFor();
  assert.equal(await view.page.locator('.result-posttest').count(), 0, 'view-only mode cannot award course credit');
  const picture = process.env.CARDIOSIM_LEGACY_SUMMARY_SCREENSHOT;
  if (picture) await view.page.screenshot({ path: picture, animations: 'disabled' });
  // Exercise both the autosave tick and the pagehide save, then reload/return.
  await view.page.waitForTimeout(5300);
  await view.page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.deepEqual(await view.read(), view.fixture.saved);
  assert.equal(await view.raw(), view.fixture.raw, 'mere viewing never mints a receipt for the old checkpoint');
  await view.page.reload();
  await view.resume();
  await view.panel.getByRole('button', { name: 'กลับรอบเรียนโดยไม่บันทึก' }).click();
  await view.page.locator('main[data-course="report"]').waitFor();
  assert.deepEqual(await view.read(), view.fixture.saved);
  assert.equal(await view.raw(), view.fixture.raw);
  assert.deepEqual(view.errors, []);
  await view.page.close();

  const record = await seed(1280, 720, false);
  const write = record.panel.getByRole('button', { name: 'บันทึกผลจากจุดเล่นต่อนี้' });
  record.page.once('dialog', dialog => dialog.dismiss());
  await write.click();
  assert.deepEqual(await record.read(), record.fixture.saved);
  assert.equal(await record.raw(), record.fixture.raw);

  await record.page.evaluate(key => {
    const native = Storage.prototype.setItem;
    Storage.prototype.setItem = function (slot, value) {
      if (this === localStorage && slot === key) throw new DOMException('Test receipt failure', 'QuotaExceededError');
      return native.call(this, slot, value);
    };
    window.restoreCheckpointWrite = () => { Storage.prototype.setItem = native; };
  }, record.fixture.key);
  record.page.once('dialog', dialog => dialog.accept());
  await write.click();
  await record.panel.getByRole('alert').getByText('เตรียมบันทึกไม่ได้', { exact: false }).waitFor();
  assert.deepEqual(await record.read(), record.fixture.saved, 'quota denial cannot make a legacy result eligible by itself');
  assert.equal(await record.raw(), record.fixture.raw);

  await record.page.evaluate(() => window.restoreCheckpointWrite());
  record.page.once('dialog', dialog => dialog.accept());
  await write.click();
  await record.page.waitForFunction(async id => Boolean((await (await import('/src/course/session.ts')).loadRound(id)).telemetry.caseResults['case-01']),
    record.fixture.id);
  const newlyRecorded = await record.read();
  assert.equal(newlyRecorded.writeRevision, record.fixture.saved.writeRevision + 1);
  assert.ok(newlyRecorded.telemetry.totalTimeSeconds >= 90 && newlyRecorded.telemetry.totalTimeSeconds < 120);
  assert.ok(newlyRecorded.caseCompletions['case-01']);
  assert.equal(await record.panel.count(), 0);
  await record.page.reload();
  await record.resume();
  await record.page.locator('.result-posttest').waitFor();
  assert.equal(await record.panel.count(), 0, 'recorded checkpoint now uses normal receipt recovery');
  assert.deepEqual(await record.read(), newlyRecorded);
  assert.deepEqual(record.errors, []);
  console.log('PASS legacy summary view is read-only; only explicit durable import records an attempt, exactly once.');
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
