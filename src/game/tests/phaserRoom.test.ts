import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// The built game ships its own small Phaser (src/game/phaserRoom.js) while `vite dev` runs the full
// one, so a missing part would only break for players. Read the room's code and compare.
const root = fileURLToPath(new URL('..', import.meta.url));
const shipped = readFileSync(join(root, 'phaserRoom.js'), 'utf8');
const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter(name => /\.tsx?$/.test(name) && !name.startsWith('tests'))
  .map(name => readFileSync(join(root, name), 'utf8'))
  .filter(code => /from 'phaser'/.test(code));
const all = (pattern: RegExp) => [...new Set(files.flatMap(code => [...code.matchAll(pattern)].map(match => match[1])))].sort();

test('the built room has every object factory the scene calls', () => {
  const factories = all(/\b(?:this|scene)\.add\.(\w+)\(/g);
  assert.ok(factories.includes('image') && factories.includes('container'));
  for (const name of factories) {
    const file = name === 'circle' ? 'Arc' : name[0].toUpperCase() + name.slice(1);
    assert.match(shipped, new RegExp(`/${file}Factory'`), `phaserRoom.js needs the factory behind add.${name}()`);
  }
  assert.deepEqual(all(/\b(?:this|scene)\.make\.(\w+)\(/g), [], 'make.*() needs its creator in phaserRoom.js');
});

test('the built room has every Phaser class and system the scene names', () => {
  const exported = shipped.slice(shipped.indexOf('const Phaser ='));
  for (const name of all(/\bPhaser\.(?:Math|Geom|GameObjects)\.(\w+)/g)) {
    assert.match(exported, new RegExp(`\\b${name}\\b`), `phaserRoom.js does not export ${name}`);
  }
  for (const name of all(/\bPhaser\.(\w+)\.Events\b/g)) {
    assert.match(exported, new RegExp(`\\b${name}\\b`), `phaserRoom.js needs ${name}.Events`);
  }
  const systems = all(/\bthis\.(add|anims|cameras|children|data|events|input|lights|load|physics|plugins|scale|scene|sound|textures|time|tweens)\./g);
  const ready = ['add', 'cameras', 'children', 'data', 'events', 'input', 'load', 'scale', 'scene', 'textures', 'time', 'tweens'];
  assert.deepEqual(systems.filter(name => !ready.includes(name)), [], 'phaserRoom.js leaves these systems out');
  // Only images are registered with the loader.
  assert.deepEqual(all(/\bthis\.load\.(audio|atlas|bitmapFont|json|spritesheet|svg|text|video)\(/g), []);
});

test('the room uses no effect that was left out with the full bundle', () => {
  assert.deepEqual(all(/\.(postFX|preFX|createBitmapMask|createGeometryMask|setPipeline)\b/g), []);
});
