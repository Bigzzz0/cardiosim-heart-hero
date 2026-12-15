// Synthesized UI/ambience cues, deliberately not diagnostic recordings.
export type AudioCue = 'tool-pickup' | 'tool-contact' | 'auscultation' | 'success' | 'error' | 'reward';
export class AudioSystem {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private nextBeat = 0;
  private music?: HTMLAudioElement;
  private effect?: HTMLAudioElement;
  private track = '';
  private suspended = false;
  private play(node: HTMLAudioElement) {
    void node.play().catch(() => { /* Muted or unsupported media must never block a mission. */ });
  }
  private fade?: number;
  private level = 1;
  scene(alarm: boolean, suspended: boolean) {
    this.suspended = suspended;
    const track = alarm ? 'emergency' : 'room';
    if (this.fade !== undefined) cancelAnimationFrame(this.fade);
    const loadTrack = () => {
      this.music?.pause();
      this.music = new Audio('/assets/bedside-media/' + track + '.mp3');
      this.music.loop = true;
      this.track = track;
    };
    const recovering = !suspended && !this.muted && this.track === 'emergency' && !alarm && !this.music?.paused;
    if (recovering) {
      const start = performance.now();
      const step = (now:number) => {
        const progress = Math.min(1, Math.max(0, (now - start) / 1100));
        if (progress >= .5 && this.track !== track) {
          loadTrack();
          this.music!.volume = 0;
          this.play(this.music!);
        }
        this.level = Math.abs(1 - 2 * progress);
        this.setVolume(this.volume);
        if (progress < 1) this.fade = requestAnimationFrame(step);
      };
      this.fade = requestAnimationFrame(step);
      return;
    }
    this.level = 1;
    if (track !== this.track) loadTrack();
    this.setVolume(this.volume);
    if (suspended || this.muted) {
      this.music?.pause();
      this.effect?.pause();
    } else if (this.music?.paused) this.play(this.music);
  }
  muted = true;
  volume = .22;
  async toggle() {
    if (!this.context) {
      this.context = new AudioContext(); this.gain = this.context.createGain(); this.gain.connect(this.context.destination);
    }
    await this.context.resume(); this.muted = !this.muted; this.setVolume(this.volume);
  }
  setVolume(value: number) { this.volume = Math.max(0, Math.min(1, value)); if (this.gain) this.gain.gain.value = this.muted || this.suspended ? 0 : this.volume;
    if (this.music) this.music.volume = this.volume * .42 * this.level;
    if (this.effect) this.effect.volume = this.volume;
  }
  private tone(frequency: number, duration: number, delay = 0) {
    if (!this.context || !this.gain || this.muted) return;
    const at = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator(); const envelope = this.context.createGain();
    oscillator.frequency.value = frequency; envelope.gain.setValueAtTime(.001, at); envelope.gain.exponentialRampToValueAtTime(.18, at + .008); envelope.gain.exponentialRampToValueAtTime(.001, at + duration);
    oscillator.connect(envelope); envelope.connect(this.gain); oscillator.start(at); oscillator.stop(at + duration + .02);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
  }
  cue(kind: AudioCue) {
    if (this.muted || this.suspended) return;
    if (kind === 'reward') {
      this.effect?.pause();
      [523,659,784,1047].forEach((note,i) => this.tone(note,.14,i*.16));
      return;
    }
    if (kind !== 'auscultation' && kind !== 'tool-contact') {
      const file = kind === 'success' ? 'correct' : kind === 'error' ? 'retry' : 'click';
      this.effect?.pause();
      this.effect = new Audio('/assets/bedside-media/' + file + '.mp3');
      this.effect.volume = this.volume;
      this.play(this.effect);
      return;
    }
    if (kind === 'tool-contact') { this.tone(560, .035); return; }
    if (kind === 'auscultation') { for (let i = 0; i < 12; i++) this.tone(120 + ((i * 71) % 170), .06, i * .075); }

  }
  update(delta: number, hr: number | null, alarm: boolean) {
    this.nextBeat -= delta;
    if (this.nextBeat > 0) return;
    this.nextBeat = alarm ? 1100 : hr ? 60000 / hr : 60000;
    if (hr !== null || alarm) this.tone(alarm ? 780 : 640, .07);
    if (alarm) this.tone(620, .10, .18);
  }
  dispose() { if (this.fade !== undefined) cancelAnimationFrame(this.fade); this.music?.pause(); this.effect?.pause(); this.track = ''; void this.context?.close(); this.context = null; }
}
