import assert from 'node:assert/strict';
import test from 'node:test';
import { verticalSlice } from '../cases/verticalSlice';
import { case02 } from '../cases/case02';
import { PlayableCaseEngine } from '../core/PlayableCaseEngine';
import { observeCommittedAttempts, type CommittedAttempt } from '../core/committedAttempts';
import type { GameCase, MissionState } from '../types';

function observe(stage: MissionState, config: GameCase = verticalSlice) {
  const game = new PlayableCaseEngine(config);
  assert(game.mission.jumpTo(stage));
  const events: CommittedAttempt[] = [];
  const ids = { roundId: crypto.randomUUID(), attemptId: crypto.randomUUID() };
  const stop = observeCommittedAttempts(game, () => ids, event => events.push(event));
  return { game, events, ids, stop };
}

test('bedside: only committed targets, not hover, outside, cancellation, duplicates, or restore', () => {
  const { game, events, ids, stop } = observe('ASSESSMENT');
  const head = game.config.hotspots.find(t => t.id === 'head')!;
  game.beginToolDrag('stethoscope');
  game.previewAt(head);
  game.cancelToolDrag();
  game.beginToolDrag('stethoscope');
  game.endToolDrag(null);
  game.beginToolDrag('stethoscope');
  game.endToolDrag({x: -100, y: -100});
  assert.equal(events.length, 0);
  for (let i = 0; i < 2; i++) {
    game.beginToolDrag('stethoscope');
    game.endToolDrag(head);
  }
  game.selectTool('stethoscope'); game.interact('chest');
  assert.equal(events.length, 2, 'success waits for interaction completion');
  game.update(1000);
  game.selectTool('stethoscope'); game.interact('chest');
  game.restore(game.checkpoint());
  assert.deepEqual(events.map(e => [e.kind, e.itemId, e.targetId]), [
    ['wrong_target', 'stethoscope', 'head'], ['wrong_target', 'stethoscope', 'head'],
    ['step_success', 'stethoscope', 'chest'],
  ]);
  assert.deepEqual(events.map(e => e.reason), ['wrong_target', 'wrong_target', undefined]);
  assert.equal(game.score.data.mistakeCount, 2);
  assert.equal(new Set(events.map(e => e.eventId)).size, 3);
  for (const event of events) {
    assert.equal(event.stageId, 'ASSESSMENT');
    assert.equal(event.caseId, 'case-01');
    assert.equal(event.roundId, ids.roundId);
    assert.equal(event.attemptId, ids.attemptId);
    assert.match(event.eventId, /^[0-9a-f-]{36}$/i);
    assert(event.atMs > 1_000_000_000_000 && event.atMs <= Date.now());
    assert.deepEqual(Object.keys(event).sort(),
      ['atMs','attemptId','caseId','eventId','itemId','kind', ...(event.reason ? ['reason'] : []), 'roundId','stageId','targetId']);
  }
  stop();
  game.askPatient('ask-1');
  game.selectTool('bp'); game.interact('head');
  assert.equal(events.length, 3);
});

test('interview, ABC and practice: distinguish case-specific rejections from accepted and ungraded actions', () => {
  const { game, events } = observe('PATIENT_INFORMATION', case02);
  game.selectTool('interview'); game.interact('head'); game.update(1000);
  game.askPatient('ask-3'); game.askPatient('ask-3'); game.askPatient('ask-2');
  assert.deepEqual(events.map(e => [e.caseId, e.itemId, e.kind]), [
    ['case-02', 'interview', 'step_success'], ['case-02', 'ask-3', 'wrong_confirmation'],
    ['case-02', 'ask-2', 'step_success'],
  ]);
  game.mission.jumpTo('ABC_ASSESSMENT');
  game.selectTool('hand'); game.interact('chest');
  assert.equal(events[3]?.reason, 'out_of_order');
  game.mission.jumpTo('EMERGENCY_TREATMENT');
  const decision = game.mission.current.decision!;
  for (const [i, slot] of decision.slots!.entries()) game.chooseForSlot(slot.id, decision.options[i].id);
  assert(game.confirmDecision());
  assert.equal(events.length, 4, 'ungraded practice is neither a clinical success nor a mistake');
});

test('ABC: both cases distinguish wrong order from wrong tool and wrong spot without changing scores', () => {
  for (const config of [verticalSlice, case02]) {
    const { game, events } = observe('ABC_ASSESSMENT', config);
    game.selectTool('stethoscope'); game.interact('chest');
    game.selectTool('hand'); game.interact('arm'); game.interact('chest');
    assert.deepEqual(events.map(e => [e.kind, e.itemId, e.targetId, e.reason]), [
      ['wrong_target', 'stethoscope', 'chest', 'wrong_tool'],
      ['wrong_target', 'hand', 'arm', 'wrong_target'],
      ['wrong_target', 'hand', 'chest', 'out_of_order'],
    ]);
    assert.equal(game.score.data.mistakeCount, 3);
    assert.equal(game.score.data.attempts, 3);
    game.interact('head'); game.update(1000);
    game.selectTool('hand'); game.interact('chest'); game.update(1000);
    game.selectTool('hand'); game.interact('head'); // Already recorded, not another failure.
    assert.deepEqual(events.slice(3).map(e => [e.kind, e.targetId, e.reason]), [
      ['step_success', 'head', undefined], ['step_success', 'chest', undefined],
    ]);
    assert.equal(game.score.data.mistakeCount, 3);
    assert.equal(game.score.data.attempts, 5);
    assert.equal(new Set(events.map(e => e.eventId)).size, 5);
  }
});

test('I/O: drafts are editable, a rejected board is one event with the submitted points, not raw answers', () => {
  const { game, events } = observe('IO_BALANCE');
  game.placeActivityItem('iv-intake', 'output');
  game.placeActivityItem('oral-intake', 'intake');
  game.placeActivityItem('urine-output', 'output');
  game.choose('positive');
  assert(!game.confirmDecision());
  assert.equal(events.length, 0, 'incomplete does not count');
  game.setResponse('intake-total', '1100');
  game.setResponse('output-total', '3000');
  game.setResponse('balance-total', 'private-text');
  game.setResponse('care', '1247');
  assert(!game.confirmDecision());
  assert.deepEqual(events.map(e => [e.kind, e.itemId, e.targetId]), [
    ['wrong_confirmation', 'iv-intake:positive', 'output:decision'],
  ]);
  assert(!JSON.stringify(events).includes('private-text'));
  game.placeActivityItem('iv-intake', 'intake'); game.choose('negative');
  assert(game.confirmDecision()); assert(!game.confirmDecision());
  assert.equal(events.length, 2);
  assert.equal(events[1].kind, 'step_success');
});

test('rejected ECG preserves actual swapped slots through resume even after engine clears both', () => {
  const { game, events } = observe('ECG_PLACEMENT');
  for (const step of ['cotton', 'alcohol', 'gel'] as const) { game.selectECGPreparation(step); game.completeECGPreparation(); }
  const leads = game.ecg.targets;
  game.placeLead('V1', {x: -1, y: -1});
  for (const [i, lead] of leads.entries()) game.placeLead(lead.id, leads[i < 2 ? 1-i : i]);
  const saved = game.checkpoint();
  game.removeLead(leads[0].id);
  game.restore(saved);
  assert.equal(events.length, 0);
  assert(!game.confirmECG());
  assert.equal(events.length, 1);
  assert.equal(events[0].itemId, 'V1:V2');
  assert.equal(events[0].targetId, 'V2:V1');
  assert.equal(game.score.data.mistakeCount, 1);
  for (const lead of leads.slice(0, 2)) game.placeLead(lead.id, lead);
  assert(game.confirmECG());
  assert.equal(events[1].kind, 'step_success');
});

test('diagnosis and care cards: drafts and category guards do not count, rejected slots do', () => {
  for (const stage of ['DIAGNOSIS', 'NURSING_INTERVENTION', 'EMERGENCY_TREATMENT'] as const) {
    const { game, events } = observe(stage);
    const slots = game.mission.current.decision!.slots!;
    for (const slot of slots) game.chooseForSlot(slot.id, slot.expected);
    if (stage === 'DIAGNOSIS') assert(!game.chooseForSlot(slots[0].id, slots[1].expected));
    if (stage === 'EMERGENCY_TREATMENT') game.setResponse('emergency-medication',
      game.mission.current.activity!.expectedResponses!['emergency-medication']);
    const wrong = stage === 'EMERGENCY_TREATMENT'
      ? game.mission.current.decision!.options.find(o => !slots.some(s => s.expected === o.id))!.id
      : slots[2].expected;
    game.chooseForSlot(slots[0].id, wrong);
    assert.equal(events.length, 0);
    assert(!game.confirmDecision());
    assert.deepEqual(events.map(e => [e.itemId, e.targetId]), [[wrong, slots[0].id]]);
    game.chooseForSlot(slots[0].id, slots[0].expected);
    assert(game.confirmDecision());
    assert.equal(events[1]?.kind, 'step_success');
  }
});

test('medication steps and case fields are IDs only; text, re-edits and hints are not captured', () => {
  const { game, events } = observe('MEDICATION');
  game.completeActivityStep('step_label_check');
  game.completeActivityStep('step_order_check');
  assert.deepEqual(events.map(e => [e.itemId,e.targetId]), [
    ['step_label_check', 'sequence'], ['order:allergy','step_order_check:step_order_check'],
  ]);
  const { game: rhythm, events: submitted } = observe('ECG_INTERPRETATION');
  const field = rhythm.mission.current.activity!.fields![0];
  rhythm.hint();
  rhythm.setResponse(field.id, field.options?.find(value =>
    value !== rhythm.mission.current.activity!.expectedResponses![field.id]) ?? 'private-response');
  assert(!rhythm.confirmActivity());
  assert.deepEqual(submitted.map(e => [e.itemId, e.targetId]), [['rhythm-answer','field']]);
  assert(!JSON.stringify(submitted).includes(rhythm.responses[field.id]));
});

test('legacy standalone IDs stay local-safe and stable; failed telemetry never affects a game', () => {
  const game = new PlayableCaseEngine(verticalSlice);
  const events: CommittedAttempt[] = [];
  observeCommittedAttempts(game, () => ({roundId:'not-an-id@example.invalid'}), event => events.push(event));
  observeCommittedAttempts(game, () => ({}), () => { throw new Error('storage unavailable'); });
  game.next(); game.selectTool('interview');
  game.interact('chest'); game.interact('chest');
  assert.equal(events[0].roundId, events[1].roundId);
  assert.equal(events[0].roundId, events[0].attemptId);
  assert(!JSON.stringify(events).includes('example.invalid'));
  assert.equal(game.score.data.mistakeCount, 2);
});
