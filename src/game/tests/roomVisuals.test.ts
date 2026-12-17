import test from 'node:test';
import assert from 'node:assert/strict';
import { AmbientMotion, replyPose } from '../bedsideMotion';
import { needsRoomMatte, windowLayout } from '../roomVisuals';
import { suppliedPatientPresentation } from '../suppliedPatientPresentation';

import { hintBounds, paintDrop } from '../hintVisuals';
import { verticalSlice } from '../cases/verticalSlice';

test('daylight stays inside both glass panes across room scales', () => {
  for (const k of [.5, 1, 1.75]) {
    const room = suppliedPatientPresentation.background;
    const { panes: [left, right], curtains: [l, r] } = windowLayout({
      ...room, width: room.width * k, height: room.height * k,
    });
    assert.equal(left.y, room.y - room.height * k / 2);
    assert.equal(left.y, r.y);
    assert(l.x + l.width <= left.x);
    assert(left.x + left.width < right.x);
    assert(right.x + right.width > r.x - 2 * k);
    assert(r.height > l.height && l.height > left.height);
  }
});

test('world-space Thai callouts remain legible at every camera zoom and avoid the exam point', () => {
  for (const [width, zoom] of [[320, 1.25], [390, 1.15], [1024, .7], [1440, 1.35]]) {
    const view = { x: 600 - width / zoom / 2, y: 32, width: width / zoom, height: 720 };
    for (const spot of verticalSlice.hotspots) {
      const box = hintBounds(view, zoom, spot, verticalSlice.hotspots, 244, 38);
      assert(Math.abs(box.scale * zoom - 1) < .001);
      assert(box.x >= view.x && box.x + box.width <= view.x + view.width);
      assert(box.y >= view.y && box.y + box.height <= view.y + view.height);
      assert(box.x > spot.x + spot.radius || box.x + box.width < spot.x - spot.radius ||
        box.y > spot.y + spot.radius || box.y + box.height < spot.y - spot.radius);
    }
  }
});

test('hovering uses different line shapes for acceptable, duplicate and rejected drops', () => {
  const paths = new Set<string>();
  for (const state of ['valid', 'duplicate', 'invalid'] as const) {
    const segments: number[][] = [];
    const brush = {
      fillStyle() { return this; }, lineStyle() { return this; },
      strokeCircle() { return this; }, fillCircle() { return this; },
      lineBetween(...coords: number[]) { segments.push(coords); return this; },
    };
    paintDrop(brush as unknown as Parameters<typeof paintDrop>[0], verticalSlice.hotspots[0], .7, state);
    assert.equal(segments.length, 2);
    paths.add(JSON.stringify(segments));
  }
  assert.equal(paths.size, 3);
});

test('a wide or tall camera activates continuation only beyond the painted room', () => {
  const room = suppliedPatientPresentation.background;
  assert.equal(needsRoomMatte(room, { x: 0, y: 0, width: 1280, height: 830 }), false);
  assert.equal(needsRoomMatte(room, { x: -512, y: 0, width: 2224, height: 830 }), true);
  assert.equal(needsRoomMatte(room, { x: 0, y: -310, width: 1140, height: 1550 }), true);
  assert.equal(needsRoomMatte(room, { x: 0, y: 0, width: 1140, height: 1440 }), true);
});

test('patient replies nod once and settle between phrases and after the bubble', () => {
  for (const duration of [1600, 2100, 4050]) {
    const rest = { nod: 0, mouth: 0 };
    assert.deepEqual(replyPose(-1, duration), rest);
    assert.deepEqual(replyPose(duration, duration), rest);
    assert(replyPose(260, duration).nod > .9);
    assert(replyPose(duration * .455, duration).mouth === 0);
    for (let age = 0; age < duration; age += 16) {
      const { nod, mouth } = replyPose(age, duration);
      assert(Math.abs(nod) <= 1 && Math.abs(mouth) < .6);
    }
  }
});

test('ambient lights settle when occupied and never catch up with a jump after reduced motion', () => {
  const air = new AmbientMotion();
  air.advance(50, false, false);
  assert.equal(air.seconds, .05);
  for (let frame = 0; frame < 80; frame++) air.advance(16, true, false);
  assert.equal(air.intensity, 0);
  const frozen = air.seconds;
  air.advance(5400, false, true);
  assert.equal(air.seconds, frozen);
  air.advance(16, false, false);
  assert(air.seconds > frozen && air.seconds < frozen + .005);
});
