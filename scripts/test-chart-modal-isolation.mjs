// Run with node scripts/test-chart-modal-isolation.mjs.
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
  for (const [id, width, height, questions] of [
    ['case-01', 390, 844, [1, 3, 5, 6, 7]],
    ['case-02', 1280, 800, [1, 2, 4, 6, 7]],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10_000);
    const keys = page.keyboard;
    const start = page.locator('#root:not([inert]) .mission-panel .full-primary');
    const opener = page.locator('[data-tool-id=stethoscope]');
    const main = page.locator('main');
    const dialog = page.getByRole('dialog', { name: 'แฟ้มผู้ป่วย' });
    const close = dialog.getByRole('button', { name: 'ปิด Chart' });
    const search = dialog.getByRole('searchbox');
    const reading = dialog.getByRole('region', { name: 'ผลที่พบ' });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${id}`);
    const cdp = await page.context().newCDPSession(page);
    const roomInAccessibilityTree = async () => {
      const { nodes } = await cdp.send('Accessibility.getFullAXTree');
      return nodes.some(node => !node.ignored && node.role?.value === 'main');
    };
    await start.press('Enter');
    await page.locator('[data-tool-id=interview]').press('Enter');
    await page.locator('[data-patient-hotspot=head]').press('Enter');
    for (const index of questions) await page.locator(`[data-question=ask-${index}]`).press('Enter');
    await page.locator('[data-interview-finish]').press('Enter');

    const focused = async locator => locator.and(page.locator(':focus')).waitFor();
    const openFromShortcut = async () => {
      await focused(opener);
      await keys.press('f');
      await focused(close);
    };
    const returnedToRoom = async (origin = opener) => {
      await dialog.waitFor({ state: 'hidden' });
      await focused(origin);
      assert.equal(await roomInAccessibilityTree(), true);
      assert.equal(await main.getAttribute('data-game-paused'), 'false');
    };
    await focused(opener);
    const attempts = await main.getAttribute('data-attempts');

    await openFromShortcut();
    assert.equal(await main.getAttribute('data-game-paused'), 'true');
    assert.equal(await roomInAccessibilityTree(), false, 'the bedside is hidden from assistive readers while the chart is open');
    await opener.evaluate(button => button.focus());
    await focused(close);
    await keys.press('Shift+Tab');
    await focused(reading);
    await keys.press('Tab');
    await focused(close);
    await keys.press('/');
    await focused(search);
    await search.fill('ประวัติ');
    await keys.press('Escape');
    await focused(search);
    assert.equal(await search.inputValue(), '');
    await keys.press('Escape');
    await returnedToRoom();

    // Use the real chart trigger for normal activation and for the two other dismissal paths.
    const chartButton = page.getByRole('button', { name: 'เปิดแฟ้มผู้ป่วย', exact: true });
    await chartButton.press('Enter');
    await focused(close);
    await close.click();
    await returnedToRoom(chartButton);
    await chartButton.press('Enter');
    await focused(close);
    await page.mouse.click(2, 2);
    await returnedToRoom(chartButton);
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    assert.equal(await main.getAttribute('data-attempts'), attempts);
    console.log(`${id} · ${width}px: chart isolation, Tab loop and return focus passed`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
