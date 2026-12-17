import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4247, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  const page = await browser.newPage({ viewport: { width: 390, height: 600 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.evaluate(async () => {
    const { activeKey, saveRound, start } = await import('/src/course/session.ts');
    const round = start({ studentId: 'QA-ABC', name: 'ผู้ทดสอบ' });
    round.step = 'lessons';
    round.selectedLesson = 4;
    await saveRound(round);
    sessionStorage.setItem(activeKey, round.id);
  });
  await page.reload();
  const lesson = page.locator('.lesson-art[data-topic="4"]');
  const buttons = lesson.getByRole('group', { name: 'จัดลำดับตัวเลือก' });
  const status = lesson.getByRole('status');
  const [a, b, c] = ['Airway', 'Breathing', 'Circulation'].map(name => buttons.getByRole('button', { name: new RegExp(name) }));
  await status.getByText('เลือกแล้ว 0 จาก 3 ขั้น').waitFor();
  await b.press('Enter');
  assert.match(await status.textContent(), /เลือกแล้ว 1 จาก 3 ขั้น.*ลำดับ 1: B · Breathing/);
  await c.press('Space');
  await a.press('Enter');
  assert.match(await status.textContent(), /ลองเรียงอีกครั้ง/);
  await b.press('Enter');
  assert.equal(await b.getAttribute('aria-pressed'), 'false');
  assert.match(await status.textContent(), /เลือกแล้ว 2 จาก 3 ขั้น.*ลำดับ 1: C · Circulation.*ลำดับ 2: A · Airway/);
  const reset = lesson.getByRole('button', { name: 'เริ่มใหม่' });
  await reset.press('Enter');
  assert.equal(await reset.evaluate(node => node === document.activeElement), true);
  assert.match(await status.textContent(), /เลือกแล้ว 0 จาก 3 ขั้น/);
  for (const choice of [a, b, c]) await choice.press('Enter');
  assert.match(await status.textContent(), /เรียงครบตามลำดับ ABC.*ลำดับ 3: C · Circulation/);
  assert.deepEqual(errors, []);
  console.log('PASS live ABC order, removal, reset, and feedback through the course');
} finally {
  await browser?.close();
  await server.close();
}
