import type Phaser from 'phaser';
import type { Hotspot, InteractionPreview } from './types';
import type { Rect } from './presentationCoordinates';

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(n, b));

/** Fit a fixed-pixel callout without covering a neighbouring exam target. */
export function hintBounds(view: Rect, zoom: number, spot: Hotspot, spots: readonly Hotspot[],
  textWidth: number, textHeight: number) {
  const px = 1 / zoom;
  const inset = Math.min(view.width / 4, view.height / 4, 9 * px);
  const scale = Math.min(px, (view.width - 2 * inset) / textWidth, (view.height - 2 * inset) / textHeight);
  const width = textWidth * scale;
  const height = textHeight * scale;
  const gap = Math.max(spot.radius, 22 * px) + 12 * px;
  const candidates = [
    [spot.x + gap, spot.y - height / 2],
    [spot.x - gap - width, spot.y - height / 2],
    [spot.x - width / 2, spot.y - gap - height],
    [spot.x - width / 2, spot.y + gap],
  ];
  const boxes = candidates.map(([left, top]) => {
    const x = clamp(left, view.x + inset, view.x + view.width - width - inset);
    const y = clamp(top, view.y + inset, view.y + view.height - height - inset);
    let penalty = Math.hypot(x - left, y - top);
    for (const target of spots) {
      const clearance = Math.hypot(target.x - clamp(target.x, x, x + width), target.y - clamp(target.y, y, y + height));
      if (clearance < Math.max(target.radius, 22 * px) + 4 * px) {
        penalty += target.id === spot.id ? view.width * 10 : view.width;
      }
    }
    return { x, y, width, height, scale, penalty };
  });
  return boxes.reduce((best, box) => box.penalty < best.penalty ? box : best);
}

export function paintHint(graphics: Phaser.GameObjects.Graphics, text: Phaser.GameObjects.Text,
  view: Rect, zoom: number, spot: Hotspot, spots: readonly Hotspot[]) {
  const { x, y, width, height, scale } = hintBounds(view, zoom, spot, spots, text.width, text.height);
  const radius = Math.min(height / 2, 12 * scale);
  graphics.fillStyle(0x102e44, .21).fillRoundedRect(x, y + scale * 3, width, height, radius);
  graphics.fillStyle(0x143d60, .98).fillRoundedRect(x, y, width, height, radius);
  graphics.lineStyle(1.5 * scale, 0xd1f5ff, 1).strokeRoundedRect(x, y, width, height, radius);
  text.setPosition(x, y).setScale(scale).setVisible(true);
}

/** Shapes distinguish a valid destination, a duplicate and a rejection even in grayscale. */
export function paintDrop(graphics: Phaser.GameObjects.Graphics, spot: Hotspot, zoom: number,
  outcome: InteractionPreview['outcome']) {
  const px = 1 / zoom;
  const radius = Math.max(spot.radius + 5 * px, 25 * px);
  const color = outcome === 'valid' ? 0x0c689d : outcome === 'duplicate' ? 0x6b528d : 0xad373f;
  graphics.lineStyle(6 * px, 0xffffff, .96).strokeCircle(spot.x, spot.y, radius);
  graphics.lineStyle(3 * px, color, 1).strokeCircle(spot.x, spot.y, radius);
  const x = spot.x;
  const y = spot.y - radius;
  graphics.fillStyle(color, 1).fillCircle(x, y, 11 * px);
  graphics.lineStyle(2 * px, 0xffffff, 1).strokeCircle(x, y, 11 * px);
  const d = 4.5 * px;
  graphics.lineStyle(2.4 * px, 0xffffff, 1);
  if (outcome === 'valid') {
    graphics.lineBetween(x - d, y, x - .25 * d, y + .7 * d)
      .lineBetween(x - .4 * d, y + .7 * d, x + d, y - .85 * d);
  } else if (outcome === 'duplicate') {
    graphics.lineBetween(x - d, y - .45 * d, x + d, y - .45 * d)
      .lineBetween(x - d, y + .45 * d, x + d, y + .45 * d);
  } else {
    graphics.lineBetween(x - d, y - d, x + d, y + d)
      .lineBetween(x - d, y + d, x + d, y - d);
  }
}

export function paintDwell(graphics: Phaser.GameObjects.Graphics, spot: Hotspot, zoom: number, progress: number) {
  const px = 1 / zoom;
  const radius = spot.radius + 6 * px;
  const start = -Math.PI / 2;
  const angle = start + progress * Math.PI * 2;
  graphics.lineStyle(8 * px, 0xffffff, .98).strokeCircle(spot.x, spot.y, radius);
  graphics.lineStyle(5 * px, 0xcfe6f6, 1).strokeCircle(spot.x, spot.y, radius);
  if (progress > 0) {
    graphics.beginPath();
    graphics.lineStyle(5 * px, 0x0c689d, 1).arc(spot.x, spot.y, radius, start, angle).strokePath();
  }
  const x = spot.x + radius * Math.cos(angle);
  const y = spot.y + radius * Math.sin(angle);
  graphics.fillStyle(0x0c689d).fillCircle(x, y, 5 * px);
  graphics.lineStyle(1.5 * px, 0xffffff, 1).strokeCircle(x, y, 5 * px);
}
