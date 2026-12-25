// Build first, then run against immutable dist with no external network/identity.
import assert from 'node:assert/strict';
import { runBuildChecks } from '../../scripts/qa/browser.mjs';

await runBuildChecks([[390,844],[1280,800]].map(([width,height]) => ({
  name: 'Anonymous backend entry explains Guest/account and Excel before sign-in at ' + width + '×' + height,
  options: { viewport: { width,height }, reducedMotion: 'reduce' },
  async run(page) {
    await page.goto('/?backend=1');
    const guest = page.getByRole('button', { name: 'เล่นแบบ Guest', exact: true });
    const google = page.getByRole('button', { name: 'เข้าสู่ระบบด้วย Google', exact: true });
    await google.waitFor();
    const described = el => document.getElementById(el.getAttribute('aria-describedby'))?.textContent;
    assert.match(await guest.evaluate(described), /เก็บผลไว้ในเบราว์เซอร์นี้เท่านั้น[\s\S]*ผลเดิมจะไม่ย้ายเข้าบัญชี/);
    assert.match(await google.evaluate(described), /ผู้ดูแลที่ได้รับสิทธิ์ดูข้อมูลทั้งสองกลุ่มและดาวน์โหลดรายงาน Excel/);
    const details = page.locator('.backend-data-notice');
    const summary = details.locator('summary');
    assert.equal(await details.evaluate(el => el.open), false);
    await summary.focus();
    await page.keyboard.press('Enter');
    await details.locator('dl:visible').waitFor();
    assert.match(await details.innerText(), /จำนวนครั้งที่ลอง จุดที่ทำผิด และการใช้คำใบ้/);
    assert.match(await details.innerText(), /ไม่ส่งขึ้นระบบบัญชี[\s\S]*ชื่อ รหัสนักศึกษา สถาบัน ความคิดเห็นแบบข้อความ/);
    assert.match(await details.innerText(), /การออกจากบัญชีไม่ได้ลบเซฟในเครื่อง/);
    assert.equal(await page.getByRole('checkbox').count(), 0, 'Inform the player without a mandatory consent tickbox');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    if (width === 390 && process.env.CARDIOSIM_NOTICE_SHOT) {
      await details.locator('..').screenshot({ path: process.env.CARDIOSIM_NOTICE_SHOT });
    }
    await page.keyboard.press('Space');
    assert.equal(await details.evaluate(el => el.open), false);
    assert.equal(await summary.evaluate(el => el === document.activeElement), true);
    await guest.click();
    await page.getByRole('button', { name: 'ไว้ทีหลัง', exact: true }).click();
    await page.getByRole('group', {name:'ข้อที่ 1 จาก 10', exact: true}).waitFor();
  },
})));
