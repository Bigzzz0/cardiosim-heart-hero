import test from 'node:test';
import assert from 'node:assert/strict';
import { finishedStage } from '../../course/stages';
import { getGameCase } from '../cases';
import { CaseEngine } from '../core/CaseEngine';

function throughFirstStage() {
  const game = new CaseEngine(getGameCase('case-01'));
  game.next(); game.selectTool('interview'); game.interact('head'); game.update(750);
  for (const n of [1, 3, 5, 6, 7]) game.askPatient('ask-' + n);
  game.next();
  game.selectTool('bp'); game.interact('chest');
  for (const [tool, target, duration] of [['stethoscope', 'chest', 1600], ['bp', 'arm', 1200], ['spo2', 'finger', 1000], ['palpate', 'leg', 1100]] as const) {
    game.selectTool(tool); game.interact(target); game.update(duration);
  }
  return game;
}

test('a finished stage reports its own percentage once the next stage begins', () => {
  const game = throughFirstStage();
  assert.equal(finishedStage(game.checkpoint()), null, 'the second mission of a stage is still the same stage');
  const seen: (number | undefined)[] = [];
  game.bus.subscribe(event => { if (event.type === 'MISSION_CHANGED') seen.push(finishedStage(game.checkpoint())?.score); });
  assert.equal(game.next(), true);
  assert.equal(game.mission.current.id, 'DIAGNOSIS');
  assert.deepEqual(seen, [99], 'one wrong inspection costs one point');
  assert.equal(finishedStage(game.checkpoint())?.stage, 1);
});

test('saves without a stage record never invent a percentage', () => {
  const game = throughFirstStage(); game.next();
  assert.equal(finishedStage({ ...game.checkpoint(), stageStarts: undefined }), null);
  assert.equal(finishedStage(new CaseEngine(getGameCase('case-01')).checkpoint()), null);
});
