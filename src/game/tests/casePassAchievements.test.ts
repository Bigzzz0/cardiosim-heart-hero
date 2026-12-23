import assert from 'node:assert/strict';
import test from 'node:test';
import { start, update, applyCaseResult, nextStep } from '../../course/session';
import { eligible } from '../../course/eligibility';
import { cases, earnedCasePasses, withCaseEvidence } from '../../types/courseProgress';
import { knowledgeQuestions } from '../../data/knowledgeVersions';
import { confidenceItems } from '../../data/confidence';
import { ALL_SURVEY_ITEMS } from '../../data/surveyData';
import { retainLocalDetails } from '../../backend/restore';
import type { GameResult } from '../../types/game';

const result = (caseId: string, score: number, day = 1): GameResult => ({
  caseId, demoScore: score, scoreStatus: 'demo', completedAt: `2026-12-${String(day).padStart(2, '0')}T00:00:00.000Z`,
  durationMs: 1000, attempts: 20, mistakes: 10, hints: 0, findings: ['assessment'], clinicalStatus: 'simulation',
});
function assessed(version = 'reflection-2026-12-20') {
  const round = start({ studentId: 'certificate-test', name: 'Test Learner' });
  round.versions.knowledge = version;
  round.step = 'results';
  round.sent = Object.fromEntries(['pre', 'before', 'lessons', 'report', 'post', 'after', 'survey'].map(s => [s, round.created]));
  round.telemetry.preTestAnswers = Object.fromEntries(knowledgeQuestions('pre', version)!.map(q => [q.id, q.options[0].key]));
  round.telemetry.postTestAnswers = Object.fromEntries(knowledgeQuestions('post', version)!.map(q => [q.id, q.options[0].key]));
  round.telemetry.postTestScore = 0; // no post-test minimum
  round.telemetry.confidenceBefore = Object.fromEntries(confidenceItems.map(q => [q.id, 0]));
  round.telemetry.confidenceAfter = Object.fromEntries(confidenceItems.map(q => [q.id, 10]));
  round.telemetry.surveyScores = Object.fromEntries(ALL_SURVEY_ITEMS.map(q => [q.id, 1]));
  return round;
}

test('per-case exact thresholds with complete versioned assessments; no average or Post-test minimum', () => {
  for (const version of ['final-1', 'reflection-2026-12-20']) {
    for (const [a, b, expected] of [[70,70,true], [70,71,true], [90,50,false], [69,100,false], [69.99,100,false], [0,100,false]] as const) {
      let round = assessed(version);
      round = applyCaseResult(round, result(cases[0], a), 1, 'one');
      assert.equal(eligible(round), false);
      round = applyCaseResult(round, result(cases[1], b), 1, 'two');
      assert.equal(eligible(round), expected, `${version}: ${a}/${b}`);
      assert.equal(round.telemetry.caseResults!['case-01']!.demoScore, a);
      assert.equal(round.versions.knowledge, version);
    }
  }
});

test('missing, null, unscored, unknown policy, invalid and partial results cannot backfill a pass', () => {
  const valid = result('case-02', 100);
  for (const invalid of [undefined, { ...valid, demoScore: null }, { ...valid, demoScore: null, scoreStatus: 'unscored' },
    { ...valid, completedAt: '' }, { ...valid, scorePolicy: 'future' }, { ...valid, stages: [] },
    { ...valid, scorePolicy: 'reflection-v2' }, { ...valid, stages: [{ stage: 1 }] },
    { ...valid, demoScore: NaN }, { ...valid, durationMs: -1 }, { ...valid, caseId: 'case-01' }]) {
    const round = assessed();
    round.telemetry.caseResults = { 'case-01': result('case-01', 100), 'case-02': invalid as GameResult };
    assert.equal(eligible(round), false);
  }
});

test('lower replay retains earned pass and raw append-only attempts; duplicate cannot append or change grade', () => {
  let round = assessed();
  round = applyCaseResult(round, result('case-01', 70), 2, 'first');
  round = applyCaseResult(round, result('case-02', 71), 3, 'second');
  const firstPass = structuredClone(round.casePasses!['case-01']);
  round = applyCaseResult(round, result('case-01', 69, 2), 4, 'lower');
  assert.equal(round.telemetry.caseResults!['case-01']!.demoScore, 69);
  assert.deepEqual(round.casePasses!['case-01'], firstPass);
  assert.equal(eligible(round), true);
  assert.deepEqual(round.caseAttemptHistory!.map(a => a.result.demoScore), [70,71,69]);
  const repeated = applyCaseResult(round, result('case-01', 70), 2, 'first');
  assert.equal(repeated.caseAttemptHistory!.length, 3);
  assert.equal(repeated.telemetry.totalTimeSeconds, 9);
  assert.equal(repeated.telemetry.caseResults!['case-01']!.demoScore, 69);
  assert.throws(() => applyCaseResult(round, result('case-01', 99), 2, 'first'), /Changed case completion/);
  assert.equal(eligible(JSON.parse(JSON.stringify(round))), true);
});

test('same-round backfill has provenance; legacy summary-only results remain valid without invented history', () => {
  const round = assessed('final-1');
  round.telemetry.caseResults = { 'case-01': result('case-01', 70), 'case-02': {
    ...result('case-02', 71), completedAt: '', cloudSummary: true,
  } };
  const migrated = withCaseEvidence(round);
  assert.equal(eligible(migrated), true);
  assert.equal(migrated.caseAttemptHistory!.length, 2);
  assert(migrated.caseAttemptHistory!.every(a => a.provenance === 'same-round-backfill'));
  assert.equal(withCaseEvidence(migrated).caseAttemptHistory!.length, 2);
  assert.equal(round.caseAttemptHistory, undefined, 'migration does not mutate historical object');
});

test('achievements cannot transfer round/owner or hide incomplete assessments/unknown versions', () => {
  let round = assessed();
  for (const key of cases) round = applyCaseResult(round, result(key, 70), 1, key);
  for (const field of ['preTestAnswers','postTestAnswers','confidenceBefore','confidenceAfter','surveyScores'] as const)
    assert.equal(eligible(update(round, { telemetry: { [field]: {} } })), false);
  assert.equal(eligible(update(round, { owner: 'other' })), false);
  const moved = { ...round, id: 'new-round', telemetry: { ...round.telemetry, caseResults: {} } };
  assert.deepEqual(earnedCasePasses(moved), {});
  assert.equal(eligible(moved), false);
  const preservedCopy = { ...round, id: 'explicit-local-conflict-copy', parentRoundId: round.id };
  assert.equal(eligible(preservedCopy), true, 'an explicit local conflict copy keeps the original course lineage');
  assert.equal(eligible({ ...preservedCopy, owner: 'other' }), false);
  assert.equal(eligible({ ...round, versions: { ...round.versions, knowledge: 'unknown' } }), false);
  const waiting = update(start(round.telemetry.student), { sent: { pre: 'sent', before: 'sent', lessons: 'sent' },
    telemetry: { caseResults: { 'case-01': result('case-01', 0) } } });
  assert.equal(nextStep(waiting), 'report', 'one completed low case still opens post-learning');
});

test('historical issued certificates are preserved separately from case achievements', () => {
  const historical = assessed('final-1');
  delete historical.certificatePolicy;
  historical.telemetry.certificateDates = ['2026-12-01T00:00:00.000Z'];
  assert.equal(eligible(historical), true);
  assert.deepEqual(earnedCasePasses(historical), {});
  assert.equal(eligible({ ...historical, certificatePolicy: 'per-case-70-v1' }), false);
});

test('safe same-round restore retains local passing history and lower latest summary, without crossing owners', () => {
  let local = assessed();
  local = applyCaseResult(local, result('case-01', 70), 1, 'pass');
  local = applyCaseResult(local, result('case-01', 50, 2), 1, 'low');
  const remote = { ...structuredClone(local), caseAttemptHistory: undefined, casePasses: undefined };
  const restored = retainLocalDetails(remote, local).candidate;
  assert.equal(earnedCasePasses(restored)['case-01']!.score, 70);
  assert.equal(restored.telemetry.caseResults!['case-01']!.demoScore, 50);
  assert.equal(retainLocalDetails({ ...remote, owner: 'other' }, local).candidate.casePasses, undefined);
});

test('reflection score accounting, submitted calculation data and full composite stage history remain intact', () => {
  const completed = result('case-01', 71);
  completed.scorePolicy = 'reflection-v2';
  completed.breakdown = { otherMistakes: 9, inspectionKeys: [], calculationAttempts: [{
    representation: 'magnitude-direction-v2', mission: 'IO_BALANCE', direction: 'positive', correct: false,
    responses: { 'intake-total': 'original attempted text', 'balance-total': '1234' },
  }] };
  completed.stages = Array.from({ length: 7 }, (_, i) => ({
    stage: i + 1, mistakes: i === 4 ? 10 : 0, hints: 0, attempts: i === 4 ? 20 : 0,
    score: i === 4 ? 71 : 100, durationMs: 100, practice: [],
  }));
  completed.originalStages = structuredClone(completed.stages);
  completed.retries = [{ ...completed.stages[4], completedAt: completed.completedAt }];
  const before = structuredClone(completed);
  const round = applyCaseResult(assessed(), completed, 1, 'composite');
  assert.equal(earnedCasePasses(round)['case-01']!.score, 71);
  assert.deepEqual(round.telemetry.caseResults!['case-01'], before);
  assert.deepEqual(round.caseAttemptHistory![0].result, before);
  completed.breakdown.calculationAttempts[0].responses['balance-total'] = 'changed draft';
  assert.deepEqual(round.caseAttemptHistory![0].result, before, 'history is a snapshot, not mutable engine state');
});
