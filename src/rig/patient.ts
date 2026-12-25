import { clamp, closeLid, DEG, type Lid, mix, openLid, smooth, Spring, turn, turnSolid } from './bend';
import type { Look, PartSpec, Point, View } from './meshStage';

/** What the room decides each frame. Angles in degrees, everything else from 0 to 1 unless noted. */
export interface PatientPose {
  time: number;
  /** Signed breath from the bedside clock; grows with laboured breathing. */
  breath: number;
  /** The same breath a moment later, for the neck and head. */
  follow: number;
  gasp: number;
  relief: number;
  nod: number;
  shake: number;
  wince: number;
  response: number;
  /** -1 away, 1 towards the nurse. */
  glance: number;
  tremor: number;
  blink: number;
  /** Mouth opening while answering. */
  talk: number;
  /** 0 content, 1 breathless and worried, 2 in crisis. */
  distress: number;
  skin: readonly [number, number, number];
}

/** Coordinates of the 1920 x 1080 patient artboard; art files are twice that size. */
const HEAD: Point = [776, 326];
const box = (id: string, x: number, y: number, w: number, h: number, cell = 9, inside?: string): PartSpec => ({ id, x, y, w, h, cell, inside });
const head = (id: string, dx: number, dy: number, w: number, h: number, cell = 9, inside?: string) => box(id, HEAD[0] + dx, HEAD[1] + dy, w, h, cell, inside);

const BODY = [box('neck', 739, 316, 81, 76), box('topwear', 704, 365, 246, 213, 12), box('handwear', 705, 371, 297, 249, 11)];
const EYES = [
  head('eyewhite-r', -4, -22, 28, 13, 5), head('eyewhite-l', 42, -29, 21, 14, 5),
  head('irides-r', -2, -21, 26, 13, 5, 'eyewhite-r'), head('irides-l', 41, -29, 22, 16, 5, 'eyewhite-l'),
  head('eyelash-r', -14, -31, 41, 24, 5), head('eyelash-l', 44, -33, 22, 12, 4),
  head('nose', 36, -33, 19, 42), head('mouth', 12, 11, 47, 19, 4), head('mouth-gap', 23, 12, 28, 20, 5),
];
export const PATIENT_PARTS: Record<'female' | 'male', readonly PartSpec[]> = {
  female: [...BODY, head('back-hair', -69, -99, 150, 154, 11), head('ears', -50, -20, 31, 45), head('face', -68, -104, 141, 159), ...EYES,
    head('eyebrow-r', -11, -42, 38, 17, 6), head('eyebrow-l', 41, -47, 25, 15, 6), head('front-hair', -50, -105, 118, 102, 8), head('headwear', -45, -101, 112, 96, 10)],
  male: [...BODY, head('back-hair', -76, -66, 50, 94, 9), head('ears', -50, -20, 31, 45), head('face', -68, -104, 141, 159), ...EYES,
    head('facial', -44, -12, 118, 72, 5), head('eyebrow-r', -16, -48, 46, 26, 6), head('eyebrow-l', 37, -52, 32, 24, 6), head('front-hair', -80, -120, 152, 130, 9)],
};
export const PATIENT_BOUNDS: View = { x: 676, y: 184, width: 344, height: 452 };

const LIFT: Record<string, number> = {
  nose: 9, 'front-hair': 5, headwear: 3, 'back-hair': -16, ears: -16, 'eyebrow-r': 3, 'eyebrow-l': 3, mouth: 3, 'mouth-gap': 3,
};
const SKIN = new Set(['face', 'ears', 'nose', 'neck']);
const LIDS: Record<'r' | 'l', Lid> = {
  r: { x: 786, a: 0, b: -.12, c: 313, white: 'eyewhite-r' },
  l: { x: 831, a: 0, b: -.1, c: 304.5, white: 'eyewhite-l' },
};
const NECK: Point = [772, 368];
const SOLID = { x: 798, y: 304, rx: 92, ry: 104, bulge: 40 };
const LIPS: Point = [812, 346];
const WHITE = [1, 1, 1] as const;

/** The patient as one soft body: ribs widen, shoulders climb with effort, hands ride on the belly. */
export class PatientFigure implements Look {
  private pose!: PatientPose;
  private yaw = new Spring(0, 60, 12);
  private hair = new Spring(0, 90, 8);
  private sorrow = new Spring(0, 30, 11);
  private last = 0;
  private neckMove: Point = [0, 0];
  private open = 0;
  private shut = 0;

  /** `still` settles everything at once, for players who switched motion off. */
  set(pose: PatientPose, still: boolean) {
    const dt = still ? 0 : clamp((pose.time - this.last) / 1000, 0, .1);
    this.last = pose.time;
    this.pose = pose;
    const yaw = pose.glance * 8 + pose.shake * 12 + (still ? 0 : Math.sin(pose.time / 2900) * 1.4), before = this.yaw.value;
    if (still) { this.yaw.value = 0; this.hair.value = 0; this.sorrow.value = pose.distress; }
    else {
      this.yaw.step(yaw, dt);
      this.hair.step(dt ? -(this.yaw.value - before) / dt * .05 : 0, dt);
      this.sorrow.step(pose.distress, dt);
    }
    // Air hunger shows on the lips: parted on every breath in, wide on a gasp.
    const effort = clamp(this.sorrow.value, 0, 2) / 2;
    this.open = still ? 0 : clamp(Math.max(pose.talk * 1.9, pose.gasp * .95, effort * (.22 + clamp(pose.breath * .5 + .35) * .5) * (1 - pose.relief)));
    // The drawn eyes are already narrow: closing them all the way would thin the lashes to nothing.
    this.shut = clamp(Math.max(pose.blink, pose.wince * .8, pose.relief * .95)) * .62;
    this.neckMove = [NECK[0], NECK[1]];
    this.bendBody(this.neckMove);
    this.neckMove[0] -= NECK[0];
    this.neckMove[1] -= NECK[1];
  }

  alpha(part: string) {
    // The drawn lips are one closed line, so an opening mouth replaces them rather than tearing them apart.
    if (part === 'mouth-gap') return smooth(.05, .16, this.open);
    if (part === 'mouth') return 1 - smooth(.09, .2, this.open);
    if (part.startsWith('eyewhite') || part.startsWith('irides')) return 1 - smooth(.4, .6, this.shut);
    return 1;
  }

  tint(part: string) { return SKIN.has(part) ? this.pose.skin : WHITE; }

  readonly bend = (part: string, x: number, y: number, out: Point, mask: Point) => {
    out[0] = x; out[1] = y;
    if (part === 'neck') {
      const up = smooth(388, 336, y);
      this.bendHead(part, out);
      const hx = out[0], hy = out[1];
      out[0] = x; out[1] = y;
      this.bendBody(out);
      out[0] = mix(out[0], hx, up);
      out[1] = mix(out[1], hy, up);
    } else if (part === 'topwear' || part === 'handwear') this.bendBody(out);
    else { this.bendFeature(part, out, mask); this.bendHead(part, out); }
  };

  private bendFeature(part: string, p: Point, mask: Point) {
    const sorrow = clamp(this.sorrow.value, 0, 2), { open } = this;
    const mouthY = (x: number) => {
      const d = (x - LIPS[0]) / 23;
      // The drawn smile turns down at the corners instead of being flipped over.
      return Math.min(1, sorrow) * (6.4 * Math.min(1.4, d * d) - 2.2) + Math.max(0, sorrow - 1) * .8;
    };
    if (part === 'face') p[1] += open * 3.2 * smooth(350, 378, p[1]);
    else if (part === 'mouth') {
      p[1] += mouthY(p[0]) + open * 2 - this.pose.relief * .8;
    } else if (part === 'mouth-gap') {
      p[0] = LIPS[0] + (p[0] - LIPS[0]) * (.74 + open * .1);
      p[1] = LIPS[1] + 3 + (p[1] - 348) * (.14 + open * .55) + open * 2 + mouthY(p[0]) * .8;
    } else if (part.startsWith('eyebrow')) {
      const left = part === 'eyebrow-l';
      const centre = left ? 829 : 784;
      // Inner ends rise and draw together with worry.
      p[1] += (left ? 1 : -1) * (p[0] - centre) * .13 * Math.min(1.5, sorrow) - sorrow * .7 - this.pose.gasp * 3 + this.pose.wince * 2.6 - Math.abs(this.pose.nod) * 1.8;
      p[0] += (left ? -1 : 1) * sorrow * .8;
    } else if (part === 'facial') {
      // The moustache rides on the upper lip, the stubble on the jaw below it.
      const lip = smooth(326, 334, p[1]) * smooth(352, 342, p[1]) * smooth(782, 794, p[0]);
      p[1] += (mouthY(p[0]) * .5 - open * .8) * lip + open * 3.2 * smooth(350, 378, p[1]);
    } else if (part === 'front-hair' || part === 'back-hair') {
      const w = smooth(270, 372, p[1]);
      p[0] += this.hair.value * 7 * w * w;
    } else if (/-(r|l)$/.test(part)) {
      const lid = LIDS[part.endsWith('r') ? 'r' : 'l'];
      if (part.startsWith('irides')) {
        p[0] += clamp(this.pose.glance, -1.5, 1.5) * 1.6;
        mask[0] = p[0]; mask[1] = p[1];
        openLid(mask, lid, this.shut);
      } else closeLid(p, lid, this.shut);
    }
  }

  private bendHead(part: string, p: Point) {
    const { pose } = this, sorrow = clamp(this.sorrow.value, 0, 2);
    const pitch = pose.nod * 11 - pose.gasp * 9 + pose.relief * 6 - pose.follow * 1.6 + pose.response * 4 + sorrow * 1.2;
    const roll = -pose.follow * .7 - pose.gasp * 1.4 + pose.nod * 1.1 + pose.relief * 2.4 + pose.response * .9 + pose.shake * 1.2 + this.yaw.value * .12;
    turnSolid(p, SOLID, this.yaw.value * DEG, pitch * DEG, LIFT[part] ?? 0);
    turn(p, NECK[0], NECK[1], roll * DEG);
    p[0] += this.neckMove[0] + pose.tremor;
    p[1] += this.neckMove[1] + pose.nod * 1.6;
  }

  private bendBody(p: Point) {
    const { pose } = this, sorrow = clamp(this.sorrow.value, 0, 2);
    const air = pose.breath + pose.gasp * 1.1 + pose.relief * .7;
    // Quiet breathing lives in the belly; effort moves it up into the shoulders.
    const shoulders = smooth(560, 385, p[1]);
    const ribs = Math.exp(-(((p[0] - 815) / 92) ** 2) - ((p[1] - 455) / 62) ** 2);
    const belly = Math.exp(-(((p[0] - 860) / 80) ** 2) - ((p[1] - 530) / 42) ** 2);
    p[1] -= air * ((1.5 + sorrow * .75) * shoulders + 2.1 * ribs + 1.5 * belly) + sorrow * .9 * shoulders;
    p[0] += air * ((p[0] - 815) * .022 * ribs + 1.1 * ribs);
    // Folded hands press together a little, harder when frightened.
    const hands = Math.exp(-(((p[0] - 905) / 34) ** 2) - ((p[1] - 552) / 30) ** 2);
    const grip = (Math.sin(pose.time / 1300) * .5 + .5) * (.8 + sorrow * 1.1);
    p[0] -= (p[0] - 900) * .03 * grip * hands;
    p[1] -= (p[1] - 556) * .035 * grip * hands;
  }

  /** Where a point of the head is now, for sweat and breath that must follow it. */
  headPoint(dx: number, dy: number): Point {
    const p: Point = [HEAD[0] + dx, HEAD[1] + dy];
    this.bendHead('face', p);
    return p;
  }
}

/** The inside of an open mouth: the drawing only has closed lips. */
export function paintMouthGap() {
  const canvas = document.createElement('canvas');
  canvas.width = 112; canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(4, 4);
  const lips = new Path2D('M3 9 Q8.4 4.4 13.4 5.4 Q18.8 4.2 25 8.6 Q23.6 15.6 14.2 16.4 Q5 15.8 3 9Z');
  // A breath of lip colour outside the line, like the painted mouth.
  ctx.lineJoin = 'round'; ctx.lineWidth = 3.4; ctx.strokeStyle = '#e3aea466'; ctx.stroke(lips);
  ctx.fillStyle = '#85504d'; ctx.fill(lips);
  ctx.save(); ctx.clip(lips);
  ctx.fillStyle = '#bd817b'; ctx.beginPath(); ctx.ellipse(14, 17.4, 8.4, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#efe5db'; ctx.beginPath(); ctx.ellipse(13.8, 5.2, 7.4, 1.7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.lineWidth = .85; ctx.strokeStyle = '#54403a'; ctx.stroke(lips);
  return canvas;
}
