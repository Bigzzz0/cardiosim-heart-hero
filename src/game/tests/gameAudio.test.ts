import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { setMusicEnabled } from '../../audio/musicChoice';
import { AudioSystem, alarmPause, pulseLevel } from '../systems/AudioSystem';
import { audioIssue } from '../systems/audioStatus';
import { setGameEffects } from '../systems/gameEffects';

function replaceGlobal(t: TestContext, key: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, key, original);
    else Reflect.deleteProperty(globalThis, key);
  });
}

/** Keeps the last level asked for, and how it is to be reached. */
class Param {
  value = 1;
  last: 'step' | 'ramp' = 'step';
  cancelScheduledValues() {}
  setValueAtTime(value: number) { this.value = value; this.last = 'step'; }
  setTargetAtTime(value: number) { this.value = value; this.last = 'ramp'; }
  linearRampToValueAtTime(value: number) { this.value = value; this.last = 'ramp'; }
  exponentialRampToValueAtTime() {}
}

interface Note { hz: number; at: number; cut: boolean; until: number }
interface Piece { offset: number; loop: boolean; stopping: boolean }

/** A device whose clock the test moves by hand. Every music file decodes to 200 seconds of silence. */
function installAudio(t: TestContext, { resume = async () => {}, online = () => true }: { resume?: () => Promise<void>; online?: () => boolean } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let resumes = 0, closes = 0, devices = 0, now = 0, downloads = 0;
  const gains: Param[] = [];
  const notes: Note[] = [];
  const pieces: Piece[] = [];
  let active: Context;
  const node = () => ({ connect() {}, disconnect() {} });
  class Context {
    state = 'running';
    destination = node();
    sampleRate = 100;
    onstatechange?: (() => void) | null;
    constructor() { active = this; devices++; }
    get currentTime() { return now; }
    createBuffer(_channels: number, length: number) { return { length, getChannelData: () => new Float32Array(length) }; }
    createGain() { const gain = new Param(); gains.push(gain); return { ...node(), gain }; }
    createBiquadFilter() { return { ...node(), type: '', frequency: new Param(), Q: new Param() }; }
    createDynamicsCompressor() { return { ...node(), threshold: new Param(), knee: new Param(), ratio: new Param(), attack: new Param(), release: new Param() }; }
    createOscillator() {
      const frequency = new Param(), note: Note = { hz: 0, at: 0, cut: false, until: 0 };
      return { ...node(), frequency,
        start(at: number) { note.hz = frequency.value; note.at = at; notes.push(note); },
        stop(at?: number) { if (at === undefined) note.cut = true; else note.until = at; } };
    }
    createBufferSource() {
      const piece: Piece = { offset: 0, loop: false, stopping: false };
      return { ...node(), loop: false, buffer: undefined as { music?: boolean } | undefined,
        start(_at: number, offset = 0) { if (this.buffer?.music) { piece.offset = offset; piece.loop = this.loop; pieces.push(piece); } },
        stop() { piece.stopping = true; } };
    }
    async decodeAudioData() {
      return { music: true, length: 20000, sampleRate: 100, numberOfChannels: 1, getChannelData: () => new Float32Array(20000) };
    }
    async resume() {
      resumes++;
      await resume();
      this.change('running');
    }
    async suspend() { this.change('suspended'); }
    async close() { closes++; this.state = 'closed'; }
    change(state: string) { if (this.state !== state) { this.state = state; this.onstatechange?.(); } }
  }
  replaceGlobal(t, 'window', { AudioContext: Context });
  replaceGlobal(t, 'document', { documentElement: { classList: { contains: () => false } } });
  replaceGlobal(t, 'fetch', async () => { downloads++; return { ok: online(), arrayBuffer: async () => new ArrayBuffer(8) }; });
  return {
    notes, pieces,
    /** The master is the first gain of the desk, the piece's own fader the last one made for a piece. */
    get master() { return gains[0]; },
    advance(seconds: number) { now += seconds; t.mock.timers.tick(seconds * 1000); },
    /** Lets a download, a decode or a resume finish. */
    async settle() { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); },
    interrupt() { active.change('suspended'); },
    get state() { return active.state; },
    get playing() { return pieces.filter(piece => !piece.stopping); },
    get resumes() { return resumes; }, get closes() { return closes; }, get devices() { return devices; }, get downloads() { return downloads; },
  };
}

/** A room with its sound on and its music playing. */
async function openRoom(t: TestContext, options?: Parameters<typeof installAudio>[1]) {
  const device = installAudio(t, options);
  const sound = new AudioSystem();
  t.after(() => sound.dispose());
  sound.scene('ward', 'play');
  await sound.toggle();
  await device.settle();
  return { device, sound };
}

test('a mute gesture is immediate and does not resume an interrupted context', async t => {
  const { device, sound } = await openRoom(t);
  assert.equal(sound.muted, false);
  device.interrupt();
  assert.equal(audioIssue(), 'interrupted');
  await sound.toggle();
  await sound.toggle('retry');
  assert.equal(sound.muted, true);
  assert.equal(audioIssue(), null);
  assert.equal(device.resumes, 1);
  sound.dispose();
  sound.dispose();
  assert.equal(device.closes, 1);
});

test('neither a second gesture nor teardown can resurrect pending audio', async t => {
  let allow!: () => void;
  const ready = new Promise<void>(resolve => { allow = resolve; });
  installAudio(t, { resume: () => ready });
  const a = new AudioSystem();
  const b = new AudioSystem();
  const unlocking = [a.toggle(), b.toggle()];
  await a.toggle();
  b.dispose();
  allow();
  await Promise.all(unlocking);
  assert.equal(a.muted, true);
  assert.equal(b.muted, true);
  a.dispose();
});

test('an explicit mute command cancels a pending unlock without starting the music', async t => {
  let allow!: () => void;
  const ready = new Promise<void>(resolve => { allow = resolve; });
  const device = installAudio(t, { resume: () => ready });
  const sound = new AudioSystem();
  t.after(() => sound.dispose());
  sound.scene('ward', 'play');
  const unlocking = sound.toggle();
  sound.mute();
  sound.mute();
  allow();
  await unlocking;
  await device.settle();
  assert.equal(sound.muted, true);
  assert.equal(device.pieces.length, 0);
  await sound.toggle();
  await device.settle();
  assert.equal(sound.muted, false);
  assert.equal(device.pieces.length, 1);
});

test('blocked activation leaves controls muted and can be retried', async t => {
  let blocked = true;
  installAudio(t, { resume: async () => { if (blocked) throw new Error('blocked'); } });
  const sound = new AudioSystem();
  t.after(() => sound.dispose());
  sound.scene('ward', 'play');
  await assert.rejects(sound.toggle(), /blocked/);
  assert.equal(audioIssue(), 'blocked');
  assert.equal(sound.muted, true);
  blocked = false;
  await sound.toggle();
  assert.equal(audioIssue(), null);
  assert.equal(sound.muted, false);
});

test('a muted room opens nothing; volume zero and pause rest the same piece, which is never started again', async t => {
  const device = installAudio(t);
  const sound = new AudioSystem();
  sound.scene('ward', 'hold');
  sound.scene('ward', 'play');
  assert.equal(device.devices, 0);
  await sound.toggle();
  await device.settle();
  assert.deepEqual(device.pieces, [{ offset: 0, loop: true, stopping: false }]);
  sound.setVolume(0);
  assert.equal(device.master.value, 0);
  assert.equal(device.state, 'running', 'the fade is heard to its end');
  device.advance(.1);
  assert.equal(device.state, 'suspended');
  sound.setVolume(.4);
  await device.settle();
  assert.equal(device.state, 'running');
  assert.equal(device.master.value, .4);
  sound.scene('ward', 'hold');
  device.advance(.3);
  assert.equal(device.state, 'suspended');
  sound.scene('ward', 'play');
  await device.settle();
  assert.equal(device.pieces.length, 1);
  assert.equal(device.playing.length, 1);
  sound.dispose();
  assert.equal(device.playing.length, 0);
});

test('the ward piece carries on from calm to crisis and recovery; only the result brings another one', async t => {
  const { device, sound } = await openRoom(t);
  for (const mood of ['crisis', 'urgent', 'crisis', 'relief'] as const) {
    sound.scene(mood, 'play');
    await device.settle();
    device.advance(2);
    assert.equal(device.pieces.length, 1, mood);
    assert.equal(device.playing.length, 1, mood);
  }
  sound.scene('triumph', 'play');
  await device.settle();
  assert.equal(device.pieces.length, 2);
  assert.equal(device.playing.length, 1, 'the ward hands over to the theme');
  assert.ok(device.pieces[1].offset > 40, 'the result skips the soft opening');
});

test('a scene left before its music has arrived cannot start a stale piece', async t => {
  const device = installAudio(t);
  const sound = new AudioSystem();
  t.after(() => sound.dispose());
  sound.scene('triumph', 'play');
  await sound.toggle();
  sound.scene('ward', 'play');
  await device.settle();
  assert.equal(device.downloads, 2);
  assert.deepEqual(device.pieces, [{ offset: 0, loop: true, stopping: false }], 'only the ward, from its first bar');
});

test('a chart over the room dims the music without stopping or restarting it', async t => {
  const { device, sound } = await openRoom(t);
  const before = device.master.value;
  sound.scene('ward', 'sheet');
  assert.equal(device.playing.length, 1);
  assert.equal(device.master.value, before, 'effects and monitor stay at their level');
  assert.equal(device.state, 'running');
  sound.cue('page');
  sound.scene('ward', 'play');
  assert.equal(device.pieces.length, 1);
});

test('one master carries the volume, always by a fade and never past full scale', async t => {
  const { device, sound } = await openRoom(t);
  sound.setVolume(.53);
  assert.equal(device.master.value, .53);
  assert.equal(device.master.last, 'ramp');
  sound.setVolume(Number.NaN);
  assert.equal(device.master.value, .53);
  sound.setVolume(2);
  assert.equal(device.master.value, 1);
  sound.scene('crisis', 'hold');
  assert.equal(device.master.value, 0);
  assert.equal(device.master.last, 'ramp', 'silence is reached without a click');
});

test('a burst of drop events sounds once without eating a distinct pickup or the next real drop', async t => {
  const { device, sound } = await openRoom(t);
  sound.cue('tool-contact');
  const one = device.notes.length;
  assert.ok(one > 0);
  for (let i = 0; i < 50; i++) sound.cue('tool-contact');
  assert.equal(device.notes.length, one);
  sound.cue('tool-pickup');
  assert.ok(device.notes.length > one);
  const before = device.notes.length;
  device.advance(.07);
  sound.cue('tool-contact');
  assert.equal(device.notes.length, before + one);
  sound.cue('reward');
  const cheer = device.notes.length;
  sound.cue('reward');
  assert.equal(device.notes.length, cheer);
  sound.scene('ward', 'hold');
  device.advance(.3);
  assert.ok(device.notes.every(note => note.cut), 'nothing waits to play after the pause');
});

test('the reduced-motion preference shortens the wait for the folder stamp', async t => {
  const { device, sound } = await openRoom(t);
  sound.cue('file-result');
  const flying = Math.min(...device.notes.map(note => note.at));
  replaceGlobal(t, 'document', { documentElement: { classList: { contains: () => true } } });
  device.advance(1);
  const from = device.notes.length;
  sound.cue('file-result');
  const still = Math.min(...device.notes.slice(from).map(note => note.at)) - 1;
  assert.ok(flying > .4 && still < .1, `${flying} ${still}`);
});

test('switching off effects silences queued rewards, not the monitor, alarm or listening exercise', async t => {
  const { device, sound } = await openRoom(t);
  t.after(() => setGameEffects(true));
  sound.update(16, 80, true);
  const alarm = device.notes.slice();
  assert.equal(alarm.length, 3);
  sound.cue('reward');
  setGameEffects(false);
  assert.ok(device.notes.slice(3).every(note => note.cut));
  assert.ok(alarm.every(note => !note.cut));
  assert.equal(device.playing.length, 1);
  let count = device.notes.length;
  sound.cue('tool-contact');
  sound.cue('error');
  assert.equal(device.notes.length, count);
  sound.cue('auscultation');
  assert.equal(device.notes.length, count += 12);
  sound.update(1500, 80, true);
  assert.equal(device.notes.length, count += 3);
  setGameEffects(true);
  assert.equal(device.notes.length, count += 1, 'the switch answers with one soft tap');
  sound.scene('ward', 'hold');
  setGameEffects(false);
  setGameEffects(true);
  assert.equal(device.notes.length, count, 'Changing settings while paused stays silent');
});

test('a note already sounding closes softly instead of being cut, and the ones waiting never start', async t => {
  const { device, sound } = await openRoom(t);
  sound.update(16, 80, true);
  const alarm = device.notes.slice();
  device.advance(.05);
  sound.update(16, 80, false);
  assert.equal(alarm[0].cut, false);
  assert.ok(alarm[0].until > .05 && alarm[0].until < .08, `closes within a blink: ${alarm[0].until}`);
  assert.ok(alarm.slice(1).every(note => note.cut));
});

test('any touch brings back a device that a call stopped, never a paused or muted room', async t => {
  const { device, sound } = await openRoom(t);
  device.interrupt();
  sound.wake();
  await device.settle();
  assert.equal(device.state, 'running');
  assert.equal(audioIssue(), null);
  assert.equal(device.pieces.length, 1);
  sound.scene('ward', 'hold');
  device.advance(.3);
  sound.wake();
  sound.mute();
  sound.wake();
  await device.settle();
  assert.equal(device.state, 'suspended');
  assert.equal(device.resumes, 2);
});

test('switching off the music leaves every other sound, and brings the piece back when asked', async t => {
  const { device, sound } = await openRoom(t);
  t.after(() => setMusicEnabled(true));
  setMusicEnabled(false);
  assert.equal(device.playing.length, 0);
  sound.update(16, 80, false);
  sound.cue('tool-contact');
  assert.ok(device.notes.length > 1);
  sound.scene('crisis', 'play');
  await device.settle();
  assert.equal(device.playing.length, 0);
  setMusicEnabled(true);
  await device.settle();
  assert.equal(device.playing.length, 1);
});

test('phone interruption never stacks frozen-clock cues and recovers once visible', async t => {
  const { device, sound } = await openRoom(t);
  sound.cue('success');
  const played = device.notes.length;
  device.interrupt();
  assert.equal(audioIssue(), 'interrupted');
  sound.cue('tool-contact');
  sound.update(80, 110, true);
  assert.equal(device.notes.length, played);
  sound.scene('ward', 'hold');
  assert.equal(device.resumes, 1);
  assert.equal(audioIssue(), null, 'No interruption prompt when intentionally paused');
  device.advance(.3);
  sound.scene('ward', 'play');
  await device.settle();
  assert.equal(audioIssue(), null);
  assert.equal(device.state, 'running');
  assert.equal(device.resumes, 2);
  assert.equal(device.pieces.length, 1);
});

test('a pause freezes the listening exercise where it is and never plays it twice', async t => {
  const { device, sound } = await openRoom(t);
  sound.cue('auscultation');
  const original = device.notes.slice();
  assert.equal(original.length, 12);
  assert.ok(original.every((note, i) => i === 0 || note.at > original[i - 1].at));
  device.advance(.27);
  sound.scene('ward', 'hold');
  device.advance(.3);
  assert.equal(device.state, 'suspended', 'the clock stops, so the pulses left wait their turn');
  assert.ok(original.every(note => !note.cut));
  sound.setVolume(.5);
  sound.scene('ward', 'hold');
  sound.scene('ward', 'play');
  await device.settle();
  sound.setVolume(.4);
  assert.equal(device.state, 'running');
  assert.equal(device.notes.length, 12);
});

test('muting or setting volume to zero discards a suspended listening exercise', async t => {
  const { device, sound } = await openRoom(t);
  for (const silence of ['mute', 'volume']) {
    sound.cue('auscultation');
    const exercise = device.notes.slice(-12);
    device.advance(.25);
    if (silence === 'mute') await sound.toggle(); else sound.setVolume(0);
    device.advance(.1);
    assert.ok(exercise.every(note => note.cut), silence + ' must not bring back a stale listening cue');
    const total = device.notes.length;
    if (silence === 'mute') await sound.toggle(); else sound.setVolume(.45);
    await device.settle();
    assert.equal(device.notes.length, total);
  }
});

test('a visible room can retry a device interruption without toggling mute or duplicating its music', async t => {
  let blocked = false;
  const { device, sound } = await openRoom(t, { resume: async () => { if (blocked) throw new Error('blocked'); } });
  device.interrupt();
  assert.equal(audioIssue(), 'interrupted');
  sound.setVolume(0);
  assert.equal(audioIssue(), null);
  await sound.toggle('retry');
  assert.equal(device.resumes, 1, 'Zero volume never wakes the device');
  sound.setVolume(.5);
  blocked = true;
  await assert.rejects(sound.toggle('retry'), /blocked/);
  assert.equal(audioIssue(), 'interrupted');
  blocked = false;
  await Promise.all([sound.toggle('retry'), sound.toggle('retry')]);
  await sound.toggle('retry'); // stale tap after recovery
  await device.settle();
  assert.equal(audioIssue(), null);
  assert.equal(sound.muted, false);
  assert.equal(device.resumes, 3);
  assert.equal(device.pieces.length, 1);
});

test('the first valid reading sounds immediately after unknown or invalid monitor data', async t => {
  const { device, sound } = await openRoom(t);
  for (const reading of [null, 0, -1, Infinity, NaN]) sound.update(16, reading, false);
  assert.equal(device.notes.length, 0);
  sound.update(16, 80, false);
  sound.update(749, 80, false);
  assert.equal(device.notes.length, 1);
  sound.update(1, 80, false);
  assert.equal(device.notes.length, 2);
  assert.equal(device.notes[0].hz, device.notes[1].hz);
});

test('alarm changes interrupt only stale monitor tones, never the separate listening exercise', async t => {
  const { device, sound } = await openRoom(t);
  sound.cue('auscultation');
  sound.update(16, 80, false);
  sound.update(16, 80, true);
  const [pulse, ...alarm] = device.notes.slice(12);
  assert.equal(alarm.length, 3);
  assert.ok(pulse.cut, 'the old pulse stops as the alarm starts');
  sound.update(16, 80, false);
  assert.ok(alarm.every(note => note.cut), 'the queued alarm tones stop on recovery');
  assert.equal(device.notes[device.notes.length - 1].hz, pulse.hz);
  sound.update(16, null, false);
  assert.ok(device.notes[device.notes.length - 1].cut, 'Disconnecting a reading should stop the remaining pulse');
  assert.ok(device.notes.slice(0, 12).every(note => !note.cut));
  assert.equal(device.notes.length, 17);
});

test('the monitor announces a reading, then keeps company instead of hammering', () => {
  const heard = Array.from({ length: 40 }, (_, beat) => pulseLevel(beat));
  assert.ok(heard.slice(0, 6).every(level => level === 1));
  assert.ok(heard.every((level, i) => i === 0 || level <= heard[i - 1]));
  assert.ok(heard[39] > 0 && heard[39] < .25);
  const pauses = Array.from({ length: 12 }, (_, calls) => alarmPause(calls));
  assert.ok(pauses.every((pause, i) => i === 0 || pause >= pauses[i - 1]));
  assert.ok(pauses[0] < 2000 && pauses[11] <= 10000, 'the alarm steps back but never gives up');
});

test('returning from a pause starts a new pulse instead of carrying over the old countdown', async t => {
  const { device, sound } = await openRoom(t);
  sound.update(16, 80, false);
  sound.scene('ward', 'hold');
  sound.update(16, 80, false);
  device.advance(.3);
  sound.update(16, 80, false);
  assert.equal(device.notes.length, 1);
  sound.scene('ward', 'play');
  await device.settle();
  sound.update(16, 80, false);
  assert.equal(device.notes.length, 2);
});

test('a browser without Web Audio gets a clear silent-mode status and can keep playing', async t => {
  replaceGlobal(t, 'window', {});
  const sound = new AudioSystem();
  await sound.toggle();
  sound.scene('ward', 'play');
  sound.cue('tool-contact');
  sound.update(100, 80, false);
  assert.equal(audioIssue(), 'unsupported');
  assert.equal(sound.muted, true);
  sound.dispose();
  assert.equal(audioIssue(), null);
});

test('missing music leaves the monitor active, avoids retries on volume drag and loads on request', async t => {
  let online = false;
  const { device, sound } = await openRoom(t, { online: () => online });
  assert.equal(audioIssue(), 'track');
  for (let i = 1; i <= 10; i++) sound.setVolume(i / 10);
  await device.settle();
  assert.equal(device.downloads, 1);
  sound.update(16, 80, false);
  assert.equal(device.notes.length, 1);
  await sound.toggle();
  online = true;
  await sound.toggle();
  await device.settle();
  assert.equal(audioIssue(), null);
  assert.equal(device.downloads, 2);
  assert.equal(device.playing.length, 1);
});

test('the room carries the course music on without a tap only where the browser already allows it', async t => {
  const shelf = new Map<string, string>();
  replaceGlobal(t, 'sessionStorage', { getItem: (key: string) => shelf.get(key) ?? null, setItem: (key: string, value: string) => shelf.set(key, value), removeItem: (key: string) => shelf.delete(key) });
  const device = installAudio(t);
  const arrive = async () => {
    const sound = new AudioSystem();
    sound.scene('ward', 'play');
    const on = await sound.carryOn();
    await device.settle();
    return { sound, on };
  };
  const first = await arrive();
  assert.equal(first.on, false, 'nothing was playing on the page before');
  assert.equal(device.devices, 0);
  await first.sound.toggle();
  await device.settle();
  device.advance(12);
  first.sound.leave();
  assert.equal(device.master.value, 0, 'the last bar fades under the page turn');
  first.sound.dispose();
  const second = await arrive();
  assert.equal(second.on, true);
  assert.equal(second.sound.muted, false);
  assert.ok(Math.abs(device.pieces[device.pieces.length - 1].offset - 12) < .01, 'at the bar where the last page stopped');
  second.sound.dispose();
});
