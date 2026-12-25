import test from 'node:test';
import assert from 'node:assert/strict';
import { comboGoals, comboProgress, comboStars, judgedRight } from '../combo';
import { PlayableCaseEngine } from '../core/PlayableCaseEngine';
import { getGameCase } from '../cases';
import type { GameEvent } from '../types';

const at = (mission: Parameters<PlayableCaseEngine['mission']['jumpTo']>[0], id = 'case-01') => {
  const app = new PlayableCaseEngine(getGameCase(id));
  app.mission.jumpTo(mission);
  const events: GameEvent[] = [];
  app.bus.subscribe(event => { events.push(event); });
  const right = (missed = new Set<string>()) => events.reduce((sum, event) => sum + judgedRight(event, app, missed), 0);
  return { app, events, right };
};

test('bonus stars come at the shown runs, one at a time', () => {
  assert.deepEqual([0, 7, 8, 17, 18, 27, 28, 80].map(comboStars), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual(comboProgress(0), { star: 1, left: 8, share: 0 });
  assert.deepEqual(comboProgress(13), { star: 2, left: 5, share: .5 });
  assert.equal(comboProgress(comboGoals[2]), undefined);
});

test('a card that is only placed is not judged, right or wrong', () => {
  const { app, events, right } = at('DIAGNOSIS');
  const decision = app.mission.current.decision!;
  app.mission.decisions = [];
  const slot = decision.slots![0];
  const wrong = decision.options.find(option => option.id !== slot.expected)!;
  app.chooseForSlot(slot.id, slot.expected!);
  app.chooseForSlot(slot.id, wrong.id);
  assert.ok(events.some(event => event.type === 'DECISION_SELECTED'));
  assert.equal(right(), 0);
});

test('a board judged right counts every piece, and once after a miss', () => {
  const { app, right } = at('DIAGNOSIS');
  const slots = app.mission.current.decision!.slots!;
  for (const slot of slots) app.chooseForSlot(slot.id, slot.expected!);
  app.confirmDecision();
  assert.equal(right(), slots.length);
  assert.equal(right(new Set(['DIAGNOSIS'])), 1);
});

test('a faultless round of either case reaches the third star', () => {
  for (const id of ['case-01', 'case-02']) {
    const config = getGameCase(id);
    // Boards that are recorded without a verdict add nothing.
    const judged = config.missions.filter(mission => mission.gradable !== false).reduce((sum, mission) => sum
      + (mission.kind === 'placement' ? config.ecg.targets.length : mission.kind === 'decision' ? mission.decision?.slots?.length ?? mission.activity?.items?.length ?? 1 : 0)
      + (mission.activity?.steps?.length ?? 0) + (mission.objectives?.length ?? 0), 0);
    assert.ok(judged >= comboGoals[2], `${id}: ${judged}`);
  }
});
