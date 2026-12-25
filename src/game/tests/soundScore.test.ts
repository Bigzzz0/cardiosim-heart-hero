import assert from 'node:assert/strict';
import test from 'node:test';
import { Fader } from '../../audio/Fader';
import { sounds, type Pen } from '../../audio/cues';
import { behindSheet, keyOf, loopPosition, moods, scaleNote, tracks, type Mood } from '../../audio/score';
import { readPlayhead, savePlayhead } from '../../audio/playhead';

/** An audio parameter that plays its ramps, so a fade can be read at any moment. */
class Line {
  private points: { at: number; value: number; ramp: boolean }[] = [];
  cancelScheduledValues(from: number) { this.points = this.points.filter(point => point.at < from); }
  setValueAtTime(value: number, at: number) { this.points.push({ at, value, ramp: false }); }
  linearRampToValueAtTime(value: number, at: number) { this.points.push({ at, value, ramp: true }); }
  read(time: number) {
    let before = this.points[0];
    for (const point of this.points) {
      if (point.at <= time) { before = point; continue; }
      return point.ramp ? before.value + (point.value - before.value) * (time - before.at) / (point.at - before.at) : before.value;
    }
    return before.value;
  }
}
const fader = (value: number) => {
  const line = new Line(), clock = { currentTime: 0 };
  return { line, clock, fader: new Fader(line as unknown as AudioParam, clock, value) };
};

test('two pieces changing hands always add up to one', () => {
  const out = fader(1), into = fader(0);
  out.fader.fade(0, 1.6, 'power');
  into.fader.fade(1, 1.6, 'power');
  for (let time = 0; time <= 1.6; time += .05) {
    const power = out.line.read(time) ** 2 + into.line.read(time) ** 2;
    assert.ok(Math.abs(power - 1) < .02, `${power} at ${time.toFixed(2)} s`);
  }
  assert.equal(out.line.read(2), 0);
  assert.equal(into.line.read(2), 1);
});

test('a fade turned round halfway goes on from where it is', () => {
  for (const shape of ['linear', 'power'] as const) {
    const { line, clock, fader: volume } = fader(0);
    volume.fade(.8, 1, shape);
    clock.currentTime = .37;
    const before = line.read(.37);
    volume.fade(0, .2, shape);
    assert.ok(Math.abs(line.read(.37) - before) < .01, `${shape} does not jump`);
    assert.ok(Math.abs(volume.value - before) < .01);
    assert.equal(line.read(.6), 0);
    let last = Infinity;
    for (let time = .37; time < .6; time += .01) { assert.ok(line.read(time) <= last + 1e-9); last = line.read(time); }
  }
});

test('every screen keeps the piece of its place, and only the result borrows the theme', () => {
  const home: Record<Mood, string> = { title: 'theme', study: 'theme', quiz: 'theme', triumph: 'theme', ward: 'ward', urgent: 'ward', crisis: 'ward', relief: 'ward' };
  for (const [mood, scene] of Object.entries(moods)) {
    assert.equal(scene.track, home[mood as Mood], mood);
    assert.ok(scene.level > 0 && scene.level <= 1.05, mood);
  }
  assert.ok(behindSheet.level > 0, 'a chart never stops the music');
  assert.ok(Object.values(moods).every(({ track, start = 0 }) => start < tracks[track].beats * 60 / tracks[track].bpm));
});

test('a piece starts again on a downbeat, and a playhead past its end wraps', () => {
  for (const id of ['theme', 'ward'] as const) {
    const { beats, bpm } = tracks[id];
    const length = beats * 60 / bpm;
    assert.equal(beats % 4, 0);
    assert.ok(Math.abs(loopPosition(id, length + 3) - 3) < 1e-9);
    assert.equal(loopPosition(id, Number.NaN), 0);
    assert.equal(loopPosition(id, -4), 0);
  }
});

test('a run of right answers climbs the scale of the music that is playing', () => {
  for (const mood of Object.keys(moods) as Mood[]) {
    const key = keyOf(mood);
    const steps = key.minor ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9];
    let last = 0;
    for (let degree = 0; degree < 12; degree++) {
      const note = scaleNote(key, degree);
      assert.ok(note > last);
      last = note;
      const semitone = Math.round(69 + 12 * Math.log2(note / 440)) - key.root;
      assert.ok(steps.includes(((semitone % 12) + 12) % 12), `${mood} ${degree}`);
    }
    assert.ok(Math.abs(scaleNote(key, 5) / scaleNote(key, 0) - 2) < 1e-9);
  }
});

test('every cue draws finite notes, ends within two seconds and cannot be machine-gunned', () => {
  for (const [kind, sound] of Object.entries(sounds)) {
    let end = 0, notes = 0;
    const note = ({ hz, to = hz, at = 0, length, peak }: { hz: number; to?: number; at?: number; length: number; peak: number }) => {
      notes++;
      assert.ok([hz, to, at, length, peak].every(Number.isFinite) && hz > 20 && to > 20 && hz < 16000 && at >= 0 && length > 0 && peak > 0, kind);
      end = Math.max(end, at + length);
    };
    const pen = {
      tone: note, air: note,
      bar(hz: number, at: number, peak: number, length = .34) { note({ hz, at, peak, length }); },
      shimmer(at: number, peak: number) { note({ hz: 2000, at, peak, length: .5 }); },
    } as unknown as Pen;
    for (const step of [0, 1, 5, 40]) sound.draw(pen, keyOf('ward'), step, .45);
    assert.ok(notes > 0 && end < 2.2, `${kind} ${end}`);
    assert.ok(sound.gap >= .03, kind);
    if (sound.duck) assert.ok(sound.duck.level >= .3, `${kind} never mutes the music`);
  }
  for (const small of ['press', 'pick', 'tick', 'tool-contact', 'success', 'error', 'combo'] as const)
    assert.equal(sounds[small].duck, undefined, `${small} leaves the music alone`);
});

test('the note for the next page keeps the bar, and is not read after a long break', t => {
  const shelf = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: (key: string) => shelf.get(key) ?? null, setItem: (key: string, value: string) => shelf.set(key, value), removeItem: (key: string) => shelf.delete(key),
  } });
  t.after(() => { if (original) Object.defineProperty(globalThis, 'sessionStorage', original); else Reflect.deleteProperty(globalThis, 'sessionStorage'); });
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  assert.equal(readPlayhead(), null);
  savePlayhead({ id: 'theme', seconds: 31.5 });
  assert.deepEqual(readPlayhead(), { id: 'theme', seconds: 31.5 });
  t.mock.timers.tick(6 * 60_000);
  assert.equal(readPlayhead(), null);
  savePlayhead(null);
  assert.equal(shelf.size, 0);
  shelf.set('cardiosim.playhead.v1', '{"id":"siren","seconds":1,"at":1}');
  assert.equal(readPlayhead(), null);
  shelf.set('cardiosim.playhead.v1', 'not json');
  assert.equal(readPlayhead(), null);
});
