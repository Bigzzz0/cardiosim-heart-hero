// The certificate name: asked once per account, never sent, written on the certificate.
// Run: node --import tsx src/backend/name-step.browser.mjs
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startPrototype } from '../../server/backend-demo.mjs';

const dir = await mkdtemp(join(tmpdir(), 'cardiosim-name-'));
let app, browser;
const typed = 'นางสาวพิมพ์ชนก ศิริวัฒนานุกูล';
try {
  app = await startPrototype({ dbPath: join(dir, 'demo.sqlite') });
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined, args: ['--disable-webgl'] });
  const open = async (viewport, setup) => {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce', isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    const sent = [], errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => sent.push(decodeURIComponent(request.url()) + (request.postData() ?? '')));
    await page.route('**/*', route => new URL(route.request().url()).origin === app.origin ? route.continue() : route.abort());
    if (setup) await page.addInitScript(setup);
    await page.goto(app.origin + '/?backend=1');
    return { page, sent, errors, close: () => context.close() };
  };
  const signIn = (page, who) => page.locator(`[data-backend-fixture="${who}"]`).click();
  const step = page => page.locator('[data-name-step]');
  const fits = page => page.evaluate(async () => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const paper = document.querySelector('.certificate-face'), name = paper.querySelector('strong').getBoundingClientRect(), box = paper.getBoundingClientRect();
    return document.documentElement.scrollWidth <= innerWidth && name.height <= box.width * .106 &&
      name.left >= box.left + box.width * .1 && name.right <= box.right - box.width * .1;
  });

  const { page, sent, errors, close } = await open({ width: 390, height: 844 });
  await signIn(page, 'kku');
  await step(page).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'name-step-title');
  const input = page.locator('[data-name-input]'), confirm = page.locator('[data-name-confirm]');
  const written = () => page.locator('.certificate-face strong').textContent();
  await confirm.click();
  await page.getByRole('alert').waitFor();
  assert.equal(await input.evaluate(node => node === document.activeElement), true, 'a refused name returns to the field');
  await input.fill('me@example.invalid');
  await page.getByRole('alert').filter({ hasText: 'ตัวอักษร' }).waitFor();
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1024, 768], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    for (const name of ['อ้อ', typed, 'W'.repeat(80), 'ก้'.repeat(40), 'Dr. Alexandria-Catherine Montgomery-Featherstonehaugh of Khon Kaen University Ho']) {
      await input.fill(name);
      assert.equal(await written(), name);
      assert.ok(await fits(page), `${name} at ${width}×${height}`);
    }
  }
  await input.fill('ก'.repeat(81));
  await confirm.click();
  await page.getByRole('alert').filter({ hasText: 'ยาวเกิน' }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await input.fill(`  ${typed.replace(' ', '   ')} `);
  assert.equal(await written(), typed, 'the certificate shows the tidy name while typing');
  await input.press('Enter');
  await page.locator('.be-profile').filter({ hasText: typed }).waitFor();
  await page.reload();
  await page.locator('.be-profile').filter({ hasText: typed }).waitFor();
  assert.equal(await step(page).count(), 0, 'asked once');

  // A finished round started before the name existed: certificate check, issue, lock.
  await page.evaluate(async () => {
    const { activeKey, path, saveRound, start } = await import('/src/course/session.ts');
    const { currentBackendAccount, ownerOf } = await import('/src/backend/session.ts');
    const { confidenceItems } = await import('/src/data/confidence.ts');
    const { ALL_SURVEY_ITEMS } = await import('/src/data/surveyData.ts');
    const { knowledgeQuestions } = await import('/src/data/knowledgeVersions.ts');
    const round = start({ studentId: ownerOf((await currentBackendAccount()).id), name: 'ผู้เล่น' });
    round.step = 'results';
    round.sent = Object.fromEntries(path.slice(0, -1).map(key => [key, round.created]));
    const all = (items, value) => Object.fromEntries(items.map(item => [item.id, value(item)]));
    Object.assign(round.telemetry, {
      preTestAnswers: all(knowledgeQuestions('pre', round.versions.knowledge), q => q.options[0].key),
      postTestAnswers: all(knowledgeQuestions('post', round.versions.knowledge), q => q.options[0].key),
      confidenceBefore: all(confidenceItems, () => 3), confidenceAfter: all(confidenceItems, () => 5), surveyScores: all(ALL_SURVEY_ITEMS, () => 4),
      caseResults: Object.fromEntries(['case-01', 'case-02'].map(caseId => [caseId, { caseId, scoreStatus: 'demo', demoScore: 90,
        completedAt: round.created, findings: [], attempts: 1, mistakes: 0, hints: 0, durationMs: 1000 }])),
    });
    await saveRound(round);
    sessionStorage.setItem(activeKey, round.id);
  });
  await page.reload();
  await page.locator('.receive-cert').click();
  const dialog = page.getByRole('dialog', { name: 'เกียรติบัตร CardioSim' });
  assert.equal(await dialog.locator('[data-name-input]').inputValue(), typed);
  const corrected = 'พิมพ์ชนก ศิริวัฒนานุกูล';
  await dialog.locator('[data-name-input]').fill(corrected);
  await dialog.locator('[data-name-confirm]').click();
  await dialog.locator('#certificate-canvas strong').filter({ hasText: corrected }).waitFor();
  await dialog.getByRole('button', { name: 'ปิด', exact: true }).click();
  await page.locator('header').getByRole('button').first().click();
  await page.locator('.be-profile').filter({ hasText: corrected }).waitFor();

  // Changing the profile afterwards leaves the issued certificate alone.
  await page.locator('[data-edit-name]').click();
  await page.locator('[data-name-back]').click();
  assert.equal(await page.locator('[data-edit-name]').evaluate(node => node === document.activeElement), true);
  await page.locator('[data-edit-name]').click();
  await input.fill('ชื่อใหม่ หลังออกใบ');
  await confirm.click();
  await page.getByRole('button', { name: 'ดูผลรอบล่าสุด' }).click();
  await page.locator('.receive-cert').click();
  assert.equal(await dialog.locator('#certificate-canvas strong').textContent(), corrected);
  await dialog.getByRole('button', { name: 'ปิด', exact: true }).click();
  await page.locator('header').getByRole('button').first().click();

  // Another account on the same device is asked for its own name.
  await page.locator('[data-backend-logout]').click();
  await signIn(page, 'gmail');
  await step(page).waitFor();
  assert.equal(await input.inputValue(), '');
  assert.ok(!(await page.locator('body').innerText()).includes('ชื่อใหม่'));
  await page.locator('[data-name-later]').click();
  await page.locator('.be-name-missing').waitFor();
  await page.reload();
  await page.locator('.be-name-missing').waitFor();
  assert.equal(await step(page).count(), 0, 'later is remembered too');
  await page.locator('[data-backend-logout]').click();
  await signIn(page, 'kku');
  await page.locator('.be-profile').filter({ hasText: 'ชื่อใหม่ หลังออกใบ' }).waitFor();
  for (const name of [typed, corrected, 'ชื่อใหม่', 'พิมพ์ชนก'])
    assert.ok(!sent.some(request => request.includes(name)), 'the name never leaves the device');
  assert.deepEqual(errors, []);
  await close();
  console.log('PASS account name: once per account, live certificate at every length, correction, issue and lock, nothing sent');

  const guest = await open({ width: 1366, height: 768 });
  await guest.page.locator('[data-backend-local]').click();
  assert.equal(await guest.page.locator('[data-name-input]').evaluate(node => node === document.activeElement), true);
  await guest.page.keyboard.press('Escape');
  assert.equal(await guest.page.locator('[data-backend-local]').evaluate(node => node === document.activeElement), true);
  await guest.page.locator('[data-backend-local]').click();
  await guest.page.keyboard.type('Ann O’Neil');
  await guest.page.keyboard.press('Enter');
  await guest.page.locator('.course-shell').getByText('Ann O’Neil').waitFor();
  assert.ok(!guest.sent.some(request => request.includes('O’Neil')));
  await guest.close();
  console.log('PASS Guest name before the first step, keyboard only');

  const blocked = await open({ width: 390, height: 844 }, () => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('cardiosim.certificateName')) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
  });
  await signIn(blocked.page, 'kku');
  await blocked.page.locator('[data-name-input]').fill(typed);
  await blocked.page.locator('[data-name-confirm]').click();
  await blocked.page.getByRole('status').filter({ hasText: 'เก็บชื่อไว้ไม่ได้' }).waitFor();
  await blocked.page.locator('.be-profile').filter({ hasText: typed }).waitFor();
  assert.deepEqual(blocked.errors, []);
  await blocked.close();
  console.log('PASS blocked storage keeps the name until the page closes and says so');

  // A teacher coming back from the admin page goes straight to the lobby, which still offers the name.
  const teacher = await open({ width: 1280, height: 720 });
  await signIn(teacher.page, 'admin');
  await teacher.page.getByTestId('admin-dashboard').waitFor();
  await teacher.page.getByRole('link', { name: 'กลับหน้าเกม' }).click();
  await teacher.page.locator('.be-name-missing').click();
  assert.equal(await step(teacher.page).getAttribute('data-name-step'), 'edit');
  assert.deepEqual(teacher.errors, []);
  await teacher.close();
  console.log('PASS a teacher is not stopped for a name, and can still give one');
} finally {
  await browser?.close();
  await app?.close();
  await rm(dir, { recursive: true, force: true });
}
