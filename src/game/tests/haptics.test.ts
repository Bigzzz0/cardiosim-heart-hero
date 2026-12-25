import assert from 'node:assert/strict';
import test from 'node:test';
import { buzz, hapticsSupported, installHaptics } from '../../course/haptics';
import { preferences, setPreference } from '../../course/preferences';

const store = new Map<string, string>();
const felt: unknown[] = [];
const listeners = new Map<string, Set<(event: unknown) => void>>();
const page = {
  hidden: false,
  documentElement: { classList: { toggle() {} } },
  addEventListener(type: string, listener: (event: unknown) => void) { (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(listener); },
  removeEventListener(type: string, listener: (event: unknown) => void) { listeners.get(type)?.delete(listener); },
};
const define = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { configurable: true, value });
define('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } });
const motor = { vibrate: (pattern: unknown) => { felt.push(pattern); return true; } };

const control = ({ disabled = false, ariaDisabled = false } = {}) => {
  const element = {
    closest: () => element,
    matches: () => disabled,
    getAttribute: () => ariaDisabled ? 'true' : null,
  };
  return element;
};
const fire = (type: string, target?: unknown) => listeners.get(type)?.forEach(listener => listener({ target }));
const settle = () => new Promise(resolve => setTimeout(resolve, 5));
async function press(target: unknown, handler?: () => void) {
  fire('pointerdown', target);
  fire('click', target);
  handler?.();
  await settle();
}
function reset() {
  define('navigator', motor);
  define('document', page);
  page.hidden = false;
  store.clear();
  felt.length = 0;
  installHaptics();
}
// Let an earlier pattern finish so it cannot silence the next test.
const quiet = () => new Promise(resolve => setTimeout(resolve, 60));

test('saved preferences from before the setting count as on', () => {
  reset();
  store.set('cardiosim.preferences.v1', JSON.stringify({ volume: 0.3, muted: true, reduced: false }));
  assert.equal(preferences().haptics, true);
  setPreference({ haptics: false });
  assert.equal(preferences().haptics, false);
  assert.equal(preferences().volume, 0.3);
});

test('a press on an enabled control gives one light tap, however often it is installed', async () => {
  reset();
  installHaptics();
  await press(control());
  assert.deepEqual(felt, [18]);
});

test('disabled controls and plain page areas give none', async () => {
  reset();
  await press(control({ disabled: true }));
  await press(control({ ariaDisabled: true }));
  await press({ closest: () => null });
  assert.deepEqual(felt, []);
});

test('preference off silences both the tap and a buzz', async () => {
  reset();
  setPreference({ haptics: false });
  buzz(20);
  await press(control());
  assert.deepEqual(felt, []);
});

test('a hidden page stays still', async () => {
  reset();
  page.hidden = true;
  buzz(20);
  await press(control());
  assert.deepEqual(felt, []);
});

test('unsupported or failing browsers never throw', async () => {
  reset();
  define('navigator', {});
  assert.equal(hapticsSupported(), false);
  buzz(20);
  await press(control());
  define('navigator', { vibrate: () => { throw Error('blocked'); } });
  buzz(20);
  await press(control());
  assert.deepEqual(felt, []);
});

test('a specific buzz wins over the light tap', async () => {
  reset();
  await press(control(), () => buzz([14, 34, 14]));
  assert.deepEqual(felt, [[14, 34, 14]]);
  await quiet();
  // A snap during a drag, then the click that ends it.
  felt.length = 0;
  fire('pointerdown');
  buzz(10);
  await quiet();
  fire('click', control());
  await settle();
  assert.deepEqual(felt, [10]);
  // A long pattern already running is not cut off by the next press.
  felt.length = 0;
  buzz(40);
  await press(control());
  assert.deepEqual(felt, [40]);
  await quiet();
  await press(control());
  assert.deepEqual(felt, [40, 18]);
});
