import assert from 'node:assert/strict';
import test from 'node:test';
import { dialPosition, marks, stopNeedle } from '../pressureDial';

test('a steady hold reaches each center and only the gold band counts', () => {
  marks.forEach(({ center, radius, speed, direction }, i) => {
    const start = marks[i - 1]?.center ?? 0;
    const time = Math.abs(center - start) / speed * 1000;
    assert.equal(stopNeedle(dialPosition(start, i, time), i), 'perfect');
    assert.equal(stopNeedle(center - direction * radius, i), 'hit');
    assert.equal(stopNeedle(center + direction * radius, i), 'hit');
    assert.equal(stopNeedle(center - direction * (radius + 1), i), 'short');
    assert.equal(stopNeedle(center + direction * (radius + 1), i), 'past');
    assert.equal(dialPosition(start, i, 60000), direction > 0 ? 100 : 0);
  });
});

test('short taps alone can reach all three stars without timing a hold', () => {
  marks.forEach((_, i) => {
    let at: number = marks[i - 1]?.center ?? 0;
    for (let n = 0; n < 12 && stopNeedle(at, i) === 'short'; n++) at = dialPosition(at, i, 35);
    assert.ok(['hit','perfect'].includes(stopNeedle(at, i)));
  });
});
