import test from 'node:test';
import assert from 'node:assert/strict';
import { getGameCase } from '../cases';
import { PlayableCaseEngine } from '../core/PlayableCaseEngine';

for (const id of ['case-01', 'case-02']) {
  test(`${id}: diagnosis slot categories reject cross-type placement without grading`, () => {
    const game = new PlayableCaseEngine(getGameCase(id));
    game.mission.jumpTo('DIAGNOSIS');
    const scoreBefore = structuredClone(game.score.data);
    assert(game.chooseAnswer('evidence-output'), 'quick placement finds a free evidence pocket');
    assert(game.chooseAnswer('diagnosis-output'), 'quick placement finds a free diagnosis pocket');
    assert.deepEqual(game.mission.decisions, ['evidence-1::evidence-output', 'diagnosis-1::diagnosis-output']);
    assert.equal(game.chooseForSlot('diagnosis-1', 'evidence-fluid'), false);
    assert.equal(game.feedback.text, 'ช่องนี้รับเฉพาะการ์ดข้อวินิจฉัย');
    assert.equal(game.chooseAnswer('diagnosis-fluid', 'evidence-1'), false);
    assert.equal(game.feedback.text, 'ช่องนี้รับเฉพาะการ์ดข้อมูลสนับสนุน');
    assert.deepEqual(game.mission.decisions, ['evidence-1::evidence-output', 'diagnosis-1::diagnosis-output']);
    assert.deepEqual(game.score.data, scoreBefore);

    const checkpoint = game.checkpoint();
    const restored = new PlayableCaseEngine(getGameCase(id));
    restored.restore({ ...checkpoint, decisions: ['diagnosis-2::evidence-gas', ...checkpoint.decisions] });
    assert.deepEqual(restored.mission.decisions, checkpoint.decisions);
    assert.equal(restored.mission.decisionConfirmed, false);
    assert(restored.chooseAnswer('diagnosis-gas'));
    assert(restored.mission.decisions.includes('diagnosis-2::diagnosis-gas'));

    const slots = game.mission.current.decision!.slots!;
    for (const { id, expected } of slots) assert(game.chooseForSlot(id, expected));
    assert.equal(game.chooseAnswer('evidence-fluid'), false, 'quick placement cannot overwrite a full pocket');
    assert.deepEqual(game.score.data, scoreBefore);
    assert(game.chooseForSlot('evidence-1', 'evidence-abdominal'), 'valid category does not reveal correctness');
    assert.equal(game.confirmDecision(), false, 'grading still rejects the wrong evidence on confirm');
    assert(game.chooseForSlot('evidence-1', 'evidence-output'));
    assert(game.confirmDecision());
    assert(game.next());
    assert.equal(game.mission.current.id, 'NURSING_INTERVENTION');
    assert(game.chooseAnswer('care-oxygen'), 'nursing retains its unrestricted first-open behavior');
    assert.equal(game.mission.decisions[0], `${game.mission.current.decision!.slots![0].id}::care-oxygen`);
  });
}
