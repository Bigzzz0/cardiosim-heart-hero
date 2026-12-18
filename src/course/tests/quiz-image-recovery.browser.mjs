import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardiosim-quiz-image-recovery-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 4398, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const [width, height, step, cursor] of [
    [390, 844, 'pre', 5], [568, 320, 'pre', 6], [768, 1024, 'post', 5], [1280, 720, 'post', 6],
  ]) {
    const touch = width < 800;
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    const field = step === 'pre' ? 'preTestAnswers' : 'postTestAnswers';
    const seed = await page.evaluate(async ({ step, cursor, field }) => {
      const { activeKey, saveRound, start, path } = await import('/src/course/session.ts');
      const round = start({ studentId: 'QA-IMAGE-RECOVERY', name: 'ผู้ทดสอบ' });
      round.step = step;
      round.cursor = cursor;
      round.sent = Object.fromEntries(path.slice(0, path.indexOf(step)).map(key => [key, round.created]));
      round.telemetry[field] = { [cursor + 1]: 'ข' };
      await saveRound(round);
      sessionStorage.setItem(activeKey, round.id);
      return round.id;
    }, { step, cursor, field });
    const requests = [];
    await page.route('**/assets/exam/*.jpg*', async route => {
      const url = new URL(route.request().url());
      const file = url.pathname.split('/').pop();
      const attempt = Number(url.searchParams.get('retry') ?? 0);
      requests.push({ file, attempt });
      if (['rId8.jpg', 'rId9.jpg'].includes(file) && attempt < 2 || file === 'rId12.jpg' && !attempt) {
        return route.abort('connectionfailed');
      }
      await route.continue();
    });
    await page.reload();
    const card = page.locator('.page-turn');
    const selected = card.locator('.quiz-choice[aria-pressed=true]');
    const name = 'ลองโหลดภาพที่ขาดอีกครั้ง';
    const action = button => touch ? button.tap() : button.press('Enter');
    await card.getByRole('button', { name }).waitFor();
    const words = await card.locator(':scope > .quiz-image-recovery').innerText();
    assert.match(words, cursor === 5 ? /คลื่นไฟฟ้าหัวใจ/ : /ภาพ ง/);
    assert.equal(await selected.locator('b').innerText(), 'ข');
    const modal = page.getByRole('dialog', { name: 'ภาพประกอบคำถาม' });
    const opener = cursor === 5 ? card.locator('.quiz-trace') : card.getByRole('button', { name: 'ขยายภาพเพื่อเปรียบเทียบ' });
    // Exercise both surfaces. Repeated failures are retryable from the
    // enlarged view, with successful sibling illustrations untouched.
    await action(card.getByRole('button', { name }));
    await card.getByRole('button', { name }).waitFor();
    if (cursor === 6) assert.doesNotMatch(await card.locator(':scope > .quiz-image-recovery').innerText(), /ภาพ ง/);
    await action(opener);
    await modal.waitFor();
    await action(modal.getByRole('button', { name }));
    await modal.getByRole('status').filter({ hasText: 'โหลดภาพครบแล้ว' }).waitFor();
    assert.equal(await modal.getByRole('button', { name }).count(), 0);
    assert.equal(await modal.getByRole('status').filter({ hasText: 'โหลดภาพครบแล้ว' }).evaluate(node => node === document.activeElement), true);
    await modal.locator('img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    await modal.getByRole('button', { name: 'ปิดภาพ' }).click();
    await opener.waitFor();
    await card.locator('.quiz-choice img, .quiz-trace img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    assert.ok(requests.some(item => item.attempt === 2), 'the failed resource is requested again after a repeated failure');
    assert.deepEqual([...new Set(requests.filter(item => item.attempt === 2).map(item => item.file))],
      [cursor === 5 ? 'rId8.jpg' : 'rId9.jpg'], 'only the outstanding image should be retried');
    assert.ok(requests.every(item => item.attempt === 0 || ['rId8.jpg', 'rId9.jpg', 'rId12.jpg'].includes(item.file)));
    assert.equal(await selected.locator('b').innerText(), 'ข');
    const stored = await page.evaluate(async ({ id, field }) => {
      const { loadRound } = await import('/src/course/session.ts');
      const r = await loadRound(id);
      return [r.cursor, r.telemetry[field]];
    }, { id: seed, field });
    assert.deepEqual(stored, [cursor, { [cursor + 1]: 'ข' }]);
    if (cursor === 6) {
      await action(page.getByRole('button', { name: 'ข้อถัดไป' }));
      await page.getByRole('group', { name: /^ข้อที่ 8 จาก/ }).waitFor();
      assert.equal(await page.getByText('โหลดภาพครบแล้ว').count(), 0);
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS ${step} item ${cursor + 1}: recover images without touching answers, ${width}×${height}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
