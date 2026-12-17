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

/** A small answering nod and two clusters of syllables separated by a rest.
 * This is expressive pacing for a text bubble, not audio lip sync. */
export function replyPose(age: number, duration: number) {
  if (age <= 0 || age >= duration) return { nod: 0, mouth: 0 };
  const pulse = (start: number, length: number) => {
    const t = (age - start) / length;
    return t < 0 || t > 1 ? 0 : Math.sin(Math.PI * t) ** 2;
  };
  const nod = pulse(0, 520) - .38 * pulse(400, 440);
  const phrase = pulse(0, duration * .45) + .85 * pulse(duration * .46, duration * .54);
  const mouth = phrase * (.2 + .24 * Math.sin(age / 87) + .14 * Math.sin(age / 38));
  return { nod, mouth };
}

const restingReply = { nod: 0, mouth: 0 } as const;

/** When a learner asks another question mid-reply, carry the last rendered
 * pose into the next nod instead of snapping the face back to rest. */
export class PatientReplyMotion {
  private at = Number.NEGATIVE_INFINITY;
  private duration = 0;
  private pose: Readonly<ReturnType<typeof replyPose>> = restingReply;
  private from = this.pose;

  start(time: number, duration: number) {
    this.at = time;
    this.duration = duration;
    this.from = this.pose;
  }

  clear() {
    this.at = Number.NEGATIVE_INFINITY;
    this.duration = 0;
    this.pose = this.from = restingReply;
  }

  sample(time: number) {
    const age = time - this.at;
    if (age >= this.duration) {
      this.pose = restingReply;
      return this.pose;
    }
    const next = replyPose(age, this.duration);
    const mix = easeUnit(age / 145);
    this.pose = {
      nod: this.from.nod + (next.nod - this.from.nod) * mix,
      mouth: this.from.mouth + (next.mouth - this.from.mouth) * mix,
    };
    return this.pose;
  }
}

/** Move decorative light to the background while the user is concentrating.
 * Clinical timers, vital traces and the actual patient breath are independent. */
export class AmbientMotion {
  seconds = 0;
  intensity = 1;
  advance(delta: number, quiet: boolean, reduced: boolean) {
    const dt = Math.max(0, Math.min(80, delta));
    const target = quiet || reduced ? 0 : 1;
    this.intensity = reduced ? 0 : target + (this.intensity - target) * Math.exp(-dt / 155);
    if (Math.abs(target - this.intensity) < .002) this.intensity = target;
    this.seconds += dt * this.intensity / 1000;
  }
}
