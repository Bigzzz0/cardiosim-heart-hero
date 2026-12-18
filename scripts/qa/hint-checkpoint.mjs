import assert from 'node:assert/strict';

export const hintCheckpointCheck = {
  name: 'A hint costs once in its mission, including across resume; a new mission counts separately',
  options: { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' },
  async run(page) {
    const room = page.locator('main[data-mission="PATIENT_INFORMATION"]');
    const hint = page.getByRole('button', { name: 'ขอคำแนะนำ', exact: true });
    const note = page.getByRole('region', { name: 'คำแนะนำภารกิจ' });
    const score = async () => Number(await page.locator('.hud-score-pill b').innerText());
    await page.goto('/game.html?case=case-01');
    await page.locator('#root:not([inert]) .mission-panel .full-primary').click();
    await room.waitFor();
    const initial = await score();
    await hint.click();
    await note.waitFor();
    const firstText = await note.getByRole('status').innerText();
    const once = await score();
    assert.ok(initial > once, 'the first reveal counts');
    await note.getByRole('button', { name: 'ปิดคำแนะนำ' }).click();
    await hint.click();
    await note.waitFor();
    assert.equal(await score(), once, 'rereading in the same visit does not count');
    await page.reload();
    await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).click();
    await room.waitFor();
    assert.equal(await score(), once, 'resuming alone does not change the score');
    assert.equal(await note.count(), 0, 'restoring a reveal does not reopen its popover');
    await page.keyboard.press('h');
    await note.waitFor();
    assert.equal(await note.getByRole('status').innerText(), firstText);
    assert.equal(await score(), once, 'rereading the same hint after resume must not count again');
    if (process.env.CARDIOSIM_HINT_CHECKPOINT_SHOT) {
      await page.screenshot({ path: process.env.CARDIOSIM_HINT_CHECKPOINT_SHOT, animations: 'disabled' });
    }
    assert.equal(await room.getAttribute('data-attempts'), '0');
    assert.equal(await room.getAttribute('data-mistakes'), '0');
    await page.keyboard.press('Escape');
    await note.waitFor({ state: 'hidden' });
    await room.locator('[data-tool-id=interview]').click();
    await room.locator('[data-patient-hotspot=head]').click();
    for (const index of [1, 3, 5, 6, 7]) await room.locator('[data-question=ask-' + index + ']').click();
    await room.locator('[data-interview-finish]').click();
    await page.locator('main[data-mission=ASSESSMENT]').waitFor();
    const nextBase = await score();
    await hint.click();
    await note.waitFor();
    assert.notEqual(await note.getByRole('status').innerText(), firstText);
    assert.equal(await score(), nextBase - (initial - once), 'a different mission has a new hint');
  },
};
