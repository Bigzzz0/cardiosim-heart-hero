import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { start, update, type CourseSession } from '../../course/session';
import { hasPreTestResult, recordPreTestResult, acknowledgePreTestResult } from '../../course/preTestResultState';
import { swipeDirection } from '../../hooks/usePageSwipe';
import { formParts, formState, validConfidence, validSatisfaction } from '../../course/groupedForms';
import { confidenceItems } from '../../data/confidence';
import { ALL_SURVEY_ITEMS, SURVEY_SCALE_OPTIONS } from '../../data/surveyData';
import { knowledgeQuestions } from '../../data/knowledgeVersions';
import { restoredRound } from '../../backend/restore';
import type { ProgressRecord } from '../../backend/sync';

const hook = registerHooks({
  // A resolve hook, not a load hook: Node 22 rejects CommonJS modules that pass through a synchronous load hook.
  resolve(specifier, context, next) {
    return specifier.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true } : next(specifier, context);
  },
});
const { Confidence } = await import('../../course/Confidence');
const { Stage16Survey } = await import('../../components/stages/Stage16Survey');
const { Stage1PreTest } = await import('../../components/stages/Stage1PreTest');
const { Quiz } = await import('../../course/Quiz');
hook.deregister();

const fresh = () => start({ studentId: 'forms-test', name: 'Test' });

test('actual versioned quiz submission records one durable result before confidence, and acknowledgment preserves it', () => {
  for (const version of ['final-1', 'reflection-2026-12-20']) {
    const original = fresh();
    original.versions.knowledge = version;
    const bank = knowledgeQuestions('pre', version)!;
    original.telemetry.preTestAnswers = Object.fromEntries(bank.map((q, index) => [q.id,
      index < 3 ? q.options.find(o => o.key !== q.correctAnswer)!.key : q.correctAnswer]));
    const originalAnswers = structuredClone(original.telemetry.preTestAnswers);
    let result: CourseSession = original;
    const stage = Stage1PreTest({ round: original, patch: () => {}, finish: changes => {
      result = recordPreTestResult(result, changes!.preTestScore!);
    } });
    const view = Quiz(stage.props);
    view.props.submit();
    const receipt = result.sent.pre;
    assert.equal(result.telemetry.preTestScore, 7);
    assert.equal(result.step, 'pre');
    assert.equal(hasPreTestResult(result), true);
    view.props.submit();
    assert.equal(result.sent.pre, receipt, 'repeated submission does not replace the first receipt');
    assert.equal(recordPreTestResult(result, 10), result, 'stored grade is not replaced');
    const reloaded = JSON.parse(JSON.stringify(result)) as CourseSession;
    assert.equal(hasPreTestResult(reloaded), true);
    assert.equal(Quiz(Stage1PreTest({ round: reloaded, patch: () => {}, finish: () => {} }).props).type.name, 'PreTestResult');
    const continued = acknowledgePreTestResult(reloaded);
    assert.equal(continued.step, 'before');
    assert.equal(hasPreTestResult(continued), false);
    assert.equal(continued.sent.pre, receipt);
    assert.equal(continued.telemetry.preTestScore, 7);
    assert.deepEqual(continued.telemetry.preTestAnswers, originalAnswers);
    assert.equal(continued.versions.knowledge, version);
    assert.equal(acknowledgePreTestResult(continued), continued);
  }
});

test('pending result survives the existing backend snapshot fields and legacy restore', () => {
  const record: ProgressRecord = { roundId: 'forms-cloud', revision: 1, data: {
    step: 'pre', cursor: 0, reviewed: [], selectedLesson: 1, version: 'final-1',
    sent: ['pre'], sentAt: { pre: '2026-12-22T01:00:00.000Z' },
    preAnswers: { 2: 'ค' }, postAnswers: {}, preScore: 7, cases: [],
  } };
  const restored = restoredRound(record, { id: 'demo:forms', email: 'forms@example.test', role: 'player', accountType: 'gmail' })!;
  assert.equal(hasPreTestResult(restored), true);
  assert.equal(restored.telemetry.preTestScore, 7);
  assert.equal(acknowledgePreTestResult(restored).step, 'before');
  assert.equal(acknowledgePreTestResult(restored).sent.pre, record.data.sentAt!.pre);
  assert.equal(recordPreTestResult(fresh(), NaN).sent.pre, undefined);
  const historical = update(fresh(), { step: 'before', sent: { pre: '' }, telemetry: { preTestScore: 4 } });
  assert.equal(hasPreTestResult(historical), false, 'historical rounds already beyond pre do not acquire a new acknowledgment');
});

test('one-page forms keep zero, lead on to the next open item and clamp old cursors', () => {
  const answers = (...open: number[]) => (id: number) => validConfidence(open.includes(id) ? undefined : 0);
  assert.deepEqual(formState(17, 0, answers(2)), { index: 0, count: 16, missing: [2], next: 2 });
  assert.equal(formState(17, 5, answers(2, 9)).next, 9, 'reads on from the current item');
  assert.equal(formState(17, 16, answers(2, 9)).next, 2, 'then returns to what was skipped');
  assert.equal(formState(17, 3, answers()).next, null);
  assert.equal(formState(17, 999, answers()).index, 16);
  assert.equal(formState(17, -1, answers()).index, 0);
  for (const invalid of [undefined, null, -1, 11, 0.5, '0', NaN]) assert.equal(validConfidence(invalid), false);
  for (const valid of [0, 5, 10]) assert.equal(validConfidence(valid), true);
  for (const invalid of [undefined, null, 0, 6, 1.5, '1', NaN]) assert.equal(validSatisfaction(invalid), false);
  assert.equal(validSatisfaction(1), true);
  assert.equal(validSatisfaction(5), true);
});

test('both confidence forms require every valid item before submitting, including one skipped far above', () => {
  for (const step of ['before', 'after'] as const) {
    const s = fresh();
    s.step = step; s.cursor = 16;
    const field = step === 'before' ? 'confidenceBefore' : 'confidenceAfter';
    s.telemetry[field] = Object.fromEntries(confidenceItems.filter(q => q.id !== 2).map(q => [q.id, 0]));
    let submitted = 0;
    const props = { round: s, patch: () => {}, finish: () => { submitted++; } };
    Confidence(props).props.submit();
    assert.equal(submitted, 0);
    s.telemetry[field]![2] = 10;
    Confidence(props).props.submit();
    assert.equal(submitted, 1);
    assert.equal(Confidence(props).props.answered(1), true, 'zero is answered');
    assert.equal(s.telemetry[field]![1], 0);
  }
});

test('satisfaction uses all original IDs, validates every item and preserves optional notes', () => {
  const s = fresh(); s.step = 'survey'; s.cursor = 9;
  s.telemetry.surveyScores = Object.fromEntries(ALL_SURVEY_ITEMS.filter(q => q.id !== 'q1').map(q => [q.id, 5]));
  s.telemetry.feedbackText = 'Optional saved note';
  let submitted = 0;
  const props = { round: s, patch: () => {}, finish: () => { submitted++; } };
  Stage16Survey(props).props.submit();
  assert.equal(submitted, 0);
  s.telemetry.surveyScores.q1 = 1;
  Stage16Survey(props).props.submit();
  assert.equal(submitted, 1);
  assert.equal(s.telemetry.feedbackText, 'Optional saved note');
  const one = SURVEY_SCALE_OPTIONS.find(o => o.score === 1)!;
  assert.equal(one.label, 'มีความพึงพอใจน้อยที่สุด');
  assert.equal(one.shortLabel, 'น้อยที่สุด');
  assert.deepEqual(ALL_SURVEY_ITEMS.map(q => q.id), Array.from({ length: 10 }, (_, i) => 'q' + (i + 1)));
});

test('a form part is done only when every question of that part is answered', () => {
  const starts = [true, false, false, true, false];
  const answers = new Set([1, 2, 3, 4]);
  assert.deepEqual(formParts(starts, id => answers.has(id)), [{ from: 0, done: true }, { from: 3, done: false }]);
  answers.delete(2);
  assert.equal(formParts(starts, id => answers.has(id))[0].done, false);
  assert.deepEqual(formParts([false, false], () => true), [], 'a form without parts has nothing to finish early');
});

test('only a quick sideways flick turns the lesson page', () => {
  assert.equal(swipeDirection(-90, 12, 220), 'next');
  assert.equal(swipeDirection(90, -12, 220), 'previous');
  assert.equal(swipeDirection(-40, 0, 120), null, 'a tap that slid a little');
  assert.equal(swipeDirection(-120, 80, 200), null, 'a diagonal scroll');
  assert.equal(swipeDirection(-200, 5, 1200), null, 'a slow drag, such as reading along with a finger');
});
