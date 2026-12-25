// Exercise the production UI with local, synthetic responses only. No OAuth credentials.
import assert from 'node:assert/strict';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
  const login = page.getByRole('button', { name: 'เข้าสู่ระบบด้วย Gmail ส่วนตัว' });
  const kku = page.getByRole('button', { name: 'เข้าสู่ระบบด้วย KKU Mail' });
  const accountChoices = [];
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
      return route.fulfill({ json: { google: mode !== 'disabled', user: cookie && mode === 'success' ? player : null } });
    }
    if (url.pathname === api + '/auth/google') {
      accountChoices.push(url.searchParams.get('account'));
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
  await page.locator('.illustrated-cover-start button').click();
  await login.waitFor();
  await checkLayout('login');
  assert.deepEqual(checks.splice(0), ['existing=test'], 'a fresh tab probes the session once');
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
  await page.locator('.illustrated-cover-start button').click();
  await login.waitFor();
  assert.equal(checks.pop(), 'existing=test', 'reload verifies the browser cookie');
  for (const [scenario, message] of [['cancelled', 'ยกเลิกการเข้าสู่ระบบ'], ['blocked', 'โปรดเลือกบัญชีอื่น'],
    ['kku_required', 'กรุณาเลือกบัญชี KKU Mail'], ['gmail_required', 'กรุณาเลือกบัญชีส่วนตัว']]) {
    mode = scenario;
    await (scenario === 'kku_required' ? kku : login).click();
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
  assert.equal(redirects, 5);
  assert.deepEqual(accountChoices, ['gmail', 'gmail', 'kku', 'gmail', 'gmail']);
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
  await page.getByRole('button', { name: 'บันทึก', exact: true }).click();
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
  await checkBrowserRestart(origin, player);
} finally {
  await browser?.close();
  await server.close();
}

async function checkBrowserRestart(origin, player) {
  // Use a new, temporary browser profile. Only the synthetic HttpOnly cookie
  // survives restart, with no interaction with the developer's Chrome profile.
  const profile = mkdtempDisposableSync(join(tmpdir(), 'cardiosim-login-'));
  const entry = origin + '/?backend=1';
  const fixture = 'cardiosim-test=synthetic';
  let context, valid = true, failLogout = true, owner = player;
  async function openProfile() {
    context = await chromium.launchPersistentContext(profile.path, {
      executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      headless: true,
    });
    context.setDefaultTimeout(8000);
    await context.route('**/*', async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (url.pathname.endsWith('/session')) {
        const active = valid && (await req.headerValue('cookie')) === fixture;
        return route.fulfill({ json: { user: active ? owner : null, google: true } });
      }
      if (url.pathname.endsWith('/auth/google')) {
        owner = { ...player, id: 'google:second', email: 'second@example.invalid' };
        return route.fulfill({ status: 303, headers: { location: entry + '&signedIn=1' } });
      }
      if (url.pathname.endsWith('/auth/logout')) {
        if (failLogout) return route.abort();
        if (await req.headerValue('x-cardiosim-owner') !== owner.id)
          return route.fulfill({ status: 403, json: { error: 'owner_mismatch' } });
        valid = false;
        return route.fulfill({ json: { user: null } });
      }
      return route.fulfill({ json: { rounds: [] } });
    });
  }
  async function enterLobby(tab) {
    const cover = tab.locator('.illustrated-cover-start button');
    await cover.or(tab.locator('.backend-entry')).first().waitFor();
    if (await cover.isVisible()) await cover.click();
    await tab.locator('.backend-entry').waitFor();
    if (await tab.locator('[data-name-step=first]').isVisible()) await tab.locator('[data-name-later]').click();
  }
  async function openTab(signedIn) {
    const tab = await context.newPage();
    await tab.goto(entry);
    await enterLobby(tab);
    await tab.locator(signedIn ? '[data-backend-logout]' : '[data-login=gmail]').waitFor();
    return tab;
  }
  try {
    await openProfile();
    const guest = await openTab(false);
    await guest.locator('[data-backend-local]').click();
    await guest.locator('[data-name-later]').click();
    await guest.locator('.backend-entry').waitFor({ state: 'detached' });
    await context.addCookies([{ name: 'cardiosim-test', value: 'synthetic', url: origin,
      httpOnly: true, sameSite: 'Lax', expires: Math.floor(Date.now() / 1000) + 3600 }]);
    await guest.goto(entry);
    // An explicit Guest tab stays Guest after reload (resuming its Guest round if
    // already committed, or returning to anonymous login — never adopting the cookie).
    await guest.locator('[data-login=gmail], [data-course=pre]').first().waitFor();
    assert.equal(await guest.locator('[data-backend-logout]').count(), 0, 'Guest tab must never adopt sibling cookie');
    if (await guest.locator('[data-course=pre]').isVisible()) {
      await guest.getByRole('button', { name: /หน้าแรก|กลับหน้าหลัก/ }).first().click();
    }
    await enterLobby(guest);
    await guest.locator('[data-login=gmail]').waitFor();
    const active = await openTab(true);
    await active.reload();
    await active.locator('[data-backend-logout]').waitFor();
    await active.close();
    await openTab(true);
    await context.close();
    await openProfile();
    const reopened = await openTab(true);
    await reopened.locator('[data-backend-logout]').click();
    await reopened.locator('[data-backend-retry-logout]').waitFor();
    const sibling = await openTab(false);
    await sibling.locator('[data-login=gmail]').click();
    await sibling.locator('[data-name-later]').click();
    await sibling.getByText('second@example.invalid', { exact: false }).waitFor();
    failLogout = false;
    await reopened.locator('[data-backend-retry-logout]').click();
    await reopened.locator('[data-backend-logout-state="different-account"]').waitFor();
    const latest = await openTab(true);
    await latest.getByText('second@example.invalid', { exact: false }).waitFor();
    // The old lobby stays mounted until logout replaces the document.
    await Promise.all([
      latest.waitForEvent('framenavigated', frame => frame === latest.mainFrame()),
      latest.locator('[data-backend-logout]').click(),
    ]);
    await enterLobby(latest);
    await latest.locator('[data-login=gmail]').waitFor();
    assert.equal(valid, false);
    await openTab(false);
    console.log('PASS Guest isolation, cookie restore on refresh, new tab and browser restart, failed and completed logout');
  } finally {
    await context?.close();
    profile.remove();
  }
}
