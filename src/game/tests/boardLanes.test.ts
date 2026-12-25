import test from 'node:test';
import assert from 'node:assert/strict';
import { getGameCase } from '../cases';
import { boardLanes, cardsFor, waitingSlot } from '../components/boardLanes';

const decisionOf = (caseId: string, mission: string) => getGameCase(caseId).missions.find(item => item.id === mission)!.decision!;

for (const caseId of ['case-01', 'case-02']) {
  test(`${caseId}: a problem shares its lane with its evidence, and a care slot has its own`, () => {
    const lanes = boardLanes(decisionOf(caseId, 'DIAGNOSIS').slots!);
    assert.deepEqual(lanes.map(lane => [lane.number, ...lane.slots.map(slot => slot.id)]),
      [1, 2, 3, 4].map(n => [n, `diagnosis-${n}`, `evidence-${n}`]));
    const care = decisionOf(caseId, 'NURSING_INTERVENTION').slots!;
    assert.deepEqual(boardLanes(care).map(lane => lane.slots), care.map(slot => [slot]));
  });

  test(`${caseId}: the tray offers every unused card of the slot's kind, right or wrong`, () => {
    const { slots, options } = decisionOf(caseId, 'DIAGNOSIS');
    assert.equal(cardsFor('diagnosis-1', options, []).length, 4);
    assert.equal(cardsFor('evidence-3', options, []).length, 6);
    assert.equal(cardsFor('evidence-3', options, ['evidence-1::evidence-gas']).length, 5);
    assert.deepEqual(cardsFor('evidence-1', options, ['evidence-1::evidence-gas']), ['evidence-gas'], 'a filled slot shows its own card');
    assert.equal(cardsFor('diagnosis-4', options, options.filter(option => option.id.startsWith('diagnosis-')).map((option, i) => `x-${i}::${option.id}`)).length, 4, 'with none left over, all of them');

    assert.equal(waitingSlot(slots!, [], null), 'diagnosis-1');
    assert.equal(waitingSlot(slots!, ['diagnosis-1::diagnosis-gas'], null), 'evidence-1');
    assert.equal(waitingSlot(slots!, [], 'evidence-3'), 'evidence-3', 'a tapped slot comes first');
    assert.equal(waitingSlot(slots!, slots!.map(slot => `${slot.id}::x`), null), null);
  });
}
