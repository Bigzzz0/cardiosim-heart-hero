import type { Point } from './types';

/** How clean, wiped or gelled each electrode site is, from 0 to 1. */
export type SiteProgress = Readonly<Record<string, number>>;
/** Positions and distances are fractions of the chest picture's width. */
export interface PrepSite extends Point { id: string }

export const RUB_RADIUS = .09;
/** Stroke length needed inside a site's radius: cotton takes a real rub, alcohol about one wipe. */
export const RUB_LENGTH = { cotton: .3, alcohol: .16 } as const;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Add one stroke. It is sampled, so a fast swipe counts for every site it crosses. */
export function rub(progress: SiteProgress, sites: readonly PrepSite[], from: Point, to: Point, length: number): SiteProgress {
  const travelled = distance(from, to);
  if (!Number.isFinite(travelled) || !travelled) return progress;
  const samples = Math.min(60, Math.ceil(travelled / .02));
  const next = { ...progress };
  for (let i = 0; i < samples; i += 1) {
    const t = (i + .5) / samples;
    const at = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    for (const site of sites) {
      if (distance(site, at) <= RUB_RADIUS) next[site.id] = Math.min(1, (next[site.id] ?? 0) + travelled / samples / length);
    }
  }
  return next;
}

/** One dab of gel goes on the nearest bare site within reach. */
export function dab(progress: SiteProgress, sites: readonly PrepSite[], at: Point, reach: number): SiteProgress {
  const nearest = sites.filter(site => !isDone(progress, site.id) && distance(site, at) <= reach)
    .sort((a, b) => distance(a, at) - distance(b, at))[0];
  return nearest ? { ...progress, [nearest.id]: 1 } : progress;
}

export const isDone = (progress: SiteProgress, id: string) => (progress[id] ?? 0) >= .999;
export const doneCount = (progress: SiteProgress, sites: readonly PrepSite[]) => sites.filter(site => isDone(progress, site.id)).length;
