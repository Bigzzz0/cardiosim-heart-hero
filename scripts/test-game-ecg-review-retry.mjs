import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runBuildChecks } from './qa/browser.mjs';
import { verticalSlice } from '../src/game/cases/verticalSlice.ts';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';

const game = new CaseEngine(verticalSlice);
game.mission.jumpTo('ECG_INTERPRETATION');
const checkpoint = game.checkpoint();
const selectors = {
  review: 'จอทบทวนคลื่น ECG',
  retry: 'ลองเล่นคลื่น ECG อีกครั้ง',
  position: 'ตำแหน่งในคลื่น ECG',
  play: 'เล่นต่อ',
  pause: 'หยุดชั่วคราว',
};
const controls = page => {
  const monitor = page.getByRole('dialog', { name: selectors.review });
  const button = name => monitor.getByRole('button', { name, exact: true });
  return {
    monitor, retry: button(selectors.retry), play: button(selectors.play), pause: button(selectors.pause),
    slider: monitor.getByRole('slider', { name: selectors.position, exact: true }),
    poster: monitor.locator('img.rhythm-review'), video: monitor.locator('video.rhythm-review'),
    still: monitor.getByRole('status'),
    choice: page.locator('.ecg-answer-dock').getByRole('radio', { name: 'Atrial fibrillation' }),
    main: page.locator('main[data-mission="ECG_INTERPRETATION"]'),
  };
};

async function review(page, error) {
  await page.addInitScript(({ saved, reject }) => {
    localStorage.setItem('cardiosim.phaser.checkpoint.' + saved.caseId + '.v2', JSON.stringify(saved));
    const nativePlay = HTMLMediaElement.prototype.play;
    window.reviewPlayAttempts = 0;
    window.gestureOnRetry = false;
    HTMLMediaElement.prototype.play = function () {
      if (this.matches('video.rhythm-review')) {
        window.reviewPlayAttempts++;
        if (window.reviewPlayAttempts === 2) window.gestureOnRetry = navigator.userActivation.isActive;
        if (reject === 'always' || (reject === 'once' && window.reviewPlayAttempts === 1))
          return Promise.reject(new DOMException('Browser rejected playback', 'NotAllowedError'));
      }
      return nativePlay.call(this);
    };
  }, { saved: checkpoint, reject: error });
  await page.goto('/game.html?case=case-01');
  await page.locator('#root:not([inert]) .saved-round-resume').press('Enter');
  const result = controls(page);
  await result.monitor.waitFor();
  return result;
}

await runBuildChecks([
  {
    name: 'ECG media • recover a transient playback rejection in place with a keyboard gesture',
    options: { viewport: { width: 1152, height: 760 } },
    async run(page) {
      const { retry, poster, video, choice, pause, main, still } = await review(page, 'once');
      await poster.waitFor();
      await still.getByText('เล่นคลื่น ECG ไม่ได้', { exact: false }).waitFor();
      const imagePath = await poster.getAttribute('src');
      assert.equal(imagePath, (await video.getAttribute('src')).replace(/\.mp4$/, '.jpg'));
      const actualVideo = await video.elementHandle();
      await choice.check();
      assert.equal(await main.getAttribute('data-attempts'), '0');
      await retry.press('Enter');
      await video.waitFor();
      assert.equal(await video.evaluate((node, original) => node === original, actualVideo), true);
      await page.waitForFunction(() => {
        const node = document.querySelector('video.rhythm-review');
        return node?.currentTime > .25 && !node.paused && node.getVideoPlaybackQuality().totalVideoFrames > 0;
      });
      assert.equal(await page.evaluate(() => window.gestureOnRetry), true);
      assert.equal(await poster.count(), 0);
      assert.equal(await pause.evaluate(node => document.activeElement === node), true);
      assert.equal(await choice.isChecked(), true);
      assert.equal(await main.getAttribute('data-attempts'), '0');
      assert.equal(await main.getAttribute('data-mistakes'), '0');
    },
  },
  {
    name: 'ECG media • touch retry on a short screen can fail clearly and leave the same still',
    options: { viewport: { width: 568, height: 320 }, isMobile: true, hasTouch: true },
    async run(page) {
      const { monitor, retry, poster, video, slider, pause, main, still } = await review(page, 'always');
      await poster.waitFor();
      // Sideways phones keep the compact menu instead of the answer cards.
      const choice = page.locator('.ecg-answer-dock select');
      await choice.selectOption('Atrial fibrillation');
      const posterPath = await poster.getAttribute('src');
      const tapArea = await retry.boundingBox();
      assert.ok(tapArea && tapArea.width >= 44 && tapArea.height >= 44 &&
        tapArea.y + tapArea.height <= 320 && tapArea.x + tapArea.width <= 568,
      'retry remains reachable without scrolling on a short screen');
      await retry.tap();
      await still.getByText('เล่นคลื่น ECG ไม่ได้', { exact: false }).waitFor();
      assert.equal(await retry.getAttribute('aria-disabled'), 'false', 'one failed retry must not lock out another gesture');
      assert.equal(await video.isVisible(), false);
      assert.equal(await poster.getAttribute('src'), posterPath);
      assert.equal(await slider.count(), 0);
      assert.equal(await pause.count(), 0);
      await monitor.getByRole('button', { name: 'ขยายจอ ECG' }).tap();
      await monitor.getByRole('button', { name: 'ย่อจอ ECG' }).waitFor();
      assert.ok(await retry.isVisible());
      await monitor.getByRole('button', { name: 'ย่อจอ ECG' }).tap();
      assert.equal(await page.evaluate(() => window.reviewPlayAttempts), 2, 'No repeated attempts without the player');
      assert.equal(await choice.inputValue(), 'Atrial fibrillation');
      assert.equal(await main.getAttribute('data-attempts'), '0');
    },
  },
  {
    name: 'ECG media • recovering a selected frame honors reduced-motion and keeps that position paused',
    options: { viewport: { width: 820, height: 780 }, reducedMotion: 'reduce' },
    async run(page) {
      // This offline fixture serves the same built clip with normal HTTP byte
      // ranges so Chromium can seek before the playback has reached that frame.
      await page.route(/\/assets\/bedside-media\/(af|nsr|st|vt)\.mp4$/, async route => {
        const pathname = new URL(route.request().url()).pathname;
        const bytes = readFileSync('dist' + pathname);
        const headers = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes' };
        const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '');
        if (!range) return route.fulfill({ status: 200, headers, body: bytes });
        const start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : bytes.length - 1, bytes.length - 1);
        return route.fulfill({
          status: 206, headers: { ...headers, 'content-range': 'bytes ' + start + '-' + end + '/' + bytes.length },
          body: bytes.subarray(start, end + 1),
        });
      });
      const { slider, video, play, retry, poster } = await review(page, 'never');
      await play.waitFor();
      await page.waitForFunction(() => document.querySelector('video.rhythm-review')?.readyState >= 2);
      const range = await slider.boundingBox();
      assert.ok(range);
      await slider.click({ position: { x: range.width * .45, y: range.height / 2 } });
      await page.waitForFunction(() => document.querySelector('video.rhythm-review')?.currentTime >= .25);
      const position = await video.evaluate(node => node.currentTime);
      assert.ok(position >= .25);
      await video.evaluate(node => node.dispatchEvent(new Event('error')));
      await poster.waitFor();
      assert.equal(await retry.evaluate(node => document.activeElement === node), true);
      await retry.press('Space');
      await video.waitFor();
      assert.equal(await video.evaluate(node => node.paused), true);
      assert.ok(Math.abs(await video.evaluate(node => node.currentTime) - position) < .06);
      assert.equal(await play.evaluate(node => document.activeElement === node), true);
      assert.equal(await page.evaluate(() => window.reviewPlayAttempts), 0, 'Retrying a held frame is not permission to autoplay');
    },
  },
]);
