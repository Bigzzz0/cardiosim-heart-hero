import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const cacheDir = await mkdtemp(join(tmpdir(), 'cardio-settings-fallback-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY });
  for (const [width,height] of [[390,844],[568,320],[1280,800]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'no-preference' });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    await page.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, r => r.abort());
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.getByRole('button', { name: 'เริ่มเกม START', exact: true }).click();
    await page.locator('#entry-student-id').fill('QA-SETTINGS');
    await page.locator('#entry-name').fill('ผู้เรียนทดสอบ');
    await page.getByRole('button', { name: 'เข้าสู่บทเรียน', exact: true }).click();
    await page.getByRole('group', { name: 'ข้อที่ 1 จาก 10', exact: true }).waitFor();
    const key = 'cardiosim.preferences.v1';
    await page.evaluate(key => {
      const write = Storage.prototype.setItem;
      write.call(localStorage, key, JSON.stringify({ reduced: false, muted: false, volume: 0.45 }));
      window.qaBlockPrefs = true;
      Storage.prototype.setItem = function (k, v) {
        if (this === localStorage && k === key && window.qaBlockPrefs)
          throw new DOMException('Quota exhausted', 'QuotaExceededError');
        return write.call(this,k,v);
      };
    },key);
    const open = page.getByRole('button', {name:'ตั้งค่า',exact:true});
    const dialog = page.getByRole('dialog',{name:'ตั้งค่าเกม'});
    const reduce = dialog.getByRole('checkbox',{name:'ลดการเคลื่อนไหว'});
    const mute = dialog.getByRole('checkbox',{name:'ปิดเสียง'});
    const volume = dialog.getByRole('slider',{name:'ระดับเสียง'});
    await open.press('Enter');
    await reduce.press('Space');
    assert.equal(await page.locator('html').evaluate(el=>el.classList.contains('course-reduced')),true);
    assert.equal(await reduce.isChecked(),true,'reduced motion switch must agree with the active page after write refusal');
    await mute.press('Space');
    await volume.press('ArrowRight');
    assert.equal(await mute.isChecked(),true);
    assert.equal(await volume.inputValue(),'0.46');
    assert.equal(await reduce.isChecked(),true);
    assert.equal(await page.evaluate(async () => (await import('/src/services/clinicalAudioEngine.ts')).clinicalAudio.getIsMuted()),true);
    assert.equal(await page.locator('html').evaluate(el=>el.classList.contains('course-reduced')),true);
    const note = dialog.getByRole('status');
    assert.match(await note.innerText(),/เฉพาะหน้านี้/);
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)),key),{reduced:false,muted:false,volume:0.45});
    await dialog.getByRole('button',{name:'เสร็จ'}).press('Enter');
    await open.press('Enter');
    assert.equal(await reduce.isChecked(),true);
    assert.equal(await mute.isChecked(),true);
    assert.equal(await volume.inputValue(),'0.46');
    if(width===390 && process.env.CARDIOSIM_SETTINGS_SHOT) await page.screenshot({path:process.env.CARDIOSIM_SETTINGS_SHOT});
    let recoveredLevel = 0.47;
    if (width === 1280) {
      // A second document can still save when this one is blocked. Its newer
      // level must win without reverting our still-local accessibility choices.
      const other = await context.newPage();
      await other.goto(server.resolvedUrls.local[0]);
      await other.evaluate(async () => (await import('/src/course/preferences.ts')).setPreference({ volume: 0.62 }));
      await other.close();
      await dialog.getByRole('button',{name:'เสร็จ'}).press('Enter');
      await open.press('Enter');
      assert.equal(await volume.inputValue(),'0.62');
      assert.equal(await mute.isChecked(),true);
      assert.equal(await reduce.isChecked(),true);
      recoveredLevel = 0.63;
    }
    await reduce.press('Space');
    assert.equal(await reduce.isChecked(),false);
    assert.equal(await page.locator('html').evaluate(el=>el.classList.contains('course-reduced')),false);
    await page.evaluate(()=>{window.qaBlockPrefs=false;});
    await volume.press('ArrowRight');
    assert.equal(await note.innerText(),'');
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)),key),{reduced:false,muted:true,volume:recoveredLevel});
    await page.reload();
    await open.press('Enter');
    assert.equal(await mute.isChecked(),true);
    assert.equal(await volume.inputValue(),String(recoveredLevel));
    assert.equal(await reduce.isChecked(),false);
    assert.deepEqual(errors,[]);
    await context.close();
    console.log(`PASS settings survive unavailable storage for this page, recover and reload at ${width}×${height}`);
  }
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir,{recursive:true,force:true});
}
