import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { withTrialStaging } from './trial-staging.mjs';
import test from 'node:test';
import { trialPython } from './archive.mjs';

test('trial ZIP, per-file manifest, sidecar and deterministic rebuilds', () => {
  trialPython('./test_trial_zip.py');
});

test('trial launcher serves browser entry types and preserves a stable local origin', () => {
  trialPython('./test_play_trial.py');
});

test('trial staging is disposable, independent and leaves other outputs alone', () => {
  const root = mkdtempSync(join(tmpdir(), 'trial-staging-test-'));
  try {
    const previous = join(root, 'existing.zip');
    writeFileSync(previous, 'keep');
    const result = withTrialStaging(root, outer => {
      writeFileSync(join(outer, 'index.html'), 'staged');
      assert.throws(() => withTrialStaging(root, inner => {
        assert.notEqual(inner, outer);
        writeFileSync(join(inner, 'game.html'), 'partial');
        throw new Error('packing stopped');
      }), /packing stopped/);
      assert.deepEqual(readdirSync(root).sort(), [basename(outer), 'existing.zip'].sort());
      assert.equal(readFileSync(join(outer, 'index.html'), 'utf8'), 'staged');
      return 3;
    });
    assert.equal(result, 3);
    assert.deepEqual(readdirSync(root), ['existing.zip']);
    assert.equal(readFileSync(previous, 'utf8'), 'keep');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
