import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export function checkInventory(root, reviewed) {
  assert(lstatSync(root).isDirectory(), 'Build the site before packaging');
  const expected = new Set(['/index.html', '/game.html', '/manifest.webmanifest', ...reviewed.keys()]);
  for (const entry of ['index.html', 'game.html']) {
    const html = readFileSync(join(root, entry), 'utf8');
    // Both Vite entries expose their complete, static JS/CSS graph as
    // script/stylesheet/modulepreload tags. Old chunks must not ride along.
    const links = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="(\/assets\/[\w.-]+\.(?:js|css))"/gi)];
    assert(links.some(([, href]) => href.endsWith('.js')), 'Missing application bundle in ' + entry);
    for (const [, href] of links) expected.add(href);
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
