// CARDIOSIM_CHROMIUM=/path/to/chromium node scripts/test-pause-modal-isolation.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [width, height, touch] of [[568, 320, true], [1280, 800, false]]) {
    const page = await browser.newPage({
      viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(10000);
    const activate = locator => touch ? locator.tap() : locator.press('Enter');
    const focused = locator => locator.and(page.locator(':focus')).waitFor();
    const bedside = page.locator('main[data-mission=PATIENT_INFORMATION]');
    const interview = bedside.locator('[data-tool-id=interview]');
    const openChart = bedside.locator('button[aria-label="เปิดแฟ้มผู้ป่วย"]');
    const openPause = page.getByRole('button', { name: 'พักเกม', exact: true });
    const pause = page.getByRole('dialog', { name: 'พักภารกิจชั่วคราว' });
    const volume = pause.getByRole('slider', { name: 'ระดับเสียง' });
    const resume = pause.getByRole('button', { name: 'กลับไปเล่น' });
    const swap = pause.getByRole('link', { name: /เปลี่ยนเคส/ });
    const chart = page.getByRole('dialog', { name: 'แฟ้มผู้ป่วย' });
    const clock = page.locator('.hud-clock');
    const keys = page.keyboard;
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=case-02`);
    const cdp = await page.context().newCDPSession(page);
    const axTree = async () => (await cdp.send('Accessibility.getFullAXTree')).nodes.filter(node => !node.ignored);
    await activate(page.locator('.mode-briefing .full-primary'));
    await activate(interview);
    assert.equal(await interview.getAttribute('aria-pressed'), 'true');
    const attempts = await bedside.getAttribute('data-attempts');
    const mistakes = await bedside.getAttribute('data-mistakes');

    await activate(openPause);
    await focused(resume);
    assert.equal(await bedside.getAttribute('data-game-paused'), 'true');
    const frozenTime = await clock.textContent();
    const exposed = await axTree();
    assert(exposed.some(node => node.role?.value === 'dialog' && node.name?.value === 'พักภารกิจชั่วคราว'));
    assert(!exposed.some(node => node.role?.value === 'main' || node.name?.value === 'เปิดแฟ้มผู้ป่วย'));

    // Inertness is stronger than a Tab trap: direct focus attempts are blocked, too.
    await openChart.evaluate(button => button.focus());
    await focused(resume);
    await keys.press('Tab');
    await focused(swap);
    await keys.press('Tab');
    await focused(volume);
    await keys.press('Shift+Tab');
    await focused(swap);
    await keys.press('Shift+Tab');
    await focused(resume);
    await keys.press('f');
    await keys.press('h');
    await keys.press('1');
    assert.equal(await chart.count(), 0);
    assert.equal(await bedside.getAttribute('data-mistakes'), mistakes);

    await focused(resume);
    await keys.press('Shift+Tab');
    await focused(volume);
    await keys.press('ArrowLeft');
    const adjustedVolume = await volume.inputValue();
    assert.notEqual(adjustedVolume, '0.45');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('cardiosim.preferences.v1')).volume),
      Number(adjustedVolume));
    // Let enough wall time pass to distinguish a frozen integer-second clock.
    await new Promise(resolve => setTimeout(resolve, 1100));
    assert.equal(await clock.textContent(), frozenTime);

    await keys.press('Escape');
    await pause.waitFor({ state: 'hidden' });
    await focused(openPause);
    assert.equal(await interview.getAttribute('aria-pressed'), 'true', 'Escape preserves the selected tool');
    await bedside.and(page.locator('[data-game-paused="false"]')).waitFor();
    await page.waitForFunction(value => document.querySelector('.hud-clock').textContent !== value, frozenTime);

    // The chart remains usable after leaving pause, and still pauses the room itself.
    await activate(openChart);
    await chart.waitFor();
    assert.equal(await bedside.getAttribute('data-game-paused'), 'true');
    assert.equal(await pause.count(), 0);
    await activate(chart.getByRole('button', { name: 'ปิด Chart' }));
    await chart.waitFor({ state: 'hidden' });
    await focused(openChart);
    await bedside.and(page.locator('[data-game-paused="false"]')).waitFor();
    assert((await axTree()).some(node => node.role?.value === 'main'));

    await activate(openPause);
    // Simulate the browser visibility event: returning to the tab may not
    // implicitly resume a case the learner explicitly paused.
    for (const hidden of [true, false]) {
      await page.evaluate(hidden => {
        Object.defineProperties(document, {
          hidden: { configurable: true, value: hidden },
          visibilityState: { configurable: true, value: hidden ? 'hidden' : 'visible' },
        });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
      await focused(resume);
      assert.equal(await bedside.getAttribute('data-game-paused'), 'true');
    }
    assert.equal(await volume.inputValue(), adjustedVolume);
    await activate(resume);
    await pause.waitFor({ state: 'hidden' });
    await focused(openPause);
    assert.equal(await interview.getAttribute('aria-pressed'), 'true');
    assert.equal(await bedside.getAttribute('data-attempts'), attempts);
    assert.equal(await bedside.getAttribute('data-mistakes'), mistakes);
    // The bed may sit under the HUD on a short landscape phone. Verify the
    // case action via the hotspot's accessible keyboard path at both sizes.
    await bedside.locator('[data-patient-hotspot=head]').press('Enter');
    await page.locator('.interview-sheet').waitFor();
    console.log(`${width}×${height}: pause isolation, keyboard loop, clock, volume, chart, and continued interview`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
