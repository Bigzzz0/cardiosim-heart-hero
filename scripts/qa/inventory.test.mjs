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

test('trial inventory includes only reachable deferred JS/CSS and requires the complete room graph', t => {
  const { root, check } = fixture(t);
  const write = (path, contents) => writeFileSync(join(root, path), contents);
  write('assets/music.mp3', 'music');
  write('assets/entry.js', `
    const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/room.js","assets/room.css"])))=>i.map(i=>d[i]);
    import('./room.js');
  `);
  write('assets/room.js', "import './phaser.js';");
  write('assets/phaser.js', 'export default 1;');
  assert.throws(check, /Missing build file: \/assets\/room.css/);
  write('assets/room.css', '.room { color: navy; }');
  check();
  rmSync(join(root, 'assets/phaser.js'));
  assert.throws(check, /Missing build file: \/assets\/phaser.js/);
  write('assets/phaser.js', 'export default 1;');
  write('assets/abandoned-room.css', '.old { color: black; }');
  assert.throws(check, /Unexpected trial content: \/assets\/abandoned-room.css/);
});

test('neither an HTML link nor the JS dependency graph approves an unreviewed media file', t => {
  const { root, check } = fixture(t);
  const write = (path, contents) => writeFileSync(join(root, path), contents);
  write('assets/music.mp3', 'music');
  write('assets/stale.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
  write('game.html', '<script type="module" src="/assets/entry.js"></script><link rel="preload" href="/assets/stale.svg">');
  write('assets/entry.js', "import './stale.svg';");
  assert.throws(check, /Unexpected trial content: \/assets\/stale.svg/);
});
