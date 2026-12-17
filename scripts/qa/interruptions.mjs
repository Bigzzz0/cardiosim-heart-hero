import assert from 'node:assert/strict';

async function showTab(page, hidden) {
  // Chromium headless does not reliably occlude a tab on page.bringToFront.
  // Override the read-only signals together and send the real DOM event.
  await page.evaluate(value => {
    Object.defineProperties(document, {
      hidden: { configurable: true, value },
      visibilityState: { configurable: true, value: value ? 'hidden' : 'visible' },
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

export const interruptionChecks = [
  {
    name: 'Keyboard-only play • pause, switch tabs, restore focus, review and return',
    async run(page) {
      await page.goto('/game.html?case=case-01');
      await page.locator('#root:not([inert]) .mission-panel .full-primary').press('Enter');
      const playing = page.locator('main[data-game-paused="false"][data-mission="PATIENT_INFORMATION"]');
      const paused = page.locator('main[data-game-paused="true"]');
      await playing.waitFor();
      await showTab(page, true);
      await paused.waitFor();
      await showTab(page, false);
      await playing.waitFor();

      for (const [trigger, modal] of [
        [page.getByRole('button', { name: 'พักเกม', exact: true }), '.pause-card'],
        [page.getByRole('button', { name: 'เปิดแฟ้มผู้ป่วย', exact: true }), '.dossier-backdrop'],
      ]) {
        await trigger.press('Enter');
        await paused.waitFor();
        const dialog = page.locator(modal);
        await dialog.waitFor();
        assert.ok(await dialog.evaluate(el => el.matches(':modal') || el.getAttribute('aria-modal') === 'true'));
        for (const key of ['Shift+Tab', 'Shift+Tab', 'Tab', 'Tab', 'Tab']) {
          await page.keyboard.press(key);
          assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), key + ' leaked out of ' + modal);
        }
        await showTab(page, true);
        await showTab(page, false);
        assert.equal(await paused.count(), 1, 'returning to the tab must not override a user pause');
        await page.keyboard.press('Escape');
        await playing.waitFor();
        assert.ok(await trigger.evaluate(el => el === document.activeElement), modal + ' lost opener focus');
      }
      assert.equal(await playing.getAttribute('data-mistakes'), '0');
      assert.equal(await playing.getAttribute('data-attempts'), '0');
    },
  },
];
