import assert from 'node:assert/strict';

// No stored-round fixture or OS override to reduce: the learner's choice in
// course Settings must reach the separately bundled bedside game document.
export const courseRoomMotionChecks = [{
  name: 'Course → bedside • respect saved reduced motion, then restore animation for the next case',
  options: { viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' },
  async run(page) {
    const button = (name) => page.getByRole('button', { name, exact: true });
    async function setReduced(value) {
      await button('ตั้งค่า').press('Enter');
      const settings = page.getByRole('dialog', { name: 'ตั้งค่าเกม' });
      const checkbox = settings.getByRole('checkbox', { name: 'ลดการเคลื่อนไหว' });
      assert.equal(await checkbox.isChecked(), !value, 'the course should remember the prior selection');
      await checkbox.setChecked(value);
      await settings.getByRole('button', { name: 'เสร็จ' }).click();
      await settings.waitFor({ state: 'hidden' });
    }

    await page.goto('/');
    await button('เริ่มเกม START').press('Enter');
    await page.locator('#entry-student-id').fill('QA-ROOM-MOTION');
    await page.locator('#entry-name').fill('ผู้เรียนทดสอบ');
    await button('เข้าสู่บทเรียน').press('Enter');
    await setReduced(true);
    // Use the regular learner route; no app imports or storage writes to
    // manufacture a handoff. These synthetic answers aren't score expectations.
    for (const [total, choice] of [[10, '.quiz-choice'], [17, '.confidence-scale button']]) {
      for (let number = 1; number <= total; number++) {
        const group = page.getByRole('group', { name: 'ข้อที่ ' + number + ' จาก ' + total, exact: true });
        const answer = group.locator(choice).first();
        await answer.click();
        await answer.and(page.locator('[aria-pressed="true"]')).waitFor();
      }
      await button('ยืนยันและส่ง').click();
      if (total === 10) await button('ไปประเมินความมั่นใจก่อนเรียน').click();
    }
    await button('เข้าสู่การเลือกสถานการณ์ (เลือกเคส)').press('Enter');
    const active = page.locator('main[data-game-paused="false"][data-mission="PATIENT_INFORMATION"]');
    for (const [index, reduced] of [[1, true], [2, false]]) {
      await page.setViewportSize({ width: 1280, height: 800 });
      if (!reduced) {
        await page.goBack(); // Real browser Back, then start the other case.
        await setReduced(false);
      }
      await button('เริ่มเล่นสถานการณ์ที่ ' + index).press('Enter');
      await page.waitForURL(url => url.pathname === '/game.html' && url.searchParams.get('case') === 'case-0' + index);
      await page.locator('#root:not([inert]) .mission-panel .full-primary').press('Enter');
      await active.waitFor();
      const joint = active.locator('.nurse2-stage-host .nurse2-head-idle');
      await joint.waitFor();
      assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), false);
      if (reduced) {
        assert.equal(await joint.evaluate(node => node.getAnimations().length), 0,
          'the bedside nurse must not start her idle motion with the saved course option on');
      } else {
        // The same joint must actually move when enabled. No arbitrary sleep
        // and no dependency on the animation name, duration or exact pose.
        assert.ok(await joint.evaluate(node => node.getAnimations().some(animation => animation.playState === 'running')),
          'the bedside nurse must resume idle motion when the course option is off');
        const pose = await joint.evaluate(node => getComputedStyle(node).transform);
        await page.waitForFunction(initial => {
          const node = document.querySelector('.nurse2-stage-host .nurse2-head-idle');
          return node && getComputedStyle(node).transform !== initial;
        }, pose);
      }
      const tool = active.locator('[data-tool-id="interview"]');
      await tool.press('Enter');
      assert.equal(await tool.getAttribute('aria-pressed'), 'true', 'motion preferences must not freeze interaction');
      // Portrait hides the decorative bedside nurse. Check a learner-visible
      // effect instead: the patient reply is complete immediately in reduced
      // mode, but can still be advanced manually in normal motion mode.
      await page.setViewportSize({ width: 390, height: 844 });
      await active.locator('[data-patient-hotspot=head]').press('Enter');
      const interview = page.getByRole('region', { name: 'ซักประวัติผู้ป่วย' });
      await interview.locator('[data-question=ask-1]').press('Enter');
      const reply = interview.locator('.vn-patient');
      await reply.locator('.interview-speaker').getByText('ตอบข้อ 1', { exact: true }).waitFor();
      if (reduced) assert.equal(await reply.getAttribute('data-talking'), 'false', 'no animated typing with reduced motion');
      const words = reply.locator('.interview-reply');
      if (!reduced) await words.press('Enter'); // reveal the complete response
      assert.equal(await words.locator('.interview-line').innerText(), await words.getAttribute('aria-label'));
      assert.equal(await active.getAttribute('data-mistakes'), '0');
      if (reduced && process.env.CARDIOSIM_ROOM_MOTION_SHOT) {
        await page.screenshot({ path: process.env.CARDIOSIM_ROOM_MOTION_SHOT });
      }
    }
  },
}];
