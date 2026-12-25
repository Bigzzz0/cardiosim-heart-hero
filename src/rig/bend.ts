import type { Point } from './meshStage';

export const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
export const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const DEG = Math.PI / 180;

export function turn(point: Point, x: number, y: number, angle: number) {
  if (!angle) return;
  const c = Math.cos(angle), s = Math.sin(angle), dx = point[0] - x, dy = point[1] - y;
  point[0] = x + dx * c - dy * s;
  point[1] = y + dx * s + dy * c;
}

/** The flat drawing treated as a rounded solid, so a turn brings the near side forward. */
export interface Solid {
  x: number; y: number; rx: number; ry: number;
  /** How far the middle stands out from the edge, in art units. */
  bulge: number;
}

/** Turn a point on the solid: yaw to the viewer's right, pitch down. `lift` raises a part off the surface. */
export function turnSolid(point: Point, solid: Solid, yaw: number, pitch: number, lift = 0) {
  const dx = point[0] - solid.x, dy = point[1] - solid.y;
  const r = (dx / solid.rx) ** 2 + (dy / solid.ry) ** 2;
  const z = lift + solid.bulge * (r < 1 ? 1 - r : (1 - r) * .25 / (1 + (r - 1)));
  const x1 = dx * Math.cos(yaw) + z * Math.sin(yaw);
  const z1 = z * Math.cos(yaw) - dx * Math.sin(yaw);
  const y1 = dy * Math.cos(pitch) + z1 * Math.sin(pitch);
  const z2 = z1 * Math.cos(pitch) - dy * Math.sin(pitch);
  const near = 1 + (z2 - z) / (solid.rx * 14);
  point[0] = solid.x + x1 * near;
  point[1] = solid.y + y1 * near;
}

/** Which side of a joint a point is on, blended across `width`, measured along the bisector of the two bones. */
export function jointWeight(x: number, y: number, joint: Point, from: Point, to: Point, width: number) {
  const ax = from[0] - joint[0], ay = from[1] - joint[1], bx = to[0] - joint[0], by = to[1] - joint[1];
  const a = Math.hypot(ax, ay), b = Math.hypot(bx, by);
  const nx = bx / b - ax / a, ny = by / b - ay / a, n = Math.hypot(nx, ny);
  return smooth(-width, width, ((x - joint[0]) * nx + (y - joint[1]) * ny) / n);
}

/** A closed eyelid: y = a·d² + b·d + c, with d measured from `x`. */
export interface Lid { x: number; a: number; b: number; c: number; white: string }
export const lidY = (lid: Lid, x: number) => { const d = x - lid.x; return lid.a * d * d + lid.b * d + lid.c; };
const CLOSE = .86;
/** Upper lid falls onto the lower one; the lower lid rises a little to meet it. */
export function closeLid(point: Point, lid: Lid, shut: number) {
  const y = lidY(lid, point[0]);
  point[1] = y + (point[1] - y) * (1 - shut * (point[1] < y ? CLOSE : .5));
}
/** Where a point seen on the closing eye lies on the open white, for clipping the iris. */
export function openLid(point: Point, lid: Lid, shut: number) {
  const y = lidY(lid, point[0]);
  point[1] = y + (point[1] - y) / (1 - shut * (point[1] < y ? CLOSE : .5));
}

/** A damped spring. Hair, cloth and heavy heads all follow their cause late and settle. */
export class Spring {
  velocity = 0;
  constructor(public value = 0, private stiffness = 90, private damping = 9) {}
  step(target: number, dt: number) {
    for (let left = Math.min(dt, .1); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.velocity += ((target - this.value) * this.stiffness - this.velocity * this.damping) * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
}

/** Blinks at uneven intervals, now and then twice in a row. */
export class Blinker {
  private wait = 1.6;
  private age = 9;
  step(dt: number, every = 3.6) {
    this.wait -= dt;
    this.age += dt;
    if (this.wait <= 0) {
      this.age = 0;
      this.wait = Math.random() < .16 ? .3 : every * (.65 + Math.random() * .8);
    }
    const { age } = this;
    if (age < .07) return smooth(0, .07, age);
    return 1 - smooth(.1, .24, age);
  }
}

/** Mouth shapes for a line of text: how far open, and how round. Not audio lip sync. */
export class Speech {
  open = 0;
  round = 0;
  private left = 0;
  private goalOpen = 0;
  private goalRound = 0;
  private syllables = 0;
  step(dt: number, talking: boolean) {
    this.left -= dt;
    if (!talking) { this.goalOpen = 0; this.goalRound = 0; this.syllables = 0; this.left = 0; }
    else if (this.left <= 0) {
      this.syllables += 1;
      const rest = this.syllables % 9 === 0;
      this.goalOpen = rest ? 0 : this.syllables % 2 ? .45 + Math.random() * .55 : .1 + Math.random() * .25;
      this.goalRound = Math.random() < .3 ? 1 : 0;
      this.left = rest ? .2 : .075 + Math.random() * .05;
    }
    const ease = 1 - Math.exp(-dt * 26);
    this.open += (this.goalOpen - this.open) * ease;
    this.round += (this.goalRound - this.round) * ease;
  }
}
