// Run after npm run build: node src/game/tests/bedsideUx.browser.mjs
import assert from 'node:assert/strict';
import { runBuildChecks } from '../../../scripts/qa/browser.mjs';

await runBuildChecks([320, 1280].map(width => ({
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
    }
    await page.locator('.interview-sheet .primary').press('Enter');
    await page.locator('[data-tool-id=stethoscope]').press('Enter');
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
})));
