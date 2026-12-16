// Visual time is independent of the case timer and stops with the room.
export function easeUnit(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export class BedsideMotion {
  time = 0;
  phase = 0;
  private depth = 0;
  private speech = 0;
  // The neck follows the upper chest with a small, frame-rate independent lag.
  neckLift = 0;
  private rate = 0;

  advance(delta: number, respiratoryRate: number | null, severity: number, talking: boolean) {
    const dt = Math.min(80, Math.max(0, delta));
    this.time += dt;
    // Integrate the rate so a vital change cannot jump the patient to another point in a breath.
    const target = respiratoryRate ?? 8;
    this.rate = this.rate ? this.rate + (target - this.rate) * (1 - Math.exp(-dt / 450)) : target;
    this.depth += (severity - this.depth) * (1 - Math.exp(-dt / 420));
    this.phase = (this.phase + dt * this.rate / 60000) % 1;
    this.neckLift += (this.breath - this.neckLift) * (1 - Math.exp(-dt / 125));
    this.speech = Math.min(1, Math.max(0, this.speech + dt / (talking ? 480 : -340)));
  }

  get zoom() { return easeUnit(this.speech); }
  get breath() {
    // Slightly shorter inhalation, relaxed return, no abrupt changes of direction.
    const cycle = this.phase < .4 ? this.phase / .4 : (1 - this.phase) / .6;
    return (easeUnit(cycle) - .5) * this.depth * 1.45;
  }
}

export function blinkAt(age: number) {
  if (age < 0 || age >= 170) return 0;
  return age < 65 ? easeUnit(age / 65) : 1 - easeUnit((age - 65) / 105);
}
