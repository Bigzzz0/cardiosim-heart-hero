import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { trialCheckout } from './trial-checkout.mjs';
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

test('trial manifests identify staged checkouts without guessing unstaged or untracked sources', () => {
  const repo = mkdtempSync(join(tmpdir(), 'cardiosim-trial-git-'));
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
    env.GIT_CONFIG_NOSYSTEM = '1';
    env.GIT_CONFIG_GLOBAL = join(repo, 'unused-global-config');
    const git = (...args) => execFileSync('git', args, { cwd: repo, env, encoding: 'utf8' }).trim();
    git('init', '--quiet');
    const source = join(repo, 'lesson.txt');
    writeFileSync(source, 'first'); git('add', '--', 'lesson.txt');
    git('-c', 'user.name=Trial Test', '-c', 'user.email=trial@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'synthetic fixture');
    const clean = trialCheckout(repo, env);
    assert.equal(clean.checkoutState, 'committed');
    assert.equal(clean.checkoutTree, git('rev-parse', 'HEAD^{tree}'));
    assert.equal(clean.worktreeDirty, false);
    writeFileSync(source, 'second'); git('add', '--', 'lesson.txt');
    const staged = trialCheckout(repo, env);
    assert.equal(staged.revision, clean.revision);
    assert.equal(staged.checkoutState, 'staged');
    assert.equal(staged.checkoutTree, git('write-tree'));
    assert.notEqual(staged.checkoutTree, clean.checkoutTree);
    assert.equal(staged.worktreeDirty, true);
    writeFileSync(source, 'third');
    assert.deepEqual(trialCheckout(repo, env), { revision: clean.revision, worktreeDirty: true, checkoutState: 'unrecorded', checkoutTree: null });
    git('add', '--', 'lesson.txt');
    assert.notEqual(trialCheckout(repo, env).checkoutTree, staged.checkoutTree);
    git('config', 'status.showUntrackedFiles', 'no');
    writeFileSync(join(repo, 'extra.txt'), 'synthetic local file');
    assert.equal(trialCheckout(repo, env).checkoutState, 'unrecorded');
    assert.equal(trialCheckout(repo, env).checkoutTree, null);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});
