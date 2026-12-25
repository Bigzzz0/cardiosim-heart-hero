import test from 'node:test';
import assert from 'node:assert/strict';
import { verticalSlice } from '../cases/verticalSlice';
import { CaseEngine } from '../core/CaseEngine';
import { parseCheckpoint } from '../core/checkpoint';
import { letterPlugAngle, letterWire, tightLabels } from '../suppliedECGLayout';
import { distanceToPath, pathsCross } from './paths';
import { chestDisc, plugReach } from '../electrodeArt';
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

test('letter buttons connect to their landmarks without crossing wires or running over another electrode', () => {
  const { targets, layout: { image } } = verticalSlice.ecg;
  for (const [name, labels] of Object.entries({
    mobile: (id: string) => targets.find(t => t.id === id)!.mobileLabel, short: (id: string) => targets.find(t => t.id === id)!.shortLabel,
    tight: (id: string) => tightLabels[id],
  })) {
    const wires = targets.map(site => {
      const [a, c, b] = letterWire(site, labels(site.id));
      return { id: site.id, path: Array.from({ length: 25 }, (_, i) => {
        const t = i / 24, u = 1 - t;
        return { x: (u * u * a.x + 2 * u * t * c.x + t * t * b.x) * image.width, y: (u * u * a.y + 2 * u * t * c.y + t * t * b.y) * image.height };
      }) };
    });
    for (const [i, one] of wires.entries()) for (const two of wires.slice(i + 1))
      assert(!pathsCross(one.path, two.path), `${name}: ${one.id} crosses ${two.id}`);
    // V1, the arms and the legs have room around them; V2 to V6 touch each other on a small chest.
    for (const wire of wires) for (const site of targets.filter(t => ['V1', 'RA', 'LA', 'RL', 'LL'].includes(t.id) && t.id !== wire.id))
      assert(distanceToPath({ x: site.x - image.x, y: site.y - image.y }, wire.path) > 17, `${name}: ${wire.id} runs over ${site.id}`);
  }
});

test('placed electrodes stand apart, and every plug ends on its own wire', () => {
  const { targets, layout: { image } } = verticalSlice.ecg;
  // Everything is a share of the chest width, so this holds on every screen.
  for (const [i, one] of targets.entries()) for (const two of targets.slice(i + 1))
    assert(Math.hypot(one.x - two.x, one.y - two.y) > chestDisc * image.width * 1.08, `${one.id} touches ${two.id}`);
  for (const site of targets) for (const label of [site.mobileLabel, site.shortLabel, tightLabels[site.id]]) {
    const [a, c, b] = letterWire(site, label), angle = letterPlugAngle(site, label);
    const path = Array.from({ length: 201 }, (_, i) => {
      const t = i / 200, u = 1 - t;
      return { x: (u * u * a.x + 2 * u * t * c.x + t * t * b.x) * image.width, y: (u * u * a.y + 2 * u * t * c.y + t * t * b.y) * image.height };
    });
    const reach = plugReach * image.width;
    assert(distanceToPath({ x: path[0].x + Math.cos(angle) * reach, y: path[0].y + Math.sin(angle) * reach }, path) < .3, `${site.id} plug leaves its wire`);
  }
});
