import type { Point } from './types';

type Box = { x: number; y: number; width: number; height: number };
type Drawn = { left: number; top: number; width: number; height: number };

/** Furthest a tap may land from a site and still mean it, in screen pixels. */
export const TAP_REACH = 30;

/** The site nearest to a tap on the chest picture. Every site has the same reach. */
export function nearestSite<T extends Point>(sites: readonly T[], image: Box, drawn: Drawn, tap: Point, reach = TAP_REACH): T | undefined {
  if (!drawn.width || !drawn.height) return undefined;
  let best: T | undefined, closest = reach;
  for (const site of sites) {
    const x = drawn.left + (site.x - image.x) / image.width * drawn.width;
    const y = drawn.top + (site.y - image.y) / image.height * drawn.height;
    const gap = Math.hypot(tap.x - x, tap.y - y);
    if (gap <= closest) { best = site; closest = gap; }
  }
  return best;
}
