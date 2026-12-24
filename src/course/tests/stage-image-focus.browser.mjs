import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 4277, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  const profiles = [
    { width: 390, height: 640, reducedMotion: 'reduce' },
    { width: 844, height: 320, reducedMotion: 'no-preference' },
    { width: 768, height: 1024, reducedMotion: 'no-preference' },
    { width: 1280, height: 720, reducedMotion: 'no-preference' },
  ];
  for (const { width, height, reducedMotion } of profiles) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0]);
    async function seed(step) {
      await page.evaluate(async (step) => {
        const { activeKey, path, saveRound, start } = await import('/src/course/session.ts');
        const round = start({ studentId: 'QA-COURSE-FOCUS', name: 'นักศึกษาทดสอบ' });
        round.step = step;
        round.sent = Object.fromEntries(path.slice(0, path.indexOf(step)).map(key => [key, round.created]));
        if (step === 'report' || step === 'survey') {
          round.telemetry.caseResults['case-01'] = {
            caseId: 'case-01', scoreStatus: 'demo', demoScore: 100, completedAt: round.created,
            findings: [], attempts: 7, mistakes: 0, hints: 0, durationMs: 1000,
          };
        }
        if (step === 'pre') round.cursor = 6;
        if (step === 'survey') {
          const { ALL_SURVEY_ITEMS } = await import('/src/data/surveyData.ts');
          round.cursor = 8;
          round.telemetry.surveyScores = Object.fromEntries(ALL_SURVEY_ITEMS.filter(item => item.id !== 'q9').map(item => [item.id, 3]));
        }
        await saveRound(round);
        sessionStorage.setItem(activeKey, round.id);
      }, step);
      await page.reload();
      await page.locator(`main[data-course="${step}"]`).waitFor();
    }
    async function expectFocus(selector) {
      await page.waitForFunction(selector => document.activeElement.matches(selector), selector);
    }
    async function expectStageFocus(step) {
      const heading = `main[data-course="${step}"] [data-course-heading]`;
      await expectFocus(heading);
      assert.equal(await page.locator(heading).evaluate(node => {
        const rect = node.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= innerHeight;
      }), true, 'focused stage title should be within the viewport');
    }

    if (width === 390) {
      await page.getByRole('button', { name: 'เริ่มเกม START' }).press('Enter');
      await page.locator('#entry-student-id').fill('QA-COURSE-ENTRY');
      await page.locator('#entry-name').fill('นักศึกษาทดสอบ');
      await page.locator('.illustrated-login-submit').press('Enter');
      await expectStageFocus('pre');
    }
    await seed('lessons');
    assert.equal(await page.evaluate(() => document.activeElement.hasAttribute('data-course-heading')), false,
      'restoring a course on initial load should not grab focus');
    await page.getByRole('button', { name: 'เข้าสู่การเลือกสถานการณ์ (เลือกเคส)' }).press('Enter');
    await expectStageFocus('cases');
    await page.keyboard.press('Tab');
    await expectFocus('.case-compare-toggle');
    await page.keyboard.press('Enter');
    await page.getByRole('dialog', { name: 'เทียบสองเคส' }).waitFor();
    await page.keyboard.press('Escape');
    await expectFocus('.case-compare-toggle');

    await seed('report');
    await page.getByRole('button', { name: 'ไปแบบทดสอบหลังเรียน' }).press('Enter');
    await expectStageFocus('post');

    await seed('survey');
    // The optional comment is on the same page, before the only submit button.
    const submit = page.getByRole('button', { name: 'ยืนยันและส่ง' });
    assert.equal(await submit.count(), 0, 'an open question cannot be submitted');
    await page.getByRole('button', { name: 'ไปข้อที่ยังไม่ตอบ' }).press('Enter');
    await expectFocus('[data-form-item="9"] [data-item-heading]');
    await page.locator('[data-form-item="9"] .survey-scale button').nth(2).click();
    await page.getByRole('textbox', { name: 'ข้อเสนอแนะเพิ่มเติม (ถ้ามี)' }).fill('ทดสอบการทบทวน');
    await page.getByRole('button', { name: 'ยืนยันและส่ง' }).press('Enter');
    await expectStageFocus('results');

    await seed('pre');
    const question = page.locator('[data-form-item="7"]');
    const option = question.locator('.quiz-choice').first();
    await option.press('Enter');
    const opener = question.getByRole('button', { name: 'ขยายภาพเพื่อเปรียบเทียบ', exact: true });
    await opener.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'ภาพประกอบคำถาม' });
    const plus = dialog.getByRole('button', { name: 'ขยายภาพ', exact: true });
    const minus = dialog.getByRole('button', { name: 'ย่อภาพ', exact: true });
    const fit = dialog.getByRole('button', { name: 'ปรับให้พอดีจอ' });
    const image = dialog.getByRole('region', { name: 'เลื่อนดูรายละเอียดภาพ' });
    const level = dialog.getByRole('status');
    await plus.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('Enter');
    await level.getByText('ขนาดภาพ 300%').waitFor();
    assert.equal(await plus.isDisabled(), true);
    assert.equal(await image.evaluate(node => node === document.activeElement), true);
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('dialog[open] .compare-window').scrollLeft > 0);

    await minus.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('Enter');
    await level.getByText('ขนาดภาพ 100%').waitFor();
    assert.equal(await minus.isDisabled(), true);
    assert.equal(await fit.evaluate(node => node === document.activeElement), true);
    await plus.press('Enter');
    await fit.press('Enter');
    assert.equal(await image.evaluate(node => node.scrollLeft === 0 && node.scrollTop === 0), true);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await opener.evaluate(node => node === document.activeElement), true);
    assert.equal(await option.getAttribute('aria-pressed'), 'true', 'opening, zooming and closing must not change answers');
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS course stage focus and keyboard image zoom/pan at ${width}×${height} (${reducedMotion})`);
  }
} finally {
  await browser?.close();
  await server.close();
}
