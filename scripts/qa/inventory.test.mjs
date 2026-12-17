import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkInventory } from './inventory.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'cardiosim-qa-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'assets'));
  for (const name of ['index.html', 'game.html'])
    writeFileSync(join(root, name), '<script type="module" src="/assets/entry.js"></script>');
  writeFileSync(join(root, 'manifest.webmanifest'), '{}');
  writeFileSync(join(root, 'assets/entry.js'), '/* app */');
  const reviewed = new Map([['/assets/music.mp3', createHash('sha256').update('music').digest('hex')]]);
  return { root, check: () => checkInventory(root, reviewed) };
}

test('trial inventory catches missing and changed sound files', t => {
  const { root, check } = fixture(t);
  assert.throws(check, /Missing trial file/);
  writeFileSync(join(root, 'assets/music.mp3'), 'partial');
  assert.throws(check, /Changed trial asset/);
  writeFileSync(join(root, 'assets/music.mp3'), 'music');
  check();
});

for (const extra of ['assets/old.js', 'local-draft.json', 'assets/entry.js.map']) {
  test('exclude stale or local artifact ' + extra, t => {
    const { root, check } = fixture(t);
    writeFileSync(join(root, 'assets/music.mp3'), 'music');
    writeFileSync(join(root, extra), 'fixture');
    assert.throws(check, /Unexpected trial content/);
  });
}
