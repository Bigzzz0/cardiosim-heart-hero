// Run after npm run build: node src/game/tests/caseBriefLayout.browser.mjs
import assert from 'node:assert/strict';
import { runBuildChecks } from '../../../scripts/qa/browser.mjs';

const scenarios = [
  ['case-02', 320, 568, true],
  ['case-02', 568, 320, true],
  ['case-01', 740, 360, true],
  ['case-01', 1280, 800, false],
].map(([id, width, height, touch]) => ({
  name: `Case brief readable before starting • ${id} • ${width}×${height}`,
  options: {
    viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: touch ? 'reduce' : 'no-preference',
  },
  async run(page) {
    await page.goto('/game.html?case=' + id);
    const panel = page.locator('#root:not([inert]) .case-brief-panel:not(.mission-collapsed)');
    await panel.waitFor();
    await panel.evaluate(async node => Promise.all(node.getAnimations().map(a => a.finished)));
    const geometry = await panel.evaluate(node => {
      const rect = node => node.getBoundingClientRect();
      const card = rect(node);
      // In landscape the summary lends its children to the sheet's grid and has no box of its own.
      const words = document.createRange();
      words.selectNodeContents(node.querySelector('.case-brief-summary'));
      const story = rect(words);
      const start = rect(node.querySelector('.full-primary'));
      const collapse = rect(node.querySelector('.mission-toggle'));
      const hud = rect(document.querySelector('.hud-utilities'));
      return {
        noOverlap: story.bottom <= start.top,
        contentFits: story.top >= card.top && start.bottom <= card.bottom,
        toggleClear: hud.bottom <= collapse.top || hud.left >= collapse.right || hud.right <= collapse.left,
        targetHeight: start.height,
        animation: getComputedStyle(node).animationName,
      };
    });
    assert.ok(geometry.noOverlap && geometry.contentFits, 'read the whole patient brief and proper start button without scrolling');
    assert.ok(geometry.toggleClear, 'sound controls do not cover the brief toggle');
    assert.ok(geometry.targetHeight >= 44);
    if (touch) assert.equal(geometry.animation, 'none');
    assert.equal(await panel.locator('.case-brief-vitals b').count(), 4);
    assert.ok((await panel.locator('.case-brief-disclaimer').innerText()).trim());
    const start = panel.getByRole('button', { name: 'เริ่มดูแลผู้ป่วย' });
    await (touch ? start.tap() : start.press('Enter'));
    await page.locator('main[data-mission="PATIENT_INFORMATION"]').waitFor();
  },
}));

await runBuildChecks(scenarios);
