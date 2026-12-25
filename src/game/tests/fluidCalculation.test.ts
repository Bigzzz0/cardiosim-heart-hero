import assert from 'node:assert/strict';
import test from 'node:test';
import { CaseEngine } from '../core/CaseEngine';
import { getGameCase } from '../cases';
import { parseCheckpoint } from '../core/checkpoint';

function io(id: string) {
  const game = new CaseEngine(getGameCase(id)); game.mission.jumpTo('IO_BALANCE');
  const activity = game.mission.current.activity!;
  for (const [key, value] of Object.entries(activity.calculation!.expectedResponses)) game.setResponse(key, value);
  game.choose(activity.calculation!.direction);
  return game;
}

for (const id of ['case-01', 'case-02']) {
  for (const wrong of ['direction', 'multiple', 'magnitude', 'correct']) test(id + ': calculation ' + wrong, () => {
    const game = io(id), activity = game.mission.current.activity!;
    if (wrong === 'direction' || wrong === 'multiple') game.choose(activity.calculation!.direction === 'positive' ? 'negative' : 'positive');
    if (wrong === 'magnitude' || wrong === 'multiple') game.setResponse('balance-total', '-700');
    if (wrong === 'multiple') { game.setResponse('intake-total', '1'); game.setResponse('output-total', '2'); }
    const raw = { ...game.responses }, direction = game.mission.decisions[0];
    assert.equal(game.submitCalculation(), true, 'calculation is independent of sorting/care readiness');
    assert.equal(game.score.total, wrong === 'correct' ? 100 : 98);
    assert.equal(game.calculationAttempt?.correct, wrong === 'correct');
    assert.equal(game.submitCalculation(), false);
    game.setResponse('balance-total', activity.calculation!.expectedResponses['balance-total']);
    game.choose(activity.calculation!.direction);
    assert.deepEqual(game.responses, raw, 'reveal never replaces the original answer');
    assert.equal(game.mission.decisions[0], direction);
    const checkpoint = parseCheckpoint(JSON.stringify(game.checkpoint()), game.config)!;
    const resumed = new CaseEngine(game.config); resumed.restore(checkpoint);
    assert.deepEqual(resumed.calculationAttempt?.responses, raw);
    assert.equal(resumed.submitCalculation(), false);
    assert.equal(resumed.score.total, game.score.total);
    for (const item of activity.items!) resumed.placeActivityItem(item.id, item.zoneId);
    resumed.setResponse('care', '1234');
    assert.equal(resumed.confirmDecision(), false, 'calculation acceptance cannot bypass wrong care');
    assert.equal(resumed.score.total, (wrong === 'correct' ? 100 : 98) - 3);
    resumed.setResponse('care', activity.careKey!);
    assert.equal(resumed.confirmDecision(), true);
    assert.equal(resumed.score.total, (wrong === 'correct' ? 100 : 98) - 3, 'reconfirmation cannot refund the charge');
    resumed.next();
    assert.deepEqual(resumed.score.data.breakdown!.calculationAttempts[0].responses, raw);
    assert.equal(new CaseEngine(game.config).score.data.breakdown!.calculationAttempts.length, 0);
  });
  test(id + ': incomplete calculation costs zero and a wrong sort remains -3', () => {
    const game = io(id), activity = game.mission.current.activity!;
    game.setResponse('balance-total', '');
    assert.equal(game.submitCalculation(), false); assert.equal(game.score.data.attempts, 0);
    game.setResponse('balance-total', activity.calculation!.expectedResponses['balance-total']);
    assert.equal(game.submitCalculation(), true);
    for (const item of activity.items!) game.placeActivityItem(item.id, item.zoneId === 'intake' ? 'output' : 'intake');
    game.setResponse('care', activity.careKey!);
    assert.equal(game.confirmDecision(), false); assert.equal(game.score.total, 97);
  });
}

test('legacy signed Case 1 answer remains unchanged and uses the previous grading formula', () => {
  const game = io('case-01'), checkpoint = game.checkpoint();
  delete checkpoint.score.scorePolicy; delete checkpoint.score.breakdown;
  checkpoint.responses['balance-total'] = '-1900';
  game.restore(parseCheckpoint(JSON.stringify(checkpoint), game.config)!);
  assert.equal(game.usesReflectionCalculation, false);
  for (const item of game.mission.current.activity!.items!) game.placeActivityItem(item.id, item.zoneId);
  game.setResponse('care', '1247');
  assert.equal(game.confirmDecision(), true); game.next();
  assert.equal(game.score.total, 100);
  assert.ok(game.practiceAnswers.some(a => a.includes('-1900')));
  assert.equal(game.score.data.breakdown, undefined);
});

test('localized complete measurements retain their submitted text through restore', () => {
  const game = io('case-01');
  game.setResponse('intake-total', '๑,๑๐๐ mL');
  game.setResponse('output-total', '3,000');
  game.setResponse('balance-total', '๑๙๐๐');
  assert.equal(game.submitCalculation(), true);
  assert.equal(game.score.total, 100);
  const saved = parseCheckpoint(JSON.stringify(game.checkpoint()), game.config)!;
  assert.ok(saved); game.restore(saved);
  assert.equal(game.calculationAttempt?.responses['intake-total'], '๑,๑๐๐ mL');
  for (const corrupt of [
    { ...saved.score.breakdown!.calculationAttempts[0], correct: false },
    { ...saved.score.breakdown!.calculationAttempts[0], responses: {} },
    { ...saved.score.breakdown!.calculationAttempts[0], representation: 'signed-v1' },
  ]) {
    const bad = structuredClone(saved);
    Object.assign(bad.score.breakdown!.calculationAttempts[0], corrupt);
    assert.equal(parseCheckpoint(JSON.stringify(bad), game.config), null);
    assert.throws(() => game.restore(bad), /accounting/);
  }
});
