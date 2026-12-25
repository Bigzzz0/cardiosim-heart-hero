// Controlled same-round fixtures through the real IndexedDB/CAS result path.
// No gameplay or cross-device claim. Uses an externally owned, serial server.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.CARDIOSIM_BASE_URL;
if (!base) throw Error('Set CARDIOSIM_BASE_URL to the task-owned server');
assert.ok((await fetch(base, { signal: AbortSignal.timeout(10000) })).ok);
const cache = 'D:/CodexTaskCache/cardiosim-heart-hero/t8-certificate';
await mkdir(cache + '/evidence', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
const errors = [];
let passed = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  const saved = () => page.getByText('✓ บันทึกแล้ว', { exact: true }).waitFor();
  const seed = async (mode, version = 'reflection-2026-12-20') => {
    const evidence = await page.evaluate(async ({ mode, version }) => {
      const { start, saveRound, saveCaseReturn, loadRound, activeKey, RoundConflict } = await import('/src/course/session.ts');
      const { knowledgeQuestions } = await import('/src/data/knowledgeVersions.ts');
      const { confidenceItems } = await import('/src/data/confidence.ts');
      const { ALL_SURVEY_ITEMS } = await import('/src/data/surveyData.ts');
      let round = start({ studentId: 'T8-BROWSER', name: 'Certificate Test Learner' });
      round.versions.knowledge = version;
      round.step = 'results';
      round.sent = Object.fromEntries(['pre','before','lessons','report','post','after','survey'].map(s => [s, round.created]));
      for (const [step, field] of [['pre','preTestAnswers'], ['post','postTestAnswers']])
        round.telemetry[field] = Object.fromEntries(knowledgeQuestions(step, version).map(q => [q.id, q.options[0].key]));
      round.telemetry.postTestScore = 0;
      round.telemetry.confidenceBefore = Object.fromEntries(confidenceItems.map(q => [q.id, 0]));
      round.telemetry.confidenceAfter = Object.fromEntries(confidenceItems.map(q => [q.id, 10]));
      round.telemetry.surveyScores = Object.fromEntries(ALL_SURVEY_ITEMS.map(q => [q.id, 5]));
      round = await saveRound(round);
      const initial = round;
      // Legacy summary-only completions are supported product data. These
      // fixtures deliberately omit checkpoint/stage data, not completion fields.
      const completion = (caseId, score, day, completionId) => ({ elapsedSeconds: 1, completionId, result: {
        caseId, completedAt: `2026-12-${day}T00:00:00.000Z`, durationMs: 1000,
        attempts: 20, mistakes: 10, hints: 0, findings: ['assessment'], clinicalStatus: 'simulation',
        scoreStatus: 'demo', demoScore: score,
      } });
      const first = completion('case-01', mode === 'zero' ? 0 : 70, '01', 'first');
      const twin = await Promise.all([
        saveCaseReturn(initial, first, initial.writeRevision),
        saveCaseReturn(initial, first, initial.writeRevision),
      ]);
      round = await loadRound(round.id);
      if (round.caseAttemptHistory.length !== 1 || twin.some(r => r.writeRevision !== round.writeRevision)) throw Error('duplicate CAS receipt appended/re-earned');
      const second = completion('case-02', mode === 'zero' ? 0 : 71, '02', 'second');
      if (mode !== 'one') {
        let staleRejected = false;
        try { await saveCaseReturn(initial, second, initial.writeRevision); }
        catch (error) { staleRejected = error instanceof RoundConflict; }
        if (!staleRejected) throw Error('unmatched stale completion bypassed CAS');
        round = await saveCaseReturn(round, second, round.writeRevision);
      }
      if (mode === 'lower') {
        round = await saveCaseReturn(round, completion('case-01', 69, '03', 'lower'), round.writeRevision);
        // The first completion is no longer the latest lane receipt. History
        // still deduplicates its return without replacing latest69 or adding time.
        const duplicate = await saveCaseReturn(round, first, round.writeRevision);
        if (duplicate.caseAttemptHistory.length !== 3 || duplicate.telemetry.totalTimeSeconds !== 3) throw Error('old return duplicated after replay');
      }
      if (mode === 'incomplete') {
        round.telemetry.confidenceAfter = {};
        round = await saveRound(round);
      }
      const other = start(round.telemetry.student);
      other.step = 'results';
      other.casePasses = round.casePasses;
      other.caseAttemptHistory = round.caseAttemptHistory;
      const { eligible } = await import('/src/course/eligibility.ts');
      if (eligible(other)) throw Error('round evidence leaked to another round');
      sessionStorage.setItem(activeKey, round.id);
      return { history: round.caseAttemptHistory.map(a => a.result.demoScore), passes: round.casePasses,
        latest: round.telemetry.caseResults, version: round.versions.knowledge };
    }, { mode, version });
    await page.reload();
    await page.locator('[data-course="results"]').waitFor();
    await saved();
    return evidence;
  };
  for (const version of ['final-1', 'reflection-2026-12-20']) {
    await seed('one', version);
    assert.equal(await page.locator('.receive-cert').count(), 0);
    await page.locator('[data-case-pass="case-02"]').getByText(/ยังไม่ผ่านเกณฑ์ 70/).waitFor();
    await page.getByRole('button', { name: 'เริ่มเคส 2 เพื่อผ่านเกณฑ์เกียรติบัตร' }).focus();
    assert.equal(await page.getByRole('button', { name: 'เริ่มเคส 2 เพื่อผ่านเกณฑ์เกียรติบัตร' }).evaluate(el => el === document.activeElement), true);
    passed++; console.log(`PASS one-pass locked ${version}`);

    await seed('both', version);
    await page.evaluate(() => { window.__printCalls = 0; window.print = () => { window.__printCalls++; }; });
    const opener = page.locator('.receive-cert');
    await opener.focus();
    await page.keyboard.press('Enter');
    const modal = page.getByRole('dialog', { name: 'เกียรติบัตร CardioSim' });
    await modal.waitFor();
    await modal.locator('[data-name-confirm]').click();
    const print = modal.getByRole('button', { name: 'พิมพ์ / บันทึก PDF' });
    await print.waitFor();
    await page.waitForFunction(() => !document.querySelector('.award-tools button').disabled);
    await print.click();
    assert.equal(await page.evaluate(() => window.__printCalls), 1);
    await page.screenshot({ path: `${cache}/evidence/certificate-${version}.png` });
    await modal.getByRole('button', { name: 'ปิด', exact: true }).click();
    assert.equal(await opener.evaluate(el => el === document.activeElement), true, 'close restores focus');
    await page.reload();
    await page.getByRole('button', { name: 'พิมพ์เกียรติบัตรอีกครั้ง' }).waitFor();
    passed++; console.log(`PASS both passes certificate/print/reload/focus ${version}`);

    await seed('incomplete', version);
    assert.equal(await page.locator('.receive-cert').count(), 0);
    assert.equal(await page.locator('#certificate-canvas').count(), 0, 'incomplete assessment has no printable canvas');
    passed++; console.log(`PASS incomplete assessments locked ${version}`);

    const lower = await seed('lower', version);
    assert.deepEqual(lower.history, [70,71,69]);
    assert.equal(lower.passes['case-01'].score, 70);
    assert.equal(lower.latest['case-01'].demoScore, 69);
    await page.locator('[data-case-pass="case-01"]').getByText(/คะแนนล่าสุด 69.*ผ่านแล้ว.*70/).waitFor();
    await page.locator('.receive-cert').waitFor();
    await page.reload();
    await page.locator('[data-case-pass="case-01"]').getByText(/คะแนนล่าสุด 69.*ผ่านแล้ว.*70/).waitFor();
    await page.screenshot({ path: `${cache}/evidence/lower-replay-${version}.png`, fullPage: true });
    passed++; console.log(`PASS lower replay actual latest/history/earned pass ${version}`);
  }
  await seed('zero');
  assert.match(await page.locator('.reward-score').innerText(), /^0\s*%/);
  await page.locator('[data-case-pass="case-01"]').getByText(/คะแนนล่าสุด 0.*ยังไม่ผ่าน/).waitFor();
  assert.equal(await page.locator('.receive-cert').count(), 0);
  // Direct component use must share the exact gate, including printable portal.
  const direct = await page.evaluate(async () => {
    const resource = name => performance.getEntriesByType('resource').map(r => r.name).find(url => url.includes('/' + name + '.js'));
    const { default: React } = await import(resource('react'));
    const { default: { createRoot } } = await import(resource('react-dom_client'));
    const { CertificateModal } = await import('/src/components/common/CertificateModal.tsx');
    const { loadRound, activeKey } = await import('/src/course/session.ts');
    const round = await loadRound(sessionStorage.getItem(activeKey));
    const node = document.createElement('div'); document.body.append(node);
    const root = createRoot(node);
    root.render(React.createElement(CertificateModal, { round, saved: true, issue: async () => { throw Error('must not issue'); } }));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const blocked = !document.querySelector('.receive-cert,#certificate-canvas');
    root.unmount(); node.remove(); return blocked;
  });
  assert.equal(direct, true, 'direct modal cannot bypass gate');
  assert.deepEqual(errors, []);
  passed++;
  console.log(`PASS: ${passed} certificate fixture scenarios; duplicate/CAS/round-isolation checks included`);
} finally { await browser.close(); }
