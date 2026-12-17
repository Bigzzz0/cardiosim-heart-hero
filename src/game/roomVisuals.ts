import type Phaser from 'phaser';
import type { Rect } from './presentationCoordinates';
import type { Point, RoomPresentation } from './types';

type Background = RoomPresentation['background'];

/** Art registration in patient-room.webp's 1920 × 1080 source space. */
export function windowLayout(room: Background) {
  const sx = room.width / 1920;
  const sy = room.height / 1080;
  const rect = (left: number, width: number, height: number) => ({
    x: room.x - room.width / 2 + left * sx,
    y: room.y - room.height / 2,
    width: width * sx,
    height: height * sy,
  });
  return {
    panes: [rect(958, 246, 356), rect(1228, 313, 356)],
    curtains: [rect(821, 136, 538), rect(1540, 179, 652)],
  };
}

/** Feathered on both axes; one shared texture for both shafts of sunlight. */
function makeShaft(scene: Phaser.Scene) {
  const key = 'bedside-window-light';
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, 128, 256);
  if (!texture) return;
  const ctx = texture.getContext();
  const light = ctx.createLinearGradient(0, 0, 128, 0);
  light.addColorStop(0, 'rgba(255,245,203,0)');
  light.addColorStop(.24, '#fff8d8');
  light.addColorStop(.76, '#fffbee');
  light.addColorStop(1, 'rgba(255,251,238,0)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 128, 256);
  const fade = ctx.createLinearGradient(0, 0, 0, 256);
  fade.addColorStop(0, 'transparent');
  fade.addColorStop(.25, '#fff');
  fade.addColorStop(1, 'transparent');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 256);
  ctx.globalCompositeOperation = 'source-over';
  texture.refresh();
  return key;
}

/** Keep cloud parallax behind the window frame, without a WebGL-only mask. */
export function createDaylight(scene: Phaser.Scene, room: Background) {
  const { panes, curtains } = windowLayout(room);
  const cloth = curtains.map((box, index) => {
    const key = index ? 'clinic-curtain-r' : 'clinic-curtain-l';
    return scene.textures.exists(key)
      ? scene.add.image(box.x + box.width / 2, box.y, key).setOrigin(.5, 0)
        .setDisplaySize(box.width, box.height).setDepth(2)
      : undefined;
  });
  const shaft = makeShaft(scene);
  const windows = panes.map(box => {
    const sky = scene.textures.exists('clinic-sky')
      ? scene.add.image(0, box.y, 'clinic-sky').setOrigin(0).setDepth(1)
      : undefined;
    const scale = sky ? box.height / sky.height : 1;
    sky?.setScale(scale);
    const beam = shaft ? scene.add.image(box.x + box.width * .65, box.y + box.height * .35, shaft)
      .setOrigin(.5, 0).setDisplaySize(box.width * .96, box.height * 1.95)
      .setRotation(.52).setDepth(2) : undefined;
    return { box, sky, scale, beam };
  });
  const update = (time: number, pointer: number, alarm: boolean) => {
    const drift = Math.sin(time * .14) * 44 - pointer * 8;
    windows.forEach(({ box, sky, scale, beam }, index) => {
      if (sky) {
        const x = Math.round((box.x - panes[0].x + 110 + drift) / scale);
        sky.setCrop(x, 0, box.width / scale, sky.height)
          .setX(box.x - x * scale).setAlpha(alarm ? .13 : .38);
      }
      beam?.setAlpha(alarm ? .04 : .29 + Math.sin(time * .6 + index * 1.4) * .025);
      cloth[index]?.setRotation(Math.sin(time * .72) * (index ? -.006 : .006))
        .setAlpha(alarm ? .28 : .54);
    });
  };
  update(0, 0, false);
  return update;
}

/** Broad penumbra and narrow wheel contact share a tiny radial alpha texture. */
export function groundBed(scene: Phaser.Scene, rear: Point, center: Point, foot: Point) {
  const key = 'bedside-contact-shadow';
  if (!scene.textures.exists(key)) {
    const texture = scene.textures.createCanvas(key, 192, 96);
    if (!texture) return;
    const ctx = texture.getContext();
    ctx.save();
    ctx.scale(2, 1);
    const shade = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    shade.addColorStop(0, '#203954');
    shade.addColorStop(.37, 'rgba(35,65,93,.76)');
    shade.addColorStop(.7, 'rgba(52,83,110,.26)');
    shade.addColorStop(1, 'rgba(63,96,122,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 96, 96);
    ctx.restore();
    texture.refresh();
  }
  const shadow = (x: number, y: number, width: number, height: number, alpha: number) =>
    scene.add.image(x, y, key).setDisplaySize(width, height).setDepth(3.5).setAlpha(alpha);
  const dx = foot.x - rear.x;
  const dy = foot.y - rear.y;
  shadow((rear.x + foot.x) / 2, (rear.y + foot.y) / 2 - 16, Math.hypot(dx, dy) * 1.28, 132, .19)
    .setRotation(Math.atan2(dy, dx));
  for (const [point, width] of [[rear, 53], [center, 108], [foot, 88]] as const) {
    shadow(point.x - 9, point.y + 2, width * 2, 32, .24);
    shadow(point.x, point.y, width, 13, .42);
  }
}

/** The centered art is never stretched; only the outer wall/floor paint continues. */
export function needsRoomMatte(room: Background, view: Rect) {
  return view.x < room.x - room.width / 2 || view.y < room.y - room.height / 2
    || view.x + view.width > room.x + room.width / 2 || view.y + view.height > room.y + room.height / 2;
}

export function createRoomMatte(scene: Phaser.Scene, room: Background) {
  const key = 'bedside-wide-matte';
  if (!scene.textures.exists('room')) return;
  if (!scene.textures.exists(key)) {
    const source = scene.textures.get('room').getSourceImage() as HTMLImageElement;
    const texture = scene.textures.createCanvas(key, 1152, 648);
    if (!texture) return;
    const ctx = texture.getContext();
    // The middle 384 × 216 is covered by the original. Continue top and floor for tall tablets.
    ctx.drawImage(source, 0, 0, source.width, 2, 384, 0, 384, 216);
    ctx.drawImage(source, 0, source.height - 2, source.width, 2, 384, 432, 384, 216);
    // Project a continuous strip for each wall plane instead of stepping across
    // columns. This preserves the slope at the art edge with 20 draws, not 2,306.
    for (const left of [true, false]) {
      const rows = left ? [0, 547, 764, 919, 1080] : [0, 540, 729, 881, 1080];
      const slopes = left ? [0, .11, .26, .37] : [0, .07, .13, .20];
      const sx = left ? 0 : source.width - 3;
      ctx.save();
      ctx.translate(left ? 384 : 768, 216);
      ctx.scale(left ? -1 : 1, 1);
      ctx.drawImage(source, sx, 0, 3, 2, 0, -216, 384, 217);
      for (const [i, slope] of slopes.entries()) {
        const top = rows[i], bottom = rows[i + 1];
        ctx.save();
        ctx.transform(1, slope, 0, 1, 0, top / 5);
        // Lay the lowest color beneath the next, steeper plane to avoid gaps.
        ctx.drawImage(source, sx, bottom - 2, 3, 2, 0, (bottom - top) / 5 - 1, 384, 218);
        ctx.drawImage(source, sx, top, 3, bottom - top, 0, 0, 384, (bottom - top) / 5);
        ctx.restore();
      }
      ctx.restore();
    }
    texture.refresh();
  }
  return scene.add.image(room.x, room.y, key).setDisplaySize(room.width * 3, room.height * 3).setDepth(-1);
}
