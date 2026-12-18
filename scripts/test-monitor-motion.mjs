import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion, hasTouch: width < 760 });
      page.setDefaultTimeout(8_000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`http://127.0.0.1:${address.port}/game.html`);
      await page.getByRole('button', { name: 'เริ่มดูแลผู้ป่วย' }).click();
      const monitor = page.getByRole('region', { name: 'Patient Monitor' });
      const zoom = monitor.locator('.monitor-zoom-btn');
      const scrim = page.locator('.monitor-extend-scrim');
      const tool = page.locator('[data-tool-id="interview"]');
      const missionToggle = page.locator('.mission-toggle');
      const beforePanel = await missionToggle.getAttribute('aria-expanded');
      const readHints = () => page.evaluate(() => {
        for (const raw of Object.values(localStorage)) {
          try {
            const data = JSON.parse(raw);
            if (data?.mission === 'PATIENT_INFORMATION') return data.score.hintCount;
          } catch { /* other app preferences are not checkpoints */ }
        }
        throw new Error('Expected a synthetic room checkpoint after Start');
      });
      const beforeHints = await readHints();
      if (width < 760) await zoom.tap();
      else await zoom.press('Enter');
      await monitor.and(page.locator('.is-extended')).waitFor();
      await page.keyboard.press('1');
      await page.keyboard.press('h');
      assert.deepEqual([await tool.getAttribute('aria-pressed'), await readHints()], ['false', beforeHints],
        'inspecting vitals must not select equipment or consume a hint behind the monitor');
      await page.keyboard.press('Shift+m');
      await page.keyboard.press('f');
      assert.equal(await page.locator('dialog[open]').count(), 0, 'chart shortcut stays in the ward');
      assert.equal(await missionToggle.getAttribute('aria-expanded'), beforePanel);
      assert.equal(await zoom.getAttribute('aria-expanded'), 'true');
      if (process.env.CARDIOSIM_MONITOR_SHOTS && width === 390 && reducedMotion === 'reduce') {
        await page.screenshot({ path: join(process.env.CARDIOSIM_MONITOR_SHOTS, 'cardio-276-ux.png') });
      }
      await monitor.evaluate(async node => {
        await Promise.allSettled(node.getAnimations().map(animation => animation.finished));
        // Snapshot within the keydown turn; this doesn't depend on browser speed.
        window.addEventListener('keydown', () => {
          requestAnimationFrame(() => {
            const scrim = document.querySelector('.monitor-extend-scrim');
            window.monitorAfterEscape = {
              scrim: !!scrim,
              clickThrough: scrim && getComputedStyle(scrim).pointerEvents === 'none',
              layer: getComputedStyle(node).zIndex,
              returning: node.classList.contains('is-returning'),
            };
          });
        }, { capture: true, once: true });
      });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !!window.monitorAfterEscape);
      const after = await page.evaluate(() => window.monitorAfterEscape);
      assert.equal(await zoom.getAttribute('aria-expanded'), 'false', 'Escape closes the control immediately');
      assert(await zoom.evaluate(node => document.activeElement === node), 'Escape returns focus');
      if (reducedMotion === 'reduce') {
        assert.equal(after.returning, false);
        assert.equal(after.scrim, false, 'reduced motion closes without a decorative exit');
      } else {
        assert.equal(after.returning, true, 'the monitor stays raised until it visibly returns');
        assert.equal(after.layer, '42');
        assert.equal(after.scrim, true, 'the scrim fades out instead of disappearing at once');
        assert.equal(after.clickThrough, true, 'a fading backdrop does not hold the game hostage');
      }
      await scrim.waitFor({ state: 'detached' });
      assert.equal(await monitor.evaluate(node => node.classList.contains('is-returning')), false);
      // The control can be opened again and dismissal through ordinary focus works.
      await zoom.press('Enter');
      await monitor.and(page.locator('.is-extended')).waitFor();
      await page.getByRole('button', { name: 'พักเกม', exact: true }).focus();
      await scrim.waitFor({ state: 'detached' });
      assert.equal(await zoom.getAttribute('aria-expanded'), 'false');
      assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
      await page.keyboard.press('1');
      assert.equal(await tool.getAttribute('aria-pressed'), 'true', 'normal room shortcuts still work after leaving the monitor');
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`${width}px ${reducedMotion}: monitor closes cleanly, returns focus and unlocks the room.`);
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
