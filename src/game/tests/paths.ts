import type { Point } from '../types';

const side = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));

export const pathsCross = (one: Point[], two: Point[]) => one.slice(1).some((b, i) => two.slice(1).some((d, j) => {
  const a = one[i], c = two[j];
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
}));

export const distanceToPath = (point: Point, path: Point[]) => Math.min(...path.slice(1).map((b, i) => {
  const a = path[i], dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
}));
