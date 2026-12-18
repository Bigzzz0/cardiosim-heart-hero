import assert from 'node:assert/strict';
import test from 'node:test';
import { getGameCase } from '../cases';
import { CaseEngine } from '../core/CaseEngine';
import { parseCheckpoint } from '../core/checkpoint';

for (const id of ['case-01', 'case-02']) {
  test(id + ': keep a reveal only for its saved mission, not its stage retry start', () => {
    const config = getGameCase(id);
    const active = new CaseEngine(config);
    active.next();
    active.hint();
    const saved = parseCheckpoint(JSON.stringify(active.checkpoint()), config)!;
    assert.equal(saved.missionHintRevealed, true);
    const resumed = new CaseEngine(config);
    resumed.restore(saved);
    resumed.hint();
    assert.equal(resumed.score.data.hintCount, saved.score.hintCount);
    const retryStart = saved.stageStarts![0];
    assert.equal(retryStart.missionHintRevealed, false);
    resumed.restore(retryStart);
    assert.equal(resumed.hints.visible, false);
    resumed.hint();
    assert.equal(resumed.score.data.hintCount, retryStart.score.hintCount + 1);
  });
}

test('an older checkpoint can resume without guessing a current hint from unrelated counts', () => {
  const config = getGameCase('case-01');
  const active = new CaseEngine(config);
  active.next();
  const save = active.checkpoint();
  delete save.missionHintRevealed;
  // Earlier saves know totals and a shared review list, not which mission
  // produced each hint or mistake. Keep the saved totals intact on load.
  save.score = { ...save.score, attempts: 3, mistakeCount: 1, hintCount: 1 };
  for (const marker of [undefined, 'false']) {
    const decoded = parseCheckpoint(JSON.stringify({ ...save, missionHintRevealed: marker }), config);
    assert.ok(decoded);
    active.restore(decoded);
    assert.equal(active.hints.visible, false);
    assert.deepEqual(active.score.data, save.score);
  }
});
