import assert from 'node:assert/strict';

export const interviewRereadCheck = {
  name: 'Phone • reread patient replies across a checkpoint without counting another attempt',
  options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' },
  async run(page) {
    const room = page.locator('main[data-mission="PATIENT_INFORMATION"]');
    const interview = room.getByRole('region', { name: 'ซักประวัติผู้ป่วย' });
    const question = n => interview.locator('[data-question="ask-' + n + '"]');
    const counters = async () => Promise.all(['data-attempts', 'data-mistakes'].map(async key => {
      const value = await room.getAttribute(key);
      assert.match(value ?? '', /^\d+$/);
      return Number(value);
    }));
    const read = async n => {
      await question(n).tap();
      await interview.locator('[data-question="ask-' + n + '"][aria-current="true"][aria-pressed="true"]').waitFor();
      return interview.getByRole('status').innerText();
    };
    await page.goto('/game.html?case=case-02');
    await page.locator('#root:not([inert]) .mission-panel .full-primary').tap();
    await room.locator('[data-tool-id=interview]').tap();
    await room.locator('[data-patient-hotspot=head]').tap();
    await question(1).waitFor();
    const [baseAttempts, baseMistakes] = await counters();
    const firstReply = await read(1);
    const otherReply = await read(3);
    assert.notEqual(firstReply, otherReply);
    const expected = [baseAttempts + 2, baseMistakes + 1];
    assert.deepEqual(await counters(), expected, 'two different questions count once each');
    assert.equal(await read(1), firstReply);
    assert.deepEqual(await counters(), expected, 'rereading is not another attempt');

    await page.reload();
    await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).tap();
    await question(3).waitFor();
    assert.deepEqual(await counters(), expected, 'resuming retains both counters');
    assert.deepEqual(await Promise.all([1, 2, 3].map(n => question(n).getAttribute('aria-pressed'))),
      ['true', 'false', 'true'], 'only the previously asked questions are marked after resume');
    assert.equal(await read(3), otherReply);
    assert.deepEqual(await counters(), expected, 'rereading an earlier mistake does not count it again');
    await read(2);
    assert.deepEqual(await counters(), [expected[0] + 1, expected[1]], 'a new question still counts');
    const titles = await Promise.all([1, 2, 3].map(n => question(n).locator('span').last().innerText()));
    await page.keyboard.press('f');
    const chart = page.getByRole('dialog', { name: 'แฟ้มผู้ป่วย' });
    await chart.waitFor();
    for (const title of titles) {
      assert.equal(await chart.getByRole('heading', { name: title, exact: true }).count(), 1,
        'each distinct reply has exactly one chart record');
    }
  },
};
