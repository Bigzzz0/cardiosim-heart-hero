import assert from 'node:assert/strict';
import test from 'node:test';
import { measure, replaceStage, retryStart, stageResults, stageStarts } from '../../course/stages';
import { CaseEngine } from '../core/CaseEngine';
import { getGameCase } from '../cases';
import { emptyBreakdown, reflectionScore, ScoreSystem } from '../systems/ScoreSystem';
import type { GameResult } from '../../types/game';
import type { Checkpoint } from '../types';

function fixture(legacy = false) {
  const game = new CaseEngine(getGameCase('case-01'));
  if (legacy) { delete game.score.data.scorePolicy; delete game.score.data.breakdown; }
  const starts: Checkpoint[] = [];
  for (const [i, mission] of stageStarts.entries()) {
    game.mission.jumpTo(mission); starts.push(game.checkpoint(false));
    if (i === 0 || i === 5) for (const tool of ['bp', 'spo2', 'stethoscope', 'interview']) game.score.inspection(i === 0 ? 'PATIENT_INFORMATION' : 'ABC_ASSESSMENT', tool, 'head');
    if (i === 4 && !legacy) game.score.calculation({ representation: 'magnitude-direction-v2', mission: 'IO_BALANCE', responses: { 'intake-total': '0', 'output-total': '0', 'balance-total': '0' }, direction: 'positive', correct: false });
    game.elapsed += 100;
  }
  game.mission.jumpTo('CASE_SUMMARY');
  const end = game.checkpoint(false); end.stageStarts = starts;
  const original: GameResult = { ...stageResults(end), scorePolicy: legacy ? 'legacy-v1' : 'reflection-v2',
    ...(game.score.data.breakdown ? { breakdown: structuredClone(game.score.data.breakdown) } : {}),
    caseId: 'case-01', completedAt: '2026-12-22T00:00:00Z', durationMs: game.elapsed, attempts: game.score.data.attempts,
    mistakes: game.score.data.mistakeCount, hints: 0, findings: [], clinicalStatus: 'demo', demoScore: game.score.total, scoreStatus: 'demo' };
  return { original, game };
}

test('effective stages share one inspection cap; retries retain raw and original history', () => {
  const { original } = fixture(); assert.equal(original.demoScore, 93);
  const retry = retryStart(original, 1);
  assert.deepEqual(retry.score.breakdown, emptyBreakdown());
  const end = structuredClone(retry); end.mission = 'CASE_SUMMARY';
  const one = replaceStage(original, 1, end, '2026-12-22T01:00:00Z');
  assert.equal(one.demoScore, 94, 'four remaining unique inspection keys plus calculation cost six');
  assert.equal(one.mistakes, 5);
  assert.deepEqual(one.originalStages, original.stages);
  assert.equal(one.retries?.length, 1);
  const fluid = retryStart(one, 5);
  fluid.mission = 'CASE_SUMMARY';
  const score = new ScoreSystem({ initial: 100, mistakePenalty: 3, hintPenalty: 2 });
  score.calculation({ representation: 'magnitude-direction-v2', mission: 'IO_BALANCE', responses: { 'intake-total': '1100', 'output-total': '3000', 'balance-total': '1900' }, direction: 'negative', correct: true });
  fluid.score = score.data;
  const two = replaceStage(one, 5, fluid, '2026-12-22T02:00:00Z');
  assert.equal(two.demoScore, 96, 'a distinct correct retry replaces the effective calculation');
  assert.equal(two.retries?.length, 2);
  assert.equal(two.originalStages?.[4].breakdown?.calculationAttempts[0].correct, false);
  assert.equal(two.stages?.[4].breakdown?.calculationAttempts[0].correct, true);
  assert.equal(original.demoScore, 93, 'composition never mutates the original result');
});

test('cap is recomputed from effective keys, rather than adding each stage score', () => {
  const { original } = fixture();
  const retry = retryStart(original, 1); retry.mission = 'CASE_SUMMARY';
  const score = new ScoreSystem({ initial: 100, mistakePenalty: 3, hintPenalty: 2 });
  for (const tool of ['bp', 'spo2', 'stethoscope']) score.inspection('PATIENT_INFORMATION', tool, 'chest');
  retry.score = score.data;
  const composite = replaceStage(original, 1, retry, '2026-12-22T01:00:00Z');
  assert.equal(composite.demoScore, 93, 'seven effective keys still charge only five');
  assert.equal(composite.breakdown?.inspectionKeys.length, 7);
  assert.equal(composite.mistakes, 8);
  const bad = structuredClone(original); delete bad.stages![0].breakdown;
  assert.throws(() => replaceStage(bad, 2, { ...retryStart(original, 2), mission: 'CASE_SUMMARY' }, 'now'), /accounting/);
});

test('legacy stage retries keep legacy arithmetic and never infer a unique-key ledger', () => {
  const { original } = fixture(true);
  assert.equal(original.demoScore, 76);
  const retry = retryStart(original, 1); retry.mission = 'CASE_SUMMARY';
  assert.equal(retry.score.scorePolicy, 'legacy-v1'); assert.equal(retry.score.breakdown, undefined);
  const composite = replaceStage(original, 1, retry, '2026-12-22T01:00:00Z');
  assert.equal(composite.demoScore, 88); assert.equal(composite.breakdown, undefined);
});

test('69/70/71 boundaries retain -3 other mistakes, -2 hints, cap5 and fluid0/2; floor zero', () => {
  const b = emptyBreakdown(); b.otherMistakes = 8; b.inspectionKeys = ['1', '2', '3', '4', '5', '6'];
  b.calculationAttempts = [{ representation: 'magnitude-direction-v2', mission: 'IO_BALANCE', responses: {}, direction: 'negative', correct: false }];
  assert.equal(reflectionScore(b, 0), 69);
  b.otherMistakes = 7; assert.equal(reflectionScore(b, 1), 70);
  b.otherMistakes = 8; b.calculationAttempts = []; assert.equal(reflectionScore(b, 0), 71);
  b.otherMistakes = 100; assert.equal(reflectionScore(b, 0), 0);
  const { game } = fixture();
  const from = game.checkpoint(false), to = structuredClone(from);
  to.score.breakdown!.inspectionKeys.pop();
  assert.throws(() => measure(from, to), /accounting/);
});
