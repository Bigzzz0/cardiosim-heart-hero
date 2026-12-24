import assert from 'node:assert/strict';
import test from 'node:test';
import { csv, researchRow, asJSON, roundCountsCSV } from '../../services/researchExporter';
import { start, update } from '../../course/session';
import { eligible } from '../../course/eligibility';
import { retryStart } from '../../course/stages';
import { CaseEngine } from '../core/CaseEngine';
import { verticalSlice } from '../cases/verticalSlice';
import type { GameResult } from '../../types/game';

test('round-count CSV has only collection totals, counts repeats and handles empty sets', () => {
  const header = '\uFEFFtotal_rounds,results_rounds,in_progress_rounds\r\n';
  assert.equal(roundCountsCSV([]), header + '0,0,0');
  const a = start({ studentId: 'SYNTHETIC', name: 'Example' });
  assert.equal(roundCountsCSV([a, { ...a, step: 'results' }, { ...a, step: 'results' }]), header + '3,2,1');
});

test('research format distinguishes blank from zero and protects spreadsheet text', () => {
  const s = start({ studentId: '0001', name: 'นางสาว ทดสอบ', institution: '=1+1' });
  s.telemetry.confidenceBefore = { 1: 0 };
  s.telemetry.feedbackText = '  @test,"สวัสดี"\nรองรับ';
  const text = csv([s]);
  assert.ok(text.startsWith('\ufeff'));
  assert.match(text, /'=1\+1/);
  assert.match(text, /'  @test,""สวัสดี""/);
  assert.equal(researchRow(s).pre, null);
  assert.equal(researchRow(s).before_1, 0);
  assert.equal(researchRow(s).change_1, null);
  assert.equal(JSON.parse(asJSON([s]))[0].telemetry.feedbackText, s.telemetry.feedbackText);
});
test('research JSON exports learning history without device and synchronization records', () => {
  const round = start({ studentId: '0012', name: 'ตัวอย่าง' });
  round.telemetry.preTestAnswers = { 1: 'ก' };
  round.telemetry.feedbackText = 'ความคิดเห็นตัวอย่าง';
  round.telemetry.caseResults = { 'case-01': {
    caseId: 'case-01', completedAt: round.created, durationMs: 12000,
    attempts: 3, mistakes: 2, hints: 1, findings: [], clinicalStatus: 'simulation',
    demoScore: 80, scoreStatus: 'demo', practiceAnswers: ['ตัวอย่าง'],
  } };
  round.sent = { pre: round.created };
  const localCopy = {
    ...round,
    writeRevision: 3,
    gameStorageId: 'original-device-round',
    caseCompletions: { 'case-01': 'device-checkpoint-receipt' },
    cloud: { revision: 2, dirty: false, confirmed: { serverRevision: 2, localRevision: 3 } },
    futureDeviceField: 'not-study-data',
  };
  const [record] = JSON.parse(asJSON([localCopy]));
  assert.deepEqual(Object.keys(record).sort(), [
    'id', 'schema', 'versions', 'owner', 'created', 'updated', 'step', 'cursor',
    'reviewed', 'selectedLesson', 'sent', 'telemetry', 'summary',
  ].sort());
  assert.deepEqual(record.telemetry, round.telemetry);
  assert.deepEqual(record.sent, round.sent);
  assert.equal(record.id, round.id);
  assert.equal(record.owner, '0012');
  assert.equal(record.summary.eligible, false);
});

test('research JSON keeps stage and retry measurements, while the original replay checkpoint still works', () => {
  const round = start({ studentId: 'SYNTH', name: 'ตัวอย่าง' });
  const engine = new CaseEngine(verticalSlice);
  engine.next();
  const checkpoint = engine.checkpoint(false);
  // This fixture represents a historical result with the legacy score policy.
  delete checkpoint.score.scorePolicy;
  delete checkpoint.score.breakdown;
  assert.equal(checkpoint.mission, 'PATIENT_INFORMATION');
  const stage = { stage: 1, mistakes: 1, attempts: 2, durationMs: 15, hints: 0, score: 97, practice: ['ตัวอย่าง'] };
  const result: GameResult = {
    caseId: 'case-01', completedAt: round.created, durationMs: 15, attempts: 2, mistakes: 1, hints: 0,
    clinicalStatus: 'simulation', demoScore: 97, findings: [], scoreStatus: 'demo', stages: [stage],
    originalStages: [stage], retries: [{ ...stage, completedAt: round.created }], starts: [checkpoint],
    medals: ['test'], practiceAnswers: ['ตัวอย่าง'], patientComparison: { before: checkpoint.vitals, after: checkpoint.vitals },
  };
  round.telemetry.caseResults = { 'case-01': result };
  round.telemetry.gameResult = result;
  const { starts: _localCheckpoint, ...expected } = result;
  const [{ telemetry }] = JSON.parse(asJSON([round]));
  assert.deepEqual(telemetry.caseResults['case-01'], expected);
  assert.deepEqual(telemetry.gameResult, expected);
  assert.deepEqual(Object.keys(telemetry.caseResults), ['case-01']);
  const resumed = new CaseEngine(verticalSlice);
  resumed.restore(retryStart(result, 1));
  assert.equal(resumed.mission.current.id, checkpoint.mission);
  assert.deepEqual(result.starts, [checkpoint]);
});
test('research JSON distinguishes unavailable restored elapsed time from a measured zero', () => {
  const known = start({ studentId: '0001', name: 'ตัวอย่าง' });
  const unknown = { ...known, cloud: { revision: 1, dirty: false, unknownElapsed: true as const } };
  const [a, b] = JSON.parse(asJSON([known, unknown]));
  assert.equal(a.telemetry.totalTimeSeconds, 0);
  assert.equal(b.telemetry.totalTimeSeconds, null);
  assert.equal(unknown.telemetry.totalTimeSeconds, 0);
});

test('research JSON retains earlier calculation answers after a lower full-case replay without exporting checkpoints or foreign evidence', () => {
  const round = start({ studentId: 'SYNTH', name: 'Example' });
  const checkpoint = new CaseEngine(verticalSlice).checkpoint(false);
  const first: GameResult = {
    caseId: 'case-01', completedAt: round.created, durationMs: 1000,
    attempts: 1, mistakes: 1, hints: 0, findings: [], clinicalStatus: 'simulation',
    demoScore: 98, scoreStatus: 'demo', scorePolicy: 'reflection-v2', starts: [checkpoint],
    breakdown: { otherMistakes: 0, inspectionKeys: [], calculationAttempts: [{
      representation: 'magnitude-direction-v2', mission: 'IO_BALANCE',
      responses: { 'intake-total': '123', 'output-total': '3500', 'balance-total': '3377' },
      direction: 'negative', correct: false,
    }] },
  };
  const latest: GameResult = { ...first, demoScore: 85, mistakes: 5,
    completedAt: new Date(Date.parse(round.created) + 1000).toISOString(),
    breakdown: { otherMistakes: 5, inspectionKeys: [], calculationAttempts: [] } };
  const attempt = { roundId: round.id, owner: round.owner, sourceId: 'private-device-receipt',
    provenance: 'completion' as const, result: first };
  round.caseAttemptHistory = [attempt, { ...attempt, result: latest },
    { ...attempt, owner: 'OTHER' }, { ...attempt, roundId: 'OTHER-ROUND' }];
  round.telemetry.caseResults = { 'case-01': latest };
  round.telemetry.gameResult = latest;
  const before = structuredClone(round);
  const text = asJSON([round]);
  const [report] = JSON.parse(text);
  assert.deepEqual(report.caseAttemptHistory.map((a: { result: GameResult }) => a.result.demoScore), [98, 85]);
  assert.equal(report.caseAttemptHistory[0].result.breakdown.calculationAttempts[0].responses['intake-total'], '123');
  assert.equal(report.caseAttemptHistory[0].result.scorePolicy, 'reflection-v2');
  assert.deepEqual(report.telemetry.caseResults['case-01'].breakdown, latest.breakdown);
  assert.equal(report.telemetry.gameResult.demoScore, 85);
  assert.equal(report.caseAttemptHistory[0].result.starts, undefined);
  assert.equal(report.caseAttemptHistory[0].sourceId, undefined);
  assert.ok(!text.includes('private-device-receipt'));
  assert.deepEqual(round, before, 'export does not mutate local replay evidence');
});
test('award requires actual assessment answers and both separate passing case scores', () => {
  const s = start({ studentId: '9', name: 'ผู้เล่น' });
  const fill = (n: number, v: string | number, prefix = '') =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => [prefix + (i + 1), v]));
  s.sent = { pre: 'sent', post: 'sent', before: 'sent', after: 'sent', survey: 'sent' };
  s.step = 'results';
  Object.assign(s.telemetry, {
    preTestAnswers: fill(10, 'ก'),
    postTestAnswers: fill(10, 'ค'),
    confidenceBefore: fill(17, 0),
    confidenceAfter: fill(17, 10),
    surveyScores: fill(10, 3, 'q'),
  });
  const result = (caseId: string, demoScore: number) => ({
    caseId,
    demoScore,
    scoreStatus: 'demo' as const,
    completedAt: s.created,
    durationMs: 1000,
    attempts: 1,
    mistakes: 0,
    hints: 0,
    findings: [],
    clinicalStatus: 'simulation',
  });
  for (const score of [0, 69, 69.99, 70, 71, 100]) {
    s.telemetry.caseResults = { 'case-01': result('case-01', 70), 'case-02': result('case-02', score) };
    assert.equal(eligible(s), score >= 70);
  }
  assert.equal(researchRow(s).change_mean, 10);
  for (const field of [
    'surveyScores',
    'confidenceBefore',
    'confidenceAfter',
    'preTestAnswers',
    'postTestAnswers',
    'caseResults',
  ]) {
    assert.equal(eligible(update(s, { telemetry: { [field]: {} } })), false);
  }
});
