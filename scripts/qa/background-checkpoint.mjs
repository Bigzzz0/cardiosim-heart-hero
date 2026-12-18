import assert from 'node:assert/strict';

export const backgroundCheckpointCheck = {
  name: 'Phone • backgrounding saves the latest unconfirmed syringe adjustment before the tab is discarded',
  options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' },
  async run(page) {
    const url = '/game.html?case=case-01';
    await page.goto(url);
    await page.locator('#root:not([inert]) .mission-panel .full-primary').tap();
    await page.locator('main[data-mission="PATIENT_INFORMATION"]').waitFor();
    // Prime only the station entry; the draft change and subsequent restore go
    // through the same controls as the player. No production identity/data.
    const [key, entry] = await page.evaluate(() => {
      const key = Object.keys(localStorage).find(k => k.startsWith('cardiosim.phaser.checkpoint.'));
      const saved = JSON.parse(localStorage.getItem(key));
      return [key, JSON.stringify({ ...saved, mission: 'MEDICATION', decisionConfirmed: false,
        activitySteps: ['step_order_check', 'step_label_check', 'step_handwash_prep'],
        activityStepProgress: { step_draw_med: { toolPlaced: true, amount: 1 } } })];
    });
    // A cold document should see only the snapshot supplied before navigation,
    // not any pagehide writes made by the emulated tab during reload.
    await page.addInitScript(slot => {
      const captured = sessionStorage.getItem('qa:frozen-checkpoint');
      if (captured !== null) {
        localStorage.setItem(slot, captured);
        sessionStorage.removeItem('qa:frozen-checkpoint');
      }
    }, key);
    const reopen = async raw => {
      await page.evaluate(value => sessionStorage.setItem('qa:frozen-checkpoint', value), raw);
      await page.reload();
      await page.locator('#root:not([inert]) .saved-round-resume').tap();
    };
    await reopen(entry);
    const grip = page.locator('[data-syringe-plunger]');
    await grip.waitFor();
    assert.equal(await grip.getAttribute('aria-valuenow'), '1');

    // Snapshot synchronously at hidden, before a debounced timer or pagehide.
    // An OS can discard a suspended tab without allowing either one to run.
    await page.evaluate(slot => {
      window.addEventListener('keydown', () => {
        Object.defineProperties(document, {
          hidden: { configurable: true, value: true },
          visibilityState: { configurable: true, value: 'hidden' },
        });
        document.dispatchEvent(new Event('visibilitychange'));
        window.__qaFrozenCheckpoint = localStorage.getItem(slot);
      }, { once: true });
    }, key);
    await grip.press('ArrowRight');
    const raw = await page.evaluate(() => window.__qaFrozenCheckpoint);
    const durable = JSON.parse(raw), before = JSON.parse(entry);
    assert.equal(durable.activityStepProgress.step_draw_med.amount, 1.1, 'latest draft was not saved when hidden');
    assert.equal(durable.attemptId, before.attemptId);
    assert.deepEqual(durable.score, before.score);
    assert.deepEqual(durable.activitySteps, before.activitySteps);
    await reopen(raw);
    assert.equal(await grip.getAttribute('aria-valuenow'), '1.1');
    if (process.env.CARDIOSIM_BACKGROUND_CHECKPOINT_SHOT) {
      await grip.scrollIntoViewIfNeeded();
      await page.screenshot({ path: process.env.CARDIOSIM_BACKGROUND_CHECKPOINT_SHOT, animations: 'disabled' });
    }
  },
};
