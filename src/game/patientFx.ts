import type Phaser from 'phaser';
import { sweatDrop } from './patientActing';

const canvasTexture = (scene: Phaser.Scene, key: string, size: number, paint: (ctx: CanvasRenderingContext2D) => void) => {
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, size, size);
  if (texture) { paint(texture.getContext()); texture.refresh(); }
  return key;
};

function heartPath(ctx: CanvasRenderingContext2D, size: number) {
  const s = size / 32;
  ctx.beginPath();
  ctx.moveTo(16 * s, 28 * s);
  ctx.bezierCurveTo(-2 * s, 15 * s, 4 * s, 3 * s, 16 * s, 10 * s);
  ctx.bezierCurveTo(28 * s, 3 * s, 34 * s, 15 * s, 16 * s, 28 * s);
  ctx.closePath();
}

type Mood = { sweat: number; panting: number };

/**
 * Sweat, visible breath and relief hearts, drawn in the head's own space so they
 * follow every nod. `unit` converts the patient art's pixels to room units.
 */
export class PatientFx {
  private drops: { image: Phaser.GameObjects.Image; x: number; y: number; offset: number; slide: number }[];
  private wasExhaling = false;
  private sweat = 0;

  constructor(private scene: Phaser.Scene, private head: Phaser.GameObjects.Container, private unit: number) {
    const drop = canvasTexture(scene, 'patient-sweat', 40, ctx => {
      ctx.beginPath();
      ctx.moveTo(20, 3);
      ctx.bezierCurveTo(26, 14, 32, 19, 32, 26);
      ctx.arc(20, 26, 12, 0, Math.PI);
      ctx.bezierCurveTo(8, 19, 14, 14, 20, 3);
      ctx.closePath();
      const fill = ctx.createLinearGradient(0, 0, 0, 40);
      fill.addColorStop(0, '#f2fcff'); fill.addColorStop(1, '#7cc8f0');
      ctx.fillStyle = fill; ctx.fill();
      ctx.lineWidth = 2.4; ctx.strokeStyle = '#3f86b4'; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(16, 25, 2.6, 4.4, .3, 0, Math.PI * 2); ctx.fill();
    });
    this.drops = [[-6, -62, 0, 34], [58, -56, .37, 30], [-22, -8, .68, 40]].map(([x, y, offset, slide]) => {
      const image = scene.add.image(x * unit, y * unit, drop).setVisible(false);
      head.add(image);
      return { image, x, y, offset, slide };
    });
  }

  update(time: number, delta: number, mood: Mood, exhaling: boolean) {
    this.sweat += (mood.sweat - this.sweat) * (1 - Math.exp(-delta / 600));
    const width = 21 * this.unit;
    this.drops.forEach((drop, index) => {
      // One bead when unwell, all three in a crisis.
      const shown = Math.min(1, Math.max(0, this.sweat * 3 - index));
      const pose = sweatDrop((time / 3400 + drop.offset) % 1);
      const visible = shown > .02 && pose.alpha > 0 && pose.size > 0;
      drop.image.setVisible(visible);
      if (visible) drop.image.setDisplaySize(width * pose.size, width * pose.size * (1 + pose.run * .15))
        .setPosition(drop.x * this.unit, (drop.y + pose.run * drop.slide) * this.unit).setAlpha(shown * pose.alpha);
    });
    if (exhaling && !this.wasExhaling && mood.panting > 0) this.breathOut(mood.panting);
    this.wasExhaling = exhaling;
  }

  /** Little clouds leave the mouth at the start of each laboured exhale. */
  private breathOut(strength: number) {
    const key = canvasTexture(this.scene, 'patient-puff', 48, ctx => {
      const haze = ctx.createRadialGradient(24, 24, 2, 24, 24, 23);
      haze.addColorStop(0, 'rgba(255,255,255,.95)'); haze.addColorStop(.7, 'rgba(236,248,255,.9)'); haze.addColorStop(1, 'rgba(214,237,250,.75)');
      ctx.fillStyle = haze; ctx.beginPath(); ctx.arc(24, 24, 21, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 2.6; ctx.strokeStyle = '#7fb6d6'; ctx.stroke();
    });
    for (let i = 0; i < 3; i += 1) {
      const size = (17 + i * 5) * this.unit;
      const puff = this.scene.add.image(56 * this.unit, (24 + i * 2) * this.unit, key).setDisplaySize(size * .4, size * .4).setAlpha(0);
      this.head.add(puff);
      this.scene.tweens.add({
        targets: puff, x: (56 + 30 + i * 17) * this.unit, y: (24 + 8 - i * 9) * this.unit,
        displayWidth: size * 1.35, displayHeight: size * 1.35, delay: i * 95, duration: 760, ease: 'Sine.Out',
        alpha: { from: .5 + strength * .35, to: 0 }, onComplete: () => puff.destroy(),
      });
    }
  }

  /** Hearts and glints float up around the patient once they feel better. */
  relief() {
    const heart = canvasTexture(this.scene, 'patient-heart', 48, ctx => {
      heartPath(ctx, 48);
      const fill = ctx.createLinearGradient(0, 0, 0, 48);
      fill.addColorStop(0, '#ffb3c9'); fill.addColorStop(1, '#f2578a');
      ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
    });
    for (let i = 0; i < 9; i += 1) {
      const x = this.head.x + (-70 + i * 21) * this.unit * 1.2;
      const size = (15 + (i * 7) % 11) * this.unit * 1.25;
      const image = this.scene.add.image(x, this.head.y + 40 * this.unit, heart).setDisplaySize(size * .3, size * .3).setAlpha(0).setDepth(27)
        .setAngle(i % 2 ? 12 : -12);
      this.scene.tweens.add({ targets: image, y: this.head.y - (120 + (i * 37) % 70) * this.unit, x: x + (i % 2 ? 14 : -14) * this.unit,
        angle: i % 2 ? -14 : 14, displayWidth: size, displayHeight: size, delay: 160 + i * 130, duration: 1700, ease: 'Sine.Out' });
      this.scene.tweens.add({ targets: image, alpha: { from: 0, to: 1 }, delay: 160 + i * 130, duration: 240, hold: 900, yoyo: true,
        onComplete: () => image.destroy() });
    }
  }
}
