import test from 'node:test';
import assert from 'node:assert/strict';
import { getGameCase } from '../cases';
import { PlayableCaseEngine } from '../core/PlayableCaseEngine';
import { changedPocket } from '../components/draftChange';

for (const id of ['case-01', 'case-02']) test(`${id}: emergency click/slot placement refuses duplicate, supports correction and repairs stale drafts`, () => {
  const config = getGameCase(id);
  const mission = config.missions.find(m => m.decision?.presentation === 'monitor-response')!;
  assert.ok(mission);
  const game = new PlayableCaseEngine(config);
  game.mission.jumpTo(mission.id);
  const [a,b] = mission.decision!.slots!;
  const [card, different] = mission.decision!.options;
  const before = structuredClone(game.score.data);
  assert.equal(game.chooseAnswer(card.id), true);
  assert.equal(game.chooseAnswer(card.id), false, 'click/keyboard first-open path');
  assert.equal(game.chooseForSlot(b.id, card.id), false, 'drag to explicit slot path');
  assert.match(game.feedback.text, /ช่องเดิม/);
  assert.equal(game.chooseForSlot(a.id, card.id), true, 'same pocket remains a no-op');
  assert.equal(game.chooseForSlot(b.id, different.id), true);
  const oldDraft = game.mission.decisions;
  assert.equal(game.removeDecisionSlot(a.id), true);
  const undo = changedPocket(oldDraft, game.mission.decisions)!;
  assert.ok(game.chooseAnswer(undo.previous!, undo.id), 'Undo uses the same guarded explicit-slot path');
  assert.equal(game.removeDecisionSlot(a.id), true);
  assert.equal(game.chooseForSlot(b.id, card.id), true, 'correction can replace another card after removal');
  assert.deepEqual(game.score.data, before, 'draft edits never grade');
  const checkpoint = game.checkpoint();
  const restored = new PlayableCaseEngine(config);
  restored.restore({ ...checkpoint, decisions: [`${a.id}::${card.id}`, `${b.id}::${card.id}`], decisionConfirmed: true });
  assert.deepEqual(restored.mission.decisions, [`${a.id}::${card.id}`]);
  assert.equal(restored.mission.decisionConfirmed, false);
  assert.deepEqual(restored.score.data, before);
  for (const slot of mission.decision!.slots!) restored.removeDecisionSlot(slot.id);
  for (const [index, slot] of mission.decision!.slots!.entries())
    assert.ok(restored.chooseForSlot(slot.id, slot.expected || mission.decision!.options[index].id));
  for (const [field, value] of Object.entries(mission.activity?.expectedResponses ?? {})) restored.setResponse(field, value);
  for (const field of mission.activity?.fields ?? []) if (!restored.responses[field.id])
    restored.setResponse(field.id, field.options?.[0] ?? 'synthetic');
  assert.ok(restored.confirmDecision(), 'unchanged grading accepts corrected order');
});
