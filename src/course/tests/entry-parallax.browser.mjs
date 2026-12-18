import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-entry-parallax-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const [width, height] of [[1280, 800], [768, 1024], [568, 320], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'no-preference' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.locator('.illustrated-cover-start .illustrated-button').press('Enter');
    const name = page.locator('#entry-name');
    await name.fill('ผู้เรียนทดสอบ');
    const position = () => page.locator('.illustrated-entry').evaluate(e =>
      ['--mx', '--my'].map(v => Number(getComputedStyle(e).getPropertyValue(v))));
    const frames = () => page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
    const towards = async direction => {
      // Media-query changes and React effects are delivered on the next frame.
      await frames();
      const ratio = direction === 1 ? 0.95 : 0.05;
      await page.mouse.move(width * ratio, height * ratio);
      await page.waitForFunction(d => d * Number(getComputedStyle(document.querySelector('.illustrated-entry'))
        .getPropertyValue('--mx')) > 0.15, direction, { timeout: 5000 });
    };
    await towards(1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.mouse.move(2, 2);
    await frames();
    assert.deepEqual(await position(), [0, 0], 'enabling reduced motion while entering a name must stop and recenter parallax');
    if (width === 1280) {
      const translation = await page.locator('.login-vn-bubble').evaluate(e => getComputedStyle(e).translate);
      assert.match(translation, /^(none|0px(?: 0px)?)$/, 'the visible guidance must stop following the pointer');
    }
    assert.equal(await name.inputValue(), 'ผู้เรียนทดสอบ');
    assert.equal(await name.evaluate(e => document.activeElement === e), true);
    // A local game choice must keep motion off when the OS setting is lifted.
    const setLocal = reduced => page.evaluate(async reduced =>
      (await import('/src/course/preferences.ts')).setPreference({ reduced }), reduced);
    await setLocal(true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.mouse.move(width - 2, height - 2);
    await frames();
    assert.deepEqual(await position(), [0, 0]);
    await setLocal(false);
    await towards(-1);
    await setLocal(true);
    await frames();
    assert.deepEqual(await position(), [0, 0]);
    await setLocal(false);
    await towards(1);
    // With motion initially held, lifting the OS preference also works without reloading.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    const cover = page.locator('.illustrated-cover-start .illustrated-button');
    await cover.waitFor();
    await page.mouse.move(2, 2);
    await frames();
    assert.deepEqual(await position(), [0, 0]);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await towards(1);
    await cover.press('Enter');
    await page.locator('#entry-student-id').fill('QA-ENTRY-MOTION');
    await name.fill('ผู้เรียนทดสอบ');
    await page.locator('.illustrated-login-submit').press('Enter');
    await page.locator('main[data-course="pre"]').waitFor();
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS live OS and game reduced motion, stable form and course entry at ' + width + '×' + height);
  }
} finally {
  await browser?.close();
  await server.close();
}
