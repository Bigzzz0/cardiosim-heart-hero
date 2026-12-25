import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { guestHistory, guestOwner, markGuestTab } from './qa/guest-lobby.mjs';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY, args: ['--disable-webgl'] });
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const origin = server.resolvedUrls.local[0];
  await page.addInitScript(() => {
    const active = 'cardiosim.active.v2';
    const write = Storage.prototype.setItem;
    const remove = Storage.prototype.removeItem;
    window.blockAutoResume = true;
    Storage.prototype.setItem = function (key, value) {
      if (this === sessionStorage && key === active && window.blockAutoResume) {
        throw new DOMException('Test session quota', 'QuotaExceededError');
      }
      return write.call(this, key, value);
    };
    Storage.prototype.removeItem = function (key) {
      if (this === sessionStorage && key === active && window.blockLeaving) {
        throw new DOMException('Test session access denial', 'SecurityError');
      }
      return remove.call(this, key);
    };
  });
  const home = page.getByRole('button', { name: 'กลับหน้าหลัก', exact: true });
  const history = page.locator('#backend-history-title');
  const saved = page.getByText('✓ บันทึกแล้ว', { exact: true });
  const feedback = page.getByText('บันทึกรอบแล้ว แต่เปิดต่ออัตโนมัติไม่ได้', { exact: false });
  const pre = page.locator('main[data-course="pre"]');
  const retrieve = async () => {
    const rows = await guestHistory(page);
    assert.equal(await rows.count(), 1);
    await rows.getByRole('button', { name: 'เปิดรอบนี้' }).click();
    await pre.waitFor();
    await saved.waitFor();
  };

  await page.goto(origin);
  await markGuestTab(page);
  await page.goto(origin + '?backend=1');
  await page.locator('.illustrated-cover-start .illustrated-button').first().click();
  await page.locator('[data-backend-start]').click();
  await page.locator('[data-name-input]').fill('นักศึกษาทดสอบ');
  await page.locator('[data-name-confirm]').click();
  await pre.waitFor();
  await saved.waitFor();
  await feedback.waitFor();
  await page.locator('.quiz-choice').first().click();
  await page.locator('.quiz-choice[aria-pressed="true"]').waitFor();
  await saved.waitFor();
  await feedback.waitFor();

  if (process.env.CARDIOSIM_POINTER_SCREENSHOT) await page.screenshot({ path: process.env.CARDIOSIM_POINTER_SCREENSHOT });

  // History uses IndexedDB and retains the selected answer despite blocked auto-resume.
  await page.reload();
  await retrieve();
  await page.locator('.quiz-choice[aria-pressed="true"]').waitFor();
  await page.evaluate(async guestOwner => {
    const { rounds, activeKey } = await import('/src/course/session.ts');
    const [round] = await rounds(guestOwner);
    window.blockAutoResume = false;
    sessionStorage.setItem(activeKey, round.id);
    window.blockLeaving = true;
  }, guestOwner);
  await home.click();
  await history.waitFor();
  await page.reload();
  await history.waitFor();
  assert.equal(await page.locator('main[data-course]').count(), 0, 'Home is not undone by a reload');
  await page.evaluate(() => { window.blockAutoResume = false; });
  await retrieve();
  await page.locator('.quiz-choice[aria-pressed="true"]').waitFor();
  assert.equal(await feedback.count(), 0);
  await page.reload();
  await pre.waitFor();
  await page.locator('.quiz-choice[aria-pressed="true"]').waitFor();
  const game = new CaseEngine(getGameCase('case-01'));
  game.mission.jumpTo('PATIENT_STABILIZED');
  const checkpoint = { ...game.checkpoint(), phaseElapsed: 7000, elapsed: 90000 };
  await page.evaluate(async ({ checkpoint, caseId }) => {
    const { activeKey, loadRound, runKey, saveRound } = await import('/src/course/session.ts');
    const { checkpointKey } = await import('/src/types/courseProgress.ts');
    const id = sessionStorage.getItem(activeKey);
    const round = await loadRound(id);
    round.step = 'cases';
    round.sent = { pre: round.created, before: round.created, lessons: round.created };
    await saveRound(round);
    localStorage.setItem(checkpointKey(caseId, runKey(id)), JSON.stringify(checkpoint));
  }, { checkpoint, caseId: game.config.id });
  await page.reload();
  await page.locator('main[data-course="cases"]').waitFor();
  await saved.waitFor();
  // Block only the auto-resume pointer. The actual course/game handoff still works.
  await page.evaluate(() => sessionStorage.removeItem('cardiosim.active.v2'));
  await page.locator('.scenario-cta').first().click();
  await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).click();
  await page.getByRole('button', { name: 'ดูผลภารกิจ' }).click();
  await page.locator('.result-posttest').click();
  await page.locator('main[data-course="report"]').waitFor();
  await saved.waitFor();
  await feedback.waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS committed answers and case results stay saved without the tab pointer; history, Home, auto-resume and game return work.');
} finally {
  await browser?.close();
  await server.close();
}
