import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { AudioSystem } from '../systems/AudioSystem';
import { makeTexture } from '../systems/uiTextures';
import { setGameEffects } from '../systems/gameEffects';
import { audioIssue } from '../systems/audioStatus';

function replaceGlobal(t: TestContext, key: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { value, configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, key, original);
    else Reflect.deleteProperty(globalThis, key);
  });
}

class Param {
  value = 1;
  smoothed = false;
  cancelScheduledValues() {}
  setValueAtTime(value: number) { this.value = value; this.smoothed = false; }
  setTargetAtTime(value: number) { this.value = value; this.smoothed = true; }
  exponentialRampToValueAtTime() {}
  linearRampToValueAtTime() {}
}

function installAudio(t: TestContext, resume = async () => {}, useStreamGain = false) {
  let resumes = 0;
  let closes = 0;
  const levels: Param[] = [];
  let now = 0;
  const notes: { hz: number; at: number }[] = [];
  let samples = 0;
  let cancelled = 0;
  let disconnectedGains = 0;
  let active: Context;
  class Context {
    state = 'running';
    onstatechange?: () => void;
    constructor() { active = this; }
    get currentTime() { return now; }
    sampleRate = 44100;
    createBuffer(_channels: number, n: number) {
      return { getChannelData: () => new Float32Array(n) };
    }
    createBufferSource() {
      return { connect() {}, disconnect() {}, start() { samples++; }, stop() { cancelled++; } };
    }
    createOscillator() {
      const frequency = new Param();
      return {
        frequency, connect() {}, disconnect() {},
        start(at: number) { notes.push({ hz: frequency.value, at }); },
        stop(at?: number) { if (at === undefined) cancelled++; },
      };
    }
    createMediaElementSource = useStreamGain ? () => ({ connect() {}, disconnect() {} }) : undefined;
    createGain() {
      const gain = new Param();
      levels.push(gain);
      return { gain, connect() {}, disconnect() { disconnectedGains++; } };
    }
    async resume() {
      resumes++;
      await resume();
      if (this.state === 'suspended') {
        this.state = 'running';
        this.onstatechange?.();
      }
    }
    async close() { closes++; }
  }
  replaceGlobal(t, 'window', { webkitAudioContext: Context });
  return {
    levels, notes, advance(seconds: number) { now += seconds; },
    interrupt() { active.state = 'suspended'; active.onstatechange?.(); },
    get samples() { return samples; }, get cancelled() { return cancelled; },
    get disconnectedGains() { return disconnectedGains; },
    get resumes() { return resumes; }, get closes() { return closes; },
  };
}

test('a mute gesture is immediate and does not resume an interrupted context', async t => {
  const device = installAudio(t);
  installMedia(t);
  const sound = new AudioSystem();
  sound.scene(false, false);
  await sound.toggle();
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
  installAudio(t, () => ready);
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

test('an explicit mute command cancels a pending unlock without starting a loop', async t => {
  let allow!: () => void;
  const ready = new Promise<void>(resolve => { allow = resolve; });
  installAudio(t, () => ready);
  const tracks = installMedia(t);
  const sound = new AudioSystem();
  t.after(() => sound.dispose());
  sound.scene(false, false);
  const unlocking = sound.toggle();
  sound.mute();
  sound.mute();
  allow();
  await unlocking;
  assert.equal(sound.muted, true);
  assert.equal(tracks.length, 0);
  await sound.toggle();
  assert.equal(sound.muted, false);
  assert.equal(tracks.length, 1);
});

test('blocked activation leaves controls muted and can be retried', async t => {
  let blocked = true;
  installAudio(t, async () => { if (blocked) throw new Error('blocked'); });
  const sound = new AudioSystem();
  await assert.rejects(sound.toggle(), /blocked/);
  assert.equal(audioIssue(), 'blocked');
  assert.equal(sound.muted, true);
  blocked = false;
  await sound.toggle();
  assert.equal(audioIssue(), null);
  assert.equal(sound.muted, false);
  sound.dispose();
});

function installMedia(t: TestContext, playable = () => true) {
  const tracks: Track[] = [];
  class Track extends EventTarget {
    loop = false;
    paused = true;
    volume = 1;
    released = false;
    constructor(public src: string) { super(); tracks.push(this); }
    attempts = 0;
    async play() {
      this.attempts++;
      if (!playable()) throw new Error('stream unavailable');
      this.paused = false;
    }
    pause() { this.paused = true; }
    removeAttribute(key: string) { if (key === 'src') this.src = ''; }
    load() { this.released = !this.src; }
  }
  replaceGlobal(t, 'Audio', Track);
  return tracks;
}

test('a muted mount allocates no loop, volume zero pauses, disposed tracks release their buffers', async t => {
  installAudio(t);
  const tracks = installMedia(t);
  const sound = new AudioSystem();
  sound.scene(false, true);
  sound.scene(true, false);
  assert.equal(tracks.length, 0);
  await sound.toggle();
  assert.match(tracks[0].src, /emergency.mp3$/);
  sound.setVolume(0);
  assert.equal(tracks[0].paused, true);
  sound.setVolume(.4);
  assert.equal(tracks[0].paused, false);
  assert.equal(tracks.length, 1);
  sound.scene(false, true);
  assert.equal(tracks.length, 1);
  sound.scene(false, false);
  assert.equal(tracks[0].released, true);
  assert.match(tracks[1].src, /room.mp3$/);
  sound.dispose();
  assert.ok(tracks.every(track => track.paused && track.released));
});

test('a muted or superseded recovery fade cannot play a stale room loop', async t => {
  installAudio(t);
  const tracks = installMedia(t);
  const frames = new Map<number, FrameRequestCallback>();
  let serial = 0;
  replaceGlobal(t, 'requestAnimationFrame', (frame: FrameRequestCallback) => {
    frames.set(++serial, frame);
    return serial;
  });
  replaceGlobal(t, 'cancelAnimationFrame', (id: number) => frames.delete(id));
  const sound = new AudioSystem();
  sound.scene(true, false);
  await sound.toggle();
  sound.scene(false, false);
  sound.setVolume(.6);
  assert.equal(serial, 1);
  sound.scene(true, false);
  assert.equal(frames.size, 0);
  assert.equal(tracks.length, 1);
  sound.scene(false, false);
  await sound.toggle();
  assert.equal(frames.size, 0);
  assert.equal(tracks[0].paused, true);
  sound.dispose();
});

test('the stream shares one smoothed master, never applying volume twice, with immediate silence', async t => {
  const { levels } = installAudio(t, undefined, true);
  const tracks = installMedia(t);
  const sound = new AudioSystem();
  sound.scene(false, false);
  await sound.toggle();
  sound.setVolume(.53);
  assert.equal(tracks[0].volume, 1);
  assert.equal(levels[0].value, .53);
  assert.equal(levels[0].smoothed, true);
  assert.equal(levels[1].value, .34);
  sound.setVolume(Number.NaN);
  assert.equal(levels[0].value, .53);
  sound.setVolume(2);
  assert.equal(levels[0].value, 1);
  sound.scene(true, false);
  assert.equal(levels[2].value, .17);
  sound.scene(true, true);
  assert.equal(levels[0].value, 0);
  assert.equal(levels[0].smoothed, false);
  sound.dispose();
});

test('the element fallback still respects master volume and pause', async t => {
  installAudio(t);
  const tracks = installMedia(t);
  const sound = new AudioSystem();
  sound.scene(false, false);
  await sound.toggle();
  sound.setVolume(.5);
  assert.equal(tracks[0].volume, .17);
  sound.scene(false, true);
  assert.equal(tracks[0].volume, 0);
  sound.dispose();
});

test('original UI textures have clean edges, a usable signal and headroom on common devices', () => {
  for (const rate of [22050, 44100, 48000, 96000]) {
    for (const kind of ['lift', 'place', 'paper', 'switch'] as const) {
      const pcm = makeTexture(kind, rate);
      assert.equal(Math.abs(pcm[0]) + Math.abs(pcm[pcm.length - 1]), 0);
      assert.ok(pcm.length <= rate * .22);
      const rms = Math.sqrt(pcm.reduce((sum, v) => sum + v * v, 0) / pcm.length);
      assert.ok(rms > .006 && rms < .06, kind);
      assert.ok(pcm.every(v => Math.abs(v) < .25));
    }
  }
});

test('a burst of drop events sounds once without eating a distinct pickup or the next real drop', async t => {
  const device = installAudio(t);
  installMedia(t);
  const sound = new AudioSystem();
  sound.scene(false, false);
  await sound.toggle();
  for (let i = 0; i < 50; i++) sound.cue('tool-contact');
  sound.cue('tool-pickup');
  assert.equal(device.samples, 2);
  device.advance(.07);
  sound.cue('tool-contact');
  assert.equal(device.samples, 3);
  sound.cue('reward');
  sound.cue('reward');
  assert.equal(device.notes.length, 12);
  sound.scene(false, true);
  assert.equal(device.cancelled, 15);
  assert.equal(device.disconnectedGains, 12, 'Release every reward envelope without waiting for ended');
  sound.scene(false, false);
  sound.cue('tool-contact');
  assert.equal(device.samples, 4);
  sound.dispose();
  assert.equal(device.disconnectedGains, 13, 'Each envelope and the master are disconnected once');
});

test('the reduced-motion preference shortens the folder clasp and the corresponding music dip', async t => {
  const device = installAudio(t);
  replaceGlobal(t, 'document', { documentElement: { classList: { contains: () => true } } });
  const tracks = installMedia(t);
  const sound = new AudioSystem();
  sound.scene(false, false);
  await sound.toggle();
  const baseline = tracks[0].volume;
  sound.cue('file-result');
  assert.equal(device.notes[2].at, .06);
  assert.ok(tracks[0].volume < baseline);
  sound.update(405, null, false);
  assert.equal(tracks[0].volume, baseline);
  sound.dispose();
});

test('switching off effects silences queued rewards, not the monitor, alarm or listening exercise', async t => {
  const device = installAudio(t);
  const tracks = installMedia(t);
  const sound = new AudioSystem();
  t.after(() => { sound.dispose(); setGameEffects(true); });
  sound.scene(true, false);
  await sound.toggle();
  const baseline = tracks[0].volume;
  sound.update(16, 80, true);
  assert.deepEqual(device.notes, [{ hz: 780, at: 0 }, { hz: 620, at: .18 }]);
  sound.cue('reward');
  setGameEffects(false);
  assert.equal(device.cancelled, 12);
  assert.equal(tracks[0].volume, baseline);
  sound.cue('tool-contact');
  sound.cue('error');
  assert.equal(device.notes.length, 14);
  assert.equal(device.samples, 0);
  sound.cue('auscultation');
  assert.equal(device.notes.length, 26);
  sound.update(1100, 80, false);
  assert.equal(device.notes[26].hz, 640);
  setGameEffects(true);
  assert.equal(device.samples, 1);
  assert.equal(device.notes.length, 27, 'The switch preview is not a monitor or achievement cue');
  sound.cue('tool-contact');
  assert.equal(device.samples, 2);
  sound.scene(false, true);
  setGameEffects(false);
  setGameEffects(true);
  assert.equal(device.samples, 2, 'Changing settings while paused stays silent');
});

test('phone interruption drops stale notes, never stacks frozen-clock cues and recovers once visible', async t => {
  const device = installAudio(t);
  const tracks = installMedia(t);
  const sound = new AudioSystem();
  sound.scene(false, false);
  await sound.toggle();
  sound.cue('success');
  device.interrupt();
  assert.equal(device.cancelled, 4);
  assert.equal(tracks[0].paused, true);
  sound.scene(false, true);
  assert.equal(device.resumes, 1);
  assert.equal(audioIssue(), null, 'No interruption prompt when intentionally paused');
  sound.scene(false, false);
  sound.cue('tool-contact');
  sound.update(80, 110, true);
  assert.equal(device.notes.length, 4);
  assert.equal(device.samples, 0);
  await Promise.resolve();
  assert.equal(audioIssue(), null);
  assert.equal(device.resumes, 2);
  assert.equal(tracks[0].paused, false);
  assert.equal(tracks.length, 1);
  sound.dispose();
});

test('a paused listening exercise resumes only its unplayed pulses, with no silent-tab buildup', async t => {
  const device = installAudio(t);
  installMedia(t);
  const sound = new AudioSystem();
  t.after(() => sound.dispose());
  sound.scene(false, false);
  await sound.toggle();
  sound.cue('auscultation');
  const original = device.notes.slice();
  assert.equal(original.length, 12);
  device.advance(.27);
  sound.scene(false, true);
  assert.equal(device.cancelled, 12);
  device.advance(10);
  sound.setVolume(.5);
  sound.scene(false, true);
  assert.equal(device.notes.length, 12);
  sound.scene(false, false);
  const resumed = device.notes.slice(12);
  const remaining = original.filter(note => note.at > .27);
  assert.deepEqual(resumed.map(note => note.hz), remaining.map(note => note.hz));
  for (const [index, note] of resumed.entries())
    assert.ok(Math.abs(note.at - remaining[index].at - 10) < 1e-9);
  sound.setVolume(.4);
  assert.equal(device.notes.length, 12 + remaining.length, 'A volume change must not duplicate the resume');
  device.advance(2);
  sound.scene(false, true);
  sound.scene(false, false);
  assert.equal(device.notes.length, 12 + remaining.length, 'Finished exercises stay finished');
});

test('muting or setting volume to zero discards a suspended listening exercise', async t => {
  const device = installAudio(t);
  installMedia(t);
  const sound = new AudioSystem();
  t.after(() => sound.dispose());
  sound.scene(false, false);
  await sound.toggle();
  for (const silence of ['mute', 'volume']) {
    sound.cue('auscultation');
    const total = device.notes.length;
    device.advance(.25);
    sound.scene(false, true);
    if (silence === 'mute') { await sound.toggle(); await sound.toggle(); }
    else { sound.setVolume(0); sound.setVolume(.45); }
    sound.scene(false, false);
    assert.equal(device.notes.length, total, silence + ' must not bring back a stale listening cue');
  }
});

test('a visible room can retry a device interruption without toggling mute or duplicating its loop', async t => {
  let blocked = false;
  const device = installAudio(t, async () => { if (blocked) throw new Error('blocked'); });
  const tracks = installMedia(t);
  const sound = new AudioSystem();
  t.after(() => sound.dispose());
  sound.scene(false, false);
  await sound.toggle();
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
  assert.equal(tracks[0].paused, true);
  blocked = false;
  await Promise.all([sound.toggle('retry'), sound.toggle('retry')]);
  await sound.toggle('retry'); // stale tap after recovery
  assert.equal(audioIssue(), null);
  assert.equal(sound.muted, false);
  assert.equal(device.resumes, 3);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].paused, false);
});

test('the first valid reading sounds immediately after unknown or invalid monitor data', async t => {
  const device = installAudio(t);
  installMedia(t);
  const sound = new AudioSystem();
  t.after(() => sound.dispose());
  sound.scene(false, false);
  await sound.toggle();
  for (const reading of [null, 0, -1, Infinity, NaN]) sound.update(16, reading, false);
  assert.equal(device.notes.length, 0);
  sound.update(16, 80, false);
  sound.update(749, 80, false);
  assert.deepEqual(device.notes.map(note => note.hz), [640]);
  sound.update(1, 80, false);
  assert.deepEqual(device.notes.map(note => note.hz), [640, 640]);
});

test('alarm changes interrupt only stale monitor tones, never the separate listening exercise', async t => {
  const device = installAudio(t);
  installMedia(t);
  const sound = new AudioSystem();
  t.after(() => sound.dispose());
  sound.scene(false, false);
  await sound.toggle();
  sound.cue('auscultation');
  assert.equal(device.notes.length, 12);
  sound.update(16, 80, false);
  sound.update(16, 80, true);
  assert.deepEqual(device.notes.slice(12).map(note => note.hz), [640, 780, 620]);
  assert.equal(device.cancelled, 1, 'Only the old pulse should stop as the alarm starts');
  sound.update(16, 80, false);
  assert.equal(device.notes[device.notes.length - 1]?.hz, 640);
  assert.equal(device.cancelled, 3, 'The queued second alarm tone should stop on recovery');
  sound.update(16, null, false);
  assert.equal(device.cancelled, 4, 'Disconnecting a reading should stop the remaining pulse');
  assert.equal(device.notes.length, 16);
});

test('returning from a pause starts a new pulse instead of carrying over the old countdown', async t => {
  const device = installAudio(t);
  installMedia(t);
  const sound = new AudioSystem();
  t.after(() => sound.dispose());
  sound.scene(false, false);
  await sound.toggle();
  sound.update(16, 80, false);
  sound.scene(false, true);
  sound.update(16, 80, false);
  assert.equal(device.notes.length, 1);
  sound.scene(false, false);
  sound.update(16, 80, false);
  assert.equal(device.notes.length, 2);
});

test('a browser without Web Audio gets a clear silent-mode status and can keep playing', async t => {
  replaceGlobal(t, 'window', {});
  const sound = new AudioSystem();
  await sound.toggle();
  sound.scene(false, false);
  sound.cue('tool-contact');
  sound.update(100, 80, false);
  assert.equal(audioIssue(), 'unsupported');
  assert.equal(sound.muted, true);
  sound.dispose();
  assert.equal(audioIssue(), null);
});

test('failed ambience leaves the monitor active, avoids retries on volume drag and reloads on request', async t => {
  const device = installAudio(t);
  let online = false;
  const tracks = installMedia(t, () => online);
  const sound = new AudioSystem();
  sound.scene(false, false);
  await sound.toggle();
  assert.equal(audioIssue(), 'track');
  for (let i = 1; i <= 10; i++) sound.setVolume(i / 10);
  assert.equal(tracks[0].attempts, 1);
  sound.update(16, 80, false);
  assert.equal(device.notes[0].hz, 640);
  await sound.toggle();
  online = true;
  await sound.toggle();
  assert.equal(audioIssue(), null);
  assert.ok(tracks[0].released && !tracks[1].paused);
  sound.dispose();
});

test('late stream failure does not silence the monitor, retry on drag, or leak across track changes', async t => {
  const device = installAudio(t);
  const tracks = installMedia(t);
  const sound = new AudioSystem();
  t.after(() => sound.dispose());
  sound.scene(false, false);
  await sound.toggle();
  const room = tracks[0];
  assert.equal(room.paused, false);
  room.dispatchEvent(new Event('error'));
  assert.equal(audioIssue(), 'track');
  assert.equal(room.paused, true);
  sound.setVolume(.5);
  assert.equal(room.attempts, 1);
  sound.update(16, 80, false);
  assert.equal(device.notes[0].hz, 640);

  sound.scene(true, false);
  assert.equal(audioIssue(), null);
  assert.equal(room.released, true);
  assert.equal(tracks[1].paused, false);
  room.dispatchEvent(new Event('error'));
  assert.equal(audioIssue(), null, 'A released room track cannot fail the active emergency track');
});
