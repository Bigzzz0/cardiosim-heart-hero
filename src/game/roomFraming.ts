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
