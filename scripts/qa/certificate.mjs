import assert from 'node:assert/strict';
import { finishFixture } from './course-results-fixture.mjs';

// A certificate needs both cases at 70 or more, so the learner here has just passed each one.
const bothPassed = { 'case-01': 70, 'case-02': 70 };

async function issuedDates(page, id) {
  const state = await page.context().storageState({ indexedDB: true });
  const db = state.origins.find(o => o.origin === new URL(page.url()).origin).indexedDB.find(db => db.name === 'cardiosim.course');
  return db.stores.find(s => s.name === 'rounds').records.find(r => r.value.id === id).value.telemetry.certificateDates;
}

// Hold a single synthetic artwork request until the keyboard state has been checked.
async function holdRetry(page, files) {
  let release;
  const decision = new Promise(resolve => { release = resolve; });
  await page.route('**/assets/achievement-*.jpg?retry=*', async route => {
    if (await decision) await route.fulfill({ path: files.get(new URL(route.request().url()).pathname) });
    else await route.abort();
  }, { times: 1 });
  return release;
}

export const certificateChecks = [{
  name: 'Course certificate • one point short in either case offers that case, not the certificate',
  options: { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' },
  async run(page) {
    await finishFixture(page, [], { 'case-01': 100, 'case-02': 69 });
    await page.reload();
    await page.getByRole('button', { name: 'เล่นซ้ำเคส 2 เพื่อผ่านเกณฑ์เกียรติบัตร' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'รับเกียรติบัตร', exact: true }).count(), 0,
      'a high average does not replace a pass in each case');
  },
}, {
  name: 'Course certificate • retry missing artwork, print one issuance and regain keyboard focus',
  options: { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' },
  async run(page, files) {
    const id = await finishFixture(page, [], bothPassed);
    await page.route('**/assets/achievement-*.jpg', route => route.abort(), { times: 1 });
    await page.reload();
    await page.getByRole('button', { name: 'รับเกียรติบัตร', exact: true }).press('Enter');
    const dialog = page.getByRole('dialog', { name: 'เกียรติบัตร CardioSim' });
    await dialog.locator('[data-name-confirm]').press('Enter');
    const print = dialog.getByRole('button', { name: 'พิมพ์ / บันทึก PDF' });
    await dialog.getByRole('alert').waitFor();
    assert.ok(await print.isDisabled(), 'No printing a blank certificate');
    const issuance = await issuedDates(page, id);
    assert.equal(issuance?.length, 1);
    assert.ok(Number.isFinite(Date.parse(issuance[0])));
    const retry = dialog.getByRole('button', { name: 'โหลดภาพอีกครั้ง' });
    const failRetry = await holdRetry(page, files);
    try {
      await retry.focus();
      await page.keyboard.press('Enter');
      await dialog.getByRole('status').waitFor();
      assert.equal(await dialog.evaluate(node => node.contains(document.activeElement)), true,
        'activating Retry must not drop keyboard focus out of the open certificate');
      assert.equal(await retry.evaluate(node => node === document.activeElement), true);
      assert.ok(await retry.isDisabled(), 'pending retry must not enqueue duplicates');
      await page.keyboard.press('Enter');
      assert.equal(await dialog.locator('#certificate-canvas img').evaluate(node =>
        new URL(node.src).searchParams.get('retry')), '1');
    } finally { failRetry(false); }
    await dialog.getByRole('alert').waitFor();
    assert.equal(await retry.evaluate(node => node === document.activeElement), true,
      'a second failure should allow an immediate keyboard retry');
    assert.ok(await retry.isEnabled());
    if (process.env.CARDIOSIM_CERTIFICATE_RETRY_SHOT) {
      await dialog.screenshot({ path: process.env.CARDIOSIM_CERTIFICATE_RETRY_SHOT, animations: 'disabled' });
    }
    await page.keyboard.press('Enter');
    const card = dialog.locator('#certificate-canvas');
    await card.waitFor();
    assert.ok(await card.locator('img').evaluate(image => image.complete && image.naturalWidth > 0));
    assert.equal(await card.locator('strong').innerText(), 'ผู้เรียน ทดสอบ');
    const date = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });
    assert.equal(await card.locator('span').innerText(), date.format(new Date(issuance[0])));

    // Exercise the print button without accessing a system printer.
    await page.evaluate(() => { window.print = () => { document.documentElement.dataset.qaPrinted = 'yes'; }; });
    assert.equal(await print.evaluate(node => node === document.activeElement), true,
      'successful keyboard retry should focus Print without triggering it');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('html').getAttribute('data-qa-printed'), 'yes');
    await page.emulateMedia({ media: 'print' });
    assert.ok(await card.isVisible());
    assert.ok(!await print.isVisible(), 'Print view excludes dialog buttons');
    assert.ok(!await page.locator('#root').isVisible(), 'Print view excludes course results');
    await page.emulateMedia({ media: 'screen' });
    if (process.env.CARDIOSIM_CERTIFICATE_SHOT) {
      await dialog.screenshot({ path: process.env.CARDIOSIM_CERTIFICATE_SHOT, animations: 'disabled' });
    }
    await page.keyboard.press('Escape');
    const reopen = page.getByRole('button', { name: 'พิมพ์เกียรติบัตรอีกครั้ง', exact: true });
    await page.waitForFunction(opener => document.activeElement === opener, await reopen.elementHandle());
    await page.reload();
    await reopen.press('Enter');
    await card.waitFor();
    assert.deepEqual(await issuedDates(page, id), issuance, 'Retry and reprint cannot reissue or change the saved date');
  },
}, {
  name: 'Course certificate • delayed artwork recovery does not steal the learner’s new focus',
  options: { viewport: { width: 1280, height: 720 } },
  async run(page, files) {
    await finishFixture(page, [], bothPassed);
    await page.route('**/assets/achievement-*.jpg', route => route.abort(), { times: 1 });
    await page.reload();
    await page.getByRole('button', { name: 'รับเกียรติบัตร', exact: true }).press('Enter');
    const dialog = page.getByRole('dialog', { name: 'เกียรติบัตร CardioSim' });
    await dialog.locator('[data-name-confirm]').press('Enter');
    const retry = dialog.getByRole('button', { name: 'โหลดภาพอีกครั้ง' });
    const close = dialog.getByRole('button', { name: 'ปิด', exact: true });
    const recover = await holdRetry(page, files);
    try {
      await retry.press('Enter');
      await dialog.getByRole('status').waitFor();
      await page.keyboard.press('Shift+Tab');
      assert.equal(await close.evaluate(node => node === document.activeElement), true);
    } finally { recover(true); }
    await dialog.locator('#certificate-canvas').waitFor();
    assert.equal(await close.evaluate(node => node === document.activeElement), true);
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'hidden' });
  },
}];
