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
test('award requires both cases, actual assessment answers and unrounded average', () => {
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
