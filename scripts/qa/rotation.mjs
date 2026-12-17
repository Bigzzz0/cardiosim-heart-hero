import assert from 'node:assert/strict';

export const rotationChecks = [{
  name: 'Mobile rotations • one responsive canvas, usable tray and pause controls',
  options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  async run(page) {
    await page.goto('/game.html?case=case-02');
    await page.locator('#root:not([inert]) .mission-panel .full-primary').tap();
    await page.locator('main[data-mission="PATIENT_INFORMATION"]').waitFor();
    const tool = page.locator('[data-tool-id="interview"]');
    await tool.tap();
    for (const [width, height] of [[844, 390], [375, 667], [768, 1024], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(({ width, height }) => {
        const canvas = document.querySelector('.phaser-host canvas');
        if (!canvas || innerWidth !== width || innerHeight !== height) return false;
        const bounds = canvas.getBoundingClientRect();
        const host = canvas.parentElement.getBoundingClientRect();
        return bounds.width > 100 && bounds.height > 100 &&
          Math.abs(canvas.width - bounds.width) < 3 && Math.abs(canvas.height - bounds.height) < 3 &&
          Math.abs(host.width - bounds.width) < 3 && Math.abs(host.height - bounds.height) < 3;
      }, { width, height });
      const detail = width + '×' + height;
      assert.equal(await page.locator('.phaser-host canvas').count(), 1, detail + ' duplicated the room');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        detail + ' causes horizontal overflow');
      assert.equal(await tool.getAttribute('aria-pressed'), 'true', detail + ' dropped tool selection');
      const pause = page.getByRole('button', { name: 'พักเกม', exact: true });
      await pause.tap({ trial: true });
      await tool.tap({ trial: true });
    }
    assert.equal(await page.locator('main').getAttribute('data-attempts'), '0');
  },
}];
