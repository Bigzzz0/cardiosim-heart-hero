// CARDIOSIM_CHROMIUM=/path/to/chromium node scripts/test-patient-reply-motion.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  for (const [caseId, width, height, touch] of [['case-01', 1280, 800, false], ['case-02', 390, 844, true]]) {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion });
      page.setDefaultTimeout(8_000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`);
      const activate = locator => touch ? locator.tap() : locator.click();
      await activate(page.getByRole('button', { name: 'เริ่มดูแลผู้ป่วย' }));
      await activate(page.locator('[data-tool-id=interview]'));
      await activate(page.locator('[data-patient-hotspot=head]'));
      await page.locator('.interview-sheet [data-question=ask-1]').waitFor();

      // Sample the illustrated face in world space, not unrelated room motion
      // or the animated HTML portrait that overlays the Phaser canvas.
      await page.evaluate(() => {
        const crop = document.createElement('canvas');
        crop.width = 64;
        crop.height = 76;
        const ctx = crop.getContext('2d');
        window.samplePatientFace = () => {
          const canvas = document.querySelector('.phaser-host canvas');
          const view = JSON.parse(document.querySelector('.room-stage').dataset.worldView);
          const sx = canvas.width / view.width, sy = canvas.height / view.height;
          ctx.clearRect(0, 0, crop.width, crop.height);
          ctx.drawImage(canvas, (512 - view.x) * sx, (227 - view.y) * sy, 94 * sx, 103 * sy, 0, 0, crop.width, crop.height);
          return crop.toDataURL();
        };
      });
      const face = () => page.evaluate(() => window.samplePatientFace());
      const before = await face();
      await activate(page.locator('[data-question=ask-1]'));
      await page.locator('[data-question=ask-1][aria-pressed=true]').waitFor();
      await activate(page.locator('[data-question=ask-3]'));
      await page.locator('[data-question=ask-3][aria-pressed=true]').waitFor();

      if (reducedMotion === 'reduce') assert.equal(await face(), before, 'reduced motion leaves the patient illustration still while answering');
      else await page.waitForFunction(previous => window.samplePatientFace() !== previous, before);
      await activate(page.getByRole('button', { name: 'พักเกม', exact: true }));
      await page.locator('main[data-game-paused=true]').waitFor();
      // Allow Phaser to observe the paused state, then check subsequent frames.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const frozen = await face();
      await page.waitForTimeout(260);
      assert.equal(await face(), frozen, 'pause stops movement on both illustrated rigs');
      await activate(page.locator('.pause-actions .primary'));
      await page.locator('main[data-game-paused=false]').waitFor();
      if (reducedMotion === 'reduce') assert.equal(await face(), frozen);
      else await page.waitForFunction(previous => window.samplePatientFace() !== previous, frozen);
      assert.deepEqual(errors, []);
      console.log(`${caseId} ${width}×${height} ${reducedMotion}: close-up face respects replies, pause and motion preference.`);
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
