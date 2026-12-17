import { gameEffectsEnabled, onGameEffectsChange } from './gameEffects';
import { audioIssue, reportAudioIssue } from './audioStatus';
import { reducedMotion } from '../../course/preferences';
import { makeTexture, type Texture } from './uiTextures';

// Original game cues, not diagnostic recordings. The room and emergency loops
// are streamed separately so the first pickup never waits for a file to decode.
export type AudioCue = 'tool-pickup' | 'tool-contact' | 'auscultation' | 'file-result' | 'seal-folder'
  | 'success' | 'error' | 'reward';

// Several engine events can describe the same physical drop. Collapse only
// identical interface cues, never the live monitor or the listening exercise.
const spacing = {
  'tool-pickup': .055, 'tool-contact': .055, 'file-result': .1, 'seal-folder': .1,
  success: .12, error: .12, reward: 1.16,
};
type Channel = 'game' | 'patient' | 'monitor';
type MonitorMode = 'quiet' | 'pulse' | 'alarm';
const listeningBeats = 12;
const listeningSpacing = .075;
const listeningDuckMs = 1100;

export class AudioSystem {
  private context: AudioContext | null = null;
  private unlocking?: symbol;
  private gain: GainNode | null = null;
  private voices = new Map<AudioScheduledSourceNode, { channel: Channel; envelope?: GainNode }>();
  private unsubscribeEffects?: () => void;
  private textures = new Map<Texture, AudioBuffer>();
  private lastCue = new Map<AudioCue, number>();
  private monitorMode: MonitorMode = 'quiet';
  private nextBeat = 0;
  private music?: HTMLAudioElement;
  private failedTrack = false;
  private musicSource?: MediaElementAudioSourceNode;
  private musicGain?: GainNode;
  private track = '';
  private requestedTrack: 'emergency' | 'room' = 'room';
  private suspended = true;
  private fade?: number;
  private level = 1;
  private duckMs = 0;
  private effectsDuckMs = 0;
  private listening?: { offset: number; startedAt: number | null };
  muted = true;
  volume = .22;

  private failTrack(node: EventTarget | null) {
    if (node !== this.music || this.failedTrack || this.muted || this.suspended || !this.volume) return;
    this.failedTrack = true;
    this.music?.pause();
    // Keep the one-tap device recovery available if the stream also fails.
    if (audioIssue() !== 'interrupted') reportAudioIssue('track');
  }

  private onTrackError = (event: Event) => this.failTrack(event.currentTarget);

  private play(node: HTMLAudioElement) {
    // A misconfigured or offline stream must not flood the network on every
    // volume change, silence the synthesized monitor, or fail a future track.
    if (this.failedTrack) return;
    void node.play().catch(error => {
      if (error?.name !== 'AbortError') this.failTrack(node);
    });
  }

  private setGain(node: GainNode, value: number) {
    if (!this.context) return;
    const now = this.context.currentTime;
    node.gain.cancelScheduledValues(now);
    // A tiny slew avoids zipper noise while dragging. Silence is immediate,
    // even if the audio clock is suspended with an old ramp still pending.
    if (value === 0) node.gain.setValueAtTime(0, now);
    else node.gain.setTargetAtTime(value, now, .012);
  }

  private mixMusic() {
    if (!this.music) return;
    // The emergency loop already contains a loud siren. Leave room for the
    // live monitor and let the backing track recover gently after a cue.
    const backing = this.track === 'emergency' ? .17 : .34;
    const duck = 1 - .45 * Math.min(1, Math.max(this.duckMs, this.effectsDuckMs) / 320);
    const level = backing * this.level * duck;
    if (this.musicGain) this.setGain(this.musicGain, level);
    else this.music.volume = this.muted || this.suspended ? 0 : this.volume * level;
  }

  private stopFade() {
    if (this.fade !== undefined) cancelAnimationFrame(this.fade);
    this.fade = undefined;
    this.level = 1;
  }

  private releaseTrack() {
    this.failedTrack = false;
    if (audioIssue() === 'track') reportAudioIssue(null);
    if (!this.music) return;
    this.music.removeEventListener('error', this.onTrackError);
    this.music.pause();
    this.musicSource?.disconnect();
    this.musicGain?.disconnect();
    this.musicSource = this.musicGain = undefined;
    this.music.removeAttribute('src');
    this.music.load(); // release buffered audio and any outstanding decode
    this.music = undefined;
    this.track = '';
  }

  private loadTrack() {
    this.releaseTrack();
    this.track = this.requestedTrack;
    this.music = new Audio('/assets/bedside-media/' + this.track + '.mp3');
    // play() reports failure to start; a decode or network break after the
    // stream starts is reported separately by the media element.
    this.music.addEventListener('error', this.onTrackError);
    this.music.loop = true;
    // Mobile browsers may ignore HTMLMediaElement.volume. Prefer one master
    // for the stream and synth, keeping the element fallback for older WebViews.
    if (this.context?.createMediaElementSource && this.gain) {
      try {
        const source = this.context.createMediaElementSource(this.music);
        const trim = this.context.createGain();
        trim.gain.value = 0;
        source.connect(trim);
        trim.connect(this.gain);
        this.musicSource = source;
        this.musicGain = trim;
      } catch { /* A browser may disallow routing a media element. */ }
    }
  }

  private syncMusic() {
    // A slider drag must not restart the recovery fade, and a new emergency
    // must never be replaced by a room track from a stale animation frame.
    if (this.fade !== undefined && this.requestedTrack === 'room') {
      this.mixMusic();
      return;
    }
    this.stopFade();
    if (this.track === 'emergency' && this.requestedTrack === 'room' && !this.music?.paused) {
      const start = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, Math.max(0, (now - start) / 1100));
        const switching = progress >= .5 && this.track !== this.requestedTrack;
        if (switching) this.loadTrack();
        this.level = Math.abs(1 - 2 * progress);
        this.mixMusic();
        if (switching && this.music) this.play(this.music);
        this.fade = progress < 1 ? requestAnimationFrame(step) : undefined;
      };
      this.fade = requestAnimationFrame(step);
      return;
    }
    if (this.track !== this.requestedTrack) this.loadTrack();
    this.mixMusic();
    if (this.music?.paused) this.play(this.music);
  }

  scene(alarm: boolean, suspended: boolean) {
    this.suspended = suspended;
    this.requestedTrack = alarm ? 'emergency' : 'room';
    // A phone interruption can freeze the audio clock independently of the
    // game clock. Only request recovery for an already unlocked, visible room.
    if (!suspended && !this.muted && this.volume && this.context &&
        this.context.state !== 'running' && this.context.state !== 'closed') {
      void this.context.resume().catch(() => { /* Next explicit speaker gesture can retry. */ });
    }
    this.setVolume(this.volume);
  }

  mute() {
    this.unlocking = undefined;
    this.muted = true;
    this.setVolume(this.volume);
  }

  async toggle(action?: 'retry') {
    // Muting must never wait for an OS audio interruption to finish. A second
    // tap also cancels an unlock still pending browser approval.
    if (action === 'retry') {
      // The OS can recover between rendering the retry button and tapping it.
      // A stale retry must never toggle a working speaker or undo a mute.
      if (this.muted || this.unlocking || this.suspended || !this.volume || this.context?.state === 'running') return;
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
      this.releaseTrack();
      try { this.context = new AudioCtx(); }
      catch (error) {
        reportAudioIssue(this.muted ? 'blocked' : 'interrupted');
        throw error;
      }
      this.context.onstatechange = () => this.setVolume(this.volume);
      this.gain = this.context.createGain();
      this.gain.gain.value = 0;
      this.gain.connect(this.context.destination);
    }
    const request = this.unlocking = Symbol();
    try {
      await this.context.resume();
      if (this.unlocking !== request) return;
      if (this.failedTrack) this.releaseTrack();
      reportAudioIssue(null);
      this.unsubscribeEffects ??= onGameEffectsChange(() => {
        if (!gameEffectsEnabled()) {
          this.cancelVoices('game');
          this.mixMusic();
        } else if (this.context?.state === 'running' && !this.muted && !this.suspended && this.volume) {
          // Preview the switch itself, never a clinical sound or a reward.
          this.texture('switch');
        }
      });
      this.muted = false;
      this.setVolume(this.volume);
    } catch (error) {
      if (this.unlocking === request && this.muted) reportAudioIssue('blocked');
      throw error;
    } finally {
      if (this.unlocking === request) this.unlocking = undefined;
    }
  }

  setVolume(value: number) {
    if (!Number.isFinite(value)) return;
    this.volume = Math.max(0, Math.min(1, value));
    const requested = !this.muted && !this.suspended && this.volume > 0;
    const level = requested && this.context?.state === 'running' ? this.volume : 0;
    // The audio clock can stop while the game stays visible. Do not mistake
    // a deliberate pause, hidden tab or zero volume for a device interruption.
    if (requested && !level) reportAudioIssue('interrupted');
    else if (audioIssue() === 'interrupted') reportAudioIssue(this.failedTrack ? 'track' : null);
    if (this.gain) this.setGain(this.gain, level);
    if (!level) {
      this.stopFade();
      if (this.suspended && !this.muted && this.volume) this.pauseListening();
      else this.listening = undefined;
      this.cancelVoices();
      this.resetMonitor();
      this.music?.pause();
      this.mixMusic();
      return;
    }
    this.syncMusic();
    this.playListening();
  }

  private trackVoice(source: AudioScheduledSourceNode, channel: Channel, envelope?: GainNode) {
    this.voices.set(source, { channel, envelope });
    source.onended = () => this.releaseVoice(source);
  }

  private releaseVoice(source: AudioScheduledSourceNode) {
    // A suspended device may not dispatch 'ended' for a cancelled note. Drop
    // both sides of its envelope immediately rather than retaining a graph.
    source.onended = null;
    source.disconnect();
    this.voices.get(source)?.envelope?.disconnect();
    this.voices.delete(source);
  }

  private cancelVoices(scope: Channel | 'all' = 'all') {
    // Cancel even the notes scheduled *after* the pause, e.g. the final clasp.
    for (const [voice, { channel }] of this.voices) {
      if (scope !== 'all' && channel !== scope) continue;
      voice.stop();
      this.releaseVoice(voice);
    }
    if (scope === 'game' || scope === 'all') {
      this.lastCue.clear();
      this.effectsDuckMs = 0;
    }
    if (scope === 'all') this.duckMs = 0;
  }

  private resetMonitor() {
    this.monitorMode = 'quiet';
    this.nextBeat = 0;
  }

  private texture(kind: Texture) {
    if (!this.context || !this.gain) return;
    const ctx = this.context;
    let buffer = this.textures.get(kind);
    if (!buffer) {
      const samples = makeTexture(kind, ctx.sampleRate);
      buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.getChannelData(0).set(samples);
      this.textures.set(kind, buffer);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gain);
    this.trackVoice(source, 'game');
    source.start();
  }

  private tone(hz: number, duration: number, delay = 0) {
    this.synthesize('patient', hz, duration, delay);
  }

  private pauseListening() {
    const listening = this.listening;
    if (!this.context || !listening || listening.startedAt === null) return;
    listening.offset += Math.max(0, this.context.currentTime - listening.startedAt);
    listening.startedAt = null;
    if (listening.offset >= (listeningBeats - 1) * listeningSpacing) this.listening = undefined;
  }

  private playListening() {
    const listening = this.listening;
    if (!this.context || !listening || listening.startedAt !== null) return;
    listening.startedAt = this.context.currentTime;
    // Only schedule pulses that haven't started. Never replay the part the
    // learner already heard or let a cue continue under the pause/chart UI.
    for (let i = 0; i < listeningBeats; i++) {
      const delay = i * listeningSpacing - listening.offset;
      if (delay >= 0) this.tone(120 + ((i * 71) % 170), .06, delay);
    }
    this.duckMs = listeningDuckMs - listening.offset * 1000;
    this.mixMusic();
  }

  private synthesize(channel: Channel, hz: number, duration: number, delay = 0,
    strength = .18, toHz = hz, wave: OscillatorType = 'sine') {
    if (!this.context || !this.gain || this.muted || this.suspended || !this.volume) return;
    const at = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(hz, at);
    if (toHz !== hz) oscillator.frequency.exponentialRampToValueAtTime(toHz, at + duration * .68);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(strength, at + Math.min(.008, duration * .07));
    envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
    oscillator.connect(envelope);
    envelope.connect(this.gain);
    this.trackVoice(oscillator, channel, envelope);
    oscillator.start(at);
    oscillator.stop(at + duration);
  }

  private pluck(hz: number, delay: number, strength: number, duration = .32) {
    this.synthesize('game', hz, duration, delay, strength);
    this.synthesize('game', hz * 2.01, .10, delay, strength * .28);
  }

  private snap(delay = 0) {
    // Short hard contact followed by the softer body of the latch.
    this.synthesize('game', 1540, .032, delay, .12, 620, 'triangle');
    this.synthesize('game', 475, .09, delay + .012, .21, 210);
  }

  cue(kind: AudioCue) {
    if (this.context?.state !== 'running' || this.muted || this.suspended || !this.volume) return;
    if (kind !== 'auscultation') {
      if (!gameEffectsEnabled()) return;
      const now = this.context.currentTime;
      if (now - (this.lastCue.get(kind) ?? -Infinity) < spacing[kind]) return;
      this.lastCue.set(kind, now);
    }
    let duck = 0;
    switch (kind) {
      case 'tool-pickup':
        this.texture('lift');
        break;
      case 'tool-contact':
        // Identical whether or not a placement will be correct when submitted.
        this.texture('place');
        break;
      case 'file-result':
      case 'seal-folder': {
        // Match the assessment note's 460 ms flight, not a render-loop timeout.
        const arrival = reducedMotion() ? .06 : .45;
        this.texture('paper');
        this.pluck(523, 0, .17);
        this.snap(arrival);
        this.pluck(kind === 'seal-folder' ? 1047 : 784, arrival + .022, .20);
        if (kind === 'seal-folder') this.pluck(1319, arrival + .115, .14);
        duck = arrival * 1000 + 340;
        break;
      }
      case 'success':
        this.pluck(440, 0, .16, .23);
        this.pluck(587, .075, .17);
        duck = 470;
        break;
      case 'error':
        // Quiet downward wooden double tap, distinct from the monitor alarm.
        this.synthesize('game', 350, .15, 0, .20, 267, 'triangle');
        this.synthesize('game', 249, .19, .084, .19, 181, 'triangle');
        duck = 410;
        break;
      case 'reward':
        // Expand the same rising fourth heard on completion into a D-major tag.
        [440, 587, 740, 880, 1175].forEach((note, i) =>
          this.pluck(note, i * .105, i === 4 ? .16 : .18, i === 4 ? .74 : .34));
        this.pluck(294, .42, .13, .66);
        duck = 1190;
        break;
      case 'auscultation':
        this.cancelVoices('patient');
        this.listening = { offset: 0, startedAt: null };
        this.playListening();
        return;
    }
    if (duck > this.effectsDuckMs) {
      this.effectsDuckMs = duck;
      this.mixMusic();
    }
  }

  update(delta: number, hr: number | null, alarm: boolean) {
    if (this.context?.state !== 'running' || this.muted || this.suspended || !this.volume) return;
    if (this.duckMs > 0 || this.effectsDuckMs > 0) {
      this.duckMs = Math.max(0, this.duckMs - delta);
      this.effectsDuckMs = Math.max(0, this.effectsDuckMs - delta);
      this.mixMusic();
    }
    const pulse = hr !== null && Number.isFinite(hr) && hr > 0 ? hr : null;
    const mode: MonitorMode = alarm ? 'alarm' : pulse === null ? 'quiet' : 'pulse';
    if (mode !== this.monitorMode) {
      // A new reading or alarm should not inherit silence/countdown from
      // the previous mode. Do not cut off the separate listening exercise.
      this.cancelVoices('monitor');
      this.monitorMode = mode;
      this.nextBeat = 0;
    }
    if (mode === 'quiet') return;
    this.nextBeat -= delta;
    if (this.nextBeat > 0) return;
    this.nextBeat = pulse !== null && mode === 'pulse' ? 60000 / pulse : 1100;
    this.synthesize('monitor', mode === 'alarm' ? 780 : 640, .07);
    if (mode === 'alarm') this.synthesize('monitor', 620, .10, .18);
  }

  dispose() {
    reportAudioIssue(null);
    this.unsubscribeEffects?.();
    this.unsubscribeEffects = undefined;
    this.unlocking = undefined;
    this.listening = undefined;
    this.muted = true;
    this.suspended = true;
    this.stopFade();
    this.cancelVoices();
    this.resetMonitor();
    this.releaseTrack();
    this.textures.clear();
    this.gain?.disconnect();
    if (this.context) this.context.onstatechange = null;
    if (this.context && this.context.state !== 'closed') {
      void this.context.close().catch(() => { /* Already released by the browser. */ });
    }
    this.context = null;
    this.gain = null;
  }
}
