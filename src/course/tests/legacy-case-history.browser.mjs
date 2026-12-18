import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-legacy-picker-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const [width, height, touch] of [[390, 844, true], [568, 320, false], [768, 1024, true], [1280, 720, false]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { checkpointKey, saveResults } = await import('/src/types/courseProgress.ts');
      const { CaseEngine } = await import('/src/game/core/CaseEngine.ts');
      const { case02 } = await import('/src/game/cases/case02.ts');
      const engine = new CaseEngine(case02);
      engine.next();
      const snapshot = JSON.stringify(engine.checkpoint());
      const checkpoint = owner => localStorage.setItem(checkpointKey(case02.id, owner), snapshot);
      const result = { caseId: 'case-01', completedAt: '2026-01-05T10:00:00.000Z', findings: [],
        attempts: 3, mistakes: 1, hints: 0, durationMs: 28000, clinicalStatus: 'practice', demoScore: 0, scoreStatus: 'demo' };
      saveResults('QA-LEGACY-SCORE', { 'case-01': result });
      saveResults('QA-LEGACY-BOTH', { 'case-01': { ...result, demoScore: null, scoreStatus: 'unscored' } });
      checkpoint('QA-LEGACY-SAVE');
      checkpoint('QA-LEGACY-BOTH');
    });
    const activate = button => touch ? button.tap() : button.press('Enter');
    await activate(page.getByRole('button', { name: 'เล่นต่อ · ประวัติ' }));
    const dialog = page.getByRole('dialog', { name: 'แฟ้มของฉัน' });
    const input = dialog.getByRole('textbox', { name: 'รหัสนักศึกษา' });
    const cases = dialog.getByRole('button', { name: /^เคส [12]/ });
    const openHistory = async id => {
      await input.fill(id);
      await activate(dialog.getByRole('button', { name: 'ค้นหารอบเรียน' }));
      await dialog.getByRole('heading', { name: 'พบรอบเดิมสำหรับทบทวน' }).waitFor();
    };
    await openHistory('QA-LEGACY-SCORE');
    assert.equal(await cases.count(), 1, 'a Case 1 score is not evidence of any Case 2 history');
    assert.match(await cases.first().innerText(), /เคส 1.*คะแนนจำลอง 0\/100/);
    await openHistory('QA-LEGACY-SAVE');
    assert.equal(await cases.count(), 1, 'a Case 2 checkpoint does not create a Case 1');
    assert.match(await cases.first().innerText(), /เคส 2.*มีจุดบันทึก/);
    await openHistory('QA-LEGACY-BOTH');
    assert.equal(await cases.count(), 2);
    assert.match(await cases.nth(0).innerText(), /เคส 1.*ฝึก.*ไม่คิดคะแนน/);
    assert.match(await cases.nth(1).innerText(), /เคส 2.*มีจุดบันทึก/);
    if (width === 390 && process.env.CARDIOSIM_LEGACY_HISTORY_SCREENSHOT)
      await dialog.screenshot({ path: process.env.CARDIOSIM_LEGACY_HISTORY_SCREENSHOT });
    // A long modern history puts the search form far above the legacy case
    // buttons. A pending handoff in this tab must be preserved, not replaced.
    const pending = await page.evaluate(async () => {
      const { start, saveRound } = await import('/src/course/session.ts');
      const { GAME_RETURN_KEY, writeGameReturn } = await import('/src/types/cardioGameBridge.ts');
      const { readResults } = await import('/src/types/courseProgress.ts');
      for (let i = 0; i < 5; i++) {
        await saveRound(start({ studentId: 'QA-LEGACY-BOTH', name: 'ผู้เรียนทดสอบ' }));
      }
      const s = start({ studentId: 'QA-PENDING-OTHER', name: 'ผู้เรียนจำลอง' });
      const result = readResults('QA-LEGACY-BOTH')['case-01'];
      if (!writeGameReturn({ student: s.telemetry.student, telemetry: s.telemetry, roundId: s.id,
        pendingResult: { result, completionId: 'qa-legacy-guard', elapsedSeconds: 30 } })) throw Error('fixture');
      return sessionStorage.getItem(GAME_RETURN_KEY);
    });
    await activate(dialog.getByRole('button', { name: 'ค้นหารอบเรียน' }));
    await dialog.getByRole('heading', { name: 'พบ 5 รอบ · ล่าสุดอยู่บนสุด' }).waitFor();
    const choice = cases.last();
    await activate(choice);
    const guarded = dialog.getByRole('status').filter({ hasText: 'ยังเปิดเคสทบทวนในแท็บนี้ไม่ได้' });
    await guarded.waitFor();
    assert.equal(await choice.getAttribute('aria-describedby'), await guarded.getAttribute('id'));
    assert.equal(await dialog.locator('form').getByRole('status').textContent(), '');
    if (!touch) assert.ok(await choice.evaluate(el => el === document.activeElement), 'keep keyboard focus on selected case');
    const geometry = await guarded.evaluate(el => {
      const panel = el.closest('dialog');
      const { top, bottom } = el.getBoundingClientRect();
      return { top, bottom, heading: panel.querySelector('header').getBoundingClientRect().bottom,
        limit: Math.min(innerHeight, panel.getBoundingClientRect().bottom) };
    });
    assert.ok(geometry.top >= geometry.heading - 1 && geometry.bottom <= geometry.limit + 1,
      'legacy launch feedback visible below the sticky header: ' + JSON.stringify(geometry));
    assert.equal(await page.evaluate(() => sessionStorage.getItem('cardiosim.game.return.v1')), pending);
    if (width === 568 && process.env.CARDIOSIM_LEGACY_GUARD_SHOT)
      await dialog.screenshot({ path: process.env.CARDIOSIM_LEGACY_GUARD_SHOT, animations: 'disabled' });
    await page.evaluate(async () => (await import('/src/types/cardioGameBridge.ts')).clearGameReturn());
    await input.fill('QA-LEGACY-EMPTY');
    assert.equal(await guarded.count(), 0, 'new lookup clears case-specific feedback');
    await input.press('Enter');
    await dialog.getByRole('status').filter({ hasText: 'ไม่พบรอบเรียน' }).waitFor();
    assert.equal(await cases.count(), 0);
    await openHistory('QA-LEGACY-SAVE');
    await activate(cases.first());
    await page.waitForURL(/\/game\.html\?from=web&case=case-02$/);
    assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('cardiosim.game.return.v1')).student.studentId),
      'QA-LEGACY-SAVE', 'handoff must belong to this lookup');
    await activate(page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }));
    await page.locator('main[data-mission=PATIENT_INFORMATION]').waitFor();
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS learner history lists only saved cases, preserves status and opens matching case at ${width}×${height}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
