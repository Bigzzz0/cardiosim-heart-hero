import { hz, scaleNote, type Key } from './score';

/**
 * Every short sound in the game, drawn from one box: a wooden bar, a soft click
 * and a band of air. All of it is synthesised here, nothing is downloaded.
 */
export type AudioCue = 'tool-pickup' | 'tool-contact' | 'auscultation' | 'file-result' | 'seal-folder'
  | 'success' | 'error' | 'reward'
  // Drag and drop: caught by a slot, sent back to the tray, a run of right answers, a star won.
  | 'snap' | 'return' | 'combo' | 'bonus'
  // Hands-on work and mini-games.
  | 'tick' | 'hurry' | 'whoosh' | 'drip' | 'beat' | 'water' | 'scrub' | 'glass' | 'bubble' | 'count' | 'go'
  // Pages and buttons.
  | 'press' | 'pick' | 'unpick' | 'page' | 'open' | 'close' | 'star' | 'stage' | 'correct' | 'wrong' | 'chat' | 'comfort' | 'crisis';
export type CueOptions = { /** Place in a run, from 0. Raises the pitch of 'combo', 'tick', 'star' and 'count'. */ step?: number };

interface Tone { hz: number; to?: number; at?: number; length: number; peak: number; wave?: OscillatorType; attack?: number; /** Share of the length spent gliding. */ glide?: number }
interface Air { hz: number; to?: number; back?: number; at?: number; length: number; peak: number; type?: BiquadFilterType; q?: number; attack?: number }

const airBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
/** One second of the same quiet noise for every rustle, made once per device. */
function airOf(ctx: BaseAudioContext) {
  let buffer = airBuffers.get(ctx);
  if (buffer) return buffer;
  buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  let seed = 7351;
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    samples[i] = seed / 0x80000000 - 1;
  }
  airBuffers.set(ctx, buffer);
  return buffer;
}

/** Draws notes on a bus. `track` lets the owner stop them early. */
export class Pen {
  constructor(readonly ctx: BaseAudioContext, private readonly out: AudioNode, readonly now: number,
    private readonly track: (source: AudioScheduledSourceNode, tail: AudioNode, from: number) => void = () => {}, private readonly bend = 1, private readonly level = 1) {}

  private envelope(at: number, length: number, peak: number, attack: number) {
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak * this.level, at + Math.min(attack, length * .5));
    gain.gain.exponentialRampToValueAtTime(peak * this.level * .001, at + length * .96);
    gain.gain.linearRampToValueAtTime(0, at + length);
    gain.connect(this.out);
    return gain;
  }

  tone({ hz: from, to = from, at = 0, length, peak, wave = 'sine', attack = .004, glide = .7 }: Tone) {
    const start = this.now + at;
    const source = this.ctx.createOscillator();
    source.type = wave;
    source.frequency.setValueAtTime(from * this.bend, start);
    if (to !== from) source.frequency.exponentialRampToValueAtTime(to * this.bend, start + length * glide);
    const envelope = this.envelope(start, length, peak, attack);
    source.connect(envelope);
    this.track(source, envelope, start);
    source.start(start);
    source.stop(start + length);
  }

  air({ hz: from, to = from, back, at = 0, length, peak, type = 'bandpass', q = .9, attack = .004 }: Air) {
    const start = this.now + at;
    const source = this.ctx.createBufferSource();
    source.buffer = airOf(this.ctx);
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.setValueAtTime(q, start);
    filter.frequency.setValueAtTime(from * this.bend, start);
    if (to !== from) filter.frequency.exponentialRampToValueAtTime(to * this.bend, start + length * (back ? .5 : 1));
    if (back) filter.frequency.exponentialRampToValueAtTime(back * this.bend, start + length);
    const envelope = this.envelope(start, length, peak, attack);
    source.connect(filter);
    filter.connect(envelope);
    this.track(source, envelope, start);
    source.start(start, (from * 13 + at * 7) % .8);
    source.stop(start + length);
  }

  /** A wooden bar with a little glass on top: the voice of everything that goes well. */
  bar(note: number, at: number, peak: number, length = .34) {
    this.tone({ hz: note, at, length, peak, attack: .003 });
    this.tone({ hz: note * 4, at, length: length * .28, peak: peak * .2, attack: .001 });
    this.air({ hz: 2600, at, length: .018, peak: peak * .22, q: .7, attack: .001 });
  }

  shimmer(at: number, peak: number, key: Key, degree = 10) {
    for (let i = 0; i < 4; i++) this.tone({ hz: scaleNote(key, degree + i), at: at + i * .045, length: .3, peak: peak * (1 - i * .16), attack: .002 });
  }
}

interface Sound {
  /** Seconds before the same sound may start again. */
  gap: number;
  /** Set by measurement so the whole family sits together: scripts/measure-sound.mjs. */
  level?: number;
  /** How far, in cents, one play may differ from the last. Nothing tuned varies. */
  vary?: number;
  /** Music steps back only for a moment worth hearing, never for a click. */
  duck?: { level: number; hold: number };
  /** `land` is when a flying note reaches its folder. */
  draw: (pen: Pen, key: Key, step: number, land: number) => void;
}

export const sounds: Record<Exclude<AudioCue, 'auscultation'>, Sound> = {
  press: { gap: .05, level: 5.4, vary: 45, draw: pen => {
    pen.tone({ hz: 560, to: 420, length: .06, peak: .075, wave: 'triangle', attack: .002 });
    pen.air({ hz: 2200, length: .014, peak: .06, attack: .001 });
  } },
  pick: { gap: .04, level: 2.1, draw: (pen, key, step) => {
    pen.bar(scaleNote(key, step % 5), 0, .12, .2);
  } },
  unpick: { gap: .05, level: 3, draw: (pen, key) => {
    pen.tone({ hz: scaleNote(key, 1), to: scaleNote(key, -1), length: .12, peak: .1, wave: 'triangle' });
  } },
  chat: { gap: .08, level: 2.3, vary: 60, draw: pen => {
    pen.tone({ hz: 470, to: 700, length: .085, peak: .12, wave: 'triangle', attack: .006 });
    pen.tone({ hz: 620, to: 840, at: .075, length: .08, peak: .075, wave: 'triangle', attack: .006 });
  } },
  page: { gap: .12, level: 1.4, vary: 90, draw: pen => {
    pen.air({ hz: 1500, to: 3400, back: 1900, length: .2, peak: .17, q: .6, attack: .05 });
    pen.air({ hz: 2600, at: .13, length: .05, peak: .1, q: .8 });
  } },
  open: { gap: .15, level: 1.6, draw: (pen, key) => {
    pen.air({ hz: 700, to: 2400, length: .22, peak: .12, q: .7, attack: .08 });
    pen.bar(scaleNote(key, 0), .05, .07, .22);
    pen.bar(scaleNote(key, 3), .11, .08, .28);
  } },
  close: { gap: .15, level: 1.8, draw: (pen, key) => {
    pen.air({ hz: 2200, to: 650, length: .2, peak: .11, q: .7, attack: .03 });
    pen.bar(scaleNote(key, 0), .05, .07, .22);
  } },

  'tool-pickup': { gap: .055, level: 1.8, vary: 50, draw: pen => {
    pen.tone({ hz: 300, to: 520, length: .11, peak: .15, wave: 'triangle', attack: .006 });
    pen.air({ hz: 3000, length: .03, peak: .06, attack: .002 });
  } },
  // The same whether or not the placement will be right once it is checked.
  'tool-contact': { gap: .055, level: 1.4, vary: 50, draw: pen => {
    pen.tone({ hz: 250, to: 150, length: .1, peak: .26, attack: .002 });
    pen.tone({ hz: 760, to: 520, length: .035, peak: .07, wave: 'triangle', attack: .001 });
    pen.air({ hz: 1700, length: .02, peak: .11, attack: .001 });
  } },
  snap: { gap: .05, level: 2.6, vary: 25, draw: pen => {
    pen.air({ hz: 3600, length: .012, peak: .2, attack: .001 });
    pen.tone({ hz: 1250, to: 1720, length: .045, peak: .1, wave: 'triangle', attack: .001 });
    pen.tone({ hz: 330, to: 210, at: .008, length: .07, peak: .16, attack: .002 });
  } },
  return: { gap: .1, level: 2.2, vary: 30, draw: pen => {
    pen.air({ hz: 1500, to: 480, length: .24, peak: .13, q: .8, attack: .05 });
    pen.tone({ hz: 460, to: 250, length: .16, peak: .12, wave: 'triangle' });
    pen.tone({ hz: 230, to: 300, at: .17, length: .09, peak: .13, attack: .003 });
  } },

  combo: { gap: .08, level: 1.8, draw: (pen, key, step) => {
    const rise = Math.min(9, Math.max(0, step));
    pen.bar(scaleNote(key, rise), 0, .17, .3);
    if (rise >= 2) pen.bar(scaleNote(key, rise + 2), .055, .1, .26);
    if (rise >= 4) pen.shimmer(.1, .045, key, rise + 5);
  } },
  bonus: { gap: .3, level: 1.6, duck: { level: .72, hold: .45 }, draw: (pen, key) => {
    [2, 4, 7].forEach((degree, i) => pen.bar(scaleNote(key, degree), i * .075, .16, .36));
    pen.shimmer(.2, .06, key, 9);
  } },
  star: { gap: .09, level: 1.3, draw: (pen, key, step) => {
    pen.bar(scaleNote(key, [2, 4, 7][Math.min(2, Math.max(0, step))]), 0, .19, .55);
    pen.shimmer(.03, .05, key, 9 + Math.min(2, step));
  } },
  success: { gap: .12, level: 1.45, draw: (pen, key) => {
    pen.bar(scaleNote(key, 3), 0, .15, .24);
    pen.bar(scaleNote(key, 5), .085, .18, .42);
  } },
  correct: { gap: .12, level: 1.6, draw: (pen, key) => {
    pen.bar(scaleNote(key, 2), 0, .13, .2);
    pen.bar(scaleNote(key, 5), .07, .15, .34);
  } },
  // Two low knocks that say "try again", nothing like the monitor alarm.
  error: { gap: .12, level: 2.35, draw: pen => {
    pen.tone({ hz: 330, to: 262, length: .15, peak: .2, wave: 'triangle' });
    pen.tone({ hz: 247, to: 196, at: .1, length: .2, peak: .2, wave: 'triangle' });
    pen.air({ hz: 700, length: .03, peak: .1 });
  } },
  wrong: { gap: .12, level: 2.6, draw: pen => {
    pen.tone({ hz: 294, to: 262, length: .13, peak: .13, wave: 'triangle' });
    pen.tone({ hz: 233, to: 208, at: .09, length: .18, peak: .13, wave: 'triangle' });
  } },
  // The note flies into the folder first, so the stamp waits for it to land.
  'file-result': { gap: .1, level: 1.4, draw: (pen, key, _step, land) => {
    pen.air({ hz: 1400, to: 3000, back: 1800, length: .2, peak: .13, q: .6, attack: .05 });
    pen.tone({ hz: 240, to: 150, at: land, length: .09, peak: .22, attack: .002 });
    pen.bar(scaleNote(key, 3), land + .02, .14, .24);
    pen.bar(scaleNote(key, 5), land + .1, .15, .4);
  } },
  'seal-folder': { gap: .1, level: 1.5, duck: { level: .75, hold: .9 }, draw: (pen, key, _step, land) => {
    pen.air({ hz: 1400, to: 3000, back: 1800, length: .2, peak: .13, q: .6, attack: .05 });
    pen.tone({ hz: 220, to: 130, at: land, length: .12, peak: .27, attack: .002 });
    pen.air({ hz: 2800, at: land + .05, length: .016, peak: .16, attack: .001 });
    [3, 5, 7].forEach((degree, i) => pen.bar(scaleNote(key, degree), land + .04 + i * .085, .16, .42));
  } },
  stage: { gap: .5, level: 1.4, duck: { level: .62, hold: .9 }, draw: (pen, key) => {
    [0, 2, 3].forEach((degree, i) => pen.bar(scaleNote(key, degree), i * .1, .15, .3));
    [5, 7, 8].forEach(degree => pen.bar(scaleNote(key, degree), .32, .115, .8));
    pen.shimmer(.42, .045, key, 10);
  } },
  reward: { gap: 1.2, level: 1.2, duck: { level: .5, hold: 1.5 }, draw: (pen, key) => {
    [0, 2, 3, 5].forEach((degree, i) => pen.bar(scaleNote(key, degree), i * .11, .16, .36));
    pen.bar(scaleNote(key, 3), .5, .14, .3);
    [5, 7, 8, 10].forEach((degree, i) => pen.bar(scaleNote(key, degree), .64 + i * .012, .115, 1.15));
    pen.tone({ hz: scaleNote(key, -5), at: .64, length: 1.1, peak: .16 });
    pen.shimmer(.8, .055, key, 11);
    pen.shimmer(1.05, .035, key, 12);
  } },
  comfort: { gap: .4, level: 1.3, draw: (pen, key) => {
    pen.tone({ hz: 118, to: 82, length: .17, peak: .3, attack: .008 });
    pen.tone({ hz: 108, to: 76, at: .2, length: .19, peak: .2, attack: .008 });
    [0, 2, 5].forEach((degree, i) => pen.tone({ hz: scaleNote(key, degree), at: .1 + i * .1, length: .7, peak: .08, attack: .05 }));
  } },
  crisis: { gap: 1, level: 0.88, duck: { level: .35, hold: 1.1 }, draw: (pen, key) => {
    pen.tone({ hz: 150, to: 44, length: .85, peak: .5, attack: .004 });
    pen.tone({ hz: 300, to: 96, length: .4, peak: .18, wave: 'triangle' });
    pen.air({ hz: 500, to: 2600, back: 400, length: 1, peak: .14, q: .7, attack: .35 });
    // Rising, not wailing: two close notes that want to go somewhere.
    pen.tone({ hz: hz(key.root - 1), to: hz(key.root), at: .12, length: .95, peak: .085, wave: 'triangle', attack: .3 });
    pen.tone({ hz: hz(key.root + 3), at: .12, length: .95, peak: .07, wave: 'triangle', attack: .3 });
  } },

  tick: { gap: .03, level: 3.9, vary: 15, draw: (pen, _key, step) => {
    pen.tone({ hz: 1050 * 2 ** (Math.min(12, step) / 24), to: 860, length: .03, peak: .13, wave: 'triangle', attack: .001 });
    pen.air({ hz: 4200, length: .008, peak: .08, attack: .001 });
  } },
  // Time is running out: two quick wooden ticks, nothing like the monitor.
  hurry: { gap: .4, level: 2, draw: (pen, key) => {
    [0, .13].forEach(at => pen.bar(scaleNote(key, 7), at, .15, .12));
  } },
  whoosh: { gap: .1, level: 1.7, vary: 120, draw: pen => {
    pen.air({ hz: 420, to: 2100, back: 700, length: .32, peak: .21, q: .8, attack: .13 });
  } },
  drip: { gap: .04, level: 2.3, vary: 180, draw: pen => {
    pen.tone({ hz: 620, to: 1350, length: .07, peak: .15, attack: .002, glide: .9 });
    pen.tone({ hz: 980, to: 1750, at: .06, length: .05, peak: .05, attack: .002, glide: .9 });
  } },
  bubble: { gap: .05, level: 2, vary: 260, draw: pen => {
    pen.tone({ hz: 360, to: 880, length: .085, peak: .16, attack: .004, glide: .9 });
    pen.air({ hz: 2600, at: .075, length: .014, peak: .07, attack: .001 });
  } },
  beat: { gap: .08, level: 0.9, draw: pen => {
    pen.tone({ hz: 112, to: 58, length: .13, peak: .42, attack: .004 });
    // The knock a tablet speaker can carry; the thump under it is for headphones.
    pen.tone({ hz: 360, to: 210, length: .07, peak: .15, wave: 'triangle', attack: .002 });
    pen.tone({ hz: 98, to: 52, at: .17, length: .12, peak: .26, attack: .004 });
  } },
  // Long soft edges: calling it again while it runs reads as one tap left open.
  water: { gap: .2, level: 1.1, vary: 140, draw: pen => {
    pen.air({ hz: 1100, to: 1500, back: 1000, length: .62, peak: .13, q: .5, attack: .2 });
    pen.air({ hz: 3800, length: .55, peak: .045, q: .7, attack: .2 });
    pen.tone({ hz: 520, to: 860, at: .14, length: .07, peak: .035 });
    pen.tone({ hz: 430, to: 760, at: .33, length: .07, peak: .03 });
  } },
  scrub: { gap: .09, level: 3.2, vary: 90, draw: (pen, _key, step) => {
    const up = step % 2 === 0;
    pen.air({ hz: up ? 1700 : 2500, to: up ? 2700 : 1500, length: .1, peak: .16, q: 1.1, attack: .03 });
  } },
  glass: { gap: .2, level: 2.2, vary: 40, draw: pen => {
    pen.air({ hz: 5200, length: .02, peak: .26, q: .5, attack: .001 });
    pen.tone({ hz: 640, to: 300, length: .03, peak: .2, wave: 'triangle', attack: .001 });
    [2480, 3710, 5230].forEach((partial, i) => pen.tone({ hz: partial, at: .004, length: .26 - i * .06, peak: .055 / (i + 1), attack: .001 }));
  } },
  count: { gap: .2, level: 1.5, draw: (pen, key, step) => {
    pen.bar(scaleNote(key, Math.min(2, Math.max(0, step))), 0, .19, .22);
  } },
  go: { gap: .3, level: 1.3, draw: (pen, key) => {
    [3, 5, 7].forEach(degree => pen.bar(scaleNote(key, degree), 0, .13, .5));
    pen.air({ hz: 900, to: 3200, length: .25, peak: .1, q: .7, attack: .08 });
  } },
};
