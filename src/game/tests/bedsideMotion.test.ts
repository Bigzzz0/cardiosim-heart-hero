import assert from 'node:assert/strict';
import test from 'node:test';
import { BedsideMotion, blinkAt, PatientReplyMotion } from '../bedsideMotion';

test('a breath keeps phase across rate changes and different frame rates', () => {
  for (const hz of [30,60,120]) {
    const motion = new BedsideMotion();
    for (let i=0;i<hz;i++) motion.advance(1000/hz,24,1.4,false);
    assert.ok(Math.abs(motion.phase - .4) < .00001);
    const phase = motion.phase;
    motion.advance(10,34,2.4,false);
    assert.ok(motion.phase > phase && motion.phase - phase < .005);
    const pose = {...motion};
    motion.advance(0,12,.5,true);
    assert.deepEqual({...motion},pose);
  }
});

test('interview camera eases in, reverses smoothly and returns to rest', () => {
  const motion = new BedsideMotion();
  for (let i=0;i<7;i++) motion.advance(80,24,1,true);
  assert.equal(motion.zoom,1);
  motion.advance(16,24,1,false);
  assert.ok(motion.zoom < 1 && motion.zoom > .98);
  for (let i=0;i<5;i++) motion.advance(80,24,1,false);
  assert.equal(motion.zoom,0);
  assert.deepEqual([-1,0,65,170,300].map(blinkAt),[0,0,1,0,0]);
});

test('patient replies retarget from the visible face and settle without replaying a cleared cue', () => {
  const face = new PatientReplyMotion();
  const rest = { nod: 0, mouth: 0 };
  face.start(1000, 2100);
  assert.deepEqual(face.sample(1000), rest);
  const previous = face.sample(1260);
  assert(previous.nod > .9);
  assert.notEqual(previous.mouth, 0);
  face.start(1260, 1600);
  assert.deepEqual(face.sample(1260), previous, 'starting a new reply does not reset the face');
  const next = face.sample(1276);
  assert(Math.abs(previous.nod - next.nod) < .05);
  assert(Math.abs(previous.mouth - next.mouth) < .05);
  assert.deepEqual(face.sample(2860), rest);
  face.start(3000, 1600);
  assert.notDeepEqual(face.sample(3260), rest);
  face.clear();
  assert.deepEqual(face.sample(3260), rest);
});
