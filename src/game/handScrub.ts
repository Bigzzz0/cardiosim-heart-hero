/**
 * Washing both hands: lather the palms, turn them over, lather the backs, then rinse.
 * Everything here is geometry on a 320 x 200 stage. Practice only: technique is not assessed.
 */
export type Point = { x: number; y: number };
export type Side = 'palm' | 'back';
export const STAGE = { width: 320, height: 200 } as const;
/** The left hand turns over around this line; the right hand mirrors it across the stage. */
export const HAND_AXIS = 86;

/** Fingers, palm and wrist of the left hand as thick lines: from, to, width. Palm side, thumb outwards. */
export const BONES = {
  wrist: [88, 150, 88, 214, 44], palm: [77, 119, 98, 119, 62], thumb: [58, 138, 28, 99, 22],
  index: [65, 96, 53, 41, 20], middle: [82, 92, 80, 27, 21], ring: [98, 94, 104, 35, 20], little: [113, 102, 127, 61, 17],
} as const;

const mirrored = (side: Side) => ([x1, y1, x2, y2, width]: readonly [number, number, number, number, number]) => {
  const turn = (x: number) => side === 'palm' ? x : 2 * HAND_AXIS - x;
  return [
    { from: { x: turn(x1), y: y1 }, to: { x: turn(x2), y: y2 }, width },
    { from: { x: STAGE.width - turn(x1), y: y1 }, to: { x: STAGE.width - turn(x2), y: y2 }, width },
  ];
};
const limbs = { palm: Object.values(BONES).flatMap(mirrored('palm')), back: Object.values(BONES).flatMap(mirrored('back')) };

/** Shortest distance from a point to a stroke. */
function gap(point: Point, from: Point, to: Point) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / length)) : 0;
  return Math.hypot(point.x - from.x - dx * t, point.y - from.y - dy * t);
}
export const onHands = (point: Point, side: Side, margin = 0) =>
  limbs[side].some(limb => gap(point, limb.from, limb.to) <= limb.width / 2 + margin);

const SPACING = 13;
function patches(side: Side) {
  const found: Point[] = [];
  for (let y = 26; y <= 174; y += SPACING) for (let x = 12; x <= STAGE.width - 12; x += SPACING) {
    if (onHands({ x, y }, side, -2)) found.push({ x, y });
  }
  return found;
}
/** Small patches of skin; each one holds its own foam. */
export const PATCHES: Record<Side, readonly Point[]> = { palm: patches('palm'), back: patches('back') };

type Germ = Point & { /** Half worn away, it runs here. */ hop?: Point };
export const GERMS: Record<Side, readonly Germ[]> = {
  palm: [{ x: 55, y: 58 }, { x: 92, y: 126, hop: { x: 43, y: 117 } }, { x: 217, y: 56 }, { x: 238, y: 118, hop: { x: 266, y: 62 } }],
  back: [{ x: 69, y: 50, hop: { x: 98, y: 92 } }, { x: 82, y: 146 }, { x: 250, y: 50, hop: { x: 206, y: 104 } }, { x: 232, y: 140 }],
};

export interface Lather { side: Side; foam: readonly number[]; germs: readonly number[] }
export const freshLather = (side: Side): Lather =>
  ({ side, foam: PATCHES[side].map(() => 0), germs: GERMS[side].map(() => 0) });
export const germSpot = (side: Side, index: number, worn: number): Point => {
  const germ = GERMS[side][index];
  return worn >= .5 && germ.hop ? germ.hop : germ;
};
export const germsLeft = ({ germs }: Lather) => germs.filter(worn => worn < 1).length;
/** Share of the skin with foam on it, 0 to 1. */
export const coverage = ({ foam }: Lather) => foam.filter(value => value >= .6).length / foam.length;

const SOAP_REACH = 20, GERM_REACH = 21, FOAM_LENGTH = 24, GERM_LENGTH = 66;
/** One rub. Only the length of the stroke counts, so a slow hand and a fast one do the same work. */
export function scrub(lather: Lather, from: Point, to: Point): Lather {
  const travelled = Math.hypot(to.x - from.x, to.y - from.y);
  if (!Number.isFinite(travelled) || !travelled) return lather;
  // Several slow events must add up to one fast one, so long strokes are walked in short steps.
  const steps = Math.max(1, Math.min(60, Math.ceil(travelled / 9)));
  const foam = [...lather.foam], germs = [...lather.germs];
  for (let i = 0; i < steps; i += 1) {
    const at = { x: from.x + (to.x - from.x) * (i + .5) / steps, y: from.y + (to.y - from.y) * (i + .5) / steps };
    PATCHES[lather.side].forEach((patch, n) => {
      if (Math.hypot(patch.x - at.x, patch.y - at.y) <= SOAP_REACH) foam[n] = Math.min(1, foam[n] + travelled / steps / FOAM_LENGTH);
    });
    germs.forEach((worn, n) => {
      if (worn >= 1) return;
      const spot = germSpot(lather.side, n, worn);
      if (Math.hypot(spot.x - at.x, spot.y - at.y) <= GERM_REACH) germs[n] = Math.min(1, worn + travelled / steps / GERM_LENGTH);
    });
  }
  return { ...lather, foam, germs };
}

/** The button does the same job hand by hand: two germs and the foam over that hand. */
export function scrubHand(lather: Lather): Lather {
  const first = lather.germs.findIndex(worn => worn < 1);
  if (first < 0) return lather;
  const left = GERMS[lather.side][first].x < STAGE.width / 2;
  const mine = (point: Point) => point.x < STAGE.width / 2 === left;
  return { ...lather,
    foam: lather.foam.map((value, i) => mine(PATCHES[lather.side][i]) ? 1 : value),
    germs: lather.germs.map((worn, i) => mine(GERMS[lather.side][i]) ? 1 : worn) };
}

const STREAM = 27, RINSE_SECONDS = .3;
/** Water falls straight down, so it clears a column of foam under the tap. */
export function rinse(foam: readonly number[], side: Side, x: number, seconds: number): readonly number[] {
  if (!(seconds > 0) || !Number.isFinite(x)) return foam;
  return foam.map((value, i) => value && Math.abs(PATCHES[side][i].x - x) <= STREAM ? Math.max(0, value - seconds / RINSE_SECONDS) : value);
}
export const foamLeft = (foam: readonly number[]) => foam.filter(value => value > 0).length / foam.length;

export const STAR_COVER = [.7, .9] as const;
/** How well the foam covered both sides. Finishing is always worth one star. */
export function washStars(covers: readonly number[]): 1 | 2 | 3 {
  const least = covers.length ? Math.min(...covers) : 0;
  return least >= STAR_COVER[1] ? 3 : least >= STAR_COVER[0] ? 2 : 1;
}
