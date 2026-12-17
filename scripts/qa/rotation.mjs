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
  name: 'Mobile rotation • recover an out-of-date backing canvas before a bedside tap',
  options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  async run(page) {
    await page.addInitScript(() => {
      // Simulate the parent-size poll missing a rotation. The room's own
      // observer should reconcile the actual backing canvas through Phaser.
      let phaser;
      Object.defineProperty(window, 'Phaser', {
        configurable: true,
        get: () => phaser,
        set(value) {
          phaser = value;
          const manager = value?.Scale?.ScaleManager?.prototype;
          if (!manager) return;
          const step = manager.step;
          manager.step = function (...args) {
            if (!window.cardioSkipPhaserSizePoll) return step.apply(this, args);
          };
          window.cardioHasSizePollFixture = true;
        },
      });
    });
    await page.goto('/game.html?case=case-02');
    await page.locator('#root:not([inert]) .mission-panel .full-primary').tap();
    const main = page.locator('main[data-mission="PATIENT_INFORMATION"]');
    await main.waitFor();
    const canvas = page.locator('.phaser-host canvas');
    const firstCanvas = await canvas.elementHandle();
    await page.waitForFunction(() => {
      const canvas = document.querySelector('.phaser-host canvas');
      return canvas.width === 390 && canvas.height === 844;
    });
    await page.evaluate(() => {
      if (!window.cardioHasSizePollFixture) throw Error('Phaser size poll was not instrumented');
      window.cardioSkipPhaserSizePoll = true;
    });
    const tool = page.locator('[data-tool-id="interview"]');
    await tool.tap();

    for (const [width, height] of [[844, 390], [375, 667], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(({ width, height }) => {
        const canvas = document.querySelector('.phaser-host canvas');
        const view = JSON.parse(canvas.closest('.room-stage').getAttribute('data-world-view') ?? 'null');
        return canvas.width === width && canvas.height === height && view &&
          Math.abs(view.width / view.height - width / height) < 0.01;
      }, { width, height }, { timeout: 4_000 }).catch(async cause => {
        const backing = await canvas.evaluate(element => `${element.width}×${element.height}`);
        throw new Error(`Expected ${width}×${height} and matching touch coordinates; backing canvas is ${backing}`, { cause });
      });
      assert.ok(await canvas.evaluate((element, original) => element === original, firstCanvas), 'rotation keeps the same game canvas');
      assert.equal(await tool.getAttribute('aria-pressed'), 'true', 'rotation keeps the selected tool');
    }
    const position = await page.evaluate(() => {
      const stage = document.querySelector('.room-stage');
      const head = JSON.parse(document.querySelector('main').getAttribute('data-patient-targets')).find(t => t.id === 'head');
      const view = JSON.parse(stage.getAttribute('data-world-view'));
      const box = stage.querySelector('canvas').getBoundingClientRect();
      return { x: box.left + (head.x - view.x) * box.width / view.width,
        y: box.top + (head.y - view.y) * box.height / view.height };
    });
    await page.touchscreen.tap(position.x, position.y);
    await page.locator('.interview-sheet').waitFor();
    assert.equal(await main.getAttribute('data-mistakes'), '0');
  },
});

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
