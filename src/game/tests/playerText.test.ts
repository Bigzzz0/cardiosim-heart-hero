import assert from 'node:assert/strict';
import test from 'node:test';
import { decisionFeedback, numberedSlots, playerText, rejectedSlot, withPenalty } from '../playerText';
import { hintCost } from '../hintCost';
import { explanationText } from '../../course/answerText';
import { PlayableCaseEngine } from '../core/PlayableCaseEngine';
import { verticalSlice } from '../cases/verticalSlice';
import { case02 } from '../cases/case02';
import { PRETEST_QUESTIONS } from '../../data/preTestData';
import { POSTTEST_QUESTIONS } from '../../data/postTestData';

test('control names shown to players are Thai and match the screen', () => {
  assert.equal(playerText('เลือกแล้ว · กด Confirm เพื่อตรวจคำตอบ'), 'เลือกแล้ว · กดปุ่มยืนยันเพื่อตรวจคำตอบ');
  assert.equal(playerText('เลือกเครื่องมือจาก Toolbar ก่อนเริ่มตรวจ'), 'เลือกเครื่องมือจากถาดด้านล่างก่อนเริ่มตรวจ');
  for (const config of [verticalSlice, case02]) for (const mission of config.missions) {
    for (const text of [mission.description, mission.hint, mission.decision?.explanation ?? '', mission.activity?.explanation ?? ''])
      assert.doesNotMatch(playerText(text), /กด Confirm|Toolbar|วงสีฟ้า|ปุ่ม Hint/, mission.id);
  }
});

test('a rejected emergency answer is named by its visible order, not its hidden label', () => {
  const decision = verticalSlice.missions.find(mission => mission.id === 'EMERGENCY_TREATMENT')!.decision!;
  const slots = decision.slots!;
  assert.equal(numberedSlots(slots), true);
  const selections = slots.map((slot, i) => `${slot.id}::${slots[(i + 1) % slots.length].expected}`);
  const feedback = { kind: 'error', text: `ลองแก้ช่อง “${slots[0].label}” · ลองใหม่` };
  assert.equal(rejectedSlot(decision, selections, feedback), slots[0].id);
  assert.equal(decisionFeedback(feedback.text, decision), 'ลองแก้ “ลำดับที่ 1” · ลองใหม่');
  assert.equal(rejectedSlot(decision, selections, { kind: 'info', text: 'วางคำตอบแล้ว' }), undefined);
  const diagnosis = verticalSlice.missions.find(mission => mission.id === 'DIAGNOSIS')!.decision!;
  assert.equal(numberedSlots(diagnosis.slots), false);
});

test('the bar asks for confirmation only when the confirm button answers', () => {
  for (const config of [verticalSlice, case02]) {
    const engine = new PlayableCaseEngine(config);
    engine.mission.jumpTo('EMERGENCY_TREATMENT');
    const { decision, activity } = engine.mission.current;
    const asks = () => /ยืนยันเพื่อตรวจ/.test(playerText(engine.feedback.text));
    engine.hint();
    decision!.slots!.forEach((slot, i) => {
      engine.chooseForSlot(slot.id, slot.expected || decision!.options[i].id);
      assert.equal(asks(), engine.canContinue, `${config.id} after ${i + 1}`);
    });
    for (const field of activity?.fields ?? []) {
      assert.ok(engine.feedback.text.includes(field.label));
      engine.setResponse(field.id, field.options![0]);
    }
    assert.equal(engine.canContinue && asks(), true, config.id);
    engine.removeDecisionSlot(decision!.slots![0].id);
    assert.equal(asks(), false);
    assert.match(engine.feedback.text, /เหลืออีก 1 ช่อง/);
  }
});

test('a penalty is stated once', () => {
  assert.equal(withPenalty('ลองใหม่', -3), 'ลองใหม่ · −3 คะแนน');
  assert.equal(withPenalty('ตรวจไม่ได้ · -1', -1), 'ตรวจไม่ได้ · -1');
  assert.equal(withPenalty(playerText('-2 · รวมใหม่'), -2), '−2 · รวมใหม่');
  assert.equal(playerText('ตรวจไม่ได้ · -1'), 'ตรวจไม่ได้ · −1');
  assert.equal(withPenalty('ถูกต้อง', 0), 'ถูกต้อง');
});

test('the shown hint price is what the engine takes, on every step of both cases', () => {
  for (const config of [verticalSlice, case02]) for (const mission of config.missions) {
    const engine = new PlayableCaseEngine(config);
    engine.mission.jumpTo(mission.id);
    engine.hints.reset();
    const before = engine.score.total;
    const price = hintCost(engine);
    engine.hint();
    assert.equal(before - engine.score.total, price, `${config.id} ${mission.id}`);
    assert.equal(hintCost(engine), 0);
  }
});

test('every quiz explanation keeps its reasoning and drops the repeated key', () => {
  for (const question of [...PRETEST_QUESTIONS, ...POSTTEST_QUESTIONS]) {
    const text = explanationText(question.explanation ?? '');
    assert.ok(text.length > 20, `${question.id}`);
    assert.doesNotMatch(text, /^เฉลย/);
  }
});
