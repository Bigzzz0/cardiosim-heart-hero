import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { publishTrialArchive } from './publish-trial.mjs';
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

test('two review ZIPs from the same working revision remain independently verifiable', () => {
  const root = mkdtempSync(join(tmpdir(), 'trial-retention-'));
  try {
    const stage = join(root, 'site');
    const out = join(root, 'releases');
    mkdirSync(stage);
    const make = version => {
      const entries = { 'index.html': 'Course', 'game.html': version, 'TRIAL_README.md': 'Trial' };
      const hashes = {};
      for (const [file, value] of Object.entries(entries)) {
        writeFileSync(join(stage, file), value);
        hashes[file] = createHash('sha256').update(value).digest('hex');
      }
      writeFileSync(join(stage, 'trial-manifest.json'), JSON.stringify({
        clinicalApproval: 'pending', intendedUse: 'trial-and-review', hostingBase: '/', hashes,
      }));
      return publishTrialArchive(stage, out, 'cardiosim-trial-abcdef0-working');
    };
    const a = make('first');
    const b = make('second');
    assert.notEqual(a.archive, b.archive);
    assert.deepEqual(make('second'), b, 'identical ZIP bytes have the same release identity');
    for (const release of [a, b]) {
      assert.equal(createHash('sha256').update(readFileSync(release.archive)).digest('hex'), release.sha256);
      assert.equal(basename(release.archive), `cardiosim-trial-abcdef0-working-${release.sha256}.zip`);
      assert.equal(readFileSync(`${release.archive}.sha256`, 'utf8'), `${release.sha256}  ${basename(release.archive)}\n`);
      trialPython('./trial_zip.py', 'verify', release.archive, '--quiet');
    }
    assert.equal(readdirSync(out).length, 4);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
