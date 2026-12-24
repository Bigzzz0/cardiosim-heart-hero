import type { Hotspot } from './types';
import type { Rect } from './presentationCoordinates';

/** Reserve the progress pill below the hands, but never pan the first target behind the monitor. */
export function examCenterY(center: number, zoom: number, height: number, targets: readonly Hotspot[],
  top: number, bottom: number) {
  if (!targets.length || top >= bottom || zoom <= 0) return center;
  const upper = Math.min(...targets.map(t => (t.y - center) * zoom + height / 2 - Math.max(22, t.radius * zoom)));
  const lower = Math.max(...targets.map(t => (t.y - center) * zoom + height / 2 + Math.max(22, t.radius * zoom)));
  const roomToPan = Math.max(0, upper - top - 6);
  const needed = Math.max(0, lower + 50 - bottom);
  return center + Math.min(needed, roomToPan) / zoom;
}

/** Zoom a narrow phone view out just enough to show every point still in play. */
export function fitTargetsX(centerX: number, zoom: number, width: number, targets: readonly Hotspot[]) {
  if (!targets.length || zoom <= 0) return { centerX, zoom };
  const left = Math.min(...targets.map(t => t.x)), right = Math.max(...targets.map(t => t.x));
  const margin = 34;
  const inside = (x: number) => Math.abs((x - centerX) * zoom) <= width / 2 - margin;
  if (inside(left) && inside(right)) return { centerX, zoom };
  return { centerX: (left + right) / 2, zoom: Math.min(zoom, (width - margin * 2) / Math.max(1, right - left)) };
}

/** A phone on its side: put every point in the opening between the top bar, the tray and the notes. */
export function fitTargetsIn(open: { left: number; top: number; right: number; bottom: number },
  width: number, height: number, zoom: number, targets: readonly Hotspot[]) {
  const roomX = open.right - open.left, roomY = open.bottom - open.top;
  if (!targets.length || zoom <= 0 || roomX < 120 || roomY < 90) return null;
  const left = Math.min(...targets.map(t => t.x)), right = Math.max(...targets.map(t => t.x));
  const top = Math.min(...targets.map(t => t.y)), bottom = Math.max(...targets.map(t => t.y));
  // Half a 44 px touch target and a little air around the outermost points.
  const margin = 28;
  const fitted = Math.max(.34, Math.min(zoom, (roomX - margin * 2) / Math.max(1, right - left), (roomY - margin * 2) / Math.max(1, bottom - top)));
  return {
    zoom: fitted,
    centerX: (left + right) / 2 + (width / 2 - (open.left + open.right) / 2) / fitted,
    centerY: (top + bottom) / 2 + (height / 2 - (open.top + open.bottom) / 2) / fitted,
  };
}

/** Lift targets above the tray, but never push the highest one behind the top bar. */
export function liftAboveTray(needed: number, highest: number, hudBottom: number) {
  return Math.min(needed, Math.max(0, highest - hudBottom));
}

/** Reframe only when a dock would cover the station; all input uses the same camera. */
export function stationFrame(board: Rect, width: number, centerX: number, zoom: number,
  leftDock: number, rightDock: number) {
  const current = { centerX, zoom };
  const gap = rightDock - leftDock;
  if (gap < board.width * .48 || leftDock < 0 || rightDock > width) return current;
  const start = width / 2 + (board.x - centerX) * zoom;
  const inset = 8;
  if (start > leftDock + inset && start + board.width * zoom < rightDock - inset) return current;
  const fitted = Math.max(.55, Math.min(zoom, (gap - inset * 2) / board.width));
  return {
    centerX: board.x + board.width / 2 + (width - leftDock - rightDock) / (2 * fitted),
    zoom: fitted,
  };
}
