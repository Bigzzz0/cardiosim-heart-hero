import { gameEffectsEnabled, onGameEffectsChange } from './gameEffects';
import { audioIssue, reportAudioIssue } from './audioStatus';
import { reducedMotion } from '../../course/preferences';
import { Mixer } from '../../audio/Mixer';
import { musicEnabled, onMusicChange } from '../../audio/musicChoice';
import { readPlayhead, savePlayhead } from '../../audio/playhead';
import { hz, type Mood } from '../../audio/score';
import type { AudioCue, CueOptions } from '../../audio/cues';

export type { AudioCue, CueOptions } from '../../audio/cues';

/** `play`: the room. `sheet`: a chart lies over it. `hold`: paused, hidden or switched off. */
export type AudioView = 'play' | 'sheet' | 'hold';
type MonitorMode = 'quiet' | 'pulse' | 'alarm';

// Teaching cue for the stethoscope, not a diagnostic recording.
const listeningBeats = 12;
const listeningSpacing = .075;

const muteFade = .07;
const holdFade = .22;
const returnFade = .7;

/** Loud enough to notice a new reading, then a quiet companion instead of a metronome. */
export function pulseLevel(beat: number) {
  if (beat < 6) return 1;
  return Math.max(.16, 1 - (beat - 5) * .21);
}
/** An alarm that has been heard waits longer each time, and never stops calling. */
export function alarmPause(calls: number) {
  if (calls < 3) return 1400;
  return calls < 6 ? 4200 : 9000;
}

export class AudioSystem {
  private context: AudioContext | null = null;
  private mixer: Mixer | null = null;
  private unlocking?: symbol;
  private unsubscribe: (() => void)[] = [];
  private monitorMode: MonitorMode = 'quiet';
  private nextBeat = 0;
  private beats = 0;
  private mood: Mood = 'ward';
  private view: AudioView = 'hold';
  private sleep?: ReturnType<typeof setTimeout>;
  private resting = false;
  private trackFailed = false;
  private probing = false;
  heardAt = 0;
  muted = true;
  volume = .22;

  private get audible() { return !this.muted && this.view !== 'hold' && this.volume > 0; }
  private get running() { return this.context?.state === 'running' && !this.resting; }

  private build(context: AudioContext) {
    this.mixer?.dispose();
    this.context = context;
    this.mixer = new Mixer(context);
    this.mixer.setMusic(musicEnabled());
    this.mixer.onTrack = failed => {
      this.trackFailed = failed;
      // Keep the one-tap device recovery on show if the music fails as well.
      if (audioIssue() !== 'interrupted') reportAudioIssue(failed ? 'track' : null);
    };
    context.onstatechange = () => this.sync();
    this.unsubscribe.forEach(stop => stop());
    this.unsubscribe = [
      onGameEffectsChange(() => {
        if (!gameEffectsEnabled()) this.mixer?.silence('effects');
        // Preview the switch itself, never a clinical sound or a reward.
        else if (this.running && this.audible) this.play('press');
      }),
      onMusicChange(() => this.mixer?.setMusic(musicEnabled())),
    ];
  }

  /** The device stopped by itself: a call, a headset, another app. Not our own rest. */
  private get interrupted() {
    return this.audible && !this.resting && !this.unlocking && !!this.context && this.context.state !== 'running' && this.context.state !== 'closed';
  }

  private sync(seconds = .04) {
    const { mixer, context } = this;
    if (this.probing) return;
    if (this.interrupted) reportAudioIssue('interrupted');
    else if (audioIssue() === 'interrupted') reportAudioIssue(this.trackFailed && musicEnabled() ? 'track' : null);
    if (!mixer || !context) return;
    if (this.sleep !== undefined) { clearTimeout(this.sleep); this.sleep = undefined; }
    if (this.audible) {
      if (this.resting || context.state !== 'running') {
        const waking = this.resting;
        this.resting = false;
        if (waking && context.state !== 'closed') void context.resume().catch(() => { /* The speaker button can retry. */ });
      }
      mixer.setMood(this.mood, this.arrival());
      mixer.behind(this.view === 'sheet');
      mixer.open(this.volume, seconds);
      return;
    }
    if (this.resting) return;
    const gone = this.muted || !this.volume;
    mixer.open(0, gone ? muteFade : holdFade);
    this.resetMonitor();
    this.rest((gone ? muteFade : holdFade) * 1000 + 15, gone);
  }

  /** Let the fade reach silence, then stop the clock: every note, the listening
   * exercise and the music wait exactly where they are. */
  private rest(wait: number, gone: boolean, checks = 0) {
    this.sleep = setTimeout(() => {
      this.sleep = undefined;
      const { mixer, context } = this;
      if (!mixer || !context) return;
      // A busy phone can run the timer ahead of the sound.
      if (!mixer.quiet && context.state === 'running' && checks < 8) { this.rest(20, gone, checks + 1); return; }
      mixer.silence(gone ? undefined : 'effects');
      this.resting = true;
      if (context.state === 'running') void context.suspend().catch(() => { /* Already asleep. */ });
    }, wait);
  }

  private arrived = false;
  private arrival() {
    if (this.arrived) return undefined;
    this.arrived = true;
    return readPlayhead();
  }

  scene(mood: Mood, view: AudioView = this.view) {
    const returning = this.view === 'hold' && view !== 'hold';
    this.mood = mood;
    this.view = view;
    // The theme comes back at the result: have it ready before the last stage ends.
    if (mood === 'relief' && this.audible) void this.mixer?.load('theme').catch(() => { /* The ward's own piece carries on. */ });
    // A phone interruption can stop the audio clock while the game goes on.
    // Only ask for it back in an unlocked, visible room.
    if (returning && this.audible && !this.resting && this.context && this.context.state !== 'running' && this.context.state !== 'closed')
      void this.context.resume().catch(() => { /* The speaker button can retry. */ });
    this.sync(returning ? returnFade : .04);
  }

  /** After a call or a headset stopped the device, any touch brings the sound back. */
  wake() {
    if (this.interrupted) void this.context!.resume().catch(() => { /* The speaker button can retry. */ });
  }

  mute() {
    this.unlocking = undefined;
    this.muted = true;
    this.sync();
  }

  async toggle(action?: 'retry') {
    // Muting must never wait for a device interruption to finish. A second
    // tap also cancels an unlock the browser has not approved yet.
    if (action === 'retry') {
      // The device can recover between showing the retry button and the tap.
      if (this.muted || this.unlocking || this.view === 'hold' || !this.volume || this.context?.state === 'running') return;
    } else if (!this.muted || this.unlocking) {
      this.mute();
      return;
    }
    if (!this.context || this.context.state === 'closed') {
      const AudioCtx = window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        reportAudioIssue('unsupported');
        return;
      }
      try { this.build(new AudioCtx()); }
      catch (error) {
        reportAudioIssue(this.muted ? 'blocked' : 'interrupted');
        throw error;
      }
    }
    playThroughSilentSwitch();
    if (this.sleep !== undefined) { clearTimeout(this.sleep); this.sleep = undefined; }
    const request = this.unlocking = Symbol();
    try {
      await this.context!.resume();
      if (this.unlocking !== request) return;
      this.unlocking = undefined;
      const starting = this.muted;
      this.muted = false;
      this.resting = false;
      if (this.trackFailed) { this.trackFailed = false; this.mixer?.retryTrack(); }
      reportAudioIssue(null);
      this.sync(starting ? .35 : .04);
    } catch (error) {
      if (this.unlocking === request && this.muted) reportAudioIssue('blocked');
      throw error;
    } finally {
      if (this.unlocking === request) this.unlocking = undefined;
    }
  }

  /**
   * Coming from the course, most browsers let the sound carry on without another
   * tap. Ask once and quietly: a refusal waits for the start button as before.
   */
  async carryOn() {
    const AudioCtx = window.AudioContext;
    if (!AudioCtx || this.context || !this.muted || this.unlocking || !readPlayhead()) return false;
    this.probing = true;
    let context: AudioContext;
    try {
      context = new AudioCtx();
      this.build(context);
      for (let wait = 0; wait < 12 && context.state !== 'running'; wait++) await new Promise(resolve => setTimeout(resolve, 25));
    } catch { return false; }
    finally { this.probing = false; }
    if (context.state !== 'running' || !this.muted || this.unlocking) return false;
    await this.toggle();
    return !this.muted;
  }

  setVolume(value: number) {
    if (!Number.isFinite(value)) return;
    this.volume = Math.max(0, Math.min(1, value));
    this.sync();
  }

  private play(kind: Exclude<AudioCue, 'auscultation'>, options?: CueOptions) {
    // The folder note lands after its flight, or at once with reduced motion.
    if (this.mixer?.cue(kind, options, reducedMotion() ? .06 : .45)) this.heardAt++;
  }

  cue(kind: AudioCue, options?: CueOptions) {
    if (!this.running || !this.audible) return;
    if (kind === 'auscultation') { this.listen(); return; }
    if (gameEffectsEnabled()) this.play(kind, options);
  }

  private listen() {
    const { mixer } = this;
    if (!mixer) return;
    mixer.silence('patient');
    // Everything else steps back, as it does with a stethoscope in your ears.
    mixer.duck(.22, listeningBeats * listeningSpacing + .25);
    const pen = mixer.pen('patient');
    for (let i = 0; i < listeningBeats; i++)
      pen.tone({ hz: 120 + ((i * 71) % 170), at: i * listeningSpacing, length: .06, peak: .2, attack: .006 });
  }

  private resetMonitor() {
    this.monitorMode = 'quiet';
    this.nextBeat = 0;
    this.mixer?.silence('monitor');
  }

  update(delta: number, reading: number | null, alarm: boolean) {
    const mixer = this.mixer;
    if (!mixer || !this.running || !this.audible) return;
    const pulse = reading !== null && Number.isFinite(reading) && reading > 0 ? reading : null;
    const mode: MonitorMode = alarm ? 'alarm' : pulse === null ? 'quiet' : 'pulse';
    if (mode !== this.monitorMode) {
      // A new reading or alarm must not inherit the countdown of the one before.
      mixer.silence('monitor');
      this.monitorMode = mode;
      this.nextBeat = 0;
      this.beats = 0;
    }
    if (mode === 'quiet') return;
    this.nextBeat -= delta;
    if (this.nextBeat > 0) return;
    const pen = mixer.pen('monitor');
    // The monitor is in tune with the room, so the two never fight.
    if (mode === 'alarm') {
      const level = this.beats < 3 ? 1 : .5;
      [0, .17, .34].forEach((at, i) => pen.tone({ hz: hz(i === 1 ? 84 : 79), at, length: .12, peak: .1 * level, attack: .008 }));
      this.nextBeat = alarmPause(this.beats);
    } else {
      pen.tone({ hz: hz(79), length: .075, peak: .085 * pulseLevel(this.beats), attack: .006 });
      // At most three a second, whatever number arrives.
      this.nextBeat = Math.max(330, 60000 / pulse!);
    }
    this.beats++;
  }

  /** Remember the bar before the page closes and let the last sound fade under the turn. */
  leave() {
    if (this.audible) savePlayhead(this.mixer?.position() ?? null);
    this.mixer?.open(0, .06);
  }

  /** The page stayed after all, or came back from the browser's history. */
  comeBack() { this.sync(.3); }

  dispose() {
    reportAudioIssue(null);
    this.unsubscribe.forEach(stop => stop());
    this.unsubscribe = [];
    this.unlocking = undefined;
    this.muted = true;
    this.view = 'hold';
    if (this.sleep !== undefined) clearTimeout(this.sleep);
    this.sleep = undefined;
    this.monitorMode = 'quiet';
    this.mixer?.dispose();
    this.mixer = null;
    if (this.context) this.context.onstatechange = null;
    if (this.context && this.context.state !== 'closed') {
      void this.context.close().catch(() => { /* Already released by the browser. */ });
    }
    this.context = null;
  }
}

/** iPhone and iPad treat web sound as a ringtone unless told that this page is a player. */
export function playThroughSilentSwitch() {
  const session = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) try { session.type = 'playback'; } catch { /* Not supported on this version. */ }
}
