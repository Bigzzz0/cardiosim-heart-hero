import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-lesson-clip-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 4292, hmr: false, watch: null } });
const profiles = [
  { width: 390, height: 640, reducedMotion: 'reduce', keyboard: true },
  { width: 844, height: 320, reducedMotion: 'no-preference', keyboard: false },
  { width: 1280, height: 720, reducedMotion: 'no-preference', keyboard: true },
];
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const { width, height, reducedMotion, keyboard } of profiles) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion, hasTouch: !keyboard });
    page.setDefaultTimeout(10000);
    const errors = [];
    const requests = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { activeKey, saveRound, start } = await import('/src/course/session.ts');
      const round = start({ studentId: 'QA-LESSON-CLIP', name: 'นักศึกษาทดสอบ' });
      round.step = 'lessons';
      round.selectedLesson = 3;
      await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
    });
    let allowFirstRetryToFail;
    const pauseFirstRetry = new Promise(resolve => { allowFirstRetryToFail = resolve; });
    await page.route('**/assets/bedside-media/af.mp4*', async route => {
      const attempt = new URL(route.request().url()).searchParams.get('retry');
      requests.push(attempt);
      if (attempt === '1') await pauseFirstRetry;
      if (attempt == null || attempt === '1') await route.abort('connectionfailed');
      else await route.continue();
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    const lesson = page.locator('.lesson-art[data-topic="3"]');
    const selected = lesson.getByRole('button', { name: 'AF', exact: true });
    const retry = lesson.getByRole('button', { name: 'โหลดคลิปอีกครั้ง', exact: true });
    const poster = lesson.getByRole('img', { name: 'Atrial fibrillation', exact: true });
    const player = lesson.locator('video[aria-label="Atrial fibrillation"]');
    const status = lesson.getByRole('status');
    await status.getByText(/เล่นคลิปไม่ได้/).waitFor();
    await poster.waitFor();
    assert.equal(await retry.evaluate(node => node === document.activeElement), false,
      'an initial preload error must not steal focus');
    assert.equal(await selected.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(requests, [null]);
    try {
      if (keyboard) await retry.press('Enter');
      else await retry.tap();
      if (keyboard) assert.equal(await player.evaluate(node => node === document.activeElement), true);
      assert.match(await status.textContent(), /กำลังโหลดคลิปอีกครั้ง/);
    } finally {
      allowFirstRetryToFail();
    }
    await status.getByText(/เล่นคลิปไม่ได้/).waitFor();
    await retry.waitFor();
    if (keyboard) assert.equal(await retry.evaluate(node => node === document.activeElement), true);

    if (keyboard) await retry.press('Enter');
    else await retry.tap();
    await status.getByText(/โหลดคลิปแล้ว/).waitFor({ state: 'attached' });
    assert.equal(await selected.getAttribute('aria-pressed'), 'true', 'retry stays on the selected clip');
    assert.equal(await retry.count(), 0);
    assert.equal(await player.evaluate(node => node.readyState >= 1 && node.paused), true,
      'retried media must be ready without starting automatically');
    if (keyboard) assert.equal(await player.evaluate(node => node === document.activeElement), true);
    assert.ok(await player.evaluate(async node => {
      await node.play();
      const playing = !node.paused;
      node.pause();
      return playing;
    }));
    assert.deepEqual([...new Set(requests)], [null, '1', '2']);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS lesson ECG poster, retry failure/recovery and playable original example at ${width}×${height}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
