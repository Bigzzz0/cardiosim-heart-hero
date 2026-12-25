/** How a carried thing behaves: weight, tilt, and the soft pull of a slot. Pure numbers, no DOM. */
import type { Point } from './types';

/** A press that moves less than this is a tap. */
export const dragSlop = 8;
/** Clear space between a fingertip and the middle of the piece it carries. */
export const fingerLift = 62;
/** A piece within this distance of a slot is caught: it clicks, and letting go lands it there. */
export const catchReach = 14;
/** A slot starts to pull from here. */
export const pullReach = 34;

/** Where a carried piece is. This is also the point that decides what it lands on. */
export function carryPoint(pointer: Point, touch: boolean, screenHeight: number): Point {
  if (!touch) return { x: pointer.x, y: pointer.y };
  // The piece sinks back to the finger along the bottom edge, so the lowest slot can still be reached.
  return { x: pointer.x, y: pointer.y - Math.min(fingerLift, Math.max(0, screenHeight - pointer.y)) };
}

export type Near<T> = { slot: T; gap: number };

/** The slot at a point, or else the closest one around it. Knows nothing about which slot is right. */
export function nearestSlot<T>(at: Point, find: (x: number, y: number) => T | null, same: (a: T, b: T) => boolean = Object.is): Near<T> | null {
  const direct = find(at.x, at.y);
  if (direct) return { slot: direct, gap: 0 };
  for (const gap of [catchReach, pullReach]) {
    const seen: { slot: T; count: number }[] = [];
    for (let i = 0; i < 12; i += 1) {
      const angle = i / 12 * Math.PI * 2;
      const slot = find(at.x + Math.cos(angle) * gap, at.y + Math.sin(angle) * gap);
      if (!slot) continue;
      const known = seen.find(entry => same(entry.slot, slot));
      if (known) known.count += 1;
      else seen.push({ slot, count: 1 });
    }
    // More of the ring inside a slot means the piece is nearer to it.
    const best = seen.sort((a, b) => b.count - a.count)[0];
    if (best) return { slot: best.slot, gap };
  }
  return null;
}

/** How far a slot draws the piece towards its middle. The same for every slot. */
export function pullTowards(at: Point, middle: Point, caught: boolean): Point {
  const dx = middle.x - at.x, dy = middle.y - at.y;
  const distance = Math.hypot(dx, dy);
  if (!distance) return { x: 0, y: 0 };
  const pull = Math.min(distance * .5, caught ? 20 : 7) / distance;
  return { x: dx * pull, y: dy * pull };
}

export type Spring = { value: number; speed: number };
/** One damped spring. Small steps keep it steady when a frame is late. */
export function stepSpring(spring: Spring, target: number, seconds: number, stiffness: number, damping: number): Spring {
  let { value, speed } = spring;
  let left = Math.min(.064, Math.max(0, seconds));
  while (left > 0) {
    const step = Math.min(.006, left);
    speed += ((target - value) * stiffness - speed * damping) * step;
    value += speed * step;
    left -= step;
  }
  return { value, speed };
}

/** Degrees a piece leans when it is swung at this many pixels a second. */
export const leanFor = (speed: number, most = 13) => most * Math.tanh(speed / 1100);

/** Pixels a second a panel rolls under a piece held against its top or bottom edge. `moved` is how far the hand has gone down since it picked the piece up. */
export function rollSpeed(y: number, top: number, bottom: number, moved: number) {
  const edge = Math.min(48, (bottom - top) / 5);
  if (edge <= 0) return 0;
  if (moved > 24 && y > bottom - edge) return 520 * Math.min(1, (y - bottom + edge) / edge);
  if (moved < -24 && y < top + edge) return -520 * Math.min(1, (top + edge - y) / edge);
  return 0;
}
