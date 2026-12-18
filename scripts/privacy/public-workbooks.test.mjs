import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, mkdirSync, statSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkPublicWorkbooks, publicWorkbookGuard } from './public-workbooks.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cardiosim-export-guard-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('public regular media pass; a workbook elsewhere is never inspected', t => {
  const dir = fixture(t), root = join(dir, 'public');
  checkPublicWorkbooks(root);
  checkPublicWorkbooks(false);
  mkdirSync(join(root, 'assets'), { recursive: true });
  writeFileSync(join(root, 'assets', 'illustration.svg'), '<svg/>');
  writeFileSync(join(dir, 'cardiosim-rounds.xlsx'), 'synthetic test marker');
  const guard = publicWorkbookGuard();
  guard.configResolved({ publicDir: root });
  guard.buildStart();
});
test('startup and rebuild reject a nested renamed workbook without naming, opening, or deleting it', t => {
  const dir = fixture(t), root = join(dir, 'public'), nested = join(root, 'assets');
  mkdirSync(nested, { recursive: true });
  const guard = publicWorkbookGuard();
  guard.configResolved({ publicDir: root });
  const file = join(nested, 'synthetic-learner-id-77.XLSX');
  writeFileSync(file, 'synthetic test marker', { mode: 0o200 });
  for (const check of [() => checkPublicWorkbooks(root), () => guard.buildStart()]) {
    assert.throws(check, error => /Excel workbooks/.test(error.message) && !error.message.includes('synthetic-learner-id'));
  }
  // The guard does not move or alter someone else's download.
  assert.equal(statSync(file).size, Buffer.byteLength('synthetic test marker'));
});
test('public directory links are refused without traversing the target', t => {
  const dir = fixture(t), root = join(dir, 'public');
  mkdirSync(root);
  const link = join(root, 'copied-directory');
  try { symlinkSync(join(dir, 'no-target-needed'), link, 'dir'); }
  catch (error) { if (error.code === 'EPERM' || error.code === 'ENOTSUP') { t.skip('Symlinks unavailable'); return; } throw error; }
  assert.throws(() => checkPublicWorkbooks(root), /symbolic links/);
  assert.throws(() => checkPublicWorkbooks(link), /symbolic links/);
});
test('Git ignores default admin downloads and browser-numbered copies, not unrelated workbooks', t => {
  const dir = fixture(t);
  const git = (...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  assert.equal(git('init', '--quiet').status, 0);
  copyFileSync(new URL('../../.gitignore', import.meta.url), join(dir, '.gitignore'));
  for (const path of ['cardiosim-players.xlsx', 'reports/cardiosim-rounds (1).xlsx']) {
    const result = git('check-ignore', '--no-index', '-v', '--', path);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^\.gitignore:/);
  }
  assert.equal(git('check-ignore', '--no-index', '--', 'docs/training-template.xlsx').status, 1);
});
test('the real Vite configuration enforces the guard for serve and build', async t => {
  const dir = fixture(t);
  const doc = join(dir, 'dummy.xlsx');
  writeFileSync(doc, 'disposable non-personal test marker');
  const { resolveConfig } = await import('vite');
  const { fileURLToPath } = await import('node:url');
  const configFile = fileURLToPath(new URL('../../vite.config.ts', import.meta.url));
  for (const command of ['serve', 'build']) {
    await assert.rejects(resolveConfig({ configFile, publicDir: dir, logLevel: 'silent' }, command),
      error => /Excel workbooks are not public game assets/.test(error.message) && !error.message.includes('dummy.xlsx'));
  }
});
