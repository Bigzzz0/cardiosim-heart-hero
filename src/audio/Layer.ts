import { Fader } from './Fader';
import { Pen } from './cues';
import { hz, type LayerId } from './score';

/**
 * Four bars of eighth notes over one held C. The ward's own bass keeps walking
 * underneath, so the chords only move in the middle and never argue with it.
 */
const pads = [[48, 55, 63], [48, 56, 63], [48, 53, 60], [48, 55, 62]];
const runs = [[60, 63, 67], [60, 63, 68], [60, 65, 68], [60, 62, 67]];
const warm = [[48, 55, 62, 67], [48, 57, 62, 67], [48, 55, 60, 67], [48, 57, 60, 65]];
const strength: Record<LayerId, number> = { tension: 1.4, pulse: 1.4, warmth: 1.1 };
const bells = [72, 0, 79, 0, 74, 0, 0, 0, 72, 0, 81, 0, 79, 0, 0, 0];

/**
 * Original music written over the track that is already playing, on its beat.
 * It comes and goes by fading, so a scene never starts a new recording.
 */
export class Layer {
  private readonly out: GainNode;
  private readonly fader: Fader;
  private next = 0;
  private stopAt = Infinity;
  private readonly sources = new Set<AudioScheduledSourceNode>();

  /** `origin` is a downbeat on the audio clock, `beat` its length in seconds. */
  constructor(private readonly ctx: BaseAudioContext, destination: AudioNode, readonly id: LayerId,
    private readonly origin: number, private readonly beat: number) {
    this.out = ctx.createGain();
    this.fader = new Fader(this.out.gain, ctx, 0);
    this.out.connect(destination);
    this.next = Math.ceil((ctx.currentTime + .06 - origin) / (beat / 2));
  }

  enter(seconds: number) { this.stopAt = Infinity; this.fader.fade(strength[this.id], seconds, 'power'); }
  leave(seconds: number) { this.fader.fade(0, seconds, 'power'); this.stopAt = this.ctx.currentTime + seconds; }
  get finished() { return this.ctx.currentTime > this.stopAt; }

  /** Writes every note that starts before `until`. Called a little ahead of the beat. */
  write(until: number) {
    for (;; this.next++) {
      const at = this.origin + this.next * this.beat / 2;
      if (at > until || at > this.stopAt) return;
      if (at < this.ctx.currentTime) continue; // the page was asleep: skip, never catch up in a burst
      const step = ((this.next % 32) + 32) % 32;
      this.draw(new Pen(this.ctx, this.out, at, (source, tail) => {
        this.sources.add(source);
        source.onended = () => { source.disconnect(); tail.disconnect(); this.sources.delete(source); };
      }), Math.floor(step / 8), step % 8);
    }
  }

  private draw(pen: Pen, bar: number, eighth: number) {
    const long = this.beat * 4.3;
    if (this.id === 'warmth') {
      if (eighth === 0) for (const note of warm[bar]) {
        pen.tone({ hz: hz(note), length: long, peak: note < 50 ? .1 : .055, attack: .7 });
        pen.tone({ hz: hz(note) * 1.004, length: long, peak: note < 50 ? .05 : .035, attack: .9 });
      }
      const bell = bells[(bar % 2) * 8 + eighth];
      if (bell) pen.bar(hz(bell), 0, .055, .8);
      return;
    }
    const full = this.id === 'tension';
    if (eighth === 0) for (const note of pads[bar]) {
      pen.tone({ hz: hz(note), length: long, peak: full ? .075 : .04, wave: 'triangle', attack: .35 });
      pen.tone({ hz: hz(note) * 1.006, length: long, peak: full ? .05 : .025, attack: .5 });
    }
    const run = runs[bar];
    const note = run[[0, 1, 2, 1, 0, 1, 2, 1][eighth]];
    pen.tone({ hz: hz(note), length: this.beat * .42, peak: (full ? .1 : .05) * (eighth % 4 === 0 ? 1.25 : 1), wave: 'triangle', attack: .004 });
    pen.air({ hz: 6500, length: .03, peak: (full ? .05 : .022) * (eighth % 2 ? 1.3 : .7), type: 'highpass', attack: .001 });
    if (!full) return;
    // A heartbeat under the bar: heard on headphones as a thump, on a tablet as its first overtone.
    if (eighth === 0 || eighth === 4) {
      pen.tone({ hz: 96, to: 46, length: .16, peak: .32, attack: .004 });
      pen.tone({ hz: 192, to: 110, length: .07, peak: .12, attack: .002 });
      pen.tone({ hz: 86, to: 44, at: .21, length: .14, peak: .2, attack: .004 });
    }
  }

  dispose() {
    for (const source of this.sources) { source.onended = null; try { source.stop(); } catch { /* never started */ } source.disconnect(); }
    this.sources.clear();
    this.out.disconnect();
  }
}
