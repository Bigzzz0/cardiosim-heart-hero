// Original game cues, not diagnostic recordings. The room and emergency loops
// are streamed separately so the first pickup never waits for a file to decode.
export type AudioCue = 'tool-pickup' | 'tool-contact' | 'auscultation' | 'file-result' | 'seal-folder'
  | 'success' | 'error' | 'reward';

export class AudioSystem {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private voices = new Set<OscillatorNode>();
  private nextBeat = 0;
  private music?: HTMLAudioElement;
  private track = '';
  private suspended = false;
  private fade?: number;
  private level = 1;
  private duckMs = 0;
  muted = true;
  volume = .22;

  private play(node: HTMLAudioElement) {
    void node.play().catch(() => { /* Muted or unsupported media must never block a mission. */ });
  }

  private mixMusic() {
    if (!this.music) return;
    // The emergency loop already contains a loud siren. Leave room for the
    // live monitor and let the backing track recover gently after a cue.
    const backing = this.track === 'emergency' ? .17 : .34;
    const duck = 1 - .45 * Math.min(1, this.duckMs / 320);
    this.music.volume = this.muted || this.suspended ? 0 : this.volume * backing * this.level * duck;
  }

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
      const step = (now: number) => {
        const progress = Math.min(1, Math.max(0, (now - start) / 1100));
        if (progress >= .5 && this.track !== track) {
          loadTrack();
          this.music!.volume = 0;
          this.play(this.music!);
        }
        this.level = Math.abs(1 - 2 * progress);
        this.mixMusic();
        if (progress < 1) this.fade = requestAnimationFrame(step);
      };
      this.fade = requestAnimationFrame(step);
      return;
    }
    this.level = 1;
    if (track !== this.track) loadTrack();
    this.setVolume(this.volume);
    if (suspended || this.muted) this.music?.pause();
    else if (this.music?.paused) this.play(this.music);
  }

  async toggle() {
    if (!this.context) {
      this.context = new AudioContext();
      this.gain = this.context.createGain();
      this.gain.connect(this.context.destination);
    }
    await this.context.resume();
    this.muted = !this.muted;
    this.setVolume(this.volume);
    if (this.muted) this.music?.pause();
  }

  setVolume(value: number) {
    this.volume = Math.max(0, Math.min(1, value));
    const level = this.muted || this.suspended ? 0 : this.volume;
    if (this.gain) this.gain.gain.value = level;
    if (!level) this.cancelVoices();
    this.mixMusic();
  }

  private cancelVoices() {
    // Cancel even the notes scheduled *after* the pause, e.g. the final clasp.
    for (const voice of this.voices) {
      voice.stop();
      voice.disconnect();
    }
    this.voices.clear();
    this.duckMs = 0;
  }

  private tone(hz: number, duration: number, delay = 0, strength = .18, toHz = hz, wave: OscillatorType = 'sine') {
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
    this.voices.add(oscillator);
    oscillator.onended = () => {
      this.voices.delete(oscillator);
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(at);
    oscillator.stop(at + duration);
  }

  private pluck(hz: number, delay: number, strength: number, duration = .32) {
    this.tone(hz, duration, delay, strength);
    this.tone(hz * 2.01, .10, delay, strength * .28);
  }

  private snap(delay = 0) {
    // Short hard contact followed by the softer body of the latch.
    this.tone(1540, .032, delay, .12, 620, 'triangle');
    this.tone(475, .09, delay + .012, .21, 210);
  }

  cue(kind: AudioCue) {
    if (this.muted || this.suspended || !this.volume) return;
    let duck = 0;
    switch (kind) {
      case 'tool-pickup':
        this.tone(320, .10, 0, .18, 890);
        this.tone(880, .055, .022, .068, 1180, 'triangle');
        break;
      case 'tool-contact':
        // Identical whether or not a placement will be correct when submitted.
        this.snap();
        break;
      case 'file-result':
      case 'seal-folder': {
        // Match the assessment note's 460 ms flight, not a render-loop timeout.
        const arrival = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? .06 : .45;
        this.pluck(523, 0, .17);
        this.snap(arrival);
        this.pluck(kind === 'seal-folder' ? 1047 : 784, arrival + .022, .20);
        if (kind === 'seal-folder') this.pluck(1319, arrival + .115, .14);
        duck = 790;
        break;
      }
      case 'success':
        this.pluck(784, 0, .17, .23);
        this.pluck(1047, .075, .18);
        duck = 470;
        break;
      case 'error':
        // Quiet downward wooden double tap, distinct from the monitor alarm.
        this.tone(350, .15, 0, .20, 267, 'triangle');
        this.tone(249, .19, .084, .19, 181, 'triangle');
        duck = 410;
        break;
      case 'reward':
        [523, 659, 784, 1175, 1047].forEach((note, i) =>
          this.pluck(note, i * .105, .21, i === 4 ? .74 : .34));
        this.pluck(392, .42, .14, .66);
        duck = 1190;
        break;
      case 'auscultation':
        for (let i = 0; i < 12; i++) this.tone(120 + ((i * 71) % 170), .06, i * .075);
        duck = 1100;
        break;
    }
    if (duck > this.duckMs) {
      this.duckMs = duck;
      this.mixMusic();
    }
  }

  update(delta: number, hr: number | null, alarm: boolean) {
    if (this.muted || this.suspended || !this.volume) return;
    if (this.duckMs > 0) {
      this.duckMs = Math.max(0, this.duckMs - delta);
      this.mixMusic();
    }
    this.nextBeat -= delta;
    if (this.nextBeat > 0) return;
    this.nextBeat = alarm ? 1100 : hr ? 60000 / hr : 60000;
    if (hr !== null || alarm) this.tone(alarm ? 780 : 640, .07);
    if (alarm) this.tone(620, .10, .18);
  }

  dispose() {
    if (this.fade !== undefined) cancelAnimationFrame(this.fade);
    this.cancelVoices();
    this.music?.pause();
    this.track = '';
    void this.context?.close();
    this.context = null;
    this.gain = null;
  }
}
