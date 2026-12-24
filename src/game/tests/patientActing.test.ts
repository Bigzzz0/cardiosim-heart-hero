import test from 'node:test';
import assert from 'node:assert/strict';
import { gaspPose, idleGlance, refusalPose, reliefPose, sweatDrop } from '../patientActing';

test('every reaction starts and ends at rest, including one that never happened', () => {
  for (const age of [Number.POSITIVE_INFINITY, -1, 0, 5000]) {
    assert.deepEqual(refusalPose(age), { shake: 0, wince: 0 });
    assert.equal(gaspPose(age), 0);
    assert.equal(reliefPose(age), 0);
  }
  assert(refusalPose(100).shake > 0 && refusalPose(270).shake < 0, 'the head goes both ways');
  assert(gaspPose(310) > .99 && reliefPose(1200) > .99);
});

test('idle looks and sweat stay in range and are continuous', () => {
  let glance = idleGlance(0), high = 0, low = 0;
  for (let time = 0; time < 18000; time += 16) {
    const next = idleGlance(time);
    assert(Math.abs(next - glance) < .12);
    glance = next; high = Math.max(high, next); low = Math.min(low, next);
  }
  assert(high > .99 && low < -.99);
  for (let t = 0; t <= 1; t += .01) for (const value of Object.values(sweatDrop(t))) assert(value >= 0 && value <= 1);
  assert.equal(sweatDrop(.9).alpha, 0);
});
