// CARDIOSIM_BROWSER_BINARY=/path/to/chromium node --import tsx scripts/test-game-result-case-status.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-result-status-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY, args: ['--disable-webgl'] });
  for (const [id, otherState, width, height] of [
    ['case-01', 'unscored', 390, 844], ['case-02', 'unscored', 1280, 800],
    ['case-01', 'absent', 568, 320], ['case-02', 'zero', 1280, 800],
  ]) {
    const other = id === 'case-01' ? 'case-02' : 'case-01';
    const engine = new CaseEngine(getGameCase(id));
    engine.mission.jumpTo('PATIENT_STABILIZED');
    const checkpoint = { ...engine.checkpoint(), phaseElapsed: 7000, elapsed: 90000 };
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, r => r.abort());
    const base = server.resolvedUrls.local[0];
    await page.goto(base);
    const roundId = await page.evaluate(async ({ checkpoint, other, otherState }) => {
      const { saveRound, start, activeKey, runKey } = await import('/src/course/session.ts');
      const { checkpointKey } = await import('/src/types/courseProgress.ts');
      const round = start({ name: 'ผู้เรียนทดสอบ', studentId: 'QA-RESULT-STATUS' });
      round.sent = { pre: round.created, before: round.created, lessons: round.created };
      round.step = 'cases';
      if (otherState !== 'absent') round.telemetry.caseResults = { [other]: {
        caseId: other, completedAt: '2026-01-01T00:00:00Z', clinicalStatus: 'simulation',
        durationMs: 90000, attempts: 4, mistakes: 2, hints: 1, findings: [],
        demoScore: otherState === 'zero' ? 0 : null, scoreStatus: otherState === 'zero' ? 'demo' : 'unscored',
      } };
      const saved = await saveRound(round);
      const { writeGameReturn } = await import('/src/types/cardioGameBridge.ts');
      writeGameReturn({ roundId: round.id, roundRevision: saved.writeRevision, student: saved.telemetry.student, telemetry: saved.telemetry });
      sessionStorage.setItem(activeKey, round.id);
      localStorage.setItem(checkpointKey(checkpoint.caseId, runKey(round.id)), JSON.stringify(checkpoint));
      return round.id;
    }, { checkpoint, other, otherState });
    await page.goto(new URL('/game.html?from=web&case=' + id, base).href);
    await page.locator('.saved-round-resume').click();
    await page.getByRole('button', { name: 'ดูผลภารกิจ' }).click();
    const summary = page.locator('[data-course-results]');
    await page.waitForFunction(() => document.querySelector('[data-course-results]')?.textContent?.includes('100'));
    const text = await summary.innerText();
    assert.equal(text.includes('ฝึกจบแล้ว · ไม่คิดคะแนน'), otherState === 'unscored', text);
    assert.equal(text.includes('ยังไม่มีผล'), otherState === 'absent', text);
    assert.equal(text.includes('เฉลี่ย'), otherState === 'zero', text);
    if (otherState === 'zero') assert.match(text, /เฉลี่ย\s*50\s*\/\s*100/);
    const labels = await summary.locator('dt').evaluateAll(terms => Object.fromEntries(
      terms.map(term => [term.textContent, term.nextElementSibling?.textContent])));
    assert.equal(labels['เคส ' + Number(id.slice(-1))], '100/100');
    assert.equal(labels['เคส ' + Number(other.slice(-1))], {
      unscored: 'ฝึกจบแล้ว · ไม่คิดคะแนน', absent: 'ยังไม่มีผล', zero: '0/100',
    }[otherState]);
    await summary.scrollIntoViewIfNeeded();
    assert.ok(await summary.evaluate(e => e.scrollWidth <= e.clientWidth + 1), 'no horizontal clipping');
    const round = await page.evaluate(async key => (await (await import('/src/course/session.ts')).loadRound(key)), roundId);
    assert.equal(round.telemetry.caseResults[id].demoScore, 100);
    assert.equal(round.telemetry.caseResults[other]?.scoreStatus, { unscored: 'unscored', zero: 'demo' }[otherState]);
    assert.equal(round.telemetry.caseResults[other]?.demoScore, { unscored: null, zero: 0 }[otherState]);
    if (width === 390 && process.env.CARDIOSIM_RESULT_STATUS_SHOT)
      await page.screenshot({ path: process.env.CARDIOSIM_RESULT_STATUS_SHOT, animations: 'disabled' });
    await page.locator('.result-posttest').click();
    await page.waitForURL(url => url.searchParams.get('stage') === 'POSTTEST');
    assert.deepEqual(errors, []);
    console.log('PASS', id, width + '×' + height, otherState, '→', text.replace(/\s+/g, ' '));
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
