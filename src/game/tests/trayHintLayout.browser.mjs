// Run after npm run build: node src/game/tests/trayHintLayout.browser.mjs
import assert from 'node:assert/strict';
import { runBuildChecks } from '../../../scripts/qa/browser.mjs';

const playable = async page => {
  await page.goto('/game.html?case=case-02');
  await page.locator('#root:not([inert]) .mode-briefing .full-primary').press('Enter');
  await page.locator('main[data-mission="PATIENT_INFORMATION"]').waitFor();
  return {
    trigger: page.getByRole('button', { name: 'ขอคำแนะนำ', exact: true }),
    note: page.getByRole('region', { name: 'คำแนะนำภารกิจ' }),
    dismiss: page.getByRole('button', { name: 'ปิดคำแนะนำ', exact: true }),
  };
};

async function checkFit(note, docked) {
  await note.page().waitForFunction(expected => {
    const note = document.querySelector('.tray-hint-note');
    const button = note?.querySelector('.tray-hint-close');
    if (!note || !button || note.hasAttribute('data-docked') !== expected) return false;
    const box = note.getBoundingClientRect();
    const head = document.querySelector('.game-hud').getBoundingClientRect();
    return box.top >= head.bottom && box.bottom < innerHeight
      && box.left >= 0 && box.right <= innerWidth
      && button.offsetWidth >= 44 && button.offsetHeight >= 44;
  }, docked);
}

await runBuildChecks([{
  name: 'Hint remains readable on a 568×220 touchscreen and re-anchors after rotation',
  options: { viewport: { width: 568, height: 220 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' },
  async run(page) {
    const { trigger, note, dismiss } = await playable(page);
    await trigger.tap();
    await checkFit(note, true);
    assert.ok((await note.locator('p').innerText()).trim());
    await page.setViewportSize({ width: 390, height: 844 });
    await checkFit(note, false);
    await dismiss.tap();
    await note.waitFor({ state: 'hidden' });
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    assert.ok(await trigger.evaluate(button => document.activeElement === button));
  },
}, {
  name: 'Closing a keyboard-opened hint restores focus to the room',
  options: { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' },
  async run(page) {
    const { trigger, note, dismiss } = await playable(page);
    await trigger.press('Enter');
    await checkFit(note, false);
    assert.ok(await note.locator('.tray-hint-copy').evaluate(node => document.activeElement === node));
    await page.keyboard.press('Tab');
    assert.ok(await dismiss.evaluate(button => document.activeElement === button));
    await page.keyboard.press('Tab');
    await note.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate(button => document.activeElement === button));
    await page.keyboard.press('h');
    await checkFit(note, false);
    await page.keyboard.press('Escape');
    await note.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate(button => document.activeElement === button));
  },
}]);
