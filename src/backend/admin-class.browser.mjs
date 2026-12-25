// The teacher's everyday walk: who is stuck, open them, keep the filter in the address, step to the next learner.
// Run: node --import tsx src/backend/admin-class.browser.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startPrototype } from '../../server/backend-demo.mjs';

const day = 86_400_000;
function seed(store, setTime) {
  const steps = ['pre', 'before', 'lessons', 'cases', 'report', 'post', 'after', 'survey', 'results'];
  // email, step, days since last activity, before, after
  for (const [name, step, days, pre, post] of [['anan', 'results', 5, 4, 8], ['boon', 'lessons', 6, 5], ['chai', 'cases', 9, 3], ['dao', 'cases', 0, 6]]) {
    setTime(new Date(Date.now() - days * day - 60_000));
    const at = steps.indexOf(step), answers = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, 'ก']));
    store.putRound({ id: 'demo:' + name, email: name + '@example.invalid', accountType: 'kku' }, { roundId: 'r-' + name, revision: 0, data: {
      step, version: 'final-1', selectedLesson: 1, cursor: 0, reviewed: [], sent: steps.slice(0, at), preScore: pre, preAnswers: answers,
      postAnswers: post == null ? {} : answers, ...(post != null && { postScore: post }), cases: [] } });
  }
  setTime(new Date());
  store.addEvents({ id: 'demo:ek', email: 'ek@example.invalid', accountType: 'gmail' }, [{ roundId: 'r-ek', eventId: 'e1', attemptId: 'v1', caseId: 'case-01',
    stageId: 'ASSESSMENT', kind: 'wrong_target', reason: 'wrong_target', itemId: 'stethoscope', targetId: 'wrist', atMs: Date.now() - 5000 }]);
}

const app = await startPrototype({ seedAdminPreview: seed });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined });
  for (const [width, height] of [[1440, 900], [820, 1180], [390, 844], [320, 568]]) {
    const label = `${width}×${height}`;
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'th-TH' });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    const errors = [], bodies = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (request.url().endsWith('/admin/players')) bodies.push(request.postDataJSON()); });
    const learners = page.getByTestId('admin-player');
    const shown = async names => {
      await page.waitForFunction(names => JSON.stringify([...document.querySelectorAll('[data-testid=admin-player] strong')]
        .map(node => node.textContent.split('@')[0])) === names, JSON.stringify(names));
    };
    const fits = async what => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what} fits ${label}`);
    await page.goto(app.origin + '/admin-preview');
    await shown(['anan', 'boon', 'chai', 'dao', 'ek']);
    await fits('overview');

    // Where the class stands, in words and with the people it counts.
    const status = page.getByRole('group', { name: 'แยกตามสถานะล่าสุด' });
    assert.deepEqual((await status.getByRole('button').allInnerTexts()).map(text => text.replace(/\s+/g, ' ')),
      ['1 จบรอบแล้ว', '1 กำลังฝึก', '2 ค้างเกิน 3 วัน', '1 ยังไม่ซิงก์ผล'], label);
    assert.equal(await page.locator('.ca-steps li').count(), 8, 'the finished step is not a place to be stuck');

    // One press on the nurse's advice lists the stuck people, longest away first, and the address remembers it.
    await page.getByRole('button', { name: 'ดูรายชื่อ 2 คน' }).click();
    await shown(['chai', 'boon']);
    assert.equal(new URL(page.url()).hash, '#status=idle&sort=activity&dir=asc');
    await page.reload();
    await shown(['chai', 'boon']);
    assert.ok(!page.url().includes('example'), 'no learner is ever written in the address');

    // Open one person, walk to the next, then the browser's own Back returns to the same list.
    await learners.first().click();
    await page.getByRole('heading', { name: 'chai@example.invalid' }).waitFor();
    await page.locator('.ca-path [aria-current=step]', { hasText: 'ฝึกในเกม' }).waitFor();
    await fits('one learner');
    if (width <= 960) {
      assert.equal(await page.getByRole('button', { name: 'ผู้เรียนคนก่อนหน้า' }).isDisabled(), true);
      await page.getByRole('button', { name: 'ผู้เรียนคนถัดไป' }).click();
      await page.getByRole('heading', { name: 'boon@example.invalid' }).waitFor();
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'ca-inspect', 'the new name is read out');
    }
    await page.goBack();
    await shown(['chai', 'boon']);
    assert.equal(await page.locator('.ca-person').count(), 0);
    assert.equal(new URL(page.url()).hash, '#status=idle&sort=activity&dir=asc');

    // The file holds the same people, in the same order.
    const [file] = await Promise.all([page.waitForRequest(request => request.postDataJSON()?.format === 'xlsx'),
      page.getByRole('button', { name: 'ดาวน์โหลดรายชื่อผู้เล่น (.xlsx)' }).click()]);
    assert.deepEqual([file.postDataJSON().status, file.postDataJSON().sort, file.postDataJSON().dir], ['idle', 'activity', 'asc']);

    await page.getByRole('button', { name: 'ดูทุกคน' }).click();
    await shown(['dao', 'ek', 'anan', 'boon', 'chai'].sort((a, b) => ['chai', 'boon', 'anan', 'dao', 'ek'].indexOf(a) - ['chai', 'boon', 'anan', 'dao', 'ek'].indexOf(b)));
    if (width > 960) {
      await page.locator('.ca-head').getByRole('button', { name: /ผู้เรียน/ }).click();
      await shown(['anan', 'boon', 'chai', 'dao', 'ek']);
      assert.equal(new URL(page.url()).hash, '');
    } else await page.getByRole('combobox', { name: 'เรียงรายชื่อ' }).selectOption('post asc');
    await page.waitForLoadState('networkidle');

    // Arrow keys move through the list without leaving it.
    await learners.first().focus();
    await page.keyboard.press('ArrowDown');
    assert.equal(await learners.nth(1).evaluate(node => node === document.activeElement), true, label + ' arrow keys');

    // Hard questions open to the options and say which one is right.
    const question = page.locator('.ca-hard details').first();
    await question.locator('summary').click();
    assert.equal(await question.getByText('คำตอบที่ถูก').count(), 1);
    await fits('hard question');
    assert.ok(bodies.every(body => !('status' in body) || ['idle', 'active', 'finished', 'unsynced'].includes(body.status)));
    assert.deepEqual(errors, [], label);
    await context.close();
  }
  console.log('admin class overview: 4 sizes ok');
} finally {
  await browser?.close();
  await app.close();
}
