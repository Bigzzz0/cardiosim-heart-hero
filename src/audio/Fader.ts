/**
 * A gain that always knows where it is. Browsers disagree about reading or
 * cancelling a running ramp, so the position is computed here and a fade can be
 * turned round halfway without a jump.
 */
export class Fader {
  private from: number;
  private target: number;
  private start = 0;
  private length = 0;
  private power = false;

  constructor(readonly param: AudioParam, private readonly clock: { readonly currentTime: number }, value: number) {
    this.from = this.target = value;
    param.setValueAtTime(value, clock.currentTime);
  }

  private at(time: number) {
    const progress = this.length ? Math.min(1, Math.max(0, (time - this.start) / this.length)) : 1;
    if (!this.power) return this.from + (this.target - this.from) * progress;
    // Two tracks crossing on this curve always add up to the same power.
    return Math.sqrt(this.from ** 2 + (this.target ** 2 - this.from ** 2) * Math.sin(progress * Math.PI / 2) ** 2);
  }

  get value() { return this.at(this.clock.currentTime); }
  get goal() { return this.target; }

  fade(target: number, seconds: number, shape: 'linear' | 'power' = 'linear') {
    const now = this.clock.currentTime;
    const value = this.at(now);
    this.param.cancelScheduledValues(now);
    this.param.setValueAtTime(value, now);
    this.from = value;
    this.target = target;
    this.start = now;
    this.length = Math.max(0, seconds);
    this.power = shape === 'power';
    if (!this.length) { this.param.setValueAtTime(target, now); return; }
    const steps = this.power ? 16 : 1;
    for (let i = 1; i <= steps; i++) {
      const time = now + this.length * i / steps;
      this.param.linearRampToValueAtTime(i === steps ? target : this.at(time), time);
    }
  }
}
