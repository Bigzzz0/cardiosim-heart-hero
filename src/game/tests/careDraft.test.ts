import test from 'node:test';
import assert from 'node:assert/strict';
import { getGameCase } from '../cases';
import { PlayableCaseEngine } from '../core/PlayableCaseEngine';

for (const [caseId, missionId] of [
  ['case-01', 'NURSING_INTERVENTION'],
  ['case-02', 'EMERGENCY_TREATMENT'],
] as const) {
  test(`${caseId}: a full ${missionId} draft only changes when a pocket is targeted`, () => {
    const game = new PlayableCaseEngine(getGameCase(caseId));
    assert(game.mission.jumpTo(missionId));
    const decision = game.mission.current.decision!;
    const slots = decision.slots!;
    const choices = decision.options.map(option => option.id);
    const score = structuredClone(game.score.data);
    let edits = 0;
    game.bus.subscribe(event => { if (event.type === 'DECISION_SELECTED') edits++; });

    for (const [index, slot] of slots.entries()) {
      assert(game.chooseAnswer(choices[index]), 'quick placement still fills open pockets');
      assert(game.mission.decisions.includes(`${slot.id}::${choices[index]}`));
    }
    const initialDraft = game.mission.decisions;
    assert.equal(game.chooseAnswer(choices[1]), false, 'quick placement cannot overwrite a full draft');
    assert.match(game.feedback.text, /เลือกช่องที่ต้องการแก้/);
    assert.equal(game.mission.decisions, initialDraft);
    assert.equal(edits, slots.length);

    const emergency = decision.presentation === 'monitor-response';
    if (emergency) {
      assert.equal(game.chooseAnswer(choices[1], slots[0].id), false, 'a card in another pocket cannot be duplicated');
      assert(game.removeDecisionSlot(slots[1].id));
    }
    assert(game.chooseAnswer(choices[1], slots[0].id), 'an explicit target may replace an available card');
    const newDraft = game.mission.decisions;
    assert(newDraft.includes(`${slots[0].id}::${choices[1]}`));
    assert.equal(newDraft.includes(`${slots[1].id}::${choices[1]}`), !emergency);
    assert(game.chooseForSlot(slots[0].id, choices[1]), 'the same card is an accepted no-op, even via direct drop');
    assert.equal(game.mission.decisions, newDraft, 'the board keeps its existing edit/Undo record');
    assert.equal(edits, slots.length + 1);
    assert.deepEqual(game.score.data, score);
    assert.equal(game.mission.decisionConfirmed, false);
  });
}
