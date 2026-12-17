import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { readBuildReferences } from '../check-backend-build.mjs';

export function checkInventory(root, reviewed) {
  assert(lstatSync(root).isDirectory(), 'Build the site before packaging');
  const expected = new Set(['/index.html', '/game.html', '/manifest.webmanifest', ...reviewed.keys()]);
  // Keep only the generated JS/CSS reachable from the two app entries.
  // Lesson media and other assets still have to match their reviewed hashes.
  const { assets } = readBuildReferences(root);
  for (const path of assets) {
    if (/^\/assets\/[\w.-]+\.(?:js|css)$/.test(path)) expected.add(path);
  }
  const found = new Set();
  for (const item of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (item.isDirectory()) continue;
    assert(item.isFile(), 'Links and special files cannot be trial entries');
    const file = join(item.parentPath, item.name);
    const key = '/' + relative(root, file).split(sep).join('/');
    assert(expected.has(key), 'Unexpected trial content: ' + key);
    if (reviewed.has(key)) {
      const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
      assert.equal(hash, reviewed.get(key), 'Changed trial asset: ' + key);
    }
    found.add(key);
  }
  for (const name of expected) assert(found.has(name), 'Missing trial file: ' + name);
}
