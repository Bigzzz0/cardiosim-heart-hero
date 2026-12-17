import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false, watch: null, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const { width, height } of [
    { width: 1280, height: 720 },
    { width: 320, height: 640 },
    { width: 667, height: 375 },
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(async () => {
      const { saveRound, start } = await import('/src/course/session.ts');
      const name = 'ผู้เรียนทดสอบ';
      for (let i = 0; i < 5; i++) {
        const round = start({ name, studentId: 'QA-LONG-HISTORY' });
        round.updated = new Date(Date.UTC(2026, 11, i + 1)).toISOString();
        round.step = i % 2 ? 'results' : 'pre';
        await saveRound(round);
      }
    });
    const opener = page.getByRole('button', { name: 'เล่นต่อ · ประวัติ' });
    await opener.click();
    const dialog = page.getByRole('dialog', { name: 'แฟ้มของฉัน' });
    const id = dialog.getByRole('textbox', { name: 'รหัสนักศึกษา' });
    const close = dialog.getByRole('button', { name: 'ปิดแฟ้ม' });
    await id.fill('QA-MISSING');
    await id.press('Enter');
    await dialog.getByRole('status').filter({ hasText: 'ไม่พบรอบเรียน' }).waitFor();
    assert.equal(await id.evaluate(el => el === document.activeElement), true, 'no results keeps focus on the ID');
    if (width === 1280) {
      await dialog.locator('form').evaluate(form => form.addEventListener('submit', () => {
        form.closest('dialog').querySelector('.round-close').focus();
      }, { once: true }));
      await id.fill('QA-LONG-HISTORY');
      await id.press('Enter');
      await dialog.getByRole('heading', { name: 'พบ 5 รอบ · ล่าสุดอยู่บนสุด' }).waitFor();
      assert.equal(await close.evaluate(el => el === document.activeElement), true, 'completion does not steal moved focus');
      await id.fill('QA-');
    }
    await id.fill('QA-LONG-HISTORY');
    await id.press('Enter');
    await dialog.getByText('พบ 5 รอบ · ล่าสุดอยู่บนสุด').waitFor();
    const rows = dialog.locator('.round-link');
    assert.equal(await rows.count(), 5);
    const result = dialog.getByRole('heading', { name: 'พบ 5 รอบ · ล่าสุดอยู่บนสุด' });
    assert.ok(await result.evaluate(el => el === document.activeElement), width + 'px: successful lookup should focus the results');
    // In landscape the form alone can fill the dialog. At least the first result
    // must enter the visible scroll region without another swipe or Tab.
    const geometry = await rows.first().evaluate(card => {
      const picker = card.closest('dialog');
      const top = picker.querySelector('header').getBoundingClientRect().bottom;
      const bottom = picker.getBoundingClientRect().bottom;
      return { cardTop: card.getBoundingClientRect().top, top, bottom };
    });
    assert.ok(geometry.cardTop >= geometry.top && geometry.cardTop + 44 <= geometry.bottom,
      width + 'px: first result must emerge below the sticky heading');
    const layout = await dialog.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const cards = [...el.querySelectorAll('.round-link')].map(card => ({
        overflow: card.scrollWidth - card.clientWidth,
        iconInside: card.querySelector('svg').getBoundingClientRect().left >= card.getBoundingClientRect().left,
      }));
      return { overflow: el.scrollWidth - el.clientWidth, fits: rect.width < innerWidth && rect.height < innerHeight, cards };
    });
    assert.ok(layout.fits, 'the dialog must stay inside the ' + width + 'px viewport');
    assert.ok(layout.overflow <= 1 && layout.cards.every(row => row.overflow <= 1 && row.iconInside),
      width + 'px: long names must stay inside each history card: ' + JSON.stringify(layout));
    const complete = dialog.getByRole('button', { name: 'ดูผล 2', exact: true });
    await complete.press('Enter');
    assert.equal(await rows.count(), 2, 'filter stays usable with long card names');
    await rows.last().focus();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await opener.evaluate(el => el === document.activeElement), true, 'Escape returns focus to history');
    await opener.press('Enter');
    assert.equal(await id.inputValue(), '', 'closing clears private lookup contents');
    assert.equal(await dialog.evaluate(el => el.scrollTop), 0, 'reopen returns to the search fields');
    assert.equal(await rows.count(), 0);
    await id.fill('QA-LONG-HISTORY');
    await id.press('Enter');
    await dialog.getByText('พบ 5 รอบ · ล่าสุดอยู่บนสุด').waitFor();
    if (process.env.CARDIOSIM_ROUND_HISTORY_SCREENSHOT && width === 667)
      await page.screenshot({ path: process.env.CARDIOSIM_ROUND_HISTORY_SCREENSHOT });
    await rows.first().press('Enter');
    await page.locator('main[data-course="pre"]').waitFor();
    await page.getByText('✓ บันทึกแล้ว', { exact: true }).waitFor();
    await page.close();
    console.log('PASS round history fits, filters, returns focus and opens latest saved round:', width + '×' + height);
  }
} finally {
  await browser?.close();
  await server.close();
}
