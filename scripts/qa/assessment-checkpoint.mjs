import assert from 'node:assert/strict';

export const assessmentCheckpointCheck = {
  name: 'Tablet • restore a partially filled assessment folder and its timestamped measurement, then submit',
  options: { viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' },
  async run(page) {
    const button = name => page.getByRole('button', { name, exact: true });
    const room = page.locator('main[data-mission="ASSESSMENT"]');
    const submit = button('ส่งผลตรวจ');
    const chart = page.getByRole('dialog', { name: 'แฟ้มผู้ป่วย' });
    const take = async (tool, target, count) => {
      await room.locator('[data-tool-id="' + tool + '"]').tap();
      await room.locator('[data-patient-hotspot="' + target + '"]').tap();
      await room.getByRole('progressbar', { name: 'ผลตรวจที่เก็บแล้ว' })
        .and(page.locator('[aria-valuenow="' + count + '"]')).waitFor();
    };
    const chartReadings = async () => {
      await button('เปิดแฟ้มผู้ป่วย').tap();
      await chart.waitFor();
      const readings = await chart.locator('article[data-section="Vital Signs"]').evaluateAll(cards =>
        cards.map(card => ({
          title: card.querySelector('h3').innerText,
          clock: card.querySelector('.finding-time')?.textContent.match(/\d+:\d{2}/)?.[0],
          measured: card.querySelector('.finding-measure dt')?.textContent,
          rows: [...card.querySelectorAll('.finding-values > div')].map(row => row.textContent),
        })));
      await chart.getByRole('button', { name: 'ปิด Chart' }).tap();
      await chart.waitFor({ state: 'hidden' });
      return readings;
    };
    const assertPartialFolder = async () => {
      const slots = room.getByRole('list', { name: 'ช่องเก็บผลตรวจ' });
      await slots.getByRole('listitem', { name: 'ฟังปอด: เก็บแล้ว', exact: true }).waitFor();
      await slots.getByRole('listitem', { name: 'SpO₂: เก็บแล้ว', exact: true }).waitFor();
      await slots.getByRole('listitem', { name: 'ความดัน: ยังไม่ตรวจ', exact: true }).waitFor();
      await slots.getByRole('listitem', { name: 'กดบุ๋ม: ยังไม่ตรวจ', exact: true }).waitFor();
      assert.equal(await submit.count(), 0, 'cannot submit a partially filled folder');
    };
    // Reach assessment through production controls, not a seeded checkpoint.
    await page.goto('/game.html?case=case-02');
    await page.locator('#root:not([inert]) .mission-panel .full-primary').tap();
    await page.locator('[data-tool-id=interview]').tap();
    await page.locator('[data-patient-hotspot=head]').tap();
    for (const n of [1, 2, 4, 6, 7]) await page.locator('[data-question=ask-' + n + ']').tap();
    await page.locator('[data-interview-finish]').tap();
    await take('spo2', 'finger', 1);
    await take('stethoscope', 'chest', 2);
    await assertPartialFolder();
    const first = await chartReadings();
    assert.equal(first.length, 1);
    assert.equal(first[0].measured, 'SpO₂');
    assert.match(first[0].clock ?? '', /^\d+:\d{2}$/);
    assert.equal(first[0].rows.length, 4);
    const attempts = await room.getAttribute('data-attempts');
    assert.ok(Number(attempts) > 0);
    assert.equal(await room.getAttribute('data-mistakes'), '0');

    // Rotate and reopen the game. Reading the chart must not create a second entry,
    // award an unfinished measurement, or reset an original measurement's time.
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.reload();
    await button('เล่นต่อจากจุดบันทึก').tap();
    await assertPartialFolder();
    assert.deepEqual(await chartReadings(), first);
    assert.equal(await room.getAttribute('data-attempts'), attempts);
    assert.equal(await room.getAttribute('data-mistakes'), '0');

    await take('bp', 'arm', 3);
    const complete = await chartReadings();
    assert.equal(Number(await room.getAttribute('data-attempts')), Number(attempts) + 1);
    assert.equal(complete.length, 2);
    assert.deepEqual(complete.filter(record => record.measured === 'SpO₂'), first);
    assert.equal(complete.filter(record => record.measured === 'BP' && record.rows.length === 4).length, 1);
    if (process.env.CARDIOSIM_ASSESSMENT_CHECKPOINT_SHOT) {
      await page.screenshot({ path: process.env.CARDIOSIM_ASSESSMENT_CHECKPOINT_SHOT, animations: 'disabled' });
    }
    assert.equal(await submit.count(), 0, 'the pitting-edema check is still required');
    await take('palpate', 'leg', 4);
    await submit.tap();
    await page.locator('main[data-mission="DIAGNOSIS"][data-mistakes="0"]').waitFor();
  },
};
