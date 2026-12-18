import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./check-staging.mjs', import.meta.url));
function fixture(t) {
  const root = mkdtempSync(resolve(tmpdir(), 'cardiosim-stage-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const src = join(root, 'dist');
  const stage = join(root, 'site', 'dist');
  mkdirSync(join(src, 'assets'), { recursive: true });
  for (const name of ['index.html', 'game.html', 'manifest.webmanifest', 'assets/room.js']) writeFileSync(join(src, name), name);
  cpSync(src, stage, { recursive: true });
  // Publication metadata is a sibling, never part of the served build.
  writeFileSync(join(root, 'site', 'metadata.json'), '{}');
  function run(path = stage) {
    const result = spawnSync(process.execPath, [cli, path], { cwd: root, encoding: 'utf8' });
    if (result.error) throw result.error;
    return result;
  }
  return { src, stage, run, root };
}
test('matches only the staged dist; ignores metadata outside it', t => {
  const { run } = fixture(t);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /4 files/);
});
for (const [description, tamper, reason] of [
  ['missing lazy chunk', path => rmSync(join(path, 'assets/room.js')), /Missing.*room\.js/],
  ['stale extra chunk', path => writeFileSync(join(path, 'assets/old.js'), 'old'), /Unexpected.*old\.js/],
  ['same-length changed entry', path => writeFileSync(join(path, 'index.html'), 'other.html'), /differ.*index\.html/],
  ['file replaced by a directory', path => { rmSync(join(path, 'game.html')); mkdirSync(join(path, 'game.html')); }, /plain files.*game\.html/],
]) {
  test(`rejects ${description}`, t => {
    const { stage, run } = fixture(t);
    tamper(stage);
    const result = run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, reason);
  });
}
test('does not accept the source as its own staging copy, or overlapping directories', t => {
  const { root, src, run } = fixture(t);
  for (const target of [src, join(src, 'assets'), root]) {
    const result = run(target);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /separate/);
  }
});
test('two empty trees are not a verified build', t => {
  const { src, stage, run } = fixture(t);
  for (const path of [src, stage]) { rmSync(path, { recursive: true }); mkdirSync(path); }
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /index\.html/);
});
test('rejects symlinked assets even if linked bytes match', t => {
  const { src, stage, run } = fixture(t);
  const path = join(stage, 'assets/room.js');
  rmSync(path);
  try { symlinkSync(join(src, 'assets/room.js'), path, 'file'); }
  catch (error) {
    if (process.platform === 'win32' && error.code === 'EPERM') return t.skip('Creating symlinks requires privileges');
    throw error;
  }
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /no symlinks.*room\.js/);
});
