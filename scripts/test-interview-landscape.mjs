import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
});
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  assert(address && typeof address === 'object');
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [caseId, width, height, questions] of [
    ['case-01', 568, 220, [1, 3, 5, 6, 7]],
    ['case-02', 480, 230, [1, 2, 4, 6, 7]],
    ['case-01', 480, 280, [1, 3, 5, 6, 7]],
    ['case-02', 480, 280, [1, 2, 4, 6, 7]],
    ['case-01', 568, 320, [1, 3, 5, 6, 7]],
    ['case-02', 768, 352, [1, 2, 4, 6, 7]],
  ]) {
    const page = await browser.newPage({
      viewport: width === 480 || height <= 250 ? { width, height } : { width: 390, height: 844 },
      isMobile: true, hasTouch: true, reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(12_000);
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${caseId}`);
    await page.locator('.mode-briefing .full-primary').tap();
    await page.locator('.toolbar button[data-tool-id=interview]').tap();
    const head = page.locator('[data-patient-hotspot=head]');
    if (height <= 250) {
      await head.waitFor();
      assert(await head.evaluate(el => {
        const b = el.getBoundingClientRect();
        return b.height >= 44 && [4, b.height / 2, b.height - 4].every(y =>
          el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + y)));
      }), `${caseId} ${width}×${height}: head touch target clears HUD and tray`);
    }
    await head.tap();
    const sheet = page.locator('.interview-sheet');
    await sheet.waitFor();
    await page.setViewportSize({ width, height });

    for (const n of questions) {
      const selector = `[data-question=ask-${n}]`;
      await sheet.locator(selector).tap();
      await sheet.locator(`${selector}[aria-pressed=true]`).waitFor();
    }

    const bounds = await sheet.evaluate(element => {
      const choices = element.querySelector('.interview-choices');
      const reply = element.querySelector('.vn-patient');
      const action = element.querySelector('.primary');
      const box = action.getBoundingClientRect();
      const hud = document.querySelector('.game-hud').getBoundingClientRect();
      return {
        panelBelowHud: element.getBoundingClientRect().top >= hud.bottom,
        choicesBesideReply: reply.getBoundingClientRect().right < choices.getBoundingClientRect().left,
        choicesScroll: choices.scrollHeight > choices.clientHeight,
        outerFits: element.scrollHeight <= element.clientHeight,
        actionVisible: box.height >= 44 && box.bottom <= innerHeight &&
          action.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)),
      };
    });
    for (const [property, satisfied] of Object.entries(bounds)) {
      assert(satisfied, `${caseId} ${width}×${height}: ${property}`);
    }
    await sheet.locator('.primary').tap();
    await page.locator('main[data-mission=ASSESSMENT]').waitFor();
    console.log(`${caseId} ${width}×${height}: interview reached assessment with all controls in view`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
