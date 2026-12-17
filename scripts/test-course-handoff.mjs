import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

// A course save can succeed while the separate handoff to game.html hits quota.
const server = await createServer({ server: { host: '127.0.0.1', port: 4226, open: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const page = await browser.newPage({ reducedMotion, viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { activeKey, saveRound, start } = await import('/src/course/session.ts');
      const round = start({ studentId: 'qa-handoff', name: 'นักศึกษาทดสอบ' });
      round.step = 'cases';
      await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
    });
    await page.reload();
    await page.getByText('✓ บันทึกแล้ว', { exact: true }).waitFor();
    await page.evaluate(async () => {
      const { GAME_RETURN_KEY } = await import('/src/types/cardioGameBridge.ts');
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === GAME_RETURN_KEY) {
          Storage.prototype.setItem = write;
          throw new DOMException('Simulated quota', 'QuotaExceededError');
        }
        return write.call(this, key, value);
      };
    });

    const first = page.locator('.scenario-cta').first();
    await first.click();
    if (reducedMotion === 'no-preference') await page.locator('.open-case').press('Enter');
    await page.locator('.scenario-launch-error').waitFor();
    await page.waitForFunction(() => document.activeElement === document.querySelector('.scenario-cta'));
    assert.equal(await page.locator('.open-case').count(), 0);
    assert.equal(await page.locator('.scenario-cta:enabled').count(), 2);
    assert.equal(await page.locator('.scenario-stage-grid').evaluate((node) => node.inert), false);

    // Stop at the navigation boundary; the bedside suite covers the next page.
    await page.route('**/game.html?*', (route) => route.fulfill({ contentType: 'text/html', body: 'OK' }));
    await first.press('Enter');
    await page.waitForURL('**/game.html?case=case-01&from=web');
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS failed handoff unlock and retry:', reducedMotion);
  }
} finally {
  await browser?.close();
  await server.close();
}
