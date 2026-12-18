import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { finishFixture } from './course-results-fixture.mjs';

export const personalRecordCheck = {
  name: 'Shared tablet • cancel an export, then download only the selected older round in JSON and CSV',
  options: { viewport: { width: 820, height: 1180 }, hasTouch: true, reducedMotion: 'reduce' },
  async run(page) {
    const owner = 'QA-CERT', target = 'ผู้เรียน ทดสอบ';
    const newer = 'QA-ROUND-NEWER', decoyName = 'ผู้ทดสอบ รอบใหม่';
    const other = 'QA-ROUND-OTHER', otherOwner = 'QA-RECORD-B', otherName = 'ผู้ทดสอบ คนที่สอง';
    const chosen = await finishFixture(page, [
      { id: newer, owner, name: decoyName },
      { id: other, owner: otherOwner, name: otherName },
    ]);
    await page.reload();
    await page.locator('[data-course="results"]').waitFor();
    await page.getByRole('button', { name: 'กลับหน้าหลัก', exact: true }).tap();
    await page.getByRole('button', { name: 'เล่นต่อ · ประวัติ' }).tap();
    const picker = page.getByRole('dialog', { name: 'แฟ้มของฉัน' });
    await picker.getByRole('textbox', { name: 'รหัสนักศึกษา' }).fill(owner);
    await picker.getByRole('button', { name: 'ค้นหารอบเรียน' }).tap();
    await picker.getByRole('heading', { name: /พบ 2 รอบ/ }).waitFor();
    const candidates = picker.getByRole('button', { name: / · ดูผล/ });
    assert.equal(await candidates.count(), 2);
    assert.match(await candidates.first().innerText(), new RegExp(decoyName), 'do not implicitly export the newest round');
    await picker.getByRole('button', { name: new RegExp(target + ' · ดูผล') }).tap();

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
    await consent('CSV', false);
    for (const format of ['JSON', 'CSV']) {
      const [download] = await Promise.all([page.waitForEvent('download'), consent(format, true)]);
      const body = await readFile(await download.path(), 'utf8');
      assert.equal(download.suggestedFilename(), 'CardioSim-' + chosen + '.' + format.toLowerCase());
      for (const absent of [newer, other, otherOwner, decoyName, otherName]) {
        assert.ok(!body.includes(absent), format + ' must not include a different round or learner');
      }
      if (format === 'JSON') {
        const rows = JSON.parse(body);
        assert.deepEqual(rows.map(r => [r.id, r.owner, r.telemetry.student.name]), [[chosen, owner, target]]);
      } else {
        const [header, row, ...extra] = body.trimStart().split('\r\n');
        assert.ok(header.startsWith('round_id,student_id,name,'));
        assert.ok(row.startsWith('"' + chosen + '","' + owner + '","' + target + '",'));
        assert.equal(extra.length, 0, 'one header plus exactly one synthetic course record');
      }
    }
    assert.deepEqual(names, ['CardioSim-' + chosen + '.json', 'CardioSim-' + chosen + '.csv'],
      'dismissing the disclosure must not create a file');
  },
};
