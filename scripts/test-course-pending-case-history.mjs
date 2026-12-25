import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { guestHistory, guestOwner, markGuestTab } from './qa/guest-lobby.mjs';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-pending-history-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY, args: ['--disable-webgl', '--disable-dev-shm-usage'] });
  const origin = server.resolvedUrls.local[0];
  const engine = new CaseEngine(getGameCase('case-01'));
  engine.mission.jumpTo('PATIENT_STABILIZED');
  const checkpoint = { ...engine.checkpoint(), phaseElapsed: 7000, elapsed: 90000 };

  async function prepare() {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors = [];
    await context.route('https://fonts.googleapis.com/**', route => route.abort());
    await context.route('https://fonts.gstatic.com/**', route => route.abort());
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin);
    await markGuestTab(page);
    await page.goto(origin + '?backend=1');
    const ids = await page.evaluate(async ({ checkpoint, guestOwner }) => {
      const { saveRound, start, activeKey, runKey } = await import('/src/course/session.ts');
      const { checkpointKey } = await import('/src/types/courseProgress.ts');
      const round = start({ name: 'ผู้เรียนทดสอบ', studentId: guestOwner });
      round.step = 'cases';
      round.sent = { pre: round.created, before: round.created, lessons: round.created };
      await saveRound(round);
      const other = start({ name: 'คนละรอบ', studentId: guestOwner });
      await saveRound(other);
      await saveRound(start({ name: 'คนละเจ้าของ', studentId: 'QA-OTHER' }));
      localStorage.setItem(checkpointKey(checkpoint.caseId, runKey(round.id)), JSON.stringify(checkpoint));
      sessionStorage.setItem(activeKey, round.id);
      return { active: round.id, other: other.id };
    }, { checkpoint, guestOwner });
    await page.reload();
    await page.locator('.scenario-cta').first().click();
    await page.waitForURL('**/game.html?case=case-01&from=web&backend=1');
    await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).click();
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (row, ...args) {
        if (this.name === 'rounds' && row.caseCompletions?.['case-01'])
          throw new DOMException('Simulated case result quota', 'QuotaExceededError');
        return put.call(this, row, ...args);
      };
    });
    await page.getByRole('button', { name: 'ดูผลภารกิจ' }).click();
    await page.getByRole('alert').filter({ hasText: 'บันทึกผลไม่สำเร็จ' }).waitFor();
    const readDraft = () => page.evaluate(async () => (await import('/src/types/cardioGameBridge.ts')).readGameReturn()?.pendingResult);
    const draft = await readDraft();
    assert.equal(draft?.result.caseId, 'case-01', 'the real failed game staged the exact result');
    await page.evaluate(() => sessionStorage.removeItem('cardiosim.active.v2'));
    await page.goto(origin + '?backend=1');
    const stored = () => page.evaluate(async ids => {
      const { loadRound } = await import('/src/course/session.ts');
      return { active: await loadRound(ids.active), other: await loadRound(ids.other) };
    }, ids);
    // Lobby rows carry no names: tell the two Guest rounds apart by their saved position.
    const openHistory = async which => {
      const rows = await guestHistory(page);
      await rows.nth(1).waitFor();
      assert.equal(await rows.count(), 2, 'the other owner’s round is not listed');
      await rows.filter(which === 'other' ? { hasText: 'ข้อ 1' } : { hasNotText: 'ข้อ 1' })
        .getByRole('button', { name: 'เปิดรอบนี้' }).click();
    };
    const notice = page.getByRole('region', { name: 'ผลเคสที่ยังไม่ได้บันทึก' });
    return { context, page, ids, notice, draft, errors, stored, readDraft, openHistory };
  }

  const restored = await prepare();
  const before = await restored.stored();
  await restored.openHistory('other');
  assert.equal(await restored.notice.count(), 0, 'opening another round cannot reveal the pending result');
  assert.deepEqual(await restored.stored(), before);
  await restored.page.getByRole('button', { name: 'กลับหน้าหลัก', exact: true }).click();
  assert.deepEqual(await restored.readDraft(), restored.draft, 'Home from the wrong round keeps the pending result');
  await restored.openHistory('pending');
  await restored.notice.waitFor();
  assert.equal(await restored.page.locator('main').evaluate(node => node.inert), true, 'only recovery controls remain interactive');
  if (process.env.CARDIOSIM_PENDING_HISTORY_SCREENSHOT)
    await restored.page.screenshot({path:process.env.CARDIOSIM_PENDING_HISTORY_SCREENSHOT,animations:'disabled'});
  assert.deepEqual(await restored.stored(), before);
  await restored.page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await restored.page.reload();
  await restored.notice.waitFor();
  assert.deepEqual(await restored.stored(), before, 'visibility and reload cannot save or rebase the pending result');
  await restored.page.evaluate(() => {
    const remove = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (key) {
      if (this === sessionStorage && key === 'cardiosim.game.return.v1')
        throw new DOMException('Simulated bridge cleanup denial', 'SecurityError');
      return remove.call(this, key);
    };
  });
  await restored.notice.getByRole('button', { name: 'บันทึกผลที่ค้าง' }).click();
  await restored.page.locator('main[data-course="report"]').waitFor();
  assert.equal(await restored.page.locator('main').evaluate(node => node.inert), false);
  const written = await restored.stored();
  assert.deepEqual(written.active.telemetry.gameResult, restored.draft.result);
  assert.equal(written.active.writeRevision, before.active.writeRevision + 1);
  assert.equal(written.active.telemetry.totalTimeSeconds, before.active.telemetry.totalTimeSeconds + restored.draft.elapsedSeconds);
  assert.deepEqual(written.other, before.other);
  assert.deepEqual(await restored.readDraft(), restored.draft, 'receipt commits independently from temporary bridge cleanup');
  await restored.page.reload();
  await restored.page.locator('main[data-course="report"]').waitFor();
  assert.equal(await restored.notice.count(), 0, 'a durable receipt is not offered as a pending draft');
  assert.equal(await restored.readDraft(), undefined);
  assert.deepEqual(await restored.stored(), written, 'explicit recovery applies exactly once');
  assert.deepEqual(restored.errors, []);
  await restored.context.close();

  const conflict = await prepare();
  await conflict.openHistory('pending');
  await conflict.notice.waitFor();
  const otherTab = await conflict.context.newPage();
  await otherTab.goto(origin);
  await otherTab.evaluate(async id => {
    const { loadRound, saveRound } = await import('/src/course/session.ts');
    const found = await loadRound(id);
    await saveRound({ ...found, telemetry: { ...found.telemetry, preTestAnswers: { 1: 'ข' } } });
  }, conflict.ids.active);
  const latest = await conflict.stored();
  await conflict.notice.getByRole('button', { name: 'บันทึกผลที่ค้าง' }).click();
  const warning = conflict.page.getByRole('region', { name: 'ผลเคสจากเซฟเก่า' });
  await warning.waitFor();
  assert.equal(await conflict.page.getByRole('button', { name: 'บันทึกผลที่ค้าง', exact: true }).count(), 0);
  assert.deepEqual(await conflict.stored(), latest, 'manual recovery does not overwrite a newer round');
  assert.deepEqual(await conflict.readDraft(), conflict.draft, 'stale re-save retains the original draft');
  conflict.page.once('dialog', dialog => dialog.accept());
  const [download] = await Promise.all([conflict.page.waitForEvent('download'),
    warning.getByRole('button', { name: 'สำรองผลเคส' }).click()]);
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(exported.roundId, conflict.ids.active);
  assert.deepEqual(exported.pendingResult, conflict.draft);
  conflict.page.once('dialog', dialog => dialog.accept());
  await warning.getByRole('button', { name: 'ข้ามผลที่ค้าง' }).click();
  await conflict.page.getByText('✓ บันทึกแล้ว', { exact: true }).waitFor();
  assert.equal(await conflict.readDraft(), undefined);
  assert.deepEqual(await conflict.stored(), latest);
  assert.deepEqual(conflict.errors, []);
  await conflict.context.close();
  console.log('PASS verify owner, surface pending case on History, record once, reject newer round, and allow scoped backup.');
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
