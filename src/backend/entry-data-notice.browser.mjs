// Build first, then run against immutable dist with no external network/identity.
import assert from 'node:assert/strict';
import { runBuildChecks } from '../../scripts/qa/browser.mjs';

await runBuildChecks([[390,844],[1280,800]].map(([width,height]) => ({
  name: 'Anonymous backend entry requires Google login and explains data scope before sign-in at ' + width + '×' + height,
  options: { viewport: { width,height }, reducedMotion: 'reduce' },
  async run(page) {
    // A fresh tab probes /session for an existing HttpOnly cookie; fulfill as anonymous.
    await page.route('**/api/cardiosim/v1/session', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: null, expiresAt: null, demo: false, google: true }),
    }));
    await page.goto('/?backend=1');
    await page.locator('.illustrated-cover-start button').click();
    const kku = page.getByRole('button', { name: 'เข้าสู่ระบบด้วย KKU Mail', exact: true });
    const gmail = page.getByRole('button', { name: 'เข้าสู่ระบบด้วย Gmail ส่วนตัว', exact: true });
    await kku.waitFor();
    assert.equal(await page.locator('[data-backend-local]').count(), 0, 'Guest button must not appear');
    const described = el => document.getElementById(el.getAttribute('aria-describedby'))?.textContent;
    for (const button of [kku, gmail]) {
      assert.match(await button.evaluate(described), /ผู้ดูแลที่ได้รับสิทธิ์ดูข้อมูลทั้งสองกลุ่มและดาวน์โหลดรายงาน Excel/);
    }
    const details = page.locator('.backend-data-notice');
    const summary = details.locator('summary');
    assert.equal(await details.evaluate(el => el.open), false);
    await summary.focus();
    await page.keyboard.press('Enter');
    await details.locator('dl:visible').waitFor();
    assert.match(await details.innerText(), /จำนวนครั้งที่ลอง จุดที่ทำผิด และการใช้คำใบ้/);
    assert.match(await details.innerText(), /ไม่ส่งขึ้นระบบบัญชี[\s\S]*ชื่อในโปรไฟล์ รหัสนักศึกษา สถาบัน ชั้นปี ความคิดเห็นแบบข้อความ/);
    assert.match(await details.innerText(), /ชื่อบนใบและวันออกครั้งแรกจะเก็บกับบัญชีและรอบ พร้อมอีเมลบัญชี/);
    assert.match(await details.innerText(), /การออกจากบัญชีไม่ได้ลบเซฟในเครื่อง/);
    assert.equal(await page.getByRole('checkbox').count(), 0, 'Inform the player without a mandatory consent tickbox');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    if (width === 390 && process.env.CARDIOSIM_NOTICE_SHOT) {
      await details.locator('..').screenshot({ path: process.env.CARDIOSIM_NOTICE_SHOT });
    }
    await page.keyboard.press('Space');
    assert.equal(await details.evaluate(el => el.open), false);
    assert.equal(await summary.evaluate(el => el === document.activeElement), true);
  },
})));
