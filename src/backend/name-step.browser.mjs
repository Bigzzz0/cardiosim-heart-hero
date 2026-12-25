// The student card: name, institution and year asked once per account, never sent, and the name written on the certificate without asking again.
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
  // Signed-in certificates need a real Google account, so that part answers the account API itself.
  const google = { id: 'google:example', accountType: 'kku', email: 'player@example.invalid', role: 'player' };
  const open = async (viewport, { setup, user } = {}) => {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce', isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const sent = [], errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => sent.push(decodeURIComponent(request.url()) + (request.postData() ?? '')));
    await page.route('**/*', route => new URL(route.request().url()).origin === app.origin ? route.continue() : route.abort());
    if (user) await page.route('**/api/cardiosim/v1/**', route => route.fulfill({ json: route.request().url().includes('/session')
      ? { user, expiresAt: new Date(Date.now() + 36e5).toISOString(), demo: false, google: true } : { rounds: [] } }));
    if (setup) await page.addInitScript(setup);
    await page.goto(app.origin + '/?backend=1');
    await passCover(page);
    return { page, sent, errors, close: () => context.close() };
  };
  // A signed-out visit opens on the cover first.
  const passCover = async page => {
    const cover = page.locator('.illustrated-cover-start button').first();
    await cover.or(page.locator('[data-backend-local], [data-name-step], .be-profile').first()).first().waitFor();
    if (await cover.isVisible()) await cover.click();
  };
  const signIn = async (page, who) => { await passCover(page); await page.locator(`[data-backend-fixture="${who}"]`).click(); };
  const step = page => page.locator('[data-name-step]');
  const card = page => page.evaluate(() => {
    const key = Object.keys(localStorage).find(key => key.startsWith('cardiosim.playerSchool.v1:'));
    return key && JSON.parse(localStorage.getItem(key));
  });
  const fits = page => page.evaluate(async () => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const paper = document.querySelector('.award-dialog .name-paper .certificate-face'), name = paper.querySelector('strong').getBoundingClientRect(), box = paper.getBoundingClientRect();
    return document.documentElement.scrollWidth <= innerWidth && name.height <= box.width * .106 &&
      name.left >= box.left + box.width * .1 && name.right <= box.right - box.width * .1;
  });

  const { page, sent, errors, close } = await open({ width: 390, height: 844 });
  await signIn(page, 'kku');
  await step(page).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'name-step-title');
  const input = page.locator('[data-name-input]'), confirm = page.locator('[data-name-confirm]');
  const school = page.locator('[data-institution-input]'), year = label => page.getByRole('radio', { name: label, exact: true });
  await confirm.click();
  await page.getByRole('alert').waitFor();
  assert.equal(await input.evaluate(node => node === document.activeElement), true, 'a refused name returns to the field');
  await input.fill('me@example.invalid');
  await page.getByRole('alert').filter({ hasText: 'ตัวอักษร' }).waitFor();
  await input.fill('ก'.repeat(81));
  await confirm.click();
  await page.getByRole('alert').filter({ hasText: 'ยาวเกิน' }).waitFor();
  // Every control stays reachable without sideways scrolling, and nothing is cut off inside the board.
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [768, 1024], [1024, 768], [1280, 720], [1366, 640], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    const layout = await page.evaluate(() => {
      const paper = document.querySelector('.cb-paper');
      const outside = [...paper.querySelectorAll('input, button, .cb-years span')].filter(node => {
        const box = node.getBoundingClientRect();
        return box.left < 0 || box.right > innerWidth || box.bottom + scrollY > document.documentElement.scrollHeight;
      }).map(node => node.outerHTML.slice(0, 80));
      return { sideways: document.documentElement.scrollWidth > innerWidth, outside, clipped: paper.scrollWidth > paper.clientWidth };
    });
    assert.deepEqual(layout, { sideways: false, outside: [], clipped: false }, `${width}×${height}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await input.fill(`  ${typed.replace(' ', '   ')} `);
  assert.equal(await page.locator('.cb-owner').textContent(), typed, 'the card shows the tidy name while typing');
  await school.fill(' คณะพยาบาลศาสตร์  มหาวิทยาลัยทดสอบ ');
  await year('ปี 2').click();
  await year('ปี 2').click();
  assert.equal(await page.locator('.cb-years input:checked').count(), 0, 'an optional year can be cleared again');
  await year('ปี 2').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await year('ปี 3').isChecked(), true, 'arrow keys choose a year');
  await input.press('Enter');
  await page.locator('.be-profile').filter({ hasText: typed }).waitFor();
  await page.reload();
  await page.locator('.be-profile').filter({ hasText: typed }).waitFor();
  assert.equal(await step(page).count(), 0, 'asked once');
  assert.deepEqual(await card(page), { institution: 'คณะพยาบาลศาสตร์ มหาวิทยาลัยทดสอบ', year: '3' });
  await page.locator('[data-edit-name]').click();
  assert.equal(await school.inputValue(), 'คณะพยาบาลศาสตร์ มหาวิทยาลัยทดสอบ');
  assert.equal(await year('ปี 3').isChecked(), true);
  await page.locator('[data-name-back]').click();
  assert.equal(await page.locator('[data-edit-name]').evaluate(node => node === document.activeElement), true);
  await page.locator('[data-backend-start]').click();
  await page.locator('.course-shell').getByText(typed).waitFor();
  await page.waitForTimeout(1500);
  await page.locator('header').getByRole('button').first().click();
  await page.locator('.be-profile').waitFor();

  // Another account on the same device is asked for its own name.
  await page.locator('[data-backend-logout]').click();
  await signIn(page, 'gmail');
  await step(page).waitFor();
  assert.equal(await input.inputValue(), '');
  assert.equal(await school.inputValue(), '');
  assert.equal(await page.locator('.cb-years input:checked').count(), 0);
  assert.ok(!(await page.locator('body').innerText()).includes('พิมพ์ชนก'));
  await page.locator('[data-name-later]').click();
  await page.locator('.be-name-missing').waitFor();
  await page.reload();
  await page.locator('.be-name-missing').waitFor();
  assert.equal(await step(page).count(), 0, 'later is remembered too');
  await page.locator('[data-backend-logout]').click();
  await signIn(page, 'kku');
  await page.locator('.be-profile').filter({ hasText: typed }).waitFor();
  assert.ok(sent.some(request => request.includes('/progress')), 'the account did talk to the server');
  for (const personal of [typed, 'พิมพ์ชนก', 'มหาวิทยาลัยทดสอบ', 'ชั้นปีที่'])
    assert.ok(!sent.some(request => request.includes(personal)), 'nothing on the card leaves the device');
  assert.deepEqual(errors, []);
  await close();
  console.log('PASS account card: once per account, name, institution and year kept on this device, nothing sent');

  const finishRound = (page, owner) => page.evaluate(async owner => {
    const { activeKey, path, saveRound, start } = await import('/src/course/session.ts');
    const { currentBackendAccount, ownerOf } = await import('/src/backend/session.ts');
    const { confidenceItems } = await import('/src/data/confidence.ts');
    const { ALL_SURVEY_ITEMS } = await import('/src/data/surveyData.ts');
    const { knowledgeQuestions } = await import('/src/data/knowledgeVersions.ts');
    const round = start({ studentId: owner || ownerOf((await currentBackendAccount()).id), name: 'ผู้เล่น' });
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
  }, owner);
  const inView = button => button.evaluate(node => {
    const box = node.getBoundingClientRect(), sheet = node.closest('dialog').getBoundingClientRect();
    return box.top >= sheet.top && box.bottom <= Math.min(sheet.bottom, innerHeight);
  });
  // A real account, first with the name on its card, then with the question left for later.
  const award = await open({ width: 1280, height: 720 }, { user: google });
  {
    const { page } = award;
    await page.locator('[data-name-input]').fill(typed);
    assert.equal(await page.locator('.cb-award strong').textContent(), typed, 'the certificate on the desk takes the name');
    await page.keyboard.press('Enter');
    await page.locator('.be-profile').filter({ hasText: typed }).waitFor();
    await finishRound(page);
    await page.reload();
    await page.locator('.receive-cert').click();
    const dialog = page.getByRole('dialog', { name: 'เกียรติบัตร CardioSim' });
    const issueButton = dialog.locator('[data-name-confirm]');
    assert.equal(await dialog.locator('[data-name-input]').count(), 0, 'the name is not asked again');
    assert.equal(await dialog.locator('.name-paper strong').textContent(), typed);
    assert.equal(await issueButton.evaluate(node => node === document.activeElement), true);
    const screens = [[390, 844], [1280, 720], [1366, 640]];
    for (const [width, height] of screens) {
      await page.setViewportSize({ width, height });
      assert.ok(await inView(issueButton), `the issue button is in view at ${width}×${height}`);
    }
    // Correcting the spelling is a choice, and the paper follows it at every length.
    await dialog.locator('[data-name-correct]').click();
    const field = dialog.locator('[data-name-input]');
    assert.equal(await field.inputValue(), typed);
    for (const [width, height] of screens) {
      await page.setViewportSize({ width, height });
      assert.ok(await inView(issueButton), `the correction form fits at ${width}×${height}`);
    }
    for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1024, 768], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      for (const name of ['อ้อ', typed, 'W'.repeat(80), 'ก้'.repeat(40), 'Dr. Alexandria-Catherine Montgomery-Featherstonehaugh of Khon Kaen University Ho']) {
        await field.fill(name);
        assert.equal(await dialog.locator('.name-paper strong').textContent(), name);
        assert.ok(await fits(page), `${name} at ${width}×${height}`);
      }
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    const corrected = 'พิมพ์ชนก ศิริวัฒนานุกูล';
    await field.fill(corrected);
    await issueButton.click();
    await dialog.locator('#certificate-canvas strong').filter({ hasText: corrected }).waitFor();
    for (const [width, height] of screens) {
      await page.setViewportSize({ width, height });
      assert.ok(await inView(dialog.locator('#certificate-canvas')), `the whole certificate shows at ${width}×${height}`);
    }
    await dialog.getByRole('button', { name: 'ปิด', exact: true }).click();
    await page.locator('header').getByRole('button').first().click();
    await page.locator('.be-profile').filter({ hasText: corrected }).waitFor();

    // Changing the card afterwards leaves the issued certificate alone.
    await page.locator('[data-edit-name]').click();
    await page.locator('[data-name-input]').fill('ชื่อใหม่ หลังออกใบ');
    await page.locator('[data-name-confirm]').click();
    await page.getByRole('button', { name: 'ดูผลรอบล่าสุด' }).click();
    await page.locator('.receive-cert').click();
    assert.equal(await dialog.locator('#certificate-canvas strong').textContent(), corrected);
    assert.deepEqual(award.errors, []);
    await award.close();
  }
  const skipped = await open({ width: 390, height: 844 }, { user: google });
  {
    const { page } = skipped;
    await page.locator('[data-name-later]').click();
    await page.locator('.be-name-missing').waitFor();
    await finishRound(page);
    await page.reload();
    await page.locator('.receive-cert').click();
    const dialog = page.getByRole('dialog', { name: 'เกียรติบัตร CardioSim' });
    await dialog.locator('[data-name-input]').fill(typed);
    await dialog.locator('[data-name-confirm]').click();
    await dialog.locator('#certificate-canvas strong').filter({ hasText: typed }).waitFor();
    assert.deepEqual(skipped.errors, []);
    await skipped.close();
  }
  console.log('PASS certificate: name comes from the card, correction is optional, everything is in view, issued names lock, and a skipped name is asked here only');

  const guest = await open({ width: 1366, height: 768 });
  await guest.page.locator('[data-backend-local]').click();
  assert.equal(await guest.page.locator('[data-name-input]').evaluate(node => node === document.activeElement), true);
  await guest.page.keyboard.press('Escape');
  assert.equal(await guest.page.locator('[data-backend-local]').evaluate(node => node === document.activeElement), true);
  await guest.page.locator('[data-backend-local]').click();
  await guest.page.keyboard.type('Ann O’Neil');
  assert.equal(await guest.page.locator('.cb-award strong').textContent(), 'Ann O’Neil', 'a guest sees the certificate too');
  await guest.page.keyboard.press('Enter');
  await guest.page.locator('.course-shell').getByText('Ann O’Neil').waitFor();
  // Coming back on this device: the name is shown on the Guest key and not asked again.
  await guest.page.waitForTimeout(1500);
  const home = guest.page.locator('.course-shell header').getByRole('button').first();
  await home.click();
  await passCover(guest.page);
  await guest.page.locator('[data-backend-local]').filter({ hasText: 'Ann O’Neil' }).waitFor();
  await guest.page.locator('[data-guest-rename]').click();
  assert.equal(await guest.page.locator('[data-name-input]').inputValue(), 'Ann O’Neil');
  await guest.page.locator('[data-name-back]').click();
  await guest.page.locator('[data-backend-local]').click();
  await guest.page.locator('.course-shell').getByText('Ann O’Neil').waitFor();
  // A finished Guest round issues a certificate in the Guest's name, without contacting the server.
  await guest.page.waitForTimeout(1500);
  await finishRound(guest.page, 'cardiosim-guest:prototype');
  await guest.page.reload();
  await guest.page.locator('.receive-cert').click();
  const paper = guest.page.getByRole('dialog', { name: 'เกียรติบัตร CardioSim' });
  await paper.locator('[data-name-confirm]').click();
  await paper.locator('#certificate-canvas strong').filter({ hasText: 'Ann O’Neil' }).waitFor();
  assert.ok(!guest.sent.some(request => request.includes('O’Neil') || request.includes('/progress')));
  assert.deepEqual(guest.errors, []);
  await guest.close();
  console.log('PASS Guest card before the first step, keyboard only, not asked again, and a certificate at the end');

  const blocked = await open({ width: 390, height: 844 }, { setup: () => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('cardiosim.certificateName')) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
  } });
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
