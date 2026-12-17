// Run after npm run build: node src/game/tests/shortMonitor.browser.mjs
import assert from 'node:assert/strict';
import { runBuildChecks } from '../../../scripts/qa/browser.mjs';

const checks = [
  ['case-02', 568, 220, true],
  ['case-01', 568, 320, true],
  ['case-02', 1280, 800, false],
].map(([id, width, height, touch]) => ({
  name: `Enlarged bedside vitals fit • ${id} • ${width}×${height}`,
  options: { viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: 'reduce' },
  async run(page) {
    await page.goto('/game.html?case=' + id);
    await page.locator('#root:not([inert]) .mode-briefing .full-primary').press('Enter');
    const main = page.locator('main[data-mission="PATIENT_INFORMATION"]');
    await main.waitFor();
    const monitor = main.getByRole('region', { name: 'Patient Monitor' });
    const zoom = monitor.locator('.monitor-zoom-btn');
    const readings = monitor.locator('.monitor-screen :is(.vital-large, .vital-small) b');
    const before = await readings.allTextContents();
    assert.equal(before.length, 4);
    const mistakes = await main.getAttribute('data-mistakes');
    await (touch ? zoom.tap() : zoom.press('Enter'));
    const expanded = monitor.and(page.locator('.is-extended:not(.is-returning)'));
    await expanded.waitFor();
    assert.deepEqual(await readings.allTextContents(), before);
    assert.ok(await monitor.evaluate(node => {
      const box = child => child.getBoundingClientRect();
      const inside = ({ top, left, bottom, right }) => top >= 0 && left >= 0 && right <= innerWidth && bottom <= innerHeight;
      const screen = node.querySelector('.monitor-screen');
      const close = node.querySelector('.monitor-zoom-btn');
      const {x, y, width, height} = box(close);
      return inside(box(screen)) && inside(box(close)) &&
        width >= 44 && height >= 44 && close.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    }), 'Readable glass and the whole close button stay in the viewport and are not covered');
    if (touch) {
      await page.setViewportSize({ width: 390, height: 844 });
      await monitor.locator('.monitor-housing').waitFor();
      assert.equal(await zoom.getAttribute('aria-expanded'), 'true');
      await page.setViewportSize({ width, height });
      await monitor.locator('.monitor-housing').waitFor({ state: 'hidden' });
      await zoom.tap();
    } else {
      await page.keyboard.press('Escape');
    }
    await expanded.waitFor({ state: 'hidden' });
    assert.equal(await zoom.getAttribute('aria-expanded'), 'false');
    assert.equal(await main.getAttribute('data-mistakes'), mistakes);
  },
}));

await runBuildChecks(checks);
