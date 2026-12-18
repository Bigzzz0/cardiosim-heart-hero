import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkBackendBuild } from './check-backend-build.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'cardiosim-build-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'assets'));
  const write = (path, data) => writeFileSync(join(root, path), data);
  const remove = path => rmSync(join(root, path));
  write('index.html', `
    <script type="module" src="/assets/index-test.js"></script>
    <link rel="modulepreload" href="/assets/shared.js">
    <link href='/assets/course.css?v=1' rel='stylesheet'>
    <link rel="stylesheet" href="https://example.invalid/font.css">
    <link rel="manifest" href="/fixture.webmanifest">
    <!-- <script src="/never-loaded.js"></script> -->
  `);
  write('game.html', `
    <link rel="preload" as="image" href="assets/room.webp">
    <script type="module" src="assets/game-test.js"></script>
  `);
  write('fixture.webmanifest', JSON.stringify({ icons: [{ src: '/assets/icon.png' }] }));
  for (const asset of ['index-test.js', 'shared.js', 'course.css', 'room.webp', 'game-test.js', 'icon.png']) write('assets/' + asset, 'synthetic');
  return { root, write, remove };
}

test('preflight validates both entries and local references without fetching remote fonts', t => {
  assert.equal(checkBackendBuild(fixture(t).root).bootstrapAssets, 7);
});

test('installed app manifest must allow both portrait and landscape', t => {
  const { root, write } = fixture(t);
  for (const orientation of ['portrait-primary', 'landscape']) {
    write('fixture.webmanifest', JSON.stringify({ display: 'standalone', orientation }));
    assert.throws(() => checkBackendBuild(root), /must allow both portrait and landscape/);
  }
  for (const orientation of ['any', undefined]) {
    write('fixture.webmanifest', JSON.stringify({ display: 'standalone', orientation }));
    checkBackendBuild(root);
  }
});

for (const path of ['assets/index-test.js', 'assets/game-test.js', 'assets/shared.js', 'assets/course.css', 'assets/room.webp', 'assets/icon.png', 'game.html']) {
  test('preflight rejects incomplete output: ' + path, t => {
    const { root, remove } = fixture(t);
    remove(path);
    assert.throws(() => checkBackendBuild(root), { message: 'Missing build file: /' + path });
  });
}

test('preflight rejects empty files and an HTML entry without a local JS bundle', t => {
  const { root, write } = fixture(t);
  write('assets/course.css', '');
  assert.throws(() => checkBackendBuild(root), { message: 'Build file must be non-empty: /assets/course.css' });
  write('assets/course.css', 'synthetic');
  write('game.html', '<script type="module" src="https://example.invalid/game.js"></script>');
  assert.throws(() => checkBackendBuild(root), { message: 'Missing local JavaScript module in /game.html' });
});

test('preflight follows nested room imports, side effects, re-exports and Vite-only CSS without executing JS', t => {
  const { root, write, remove } = fixture(t);
  write('assets/game-test.js', `
    const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/main.js","assets/room.css"])))=>i.map(i=>d[i]);
    throw Error('preflight must not run generated bundles');
    import('./main.js');
  `);
  write('assets/main.js', `
    import './phaser.js';
    export { helper } from './helper.js';
    import('./dialog.js?v=1');
    // import('./not-bundled.js');
  `);
  write('assets/helper.js', 'export const helper = 1;');
  write('assets/phaser.js', "import './main.js';");
  write('assets/dialog.js', 'export default 1;');
  write('assets/room.css', '.room{}');
  assert.equal(checkBackendBuild(root).deferredAssets, 5);
  for (const path of ['room.css', 'helper.js', 'dialog.js', 'phaser.js', 'main.js']) {
    remove('assets/' + path);
    assert.throws(() => checkBackendBuild(root), { message: 'Missing build file: /assets/' + path });
    write('assets/' + path, 'synthetic');
  }
});

test('preflight rejects unreadable room dependency tables and malformed lazy chunks', t => {
  const { root, write } = fixture(t);
  write('assets/game-test.js', 'const __vite__mapDeps = () => [];');
  assert.throws(() => checkBackendBuild(root), /Missing Vite preload table/);
  write('assets/game-test.js', 'import("./main.js");');
  write('assets/main.js', 'export function startRoom(');
  assert.throws(() => checkBackendBuild(root), { message: 'Invalid generated JavaScript: /assets/main.js' });
});

test('preflight checks public file copies even when HTML does not refer to them', t => {
  const { root, write, remove } = fixture(t);
  const source = mkdtempSync(join(tmpdir(), 'cardiosim-public-check-'));
  t.after(() => rmSync(source, { recursive: true, force: true }));
  const lesson = 'assets/bedside-media/af.mp4';
  const roomAudio = 'assets/bedside-media/room.mp3';
  mkdirSync(join(source, 'assets/bedside-media'), { recursive: true });
  mkdirSync(join(root, 'assets/bedside-media'));
  writeFileSync(join(source, lesson), 'fixture-video');
  writeFileSync(join(source, roomAudio), 'fixture-audio');
  write(lesson, 'fixture-video');
  write(roomAudio, 'fixture-audio');
  assert.deepEqual(checkBackendBuild(root, source), { bootstrapAssets: 7, deferredAssets: 0, publicAssets: 2 });

  remove(lesson);
  assert.throws(() => checkBackendBuild(root, source), { message: 'Missing build file: /' + lesson });
  write(lesson, 'fixture-video');
  write(roomAudio, 'fixture');
  assert.throws(() => checkBackendBuild(root, source), { message: 'Changed public asset in build: /' + roomAudio });
  write(roomAudio, 'stale-version'); // Equal size, different bytes.
  assert.throws(() => checkBackendBuild(root, source), { message: 'Changed public asset in build: /' + roomAudio });
});
