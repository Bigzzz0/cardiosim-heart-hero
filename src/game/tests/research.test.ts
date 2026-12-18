import assert from 'node:assert/strict';
import test from 'node:test';
import { csv, researchRow, asJSON } from '../../services/researchExporter';
import { start, update } from '../../course/session';
import { eligible } from '../../course/eligibility';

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

test('research JSON distinguishes unavailable restored elapsed time from a measured zero', () => {
  const known = start({ studentId: '0001', name: 'ตัวอย่าง' });
  const unknown = { ...known, cloud: { revision: 1, dirty: false, unknownElapsed: true as const } };
  const [a, b] = JSON.parse(asJSON([known, unknown]));
  assert.equal(a.telemetry.totalTimeSeconds, 0);
  assert.equal(b.telemetry.totalTimeSeconds, null);
  assert.equal(unknown.telemetry.totalTimeSeconds, 0);
});
test('award requires actual assessment answers, independent of recorded demo score', () => {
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
    assert.equal(eligible(s), true);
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
