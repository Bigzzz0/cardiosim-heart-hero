import assert from 'node:assert/strict';
import test from 'node:test';
import { CaseEngine } from '../core/CaseEngine';
import { getGameCase } from '../cases';
import { parseCheckpoint } from '../core/checkpoint';

for (const id of ['case-01', 'case-02']) {
  test(id + ': unique mission/tool/target, repeat telemetry, cap and actual feedback', () => {
    const game = new CaseEngine(getGameCase(id)); game.next();
    game.selectTool('bp'); game.interact('head');
    assert.equal(game.score.total, 99);
    assert.match(game.feedback.text, /-1/);
    game.interact('head');
    assert.equal(game.score.total, 99);
    assert.doesNotMatch(game.feedback.text, /-1/);
    assert.equal(game.score.data.mistakeCount, 2);
    for (const tool of ['bp', 'spo2', 'stethoscope']) for (const target of ['head', 'chest']) {
      game.selectTool(null); game.selectTool(tool); game.interact(target);
    }
    assert.equal(game.score.total, 95);
    assert.equal(game.score.data.breakdown!.inspectionKeys.length, 6);
    const raw = game.score.data.mistakeCount;
    game.selectTool('interview'); game.interact('chest');
    assert.equal(game.score.total, 95);
    assert.equal(game.score.data.mistakeCount, raw + 1);
    assert.doesNotMatch(game.feedback.text, /-1/);
    const other = new CaseEngine(getGameCase(id)); other.next();
    other.selectTool('bp'); other.interact('head');
    other.mission.jumpTo('ABC_ASSESSMENT'); other.interact('head');
    assert.equal(other.score.total, 98, 'same pair in a different mission is distinct');
  });

  test(id + ': no-tool, outside, cancellation and UI do not charge; refresh preserves ledger', () => {
    const game = new CaseEngine(getGameCase(id)); game.next();
    game.interact('head'); game.selectTool('bp'); game.useAt({ x: -100, y: -100 });
    game.beginToolDrag('bp'); game.cancelToolDrag(); game.beginToolDrag('bp'); game.endToolDrag(null);
    assert.equal(game.score.data.attempts, 0);
    game.selectTool('bp'); game.interact('head');
    const saved = game.checkpoint();
    const resumed = new CaseEngine(game.config);
    resumed.restore(parseCheckpoint(JSON.stringify(saved), game.config)!);
    resumed.selectTool('bp'); resumed.interact('head');
    assert.equal(resumed.score.total, 99);
    assert.equal(resumed.score.data.mistakeCount, 2);
    saved.score.breakdown!.inspectionKeys.length = 0;
    assert.equal(game.score.data.breakdown!.inspectionKeys.length, 1, 'checkpoint is detached');
    assert.equal(resumed.score.data.breakdown!.inspectionKeys.length, 1, 'restore is detached');
    assert.equal(new CaseEngine(game.config).score.total, 100);
  });
}

test('legacy policy persists and corrupt new accounting fails decoding and direct restore', () => {
  const game = new CaseEngine(getGameCase('case-01')); game.next();
  const old = game.checkpoint(); delete old.score.scorePolicy; delete old.score.breakdown;
  old.score.mistakeCount = 2;
  game.restore(parseCheckpoint(JSON.stringify(old), game.config)!);
  game.selectTool('bp'); game.interact('head'); game.interact('head');
  assert.equal(game.score.total, 88);
  assert.equal(game.score.data.breakdown, undefined);
  const fresh = new CaseEngine(game.config).checkpoint();
  for (const bad of [undefined, { otherMistakes: 0, inspectionKeys: ['bad'], calculationAttempts: [] },
    { otherMistakes: -1, inspectionKeys: [], calculationAttempts: [] }]) {
    const corrupt = structuredClone(fresh); corrupt.score.breakdown = bad;
    assert.equal(parseCheckpoint(JSON.stringify(corrupt), game.config), null);
    assert.throws(() => game.restore(corrupt), /accounting/);
  }
  assert.equal(game.score.total, 88, 'failed restore does not reset a run');
});
