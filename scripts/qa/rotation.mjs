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
      const detail = width + '×' + height;
      await page.waitForFunction(({ width, height }) => {
        const canvas = document.querySelector('.phaser-host canvas');
        if (!canvas || innerWidth !== width || innerHeight !== height) return false;
        const bounds = canvas.getBoundingClientRect();
        const host = canvas.parentElement.getBoundingClientRect();
        return bounds.width > 100 && bounds.height > 100 &&
          Math.abs(canvas.width - bounds.width) < 3 && Math.abs(canvas.height - bounds.height) < 3 &&
          Math.abs(host.width - bounds.width) < 3 && Math.abs(host.height - bounds.height) < 3;
      }, { width, height }).catch(async cause => {
        const snapshot = await page.evaluate(() => {
          const canvas = document.querySelector('.phaser-host canvas');
          const box = element => {
            const bounds = element?.getBoundingClientRect();
            return bounds ? [bounds.width, bounds.height] : null;
          };
          return { window: [innerWidth, innerHeight], buffer: canvas ? [canvas.width, canvas.height] : null,
            canvas: box(canvas), host: box(canvas?.parentElement) };
        });
        throw new Error(detail + ' patient room resize: ' + JSON.stringify(snapshot), { cause });
      });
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

rotationChecks.push({
  name: 'Short landscape • pause dialog keeps actions reachable and blocks the room',
  options: { viewport: { width: 568, height: 320 }, isMobile: true, hasTouch: true },
  async run(page) {
    await page.goto('/game.html?case=case-02');
    await page.locator('#root:not([inert]) .mission-panel .full-primary').tap();
    const pause = page.getByRole('button', { name: 'พักเกม', exact: true });
    const opener = await pause.elementHandle(); // The modal hides the HUD from role-based lookup.
    await pause.press('Enter');
    const dialog = page.locator('.pause-card');
    const resume = dialog.getByRole('button', { name: 'กลับไปเล่น', exact: true });
    const changeCase = dialog.getByRole('link', { name: /เปลี่ยนเคส/ });
    const insideViewport = async locator => {
      const box = await locator.boundingBox();
      const { height } = page.viewportSize();
      return box && box.y >= -1 && box.y + box.height <= height + 1;
    };
    await dialog.waitFor();
    assert.ok(await insideViewport(resume), 'Resume should fit without scrolling');
    assert.ok(await insideViewport(changeCase), 'Change case should fit without scrolling');
    assert.equal(await opener.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2));
    }), false, 'The pause modal must intercept taps to the room HUD');
    await page.setViewportSize({ width: 568, height: 220 });
    await resume.focus();
    await page.keyboard.press('Tab');
    assert.ok(await changeCase.evaluate(el => document.activeElement === el));
    await page.waitForFunction(() => {
      const rect = document.activeElement.getBoundingClientRect();
      return rect.top >= 0 && rect.bottom <= innerHeight;
    });
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await pause.evaluate(el => document.activeElement === el), 'Resume returns focus to the Pause button');
  },
});
