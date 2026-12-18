// Local synthetic backend release gate. Always test this checkout's existing dist.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireCleanFixtureConfig } from './check-backend-release-xlsx.mjs';

if (process.argv.length !== 2) {
  console.error('Usage: node scripts/qa/check-backend-release.mjs (local, no arguments)');
  process.exit(2);
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const directory = mkdtempSync(join(tmpdir(), 'cardiosim-release-gate-'));
function distHash() {
  const dist = join(root, 'dist'), digest = createHash('sha256');
  assert(lstatSync(dist).isDirectory(), 'Expected dist/ to be a directory, not a link');
  const entries = readdirSync(dist, { recursive: true, withFileTypes: true });
  assert(entries.every(f => f.isFile() || f.isDirectory()), 'dist must contain only regular files and directories');
  const paths = entries.filter(f => f.isFile())
    .map(f => relative(dist, join(f.parentPath, f.name)).split(sep).join('/')).sort();
  assert(paths.includes('index.html') && paths.includes('game.html'), 'Run npm run build first');
  for (const p of paths) {
    const bytes = readFileSync(join(dist, p));
    digest.update(JSON.stringify([p, bytes.length]) + '\n').update(bytes);
  }
  return digest.digest('hex');
}
const env = { TMPDIR: directory, TMP: directory, TEMP: directory, PYTHONUTF8: '1' };
for (const name of ['PATH', 'HOME', 'SystemRoot', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'LANG',
  'PLAYWRIGHT_BROWSERS_PATH', 'CARDIOSIM_CHROMIUM']) {
  if (process.env[name]) env[name] = process.env[name];
}
function check(label, executable, args) {
  console.log('\nRUN ' + label);
  const r = spawnSync(executable, args, { cwd: root, env, stdio: 'inherit' });
  if (r.error) throw new Error(label + ': ' + r.error.message);
  if (r.status !== 0) throw new Error(label + ': ' + (r.signal || 'exit ' + r.status));
  console.log('OK ' + label);
}
try {
  assert.equal(process.versions.node.split('.')[0], '24', 'Run on the target Node.js 24 runtime');
  requireCleanFixtureConfig();
  const sha = distHash();
  console.log('Local QA only; candidate dist SHA-256: ' + sha);
  check('independent spreadsheet reader (Python 3 + openpyxl)', 'python3', ['-c', 'import openpyxl']);
  check('compiled entries, deferred imports and media', process.execPath, ['scripts/check-backend-build.mjs']);
  check('backend unit tests', process.execPath, ['--test', ...readdirSync(join(root, 'server'))
    .filter(p => p.endsWith('.test.mjs')).sort().map(p => 'server/' + p)]);
  check('production launcher with dummy configuration', process.execPath, ['scripts/test-backend-startup.mjs']);
  check('synthetic SQLite backup → restore → reopen → retry', process.execPath, ['scripts/test-backend-restore.mjs']);
  check('compiled learner + admin UI, local account flow and downloaded Excel reconciliation', process.execPath,
    ['scripts/test-backend-prototype.mjs', '--release-xlsx']);
  assert.equal(distHash(), sha, 'dist changed during the gate; rebuild and rerun');
  console.log('\nPASS synthetic backend candidate ' + sha + '; not a TLS, live Google, real-device or deployment sign-off.');
} catch (error) {
  console.error('\nFAIL synthetic backend release gate: ' + error.message);
  process.exitCode = 1;
} finally {
  rmSync(directory, { recursive: true, force: true });
}
