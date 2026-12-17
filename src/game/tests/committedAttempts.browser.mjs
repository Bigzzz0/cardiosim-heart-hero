// After npm run build: node src/game/tests/committedAttempts.browser.mjs
import assert from 'node:assert/strict';
import { runBuildChecks } from '../../../scripts/qa/browser.mjs';

// Supply a fresh synthetic Guest handoff, then exercise the actual production
// room entry, including Phaser pointer hit testing and full-document resume.
const abcCases = [
  ['case-01', 'cardiosim-vertical-slice', 4, { hr: 108, bpSystolic: 165, bpDiastolic: 105, rr: 24, spo2: 92 }],
  ['case-02', 'case-02-acute-decompensated-heart-failure', 2, { hr: 144, bpSystolic: 86, bpDiastolic: 54, rr: 32, spo2: 88 }],
];

async function guestHandoff(page, roundId, seed) {
  await page.addInitScript(({ roundId, seed }) => {
    sessionStorage.setItem('cardiosim.backend.tab.v1', 'guest');
    sessionStorage.setItem('cardiosim.game.return.v1', JSON.stringify({
      roundId, student: { studentId: 'cardiosim-guest:prototype', name: 'Guest' },
      telemetry: { preTestAnswers: {}, postTestAnswers: {} },
    }));
    if (seed) {
      localStorage.setItem(
        'cardiosim.player.' + encodeURIComponent('round:' + roundId) + '.checkpoint.' + seed.caseId + '.v3',
        JSON.stringify(seed));
    }
  }, { roundId, seed });
}

const rows = (page, stageId) => page.evaluate(stageId => Object.entries(localStorage)
  .filter(([key]) => key.startsWith('cardiosim.backend.v1:guest:event:'))
  .map(([, raw]) => JSON.parse(raw)).filter(e => e.stageId === stageId)
  .sort((a,b) => a.atMs - b.atMs), stageId);

async function dragTool(page, toolId, targetId) {
  await page.locator('.room-stage[data-world-view]').waitFor();
  const source = page.locator('[data-tool-id=' + toolId + ']');
  const from = await source.boundingBox();
  const to = await page.locator('[data-patient-hotspot=' + targetId + ']').boundingBox();
  assert(from && to);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
}

await runBuildChecks([{
  name: 'Guest: wrong drops survive reload once each, corrected placement is recorded, no result API requests',
  options: { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' },
  async run(page) {
    const roundId = crypto.randomUUID();
    await guestHandoff(page, roundId);
    await page.goto('/game.html?case=case-01&from=web&backend=1');
    await page.locator('#root:not([inert]) .mission-panel .full-primary').press('Enter');
    await page.locator('[data-tool-id=interview]').press('Enter');
    await page.locator('[data-patient-hotspot=head]').press('Enter');
    for (const index of [1, 3, 5, 6, 7]) await page.locator('[data-question=ask-' + index + ']').press('Enter');
    await page.locator('[data-interview-finish]').press('Enter');
    const drag = target => dragTool(page, 'stethoscope', target);
    await drag('arm');
    await page.locator('main[data-mistakes="1"]').waitFor();
    assert.equal((await rows(page, 'ASSESSMENT')).length, 1);
    await page.reload();
    await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).click();
    await drag('arm');
    await page.locator('main[data-mistakes="2"]').waitFor();
    await drag('chest');
    await page.locator('.interaction-toast.success').waitFor();
    const attempts = await rows(page, 'ASSESSMENT');
    assert.deepEqual(attempts.map(e => [e.kind,e.itemId,e.targetId,e.reason]), [
      ['wrong_target', 'stethoscope', 'arm', 'wrong_target'],
      ['wrong_target', 'stethoscope', 'arm', 'wrong_target'],
      ['step_success', 'stethoscope', 'chest', undefined],
    ]);
    assert(attempts.every(e => e.roundId === roundId && e.attemptId === attempts[0].attemptId));
    assert.notEqual(attempts[0].attemptId, roundId);
    assert.equal(new Set(attempts.map(e => e.eventId)).size, 3);
  },
}, ...abcCases.map(([scenario, caseId, version, vitals]) => ({
  name: scenario + ': actual ABC out-of-order drop followed by correct drops gets distinct attribution',
  options: { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' },
  async run(page) {
    const roundId = crypto.randomUUID();
    const attemptId = crypto.randomUUID();
    // Start immediately before ABC so transitions and all gameplay actions
    // below run in the real room rather than generating synthetic events.
    await guestHandoff(page, roundId, {
      version, caseId, attemptId, mission: 'EMERGENCY_TRANSITION',
      completed: [], chart: [], leads: [], decisions: [], decisionConfirmed: false,
      responses: {}, score: { mistakeCount: 0, hintCount: 0, attempts: 0, completionTime: null },
      elapsed: 100000, emergencyElapsed: 4900, phaseElapsed: 4900, vitals,
    });
    await page.goto('/game.html?case=' + scenario + '&from=web&backend=1');
    await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).click();
    await page.locator('main[data-mission=ABC_ASSESSMENT] [data-tool-id=hand]').waitFor();
    await dragTool(page, 'hand', 'chest');
    await page.locator('main[data-mistakes="1"] .interaction-toast.error')
      .getByText(/ตามลำดับใน Checklist/).waitFor();
    for (const [i, target] of ['head','chest','wrist'].entries()) {
      await dragTool(page, 'hand', target);
      await page.waitForFunction(({ count, stageId }) => Object.entries(localStorage)
        .filter(([key]) => key.startsWith('cardiosim.backend.v1:guest:event:'))
        .map(([, raw]) => JSON.parse(raw)).filter(e => e.stageId === stageId && e.kind === 'step_success').length === count,
        { count: i + 1, stageId: 'ABC_ASSESSMENT' });
    }
    const actual = await rows(page, 'ABC_ASSESSMENT');
    assert.deepEqual(actual.map(e => [e.kind, e.targetId, e.reason]), [
      ['wrong_target', 'chest', 'out_of_order'],
      ['step_success', 'head', undefined],
      ['step_success', 'chest', undefined],
      ['step_success', 'wrist', undefined],
    ]);
    assert(actual.every(e => e.itemId === 'hand' && e.attemptId === attemptId && e.roundId === roundId && e.caseId === scenario));
    assert.equal(await page.locator('main').getAttribute('data-mistakes'), '1');
    assert.equal(await page.locator('main').getAttribute('data-attempts'), '4');
  },
}))]);
