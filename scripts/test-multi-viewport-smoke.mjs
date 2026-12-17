import assert from 'node:assert/strict';
import { runBuildChecks } from './qa/browser.mjs';

// Build first. CARDIOSIM_CHROMIUM may point to an installed Chromium binary.
const sizes = [
  ['phone portrait', 360, 640, 'tap', 'case-01'],
  ['phone landscape', 667, 375, 'tap', 'case-02'],
  ['tablet portrait', 768, 1024, 'tap', 'case-01'],
  ['laptop', 1366, 768, 'click', 'case-02'],
  ['desktop', 1920, 1080, 'keyboard', 'case-01'],
];

await runBuildChecks(sizes.map(([label, width, height, input, caseId]) => ({
  name: label + ' · course, first game action, pause and resume',
  options: { viewport: { width, height }, hasTouch: input === 'tap', isMobile: input === 'tap', reducedMotion: 'reduce' },
  async run(page) {
    const activate = action => input === 'keyboard' ? action.press('Enter') : action[input]();
    const noHorizontalOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    await page.goto('/');
    const startCourse = page.locator('.illustrated-cover-start .illustrated-button');
    await startCourse.waitFor();
    assert.ok(await noHorizontalOverflow(), label + ' course cover overflows');
    await activate(startCourse);
    await page.locator('#entry-student-id').waitFor();

    await page.goto('/game.html?case=' + caseId);
    const startGame = page.locator('#root:not([inert]) .mission-panel .full-primary');
    await startGame.waitFor();
    const gameAction = await startGame.boundingBox();
    assert.ok(gameAction && gameAction.x >= 0 && gameAction.y >= 0 &&
      gameAction.x + gameAction.width <= width + 1 && gameAction.y + gameAction.height <= height + 1,
      label + ' game Start should fit inside the visible screen');
    await activate(startGame);
    const bedside = page.locator('main[data-mission="PATIENT_INFORMATION"]');
    await bedside.waitFor();
    assert.ok(await noHorizontalOverflow(), label + ' room overflows');
    const interview = page.locator('[data-tool-id="interview"]');
    await activate(interview);
    assert.equal(await interview.getAttribute('aria-pressed'), 'true');
    const pause = page.getByRole('button', { name: 'พักเกม', exact: true });
    await activate(pause);
    const play = page.getByRole('button', { name: 'กลับไปเล่น', exact: true });
    await activate(play);
    await bedside.and(page.locator('[data-game-paused="false"]')).waitFor();
    assert.equal(await interview.getAttribute('aria-pressed'), 'true');
    assert.equal(await bedside.getAttribute('data-mistakes'), '0');
  },
})));
