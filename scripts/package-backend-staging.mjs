// Assemble the reviewed frontend and Node service separately from the static trial ZIP.
// Run from a clean/indexed source checkout after npm run build. No deployment or server config is read.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { join, relative, sep } from 'node:path';
import { zipSync } from 'fflate';
import ts from 'typescript';
import { checkInventory } from './qa/inventory.mjs';
import { checkBackendBuild } from './check-backend-build.mjs';
import { checkStagingSourceBuild } from './check-staging-source-build.mjs';

assert.equal(process.argv.length, 2, 'Usage: node scripts/package-backend-staging.mjs');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
assert(!git('diff', '--name-only') && !git('ls-files', '--others', '--exclude-standard'), 'Commit or stage all source changes before packaging');
const revision = git('rev-parse', 'HEAD'), sourceTree = git('write-tree');
const pendingCommit = sourceTree !== git('rev-parse', 'HEAD^{tree}');
const hash = b => createHash('sha256').update(b).digest('hex');
const entries = new Map();
function add(path, bytes) {
  assert(!entries.has(path), 'Duplicate release filename: ' + path);
  entries.set(path, Buffer.from(bytes));
}
function addSource(path) {
  git('ls-files', '--error-unmatch', '--', path);
  assert(lstatSync(path).isFile(), 'Expected a regular source file: ' + path);
  add(path, readFileSync(path));
}
const json = value => JSON.stringify(value, null, 2) + '\n';

// Known published project assets only, including Vite's supplied certificate export.
const artwork = new Map(JSON.parse(readFileSync('docs/supplied-runtime-assets.json', 'utf8')).map(r => [r.file, r.sha256]));
artwork.set('/assets/achievement-DKB8c6JL.jpg', '8873377989ae25d1519bd17152f3690b96d09e48f355613f55055d563e982d2b');
checkBackendBuild('dist', 'public');
checkInventory('dist', artwork);
for (const e of readdirSync('dist', { recursive: true, withFileTypes: true })) {
  if (e.isDirectory()) continue;
  assert(e.isFile());
  const path = join(e.parentPath, e.name);
  add('dist/' + relative('dist', path).split(sep).join('/'), readFileSync(path));
}

// Valid references and reviewed artwork alone cannot identify a stale but complete dist.
await checkStagingSourceBuild(entries);

// Do not walk server/ or package a local demo, database, tests, .env or node_modules.
// Resolve static imports of the allowlisted service. New dependencies require deliberate review.
const allowed = new Set(['backend-serve', 'backend-store', 'backend-auth', 'backend-auth-config', 'backend-api',
  'admin-workbook', 'admin-overview', 'backend-audit-writer'].map(s => 'server/' + s + '.mjs'));
const pending = new Set(['server/backend-serve.mjs']);
const packages = new Set();
for (const path of pending) {
  assert(allowed.has(path), 'Unreviewed service module: ' + path);
  addSource(path);
  const tree = ts.createSourceFile(path, entries.get(path).toString(), ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  assert.equal(tree.parseDiagnostics.length, 0, 'Invalid JavaScript in ' + path);
  function inspect(n) {
    let specifier;
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) specifier = n.moduleSpecifier;
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) specifier = n.arguments[0];
    if (specifier) {
      assert(ts.isStringLiteralLike(specifier), 'Review computed import in ' + path);
      const spec = specifier.text;
      if (spec.startsWith('./')) pending.add('server/' + spec.slice(2));
      else if (!isBuiltin(spec)) {
        assert(['fflate', 'jose'].includes(spec), 'Review external dependency: ' + spec);
        packages.add(spec);
      }
    }
    ts.forEachChild(n, inspect);
  }
  inspect(tree);
}
// Emit an npm-ci-compatible production lock from the exact leaf entries in the project lock.
// Changes introducing a transitive or platform-specific dependency need a packaging review.
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
assert.equal(lock.lockfileVersion, 3);
const name = 'cardiosim-backend-staging', version = lock.version, dependencies = {};
const leafEntries = {};
for (const dep of [...packages].sort()) {
  const key = 'node_modules/' + dep, entry = lock.packages[key];
  assert(entry?.version && entry.resolved?.startsWith('https://registry.npmjs.org/') && entry.integrity?.startsWith('sha512-'), 'Missing pinned registry dependency: ' + dep);
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies', 'bundledDependencies', 'bundleDependencies', 'os', 'cpu', 'libc']) {
    assert(!entry[field], 'Review changed dependency graph: ' + dep);
  }
  dependencies[dep] = entry.version;
  leafEntries[key] = entry;
}
const engines = { node: '24.x' };
add('package.json', json({ name, version, private: true, type: 'module', engines, scripts: { start: 'node server/backend-serve.mjs' }, dependencies }));
add('package-lock.json', json({ name, version, lockfileVersion: 3, requires: true, packages: { '': { name, version, engines, dependencies }, ...leafEntries } }));
for (const path of ['scripts/test-backend-startup.mjs', 'scripts/test-backend-restore.mjs', 'scripts/verify-backend-staging.mjs',
  'scripts/backup-sqlite.mjs', 'scripts/audit-research-data.mjs', 'scripts/manage-admins.mjs',
  'scripts/setup-staging-linux.sh', 'scripts/verify-staging-live.mjs',
  'docs/backend-staging.md', 'docs/backend-operations.md', 'docs/backend-prototype.md',
  'docs/backend-security-runbook.md', 'docs/phase5-readiness-report.md', 'docs/phase5d-oracle-free-staging-guide.md',
  'config/backend-staging.env.example', 'config/cardiosim.service', 'config/Caddyfile.example',
  'config/cardiosim-logrotate.conf', 'config/cardiosim-backup.service',
  'config/cardiosim-backup.timer', 'config/cardiosim-backup.cron']) addSource(path);
// When the release uses shared Google config validation, ship the matching offline operator tool.
if (pending.has('server/backend-auth-config.mjs')) {
  addSource('scripts/check-google-registration.mjs');
  addSource('docs/google-account-preflight.md');
}
const hashes = Object.fromEntries([...entries.keys()].sort().map(path => [path, hash(entries.get(path))]));
add('staging-manifest.json', json({ schema: 1, intendedUse: 'private-staging', clinicalApproval: 'pending', revision, sourceTree, pendingCommit, hashes }));
const filename = 'cardiosim-backend-staging-' + sourceTree + '.zip';
const output = 'tmp';
mkdirSync(output, { recursive: true });
const stage = mkdtempSync(join(output, '.backend-staging-'));
try {
  const files = Object.fromEntries([...entries.keys()].sort().map(path => [path,
    [entries.get(path), { level: /\.(?:webp|avif|png|jpe?g|mp[34]|woff2)$/i.test(path) ? 0 : 6, mtime: new Date(2000,0,1) }]]));
  const bytes = zipSync(files), sha256 = hash(bytes);
  writeFileSync(join(stage, filename), bytes);
  writeFileSync(join(stage, filename + '.sha256'), sha256 + '  ' + filename + '\n');
  for (const n of [filename, filename + '.sha256']) renameSync(join(stage, n), join(output, n));
  console.log(JSON.stringify({ archive: join(output, filename), sha256, revision, sourceTree, pendingCommit, entries: entries.size, intendedUse: 'private-staging' }));
} finally {
  rmSync(stage, { recursive: true, force: true });
}
