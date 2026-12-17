// CARDIOSIM_CHROMIUM=/path/to/chromium node --import tsx scripts/test-ecg-review-motion.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { CaseEngine } from '../src/game/core/CaseEngine.ts';
import { getGameCase } from '../src/game/cases/index.ts';
import { checkpointKey } from '../src/types/courseProgress.ts';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardio-ecg-motion-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  for (const [id, width, height, setting] of [
    ['case-01', 390, 844, 'system'],
    ['case-02', 1280, 800, 'course'],
  ]) {
    const game = new CaseEngine(getGameCase(id));
    game.mission.jumpTo('ECG_INTERPRETATION');
    const save = game.checkpoint();
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'no-preference' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(9_000);
    await page.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.abort());
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: checkpointKey(save.caseId), save });
    await page.goto(`http://127.0.0.1:${address.port}/game.html?case=${id}`);
    await page.locator('.saved-round-resume').click();
    const panel = page.locator('.ecg-review-console');
    const answer = panel.getByRole('combobox');
    await answer.selectOption({ index: 1 });
    const draft = await answer.inputValue();
    const monitor = panel.getByRole('dialog', { name: 'จอทบทวนคลื่น ECG' });
    await monitor.getByRole('button', { name: 'ขยายจอ ECG' }).press('Enter');
    const expanded = page.locator('dialog.ecg-monitor-unit:modal');
    await expanded.waitFor();
    const video = expanded.locator('video.rhythm-review');
    const selector = 'dialog.ecg-monitor-unit:modal video.rhythm-review';
    const waitForPlayback = minTime => page.waitForFunction(({ selector, minTime }) => {
      const node = document.querySelector(selector);
      return node && !node.paused && node.currentTime > minTime;
    }, { selector, minTime });
    const snapshot = () => video.evaluate(node => ({ time: node.currentTime, paused: node.paused }));
    const setReduced = async reduced => {
      if (setting === 'system') {
        await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      } else {
        await page.evaluate(async flag => {
          const { setPreference } = await import('/src/course/preferences.ts');
          setPreference({ reduced: flag });
        }, reduced);
      }
    };
    const holdButton = expanded.getByRole('button', { name: 'เล่นต่อ', exact: true });
    await waitForPlayback(0.6);
    await video.evaluate(node => { node.dataset.originalMonitor = 'yes'; });
    const playing = await snapshot();
    await setReduced(true);
    await holdButton.waitFor({ timeout: 3_000 });
    await page.waitForFunction(selector => document.querySelector(selector)?.paused, selector);
    const held = await snapshot();
    assert.ok(held.paused && held.time >= playing.time && held.time < playing.time + 2, 'hold the currently displayed frame');
    assert.equal(await video.getAttribute('data-original-monitor'), 'yes');

    await setReduced(false);
    // Motion stays stopped without an explicit learner action.
    await page.waitForTimeout(240);
    assert.deepEqual(await snapshot(), held);
    await setReduced(true);
    await holdButton.press('Enter');
    await waitForPlayback(held.time + 0.15);
    await page.evaluate(() => document.documentElement.classList.add('motion-test-layout'));
    await waitForPlayback(held.time + 0.35);

    if (setting === 'course') {
      // Hold while a recovery play request has not settled yet.
      await setReduced(false);
      await video.evaluate(node => {
        const nativePlay = node.play.bind(node);
        const nativePause = node.pause.bind(node);
        let interrupt;
        node.play = () => {
          node.play = nativePlay;
          return new Promise((_, reject) => { interrupt = reject; });
        };
        node.pause = () => {
          nativePause();
          if (!interrupt) return;
          node.pause = nativePause;
          interrupt(new DOMException('Paused by the learner’s motion setting', 'AbortError'));
        };
        node.dispatchEvent(new Event('error'));
      });
      await expanded.getByRole('button', { name: 'ลองเล่นคลื่น ECG อีกครั้ง' }).press('Enter');
      await expanded.getByText('กำลังโหลดคลื่น ECG…', { exact: true }).waitFor();
      await setReduced(true);
      await holdButton.waitFor();
      assert.equal((await snapshot()).paused, true, 'a preference hold during retry is not a media failure');
    }

    await page.keyboard.press('Escape');
    await expanded.waitFor({ state: 'hidden' });
    assert.equal(await answer.inputValue(), draft);
    assert.equal(await page.locator('main').getAttribute('data-attempts'), '0');
    assert.equal(await page.locator('main').getAttribute('data-mistakes'), '0');
    assert.deepEqual(errors, []);
    console.log(`${id} · ${width}px: live ${setting} motion preference holds ECG without losing the frame, zoom, or draft`);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
