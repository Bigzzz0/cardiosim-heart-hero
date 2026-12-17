import type { MedicalTool, Point } from './types';

// ToolCustomArt is drawn in 96 × 80. The original sprite anchors belong
// to different assets and would place the earpieces on the inspection point.
const contacts: Record<string, Point> = {
  stethoscope: { x: 73 / 96, y: 26 / 80 },
  bp: { x: 27 / 96, y: 34 / 80 },
  spo2: { x: 28 / 96, y: 51 / 80 },
  interview: { x: .12, y: .88 },
};

export function instrumentPose(tool: MedicalTool, illustrated: boolean, point: Point,
  age: number, total: number, reduced: boolean) {
  const visual = tool.visual;
  const size = visual?.contactSize ?? { x: 65, y: 65 };
  const anchor = (illustrated && contacts[tool.id]) || visual?.contactAnchor || { x: .5, y: .5 };
  const offset = visual?.contactOffset ?? { x: 34, y: -20 };
  const progress = reduced ? 1 : Math.min(1, Math.max(0, age / Math.max(1, total)));
  const settle = reduced ? 0 : Math.max(0, 1 - age / 165) ** 2;
  const scan = Math.sin(progress * Math.PI * 2) * Math.sin(progress * Math.PI);
  const effect = visual?.contactEffect;
  const pressure = effect === 'pressure' ? Math.sin(progress * Math.PI) * .09 : 0;
  const scale = 1 + pressure - .13 * settle;
  const tilt = effect === 'listen' ? scan * 8 : effect === 'sensor' ? -settle * 12 : 0;
  return {
    x: point.x + offset.x + (effect === 'inspect' ? scan * 5 : 0),
    y: point.y + offset.y - 12 * settle,
    width: size.x * scale, height: (illustrated ? size.x * 80 / 96 : size.y) * scale,
    anchor, angle: (visual?.contactAngle ?? 0) + tilt, settle,
  };
}

/** Short return arc in screen space so an interview zoom cannot pull the destination away. */
export function returnArc(start: Point, end: Point, t: number) {
  const lift = Math.min(52, Math.hypot(end.x - start.x, end.y - start.y) * .15);
  return {
    x: start.x + (end.x - start.x) * t,
    y: start.y + (end.y - start.y) * t - lift * 4 * t * (1 - t),
  };
}
