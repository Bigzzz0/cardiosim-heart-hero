/** Germs on the hands, in percent of the picture. */
export const GERMS = [{ x: 27, y: 32 }, { x: 40, y: 60 }, { x: 22, y: 66 }, { x: 60, y: 34 }, { x: 76, y: 52 }, { x: 62, y: 72 }] as const;
const SCRUB_REACH = 13, SCRUB_LENGTH = 34;
/** Rubbing distance near each germ wears it away. Points are percentages of the picture. */
export function scrub(worn: readonly number[], from: { x: number; y: number }, to: { x: number; y: number }) {
  const travelled = Math.hypot(to.x - from.x, to.y - from.y);
  if (!Number.isFinite(travelled) || !travelled) return worn;
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  return worn.map((value, i) => [from, middle, to].some(point => Math.hypot(point.x - GERMS[i].x, point.y - GERMS[i].y) <= SCRUB_REACH)
    ? Math.min(1, value + travelled / SCRUB_LENGTH) : value);
}
