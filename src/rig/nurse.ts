import { Blinker, closeLid, DEG, jointWeight, type Lid, mix, openLid, smooth, type Solid, Speech, Spring, turn, turnSolid } from './bend';
import type { Look, PartSpec, Point, View } from './meshStage';

export type NurseMood = 'calm' | 'focused' | 'alert' | 'celebrate';
export interface NurseInput {
  /** Pointer relative to the face, -1 to 1, in the character's own (unflipped) space. */
  look?: { x: number; y: number };
  talking: boolean;
  mood: NurseMood;
  /** The nurse stands at the bedside: glance at the patient and check the chart now and then. */
  bedside?: boolean;
  careplan?: boolean;
}

/** Where the features of one drawing lie. */
export interface NurseFace {
  solid: Solid;
  neck: Point;
  /** The neck picture blends from body to head between these heights. */
  neckSpan: readonly [bottom: number, top: number];
  lids: readonly { lid: Lid; parts: readonly string[]; iris: string; closed: string }[];
  /** Fringe and bun: height of the roots, height of the tips. */
  fringe: readonly [number, number];
  bun: { x: number; y: number; reach: number };
  /** The drawn chin drops from this height when the mouth opens. */
  jaw: readonly [number, number];
  mouth: Point;
  /** Size of one face, relative to the first nurse. */
  size: number;
}

/** How far each picture stands off the face, in units of the first nurse. */
const LIFT: Record<string, number> = {
  nose: 16, frontHair: 12, headwear: -26, backHair: -40, hairwear: -40, ears: -34, earsL: -34, earsR: -20,
  eyewhiteL: -2, eyewhiteR: -2, iridesL: 1, iridesR: 1, eyelashL: 3, eyelashR: 3, eyebrowL: 6, eyebrowR: 6,
  mouthClosed: 5, mouthMid: 5, mouthO: 5, mouthOpen: 5,
};

const MOODS: Record<NurseMood, { roll: number; pitch: number; brow: number; frown: number; squint: number }> = {
  calm: { roll: 0, pitch: 0, brow: 0, frown: 0, squint: 0 },
  focused: { roll: -2, pitch: 2, brow: .5, frown: .5, squint: .1 },
  alert: { roll: -3.4, pitch: -2, brow: -6, frown: 1, squint: -.05 },
  celebrate: { roll: 4, pitch: -4, brow: -5, frown: 0, squint: 0 },
};

const between = (low: number, high: number) => low + Math.random() * (high - low);

/** Everything the two nurses share: the head, the face, and what the character does by itself. */
export abstract class Nurse implements Look {
  abstract readonly parts: readonly PartSpec[];
  abstract readonly bounds: View;
  protected abstract readonly face: NurseFace;
  /** Body, arms and props. Runs on the neck joint too, so the head always sits on the shoulders. */
  protected abstract bendBody(part: string, point: Point): void;
  /** The resting mouth, and the mouth pictures by how far they are open. */
  protected abstract mouths(open: number, round: number): Record<string, number>;

  protected time = Math.random() * 20;
  protected breath = 0;
  protected yaw = new Spring(0, 52, 11);
  protected pitch = new Spring(0, 60, 12);
  protected roll = new Spring(0, 46, 10);
  protected leaning = new Spring(0, 22, 8);
  protected fringeSway = new Spring(0, 120, 8);
  protected bunSway = new Spring(0, 70, 6);
  protected chart = new Spring(0, 26, 9);
  protected nod = new Spring(0, 110, 13);
  protected speech = new Speech();
  protected shut = 0;
  private blinker = new Blinker();
  private brow = new Spring(0, 120, 16);
  private frown = 0;
  private joy = 0;
  private eyes: Point = [0, 0];
  private glance = { x: 0, y: 0, chart: 0, left: 1.5 };
  private wasTalking = false;
  private mouthMix: Record<string, number> = {};
  private neckAt: Point = [0, 0];
  private hang: Point = [0, 0];

  get partIds() { return this.parts.map(part => part.id); }

  /** Where her eyes are, for following the pointer. */
  get gazeFrom(): Point { return [this.face.solid.x, this.face.solid.y]; }

  /** A short nod, for a new line or a touch. */
  acknowledge() { this.nod.velocity += 9; }

  step(dt: number, input: NurseInput) {
    this.time += dt;
    const t = this.time, mood = MOODS[input.mood];
    this.breath = .5 - .5 * Math.cos(t * Math.PI * 2 / (input.mood === 'alert' ? 2.6 : 3.9));

    const glance = this.glance;
    glance.left -= dt;
    if (glance.left <= 0) {
      const pick = Math.random();
      const still = input.mood !== 'calm';
      if (input.bedside && !input.talking && !still && pick < .3) Object.assign(glance, { x: -.45, y: .9, chart: 1, left: between(1.6, 2.6) });
      else if (pick < .62) Object.assign(glance, { x: between(-.9, .7), y: between(-.3, .3), chart: 0, left: between(1.1, 2.6) });
      else Object.assign(glance, { x: 0, y: 0, chart: 0, left: between(1.4, 3.4) });
    }
    if (input.talking) glance.chart = 0;
    const gazeX = input.look ? input.look.x : glance.x, gazeY = input.look ? input.look.y : glance.y;
    // Eyes arrive first and the head follows.
    const quick = 1 - Math.exp(-dt * 17);
    this.eyes[0] += (gazeX - this.eyes[0]) * quick;
    this.eyes[1] += (gazeY - this.eyes[1]) * quick;
    if (input.talking && !this.wasTalking) this.acknowledge();
    this.wasTalking = input.talking;

    this.speech.step(dt, input.talking);
    const beat = input.talking ? Math.sin(t * 3.1) * .55 + Math.sin(t * 5.3) * .35 : 0;
    const before = this.yaw.value, beforeRoll = this.roll.value;
    this.yaw.step(gazeX * 18 + Math.sin(t * .63) * 1.6 + beat * 1.6, dt);
    this.pitch.step(gazeY * 8 + mood.pitch + Math.sin(t * .81 + 1) * 1 + beat * 1.3 + glance.chart * 3, dt);
    this.roll.step(mood.roll + gazeX * 2.2 + Math.sin(t * .52 + 2) * 1.3 + beat * .8, dt);
    this.nod.step(0, dt);
    this.leaning.step(gazeX * 1 + Math.sin(t * .47) * .55 + mood.roll * .12, dt);
    this.chart.step(input.look ? 0 : glance.chart, dt);
    const swing = dt ? ((this.yaw.value - before) * 1.1 + (this.roll.value - beforeRoll) * 1.5) / dt : 0;
    // However fast she turns, hair only swings so far.
    this.fringeSway.step(Math.tanh(-swing * .04) * 1.5 + Math.sin(t * 1.35) * .18, dt);
    this.bunSway.step(Math.tanh(-swing * .04) * 1.5 + Math.sin(t * 1.1 + 1) * .15, dt);

    const ease = 1 - Math.exp(-dt * 9);
    this.brow.step(mood.brow - this.speech.open * 1.6 - this.nod.value * 1.5, dt);
    this.frown += (mood.frown - this.frown) * ease;
    this.joy += ((input.mood === 'celebrate' ? 1 : 0) - this.joy) * ease;
    this.shut = Math.max(this.blinker.step(dt, input.mood === 'alert' ? 2.6 : 3.7), mood.squint, this.joy, this.speech.open * .06);
    const mouths = this.mouths(this.speech.open, this.speech.round), swap = 1 - Math.exp(-dt * 34);
    for (const id of Object.keys(mouths)) this.mouthMix[id] = mix(this.mouthMix[id] ?? mouths[id], mouths[id], swap);

    this.neckAt[0] = this.hang[0] = this.face.neck[0];
    this.neckAt[1] = this.hang[1] = this.face.neck[1];
    this.bendBody('topwear', this.neckAt);
  }

  alpha(part: string) {
    if (part.startsWith('mouth')) return this.mouthMix[part] ?? 0;
    const closed = smooth(.72, .95, this.shut);
    if (part.startsWith('closedLash')) return closed;
    if (part.startsWith('eyelash') || part.startsWith('eyewhite') || part.startsWith('irides')) return 1 - closed;
    return 1;
  }

  readonly bend = (part: string, x: number, y: number, out: Point, mask: Point) => {
    out[0] = x; out[1] = y;
    const { face } = this;
    if (part === 'neck') {
      const w = smooth(face.neckSpan[0], face.neckSpan[1], y);
      this.bendHead(part, out);
      const hx = out[0], hy = out[1];
      out[0] = x; out[1] = y;
      this.bendBody(part, out);
      out[0] = mix(out[0], hx, w);
      out[1] = mix(out[1], hy, w);
    } else if (part in LIFT || part === 'face' || part.startsWith('closedLash')) {
      this.bendFeature(part, out, mask);
      this.bendHead(part, out);
    } else this.bendBody(part, out);
  };

  /** Movement on the surface of the face, before the whole head turns. */
  private bendFeature(part: string, p: Point, mask: Point) {
    const { face } = this, { size } = face;
    if (part === 'face') {
      p[1] += this.speech.open * 5 * size * smooth(face.jaw[0], face.jaw[1], p[1]);
      return;
    }
    if (part.startsWith('mouth')) {
      const { open } = this.speech, dy = p[1] - face.mouth[1];
      if (part !== 'mouthClosed' && this.speech.open > .02) p[1] = face.mouth[1] + dy * mix(.72, 1.12, open);
      p[1] += open * 1.8 * size;
      return;
    }
    if (part.startsWith('eyebrow')) {
      p[1] += this.brow.value * size;
      // Inner ends draw together and rise when worried.
      const inner = part === 'eyebrowL' ? -1 : 1;
      const side = part === 'eyebrowL' ? face.lids[0].lid : face.lids[1].lid;
      p[1] -= inner * (p[0] - side.x) * .07 * this.frown;
      return;
    }
    if (part === 'frontHair') {
      const w = smooth(face.fringe[0], face.fringe[1], p[1]);
      p[0] += (this.fringeSway.value * 15 + Math.sin(this.time * 1.7 + p[0] * .018) * 1.6) * w * w * size;
      p[1] -= Math.abs(this.fringeSway.value) * 3 * w * w * size;
      return;
    }
    if (part === 'backHair' || part === 'hairwear') {
      const w = smooth(0, face.bun.reach, Math.hypot(p[0] - face.bun.x, p[1] - face.bun.y));
      turn(p, face.bun.x, face.bun.y, this.bunSway.value * 5 * DEG * w * mix(.1, 1, smooth(-70 * size, 40 * size, p[1] - face.bun.y)));
      if (part === 'hairwear') p[0] += Math.sin(this.time * 2.3 + p[1] * .05) * 1.2 * size * w;
      return;
    }
    if (part === 'headwear') { p[0] += this.fringeSway.value * 1.6 * size; return; }
    const eye = face.lids.find(item => item.iris === part || item.closed === part || item.parts.includes(part));
    if (!eye) return;
    if (eye.closed === part) {
      // Laughing eyes: the closed lid arches upwards instead of hanging.
      const rest = eye.lid.c + eye.lid.b * (p[0] - eye.lid.x);
      p[1] = mix(p[1], 2 * rest - 5 * size - p[1], this.joy);
      return;
    }
    if (eye.iris === part) {
      p[0] += this.eyes[0] * 7.5 * size;
      p[1] += this.eyes[1] * 4 * size + this.shut * 2 * size;
      mask[0] = p[0]; mask[1] = p[1];
      openLid(mask, eye.lid, this.shut);
      return;
    }
    closeLid(p, eye.lid, this.shut);
  }

  private bendHead(part: string, p: Point) {
    const { face } = this;
    turnSolid(p, face.solid, this.yaw.value * DEG, (this.pitch.value + this.nod.value * 6) * DEG, (LIFT[part] ?? 0) * face.size);
    turn(p, face.neck[0], face.neck[1], this.roll.value * DEG);
    p[0] += this.neckAt[0] - this.hang[0];
    p[1] += this.neckAt[1] - this.hang[1] + this.nod.value * 5 * face.size;
  }
}

const boxes = (cell: number, list: Record<string, readonly [number, number, number, number, number?]>): PartSpec[] =>
  Object.entries(list).map(([id, [x, y, w, h, own]]) => ({
    id, x, y, w, h, cell: own ?? cell,
    ...(id === 'iridesL' ? { inside: 'eyewhiteL' } : id === 'iridesR' ? { inside: 'eyewhiteR' } : {}),
  }));

/** Cover, learning hub and case select: waist-up, one palm held out. */
export class NurseGreeter extends Nurse {
  readonly bounds: View = { x: -40, y: -30, width: 1110, height: 1054 };
  readonly parts = boxes(14, {
    backHair: [485, 18, 428, 385, 22], hairwear: [865, 228, 64, 83], neck: [626, 270, 171, 283],
    handwearRUpper: [326, 719, 156, 273], topwearSleeveR: [374, 571, 118, 200], topwear: [410, 465, 562, 597, 26],
    topwearBadge: [495, 661, 65, 60, 20], handwearL: [598, 745, 334, 317, 26], topwearSleeveL: [766, 474, 256, 386, 24],
    ears: [752, 257, 61, 93], face: [529, 114, 249, 336],
    eyewhiteL: [640, 234, 82, 45, 8], eyewhiteR: [553, 269, 53, 34, 8], iridesL: [656, 234, 47, 40, 8], iridesR: [567, 269, 37, 31, 8],
    nose: [574, 244, 66, 101],
    mouthClosed: [603, 339, 96, 77, 12], mouthMid: [603, 339, 96, 77, 12], mouthO: [603, 339, 96, 77, 12], mouthOpen: [603, 339, 96, 77, 12],
    eyelashL: [631, 222, 100, 61, 7], eyelashR: [535, 260, 71, 48, 7], closedLashL: [631, 222, 100, 61, 9], closedLashR: [535, 260, 71, 48, 9],
    eyebrowL: [623, 204, 93, 20, 12], eyebrowR: [536, 235, 57, 15, 12],
    headwear: [486, 12, 438, 194, 26], frontHair: [479, 57, 406, 283, 16],
    handwearRForearm: [208, 668, 179, 343, 16], handwearRHand: [1, 522, 284, 180, 14],
  });
  protected readonly face: NurseFace = {
    solid: { x: 636, y: 290, rx: 190, ry: 215, bulge: 92 },
    neck: [704, 470], neckSpan: [520, 400], size: 1,
    lids: [
      { lid: { x: 681.5, a: -.00372, b: -.184, c: 263.3, white: 'eyewhiteL' }, parts: ['eyewhiteL', 'eyelashL'], iris: 'iridesL', closed: 'closedLashL' },
      { lid: { x: 571.5, a: -.00424, b: .0177, c: 291.1, white: 'eyewhiteR' }, parts: ['eyewhiteR', 'eyelashR'], iris: 'iridesR', closed: 'closedLashR' },
    ],
    fringe: [110, 330], bun: { x: 760, y: 215, reach: 130 }, jaw: [360, 445], mouth: [651, 352],
  };
  private waveAge = 9;
  private wave = 0;
  private arm = new Spring(0, 40, 8);
  private wrist = new Spring(0, 60, 7);

  /** Lift the palm and wave twice. */
  greet() { this.waveAge = 0; this.acknowledge(); }

  override step(dt: number, input: NurseInput) {
    this.waveAge += dt;
    const held = smooth(0, .3, this.waveAge) * (1 - smooth(1.5, 2.1, this.waveAge));
    this.wave = held;
    const offer = input.talking ? Math.sin(this.time * 2.3) * .5 : 0;
    this.arm.step(held * 1 + offer * .35 + Math.sin(this.time * .9) * .16, dt);
    this.wrist.step(held * Math.sin(this.waveAge * 9.5) * 1.15 + offer * .5 + Math.sin(this.time * .9 - .7) * .22 - this.arm.velocity * .12, dt);
    super.step(dt, input);
  }

  protected mouths(open: number, round: number) {
    const speaking = this.speech.open > .03 || this.mouthBusy();
    if (!speaking) return { mouthOpen: 1, mouthClosed: 0, mouthMid: 0, mouthO: 0 };
    const shape = open < .16 ? 'mouthClosed' : round > .5 ? 'mouthO' : open < .55 ? 'mouthMid' : 'mouthOpen';
    return { mouthOpen: 0, mouthClosed: 0, mouthMid: 0, mouthO: 0, [shape]: 1 };
  }
  private talkingUntil = 0;
  private mouthBusy() {
    if (this.speech.open > .03) this.talkingUntil = this.time + .3;
    return this.time < this.talkingUntil;
  }

  protected bendBody(part: string, p: Point) {
    const shoulder: Point = [446, 620];
    if (part.startsWith('handwearR') || part === 'topwearSleeveR') {
      const elbow: Point = [346, 950], wrist: Point = [250, 690], tips: Point = [40, 590];
      const x = p[0], y = p[1];
      const loose = part === 'topwearSleeveR' ? smooth(0, 190, Math.hypot(x - shoulder[0], y - shoulder[1])) : 1;
      if (part !== 'topwearSleeveR') {
        const hand = jointWeight(x, y, wrist, elbow, tips, 34) * (part === 'handwearRUpper' ? 0 : 1);
        const fingers = smooth(60, 260, Math.hypot(x - wrist[0], y - wrist[1])) * hand;
        turn(p, 150, 640, this.wrist.value * 7 * DEG * fingers);
        turn(p, wrist[0], wrist[1], this.wrist.value * 11 * DEG * hand);
        turn(p, elbow[0], elbow[1], (this.arm.value * 7 + this.wrist.value * 1.4) * DEG * jointWeight(x, y, elbow, shoulder, wrist, 46));
      }
      turn(p, shoulder[0], shoulder[1], (this.arm.value * -2.4 + this.breath * -.5) * DEG * loose);
      // Far from the shoulder the arm is carried by it instead of by the chest under it.
      const carried: Point = [mix(x, shoulder[0], loose), mix(y, shoulder[1], loose)];
      const from: Point = [carried[0], carried[1]];
      this.bendTrunk(carried);
      p[0] += carried[0] - from[0];
      p[1] += carried[1] - from[1];
      return;
    }
    if (part === 'topwearSleeveL' || part === 'handwearL') {
      const w = smooth(20, 260, Math.hypot(p[0] - 870, p[1] - 540));
      turn(p, 870, 540, (Math.sin(this.time * .9 + .5) * .7 + this.leaning.value * .7) * DEG * w);
    }
    this.bendTrunk(p);
  }

  private bendTrunk(p: Point) {
    const up = smooth(1040, 520, p[1]);
    const chest = Math.exp(-(((p[0] - 640) / 240) ** 2) - ((p[1] - 690) / 130) ** 2);
    const { breath } = this;
    p[0] += (p[0] - 680) * .02 * breath * chest;
    p[1] -= breath * (8 * up + 3 * chest);
    // Shoulders rise a touch more than the middle.
    p[1] -= breath * 2.5 * smooth(120, 280, Math.abs(p[0] - 690)) * up;
    turnSolid(p, { x: 660, y: 760, rx: 330, ry: 420, bulge: 70 }, this.yaw.value * .32 * DEG * up, 0);
    p[0] += this.leaning.value * 9 * up * up;
    turn(p, 690, 1040, this.leaning.value * .7 * DEG * up);
  }
}

/** The colleague in the patient's room and beside the quizzes: standing, holding a chart. */
export class NurseColleague extends Nurse {
  readonly bounds: View = { x: -60, y: 0, width: 610, height: 1210 };
  readonly parts = boxes(10, {
    handwearD1Forearm: [44, 404, 168, 691, 22], handwearD1Hand: [44, 1033, 79, 176, 18],
    neck: [207, 240, 176, 230], topwear: [34, 367, 435, 843, 22], topwearBadge: [263, 523, 65, 58, 16],
    backHair: [161, 66, 301, 267, 16], earsR: [183, 219, 43, 69], earsL: [328, 217, 56, 68], face: [177, 124, 171, 233],
    mouthClosed: [216, 300, 56, 27, 8], mouthMid: [216, 300, 56, 27, 8], mouthO: [216, 300, 56, 27, 8], mouthOpen: [216, 300, 56, 27, 8],
    nose: [209, 217, 41, 81],
    eyewhiteL: [250, 221, 56, 31, 6], iridesL: [264, 221, 33, 27, 6], eyewhiteR: [185, 220, 34, 29, 6], iridesR: [194, 221, 26, 24, 6],
    eyelashR: [172, 210, 48, 41, 5], closedLashR: [172, 210, 48, 41, 6], eyelashL: [241, 212, 77, 42, 5], closedLashL: [241, 212, 77, 42, 6],
    eyebrowR: [172, 193, 34, 14, 8], eyebrowL: [234, 189, 76, 15, 8],
    headwear: [155, 35, 298, 178, 18], frontHair: [149, 70, 281, 194, 11],
    handwearD0Upper: [332, 432, 176, 388, 16], objects: [86, 616, 331, 354, 24],
    handwearD0Forearm: [212, 710, 263, 118, 14], handwearD0Hand: [120, 762, 159, 141, 14],
  });
  protected readonly face: NurseFace = {
    solid: { x: 240, y: 246, rx: 130, ry: 148, bulge: 62 },
    neck: [292, 372], neckSpan: [405, 318], size: .68,
    lids: [
      { lid: { x: 281, a: -.0073, b: -.051, c: 243.3, white: 'eyewhiteL' }, parts: ['eyewhiteL', 'eyelashL'], iris: 'iridesL', closed: 'closedLashL' },
      { lid: { x: 194, a: -.0179, b: .095, c: 240.1, white: 'eyewhiteR' }, parts: ['eyewhiteR', 'eyelashR'], iris: 'iridesR', closed: 'closedLashR' },
    ],
    fringe: [105, 258], bun: { x: 345, y: 200, reach: 90 }, jaw: [305, 352], mouth: [244, 309],
  };
  private cheer = new Spring(0, 60, 9);
  private plan = new Spring(0, 40, 10);

  override step(dt: number, input: NurseInput) {
    this.cheer.step(input.mood === 'celebrate' ? 1 : 0, dt);
    this.plan.step(input.careplan ? 1 : 0, dt);
    super.step(dt, input);
  }

  protected mouths(open: number, round: number) {
    const shape = open < .14 ? 'mouthClosed' : round > .5 ? 'mouthO' : open < .5 ? 'mouthMid' : 'mouthOpen';
    return { mouthOpen: 0, mouthClosed: 0, mouthMid: 0, mouthO: 0, [shape]: 1 };
  }

  protected bendBody(part: string, p: Point) {
    const x = p[0], y = p[1];
    if (part === 'handwearD1Forearm' || part === 'handwearD1Hand') {
      const down = smooth(440, 1080, y);
      const swing = Math.sin(this.time * 1.05 - .4) * .8 + this.leaning.value * 1.1 + this.cheer.value * 5;
      turn(p, 90, 760, swing * .8 * DEG * smooth(690, 850, y));
      turn(p, 150, 470, swing * DEG * smooth(0, .25, down));
      const at: Point = [mix(x, 150, smooth(480, 640, y)), mix(y, 480, smooth(480, 640, y))], from: Point = [at[0], at[1]];
      this.bendTrunk(at);
      p[0] += at[0] - from[0]; p[1] += at[1] - from[1];
      return;
    }
    const arm = part.startsWith('handwearD0') || part === 'objects';
    if (!arm) { this.bendTrunk(p); return; }
    const shoulder: Point = [425, 485], elbow: Point = [446, 772], wrist: Point = [262, 790];
    const fore = part === 'handwearD0Upper' ? jointWeight(x, y, elbow, shoulder, wrist, 44) : part === 'objects' ? 1 : mix(.35, 1, smooth(480, 390, x));
    const raise = this.chart.value * 7.5 + this.cheer.value * 6 + this.plan.value * -2.5 + Math.sin(this.time * 1.61 - .6) * .5 + this.speech.open * .5;
    if (part === 'handwearD0Hand') turn(p, wrist[0], wrist[1], raise * -.12 * DEG * smooth(275, 215, x));
    turn(p, elbow[0], elbow[1], raise * DEG * fore);
    turn(p, shoulder[0], shoulder[1], (this.leaning.value * .5 - this.cheer.value * 1.5) * DEG * smooth(500, 640, y));
    const w = smooth(520, 680, y);
    const at: Point = [mix(x, 420, w), mix(y, 560, w)], from: Point = [at[0], at[1]];
    this.bendTrunk(at);
    p[0] += at[0] - from[0]; p[1] += at[1] - from[1];
  }

  private bendTrunk(p: Point) {
    const { breath } = this;
    const up = smooth(1000, 440, p[1]);
    const chest = Math.exp(-(((p[0] - 235) / 170) ** 2) - ((p[1] - 580) / 95) ** 2);
    p[0] += (p[0] - 262) * .022 * breath * chest;
    p[1] -= breath * (5 * up + 2 * chest + 1.6 * smooth(90, 200, Math.abs(p[0] - 280)) * up);
    turnSolid(p, { x: 250, y: 620, rx: 260, ry: 420, bulge: 46 }, this.yaw.value * .34 * DEG * up, 0);
    p[0] += this.leaning.value * 9 * up * up;
    // The skirt trails the hips.
    p[0] -= this.leaning.velocity * .9 * smooth(800, 1200, p[1]);
  }
}
