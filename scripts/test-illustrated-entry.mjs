import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

// Set CARDIOSIM_BROWSER_CHANNEL=msedge to use an installed Edge on Windows.
const port = 4188;
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    try { ready = (await fetch(base)).ok; } catch { /* Waiting for Vite. */ }
    if (!ready) await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(ready, 'Vite did not start');
  browser = await chromium.launch({ headless: true, ...(process.env.CARDIOSIM_BROWSER_CHANNEL ? { channel: process.env.CARDIOSIM_BROWSER_CHANNEL } : {}) });
  await mkdir('screenshots/illustrated-entry', { recursive: true });
  for (const viewport of [{ width: 1440, height: 1100 }, { width: 1024, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if ((response.url().includes('/assets/ui/') || response.url().includes('/game/medical-illustration/')) && response.status() >= 400) errors.push(`Missing art: ${response.url()}`);
    });
    const capture = async name => {
      await page.evaluate(async () => { await document.fonts.ready; });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `screenshots/illustrated-entry/${viewport.width}-${name}.png`, fullPage: true });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: horizontal overflow`);
    };
    await page.goto(base);
    await page.locator('.illustrated-cover-art').evaluate(image => image.decode());
    await capture('cover');
    const start = page.getByRole('button', { name: 'เริ่มเกม START', exact: true });
    const startBox = await start.boundingBox();
    assert(startBox.width >= 44 && startBox.height >= 44, 'Start touch target is too small');
    await start.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'เข้าสู่บทเรียน', exact: true }).waitFor();
    await page.getByRole('button', { name: 'เข้าสู่บทเรียน', exact: true }).click();
    assert(await page.locator('#entry-student-id').evaluate(input => !input.validity.valid), 'Empty identity should be rejected');
    await page.locator('#entry-student-id').fill('   ');
    assert(await page.locator('#entry-student-id').evaluate(input => !input.validity.valid), 'Whitespace-only identity should be rejected');
    await page.getByLabel('รหัสนักศึกษา').fill(' 67010001 ');
    await page.getByLabel('ชื่อ–นามสกุล').fill(' ผู้เล่นทดสอบ ');
    await page.getByLabel('สถาบันการศึกษา / ชั้นปี').fill(' คณะพยาบาลศาสตร์ ');
    await capture('login');
    await page.getByRole('button', { name: 'กลับหน้าปก' }).click();
    assert(await page.getByRole('button', { name: 'เริ่มเกม START', exact: true }).evaluate(button => button === document.activeElement), 'Back should return keyboard focus');
    await page.getByRole('button', { name: 'เริ่มเกม START', exact: true }).click();
    assert.equal(await page.getByLabel('รหัสนักศึกษา').inputValue(), ' 67010001 ', 'Back must preserve entered identity');
    await page.getByRole('button', { name: 'เข้าสู่บทเรียน', exact: true }).click();
    await page.getByRole('heading', { name: 'แบบทดสอบก่อนเรียน' }).waitFor();
    for (let question = 0; question < 10; question++) {
      await page.locator(`[data-form-item="${question + 1}"] .quiz-choice`).first().click();
    }
    await page.getByRole('button', {name:'ยืนยันและส่ง'}).click();
    // The starting score has its own moment before the confidence form.
    await page.getByRole('button', { name: 'ไปประเมินความมั่นใจก่อนเรียน' }).click();
    for(let i=0;i<17;i++){
      await page.locator(`[data-form-item="${i + 1}"] .confidence-scale button`).first().click();
    }
    await page.locator('.form-dock .primary-course').click();
    await page.getByRole('heading', { name: 'ใบความรู้ก่อนเริ่มสถานการณ์' }).waitFor();
    assert.equal(await page.locator('video').count(), 0, 'No video should be simulated without media');
    assert.equal(await page.locator('#knowledge-review-progress').getAttribute('value'), '0');
    for (let topic = 1; topic <= 6; topic++) {
      const topicButton = page.locator(`[data-knowledge-topic="${topic}"]`);
      await topicButton.focus();
      await page.keyboard.press('Enter');
      assert.equal(await topicButton.getAttribute('aria-pressed'), 'true');
      const title = await page.locator('#knowledge-sheet-title').textContent();
      assert(title && (await topicButton.textContent()).includes(title), 'Sheet must match selected topic');
      await page.getByRole('button', { name: 'บันทึกว่าอ่านหัวข้อนี้แล้ว', exact: true }).click();
      assert.equal(await page.locator('#knowledge-review-progress').getAttribute('value'), String(topic));
      await capture(`knowledge-${topic}`);
    }
    await page.locator('[data-knowledge-topic="1"]').click();
    await page.getByRole('button', { name: 'ทบทวนหัวข้อนี้แล้ว · กดเพื่อยกเลิก', exact: true }).click();
    assert.equal(await page.locator('#knowledge-review-progress').getAttribute('value'), '5', 'Undo must affect only the selected topic');
    await page.getByRole('button', { name: 'บันทึกว่าอ่านหัวข้อนี้แล้ว', exact: true }).click();
    assert.equal(await page.locator('#knowledge-review-progress').getAttribute('value'), '6');
    assert(await page.getByText('ทบทวนครบทุกหัวข้อแล้ว พร้อมเข้าสู่สถานการณ์', { exact: true }).isVisible());
    await page.getByRole('button', { name: 'เข้าสู่การเลือกสถานการณ์ (เลือกเคส)' }).click();
    await page.getByRole('heading', { name: 'เลือกเคสผู้ป่วย', exact: true }).waitFor();
    await capture('cases');
    for (const caseNumber of [1, 2]) {
      if (caseNumber === 2) await page.goto(`${base}/?stage=SCENARIO_SELECT`);
      await page.getByRole('button', { name: `เริ่มเล่นสถานการณ์ที่ ${caseNumber}`, exact: true }).click();
      await page.waitForURL(`**/game.html?case=case-0${caseNumber}&from=web`);
      await page.locator('canvas').first().waitFor();
      const bridge = await page.evaluate(() => JSON.parse(sessionStorage.getItem('cardiosim.game.return.v1')));
      assert.equal(bridge.student.studentId, '67010001');
      assert.equal(bridge.student.name, 'ผู้เล่นทดสอบ');
      assert.equal(bridge.student.institution, 'คณะพยาบาลศาสตร์');
    }
    assert.deepEqual(errors, [], 'Browser errors');
    await context.close();
    console.log(`PASS ${viewport.width}px: cover → login → pretest → learning hub → both game cases; input validation, focus, profile handoff and layout`);
  }
} finally {
  await browser?.close();
  server.kill();
}
