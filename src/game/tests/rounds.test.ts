import test from 'node:test';
import assert from 'node:assert/strict';
import { start, advance, update } from '../../course/session';
test('separate learners and rounds, preserve zero answers and stage gates', () => {
  const a = start({ studentId: '1', name: 'A' }),
    b = start(a.telemetry.student);
  assert.notEqual(a.id, b.id);
  const before = advance(a);
  assert.equal(before.step, 'before');
  const edited = update(before, { telemetry: { confidenceBefore: { 1: 0 } } });
  assert.equal(edited.telemetry.confidenceBefore?.[1], 0);
  assert.deepEqual(b.telemetry.confidenceBefore, {});
  assert.equal(advance(advance(edited)).step, 'cases');
});
