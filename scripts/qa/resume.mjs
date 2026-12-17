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
