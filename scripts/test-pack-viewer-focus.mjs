// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-pack-viewer-focus.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-pack-focus-'));
let browser, server;
try {
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  await server.listen();
  browser = await chromium.launch({ args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  for (const [id, width, height] of [['case-01', 568, 320], ['case-02', 390, 844], ['case-01', 768, 1024], ['case-02', 1280, 800]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(12_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://fonts.gstatic.com/**', route => route.abort());
    // One synthetic interruption affects the label photo, not the case or the page.
    let offline = true;
    const labelRequests = [];
    await page.route(/\/assets\/bedside-media\/(?:lasix|amiodarone)\.jpg(?:\?.*)?$/, async route => {
      const url = new URL(route.request().url());
      labelRequests.push(url.pathname + url.search);
      return offline ? route.abort('failed') : route.continue();
    });
    const engine = new CaseEngine(getGameCase(id));
    assert(engine.mission.jumpTo('MEDICATION'));
    const save = engine.checkpoint();
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
      { key: checkpointKey(save.caseId), save });
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/game.html?case=' + id,
      { waitUntil: 'domcontentloaded' });
    await page.locator('.saved-round-resume').click();
    const main = page.locator('main[data-mission="MEDICATION"]');
    const order = main.locator('.medication-order-card');
    if (!await order.evaluate(node => node.open)) await order.locator('summary').press('Enter');
    await main.locator('.med-pack').press('Enter');
    const opener = main.locator('.pack-expand');
    await opener.press('Enter');
    const dialog = page.getByRole('dialog', { name: /ภาพบรรจุภัณฑ์/ });
    const pane = dialog.getByRole('region');
    const plus = dialog.getByRole('button', { name: 'ขยายภาพ' });
    const minus = dialog.getByRole('button', { name: 'ย่อภาพ' });
    const focused = locator => locator.and(page.locator(':focus')).waitFor();
    await focused(pane);
    const retry = dialog.getByRole('button', { name: 'ลองโหลดภาพอีกครั้ง' });
    await retry.waitFor();
    const close = dialog.getByRole('button', { name: 'ปิดภาพเต็มจอ' });
    const closeBox = await close.boundingBox();
    const paneBox = await pane.boundingBox();
    assert.ok(closeBox && paneBox && closeBox.y + closeBox.height <= paneBox.y,
      'wrapped controls stay above the focused image pane');
    const firstRequests = [...labelRequests];
    if (width === 390 && process.env.CARDIOSIM_PACK_RETRY_SHOT) await page.screenshot({ path: process.env.CARDIOSIM_PACK_RETRY_SHOT, animations: 'disabled' });
    assert.ok(await plus.isDisabled() && await minus.isDisabled());
    const position = await main.getAttribute('data-mission');
    const oldUrl = page.url();
    offline = false;
    await retry.press('Enter');
    await pane.locator('img').evaluate(image => image.decode());
    const newPhoto = await pane.locator('img').getAttribute('src');
    assert.ok(firstRequests.includes(new URL(newPhoto, oldUrl).pathname), 'retry does not swap the original photograph');
    assert.ok(labelRequests.includes(newPhoto), 'the same photo is explicitly re-requested');
    assert.equal(await retry.count(), 0);
    if (width === 390 && process.env.CARDIOSIM_PACK_RECOVERED_SHOT) await page.screenshot({ path: process.env.CARDIOSIM_PACK_RECOVERED_SHOT, animations: 'disabled' });
    assert.equal(page.url(), oldUrl);
    assert.equal(await main.getAttribute('data-mission'), position);
    await focused(pane);
    await plus.press('Enter');
    await focused(plus);
    await page.keyboard.press('Enter');
    await focused(pane);
    assert(await plus.isDisabled());
    await pane.evaluate(async node => {
      await node.querySelector('img').decode();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    // The scrollable surface should be the photograph, not a magnified
    // letterbox. At either edge only unavoidable *visible* gutters are OK.
    const geometry = () => pane.evaluate(node => {
      const image = node.querySelector('img');
      const ratio = image.naturalWidth / image.naturalHeight;
      const containW = Math.min(node.clientWidth, node.clientHeight * ratio);
      const containH = containW / ratio;
      return { area: [node.scrollWidth, node.scrollHeight],
        expected: [Math.max(node.clientWidth, 3 * containW), Math.max(node.clientHeight, 3 * containH)],
      };
    });
    const checkPanBounds = async label => {
      const { area, expected } = await geometry();
      assert(area.every((n, i) => Math.abs(n - expected[i]) <= 2),
        label + ': no blank panning beyond the photo, actual=' + area + ' expected=' + expected);
    };
    if (width === 568 && process.env.CARDIOSIM_PACK_SCREENSHOT) {
      // Capture the same pan boundary before/after without moving the viewport.
      await pane.evaluate(node => { node.scrollLeft = 0; });
      await page.screenshot({ path: process.env.CARDIOSIM_PACK_SCREENSHOT });
    }
    await checkPanBounds('3×');
    const beforePan = await pane.evaluate(node => node.scrollTop);
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(top => document.querySelector('.pack-pane').scrollTop > top, beforePan);
    assert.equal(await dialog.getByRole('status').innerText(), '3×');
    if (width === 390) {
      await page.setViewportSize({ width: height, height: width });
      await page.waitForFunction(w => innerWidth === w, height);
      await checkPanBounds('rotated at 3×');
      await focused(pane);
      assert.equal(await dialog.getByRole('status').innerText(), '3×');
    }
    // Room shortcuts must not process input while the label is under inspection.
    await page.keyboard.press('f');
    await focused(pane);
    assert.equal(await main.getAttribute('data-game-paused'), 'false');
    await minus.press('Enter');
    await focused(minus);
    await page.keyboard.press('Enter');
    await focused(plus);
    assert(await minus.isDisabled());
    assert.equal(await dialog.getByRole('status').innerText(), '1×');
    await page.keyboard.press('Escape');
    await focused(opener);
    assert.equal(await main.getAttribute('data-mistakes'), '0');
    assert.equal(await main.getAttribute('data-attempts'), '0');
    assert.deepEqual(errors, []);
    console.log(id + ' · ' + width + '×' + height + ': zoom bounds, arrow-key panning, room isolation and return focus passed');
    await page.close();
  }
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir, { recursive: true, force: true });
}
