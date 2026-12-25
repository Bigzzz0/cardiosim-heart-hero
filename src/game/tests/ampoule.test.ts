import test from 'node:test';
import assert from 'node:assert/strict';
import { airOut, bend, BUBBLES, dropsOut, NECK, PUSH, pushStars, SNAP_PULL, SNAP_ZONE, snapAt, snapStars, wipeNeck, WIPE_LENGTH } from '../ampoule';

test('only strokes over the neck clean it, and speed does not matter', () => {
  const left = { x: NECK.x - 20, y: NECK.y }, right = { x: NECK.x + 20, y: NECK.y };
  assert.equal(wipeNeck(0, { x: 10, y: 180 }, { x: 110, y: 180 }), 0);
  assert.equal(wipeNeck(0, left, left), 0);
  assert.equal(wipeNeck(.4, left, { x: Number.NaN, y: 0 }), .4);
  const fast = wipeNeck(0, left, right);
  assert(Math.abs(fast - 40 / WIPE_LENGTH) < 1e-9);
  let slow = 0;
  for (let i = 0; i < 40; i += 1) slow = wipeNeck(slow, { x: left.x + i, y: left.y }, { x: left.x + i + 1, y: left.y });
  assert(Math.abs(slow - fast) < 1e-9);
  let clean = 0;
  for (let i = 0; i < 20; i += 1) clean = wipeNeck(clean, left, right);
  assert.equal(clean, 1);
});

test('the top gives way at one full pull, in any direction', () => {
  assert.equal(bend({ x: 0, y: 0 }, { x: 0, y: 0 }), 0);
  assert.equal(bend({ x: 0, y: 0 }, { x: -SNAP_PULL / 2, y: 0 }), .5);
  assert.equal(bend({ x: 0, y: 0 }, { x: 0, y: SNAP_PULL * 3 }), 1);
});

test('letting go early, in the band, in its middle and too late all differ', () => {
  assert.equal(snapAt(0), 'none');
  assert.equal(snapAt(Number.NaN), 'none');
  assert.equal(snapAt(SNAP_ZONE.from - .01), 'none');
  assert.equal(snapAt(SNAP_ZONE.from), 'good');
  assert.equal(snapAt((SNAP_ZONE.bestFrom + SNAP_ZONE.bestTo) / 2), 'perfect');
  assert.equal(snapAt(SNAP_ZONE.to), 'good');
  assert.equal(snapAt(1), 'rough');
  assert.deepEqual([snapStars.rough, snapStars.good, snapStars.perfect], [1, 2, 3]);
});

test('air leaves first, one drop is the sign to stop', () => {
  assert.equal(airOut(-1), 0);
  assert.equal(airOut(PUSH.air / 2), .5);
  assert.equal(airOut(9), 1);
  assert.equal(pushStars(PUSH.air - .1), 0);
  assert.equal(dropsOut(PUSH.air - .1), 0);
  assert.equal(pushStars(PUSH.air + .2), 3);
  assert.equal(dropsOut(PUSH.air + .2), 1);
  assert.equal(pushStars(PUSH.clean + .1), 2);
  assert.equal(pushStars(PUSH.end), 1);
  assert(BUBBLES.every(bubble => bubble.at > 0 && bubble.at < 1 && bubble.y > .1 && bubble.y < .9));
});
