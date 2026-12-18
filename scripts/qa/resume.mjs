import assert from 'node:assert/strict';

async function saves(page) {
  return page.evaluate(() => Object.fromEntries(
    Object.keys(localStorage)
      .filter(key => key.startsWith('cardiosim.phaser.checkpoint.'))
      .map(key => [key, JSON.parse(localStorage.getItem(key)).mission])
  ));
}

export const resumeChecks = [{
  name: 'Phone • autosave, change case, cancel restart and resume the intended room',
  options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' },
  async run(page) {
    const bedside = page.locator('main[data-mission="PATIENT_INFORMATION"]');
    const open = async id => {
      await page.goto('/game.html?case=' + id);
      await page.locator('#root:not([inert]) .phaser-host canvas').waitFor();
    };
    const resume = page.locator('.saved-round-resume');
    for (const id of ['case-01', 'case-02']) {
      await open(id);
      assert.equal(await resume.count(), 0, 'a different case cannot supply a resume button');
      await page.locator('.mission-panel .full-primary').tap();
      await bedside.waitFor();
    }
    const before = await saves(page);
    assert.deepEqual(Object.values(before), ['PATIENT_INFORMATION', 'PATIENT_INFORMATION']);
    await open('case-01');
    const restart = page.locator('.saved-round-restart');
    await restart.tap();
    const cancel = page.locator('.saved-round-cancel');
    assert.ok(await cancel.evaluate(el => el === document.activeElement), 'default action must be cancel');
    await cancel.tap();
    await cancel.waitFor({ state: 'hidden' });
    assert.deepEqual(await saves(page), before);
    await resume.tap();
    await bedside.waitFor();
    assert.equal(await bedside.getAttribute('data-mistakes'), '0');
    assert.equal(await bedside.getAttribute('data-attempts'), '0');

    await open('case-02');
    await restart.tap();
    await Promise.all([page.waitForEvent('domcontentloaded'), page.locator('.saved-round-confirm').tap()]);
    await page.locator('#root:not([inert]) .mission-panel .full-primary').waitFor();
    assert.equal(await resume.count(), 0, 'reset remains in effect after pagehide');
    const remaining = await saves(page);
    assert.equal(Object.keys(remaining).length, 1);
    await open('case-01');
    await resume.waitFor();
    assert.deepEqual(await saves(page), remaining);
  },
}];

resumeChecks.push({
  name: 'Phone • recover the right offline pretest draft from history after closing its tab',
  options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' },
  async run(page) {
    const context = page.context();
    const id = 'QA-HISTORY-02';
    const question = (tab, n) => tab.getByRole('group', { name: 'ข้อที่ ' + n + ' จาก 10', exact: true });
    const choice = (tab, n, i) => question(tab, n).locator('.quiz-choice').nth(i);
    const saved = tab => tab.getByText('✓ บันทึกแล้ว', { exact: true });
    const next = tab => tab.getByRole('button', { name: 'ข้อถัดไป', exact: true });
    async function start(tab, name) {
      await tab.goto('/');
      await tab.getByRole('button', { name: 'เริ่มเกม START', exact: true }).tap();
      await tab.locator('#entry-student-id').fill(id);
      await tab.locator('#entry-name').fill(name);
      await tab.getByRole('button', { name: 'เข้าสู่บทเรียน', exact: true }).tap();
      await question(tab, 1).waitFor();
    }

    await start(page, 'ผู้ทดสอบ รอบแรก');
    await choice(page, 1, 1).tap();
    await next(page).tap();
    await question(page, 2).waitFor();
    // The lesson is already open. This tests offline edits, not an offline cold launch.
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await choice(page, 2, 2).tap();
    assert.equal(await choice(page, 2, 2).getAttribute('aria-pressed'), 'true');
    await saved(page).waitFor();
    await page.close();
    await context.setOffline(false);

    // Same browser storage, new tab without an opener or an active-round pointer.
    // Make a more recent round for the same ID so selecting the latest by mistake is visible.
    const fresh = await context.newPage();
    const errors = [];
    fresh.on('pageerror', error => errors.push(error.message));
    await start(fresh, 'ผู้ทดสอบ รอบถัดมา');
    await choice(fresh, 1, 3).tap();
    await saved(fresh).waitFor();
    await fresh.getByRole('button', { name: 'กลับหน้าหลัก', exact: true }).tap();
    await fresh.getByRole('button', { name: 'เล่นต่อ · ประวัติ' }).tap();
    await fresh.getByRole('textbox', { name: 'รหัสนักศึกษา' }).fill(id);
    await fresh.getByRole('button', { name: 'ค้นหารอบเรียน' }).tap();
    const dialog = fresh.getByRole('dialog');
    await dialog.getByRole('heading', { name: /พบ 2 รอบ/ }).waitFor();
    assert.match(await dialog.locator('.round-link').first().innerText(), /รอบถัดมา/);
    if (process.env.CARDIOSIM_HISTORY_SHOT) {
      await fresh.evaluate(() => document.fonts.ready.then(() => true));
      await fresh.screenshot({ path: process.env.CARDIOSIM_HISTORY_SHOT, animations: 'disabled' });
    }
    await dialog.getByRole('button', { name: /ผู้ทดสอบ รอบแรก · เล่นต่อ/ }).tap();

    await question(fresh, 2).waitFor();
    const progress = fresh.getByRole('progressbar', { name: 'จำนวนข้อที่ตอบแล้ว' });
    assert.equal(await progress.getAttribute('value'), '2');
    assert.equal(await choice(fresh, 2, 2).getAttribute('aria-pressed'), 'true');
    await fresh.getByRole('button', { name: 'ย้อนกลับ', exact: true }).tap();
    assert.equal(await choice(fresh, 1, 1).getAttribute('aria-pressed'), 'true');
    assert.equal(await choice(fresh, 1, 3).getAttribute('aria-pressed'), 'false');
    await next(fresh).tap();
    await next(fresh).tap();
    await choice(fresh, 3, 0).tap();
    await saved(fresh).waitFor();
    assert.equal(await progress.getAttribute('value'), '3');
    assert.deepEqual(errors, []);
  },
});

resumeChecks.push({
  name: 'Two tabs • a stale bedside tab cannot resurrect a case restarted in the other tab',
  options: { viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' },
  async run(page) {
    const game = '/game.html?case=case-01';
    const start = tab => tab.locator('#root:not([inert]) .mission-panel .full-primary');
    const resume = tab => tab.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก', exact: true });
    const room = tab => tab.locator('main[data-mission="PATIENT_INFORMATION"]');
    const capture = tab => tab.evaluate(() => Object.fromEntries(
      Object.keys(localStorage).filter(k => k.startsWith('cardiosim.phaser.checkpoint.'))
        .map(k => [k, JSON.parse(localStorage.getItem(k))])));
    await page.goto(game);
    await start(page).click();
    await room(page).waitFor();
    const original = Object.values(await capture(page));
    assert.equal(original.length, 1);
    assert.ok(original[0].attemptId);
    const other = await page.context().newPage();
    const errors = [];
    other.on('pageerror', error => errors.push(error.message));
    try {
      await other.goto(game);
      await resume(other).waitFor();
      await other.locator('.saved-round-restart').click();
      await Promise.all([other.waitForEvent('domcontentloaded'), other.locator('.saved-round-confirm').click()]);
      await start(other).waitFor();
      assert.deepEqual(await capture(other), {}, 'the second tab reset the shared case');
      // A real action asks the old game to save. It must surface a conflict
      // rather than silently replacing the player's newer restart.
      await page.getByRole('button', { name: 'ขอคำแนะนำ', exact: true }).click();
      const reload = page.getByRole('button', { name: 'โหลดข้อมูลล่าสุด', exact: true });
      await reload.waitFor();
      assert.deepEqual(await capture(page), {});
      await page.getByRole('button', { name: 'ปิดคำแนะนำ', exact: true }).click();
      let recoveryPrompt;
      page.once('dialog', async dialog => { recoveryPrompt = dialog.message(); await dialog.accept(); });
      await Promise.all([page.waitForEvent('domcontentloaded'), reload.click()]);
      await start(page).waitFor();
      assert.match(recoveryPrompt, /โหลดข้อมูลล่าสุด/);
      assert.equal(await resume(page).count(), 0);
      assert.deepEqual(await capture(page), {}, 'pagehide and reload did not resurrect the old attempt');
      await start(page).click();
      await room(page).waitFor();
      const current = Object.values(await capture(page));
      assert.equal(current.length, 1);
      assert.ok(current[0].attemptId);
      assert.notEqual(current[0].attemptId, original[0].attemptId, 'deliberate Start opens a new attempt');
      assert.equal(await room(page).getAttribute('data-mistakes'), '0');
      assert.equal(await room(page).getAttribute('data-attempts'), '0');
      assert.deepEqual(errors, []);
    } finally {
      await other.close();
    }
  },
});
