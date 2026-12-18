import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-entry-sound-keyboard-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 4381, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const viewport of [{width: 390, height: 844}, {width: 667, height: 375}, {width: 768, height: 1024}, {width: 1280, height: 720}]) {
    const page = await browser.newPage({ viewport });
    await page.goto(server.resolvedUrls.local[0]);
    const toggle = page.locator('button[aria-controls="entry-sound-popover"]');
    const mute = page.locator('.entry-volume-mute-btn');
    const slider = page.getByRole('slider', { name: 'ปรับระดับเสียงเกม' });
    const start = page.getByRole('button', { name: 'เริ่มเกม START' });
    const focused = locator => locator.evaluate(e => document.activeElement === e);
    for (const screen of ['cover', 'login']) {
      await toggle.press('Enter');
      await page.keyboard.press('Tab');
      assert.equal(await focused(mute), true, screen + ': forward Tab must reach mute');
      await page.keyboard.press('Tab');
      assert.equal(await focused(slider), true, screen + ': forward Tab must reach volume');
      await page.keyboard.press('Home');
      await page.keyboard.press('ArrowRight');
      assert.equal(await slider.inputValue(), '5', screen + ': native slider adjusts volume');
      assert.equal(await slider.getAttribute('aria-valuetext'), '5%');
      await page.keyboard.press('Escape');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      assert.equal(await focused(toggle), true, screen + ': Escape returns focus to sound toggle');

      await toggle.press('Space');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false', screen + ': Tab out dismisses tray');
      assert.ok(await page.evaluate(() => !document.activeElement.closest('.entry-sound-control') &&
        document.activeElement instanceof HTMLButtonElement), screen + ': next page control remains focused');
      if (screen === 'cover') {
        await start.press('Enter');
        await page.getByLabel('รหัสนักศึกษา').waitFor();
      } else {
        const field = page.getByLabel('รหัสนักศึกษา');
        await toggle.click();
        await field.click();
        assert.equal(await focused(field), true, 'outside clicks must retain the target');
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      }
    }
    console.log('PASS cover and login sound disclosure ' + viewport.width + '×' + viewport.height);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
