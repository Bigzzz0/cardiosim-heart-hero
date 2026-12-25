import test from 'node:test';
import assert from 'node:assert/strict';
import { carryPoint, catchReach, fingerLift, leanFor, nearestSlot, pullReach, pullTowards, rollSpeed, stepSpring } from '../dragFeel';

const box = (name: string, left: number, top: number, right: number, bottom: number) => ({ name, left, top, right, bottom });
const finder = (...slots: ReturnType<typeof box>[]) => (x: number, y: number) =>
  slots.find(slot => x >= slot.left && x <= slot.right && y >= slot.top && y <= slot.bottom) ?? null;

test('a mouse carries a piece at its pointer; a finger carries it above itself', () => {
  assert.deepEqual(carryPoint({ x: 40, y: 300 }, false, 800), { x: 40, y: 300 });
  assert.deepEqual(carryPoint({ x: 40, y: 300 }, true, 800), { x: 40, y: 300 - fingerLift });
});

test('the lowest slot on the screen stays within reach of a finger', () => {
  assert.equal(carryPoint({ x: 0, y: 780 }, true, 800).y, 760);
  assert.equal(carryPoint({ x: 0, y: 800 }, true, 800).y, 800);
  // Moving the finger down never moves the piece up.
  let last = 0;
  for (let y = 0; y <= 800; y += 5) { const at = carryPoint({ x: 0, y }, true, 800).y; assert.ok(at >= last || y < fingerLift); last = at; }
});

test('a slot under the piece wins over one beside it, and a near one is found without touching it', () => {
  const find = finder(box('a', 0, 0, 100, 40), box('b', 0, 50, 100, 90));
  assert.deepEqual(nearestSlot({ x: 50, y: 39 }, find), { slot: find(50, 20), gap: 0 });
  assert.equal(nearestSlot({ x: 50, y: 48 }, find)?.slot.name, 'b');
  assert.equal(nearestSlot({ x: 50, y: 48 }, find)?.gap, catchReach);
  assert.equal(nearestSlot({ x: 50, y: 90 + catchReach + 6 }, find)?.gap, pullReach);
  assert.equal(nearestSlot({ x: 50, y: 90 + pullReach + 5 }, find), null);
});

test('every slot pulls with the same strength, whichever slot it is', () => {
  const pulls = [[60, 0], [0, 60], [-60, 0], [0, -60]].map(([x, y]) => pullTowards({ x: 0, y: 0 }, { x, y }, true)).map(p => Math.round(Math.hypot(p.x, p.y)));
  assert.deepEqual(new Set(pulls).size, 1);
  assert.ok(pulls[0] > Math.hypot(pullTowards({ x: 0, y: 0 }, { x: 60, y: 0 }, false).x, 0));
  assert.deepEqual(pullTowards({ x: 5, y: 5 }, { x: 5, y: 5 }, true), { x: 0, y: 0 });
  // The pull never carries the piece past the middle.
  assert.ok(pullTowards({ x: 0, y: 0 }, { x: 4, y: 0 }, true).x < 4);
});

test('a spring swings past its target, settles on it, and survives a late frame', () => {
  let spring = { value: 0, speed: 0 }, highest = 0;
  for (let i = 0; i < 180; i += 1) { spring = stepSpring(spring, 10, 1 / 60, 170, 13); highest = Math.max(highest, spring.value); }
  assert.ok(highest > 10.5 && highest < 16);
  assert.ok(Math.abs(spring.value - 10) < .05);
  assert.ok(Number.isFinite(stepSpring({ value: 0, speed: 0 }, 10, 4, 700, 46).value));
});

test('a piece leans the way it is thrown, never further than allowed', () => {
  assert.equal(leanFor(0), 0);
  assert.equal(leanFor(400), -leanFor(-400));
  assert.ok(leanFor(400) > 3 && leanFor(9000) <= 13);
});

test('a panel rolls only under a piece brought to its edge', () => {
  assert.equal(rollSpeed(300, 100, 500, 200), 0);
  assert.ok(rollSpeed(495, 100, 500, 200) > 0);
  assert.ok(rollSpeed(105, 100, 500, -200) < 0);
  // Picking up the lowest card must not start a roll on its own.
  assert.equal(rollSpeed(495, 100, 500, 0), 0);
  assert.equal(rollSpeed(495, 100, 500, -80), 0);
  assert.equal(rollSpeed(900, 100, 500, 400), 520);
  assert.equal(rollSpeed(10, 100, 100, 400), 0);
});
