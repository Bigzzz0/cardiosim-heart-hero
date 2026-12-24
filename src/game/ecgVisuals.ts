import type Phaser from 'phaser';
import type { ECGSystem } from './systems/ECGSystem';
import type { ECGBoardLayout, Point } from './types';
import { ecgPreparationArt } from './suppliedECGLayout';

/** Derive the physical slots from the engine, not from the panel decoration. */
export function leadDock(tray: ECGBoardLayout['tray'], index: number) {
  const slot = tray.slots[index];
  return { x: tray.x + slot % tray.columns * tray.spacing, y: tray.y + Math.floor(slot / tray.columns) * tray.rowHeight, width: tray.spacing - 6, height: 47 };
}

/** Frame of each jar drawn down the left side of the ECG board. */
export const preparationShelf = (board: ECGBoardLayout['board'], index: number) =>
  ({ x: board.x + 13, y: board.y + 52 + index * 71, width: 72, height: 65 });

export function createECGStation(scene: Phaser.Scene, layout: ECGBoardLayout, leadCount: number) {
  const { board, image, tray } = layout;
  const { x, y, width, height } = board;
  const panel = scene.add.container(0, 0).setDepth(11);
  const surface = scene.add.graphics();
  panel.add(surface);
  const label = (cx: number, cy: number, copy: string, size: number, color = '#20445f') => {
    const text = scene.add.text(cx, cy, copy, {
      fontFamily: 'sans-serif', fontStyle: 'bold', fontSize: size + 'px', color, resolution: 2,
    }).setOrigin(.5);
    panel.add(text);
    return text;
  };

  // Bevel and lip reflect the blue enamel used by the outer HUD.
  surface.fillStyle(0x102e43, .18).fillRoundedRect(x + 4, y + 9, width + 2, height + 2, 21);
  surface.fillStyle(0x254d6b).fillRoundedRect(x - 2, y - 2, width + 4, height + 8, 20);
  surface.fillStyle(0xa3cee2).fillRoundedRect(x, y, width, height + 3, 18);
  surface.fillStyle(0xf7fcff).fillRoundedRect(x, y, width, height, 18);
  surface.fillStyle(0x17476a).fillRoundedRect(x + 6, y + 6, width - 12, 35, 13);
  surface.fillStyle(0x266286).fillRoundedRect(x + 9, y + 9, width - 18, 15, 8);
  surface.lineStyle(2.5, 0x83e8ff).beginPath().moveTo(x + 18, y + 24)
    .lineTo(x + 25, y + 24).lineTo(x + 29, y + 16).lineTo(x + 34, y + 32)
    .lineTo(x + 38, y + 24).lineTo(x + 46, y + 24).strokePath();
  label(x + 128, y + 24, 'ECG LEAD STATION', 14, '#ffffff');
  label(x + width - 119, y + 24, 'ผังสาธิต · ไม่ใช้ทางคลินิก', 13, '#ffffff');

  surface.fillStyle(0xe4f1f9).fillRoundedRect(x + 8, y + 47, 82, tray.y - y - 80, 13);
  ecgPreparationArt.forEach((item, index) => {
    const shelf = preparationShelf(board, index);
    const cx = shelf.x + shelf.width / 2, cy = shelf.y + 24;
    surface.fillStyle(0xffffff).fillRoundedRect(shelf.x, shelf.y, shelf.width, shelf.height, 10);
    panel.add(scene.add.image(cx, cy, `ecg-prep-${item.id}`).setDisplaySize(38, 38));
    label(cx, cy + 28, item.label, 11);
  });
  panel.add(scene.add.image(image.x + image.width / 2, image.y + image.height / 2, 'ecg-chest')
    .setDisplaySize(image.width, image.height));
  for (const [side, cx] of [['R', image.x - 11], ['L', image.x + image.width + 22]] as const) {
    surface.fillStyle(0xe4f1f9).fillCircle(cx, image.y + 39, 11);
    label(cx, image.y + 39, side, 14);
  }

  const trayDrop = Math.floor((leadCount - 1) / tray.columns) * tray.rowHeight;
  surface.fillStyle(0xd6e8f3).fillRoundedRect(x + 8, tray.y - 28, width - 16, 56 + trayDrop, 13);
  for (let i = 0; i < leadCount; i += 1) {
    const slot = leadDock(tray, i);
    const left = slot.x - slot.width / 2;
    const top = slot.y - slot.height / 2;
    surface.fillStyle(0x94b6ce).fillRoundedRect(left, top, slot.width, slot.height, 10);
    surface.fillStyle(0xf5fbff).fillRoundedRect(left + 1, top + 2, slot.width - 2, slot.height - 3, 9);
  }
  label(x + 51, tray.y + trayDrop / 2, 'ถาดสาย', 13);
  label(x + width - 47, tray.y + trayDrop / 2 - 10, 'วางแล้ว', 11);
  const tally = label(x + width - 47, tray.y + trayDrop / 2 + 8, '0/' + leadCount, 17);
  return { panel, tally };
}

// Registered to the occupied location, never to the dragged lead identity.
export const leadTagOffsets: Record<string, [number, number]> = {
  V1: [-3, -24], V2: [-10, -24], V3: [-24, 4],
  V4: [-6, 23], V5: [12, 23], V6: [10, -22],
  RA: [0, -24], LA: [0, -24], RL: [0, -24], LL: [0, -24],
};

/** Mark *where* a drop can land, never *which* lead belongs there. */
export function paintLeadGuides(g: Phaser.GameObjects.Graphics, ecg: ECGSystem, tray: ECGBoardLayout['tray'],
  pointer: Point, hint: boolean) {
  g.clear();
  const occupied = new Set(Object.values(ecg.placements));
  const active = ecg.selected !== null;
  ecg.targets.forEach((site, i) => {
    if (ecg.selected === site.id) {
      const slot = leadDock(tray, i);
      g.lineStyle(2.5, 0x175f93, 1)
        .strokeRoundedRect(slot.x - slot.width / 2, slot.y - slot.height / 2, slot.width, slot.height, 10);
    }
    const { x, y, snapRadius } = site;
    const hover = active && Math.hypot(x - pointer.x, y - pointer.y) <= snapRadius;
    if (hover && !ecg.validated.has(site.id)) {
      // A neutral focus ring only means the pointer is within snapping range.
      const radius = Math.max(15, snapRadius);
      g.lineStyle(4.5, 0xffffff, 1).strokeCircle(x, y, radius);
      g.lineStyle(2.2, 0x175f93, 1).strokeCircle(x, y, radius);
    }
    if (occupied.has(site.id)) return;
    const radius = hint ? snapRadius : active ? 7.5 : 5.5;
    g.fillStyle(0xffffff, active || hint ? .92 : .68).fillCircle(x, y, radius);
    g.lineStyle(active || hint ? 1.8 : 1.2, 0x285570, active || hint ? 1 : .78).strokeCircle(x, y, radius);
    g.lineStyle(1.5, 0x285570, .92).lineBetween(x - 3, y, x + 3, y).lineBetween(x, y - 3, x, y + 3);
  });
}

/** Flexible lead with a shorter bend near its home well, including during drag. */
export function cablePath(from: Point, to: Point, lane = 0) {
  const bend = Math.min(84, Math.hypot(from.x - to.x, from.y - to.y) * .4);
  const points: Point[] = [];
  for (let i = 0; i <= 24; i += 1) {
    const t = i / 24, u = 1 - t;
    const first = u * u * u, second = 3 * u * u * t, third = 3 * u * t * t, last = t * t * t;
    points.push({
      x: (first + second) * from.x + (third + last) * to.x + second * (bend * .1 + lane),
      y: (first + second) * from.y + (third + last) * to.y + (second - third * .5) * bend,
    });
  }
  return points;
}

/** Cache geometry per cable; stationary leads don't rebuild paths every frame. */
export function createCables(scene: Phaser.Scene, ecg: ECGSystem, tray: ECGBoardLayout['tray']) {
  const cables = ecg.targets.map((lead, index) => {
    const g = scene.add.graphics().setDepth(12);
    const well = leadDock(tray, index);
    const end = { x: well.x, y: well.y - 5 };
    const color = parseInt((lead.art?.color ?? '#587d96').slice(1), 16);
    let prevX = NaN, prevY = NaN, wasHeld = false, wasActive = false;
    return {
      id: lead.id,
      destroy: () => g.destroy(),
      draw(object: Point | undefined, held: boolean) {
        if (!object || (!held && !ecg.placed.has(lead.id))) {
          g.setVisible(false);
          return;
        }
        g.setVisible(true);
        const active = ecg.selected === lead.id || held;
        g.setAlpha(ecg.selected && !active ? .3 : 1);
        if (object.x === prevX && object.y === prevY && held === wasHeld && active === wasActive) return;
        prevX = object.x; prevY = object.y; wasHeld = held; wasActive = active;
        const path = cablePath({ x: prevX + 2, y: prevY + 8 }, end, (tray.slots[index] % tray.columns - (tray.columns - 1) / 2) * 4);
        g.clear().setDepth(active ? 12.5 : 12);
        if (active) g.lineStyle(8, 0xffffff, .85).strokePoints(path);
        g.lineStyle(5.1, 0x163b55, .94).strokePoints(path);
        g.lineStyle(3.2, color, 1).strokePoints(path);
        g.lineStyle(.8, 0xffffff, .48).strokePoints(path.map(p => ({ x: p.x - .65, y: p.y })));
      },
    };
  });
  return {
    destroy: () => cables.forEach(cable => cable.destroy()),
    draw: (objects: ReadonlyMap<string, Point>, held?: string) =>
      cables.forEach(cable => cable.draw(objects.get(cable.id), cable.id === held)),
  };
}
