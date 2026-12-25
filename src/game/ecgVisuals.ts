import type Phaser from 'phaser';
import type { ECGSystem } from './systems/ECGSystem';
import type { ECGBoardLayout, Point } from './types';
import { ecgPreparationArt } from './suppliedECGLayout';
import { chestWire, plugAngle, plugReach } from './electrodeArt';

/** Derive the physical slots from the engine, not from the panel decoration. */
export function leadDock(tray: ECGBoardLayout['tray'], index: number) {
  const slot = tray.slots[index];
  return { x: tray.x + slot % tray.columns * tray.spacing, y: tray.y + Math.floor(slot / tray.columns) * tray.rowHeight, width: tray.spacing - 6, height: 47 };
}

/** The three jars standing down the left side of the ECG board. */
export const preparationShelf = (board: ECGBoardLayout['board'], index: number) =>
  ({ x: board.x + 10, y: board.y + 53 + index * 97, width: 96, height: 91 });

/** The wells for the arms and legs stand at both ends of the tray, the chest wells between them. */
export const limbWell = (tray: ECGBoardLayout['tray'], slot: number) => slot % tray.columns % (tray.columns - 1) === 0;

export function createECGStation(scene: Phaser.Scene, layout: ECGBoardLayout, leadCount: number) {
  const { board, image, tray } = layout;
  const { x, y, width, height } = board;
  const panel = scene.add.container(0, 0).setDepth(11);
  const surface = scene.add.graphics();
  panel.add(surface);
  const label = (cx: number, cy: number, copy: string, size: number, color = '#164676') => {
    const text = scene.add.text(cx, cy, copy, {
      // The page has already loaded this face, so the board reads like the panels around it.
      fontFamily: getComputedStyle(document.body).fontFamily, fontStyle: 'bold', fontSize: size + 'px', color, resolution: 2,
      // Thai marks stand above the line.
      padding: { top: 5, bottom: 2 },
    }).setOrigin(.5);
    panel.add(text);
    return text;
  };

  // One candy frame: a soft shadow, a blue edge, a white border and a pale sheet.
  surface.fillStyle(0x3273a6, .14).fillRoundedRect(x - 10, y + 4, width + 20, height + 18, 32);
  surface.fillStyle(0x97c3e5).fillRoundedRect(x - 9, y - 4, width + 18, height + 16, 31);
  surface.fillStyle(0x88bee9).fillRoundedRect(x - 9, y - 9, width + 18, height + 16, 31);
  surface.fillStyle(0xffffff).fillRoundedRect(x - 7, y - 7, width + 14, height + 12, 29);
  surface.fillStyle(0xf3faff).fillRoundedRect(x - 2, y - 2, width + 4, height + 2, 24);
  // The title band shades down in thin steps, because a gradient fill has no round corners.
  const top = { tl: 24, tr: 24, bl: 0, br: 0 }, band = 44;
  surface.fillStyle(0x2570bb).fillRoundedRect(x - 2, y - 2, width + 4, band, top);
  const from = [0x66, 0xbc, 0xf5], to = [0x2f, 0x86, 0xd8];
  for (let i = 0; i < 20; i += 1) {
    const mix = from.map((value, part) => Math.round(value + (to[part] - value) * i / 19));
    surface.fillStyle(mix[0] << 16 | mix[1] << 8 | mix[2]);
    const row = y - 2 + i * 2.05;
    // Follow the curve of the corners.
    const inset = i * 2.05 < 24 ? 24 - Math.sqrt(Math.max(0, 24 ** 2 - (24 - i * 2.05 - 1) ** 2)) : 0;
    surface.fillRect(x - 2 + inset, row, width + 4 - inset * 2, 2.4);
  }
  const heart = { x: x + 29, y: y + 20 };
  const drawHeart = (grow: number, color: number) => surface.fillStyle(color)
    .fillCircle(heart.x - 6.4, heart.y - 4, 7.4 + grow).fillCircle(heart.x + 6.4, heart.y - 4, 7.4 + grow)
    .fillTriangle(heart.x - 13.2 - grow, heart.y - .4, heart.x + 13.2 + grow, heart.y - .4, heart.x, heart.y + 13 + grow * 1.5);
  drawHeart(2.2, 0xffffff);
  drawHeart(0, 0xff6fa9);
  surface.lineStyle(2.2, 0xffffff).beginPath().moveTo(heart.x - 12, heart.y - 1)
    .lineTo(heart.x - 6, heart.y - 1).lineTo(heart.x - 3, heart.y - 7).lineTo(heart.x + 1, heart.y + 6)
    .lineTo(heart.x + 4, heart.y - 1).lineTo(heart.x + 12, heart.y - 1).strokePath();
  label(x + 54, y + 17, 'ติดสาย ECG', 18, '#ffffff').setOrigin(0, .5).setShadow(0, 2, '#1a568f', 1);
  label(x + width - 14, y + 17, 'ผังสาธิต ไม่ใช้ทางคลินิก', 13, '#ffffff').setOrigin(1, .5);

  ecgPreparationArt.filter(item => item.id !== 'kit').forEach((item, index) => {
    const shelf = preparationShelf(board, index);
    const cx = shelf.x + shelf.width / 2;
    surface.fillStyle(0x97c3e5).fillRoundedRect(shelf.x - 1.5, shelf.y + 1, shelf.width + 3, shelf.height + 2, 17);
    surface.fillStyle(0xffffff).fillRoundedRect(shelf.x, shelf.y - 1, shelf.width, shelf.height, 16);
    surface.fillStyle(0xe3f3ff).fillRoundedRect(shelf.x + 3, shelf.y + 2, shelf.width - 6, shelf.height - 6, 13);
    const art = scene.add.image(cx, shelf.y + 35, `ecg-prep-${item.id}`);
    panel.add(art.setScale(62 / Math.max(art.width, art.height, 1)));
    label(cx, shelf.y + 75, item.label, 13);
  });
  panel.add(scene.add.image(image.x + image.width / 2, image.y + image.height / 2, 'ecg-chest')
    .setDisplaySize(image.width, image.height));
  for (const [side, cx] of [['R', image.x + 6], ['L', image.x + image.width + 22]] as const) {
    surface.fillStyle(0xd3ecfd).fillCircle(cx, image.y + 24, 12);
    label(cx, image.y + 23, side, 14);
  }

  const rows = Math.floor((leadCount - 1) / tray.columns);
  const trayTop = tray.y - 28, trayHeight = 56 + rows * tray.rowHeight;
  surface.fillStyle(0xbfe0f7).fillRoundedRect(x + 6, trayTop, width - 12, trayHeight, 17);
  surface.fillStyle(0xd9eefc).fillRoundedRect(x + 6, trayTop + 3, width - 12, trayHeight - 3, 16);
  for (let i = 0; i < leadCount; i += 1) {
    const slot = leadDock(tray, i), limb = limbWell(tray, tray.slots[i]);
    const left = slot.x - slot.width / 2, above = slot.y - slot.height / 2;
    surface.fillStyle(limb ? 0xd9a13c : 0x79b5e2).fillRoundedRect(left - 1, above, slot.width + 2, slot.height + 2, 13);
    surface.fillStyle(0xffffff).fillRoundedRect(left, above, slot.width, slot.height - 1, 12);
    surface.fillStyle(limb ? 0xfff3d4 : 0xe6f5ff).fillRoundedRect(left + 2.5, above + 2.5, slot.width - 5, slot.height - 6, 10);
  }
  const middle = tray.y + rows * tray.rowHeight / 2;
  // A key to the two kinds of well.
  for (const [row, name, edge, fill] of [[-13, 'หน้าอก', 0x79b5e2, 0xe6f5ff], [13, 'แขนขา', 0xd9a13c, 0xfff3d4]] as const) {
    surface.fillStyle(edge).fillRoundedRect(x + 18, middle + row - 9, 18, 18, 6);
    surface.fillStyle(fill).fillRoundedRect(x + 20, middle + row - 7, 14, 14, 4);
    label(x + 42, middle + row - 2, name, 13).setOrigin(0, .5);
  }
  label(x + width - 45, middle - 15, 'ติดแล้ว', 13);
  const tally = label(x + width - 45, middle + 8, '0/' + leadCount, 22, '#c63278');
  return { panel, tally };
}

// Registered to the occupied location, never to the dragged lead identity.
export const leadTagOffsets: Record<string, [number, number]> = {
  V1: [-3, -24], V2: [-10, -24], V3: [-24, 4],
  V4: [-6, 23], V5: [12, 23], V6: [10, -22],
  RA: [0, -24], LA: [0, -24], RL: [0, -24], LL: [0, -24],
};

/** On the large board the cables hang down, so these tags stand clear of them. */
export const boardTagOffsets: typeof leadTagOffsets = { ...leadTagOffsets, V3: [11, -22], V4: [-10, 24], V5: [15, 27], V6: [13, -21] };

/**
 * How the cable of each *site* hangs: where it plugs into the rail, and how far it bows on the way, both sideways from the site.
 * The run belongs to the site and never to the lead on it, so a lead on a wrong site cannot cross another cable either.
 */
export const cableRuns: Record<string, { port: number; bow: number }> = {
  RA: { port: -26, bow: -10 }, RL: { port: -12, bow: -2 }, V1: { port: -18, bow: 0 }, V2: { port: -22, bow: -12 }, V3: { port: -14, bow: -16 },
  V4: { port: -9, bow: 6 }, V5: { port: -11, bow: -10 }, LL: { port: 1, bow: 0 }, V6: { port: 12, bow: 20 }, LA: { port: 34, bow: 48 },
};

/** The rail stands on the rim of the tray, above the wells, so no cable runs over a well or its name. */
export const railY = (tray: ECGBoardLayout['tray']) => tray.y - 33;
export const railPort = (site: ECGSystem['targets'][number], tray: ECGBoardLayout['tray']) =>
  ({ x: site.x + (cableRuns[site.id]?.port ?? 0), y: railY(tray) });

/** Mark *where* a drop can land, never *which* lead belongs there. */
export function paintLeadGuides(g: Phaser.GameObjects.Graphics, ecg: ECGSystem, tray: ECGBoardLayout['tray'],
  pointer: Point, hint: boolean) {
  g.clear();
  const occupied = new Set(Object.values(ecg.placements));
  const active = ecg.selected !== null;
  ecg.targets.forEach((site, i) => {
    if (ecg.selected === site.id) {
      const slot = leadDock(tray, i);
      g.lineStyle(3, 0xef529c, 1)
        .strokeRoundedRect(slot.x - slot.width / 2 - 1, slot.y - slot.height / 2 - 1, slot.width + 2, slot.height + 2, 13);
    }
    const { x, y, snapRadius } = site;
    const hover = active && Math.hypot(x - pointer.x, y - pointer.y) <= snapRadius;
    if (hover && !ecg.validated.has(site.id)) {
      // A neutral focus ring only means the pointer is within snapping range.
      const radius = Math.max(15, snapRadius);
      g.lineStyle(6, 0xffffff, 1).strokeCircle(x, y, radius);
      g.lineStyle(3.2, 0xef529c, 1).strokeCircle(x, y, radius);
    }
    if (occupied.has(site.id)) return;
    const radius = hint ? snapRadius : active ? 7.5 : 6, ink = active ? 0xc63278 : 0x1f6fb4;
    g.fillStyle(0xffffff, active || hint ? .94 : .8).fillCircle(x, y, radius);
    g.lineStyle(active || hint ? 2.2 : 1.8, ink, 1).strokeCircle(x, y, radius);
    g.lineStyle(1.8, ink, 1).lineBetween(x - 3, y, x + 3, y).lineBetween(x, y - 3, x, y + 3);
  });
}

/** A cable that hangs from the middle of an electrode and stands upright in the rail. */
export function cablePath(from: Point, to: Point, bow = 0) {
  const drop = (to.y - from.y) * .42;
  const points: Point[] = [];
  for (let i = 0; i <= 24; i += 1) {
    const t = i / 24, u = 1 - t;
    const first = u * u * u, second = 3 * u * u * t, third = 3 * u * t * t, last = t * t * t;
    points.push({
      x: (first + second) * from.x + (third + last) * to.x + second * bow,
      y: (first + second) * from.y + (third + last) * to.y + (second - third) * drop,
    });
  }
  return points;
}

/** The finished cable of whichever lead is on this site. */
export const siteCable = (site: ECGSystem['targets'][number], tray: ECGBoardLayout['tray']) =>
  cablePath(site, railPort(site, tray), cableRuns[site.id]?.bow);

/** Cache geometry per cable; stationary leads don't rebuild paths every frame. */
export function createCables(scene: Phaser.Scene, ecg: ECGSystem, { tray, image }: ECGBoardLayout) {
  const edge = chestWire.edge * image.width, core = chestWire.core * image.width;
  const ports = ecg.targets.map(site => railPort(site, tray));
  const left = Math.min(...ports.map(port => port.x)), right = Math.max(...ports.map(port => port.x)), y = railY(tray);
  const rail = scene.add.graphics().setDepth(11.8);
  rail.fillStyle(0x12395c, .16).fillRoundedRect(left - 14, y - 2, right - left + 28, 13, 6);
  rail.fillStyle(0x2f6fa8).fillRoundedRect(left - 14, y - 4, right - left + 28, 12, 6);
  rail.fillStyle(0x6fb4e6).fillRoundedRect(left - 12, y - 2.5, right - left + 24, 4, 2);
  ports.forEach(port => rail.fillStyle(0x163b55).fillCircle(port.x, port.y + 2, 3.4));

  const cables = ecg.targets.map(lead => {
    const g = scene.add.graphics().setDepth(12);
    const color = parseInt((lead.art?.color ?? '#587d96').slice(1), 16);
    let prevX = NaN, prevY = NaN, wasHeld = false, wasActive = false, wasOn = '', angle = 0;
    return {
      id: lead.id,
      destroy: () => g.destroy(),
      /** Draws the cable and gives the direction in which it leaves the electrode. */
      draw(object: Point | undefined, held: boolean): number | undefined {
        if (!object || (!held && !ecg.placed.has(lead.id))) {
          g.setVisible(false);
          return undefined;
        }
        g.setVisible(true);
        const active = ecg.selected === lead.id || held;
        g.setAlpha(ecg.selected && !active ? .3 : 1);
        const on = held ? '' : ecg.placements[lead.id];
        if (object.x === prevX && object.y === prevY && held === wasHeld && active === wasActive && on === wasOn) return angle;
        prevX = object.x; prevY = object.y; wasHeld = held; wasActive = active; wasOn = on;
        const site = ecg.targets.find(target => target.id === on);
        // In the hand, the plug slides along the rail below the lead.
        const end = site ? railPort(site, tray) : { x: Math.min(right, Math.max(left, object.x)), y };
        const path = cablePath(object, end, site && cableRuns[site.id]?.bow);
        angle = plugAngle(path, plugReach * image.width);
        g.clear().setDepth(active ? 12.5 : 12);
        if (active) g.lineStyle(8, 0xffffff, .85).strokePoints(path);
        g.lineStyle(edge, 0x214561, 1).strokePoints(path);
        g.lineStyle(core, color, 1).strokePoints(path);
        g.lineStyle(.8, 0xffffff, .48).strokePoints(path.map(p => ({ x: p.x - .65, y: p.y })));
        g.fillStyle(0x163b55).fillRoundedRect(end.x - 5.5, end.y - 6, 11, 13, 3.5);
        g.fillStyle(color).fillRoundedRect(end.x - 4, end.y - 4.5, 8, 10, 2.5);
        return angle;
      },
    };
  });
  return {
    destroy: () => { rail.destroy(); cables.forEach(cable => cable.destroy()); },
    draw: (objects: ReadonlyMap<string, Point>, held: string | undefined, turnPlug: (id: string, angle: number) => void) =>
      cables.forEach(cable => {
        const angle = cable.draw(objects.get(cable.id), cable.id === held);
        if (angle !== undefined) turnPlug(cable.id, angle);
      }),
  };
}
