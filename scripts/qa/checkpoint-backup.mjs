import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export const checkpointBackupCheck = {
  name: 'Phone • export unsaved bedside progress while storage is full, then recover the same attempt',
  options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', acceptDownloads: true },
  async run(page) {
    const room = page.locator('main[data-mission="PATIENT_INFORMATION"]');
    const q = n => room.locator('[data-question="ask-' + n + '"]');
    const alert = page.getByRole('alert').filter({ hasText: 'บันทึกจุดเล่นต่อไม่ได้' });
    await page.goto('/game.html?case=case-02');
    await page.locator('#root:not([inert]) .mission-panel .full-primary').tap();
    await room.locator('[data-tool-id=interview]').tap();
    await room.locator('[data-patient-hotspot=head]').tap();
    await q(1).tap();
    await q(1).and(page.locator('[aria-pressed="true"]')).waitFor();

    // Only refuse writes to the existing case slot, as a device at its quota would.
    // Keep real reads, real downloads, and the rest of the browser storage working.
    const { key, raw } = await page.evaluate(() => {
      const key = Object.keys(localStorage).find(k => k.startsWith('cardiosim.phaser.checkpoint.'));
      if (!key) throw new Error('No saved bedside attempt');
      const raw = localStorage.getItem(key);
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, value) {
        if (this === localStorage && k === key) throw new DOMException('Device storage full', 'QuotaExceededError');
        return write.call(this, k, value);
      };
      window.restoreBedsideStorage = () => { Storage.prototype.setItem = write; };
      return { key, raw };
    });
    const prior = JSON.parse(raw);
    await q(3).tap(); // a new, distinct response recorded after storage filled
    await alert.waitFor();
    const liveAttempts = Number(await room.getAttribute('data-attempts'));
    const liveMistakes = Number(await room.getAttribute('data-mistakes'));
    assert.ok(liveAttempts > prior.score.attempts);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), raw, 'last durable save must stay intact');

    let downloads = 0;
    page.on('download', () => { downloads++; });
    const backup = alert.getByRole('button', { name: 'สำรองข้อมูล' });
    const assertRecoveryLayout = async () => {
      const [a, sheet] = await Promise.all([alert.boundingBox(), room.locator('.interview-sheet').boundingBox()]);
      assert.ok(a && sheet && (a.y + a.height <= sheet.y || a.x + a.width <= sheet.x),
        'recovery controls must not overlap the interview');
      assert.ok(await backup.evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.height >= 44 && r.top >= 0 && r.bottom <= innerHeight &&
          el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), 'backup action is reachable by touch');
    };
    await assertRecoveryLayout();
    for (const height of [320, 220]) {
      await page.setViewportSize({ width: 568, height });
      await assertRecoveryLayout();
      page.once('dialog', prompt => prompt.dismiss());
      await backup.tap();
      assert.equal(downloads, 0, 'cancelled confirmation creates no backup');
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await assertRecoveryLayout();
    page.once('dialog', prompt => prompt.accept());
    const [file] = await Promise.all([page.waitForEvent('download'), backup.tap()]);
    assert.equal(file.suggestedFilename(), 'CardioSim-draft.json');
    const draft = JSON.parse(await readFile(await file.path(), 'utf8'));
    assert.equal(downloads, 1);
    assert.equal(draft.checkpoint.attemptId, prior.attemptId);
    assert.equal(draft.checkpoint.caseId, prior.caseId);
    assert.equal(draft.checkpoint.mission, 'PATIENT_INFORMATION');
    assert.equal(draft.checkpoint.score.attempts, liveAttempts);
    assert.equal(draft.checkpoint.score.mistakeCount, liveMistakes);
    assert.deepEqual(draft.checkpoint.chart.map(e => e.id), [...prior.chart.map(e => e.id), 'ask-3']);
    assert.equal(draft.round, null, 'standalone play has no course identity');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), raw, 'export must not replace the durable save');
    if (process.env.CARDIOSIM_BACKUP_CHECKPOINT_SHOT) await page.screenshot({ path: process.env.CARDIOSIM_BACKUP_CHECKPOINT_SHOT, animations: 'disabled' });

    // Recover space in the same open document. Next ordinary edit persists both
    // the previously unsaved response and the new one without starting over.
    await page.evaluate(() => window.restoreBedsideStorage());
    await q(2).tap();
    await alert.waitFor({ state: 'hidden' });
    const current = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    assert.equal(current.attemptId, prior.attemptId);
    assert.deepEqual(current.chart.map(e => e.id), [...draft.checkpoint.chart.map(e => e.id), 'ask-2']);
    await page.reload();
    await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).tap();
    await q(2).and(page.locator('[aria-pressed="true"]')).waitFor();
    assert.deepEqual(await Promise.all([1, 2, 3, 4].map(n => q(n).getAttribute('aria-pressed'))), ['true', 'true', 'true', 'false']);
    assert.equal(Number(await room.getAttribute('data-attempts')), current.score.attempts);
    assert.equal(Number(await room.getAttribute('data-mistakes')), current.score.mistakeCount);
  },
};
