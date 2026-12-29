import test from 'node:test';
import assert from 'node:assert/strict';
import { start, advance, nextStep, update } from '../../course/session';
import { eligible } from '../../course/eligibility';
import { confidenceItems } from '../../data/confidence';
import { PRETEST_QUESTIONS } from '../../data/preTestData';
import { POSTTEST_QUESTIONS } from '../../data/postTestData';
import { ALL_SURVEY_ITEMS } from '../../data/surveyData';
import { cases } from '../../types/courseProgress';
import type { GameResult } from '../../types/game';
test('separate learners and rounds, preserve zero answers and stage gates', () => {
  const a = start({ studentId: '1', name: 'A' }),
    b = start(a.telemetry.student);
  assert.notEqual(a.id, b.id);
  const before = advance(a);
  assert.equal(before.step, 'before');
  const edited = update(before, { telemetry: { confidenceBefore: { 1: 0 } } });
  assert.equal(edited.telemetry.confidenceBefore?.[1], 0);
  assert.deepEqual(b.telemetry.confidenceBefore, {});
  assert.equal(advance(advance(edited)).step, 'cases');
});

test('either finished case opens post-learning; certificate requires both passes and assessments', () => {
  const created = start({ studentId: 'certificate-fixture', name: 'Test Learner' });
  const waiting = advance(advance(advance(created)));
  assert.equal(nextStep(waiting), 'cases');
  const time = created.created;
  const complete = (caseId: string): GameResult => ({
    caseId, demoScore: 70, completedAt: time, scoreStatus: 'demo', findings: [],
    attempts: 1, mistakes: 3, hints: 0, durationMs: 1000, clinicalStatus: 'simulation',
  });
  const quiz = (items: typeof PRETEST_QUESTIONS | typeof POSTTEST_QUESTIONS) =>
    Object.fromEntries(items.map(item => [item.id, item.options[0].key]));
  const confidence = Object.fromEntries(confidenceItems.map(({ id }) => [id, 5]));
  const assessment = {
    preTestAnswers: quiz(PRETEST_QUESTIONS), postTestAnswers: quiz(POSTTEST_QUESTIONS),
    confidenceBefore: confidence, confidenceAfter: confidence,
    surveyScores: Object.fromEntries(ALL_SURVEY_ITEMS.map(({ id }) => [id, 4])),
  };
  const finished = (caseResults: NonNullable<typeof created.telemetry.caseResults>) => update(waiting, {
    step: 'results', sent: { ...waiting.sent, report: time, post: time, after: time, survey: time },
    telemetry: { ...assessment, caseResults },
  });
  assert.equal(eligible(finished({})), false);
  for (const key of cases) {
    const result = complete(key);
    const partial = { ...result, completedAt: '' };
    assert.equal(nextStep(update(waiting, { telemetry: { caseResults: { [key]: partial } } })), 'cases');
    assert.equal(eligible(finished({ [key]: partial })), false);
    assert.equal(nextStep(update(waiting, { telemetry: { caseResults: { [key]: result } } })), 'report');
    const round = finished({ [key]: result });
    assert.equal(nextStep(round), 'results');
    assert.equal(eligible(round), false);
    assert.equal(eligible(update(round, { sent: { ...round.sent, survey: undefined } })), false);
    assert.equal(eligible(update(round, { telemetry: { postTestAnswers: {} } })), false);
    assert.equal(eligible(update(round, { telemetry: { confidenceAfter: {} } })), false);
    assert.equal(eligible(update(round, { telemetry: { student: { name: 'Other', studentId: 'unrelated' } } })), false);
  }
  assert.equal(eligible(finished({ 'case-01': complete('case-02') })), false);
  assert.equal(eligible(finished({ 'case-01': complete('case-01'), 'case-02': complete('case-02') })), true);
  const account = finished({ 'case-01': { ...complete('case-01'), demoScore: 60 }, 'case-02': complete('case-02') });
  account.owner = account.telemetry.student.studentId = 'cardiosim-account:google:synthetic';
  assert.equal(eligible(account), false);
  account.certificate = { roundId: account.id, name: 'Original Name', email: 'synthetic@example.test', issuedAt: time };
  assert.equal(eligible(account), true, 'issued receipt stays printable after later lower replay result');
  account.certificate.roundId = 'another-round';
  assert.equal(eligible(account), false, 'receipt does not transfer to another round');
});
