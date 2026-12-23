import assert from 'node:assert/strict';
import test from 'node:test';
import { getGameCase } from '../cases';
import { CaseEngine } from '../core/CaseEngine';
import { parseCheckpoint } from '../core/checkpoint';
import { ECG_PREPARATION_STEPS } from '../types';

for (const id of ['case-01', 'case-02']) {
  test(id + ': selection is not completion; ordering gates placement without charging', () => {
    const game = new CaseEngine(getGameCase(id)); game.mission.jumpTo('ECG_PLACEMENT');
    const score = structuredClone(game.score.data);
    const target = game.ecg.targets[0];
    assert.equal(game.placeLead(target.id, target), false);
    assert.equal(game.confirmECG(), false);
    assert.equal(game.selectECGPreparation('gel'), false);
    assert.match(game.feedback.text, /สำลี/);
    assert.equal(game.completeECGPreparation(), false);
    for (const [i, step] of ECG_PREPARATION_STEPS.entries()) {
      assert.equal(game.selectECGPreparation(step), true);
      assert.equal(game.ecg.preparation.completed.length, i);
      assert.equal(game.placeLead(target.id, target), false);
      if (i === 0) {
        assert.equal(game.selectECGPreparation('alcohol'), false);
        assert.equal(game.ecg.preparationSelection, 'cotton');
      }
      assert.equal(game.completeECGPreparation(), true);
      assert.equal(game.completeECGPreparation(), false);
      assert.equal(game.ecg.preparation.completed.length, i + 1);
      assert.deepEqual(game.score.data, score);
    }
    assert.equal(game.ecg.preparationReady, true);
    assert.equal(game.placeLead(target.id, target), true);
    assert.equal(game.ecg.placements[target.id], target.id);
    assert.deepEqual(game.score.data, score);
  });

  test(id + ': refresh after each completed step preserves only actual progress and score ledger', () => {
    const game = new CaseEngine(getGameCase(id)); game.mission.jumpTo('ECG_PLACEMENT');
    game.score.inspection('ASSESSMENT', 'bp', 'head');
    game.score.calculation({ representation: 'magnitude-direction-v2', mission: 'IO_BALANCE',
      responses: { 'intake-total': '1', 'output-total': '1', 'balance-total': '1' }, direction: 'negative', correct: false });
    const score = structuredClone(game.score.data);
    for (const [i, step] of ECG_PREPARATION_STEPS.entries()) {
      game.selectECGPreparation(step);
      const selected = game.checkpoint();
      const waiting = new CaseEngine(game.config); waiting.restore(parseCheckpoint(JSON.stringify(selected), game.config)!);
      assert.equal(waiting.ecg.preparation.completed.length, i, 'tool pickup is not stored as completion');
      assert.equal(waiting.ecg.preparationSelection, null);
      game.completeECGPreparation();
      const saved = game.checkpoint();
      const decoded = parseCheckpoint(JSON.stringify(saved), game.config)!;
      const resumed = new CaseEngine(game.config); resumed.restore(decoded);
      assert.deepEqual(resumed.ecg.preparation.completed, ECG_PREPARATION_STEPS.slice(0, i + 1));
      assert.deepEqual(resumed.score.data, score);
      saved.ecgPreparation!.completed.length = 0;
      assert.equal(game.ecg.preparation.completed.length, i + 1);
      decoded.ecgPreparation!.completed.length = 0;
      assert.equal(resumed.ecg.preparation.completed.length, i + 1);
    }
    assert.deepEqual(new CaseEngine(game.config).ecg.preparation.completed, []);
  });

  test(id + ': legacy active drafts require preparation while confirmed work remains complete', () => {
    const game = new CaseEngine(getGameCase(id)); game.mission.jumpTo('ECG_PLACEMENT');
    const old = game.checkpoint(); delete old.ecgPreparation;
    old.leads = ['V1', 'V2']; old.leadPlacements = { V1: 'V1', V2: 'V3' }; old.ecgValidated = ['V1'];
    const decoded = parseCheckpoint(JSON.stringify(old), game.config)!; assert.ok(decoded);
    game.restore(decoded);
    assert.equal(game.ecg.preparationReady, false);
    assert.deepEqual(game.ecg.placements, old.leadPlacements);
    assert.ok(game.ecg.validated.has('V1'), 'previously validated work is not lost');
    assert.equal(game.placeLead('V2', game.ecg.targets[1]), false);
    const complete = structuredClone(old);
    complete.leads = game.ecg.targets.map(t => t.id);
    complete.leadPlacements = Object.fromEntries(complete.leads.map(id => [id, id])); complete.ecgConfirmed = true;
    game.restore(parseCheckpoint(JSON.stringify(complete), game.config)!);
    assert.equal(game.ecg.preparationReady, true); assert.equal(game.ecg.confirmed, true);
    assert.equal(game.canContinue, true);
    delete complete.ecgConfirmed; delete complete.leadPlacements; delete complete.ecgValidated;
    game.restore(parseCheckpoint(JSON.stringify(complete), game.config)!);
    assert.equal(game.ecg.confirmed, false, 'old active drafts without confirmation evidence restart conservatively');
    assert.equal(game.ecg.placed.size, 0);
    const later = structuredClone(old); later.mission = 'ECG_INTERPRETATION'; later.leads = []; later.leadPlacements = {}; later.ecgValidated = [];
    game.restore(parseCheckpoint(JSON.stringify(later), game.config)!);
    assert.equal(game.ecg.preparationReady, true, 'legacy completed mission is not reopened or regraded');
  });
}

test('invalid new preparation is rejected rather than becoming ready or a fresh empty state', () => {
  const game = new CaseEngine(getGameCase('case-01')); game.mission.jumpTo('ECG_PLACEMENT');
  const saved = game.checkpoint();
  for (const value of [null, { version: 2, completed: [] }, { version: 1, completed: ['gel'] },
    { version: 1, completed: ['cotton', 'cotton'] }, { version: 1, completed: ['cotton', 'alcohol', 'gel', 'gel'] }]) {
    const bad = { ...saved, ecgPreparation: value };
    assert.equal(parseCheckpoint(JSON.stringify(bad), game.config), null);
    assert.throws(() => game.restore(bad as unknown as typeof saved), /ECG preparation/);
  }
  const bad = structuredClone(saved); bad.ecgConfirmed = true;
  bad.leads = game.ecg.targets.map(t => t.id); bad.leadPlacements = Object.fromEntries(bad.leads.map(id => [id, id]));
  assert.equal(parseCheckpoint(JSON.stringify(bad), game.config), null);
  assert.throws(() => game.restore(bad), /ECG preparation/);
  assert.deepEqual(game.ecg.preparation.completed, []);
});
