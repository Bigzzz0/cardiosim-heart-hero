// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-emergency-motion.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [width, height, motion] of [
    [568, 320, 'default'],
    [390, 844, 'saved-reduce'],
    [820, 1180, 'system-reduce'],
    [1280, 800, 'default'],
    [1920, 1080, 'saved-reduce'],
  ]) {
    const mobile = width < 1024;
    const game = new CaseEngine(getGameCase('case-02'));
    game.mission.jumpTo('EMERGENCY_TRANSITION');
    const save = game.checkpoint();
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
      reducedMotion: motion === 'system-reduce' ? 'reduce' : 'no-preference',
    });
    page.setDefaultTimeout(10_000);
    await page.addInitScript(({ key, save, savedReduce }) => {
      localStorage.setItem(key, JSON.stringify(save));
      localStorage.setItem('cardiosim.preferences.v1',
        JSON.stringify({ volume: 0.45, muted: false, reduced: savedReduce }));
    }, { key: checkpointKey(save.caseId), save, savedReduce: motion === 'saved-reduce' });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=case-02`);
    const activate = locator => mobile ? locator.tap() : locator.click();
    await activate(page.locator('.saved-round-resume'));
    const board = page.locator('main[data-mission=EMERGENCY_TRANSITION]');
    const emergency = board.locator('.crisis-vignette');
    const badge = page.getByRole('status', { name: 'Emergency · ภาวะฉุกเฉิน' });
    await emergency.waitFor();
    await badge.waitFor();
    const feedback = await emergency.evaluate(node => {
      const backup = getComputedStyle(node.parentElement, '::before');
      const badge = getComputedStyle(document.querySelector('.hud-emergency'));
      const veil = getComputedStyle(node);
      const cue = node.getAnimations().find(animation => animation instanceof CSSAnimation);
      return {
        animations: [backup.animationName, badge.animationName, veil.animationName].filter(name => name !== 'none'),
        opacity: Number(veil.opacity),
        timing: cue?.effect.getTiming().iterations,
        frames: cue?.effect.getKeyframes().map(frame => Number(frame.opacity)),
      };
    });
    assert(feedback.opacity >= .68, 'emergency vignette stays visible throughout the cue');
    if (motion === 'default') {
      assert.equal(feedback.timing, 1, 'emergency pulse must not repeat');
      assert.deepEqual(feedback.animations, ['crisis-arrival'], 'only one visual layer pulses');
      assert.equal(feedback.frames.at(0), feedback.frames.at(-1), 'opacity must not snap at the animation boundaries');
      assert(Math.max(...feedback.frames) > feedback.frames[0], 'emergency arrival has a visible cue');
    } else {
      assert.deepEqual(feedback.animations, [], 'the emergency appearance is completely static with reduced motion');
    }

    await activate(page.getByRole('button', { name: 'พักเกม', exact: true }));
    const pause = page.locator('.pause-card');
    await pause.waitFor();
    await activate(pause.locator('.primary'));
    await pause.waitFor({ state: 'hidden' });
    await badge.waitFor();
    console.log(`${width}×${height} ${motion}: emergency is readable and pause/resume works`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
