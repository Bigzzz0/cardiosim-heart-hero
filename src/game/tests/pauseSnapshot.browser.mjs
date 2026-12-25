// Run after npm run build: node src/game/tests/pauseSnapshot.browser.mjs
import assert from 'node:assert/strict';
import { runBuildChecks } from '../../../scripts/qa/browser.mjs';

await runBuildChecks([
  ['case-01', 320, 568], ['case-02', 568, 320], ['case-01', 1280, 800],
].map(([id, width, height]) => ({
  name: `Pause progress and volume • ${id} • ${width}×${height}`,
  options: {
    viewport: { width, height }, isMobile: width < 800, hasTouch: width < 800,
    reducedMotion: width < 800 ? 'reduce' : 'no-preference',
  },
  async run(page) {
    const activate = control => width < 800 ? control.tap() : control.press('Enter');
    await page.goto('/game.html?case=' + id);
    await activate(page.locator('#root:not([inert]) .mode-briefing .full-primary'));
    await page.locator('[data-tool-id=interview]').waitFor();
    const steps = page.locator('.hud-steps');
    const current = await steps.getAttribute('aria-valuenow');
    const total = await steps.getAttribute('aria-valuemax');
    await page.waitForFunction(() => document.querySelector('.hud-clock').textContent !== '00:00');
    const pause = page.getByRole('button', { name: 'พักเกม', exact: true });
    await activate(pause);
    const dialog = page.getByRole('dialog', { name: 'พักภารกิจชั่วคราว' });
    await dialog.waitFor();
    const trace = page.locator('.monitor-screen .monitor-trace canvas');
    const snapshot = () => trace.evaluate(node => node.toDataURL());
    const afterFrames = () => page.evaluate(() => new Promise(done => {
      let frames = 0;
      const tick = () => ++frames === 5 ? done() : requestAnimationFrame(tick);
      requestAnimationFrame(tick);
    }));
    const pausedFrame = id === 'case-01' ? await snapshot() : null;
    const elapsed = await page.locator('.hud-clock').textContent();
    const labels = dialog.locator('.pause-progress span');
    assert.deepEqual((await labels.allTextContents()).map(s => s.trim()), [
      id === 'case-01' ? 'เคส 1' : 'เคส 2', `ขั้น ${current}/${total}`, elapsed,
    ]);
    const volume = dialog.getByRole('slider', { name: 'ระดับเสียง', exact: true });
    for (const [key, value] of [['Home', '0%'], ['End', '100%'], ['ArrowLeft', '99%']]) {
      await volume.press(key);
      assert.equal(await volume.getAttribute('aria-valuetext'), value);
      assert.equal(await dialog.locator('.hud-audio-percent').textContent(), value);
    }
    assert.ok(await dialog.locator('.pause-card').evaluate(card =>
      card.scrollHeight <= card.clientHeight && card.scrollWidth <= card.clientWidth),
      'All controls fit without scrolling');
    assert.equal(await labels.last().innerText().then(text => text.trim()), elapsed);
    if (pausedFrame) {
      await afterFrames();
      assert.equal(await snapshot(), pausedFrame, 'The bedside trace holds its exact last frame during Pause');
    }
    await activate(dialog.getByRole('button', { name: 'กลับไปเล่น' }));
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await pause.evaluate(button => button === document.activeElement));
    if (pausedFrame) {
      await afterFrames();
      assert.notEqual(await snapshot(), pausedFrame, 'The bedside trace moves again on Resume');
      await page.keyboard.press('f');
      await page.locator('.chart-modal').waitFor();
      const chartFrame = await snapshot();
      await afterFrames();
      assert.equal(await snapshot(), chartFrame, 'Reviewing the chart also holds the bedside trace');
      await page.keyboard.press('Escape');
      await page.locator('.chart-modal').waitFor({ state: 'hidden' });
      await afterFrames();
      assert.notEqual(await snapshot(), chartFrame);
    }
  },
})));
