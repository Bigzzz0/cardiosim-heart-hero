import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export const checkpointBackupCheck = {
  name: 'Phone • export unsaved bedside progress while storage is full, then retry without another gameplay action',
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
    const fillStorage = () => page.evaluate(() => {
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
    const { key, raw } = await fillStorage();
    const prior = JSON.parse(raw);
    await q(3).tap(); // a new, distinct response recorded after storage filled
    await alert.waitFor();
    const liveAttempts = Number(await room.getAttribute('data-attempts'));
    const liveMistakes = Number(await room.getAttribute('data-mistakes'));
    assert.ok(liveAttempts > prior.score.attempts);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), raw, 'last durable save must stay intact');

    let downloads = 0;
    page.on('download', () => { downloads++; });
    const retry = alert.getByRole('button', { name: 'ลองบันทึกอีกครั้ง' });
    assert.equal(await retry.count(), 1, 'the player can retry saving immediately without another gameplay action');
    const backup = alert.getByRole('button', { name: 'ดาวน์โหลดสำเนา' });
    const assertRecoveryLayout = async () => {
      const [a, sheet] = await Promise.all([alert.boundingBox(), room.locator('.interview-sheet').boundingBox()]);
      assert.ok(a && sheet && (a.y + a.height <= sheet.y || a.x + a.width <= sheet.x),
        'recovery controls must not overlap the interview');
      for (const control of [retry, backup]) {
        const hit = await control.evaluate(el => {
          const r = el.getBoundingClientRect();
          return { label: el.textContent, width: innerWidth, height: innerHeight, top: r.top,
            bottom: r.bottom, buttonHeight: r.height, inFront: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
        });
        assert.ok(hit.buttonHeight >= 44 && hit.top >= 0 && hit.bottom <= hit.height && hit.inFront,
          'recovery action is reachable by touch: ' + JSON.stringify(hit));
      }
    };
    await assertRecoveryLayout();
    await retry.tap();
    await alert.getByText('ยังบันทึกจุดเล่นต่อไม่ได้', { exact: false }).waitFor();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), raw, 'even an explicit retry must preserve the last durable save when full');
    for (const height of [320, 220]) {
      await page.setViewportSize({ width: 568, height });
      await assertRecoveryLayout();
      page.once('dialog', prompt => prompt.dismiss());
      await backup.tap();
      assert.equal(downloads, 0, 'cancelled confirmation creates no backup');
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await assertRecoveryLayout();
    let confirmation;
    page.once('dialog', prompt => { confirmation = prompt.message(); return prompt.accept(); });
    const [file] = await Promise.all([page.waitForEvent('download'), backup.tap()]);
    assert.match(confirmation, /เล่นต่อจากไฟล์นี้ไม่ได้/, 'download is a copy, not an importable save');
    assert.match(confirmation, /ข้อมูลส่วนบุคคล/);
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

    // Restore writes at the actual retry click, not earlier: the automatic
    // five-second save must not be the reason this interaction passes.
    const retryAfterFreeingSpace = async () => {
      await retry.evaluate((button, key) => {
        button.addEventListener('click', () => window.restoreBedsideStorage(), { capture: true, once: true });
        // Sample after React's click handler, before any timer can run.
        document.addEventListener('click', () => { window.savedOnRetry = localStorage.getItem(key); }, { once: true });
      }, key);
      await retry.tap();
      await alert.waitFor({ state: 'hidden' });
      return page.evaluate(() => JSON.parse(window.savedOnRetry));
    };
    const current = await retryAfterFreeingSpace();
    assert.equal(current.attemptId, prior.attemptId);
    assert.equal(current.score.attempts, liveAttempts, 'retry is not a scored interaction');
    assert.equal(current.score.mistakeCount, liveMistakes);
    assert.deepEqual(current.chart.map(e => e.id), draft.checkpoint.chart.map(e => e.id));
    // Repeat after rotating: a second failure must start fresh and must keep
    // the previously recovered attempt until this explicit landscape retry.
    const second = await fillStorage();
    assert.equal(second.key, key);
    await q(2).tap();
    await alert.getByText('บันทึกจุดเล่นต่อไม่ได้ ตรวจพื้นที่ว่าง', { exact: true }).waitFor();
    await page.setViewportSize({ width: 568, height: 320 });
    await assertRecoveryLayout();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), second.raw);
    if (process.env.CARDIOSIM_RETRY_LANDSCAPE_SHOT) await page.screenshot({ path: process.env.CARDIOSIM_RETRY_LANDSCAPE_SHOT, animations: 'disabled' });
    const recovered = await retryAfterFreeingSpace();
    assert.equal(recovered.attemptId, prior.attemptId);
    assert.deepEqual(recovered.chart.map(e => e.id), [...current.chart.map(e => e.id), 'ask-2']);
    assert.equal(recovered.score.attempts, Number(await room.getAttribute('data-attempts')));
    assert.equal(recovered.score.mistakeCount, Number(await room.getAttribute('data-mistakes')));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await page.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).tap();
    await q(3).and(page.locator('[aria-pressed="true"]')).waitFor();
    assert.deepEqual(await Promise.all([1, 2, 3, 4].map(n => q(n).getAttribute('aria-pressed'))), ['true', 'true', 'true', 'false']);
    assert.equal(Number(await room.getAttribute('data-attempts')), recovered.score.attempts);
    assert.equal(Number(await room.getAttribute('data-mistakes')), recovered.score.mistakeCount);
  },
};
