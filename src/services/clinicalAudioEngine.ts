import {preferences,setPreference} from '../course/preferences';
// Clinical Web Audio Synthesizer for CardioSim
// Uses native Web Audio API to create authentic medical sound effects without external assets

class ClinicalAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private isMuted: boolean = preferences().muted;
  private volume: number = preferences().volume; // 0.0 - 1.0
  private alarmInterval: number | null = null;
  private auscultationListeners: ((type: 'crepitation' | 's3' | 'stop') => void)[] = [];
  private bgmAudio: HTMLAudioElement | null = null;
  private bgmSrc: string | null = null;
  private bgmDesired: boolean = false;
  private bgmFadeRaf: number | null = null;
  private bgmUnlockCleanup: (() => void) | null = null;
  private lastDialogueBlipAt: number = 0;

  private initContext() {
    if (!this.ctx) {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioContextClass();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : this.volume * 0.4, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    setPreference({volume:this.volume});
    // In course settings the level and mute switch are independent.
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : this.volume * 0.4, this.ctx.currentTime);
    }
    if (this.bgmAudio && this.bgmDesired) {
      this.clearBgmFade();
      this.bgmAudio.volume = this.isMuted ? 0 : this.getBgmTargetVolume();
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    setPreference({muted});
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(muted ? 0 : this.volume * 0.4, this.ctx.currentTime);
    }
    if (this.bgmAudio) {
      this.bgmAudio.muted = muted;
      if (muted && !this.bgmAudio.paused) {
        this.clearBgmFade();
        this.bgmAudio.pause();
      } else if (!muted && this.bgmDesired && this.bgmAudio.paused) {
        this.attemptBgmPlay();
      }
    }
    if (muted && this.alarmInterval) {
      this.stopAlarm();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.isMuted);
    return this.isMuted;
  }

  public getIsMuted(): boolean {
    return this.isMuted;
  }

  private getBgmTargetVolume(): number {
    return Math.max(0, Math.min(1, this.volume * 0.34));
  }

  private clearBgmFade() {
    if (this.bgmFadeRaf !== null) {
      cancelAnimationFrame(this.bgmFadeRaf);
      this.bgmFadeRaf = null;
    }
  }

  private detachBgmUnlock() {
    if (this.bgmUnlockCleanup) {
      this.bgmUnlockCleanup();
      this.bgmUnlockCleanup = null;
    }
  }

  private fadeBgmTo(targetVol: number, durationMs = 550, onDone?: () => void) {
    const audio = this.bgmAudio;
    if (!audio) {
      onDone?.();
      return;
    }
    this.clearBgmFade();
    const startVol = audio.volume;
    const startTime = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / Math.max(1, durationMs));
      audio.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * progress));
      if (progress < 1) {
        this.bgmFadeRaf = requestAnimationFrame(step);
      } else {
        this.bgmFadeRaf = null;
        onDone?.();
      }
    };
    this.bgmFadeRaf = requestAnimationFrame(step);
  }

  public syncVisibility() {
    if (document.hidden) this.bgmAudio?.pause();
    else if (this.bgmAudio?.paused) this.attemptBgmPlay();
  }

  private attemptBgmPlay() {
    const audio = this.bgmAudio;
    if (document.hidden || !audio || !this.bgmDesired || this.isMuted) return;
    audio.muted = false;
    if (audio.paused) {
      audio.volume = 0;
    }
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          this.detachBgmUnlock();
          if (this.bgmDesired && !this.isMuted) {
            this.fadeBgmTo(this.getBgmTargetVolume(), 650);
          }
        })
        .catch(() => {
          this.attachBgmUnlock();
        });
    } else {
      this.fadeBgmTo(this.getBgmTargetVolume(), 650);
    }
  }

  private attachBgmUnlock() {
    if (this.bgmUnlockCleanup || !this.bgmDesired) return;
    const unlock = () => {
      this.detachBgmUnlock();
      if (this.bgmDesired && !this.isMuted) {
        this.attemptBgmPlay();
      }
    };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach(evt => window.addEventListener(evt, unlock, { passive: true, capture: true }));
    this.bgmUnlockCleanup = () => {
      events.forEach(evt => window.removeEventListener(evt, unlock, { capture: true }));
    };
  }

  public playBgm(src: string) {
    const returningToSameTrack = !this.bgmDesired && this.bgmSrc === src;
    this.bgmDesired = true;
    if (!this.bgmAudio || this.bgmSrc !== src) {
      this.stopBgm(false);
      this.bgmDesired = true;
      this.bgmSrc = src;
      const audio = new Audio(src);
      audio.loop = true;
      audio.preload = 'auto';
      audio.muted = this.isMuted;
      audio.volume = 0;
      this.bgmAudio = audio;
    }
    if (this.isMuted || document.hidden) {
      if (returningToSameTrack) {
        this.clearBgmFade();
        this.bgmAudio.pause();
      }
      return;
    }
    if (this.bgmAudio.paused) this.attemptBgmPlay();
    // Home can reopen the cover before its exit fade pauses the loop. Reuse
    // that playhead but reverse the fade instead of leaving it running at zero.
    else if (returningToSameTrack) this.fadeBgmTo(this.getBgmTargetVolume(), 650);
  }

  public stopBgm(fadeOut = true) {
    this.bgmDesired = false;
    this.detachBgmUnlock();
    const audio = this.bgmAudio;
    if (!audio) return;
    if (fadeOut && !audio.paused) {
      this.fadeBgmTo(0, 380, () => {
        if (!this.bgmDesired && this.bgmAudio === audio) {
          audio.pause();
          audio.currentTime = 0;
        }
      });
      return;
    }
    this.clearBgmFade();
    audio.pause();
    audio.currentTime = 0;
  }

  public onAuscultation(callback: (type: 'crepitation' | 's3' | 'stop') => void) {
    this.auscultationListeners.push(callback);
    return () => {
      this.auscultationListeners = this.auscultationListeners.filter(cb => cb !== callback);
    };
  }

  private notifyAuscultation(type: 'crepitation' | 's3' | 'stop') {
    this.auscultationListeners.forEach(cb => cb(type));
  }

  // 1. Monitor Heart Beep
  public playHeartBeep(freq = 880, duration = 0.08) {
    if (document.hidden || this.isMuted || !this.volume) return;
    try {
      this.initContext();
      if (!this.ctx || !this.masterGain) return;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

      gain.gain.setValueAtTime(0.4, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {
      console.warn('Audio play error:', e);
    }
  }

  // Soft anime VN voice blip (triangle + lowpass formant curve) for dialogue typewriter
  public playDialogueBlip(stepIndex = 0, tone: 'normal' | 'happy' | 'alert' = 'normal') {
    if (document.hidden || this.isMuted || this.volume <= 0) return;
    const nowMs = performance.now();
    if (nowMs - this.lastDialogueBlipAt < 42) return;
    this.lastDialogueBlipAt = nowMs;

    try {
      this.initContext();
      if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

      const scale = [523.25, 587.33, 622.25, 659.25, 698.46];
      const baseFreq = scale[Math.abs(stepIndex * 3 + (stepIndex % 2)) % scale.length];
      const pitchShift = tone === 'happy' ? 1.07 : tone === 'alert' ? 0.94 : 1.0;
      const jitter = ((stepIndex % 5) - 2) * 5;
      const startFreq = baseFreq * pitchShift + jitter;
      const endFreq = tone === 'alert' ? startFreq * 0.88 : startFreq * 1.045;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(180, endFreq), now + 0.045);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1480, now);
      filter.Q.setValueAtTime(1.6, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 0.056);
    } catch {
      // Ignore Web Audio autoplay lock before first user gesture
    }
  }

  // 2. High-Priority ICU Crisis Alarm (Two-Tone Pulse)
  public startAlarm() {
    if (this.isMuted || this.alarmInterval) return;
    this.initContext();

    const beep = () => {
      if (this.isMuted || !this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;

      // Tone 1
      const osc1 = this.ctx.createOscillator();
      const gain1 = this.ctx.createGain();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(960, now);
      gain1.gain.setValueAtTime(0.5, now);
      gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.12);
      osc1.connect(gain1);
      gain1.connect(this.masterGain);
      osc1.start(now);
      osc1.stop(now + 0.12);

      // Tone 2
      const osc2 = this.ctx.createOscillator();
      const gain2 = this.ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(740, now + 0.15);
      gain2.gain.setValueAtTime(0.5, now + 0.15);
      gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.28);
      osc2.connect(gain2);
      gain2.connect(this.masterGain);
      osc2.start(now + 0.15);
      osc2.stop(now + 0.28);
    };

    beep();
    this.alarmInterval = window.setInterval(beep, 600);
  }

  public stopAlarm() {
    if (this.alarmInterval) {
      clearInterval(this.alarmInterval);
      this.alarmInterval = null;
    }
  }

  // 3. Fine Crepitation (Lung Crackles)
  public playCrepitationSound() {
    this.notifyAuscultation('crepitation');
    if (document.hidden || this.isMuted || !this.volume) return;
    try {
      this.initContext();
      if (!this.ctx || !this.masterGain) return;

      const bufferSize = this.ctx.sampleRate * 2; // 2 seconds
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);

      // Generate random crackle bursts
      for (let i = 0; i < bufferSize; i++) {
        // sporadic popping crackles
        if (Math.random() < 0.02) {
          data[i] = (Math.random() * 2 - 1) * 0.8;
        } else {
          data[i] = (Math.random() * 2 - 1) * 0.02; // faint air sound
        }
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1200;
      filter.Q.value = 2.5;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.6, this.ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.8, this.ctx.currentTime + 1.0);
      gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 2.0);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);

      noise.start();
      noise.stop(this.ctx.currentTime + 2.0);
    } catch (e) {
      console.warn('Crepitation audio error:', e);
    }
  }

  // 4. Cardiac S3 Gallop Sound
  public playS3GallopSound() {
    this.notifyAuscultation('s3');
    if (document.hidden || this.isMuted || !this.volume) return;
    try {
      this.initContext();
      if (!this.ctx || !this.masterGain) return;

      const now = this.ctx.currentTime;
      // S1 sound (lub)
      this.createLowThud(now, 80, 0.12, 0.6);
      // S2 sound (dub)
      this.createLowThud(now + 0.25, 95, 0.1, 0.5);
      // S3 sound (gallop thud)
      this.createLowThud(now + 0.42, 65, 0.14, 0.45);
    } catch (e) {
      console.warn('S3 sound error:', e);
    }
  }

  private createLowThud(time: number, freq: number, duration: number, volume: number) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(30, time + duration);

    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(time);
    osc.stop(time + duration);
  }

  // Success chime
  public playSuccessChime() {
    if (document.hidden || this.isMuted || !this.volume) return;
    try {
      this.initContext();
      if (!this.ctx || !this.masterGain) return;
      const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
      notes.forEach((freq, idx) => {
        const time = this.ctx!.currentTime + idx * 0.1;
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, time);

        gain.gain.setValueAtTime(0.3, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.35);

        osc.connect(gain);
        gain.connect(this.masterGain!);

        osc.start(time);
        osc.stop(time + 0.35);
      });
    } catch (e) {
      console.warn('Success chime error:', e);
    }
  }
}

export const clinicalAudio = new ClinicalAudioEngine();
