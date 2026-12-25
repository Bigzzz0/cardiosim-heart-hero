import { ASSETS } from '../constants/assets';
import source from './suppliedECGArt.json';
import { plugAngle, plugReach } from './electrodeArt';
import type { ECGBoardLayout, ECGTarget, Point } from './types';

/** Source-drawn positions, mapped onto an aspect-correct torso with no answer labels. */
export const suppliedECGLayout: ECGBoardLayout = {
  board: { x: 310, y: 105, width: 530, height: 470 },
  image: { x: 423, y: 150, width: 355, height: 355 * source.size[1] / source.size[0] },
  tray: { x: 450, y: 487, spacing: 68, columns: 5, rowHeight: 51,
    // Row 1: RA V1 V3 V5 LA. Row 2: RL V2 V4 V6 LL. Cables then hang almost straight down.
    slots: [1, 6, 2, 7, 3, 8, 0, 4, 5, 9] },
};

// Letter buttons sit on the side that keeps their guide lines from crossing.
const mobileLabels: Record<string, Point> = {
  RA: { x: .1, y: .1 }, V1: { x: 0, y: .3 }, V3: { x: .1, y: .5 }, V4: { x: 0, y: .7 }, RL: { x: .1, y: .9 },
  LA: { x: .9, y: .1 }, V2: { x: 1, y: .3 }, V6: { x: .9, y: .5 }, V5: { x: 1, y: .7 }, LL: { x: .9, y: .9 },
};
// Short boards zig-zag two columns a side; both spreads keep 44px buttons from touching.
// The arms take the inner column: an outer letter there would send its wire behind the V1 or V2 button.
const shortLabels: Record<string, Point> = {
  RA: { x: .085, y: .09 }, V1: { x: -.13, y: .29 }, V3: { x: .085, y: .53 }, V4: { x: -.13, y: .74 }, RL: { x: .085, y: .89 },
  LA: { x: .915, y: .09 }, V2: { x: 1.13, y: .29 }, V6: { x: .915, y: .51 }, V5: { x: 1.13, y: .74 }, LL: { x: .915, y: .89 },
};
/** The smallest phones: the letters stand on the arms, so the chest can take the whole width. */
export const tightLabels: Record<string, Point> = {
  RA: { x: .015, y: .265 }, V1: { x: .15, y: .425 }, V3: { x: .015, y: .585 }, V4: { x: .15, y: .745 }, RL: { x: .015, y: .9 },
  LA: { x: .985, y: .265 }, V2: { x: .85, y: .425 }, V6: { x: .985, y: .585 }, V5: { x: .85, y: .745 }, LL: { x: .985, y: .9 },
};
// These two wires sag below the electrodes that lie on the straight line to their letters.
const letterSag: Record<string, Point> = { V3: { x: .42, y: .62 }, V4: { x: .42, y: .68 } };
/** The wire from an electrode site to its letter button, as a quadratic curve in fractions of the chest picture. */
export function letterWire(site: ECGTarget, label: Point): [Point, Point, Point] {
  const { image } = suppliedECGLayout;
  const from = { x: (site.x - image.x) / image.width, y: (site.y - image.y) / image.height };
  return [from, letterSag[site.id] ?? { x: (from.x + label.x) / 2, y: (from.y + label.y) / 2 }, label];
}
/** The direction in which that wire leaves the electrode, in radians on screen: towards the point where the plug ends. */
export function letterPlugAngle(site: ECGTarget, label: Point) {
  const { image } = suppliedECGLayout;
  const [a, c, b] = letterWire(site, label);
  return plugAngle(Array.from({ length: 101 }, (_, i) => {
    const t = i / 100, u = 1 - t;
    return { x: (u * u * a.x + 2 * u * t * c.x + t * t * b.x) * image.width, y: (u * u * a.y + 2 * u * t * c.y + t * t * b.y) * image.height };
  }), plugReach * image.width);
}
type LeadArt = { id: string; x: number; y: number; color: string; electrode?: string; cable?: string };
const suppliedLeads: LeadArt[] = [...ASSETS.ecg.chestLeads, ...ASSETS.ecg.limbLeads];
export const suppliedECGTargets: ECGTarget[] = suppliedLeads.map((lead, _index, leads) => {
  const image = suppliedECGLayout.image;
  const closest = Math.min(...leads.filter(other => other.id !== lead.id).map(other => Math.hypot((lead.x - other.x) * image.width, (lead.y - other.y) * image.height)));
  return { id: lead.id, label: lead.id, x: image.x + lead.x * image.width, y: image.y + lead.y * image.height,
    snapRadius: Math.min(19, closest * .45), mobileLabel: mobileLabels[lead.id], shortLabel: shortLabels[lead.id],
    hint: 'ตำแหน่งจากภาพต้นฉบับเวชนิทัศน์ · รอผู้เชี่ยวชาญตรวจรับรอง', art: { electrode: lead.electrode, cable: lead.cable, color: lead.color } };
});

export const ecgPreparationArt = [
  { id: 'cotton', label: 'สำลี', sprite: ASSETS.ecg.tray.cottonJar },
  { id: 'alcohol', label: 'แอลกอฮอล์', sprite: ASSETS.ecg.tray.alcoholCleanser },
  { id: 'gel', label: 'เจล', sprite: ASSETS.ecg.tray.electrodeGel },
  { id: 'kit', label: 'ชุดอุปกรณ์', sprite: ASSETS.ecg.tray.firstAidBox },
] as const;
