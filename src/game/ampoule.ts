/** Opening the ampoule: wipe its neck with the pad, then snap the top away. Lengths are in ampoule art units. */
export const NECK = { x: 60, y: 66, reach: 30 } as const;
export const WIPE_LENGTH = 190;
export const SNAP_PULL = 62;

type Point = { x: number; y: number };

/** Only the part of a stroke that touches the neck cleans it. */
export function wipeNeck(cleaned: number, from: Point, to: Point) {
  const travelled = Math.hypot(to.x - from.x, to.y - from.y);
  if (!Number.isFinite(travelled) || !travelled) return cleaned;
  const samples = Math.min(40, Math.ceil(travelled / 5));
  let touched = 0;
  for (let i = 0; i < samples; i += 1) {
    const t = (i + .5) / samples;
    if (Math.hypot(from.x + (to.x - from.x) * t - NECK.x, from.y + (to.y - from.y) * t - NECK.y) <= NECK.reach) touched += 1;
  }
  return Math.min(1, cleaned + travelled * touched / samples / WIPE_LENGTH);
}

/** How far the top has bent, from 0 to 1. It gives way at 1. */
export const bend = (from: Point, to: Point) => Math.min(1, Math.max(0, Math.hypot(to.x - from.x, to.y - from.y) / SNAP_PULL));

/** Air left in the barrel after drawing up; each tap sends one bubble out through the needle. */
export const BUBBLES = [{ at: .24, y: 43, r: 5 }, { at: .5, y: 57, r: 6.5 }, { at: .74, y: 47, r: 4.5 }] as const;
