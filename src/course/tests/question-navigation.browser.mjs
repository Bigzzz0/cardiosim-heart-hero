import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

// Run from the repository root with node src/course/tests/question-navigation.browser.mjs.
const server = await createServer({ server: { host: '127.0.0.1', port: 4237, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const viewport of [{ width: 390, height: 360 }, { width: 1280, height: 720 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.locator('.illustrated-cover-start .illustrated-button').click();
    await page.locator('#entry-student-id').fill(`QA-QUIZ-${viewport.width}`);
    await page.locator('.illustrated-login-form input').nth(1).fill('นักศึกษาทดสอบ');
    await page.locator('.illustrated-login-submit').click();
    const question = page.locator('.page-turn');
    await question.waitFor();
    const tile = n => page.locator(`[data-question-tile="${n}"]`);
    const map = page.locator('.question-map');
    const active = selector => page.waitForFunction(selector => document.activeElement.matches(selector), selector);
    const openMap = async () => {
      if (await map.isVisible()) await map.press('Enter');
    };

    await openMap();
    if (await map.isVisible()) {
      await page.keyboard.press('Tab');
      await active('[data-question-tile="1"]');
    } else {
      await tile(1).focus();
    }
    await page.keyboard.press('ArrowRight');
    await active('[data-question-tile="2"]');
    assert.equal(await tile(1).getAttribute('aria-current'), 'step', 'arrow navigation is not a question change');
    assert.equal(await page.locator('[data-question-tile][tabindex="0"]').count(), 1);
    await page.keyboard.press('End');
    await active('[data-question-tile="10"]');
    await page.keyboard.press('Home');
    await active('[data-question-tile="1"]');
    if (await map.isVisible()) {
      await page.keyboard.press('Escape');
      await active('.question-map');
      assert.equal(await map.getAttribute('aria-expanded'), 'false');
      await openMap();
      await page.keyboard.press('Tab');
    }
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await active('.page-turn');
    assert.equal(await tile(2).getAttribute('aria-current'), 'step');
    if (await map.isVisible()) assert.equal(await map.getAttribute('aria-expanded'), 'false');

    await page.locator('.quiz-choice').first().click();
    const next = page.locator('.card-nav .primary-course');
    await next.focus();
    await next.evaluate(button => button.scrollIntoView({ block: 'center' }));
    await page.keyboard.press('Enter');
    await active('.page-turn');
    assert.equal(await tile(3).getAttribute('aria-current'), 'step');
    const prompt = await page.evaluate(() => {
      const bounds = document.querySelector('.page-turn h2')?.getBoundingClientRect();
      return bounds && { top: bounds.top, bottom: bounds.bottom, viewportHeight: innerHeight };
    });
    assert.ok(prompt && prompt.top >= 0 && prompt.bottom <= prompt.viewportHeight, JSON.stringify(prompt));
    await page.locator('.card-nav .blue-course').press('Enter');
    await active('.page-turn');
    assert.equal(await tile(2).getAttribute('aria-current'), 'step');
    assert.equal(await page.locator('.quiz-choice').first().getAttribute('aria-pressed'), 'true');

    await openMap();
    await tile(1).press('Enter');
    await active('.page-turn');
    for (let n = 1; n <= 10; n++) {
      assert.equal(await tile(n).getAttribute('aria-current'), 'step');
      await page.locator('.quiz-choice').first().press('Enter');
      if (n < 10) await next.press('Enter');
    }
    const review = page.getByRole('button', { name: 'ทบทวนข้อถัดไป', exact: true });
    assert.equal(await review.count(), 0, 'last question has no forward review');
    await page.locator('.card-nav .blue-course').press('Enter');
    await active('.page-turn');
    assert.equal(await tile(9).getAttribute('aria-current'), 'step');
    assert.ok(await review.isVisible(), 'completed form should still support forward review');
    await review.press('Enter');
    await active('.page-turn');
    assert.equal(await tile(10).getAttribute('aria-current'), 'step');
    assert.equal(await page.locator('.quiz-choice').first().getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('progress').getAttribute('value'), '10');
    assert.equal(await review.count(), 0);
    await page.getByRole('button', { name: 'ยืนยันและส่ง' }).press('Enter');
    await page.locator('[data-course="before"]').waitFor();
    await page.waitForFunction(() => window.scrollY === 0);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS keyboard question navigation, completed-answer review and explicit submit at ${viewport.width}px`);
  }
} finally {
  await browser?.close();
  await server.close();
}
