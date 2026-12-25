import assert from 'node:assert/strict';

export const lessonResumeCheck = {
  name: 'Tablet • keep the selected lesson and exact reviewed topics on reload, then continue to case selection',
  options: { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true },
  async run(page) {
    const button = name => page.getByRole('button', { name, exact: true });
    await page.goto('/');
    await button('เริ่มเกม START').tap();
    await page.locator('#entry-student-id').fill('QA-LESSON-CONTINUE');
    await page.locator('#entry-name').fill('ผู้เรียนทดสอบ');
    await button('เข้าสู่บทเรียน').tap();

    // Reach the library through the learner UI. Do not seed a stored course,
    // fake a completion, or depend on the correctness of the synthetic answers.
    for (const [total, choices] of [[10, '.quiz-choice'], [17, '.confidence-scale button']]) {
      for (let n = 1; n <= total; n++) {
        const group = page.getByRole('group', { name: `ข้อที่ ${n} จาก ${total}`, exact: true });
        await group.locator(choices).first().tap();
        await group.locator('[aria-pressed="true"]').waitFor();
      }
      await button('ยืนยันและส่ง').tap();
      if (total === 10) await button('ไปประเมินความมั่นใจก่อนเรียน').tap();
    }

    const library = page.getByRole('region', { name: 'คลังความรู้ประจำวอร์ด' });
    const index = library.getByRole('navigation', { name: 'หัวข้อใบความรู้' });
    const topic = n => index.locator(`[data-knowledge-topic="${n}"]`);
    const mark = button('บันทึกว่าอ่านหัวข้อนี้แล้ว');
    const unmark = button('ทบทวนหัวข้อนี้แล้ว · กดเพื่อยกเลิก');
    const progress = library.getByRole('progressbar');
    const saved = page.getByText('✓ บันทึกแล้ว', { exact: true });
    // Inspect the original labels without leaving the course or marking a lesson read.
    await topic(5).tap();
    const media = library.locator('.lesson-art[data-topic="5"]');
    const opener = media.getByRole('button', { name: 'ดูภาพเต็มจอ' });
    for (const [width, height, label, photo] of [
      [390, 844, 'Lasix', 'lasix'], [568, 320, 'Amiodarone', 'amiodarone'],
      [768, 1024, 'Lasix', 'lasix'], [1280, 800, 'Amiodarone', 'amiodarone'],
    ]) {
      await page.setViewportSize({ width, height });
      const example = media.getByRole('button', { name: label, exact: true });
      await example.tap();
      await opener.press('Enter');
      const viewer = page.getByRole('dialog', { name: 'ภาพบรรจุภัณฑ์ · ' + photo });
      const pane = viewer.getByRole('region');
      const image = pane.getByRole('img');
      await image.evaluate(img => img.decode());
      assert.equal(new URL(await image.getAttribute('src'), page.url()).pathname, '/assets/bedside-media/' + photo + '.jpg');
      const before = await image.boundingBox();
      await viewer.getByRole('button', { name: 'ขยายภาพ' }).press('Enter');
      await viewer.getByRole('button', { name: 'ขยายภาพ' }).press('Enter');
      await pane.and(page.locator(':focus')).waitFor();
      const after = await image.boundingBox();
      // The pan hint can reduce the pane's height after zooming on short screens.
      const fitted = await pane.evaluate(el => {
        const img = el.querySelector('img'), ratio = img.naturalWidth / img.naturalHeight;
        const w = Math.min(el.clientWidth, el.clientHeight * ratio);
        return { width: w, height: w / ratio };
      });
      assert.ok(after.width > before.width && after.height > before.height);
      assert.ok(Math.abs(after.width - 3 * fitted.width) <= 2 && Math.abs(after.height - 3 * fitted.height) <= 2);
      if (width === 390 && process.env.CARDIOSIM_COURSE_PACK_SHOT) {
        await page.screenshot({ path: process.env.CARDIOSIM_COURSE_PACK_SHOT, animations: 'disabled' });
      }
      assert.ok(await pane.evaluate(el => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight));
      await pane.press('Escape');
      await opener.and(page.locator(':focus')).waitFor();
      assert.equal(await example.getAttribute('aria-pressed'), 'true');
      assert.equal(await progress.getAttribute('value'), '0');
    }
    await page.setViewportSize({ width: 768, height: 1024 });
    for (const n of [2, 6]) {
      await topic(n).tap();
      await mark.tap();
    }
    await saved.waitFor();
    assert.equal(await progress.getAttribute('value'), '2');

    // The last sheet is not the first reviewed sheet and the two are not
    // adjacent: restoring just a count or a default chapter cannot pass.
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.reload();
    await unmark.waitFor();
    assert.equal(await topic(6).getAttribute('aria-pressed'), 'true');
    assert.equal(await progress.getAttribute('value'), '2');
    await library.getByRole('button', { name: /เฉพาะบทที่ยังไม่ทบทวน/ }).tap();
    assert.deepEqual(await index.getByRole('button').evaluateAll(nodes =>
      nodes.map(node => node.dataset.knowledgeTopic)), ['1', '3', '4', '5']);

    // Undo the visible sheet even though it is filtered out; it re-enters
    // the index and does not also clear the other completed topic.
    await unmark.tap();
    assert.equal(await progress.getAttribute('value'), '1');
    assert.equal(await topic(2).count(), 0);
    assert.equal(await topic(6).getAttribute('aria-pressed'), 'true');
    await mark.tap();
    await button('ทบทวนต่อ · บทที่ 1').tap();
    assert.equal(await topic(1).getAttribute('aria-pressed'), 'true', 'continue wraps to the first unread topic');
    assert.equal(await progress.getAttribute('value'), '2', 'opening an unread topic must not mark it read');
    if (process.env.CARDIOSIM_LESSON_RESUME_SHOT) {
      await progress.scrollIntoViewIfNeeded();
      await page.screenshot({ path: process.env.CARDIOSIM_LESSON_RESUME_SHOT, animations: 'disabled' });
    }
    await button('เข้าสู่การเลือกสถานการณ์ (เลือกเคส)').tap();
    await button('เริ่มเล่นสถานการณ์ที่ 1').waitFor();
    await button('เริ่มเล่นสถานการณ์ที่ 2').waitFor();
  },
};
