import assert from 'node:assert/strict';
import { runBuildChecks } from './qa/browser.mjs';

const gaze = '.nurse2-stage-host .nurse2-head-gaze';
const gazeValue = page => page.locator(gaze).evaluate(node => getComputedStyle(node).transform);
const neutral = 'matrix(1, 0, 0, 1, 0, 0)';

async function room(page, id) {
  await page.goto('/game.html?case=' + id);
  await page.locator('.mission-panel .full-primary').click();
  await page.locator(gaze).waitFor();
}
async function lookRight(page) {
  await page.mouse.move(1325, 90);
  await page.waitForFunction(({ gaze, neutral }) => getComputedStyle(document.querySelector(gaze)).transform !== neutral, { gaze, neutral });
}

await runBuildChecks([
  {
    name: 'nurse · mouse gaze recenters; blink blends; pause and mid-scene reduced motion',
    options: { viewport: { width: 1366, height: 768 } },
    async run(page) {
      await room(page, 'case-01');
      const eyes = page.locator('.nurse2-stage-host .nurse2-eyes');
      // Inspect a symmetric open/close animation on the real rig without sampling a 180ms window.
      const hasBlink = await eyes.evaluate(node => new Promise(resolve => {
        const done = () => {
          const blink = node.querySelector('.nurse2-eye-open')?.getAnimations()[0];
          if (!blink) return;
          observer.disconnect();
          const frame = blink.effect.getKeyframes();
          resolve(frame.length >= 4 && frame.some(p => p.transform === 'scaleY(0.08)'));
        };
        const observer = new MutationObserver(done);
        observer.observe(node, { attributes: true, attributeFilter: ['class'] });
        done();
        setTimeout(() => { observer.disconnect(); resolve(false); }, 7000);
      }));
      assert.ok(hasBlink, 'the nurse has an animated eyelid close and reopen');

      await lookRight(page);
      await page.evaluate(() => document.documentElement.dispatchEvent(new PointerEvent('pointerleave')));
      await page.waitForFunction(({ gaze, neutral }) => getComputedStyle(document.querySelector(gaze)).transform === neutral, { gaze, neutral });

      await lookRight(page);
      await page.getByRole('button', { name: 'พักเกม', exact: true }).click();
      await page.locator('.nurse2-stage-host .nurse2-rig[data-still=true]').waitFor({ state: 'attached' });
      const still = await gazeValue(page);
      await page.mouse.move(20, 250);
      await page.waitForTimeout(170);
      assert.equal(await gazeValue(page), still);
      await page.getByRole('button', { name: 'กลับไปเล่น', exact: true }).click();
      await lookRight(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForFunction(({ gaze, neutral }) => getComputedStyle(document.querySelector(gaze)).transform === neutral, { gaze, neutral });
      await page.mouse.move(1300, 99);
      assert.equal(await gazeValue(page), neutral);
      assert.equal(await page.locator('.nurse2-stage-host .nurse2-breathe').evaluate(el => getComputedStyle(el).animationName), 'none');
    },
  },
  {
    name: 'nurse · app reduced motion across the Case 2 tablet surface',
    options: { viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true },
    async run(page) {
      await page.addInitScript(() => localStorage.setItem('cardiosim.preferences.v1', JSON.stringify({ volume: .45, muted: true, reduced: true })));
      await room(page, 'case-02');
      await page.locator('[data-tool-id=interview]').tap();
      assert.equal(await page.locator('[data-tool-id=interview]').getAttribute('aria-pressed'), 'true');
      assert.equal(await gazeValue(page), neutral);
      assert.equal(await page.locator('.nurse2-stage-host .nurse2-head-mood').evaluate(el => getComputedStyle(el).transitionDuration), '0s');
    },
  },
  {
    name: 'nurse · quiz guide has a gentle idle movement on desktop',
    options: { viewport: { width: 1366, height: 900 } },
    async run(page) {
      await page.goto('/');
      await page.locator('.illustrated-cover-start .illustrated-button').click();
      await page.locator('#entry-student-id').fill('test-animation');
      await page.locator('#entry-name').fill('ทดสอบ ตัวละคร');
      await page.locator('.illustrated-login-submit').click();
      const pose = page.locator('.guide-person .nurse2-breathe');
      await pose.waitFor();
      assert.equal(await pose.evaluate(el => getComputedStyle(el).animationName), 'nurse-room-breath');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(await pose.evaluate(el => getComputedStyle(el).animationName), 'none');
    },
  },
]);
