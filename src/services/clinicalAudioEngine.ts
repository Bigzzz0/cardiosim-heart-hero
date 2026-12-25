import { useEffect } from 'react';
import { preferences, setPreference } from '../course/preferences';
import { listenForPresses } from '../audio/buttonPress';
import { connectCues, cuesConnected } from '../game/systems/sfx';
import { musicEnabled, onMusicChange } from '../audio/musicChoice';
import { readPlayhead, savePlayhead } from '../audio/playhead';
import type { Mixer } from '../audio/Mixer';
import type { AudioCue, CueOptions } from '../audio/cues';
import type { Mood } from '../audio/score';

type Kind = Exclude<AudioCue, 'auscultation'>;
type Example = 'crepitation' | 's3' | 'stop';

/** When two screens overlap for a moment, the one further down this list decides the music. */
const order: Mood[] = ['study', 'title', 'triumph', 'quiz'];
const gestures = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'] as const;

/**
 * Sound of the course pages. Small on purpose: the desk itself arrives after the
 * page has painted, and the music only once the player has touched something.
 */
class CourseAudio {
  private ctx: AudioContext | null = null;
  private mixer: Mixer | null = null;
  private desk?: Promise<typeof import('../audio/Mixer')>;
  private resting = false;
  private sleep?: number;
  private settle?: number;
  private moods: Mood[] = [];
  private mood: Mood | null = null;
  private arrived = false;
  private waiting?: { kind: Kind; options?: CueOptions; at: number };
  private heard = 0;
  private lastBlip = 0;
  private isMuted = preferences().muted;
  private volume = preferences().volume;
  private examples = new Set<(type: Example) => void>();
  private listening = false;

  /** Nothing is listened to until a course page says it is open. The patient room has its own desk. */
  private start() {
    if (this.listening) return;
    this.listening = true;
    const wake = () => { if (this.wanted && this.ctx?.state !== 'running') this.unlock(); };
    for (const type of gestures) window.addEventListener(type, wake, { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => this.sync(document.hidden ? .15 : .7));
    window.addEventListener('beforeunload', this.leave);
    window.addEventListener('pagehide', this.leave);
    window.addEventListener('pageshow', event => { if (event.persisted) this.sync(.5); });
    onMusicChange(() => this.mixer?.setMusic(musicEnabled()));
    listenForPresses(() => this.cue('press'), () => this.heard);
    // Shared pieces such as the name form play through `playCue`, which the course pages must answer too.
    if (!cuesConnected()) connectCues({ cue: (kind, options) => { if (kind !== 'auscultation') this.cue(kind, options); } });
    // Have the desk ready before the first touch, without racing the first paint.
    const ready = () => window.setTimeout(() => {
      if (!this.wanted) return;
      // Coming back from the patient room, most browsers let the music carry on by itself.
      if (this.moods.length && readPlayhead()) this.unlock();
      else void this.fetchDesk().catch(() => { this.desk = undefined; });
    }, 900);
    if (document.readyState === 'complete') ready();
    else window.addEventListener('load', ready, { once: true });
  }

  private get wanted() { return !this.isMuted && this.volume > 0 && !document.hidden; }

  private fetchDesk() {
    return this.desk ??= import('../audio/Mixer');
  }

  private setUp() {
    void this.fetchDesk().then(({ Mixer }) => {
      if (!this.ctx || this.mixer) return;
      this.mixer = new Mixer(this.ctx);
      this.mixer.setMusic(musicEnabled());
      this.sync(.6);
      const { waiting } = this;
      this.waiting = undefined;
      if (waiting && performance.now() - waiting.at < 500) this.cue(waiting.kind, waiting.options);
    }).catch(() => { this.desk = undefined; /* Offline: the next touch asks again. */ });
  }

  /** Has to run inside a touch or a key press, so the device is opened here and not in the loaded part. */
  private unlock() {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    if (!this.ctx) {
      try { this.ctx = new Context(); } catch { return; }
      this.ctx.onstatechange = () => { if (this.ctx?.state === 'running') this.sync(.4); };
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) try { session.type = 'playback'; } catch { /* Not on this version. */ }
    }
    if (this.wanted) { this.resting = false; void this.ctx.resume().catch(() => { /* Next touch. */ }); }
    if (!this.mixer) this.setUp();
  }

  private sync(seconds = .05) {
    if (this.sleep !== undefined) { window.clearTimeout(this.sleep); this.sleep = undefined; }
    const { ctx, mixer } = this;
    if (!ctx || !mixer) return;
    if (this.wanted) {
      if (this.resting) { this.resting = false; void ctx.resume().catch(() => { /* Next touch. */ }); }
      mixer.setMood(this.mood, this.arrived ? null : readPlayhead());
      if (this.mood) this.arrived = true;
      mixer.open(this.volume, seconds);
      return;
    }
    if (this.resting) return;
    const fade = document.hidden ? .15 : .07;
    mixer.open(0, fade);
    this.rest(fade * 1000 + 15);
  }

  private rest(wait: number, checks = 0) {
    this.sleep = window.setTimeout(() => {
      this.sleep = undefined;
      const { ctx, mixer } = this;
      if (!ctx || !mixer) return;
      // A busy phone can run the timer ahead of the sound.
      if (!mixer.quiet && ctx.state === 'running' && checks < 8) { this.rest(20, checks + 1); return; }
      mixer.silence();
      this.resting = true;
      if (ctx.state === 'running') void ctx.suspend().catch(() => { /* Already asleep. */ });
    }, wait);
  }

  private leave = () => {
    if (this.wanted && this.mixer && this.ctx?.state === 'running') savePlayhead(this.mixer.position());
    this.mixer?.open(0, .06);
    // A cancelled navigation keeps this page: let the sound come back.
    window.setTimeout(() => this.sync(.4), 1500);
  };

  /** A screen says what it feels like for as long as it is open. */
  enter(mood: Mood) {
    this.start();
    this.moods.push(mood);
    this.choose();
    return () => {
      const index = this.moods.lastIndexOf(mood);
      if (index >= 0) this.moods.splice(index, 1);
      this.choose();
    };
  }

  private choose() {
    if (this.settle !== undefined) window.clearTimeout(this.settle);
    // Between two screens there is a moment without either. Wait it out.
    this.settle = window.setTimeout(() => {
      this.settle = undefined;
      this.mood = [...this.moods].sort((a, b) => order.indexOf(b) - order.indexOf(a))[0] ?? null;
      this.sync();
    }, this.moods.length ? 30 : 700);
  }

  cue(kind: Kind, options?: CueOptions) {
    this.heard++;
    if (!this.wanted) return;
    if (!this.mixer) { this.waiting = { kind, options, at: performance.now() }; return; }
    if (this.ctx?.state === 'running' && !this.resting) this.mixer.cue(kind, options, .06);
  }

  setVolume(level: number) {
    this.volume = Math.max(0, Math.min(1, level));
    setPreference({ volume: this.volume });
    this.changed(.05);
  }
  /** The tap on the speaker itself may be the first one of the page. */
  private changed(seconds: number) {
    if (this.wanted && this.ctx?.state !== 'running') this.unlock();
    this.sync(seconds);
  }
  getVolume() { return this.volume; }

  setMuted(muted: boolean) {
    this.isMuted = muted;
    setPreference({ muted });
    this.changed(.35);
  }
  toggleMute() {
    this.setMuted(!this.isMuted);
    return this.isMuted;
  }
  getIsMuted() { return this.isMuted; }

  /** The nurse murmurs while her words appear: a few soft syllables, not one for every letter. */
  playDialogueBlip(index = 0, tone: 'normal' | 'happy' | 'alert' = 'normal') {
    const now = performance.now();
    if (!this.wanted || !this.mixer || this.ctx?.state !== 'running' || this.resting || now - this.lastBlip < 105) return;
    this.lastBlip = now;
    const level = Math.max(.25, 1 - index / 60);
    const pitch = [392, 440, 415, 466, 370][Math.floor(index / 3) % 5] * (tone === 'happy' ? 1.12 : tone === 'alert' ? .92 : 1);
    this.mixer.pen('effects').tone({ hz: pitch, to: pitch * (tone === 'alert' ? .9 : 1.08), length: .075, peak: .055 * level, wave: 'triangle', attack: .014 });
  }

  // Names the first edition's screens still call.
  playHeartBeep(_hz?: number, _seconds?: number) { this.cue('press'); }
  playSuccessChime() { this.cue('success'); }
  startAlarm() { this.cue('crisis'); }
  stopAlarm() { /* The alarm no longer loops. */ }
  playCrepitationSound() { this.example('crepitation'); }
  playS3GallopSound() { this.example('s3'); }
  onAuscultation(callback: (type: Example) => void) {
    this.examples.add(callback);
    return () => { this.examples.delete(callback); };
  }
  private example(type: 'crepitation' | 's3') {
    this.examples.forEach(callback => callback(type));
    if (!this.wanted) return;
    void import('../audio/teachingSounds').then(({ crackles, gallop }) => {
      if (this.mixer && this.ctx) (type === 's3' ? gallop : crackles)(this.ctx, this.mixer.output('patient'));
    });
  }
}

export const clinicalAudio = new CourseAudio();

/** Music of a screen, for as long as it is mounted. */
export function useMusicMood(mood: Mood) {
  useEffect(() => clinicalAudio.enter(mood), [mood]);
}
