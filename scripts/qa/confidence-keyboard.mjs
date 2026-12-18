import assert from 'node:assert/strict';

export const confidenceKeyboardCheck = {
  name: 'Narrow keyboard • distinguish a zero confidence rating from unanswered and edit it without double-counting',
  options: { viewport: { width: 390, height: 844 } },
  async run(page) {
    const button = name => page.getByRole('button', { name, exact: true });
    const group = (n, total) => page.getByRole('group', { name: `ข้อที่ ${n} จาก ${total}`, exact: true });
    await page.goto('/');
    await button('เริ่มเกม START').press('Enter');
    await page.locator('#entry-student-id').fill('QA-CONFIDENCE-KEYS');
    await page.locator('#entry-name').fill('ผู้เรียนทดสอบ');
    await button('เข้าสู่บทเรียน').press('Enter');
    // Take the actual pretest. The result of these synthetic choices is irrelevant.
    for (let n = 1; n <= 10; n++) {
      const choice = group(n, 10).locator('.quiz-choice').first();
      await choice.press('Enter');
      await group(n, 10).locator('[aria-pressed=true]').waitFor();
      await button(n === 10 ? 'ยืนยันและส่ง' : 'ข้อถัดไป').press('Enter');
    }

    const scale = page.getByRole('toolbar', { name: 'ระดับความมั่นใจ 0 ถึง 10' });
    const level = n => scale.getByRole('button', { name: String(n), exact: true });
    const pressed = scale.getByRole('button', { pressed: true });
    const focused = page.locator(':focus');
    const answered = page.getByRole('progressbar', { name: 'จำนวนข้อที่ตอบแล้ว' });
    const count = async n => assert.equal(await answered.getAttribute('value'), String(n));

    await page.getByRole('heading', { name: 'ความมั่นใจก่อนเรียน', exact: true }).waitFor();
    await page.getByRole('button', { name: /^เลือกข้อ · เหลือ/ }).press('Tab');
    await level(0).and(focused).waitFor();
    const top = await level(0).evaluate(el => el.offsetTop);
    await page.keyboard.press('ArrowDown');
    const lowerRow = scale.getByRole('button').and(focused);
    assert.ok(await lowerRow.evaluate(el => el.offsetTop) > top, 'Down moves to a different visual row');
    await page.keyboard.press('End');
    await level(10).and(focused).waitFor();
    assert.equal(await pressed.count(), 0, 'exploring the scale must not silently record confidence');
    await count(0);

    await page.keyboard.press('Home');
    await level(0).and(focused).waitFor();
    await page.keyboard.press('Enter');
    assert.equal(await pressed.getAttribute('aria-label'), '0');
    await count(1);
    await page.keyboard.press('Tab');
    await button('ข้อถัดไป').and(focused).press('Enter');
    await group(2, 17).and(focused).waitFor();
    await page.keyboard.press('Tab');
    await level(0).and(focused).waitFor();
    assert.equal(await pressed.count(), 0, 'the next question is blank, not zero');
    await page.keyboard.press('End');
    await page.keyboard.press('Space');
    assert.equal(await pressed.getAttribute('aria-label'), '10');
    await count(2);

    await button('ย้อนกลับ').press('Enter');
    await group(1, 17).and(focused).waitFor();
    await page.keyboard.press('Tab');
    await level(0).and(focused).waitFor();
    assert.equal(await pressed.getAttribute('aria-label'), '0', 'revisiting retains the explicit zero');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    assert.equal(await pressed.getAttribute('aria-label'), '1');
    await count(2);
    await button('ข้อถัดไป').press('Enter');
    await group(2, 17).waitFor();
    assert.equal(await pressed.getAttribute('aria-label'), '10', 'editing the first rating leaves the second intact');
    await count(2);
  },
};
