import assert from 'node:assert/strict';
import { tsImport } from 'tsx/esm/api';

// Build just the precondition (a synthetic learner who has finished the course).
// Only the runner reads instrument IDs; the browser runs the actual built app.
async function finishFixture(page) {
  const [{ PRETEST_QUESTIONS }, { POSTTEST_QUESTIONS }, { confidenceItems }, { ALL_SURVEY_ITEMS }] =
    await Promise.all(['preTestData', 'postTestData', 'confidence', 'surveyData']
      .map(file => tsImport('../../src/data/' + file + '.ts', import.meta.url)));
  const answers = (items, value) => Object.fromEntries(items.map(item => [item.id, value(item)]));
  const confidence = answers(confidenceItems, () => 5);
  await page.goto('/');
  await page.getByRole('button', { name: 'เริ่มเกม START', exact: true }).click();
  await page.locator('#entry-student-id').fill('QA-CERT');
  await page.locator('#entry-name').fill('ผู้เรียน ทดสอบ');
  await page.getByRole('button', { name: 'เข้าสู่บทเรียน', exact: true }).click();
  await page.getByText('✓ บันทึกแล้ว', { exact: true }).waitFor();
  return page.evaluate(assessment => new Promise((resolve, reject) => {
    const id = sessionStorage.getItem('cardiosim.active.v2');
    const open = indexedDB.open('cardiosim.course', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction('rounds', 'readwrite');
      transaction.onabort = () => { db.close(); reject(transaction.error); };
      transaction.oncomplete = () => { db.close(); resolve(id); };
      const store = transaction.objectStore('rounds');
      const read = store.get(id);
      read.onsuccess = () => {
        const round = read.result;
        const at = round.created;
        round.step = 'results';
        round.sent = Object.fromEntries(['pre', 'before', 'lessons', 'cases', 'report', 'post', 'after', 'survey'].map(step => [step, at]));
        Object.assign(round.telemetry, assessment, { caseResults: { 'case-01': {
          caseId: 'case-01', demoScore: 40, completedAt: at, scoreStatus: 'demo', findings: [],
          attempts: 1, mistakes: 0, hints: 0, durationMs: 1000, clinicalStatus: 'simulation',
        } } });
        store.put(round);
      };
    };
  }), { preTestAnswers: answers(PRETEST_QUESTIONS, q => q.options[0].key),
    postTestAnswers: answers(POSTTEST_QUESTIONS, q => q.options[0].key), confidenceBefore: confidence,
    confidenceAfter: confidence, surveyScores: answers(ALL_SURVEY_ITEMS, () => 4) });
}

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
  name: 'Course certificate • retry missing artwork, print one issuance and regain keyboard focus',
  options: { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' },
  async run(page, files) {
    const id = await finishFixture(page);
    await page.route('**/assets/achievement-*.jpg', route => route.abort(), { times: 1 });
    await page.reload();
    await page.getByRole('button', { name: 'รับเกียรติบัตร', exact: true }).press('Enter');
    const dialog = page.getByRole('dialog', { name: 'เกียรติบัตร CardioSim' });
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
    await finishFixture(page);
    await page.route('**/assets/achievement-*.jpg', route => route.abort(), { times: 1 });
    await page.reload();
    await page.getByRole('button', { name: 'รับเกียรติบัตร', exact: true }).press('Enter');
    const dialog = page.getByRole('dialog', { name: 'เกียรติบัตร CardioSim' });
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
