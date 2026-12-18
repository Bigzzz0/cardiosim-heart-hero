// Run from the freshly extracted release BEFORE installing dependencies.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
assert.equal(process.argv.length, 2, 'Usage: node scripts/verify-backend-staging.mjs');
const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(readFileSync(resolve(root, 'staging-manifest.json'), 'utf8'));
assert(manifest.schema === 1 && manifest.intendedUse === 'private-staging' && manifest.clinicalApproval === 'pending');
for (const field of ['sourceTree','revision']) assert(/^[a-f\d]{40}$/.test(manifest[field]));
assert.equal(typeof manifest.pendingCommit, 'boolean');
const expected = new Map(Object.entries(manifest.hashes));
for (const required of ['dist/game.html','dist/index.html','server/backend-serve.mjs','package.json','package-lock.json','scripts/test-backend-startup.mjs','scripts/test-backend-restore.mjs']) assert(expected.has(required), 'Missing ' + required);
let count = 0;
for (const e of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (e.isDirectory()) continue;
  assert(e.isFile(), 'Expected a regular release file');
  const file = resolve(e.parentPath, e.name), path = relative(root, file).split(sep).join('/');
  if (path === 'staging-manifest.json') continue;
  assert(expected.has(path), 'Unexpected release file; verify a fresh extraction: ' + path);
  assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'), expected.get(path), 'Release content changed: ' + path);
  expected.delete(path); ++count;
}
assert.equal(expected.size, 0, 'Incomplete release: ' + [...expected.keys()].join(', '));
console.log('PASS: ' + count + ' payload files match the staging manifest, tree ' + manifest.sourceTree + '.');
