// Real browser touch input, including the compatibility click after touchend.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  for (const [id, questions] of [['case-01', [1, 3, 5, 6, 7]], ['case-02', [1, 2, 4, 6, 7]]]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 },
      isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    page.setDefaultTimeout(8000);
    const cdp = await page.context().newCDPSession(page);
    const touch = async button => {
      await button.scrollIntoViewIfNeeded();
      const point = await button.evaluate(el => {
        const { left, top, width, height } = el.getBoundingClientRect();
        const x = left + width / 2, y = top + height / 2;
        if (!el.contains(document.elementFromPoint(x, y))) throw new Error('Button centre is obscured');
        return { x, y };
      });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/game.html?case=${id}`);
    await page.locator('.mode-briefing .full-primary').tap();
    await page.locator('[data-tool-id=interview]').tap();
    await page.locator('[data-patient-hotspot=head]').tap();
    const main = page.locator('main');
    const sheet = page.locator('.interview-sheet');
    for (const n of questions) {
      const question = sheet.locator(`[data-question=ask-${n}]`);
      await touch(question);
      assert.equal(await main.getAttribute('data-mission'), 'PATIENT_INFORMATION',
        `${id}: tapping question ${n} must not press Continue`);
      await sheet.locator(`[data-question=ask-${n}][aria-current=true][aria-pressed=true]`).waitFor();
    }
    await sheet.locator('[role=status]').filter({ hasText: /ผู้ป่วยตอบ:/ }).waitFor({ state: 'attached' });
    await touch(sheet.locator('[data-interview-finish]'));
    await page.locator('main[data-mission=ASSESSMENT]').waitFor();
    console.log(`${id}: final answer stayed visible until an independent touch on Continue`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
