import assert from 'node:assert/strict';

// Observe native playback, not a mock decoder. No instrumentation is shipped
// to the patient room; this runs in the isolated production QA context only.
export const audioChecks = [{
  name: 'Bedside audio: touch controls, single decoded loop, mute and pause',
  options: { viewport: { width: 390, height: 844 }, hasTouch: true },
  async run(page) {
    await page.addInitScript(() => {
      // A playing HTML element can still feed a disconnected or silent Web
      // Audio graph. Read native PCM just before the device without recording.
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (target, ...ports) {
        if (this instanceof GainNode && target === this.context.destination) {
          const meter = this.context.createAnalyser();
          connect.call(this, meter);
          const data = new Float32Array(meter.fftSize);
          window.peak = () => {
            meter.getFloatTimeDomainData(data);
            return data.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
          };
        }
        return connect.call(this, target, ...ports);
      };
      window.loops = [];
      window.Audio = class extends window.Audio {
        constructor(src) {
          super(src);
          window.loops.push(this);
        }
      };
    });
    await page.goto('/game.html?case=case-02');
    await page.locator('#root:not([inert]) .phaser-host canvas').waitFor();
    const button = name => page.getByRole('button', { name, exact: true });
    const settings = button('ปรับระดับเสียง');
    const slider = page.getByRole('slider', { name: 'ระดับเสียง', exact: true });
    const effects = page.getByRole('switch', { name: 'เสียงเอฟเฟกต์เกม' });
    const playing = () => page.waitForFunction(() =>
      window.loops.some(a => a.loop && !a.paused && a.currentTime > 0 && a.duration > 0));
    const silent = () => page.waitForFunction(() => window.loops.every(a => a.paused));
    assert.equal(await page.evaluate(() => window.loops.filter(a => a.loop).length), 0);
    await button('เปิดเสียง').tap();
    await playing();
    await page.waitForFunction(() => window.peak?.() > .0001);
    const title = page.locator('.game-hud .header-center');
    const width = (await title.boundingBox()).width;
    await settings.tap();
    await slider.waitFor();
    assert.equal((await title.boundingBox()).width, width, 'Sound settings must not squeeze the mission');
    assert.ok((await slider.boundingBox()).width >= 160);
    await slider.press('Home');
    await silent();
    await page.waitForFunction(() => window.peak() === 0);
    await button('เปิดเสียง').tap();
    await playing();
    assert.equal(await slider.getAttribute('aria-valuetext'), '45%', 'Restore the prior audible level');
    await slider.press('Home');
    await silent();
    await slider.press('ArrowRight');
    await playing();
    assert.equal(await slider.getAttribute('aria-valuetext'), '1%');
    await slider.press('Tab');
    assert.ok(await effects.evaluate(el => document.activeElement === el), 'Tab should reach the effects switch');
    await effects.press('f');
    assert.equal(await page.getByRole('dialog', { name: 'แฟ้มผู้ป่วย' }).isVisible(), false,
      'The chart shortcut must stay inactive in audio settings');
    assert.ok(await effects.evaluate(el => document.activeElement === el), 'Effects should retain keyboard focus');
    await effects.tap();
    assert.equal(await effects.getAttribute('aria-checked'), 'false');
    await effects.press('Escape');
    await slider.waitFor({ state: 'hidden' });
    assert.ok(await settings.evaluate(el => document.activeElement === el));
    await settings.press('Enter');
    await slider.press('Tab');
    await effects.press('Tab');
    assert.ok(await button('พักเกม').evaluate(el => document.activeElement === el));
    await slider.waitFor({ state: 'hidden' });
    await button('พักเกม').tap();
    await silent();
    await page.waitForFunction(() => window.peak() === 0);
    await button('กลับไปเล่น').tap();
    await playing();
    assert.equal(await page.evaluate(() => window.loops.filter(a => a.loop).length), 1);
    await button('ปิดเสียง').tap();
    await silent();
    await page.waitForFunction(() => window.peak() === 0);
    await page.reload();
    await settings.tap();
    assert.equal(await effects.getAttribute('aria-checked'), 'false');
    assert.equal(await slider.getAttribute('aria-valuetext'), '1%');
    await silent();
    await page.setViewportSize({ width: 568, height: 320 });
    const panel = await page.getByRole('group', { name: 'ตั้งค่าเสียง' }).boundingBox();
    assert.ok(panel.x >= 0 && panel.y + panel.height <= 320, 'All sound controls fit on a short phone');
    assert.ok((await effects.boundingBox()).height >= 44, 'Effect switch maintains a touch target');

    // Reject only the first unlock to check the actual user recovery path.
    // The next gesture must play the real stream, not a synthetic success.
    await slider.press('Escape');
    await page.evaluate(() => {
      const resume = AudioContext.prototype.resume;
      AudioContext.prototype.resume = function () {
        AudioContext.prototype.resume = resume;
        return Promise.reject(new DOMException('Audio gesture blocked', 'NotAllowedError'));
      };
    });
    await button('เปิดเสียง').tap();
    await page.locator('.hud-audio-warning').filter({ hasText: 'ลองใหม่' }).waitFor();
    await silent();
    await button('เปิดเสียง').tap();
    await playing();
    await button('ปิดเสียง').waitFor();
    await page.locator('.hud-audio-warning').waitFor({ state: 'hidden' });
  },
}];
