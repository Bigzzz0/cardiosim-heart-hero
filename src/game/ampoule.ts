/** Opening the ampoule: wipe its neck with the pad, then bend the top until it snaps. Lengths are in ampoule art units. */
export const NECK = { x: 60, y: 66, reach: 30 } as const;
export const WIPE_LENGTH = 190;
/** A pull this long is all the bend the glass can take. */
export const SNAP_PULL = 112;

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

/** How far the top has bent, from 0 to 1. It gives way by itself at 1. */
export const bend = (from: Point, to: Point) => Math.min(1, Math.max(0, Math.hypot(to.x - from.x, to.y - from.y) / SNAP_PULL));

/** Letting go inside the green band snaps the neck cleanly; the middle of it is the best spot. */
export const SNAP_ZONE = { from: .54, to: .84, bestFrom: .63, bestTo: .76 } as const;
export type Snap = 'none' | 'good' | 'perfect' | 'rough';
export function snapAt(tension: number): Snap {
  if (!Number.isFinite(tension) || tension < SNAP_ZONE.from) return 'none';
  if (tension > SNAP_ZONE.to) return 'rough';
  return tension >= SNAP_ZONE.bestFrom && tension <= SNAP_ZONE.bestTo ? 'perfect' : 'good';
}
export const snapStars = { none: 0, rough: 1, good: 2, perfect: 3 } as const;
/** Holding the button bends the top at this pace instead of a pull. */
export const HOLD_TO_BREAK = 1.7;

/** Air left in the barrel after drawing up. `at` is a share of the drawn dose, `y` a share of the barrel's height. */
export const BUBBLES = [{ at: .26, y: .34, r: 5 }, { at: .52, y: .68, r: 6.6 }, { at: .77, y: .44, r: 4.4 }] as const;

/** Seconds of steady pushing: first the air leaves, then a drop shows, then medicine is lost. */
export const PUSH = { air: 1.15, clean: 1.85, end: 2.6 } as const;
export const airOut = (seconds: number) => Math.min(1, Math.max(0, seconds / PUSH.air));
/** Drops that left the needle after the air, 0 to 3. One drop is the sign to stop. */
export const dropsOut = (seconds: number) => seconds < PUSH.air ? 0 : seconds <= PUSH.clean ? 1 : seconds < PUSH.end ? 2 : 3;
export function pushStars(seconds: number): 0 | 1 | 2 | 3 {
  if (!(seconds >= PUSH.air)) return 0;
  return seconds <= PUSH.clean ? 3 : seconds < PUSH.end ? 2 : 1;
}
