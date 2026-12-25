import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { finishFixture } from './course-results-fixture.mjs';
import { adoptAsGuest, guestHistory, guestOwner, markGuestTab } from './guest-lobby.mjs';

export const personalRecordCheck = {
  name: 'Shared tablet • cancel an export, then download only the selected older round in CSV',
  options: { viewport: { width: 820, height: 1180 }, hasTouch: true, reducedMotion: 'reduce' },
  async run(page) {
    const owner = 'QA-CERT', target = 'ผู้เรียน ทดสอบ';
    const newer = 'QA-ROUND-NEWER', decoyName = 'ผู้ทดสอบ รอบใหม่';
    const other = 'QA-ROUND-OTHER', otherOwner = 'QA-RECORD-B', otherName = 'ผู้ทดสอบ คนที่สอง';
    const chosen = await finishFixture(page, [
      { id: newer, owner, name: decoyName },
      { id: other, owner: otherOwner, name: otherName },
    ]);
    assert.equal(await adoptAsGuest(page, owner), 2);
    // Make the decoy clearly the newest, so the lobby's order is known.
    await page.evaluate(({ chosen, newer }) => new Promise((resolve, reject) => {
      const open = indexedDB.open('cardiosim.course', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('rounds', 'readwrite');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
        for (const [id, updated] of [[chosen, '2026-01-15T03:00:00.000Z'], [newer, '2026-02-15T03:00:00.000Z']]) {
          const read = tx.objectStore('rounds').get(id);
          read.onsuccess = () => tx.objectStore('rounds').put({ ...read.result, updated });
        }
      };
    }), { chosen, newer });
    await markGuestTab(page);
    await page.goto('/?backend=1');
    await page.locator('[data-course="results"]').waitFor();
    await page.getByRole('button', { name: 'กลับหน้าหลัก', exact: true }).tap();
    const candidates = await guestHistory(page);
    await candidates.nth(1).waitFor();
    assert.equal(await candidates.count(), 2, 'another owner is not listed');
    assert.match(await candidates.first().innerText(), /ก\.พ\./, 'the decoy is the newest round');
    assert.match(await candidates.nth(1).innerText(), /ม\.ค\./);
    await candidates.nth(1).getByRole('button', { name: 'เปิดรอบนี้' }).tap();

    const record = page.locator('details').filter({ has: page.getByText('ข้อมูลการเรียน · ดาวน์โหลดสำเนา', { exact: true }) });
    await record.locator('summary').tap();
    const names = [];
    page.on('download', d => names.push(d.suggestedFilename()));
    async function consent(format, allow) {
      const [message] = await Promise.all([
        page.waitForEvent('dialog').then(async dialog => {
          const prompt = { type: dialog.type(), text: dialog.message() };
          if (allow) await dialog.accept();
          else await dialog.dismiss();
          return prompt;
        }),
        record.getByRole('button', { name: 'ดาวน์โหลด ' + format, exact: true }).tap(),
      ]);
      assert.equal(message.type, 'confirm');
      assert.match(message.text, /ข้อเสนอแนะส่วนบุคคล 1 รอบ/);
    }
    assert.equal(await record.getByRole('button', { name: 'ดาวน์โหลด JSON', exact: true }).count(), 0,
      'the participant must not be offered a raw JSON report');
    await consent('CSV', false);
    const [download] = await Promise.all([page.waitForEvent('download'), consent('CSV', true)]);
    const body = await readFile(await download.path(), 'utf8');
    assert.equal(download.suggestedFilename(), 'CardioSim-' + chosen + '.csv');
    for (const absent of [newer, other, otherOwner, decoyName, otherName]) {
      assert.ok(!body.includes(absent), 'CSV must not include a different round or learner');
    }
    const [header, row, ...extra] = body.trimStart().split('\r\n');
    assert.ok(header.startsWith('round_id,student_id,name,'));
    assert.ok(row.startsWith('"' + chosen + '","' + guestOwner + '","' + target + '",'));
    assert.equal(extra.length, 0, 'one header plus exactly one synthetic course record');
    assert.deepEqual(names, ['CardioSim-' + chosen + '.csv'],
      'dismissing the disclosure must not create a file');
  },
};
