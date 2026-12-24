import test from 'node:test';
import assert from 'node:assert/strict';
import { verticalSlice } from '../cases/verticalSlice';
import { CaseEngine } from '../core/CaseEngine';
import { parseCheckpoint } from '../core/checkpoint';
import { CHEST_LEADS, LIMB_LEADS } from '../systems/ECGSystem';

const placements = (ids: string[]) => Object.fromEntries(ids.map(id => [id, id]));
const sixLeadSave = (mission: 'ECG_PLACEMENT' | 'ECG_INTERPRETATION', confirmed: boolean) => {
  const game = new CaseEngine(verticalSlice);
  game.mission.jumpTo(mission);
  return { ...game.checkpoint(), leads: [...CHEST_LEADS], leadPlacements: placements(CHEST_LEADS),
    ecgPreparation: { version: 1, completed: ['cotton', 'alcohol', 'gel'] },
    ecgConfirmed: confirmed, ecgValidated: confirmed ? [...CHEST_LEADS] : [] };
};
const restore = (save: unknown) => {
  const parsed = parseCheckpoint(JSON.stringify(save), verticalSlice);
  assert(parsed, 'older save must still open');
  const game = new CaseEngine(verticalSlice);
  game.restore(parsed);
  return game;
};

test('saves with a finished six-lead board stay finished after limb leads were added', () => {
  for (const mission of ['ECG_PLACEMENT', 'ECG_INTERPRETATION'] as const) {
    const game = restore(sixLeadSave(mission, true));
    assert.equal(game.ecg.confirmed, true);
    assert.deepEqual(game.ecg.placements, placements([...CHEST_LEADS, ...LIMB_LEADS]));
  }
});

test('an unconfirmed six-lead draft keeps its leads and still asks for the limb leads', () => {
  const game = restore(sixLeadSave('ECG_PLACEMENT', false));
  assert.equal(game.ecg.placed.size, 6);
  assert.equal(game.confirmECG(), false);
  for (const id of LIMB_LEADS) assert.equal(game.placeLead(id, game.ecg.targets.find(t => t.id === id)!), true);
  assert.equal(game.confirmECG(), true);
});

test('letter buttons connect to their landmarks without crossing wires', () => {
  const { targets, layout: { image } } = verticalSlice.ecg;
  for (const key of ['mobileLabel', 'shortLabel'] as const) {
  const wires = targets.map(t => ({ id: t.id, a: { x: (t.x - image.x) / image.width, y: (t.y - image.y) / image.height }, b: t[key] }));
  type P = { x: number; y: number };
  const side = (p: P, q: P, r: P) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  for (const [i, one] of wires.entries()) for (const two of wires.slice(i + 1)) {
    assert(!(side(one.a, one.b, two.a) !== side(one.a, one.b, two.b) && side(two.a, two.b, one.a) !== side(two.a, two.b, one.b)),
      `${key}: ${one.id} crosses ${two.id}`);
  }
  }
});
