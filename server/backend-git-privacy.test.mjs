// Only names matter here. Stage empty synthetic files in a fresh repository;
// never inspect the developer's worktree, index or environment configuration.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

test('ordinary Git staging excludes backend environment files, SQLite and its sidecars', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'cardiosim-ignore-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  // Isolate external ignore rules and indexes, especially when run by a Git hook.
  const env = { PATH: process.env.PATH, HOME: cwd, XDG_CONFIG_HOME: cwd, GIT_CONFIG_NOSYSTEM: '1' };
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' });
  try { git('init', '-q', '--template='); }
  catch (err) {
    if (err.code !== 'ENOENT') throw err;
    t.skip('Git is not installed');
    return;
  }
  copyFileSync(new URL('../.gitignore', import.meta.url), join(cwd, '.gitignore'));
  const ignored = ['.env', '.env.local', 'backend/.env.production', 'backend/.env.staging.local'];
  for (const ext of ['sqlite', 'sqlite3', 'db']) {
    for (const suffix of ['', '-wal', '-shm', '-journal', '.bak']) {
      ignored.push('storage/course.' + ext + suffix);
    }
  }
  const tracked = ['.env.example', 'backend/.env.sample', 'docs/sqlite-setup.md', 'server/schema.sql'];
  for (const name of [...ignored, ...tracked]) {
    const file = join(cwd, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '');
  }
  git('add', '--all');
  const staged = git('ls-files', '-z').split('\0').filter(Boolean).sort();
  assert.deepEqual(staged, ['.gitignore', ...tracked].sort());
});
