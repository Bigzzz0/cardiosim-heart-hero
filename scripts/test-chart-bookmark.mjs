// CARDIOSIM_CHROMIUM=/path/to/chromium node scripts/test-chart-bookmark.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardio-chart-bookmark-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [id, width, height, questions, query] of [
    ['case-01', 390, 680, [1, 3, 5, 6, 7], 'คะ'],
    ['case-02', 1280, 580, [1, 2, 4, 6, 7], 'ครับ'],
  ]) {
    const touch = width < 760;
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10_000);
    await page.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.abort());
    const activate = locator => touch ? locator.tap() : locator.press('Enter');
    const chartTrigger = page.getByRole('button', { name: 'เปิดแฟ้มผู้ป่วย', exact: true });
    const dialog = page.getByRole('dialog', { name: 'แฟ้มผู้ป่วย' });
    const history = dialog.getByRole('button', { name: /ประวัติผู้ป่วย/ });
    const search = dialog.getByRole('searchbox');
    const sheet = dialog.locator('.dossier-scroll');
    const cardTitles = () => sheet.locator('.chart-entry h3').allTextContents();
    const scrollTop = () => sheet.evaluate(node => node.scrollTop);
    const capture = async stage => {
      const folder = process.env.CARDIOSIM_SCREENSHOT_DIR;
      if (folder) await page.screenshot({ path: join(folder, `chart-bookmark-${id}-${stage}.png`) });
    };
    const reopen = async () => {
      await activate(chartTrigger);
      await dialog.waitFor();
    };
    const close = async () => {
      if (touch) await dialog.getByRole('button', { name: 'ปิด Chart' }).tap();
      else await page.keyboard.press('f');
      await dialog.waitFor({ state: 'hidden' });
    };
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${id}`);
    await page.locator('#root:not([inert]) .mission-panel .full-primary').press('Enter');
    await page.locator('[data-tool-id=interview]').press('Enter');
    await page.locator('[data-patient-hotspot=head]').press('Enter');
    for (const index of questions) await page.locator(`[data-question=ask-${index}]`).press('Enter');
    await page.locator('[data-interview-finish]').press('Enter');
    await page.locator('[data-tool-id=bp]').press('Enter');
    await page.locator('[data-patient-hotspot=arm]').press('Enter');
    await page.locator('[data-tool-id]:focus').waitFor();

    await reopen();
    await activate(history);
    await search.fill(query);
    const results = await cardTitles();
    assert.ok(results.length > 3);
    await sheet.press('PageDown');
    const position = await scrollTop();
    assert.ok(position > 25, 'start from inside the records, not the top');
    await capture('reading');
    await close();
    await reopen();
    await capture('reopened');
    assert.equal(await search.inputValue(), query, 'reopening unchanged evidence should not erase the query');
    assert.equal(await history.getAttribute('aria-pressed'), 'true', 'retain the selected category');
    assert.deepEqual(await cardTitles(), results);
    assert.ok(Math.abs(await scrollTop() - position) <= 1, 'retain the reading position');
    await dialog.getByRole('button', { name: 'ปิด Chart' }).and(page.locator(':focus')).waitFor();

    await close();
    await page.locator('[data-tool-id=stethoscope]').press('Enter');
    await page.locator('[data-patient-hotspot=chest]').press('Enter');
    await page.locator('[data-tool-id]:focus').waitFor();
    await reopen();
    assert.equal(await search.inputValue(), '', 'new evidence should open without a stale filter');
    assert.equal(await history.getAttribute('aria-pressed'), 'false');
    assert.equal(await scrollTop(), 0);
    assert.equal(await sheet.locator('.chart-entry').first().getAttribute('data-section'), 'Respiratory Assessment');
    assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
    console.log(`${id} · ${width}×${height}: restored query, category and position on return; new finding appears first`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
