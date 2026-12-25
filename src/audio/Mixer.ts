import { Fader } from './Fader';
import { Layer } from './Layer';
import { Pen, sounds, type AudioCue, type CueOptions } from './cues';
import { behindSheet, keyOf, loopPosition, moods, tracks, type Mood, type TrackId } from './score';

export type Bus = 'effects' | 'patient' | 'monitor';
interface Deck { id: TrackId; source: AudioBufferSourceNode; fader: Fader; gain: GainNode; startedAt: number; offset: number }

/** Long enough to hide a change of piece, short enough to arrive with the screen. */
const crossfade = 1.6;
const ahead = .55;

/** Quiet passages up, loud ones down, straight in the samples: the player never hears the mix move. */
function prepare(ctx: BaseAudioContext, id: TrackId, buffer: AudioBuffer) {
  const { bpm, beats, ride = [] } = tracks[id];
  const at = (beat: number) => Math.round(beat * 60 / bpm * buffer.sampleRate);
  const end = Math.min(buffer.length, at(beats));
  const slope = Math.round(.02 * buffer.sampleRate);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (const [from, to, gain] of ride) {
      const first = at(from), last = Math.min(end, at(to));
      for (let i = Math.max(0, first - slope); i < last; i++) {
        const edge = Math.min(1, (i - first + slope) / slope, (last - i) / slope);
        samples[i] *= 1 + (gain - 1) * Math.max(0, edge);
      }
    }
    const seam = Math.round(.006 * buffer.sampleRate);
    for (let i = 0; i < seam; i++) samples[end - 1 - i] *= i / seam;
  }
  return { buffer, end: end / buffer.sampleRate };
}

function decode(ctx: BaseAudioContext, data: ArrayBuffer) {
  // Older Safari only answers through the callbacks.
  return new Promise<AudioBuffer>((resolve, reject) => {
    const result = ctx.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
    result?.then(resolve, reject);
  });
}

/**
 * One desk for the whole game: music and its layers, interface, patient, monitor,
 * one limiter and one master. Course pages and the patient room both play through it.
 */
export class Mixer {
  private readonly master: GainNode;
  private readonly masterFader: Fader;
  private readonly floor: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly level: Fader;
  private readonly aside: Fader;
  private readonly ducker: GainNode;
  private readonly musicIn: GainNode;
  private readonly buses: Record<Bus, GainNode>;
  private readonly voices = new Map<AudioScheduledSourceNode, { bus: Bus; from: number; tail: AudioNode; gate: GainNode }>();
  private readonly buffers = new Map<TrackId, Promise<{ buffer: AudioBuffer; end: number }>>();
  private readonly failed = new Set<TrackId>();
  private decks: Deck[] = [];
  private layers: Layer[] = [];
  private lastPlayed = new Map<AudioCue, number>();
  private lastBend = 0;
  private duckedUntil = 0;
  private wanted?: TrackId;
  private sheet = false;
  private musicOn = true;
  private timer?: ReturnType<typeof setInterval>;
  private closed = false;
  mood: Mood | null = null;
  onTrack?: (error: boolean) => void;

  constructor(readonly ctx: BaseAudioContext, private readonly fetchTrack = (src: string) => fetch(src).then(response => {
    if (!response.ok) throw new Error('Track unavailable');
    return response.arrayBuffer();
  })) {
    this.master = ctx.createGain();
    this.masterFader = new Fader(this.master.gain, ctx, 0);
    this.master.connect(ctx.destination);
    // The limiter sits before the volume, so the balance is the same at every level.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-5, ctx.currentTime);
    limiter.knee.setValueAtTime(4, ctx.currentTime);
    limiter.ratio.setValueAtTime(20, ctx.currentTime);
    limiter.attack.setValueAtTime(.002, ctx.currentTime);
    limiter.release.setValueAtTime(.14, ctx.currentTime);
    // Browsers add make-up gain to a compressor; take it back out.
    const trim = ctx.createGain();
    trim.gain.setValueAtTime(.78, ctx.currentTime);
    limiter.connect(trim);
    trim.connect(this.master);
    this.floor = ctx.createGain();
    this.floor.connect(limiter);
    this.musicIn = ctx.createGain();
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.setValueAtTime(18000, ctx.currentTime);
    this.tone.Q.setValueAtTime(.3, ctx.currentTime);
    const level = ctx.createGain(), aside = ctx.createGain();
    this.level = new Fader(level.gain, ctx, 0);
    this.aside = new Fader(aside.gain, ctx, 1);
    this.ducker = ctx.createGain();
    this.musicIn.connect(this.tone);
    this.tone.connect(level);
    level.connect(aside);
    aside.connect(this.ducker);
    this.ducker.connect(this.floor);
    const bus = () => { const node = ctx.createGain(); node.connect(this.floor); return node; };
    this.buses = { effects: bus(), patient: bus(), monitor: bus() };
  }

  /** Master level, already faded. `seconds` of 0 still takes a few milliseconds, so nothing clicks. */
  open(volume: number, seconds: number) { this.masterFader.fade(volume, Math.max(.012, seconds)); }
  /** The last fade has reached silence, by the clock of the device itself. */
  get quiet() { return this.masterFader.goal === 0 && this.masterFader.value === 0; }

  load(id: TrackId) {
    let ready = this.buffers.get(id);
    if (!ready) {
      ready = this.fetchTrack(tracks[id].src).then(data => decode(this.ctx, data)).then(buffer => prepare(this.ctx, id, buffer));
      ready.then(() => this.failed.delete(id), () => { this.failed.add(id); this.buffers.delete(id); });
      this.buffers.set(id, ready);
    }
    return ready;
  }

  get current() { return this.decks[this.decks.length - 1]; }
  /** Where the piece is, so the next page can carry on from the same bar. */
  position() {
    const deck = this.current;
    return deck ? { id: deck.id, seconds: loopPosition(deck.id, deck.offset + this.ctx.currentTime - deck.startedAt) } : null;
  }

  setMusic(on: boolean) {
    if (this.musicOn === on) return;
    this.musicOn = on;
    if (!on) this.stopMusic(.35);
    else if (this.mood) { const mood = this.mood; this.mood = null; this.setMood(mood); }
  }

  /** `from` is the bar another page stopped at. */
  setMood(mood: Mood | null, from?: { id: TrackId; seconds: number } | null, seconds = crossfade) {
    if (mood === this.mood) return;
    this.mood = mood;
    if (!mood || !this.musicOn) { this.stopMusic(seconds); return; }
    this.place(seconds);
    this.play(moods[mood].track, seconds, from?.id === moods[mood].track ? from.seconds : moods[mood].start);
    this.layer(seconds);
  }

  /** Something lies over the room. The music steps back and comes forward again; it is never cut. */
  behind(sheet: boolean) {
    if (this.sheet === sheet) return;
    this.sheet = sheet;
    this.place(.45);
  }

  private place(seconds: number) {
    if (!this.mood) return;
    const { level, tone } = moods[this.mood];
    const now = this.ctx.currentTime;
    // The first bar opens at once. Later changes glide, on the ear's own logarithmic scale.
    if (!this.decks.length) this.level.fade(level, 0); else this.level.fade(level, seconds);
    this.aside.fade(this.sheet ? behindSheet.level : 1, seconds);
    this.tone.frequency.cancelScheduledValues(now);
    this.tone.frequency.setTargetAtTime(this.sheet ? Math.min(tone, behindSheet.tone) : tone, now, Math.max(.02, seconds / 4));
  }

  private stopMusic(seconds: number) {
    this.wanted = undefined;
    for (const deck of this.decks) this.fadeOut(deck, seconds);
    this.decks = [];
    for (const layer of this.layers) layer.leave(seconds);
  }

  private fadeOut(deck: Deck, seconds: number) {
    deck.fader.fade(0, seconds, 'power');
    deck.source.onended = () => { deck.source.disconnect(); deck.gain.disconnect(); };
    deck.source.stop(this.ctx.currentTime + seconds + .05);
  }

  private play(id: TrackId, seconds: number, from?: number) {
    this.wanted = id;
    if (this.current?.id === id) return; // the same piece carries on
    this.load(id).then(({ buffer, end }) => {
      if (this.closed || this.wanted !== id || this.current?.id === id) return;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = 0;
      source.loopEnd = end;
      const gain = this.ctx.createGain();
      const fader = new Fader(gain.gain, this.ctx, 0);
      source.connect(gain);
      gain.connect(this.musicIn);
      const offset = loopPosition(id, from ?? 0);
      const deck: Deck = { id, source, gain, fader, startedAt: this.ctx.currentTime, offset };
      source.start(this.ctx.currentTime, offset);
      for (const old of this.decks) this.fadeOut(old, seconds);
      fader.fade(tracks[id].gain, this.decks.length ? seconds : Math.min(seconds, .9), 'power');
      this.decks = [deck];
      this.layer(seconds);
      this.onTrack?.(false);
    }, () => {
      if (this.closed || this.wanted !== id) return;
      this.layer(seconds);
      this.onTrack?.(true);
    });
  }

  /** Try again after a failed download, only when the player asks for sound. */
  retryTrack() {
    if (this.wanted && this.failed.has(this.wanted) && this.musicOn) this.play(this.wanted, crossfade);
  }

  private layer(seconds: number) {
    const id = this.mood && this.musicOn ? moods[this.mood].layer : undefined;
    for (const layer of this.layers) if (layer.id !== id) layer.leave(seconds);
    const running = this.layers.find(layer => layer.id === id && !layer.finished);
    if (running) running.enter(seconds);
    else if (id) {
      const piece = moods[this.mood!].track;
      const track = tracks[piece];
      const deck = this.current?.id === piece ? this.current : undefined;
      // Wait for the piece, so the layer lands on its beat. Without a piece the layer still sets the mood.
      if (!deck && !this.failed.has(piece)) return;
      const layer = new Layer(this.ctx, this.ducker, id, deck ? deck.startedAt - deck.offset : this.ctx.currentTime, 60 / track.bpm);
      layer.enter(seconds);
      this.layers.push(layer);
    }
    if (this.layers.length && this.timer === undefined && typeof setInterval === 'function') this.timer = setInterval(() => this.tick(), 120);
    this.tick();
  }

  /** Writes the next half second of the layers. */
  tick(until = this.ctx.currentTime + ahead) {
    this.layers = this.layers.filter(layer => {
      if (!layer.finished) { layer.write(until); return true; }
      layer.dispose();
      return false;
    });
    if (!this.layers.length && this.timer !== undefined) { clearInterval(this.timer); this.timer = undefined; }
  }

  /** The music leans back for a moment and returns slowly. A second moment extends the first one. */
  duck(level: number, hold: number) {
    const now = this.ctx.currentTime;
    if (now + hold <= this.duckedUntil) return;
    this.duckedUntil = now + hold;
    this.ducker.gain.cancelScheduledValues(now);
    this.ducker.gain.setTargetAtTime(level, now, .05);
    this.ducker.gain.setTargetAtTime(1, now + hold, .28);
  }

  pen(bus: Bus, delay = 0, bend = 1, level = 1) {
    // One gate for the notes of this moment, so they can be closed early without a click.
    const gate = this.ctx.createGain();
    gate.connect(this.buses[bus]);
    return new Pen(this.ctx, gate, this.ctx.currentTime + delay, (source, tail, from) => {
      this.voices.set(source, { bus, from, tail, gate });
      source.onended = () => this.drop(source);
    }, bend, level);
  }

  cue(kind: Exclude<AudioCue, 'auscultation'>, { step = 0 }: CueOptions = {}, land = .45) {
    const sound = sounds[kind];
    const now = this.ctx.currentTime;
    if (now - (this.lastPlayed.get(kind) ?? -Infinity) < sound.gap) return false;
    this.lastPlayed.set(kind, now);
    let bend = 1;
    if (sound.vary) {
      // Walk through five shades instead of rolling dice, so no two neighbours are the same.
      this.lastBend = (this.lastBend + 2) % 5;
      bend = 2 ** ((this.lastBend / 2 - 1) * sound.vary / 1200);
    }
    sound.draw(this.pen('effects', .001, bend, sound.level), keyOf(this.mood ?? 'ward'), step, land);
    if (sound.duck) this.duck(sound.duck.level, sound.duck.hold);
    return true;
  }

  output(bus: Bus): AudioNode { return this.buses[bus]; }

  private drop(source: AudioScheduledSourceNode) {
    source.onended = null;
    source.disconnect();
    const voice = this.voices.get(source);
    this.voices.delete(source);
    if (!voice) return;
    voice.tail.disconnect();
    for (const other of this.voices.values()) if (other.gate === voice.gate) return;
    voice.gate.disconnect();
  }

  /** Stops notes still waiting their turn; one already sounding closes within a few milliseconds. */
  silence(bus?: Bus) {
    const now = this.ctx.currentTime;
    const heard = this.ctx.state === 'running' && !this.quiet;
    for (const [source, voice] of this.voices) {
      if (bus && voice.bus !== bus) continue;
      if (heard && voice.from < now) {
        voice.gate.gain.setTargetAtTime(0, now, .002);
        source.stop(now + .015);
        continue;
      }
      try { source.stop(); } catch { /* already over */ }
      this.drop(source);
    }
    if (!bus || bus === 'effects') this.lastPlayed.clear();
  }

  dispose() {
    this.closed = true;
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    this.silence();
    for (const layer of this.layers) layer.dispose();
    this.layers = [];
    for (const { source, gain } of this.decks) { source.onended = null; try { source.stop(); } catch { /* already over */ } source.disconnect(); gain.disconnect(); }
    this.decks = [];
    this.buffers.clear();
    this.master.disconnect();
  }
}
