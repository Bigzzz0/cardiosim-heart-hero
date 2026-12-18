// No user database, live target or host secret is accepted. npm cache must already contain locked leaves.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { unzipSync } from 'fflate';
import { checkStagingSourceBuild } from './check-staging-source-build.mjs';
assert.equal(process.argv.length, 2, 'Usage: node scripts/test-backend-staging-package.mjs');
const pack = () => JSON.parse(execFileSync(process.execPath, ['scripts/package-backend-staging.mjs'], {encoding:'utf8'}));
const override = spawnSync(process.execPath, ['scripts/package-backend-staging.mjs'], { encoding: 'utf8',
  env: { ...process.env, VITE_SYNTHETIC_RELEASE_TEST: 'synthetic-override-fixture' } });
assert.equal(override.status, 1);
assert.match(override.stderr, /Unset all VITE_ environment overrides/);
assert.doesNotMatch(override.stderr, /VITE_SYNTHETIC_RELEASE_TEST|synthetic-override-fixture/);
assert.equal(override.stdout, '');
const first = pack(), second = pack();
assert.deepEqual(first, second, 'Repeating the same package must be deterministic');
const bytes = readFileSync(first.archive);
assert.equal(createHash('sha256').update(bytes).digest('hex'), first.sha256);
const files = unzipSync(bytes);
// Internally complete dist with yesterday's page, still referencing valid bundles.
// Run the real source-build gate without altering the tested checkout or archive.
const stale = new Map(Object.entries(files).filter(([path]) => path.startsWith('dist/')).map(([path, data]) => [path, Buffer.from(data)]));
stale.set('dist/index.html', Buffer.concat([stale.get('dist/index.html'), Buffer.from('\n<!-- previous release fixture -->')]));
await assert.rejects(() => checkStagingSourceBuild(stale), /differs from checked-out sources: dist\/index\.html/);
const dir = mkdtempSync(join(tmpdir(), 'cardiosim-stage-smoke-'));
try {
  for (const [name, data] of Object.entries(files)) {
    assert(!name.startsWith('/') && !name.includes('\\') && name.split('/').every(x => x && x !== '.' && x !== '..'));
    const to = join(dir,name);
    mkdirSync(dirname(to), {recursive:true});
    writeFileSync(to,data);
  }
  const run = (cmd,args) => execFileSync(cmd,args,{cwd:dir,stdio:'inherit'});
  run(process.execPath,['scripts/verify-backend-staging.mjs']);
  // npm.cmd cannot be executed directly by execFileSync on Windows.
  if (process.platform === 'win32') run('cmd.exe',['/d','/c','npm.cmd ci --offline --omit=dev --ignore-scripts --no-audit --no-fund']);
  else run('npm',['ci','--offline','--omit=dev','--ignore-scripts','--no-audit','--no-fund']);
  if (files['server/backend-auth-config.mjs']) run(process.execPath,['scripts/check-google-registration.mjs',
    '--origin','https://staging.example.invalid','--registered-callback','https://staging.example.invalid/api/cardiosim/v1/auth/google/callback',
    '--kku-domains','kkumail.com','--audience','external']);
  run(process.execPath,['scripts/test-backend-startup.mjs']);
  run(process.execPath,['scripts/test-backend-restore.mjs']);
} finally { rmSync(dir,{recursive:true, force:true}); }
console.log('PASS: environment override and stale frontend rejected; identical ZIP bytes; extracted inventory, offline npm ci, synthetic loopback startup and WAL restore.');
