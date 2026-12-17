import test from 'node:test';
import assert from 'node:assert/strict';
import { instrumentPose, returnArc } from '../toolVisuals';
import { verticalSlice } from '../cases/verticalSlice';

test('illustrated instruments preserve their viewBox and pivot at the contact, not the sprite center', () => {
  const point = { x: 450, y: 300 };
  for (const tool of verticalSlice.tools.filter(item => item.id !== 'hand')) {
    const pose = instrumentPose(tool, true, point, 260, tool.duration, false);
    assert(Math.abs(pose.width / pose.height - 96 / 80) < .0001);
    if (tool.id === 'interview') assert(pose.x > point.x && pose.y < point.y);
    else assert.deepEqual({ x: pose.x, y: pose.y }, point);
    assert.deepEqual(instrumentPose(tool, true, point, 0, tool.duration, true),
      instrumentPose(tool, true, point, 460, tool.duration, true));
  }
});

test('tool returns start at release, arc gently and land on the actual dock', () => {
  const from = { x: 570, y: 300 }, to = { x: 184, y: 730 };
  assert.deepEqual(returnArc(from, to, 0), from);
  assert.deepEqual(returnArc(from, to, 1), to);
  const mid = returnArc(from, to, .5);
  assert.equal(mid.x, 377);
  assert(mid.y < 515 && mid.y >= 463);
});
