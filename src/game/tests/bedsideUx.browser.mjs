// Run after npm run build: node src/game/tests/bedsideUx.browser.mjs
import assert from 'node:assert/strict';
import { runBuildChecks } from '../../../scripts/qa/browser.mjs';

const keyboardChecks = [320, 1280].map(width => ({
  name: `Bedside keyboard handoffs and chart search · ${width}px`,
  options: {
    viewport: { width, height: width === 320 ? 640 : 800 },
    reducedMotion: width === 320 ? 'reduce' : 'no-preference',
  },
  async run(page) {
    const press = key => page.keyboard.press(key);
    const focused = selector => page.locator(selector + ':focus').waitFor();
    await page.goto('/game.html?case=case-01');
    await page.locator('#root:not([inert]) .mission-panel .full-primary').press('Enter');
    await page.locator('[data-patient-hotspot=head]').waitFor();
    await page.locator('[data-tool-id=interview]').press('Enter');
    await press('ArrowUp');
    await focused('[data-patient-hotspot=head]');
    await press('Enter');
    await focused('[data-question=ask-1]');
    await press('End');
    await focused('[data-question=ask-7]');
    assert.equal(await page.locator('[data-question][aria-pressed=true]').count(), 0);
    for (const index of [1, 3, 5, 6, 7]) {
      await page.locator(`[data-question=ask-${index}]`).press('Enter');
      if (index === 5) {
        // Opening the chart hides the interview until after dialog cleanup.
        // Resume at the actual question, not at the start of the document.
        for (const close of ['Escape', 'f']) {
          await press('f');
          await focused('.chart-header button');
          await press(close);
          await focused('[data-question=ask-5]');
          await press('ArrowDown');
          await focused('[data-question=ask-6]');
          assert.equal(await page.locator('[data-question=ask-6]').getAttribute('aria-pressed'), 'false');
          await press('ArrowUp');
          await focused('[data-question=ask-5]');
        }
      }
    }
    await page.locator('.interview-sheet .primary').press('Enter');
    await focused('[data-tool-id=stethoscope]');
    assert.equal(await page.locator('[data-tool-id][aria-pressed=true]').count(), 0,
      'continuing from the interview focuses the tray without choosing an instrument');
    await press('Enter');
    await press('ArrowUp');
    await press('ArrowDown');
    await focused('[data-patient-hotspot=arm]');
    await press('ArrowUp');
    await focused('[data-patient-hotspot=chest]');
    await press('Enter');
    await focused('[data-tool-id=bp]');
    assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
    assert.equal(await page.locator('[data-tool-id][aria-pressed=true]').count(), 0);

    await press('f');
    await focused('.chart-header button');
    await press('/');
    const search = page.getByRole('searchbox');
    const records = page.locator('.chart-entry');
    const count = await records.count();
    assert.ok(count > 1);
    await search.fill('ประวัติ');
    assert.ok(await records.count() < count && await records.count() > 0);
    await search.fill('no such entry');
    assert.equal(await records.count(), 0);
    await press('Escape');
    assert.equal(await records.count(), count);
    await press('Escape');
    await focused('[data-tool-id=bp]');
  },
}));

await runBuildChecks([...keyboardChecks, {
  name: 'Touch Continue does not pick an instrument through the closing interview',
  options: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' },
  async run(page) {
    await page.goto('/game.html?case=case-01');
    await page.locator('#root:not([inert]) .mission-panel .full-primary').press('Enter');
    await page.locator('[data-tool-id=interview]').press('Enter');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    // Complete the setup deterministically; the last action is the real
    // touchscreen gesture under test.
    for (const index of [1, 3, 5, 6, 7]) await page.locator(`[data-question=ask-${index}]`).press('Enter');
    await page.locator('[data-interview-finish]').tap();
    await page.locator('main[data-mission=ASSESSMENT]').waitFor();
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await page.locator('[data-tool-id]:focus').count(), 0);
    assert.equal(await page.locator('[data-tool-id][aria-pressed=true]').count(), 0);
  },
}]);
