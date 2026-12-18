// CARDIOSIM_CHROMIUM=/path/to/chromium node scripts/test-pause-volume-recall.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardio-pause-volume-'));
let browser, server;
try {
  server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined, args: ['--disable-webgl'] });
  for (const [id, width, height, reload] of [['case-01', 1280, 800, false], ['case-02', 390, 844, true]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.abort());
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/game.html?case=${id}`);
    const button = name => page.getByRole('button', { name, exact: true });
    const room = page.locator('#root:not([inert]) .phaser-host canvas');
    await room.waitFor();
    await button('พักเกม').press('Enter');
    const pause = page.getByRole('dialog', { name: 'พักภารกิจชั่วคราว' });
    const slider = pause.getByRole('slider');
    await slider.waitFor();
    const thumb = await slider.boundingBox();
    const y = thumb.y + thumb.height / 2;
    const from = thumb.x + thumb.width * .64;
    await page.mouse.click(from, y);
    const chosen = await slider.inputValue();
    assert.ok(Number(chosen) > .5 && Number(chosen) < .8, `chose a usable listening level: ${chosen}`);
    await page.mouse.move(from, y);
    await page.mouse.down();
    await page.mouse.move(thumb.x + 1, y, { steps: 20 });
    await page.mouse.up();
    assert.equal(await slider.inputValue(), '0');
    await pause.getByRole('button', { name: 'กลับไปเล่น' }).press('Enter');
    if (reload) {
      await page.reload();
      await room.waitFor();
    }
    const open = button('เปิดเสียง');
    await open.waitFor();
    await button('ปรับระดับเสียง').press('Enter');
    const hudSlider = page.locator('.hud-audio-range');
    assert.equal(await hudSlider.inputValue(), '0', 'remain at zero until the player uses the speaker');
    await open.press('Enter');
    assert.equal(await hudSlider.inputValue(), chosen, `restore the settled ${chosen} rather than a near-zero drag preview`);
    assert.deepEqual(errors, []);
    if (id === 'case-01' && process.env.CARDIOSIM_PAUSE_VOLUME_SCREENSHOT)
      await page.screenshot({ path: process.env.CARDIOSIM_PAUSE_VOLUME_SCREENSHOT });
    console.log(`${id} ${width}×${height}: pause gesture → silence → ${reload ? 'reload → ' : ''}speaker restored ${Number(chosen) * 100}%`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir, { recursive: true, force: true });
}
