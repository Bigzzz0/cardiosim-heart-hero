// Exercise the production UI with local, synthetic responses only. No OAuth credentials.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({
  configFile: false, envFile: false, preview: { host: '127.0.0.1', port: 0 },
});
let browser;
try {
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(12_000);
  const entry = origin + '/?backend=1';
  const login = page.getByRole('button', { name: 'เข้าสู่ระบบด้วย Google' });
  const api = '/api/cardiosim/v1';
  let mode = 'static', redirects = 0;
  const checks = [];
  let historyRequests = 0;
  const shots = process.env.CARDIOSIM_LOGIN_SHOTS;
  async function checkLayout(name) {
    for (const [width, height] of [[320, 680], [1280, 800], [390, 844]]) {
      await page.setViewportSize({ width, height });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflow at ' + width);
      for (const tile of await page.locator('.be-summary dl > div').all()) {
        const fits = await tile.evaluate(el => {
          const text = document.createRange();
          text.selectNodeContents(el.querySelector('dd'));
          return el.querySelector('svg').getBoundingClientRect().right < text.getBoundingClientRect().left;
        });
        assert.ok(fits, 'summary icon overlaps score at ' + width);
      }
      if (shots) await page.screenshot({ path: join(shots, name + '-' + width + '.png'), fullPage: true, animations: 'disabled' });
    }
  }
  const player = { id: 'google:example', accountType: 'gmail', email: 'player@example.invalid', role: 'player' };
  await page.context().addCookies([{ name: 'existing', value: 'test', url: origin }]);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === api + '/session') {
      const cookie = await route.request().headerValue('cookie');
      checks.push(cookie);
      if (mode === 'static') return route.fulfill({ contentType: 'text/html', body: '<html></html>' });
      if (mode === 'offline') return route.abort();
      return route.fulfill({ json: { google: mode !== 'disabled', user: cookie ? player : null } });
    }
    if (url.pathname === api + '/auth/google') {
      redirects++;
      const result = mode === 'success' ? 'signedIn=1' : 'authError=' + mode;
      return route.fulfill({ status: 303, headers: { location: entry + '&' + result } });
    }
    if (url.pathname === api + '/progress' && route.request().method() === 'GET') {
      historyRequests++;
      if (historyRequests === 1) return route.fulfill({ status: 503, json: { error: 'unavailable' } });
      return route.fulfill({ json: { rounds: [{
        roundId: 'sample-round', revision: 1, updatedAt: '2026-12-18T05:15:00.000Z',
        data: {
          version: 'final-1', step: 'lessons', cursor: 0, selectedLesson: 4, reviewed: [1, 2, 3],
          sent: ['pre', 'before'], preScore: 0, preAnswers: {}, postAnswers: {},
          confidenceBefore: {}, confidenceAfter: {}, surveyScores: {}, cases: [],
        },
      }] } });
    }
    if (url.pathname.startsWith(api + '/')) return route.fulfill({ json: { rounds: [] } });
    return route.continue();
  });
  await page.goto(entry);
  await login.waitFor();
  await checkLayout('login');
  assert.equal(checks.length, 0);
  for (const [scenario, message] of [
    ['static', 'ยังไม่เปิดให้เข้าสู่ระบบ'], ['disabled', 'ยังไม่เปิดให้เข้าสู่ระบบ'], ['offline', 'ติดต่อระบบบัญชีไม่ได้'],
  ]) {
    mode = scenario;
    const count = checks.length;
    await login.click();
    await page.getByRole('alert').filter({ hasText: message }).waitFor();
    assert.equal(checks.length, count + 1);
    assert.equal(page.url(), entry);
    assert.ok(await page.locator('[data-backend-local]').isEnabled());
  }
  mode = 'cancelled';
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('blocked'); }; });
  await login.click();
  await page.getByRole('alert').filter({ hasText: 'จัดเก็บข้อมูล' }).waitFor();
  assert.equal(redirects, 0);
  await page.reload();
  for (const [scenario, message] of [['cancelled', 'ยกเลิกการเข้าสู่ระบบ'], ['blocked', 'โปรดเลือกบัญชีอื่น']]) {
    mode = scenario;
    await login.click();
    await page.getByRole('status').filter({ hasText: message }).waitFor();
  }
  mode = 'success';
  await login.click();
  // The first sign-in on a device asks for the certificate name before anything else.
  await page.locator('[data-name-step=first]').waitFor();
  await checkLayout('name-step');
  await page.locator('[data-name-confirm]').click();
  await page.getByRole('alert').filter({ hasText: 'พิมพ์ชื่อ–นามสกุล' }).waitFor();
  await page.locator('[data-name-later]').click();
  await page.getByText(player.email, { exact: false }).waitFor();
  assert.equal(redirects, 3);
  assert.equal(checks.at(-1), 'existing=test', 'the callback should verify the session with its cookie');
  assert.ok(checks.slice(0, -1).every(cookie => cookie === null), 'availability checks must omit cookies');
  assert.equal(page.url(), entry);
  await page.getByRole('alert').filter({ hasText: 'เปิดเซฟบนเซิร์ฟเวอร์ไม่ได้' }).waitFor();
  assert.equal(historyRequests, 1);
  assert.ok(await page.locator('[data-backend-start]').isEnabled());
  await checkLayout('new-player');
  await page.locator('[data-backend-restore]').click();
  await page.getByRole('button', { name: 'เปิดรอบนี้' }).waitFor();
  assert.equal(historyRequests, 2);
  await page.getByRole('button', { name: 'ใส่ชื่อบนเกียรติบัตร' }).click();
  await page.getByLabel('ชื่อ–นามสกุล').fill('ผู้ฝึก ทดสอบ');
  await page.getByRole('button', { name: 'บันทึกชื่อ' }).click();
  await page.reload();
  await page.getByText('ผู้ฝึก ทดสอบ', { exact: true }).waitFor();
  assert.equal(historyRequests, 2, 'ordinary reload must not trigger an extra restore');
  await page.context().setOffline(true);
  await page.locator('.be-sync').filter({ hasText: 'ออฟไลน์' }).waitFor();
  await page.context().setOffline(false);
  await page.locator('.be-sync').filter({ hasText: 'ซิงก์แล้ว' }).waitFor();
  const metrics = await page.locator('.be-summary dd').allTextContents();
  assert.equal(await page.locator('.be-route [aria-current=step]').innerText(), 'บทเรียน');
  assert.deepEqual(metrics.map(value => value.replace(/\s/g, '')), ['0/10', '3/6', '0/2', '–']);
  await checkLayout('dashboard');
  await page.getByRole('button', { name: 'เล่นต่อ', exact: true }).click();
  await page.locator('.backend-entry').waitFor({ state: 'detached' });
  console.log('PASS Google entry, mobile and desktop dashboard, zero score, cloud restore and resume');
} finally {
  await browser?.close();
  await server.close();
}
