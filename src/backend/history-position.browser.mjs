// Two in-progress cloud rounds saved at the same second must remain distinguishable
// before the player opens either round. Exercise the real sign-in, pull and resume UI.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mock } from 'node:test';
import { chromium } from 'playwright';
import { createBackendStore } from '../../server/backend-store.mjs';
import { startPrototype } from '../../server/backend-demo.mjs';

const dir = await mkdtemp(join(tmpdir(), 'cardio-history-position-'));
const dbPath = join(dir, 'synthetic.sqlite');
const store = createBackendStore(dbPath);
let app, browser;
try {
  const user = { id: 'demo:gmail', email: 'gmail@example.invalid', accountType: 'gmail' };
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 12, 3, 15, 2) });
  try {
    for (const cursor of [1, 6]) {
      store.putRound(user, { roundId: 'qa-history-q' + cursor, revision: 0, data: {
        version: 'final-1', step: 'pre', cursor, selectedLesson: 1, reviewed: [], sent: [],
        preAnswers: {}, postAnswers: {}, confidenceBefore: {}, confidenceAfter: {}, surveyScores: {}, cases: [],
      } });
    }
  } finally { mock.timers.reset(); }
  const dates = store.rounds(user.id).map(round => round.updatedAt);
  assert.equal(dates.length, 2);
  assert.equal(dates[0], dates[1]);
  app = await startPrototype({ dbPath });
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined,
    args: ['--disable-webgl'] });
  for (const [width, height, question] of [[390,844,7], [1280,800,2]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10_000);
    await page.route('**/*', route => new URL(route.request().url()).origin === app.origin ? route.continue() : route.abort());
    await page.goto(app.origin + '/?backend=1');
    await page.locator('[data-backend-fixture=gmail]').click();
    await page.locator('[data-name-later]').click();
    await page.locator('[data-backend-restore]').click();
    const rows = page.locator('.backend-history li');
    await rows.nth(1).waitFor();
    const summary = await rows.allInnerTexts();
    assert.ok(summary.some(text => text.includes('ก่อนเรียน · ข้อ 7')) &&
      summary.some(text => text.includes('ก่อนเรียน · ข้อ 2')), 'Show the saved position in each row before opening any round');
    const button = rows.filter({ hasText: 'ก่อนเรียน · ข้อ ' + question }).getByRole('button', { name: 'เปิดรอบนี้', exact: true });
    const description = await button.evaluate(el => el.getAttribute('aria-describedby')?.split(/\s+/)
      .map(id => document.getElementById(id)?.textContent).join(' '));
    assert.ok(description?.includes('ก่อนเรียน · ข้อ ' + question));
    assert.ok(description?.includes('ยังฝึกไม่จบ'));
    await button.focus();
    if (process.env.CARDIOSIM_HISTORY_SHOTS) {
      await mkdir(process.env.CARDIOSIM_HISTORY_SHOTS, { recursive: true });
      await page.locator('.backend-history').screenshot({ path: join(process.env.CARDIOSIM_HISTORY_SHOTS, 'history-' + width + '.png') });
    }
    await page.keyboard.press('Enter');
    await page.getByRole('group', { name: 'ข้อที่ ' + question + ' จาก 10', exact: true }).waitFor();
    // While this synthetic device is offline, a separate writer advances the same round.
    // Different positions must be labelled on the decision *before* either copy is chosen.
    if (width === 390) {
      const form = page.getByRole('group', { name: 'ข้อที่ ' + question + ' จาก 10', exact: true });
      await page.route('**/api/cardiosim/v1/progress', route =>
        route.request().method() === 'PUT' ? route.abort('internetdisconnected') : route.fallback());
      await form.locator('.quiz-choice').first().click();
      await page.getByRole('button', { name: 'กลับหน้าหลัก', exact: true }).click();
      const initial = store.rounds(user.id).find(r => r.roundId === 'qa-history-q6');
      store.putRound(user, { ...initial, data: { ...initial.data, cursor: 8 } });
      await page.locator('[data-backend-restore]').click();
      const choice = page.locator('[data-backend-cloud-conflict]');
      await choice.getByRole('heading', { name: 'พบเซฟสองฉบับ' }).waitFor();
      const local = choice.locator('dt').filter({ hasText: 'ฉบับในเครื่อง' }).locator('..');
      const remote = choice.locator('dt').filter({ hasText: 'ฉบับเซิร์ฟเวอร์' }).locator('..');
      await local.getByText('ก่อนเรียน · ข้อ 7', { exact: true }).waitFor();
      await remote.getByText('ก่อนเรียน · ข้อ 9', { exact: true }).waitFor();
      const keepBoth = choice.getByRole('button', { name: 'เก็บฉบับนี้ในเครื่อง แล้วโหลดเซฟเซิร์ฟเวอร์', exact: true });
      if (process.env.CARDIOSIM_HISTORY_SHOTS) {
        await choice.screenshot({ path: join(process.env.CARDIOSIM_HISTORY_SHOTS, 'conflict-comparison.png') });
      }
      await keepBoth.press('Enter');
      await choice.waitFor({ state: 'detached' });
      await rows.filter({ hasText: 'สำเนาในเครื่อง' }).getByText('ก่อนเรียน · ข้อ 7', { exact: true }).waitFor();
      await rows.filter({ hasText: 'ก่อนเรียน · ข้อ 9' }).getByRole('button').click();
      await page.getByRole('group', { name: 'ข้อที่ 9 จาก 10', exact: true }).waitFor();
      // Restore the server fixture so the next independent viewport retains the same two positions.
      const current = store.rounds(user.id).find(r => r.roundId === initial.roundId);
      store.putRound(user, { ...current, data: initial.data });
      console.log('PASS: offline local question 7 vs server question 9 are shown before choosing; keep-both preserves each');
    }
    console.log('PASS', width + '×' + height, 'cloud history identifies and keyboard-resumes saved question', question);
    await page.close();
  }
} finally {
  try { await browser?.close(); } finally {
    try { await app?.close(); } finally { store.close(); await rm(dir, { recursive: true, force: true }); }
  }
}
