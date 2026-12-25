// End-to-end test against a fresh, loopback-only demo. Never point it at a live database.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium } from 'playwright';
import { startPrototype } from '../server/backend-demo.mjs';
import { requireCleanFixtureConfig, useBuiltClient, verifyDownloadedReports } from './qa/check-backend-release-xlsx.mjs';

const releaseXlsx = process.argv.length === 3 && process.argv[2] === '--release-xlsx';
const transfer = process.argv.length === 3 && process.argv[2] === '--transfer';
if (process.argv.length !== 2 && !releaseXlsx && !transfer) throw new Error('Expected --release-xlsx or --transfer');

if (releaseXlsx) requireCleanFixtureConfig();

const api = '/api/cardiosim/v1';
const captures = process.env.CARDIOSIM_BACKEND_SHOTS;
const desktop = { width: 1440, height: 1000 };
const mobile = { width: 390, height: 844 };
const errors = [];

async function capture(page, name) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  await page.evaluate(async () => { await document.fonts.ready; });
  await page.screenshot({ path: join(captures, name + '.png') });
}

async function actor(browser, origin, viewport = desktop, existing) {
  const context = existing ?? await browser.newContext({
    viewport, isMobile: viewport === mobile, hasTouch: viewport === mobile,
    reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  // Synthetic data and local resources only, including while testing the OAuth-off screen.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (route.request().method() !== 'GET') errors.push('Off-origin write from the prototype');
    return route.abort();
  });
  const writes = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (!['HEAD', 'GET', 'OPTIONS'].includes(request.method())) writes.push(path);
  });
  await page.addInitScript(() => {
    window.__observedMoves = [];
    window.addEventListener('cardiosim:telemetry', event => window.__observedMoves.push(event.detail));
  });
  await page.goto(origin + '/?backend=1', { waitUntil: 'domcontentloaded' });
  const cover = page.locator('.illustrated-cover-start button');
  await cover.or(page.locator('.backend-entry')).first().waitFor();
  if (await cover.isVisible()) await cover.click();
  return { page, writes, context };
}

async function call(page, path, owner, data) {
  return page.evaluate(async ({ url, owner, data }) => {
    const headers = {};
    if (owner) headers['X-Cardiosim-Owner'] = owner;
    if (data) headers['Content-Type'] = 'application/json';
    const result = await fetch(url, { method: data ? 'POST' : 'GET', headers, body: JSON.stringify(data) });
    return { status: result.status, body: await result.json() };
  }, { url: api + path, owner, data });
}

async function eventually(check, message) {
  const end = Date.now() + 15_000;
  do {
    const value = await check();
    if (value) return value;
    await pause(125);
  } while (Date.now() < end);
  assert.fail(message);
}

async function submitQuiz(page, choiceIndex) {
  await page.getByRole('heading', { name: 'แบบทดสอบก่อนเรียน' }).waitFor();
  for (let id = 1; id <= 10; id++) await page.locator(`[data-form-item="${id}"] .quiz-choice`).nth(choiceIndex).click();
  await page.locator('.form-dock .primary-course').click();
  // The saved score stays on screen until the player continues.
  await page.locator('.pre-test-result .primary-course').click();
  await page.locator('.confidence-scale').first().waitFor();
}

// Every form shows all its items on one page.
async function answerGroupedForm(root, total, option, beforeSubmit) {
  for (let id = 1; id <= total; id++) {
    const choice = root.locator('[data-form-item="' + id + '"] [role=toolbar] button').nth(option(id));
    await choice.click();
    await eventually(async () => await choice.getAttribute('aria-pressed') === 'true', 'Answer not selected: ' + id);
  }
  await beforeSubmit?.();
  await root.locator('.form-dock .primary-course').click();
}

async function enterCase(page, caseNumber = 1) {
  await answerGroupedForm(page, 17, () => 0);
  for (let i = 1; i <= 6; i++) {
    await page.locator('[data-knowledge-topic="' + i + '"]').click();
    await page.getByRole('button', { name: 'บันทึกว่าอ่านหัวข้อนี้แล้ว', exact: true }).click();
  }
  await page.getByRole('button', { name: 'เข้าสู่การเลือกสถานการณ์ (เลือกเคส)' }).click();
  await page.getByRole('button', { name: 'เริ่มเล่นสถานการณ์ที่ ' + caseNumber, exact: true }).click();
  await interviewPatient(page, caseNumber);
}

async function interviewPatient(page, caseNumber = 1) {
  await page.locator('.phaser-host canvas').waitFor();
  await page.getByRole('button', { name: 'เริ่มดูแลผู้ป่วย' }).click();
  await dragTool(page, 'interview', 'head');
  for (const n of caseNumber === 1 ? [1, 3, 5, 6, 7] : [1, 2, 4, 6, 7]) {
    await page.locator('[data-question=ask-' + n + ']').click();
    await page.locator('[data-question=ask-' + n + '][aria-pressed=true]').waitFor();
  }
  await page.locator('.interview-sheet .primary').click();
  await page.locator('main[data-mission=ASSESSMENT]').waitFor();
}

// Real pointer gestures, using the rendered camera transform (not direct engine calls).
async function dragTool(page, tool, target) {
  const source = page.locator('.toolbar [data-tool-id="' + tool + '"]');
  await source.waitFor();
  await page.waitForFunction(() => !!document.querySelector('.room-stage')?.dataset.worldView);
  const from = await source.boundingBox();
  assert(from && from.width > 0 && from.height > 0, 'Tool is not reachable: ' + tool);
  const to = await page.evaluate(target => {
    const bounds = document.querySelector('.phaser-host canvas').getBoundingClientRect();
    const view = JSON.parse(document.querySelector('.room-stage').dataset.worldView);
    if (!target) return { x: 100, y: 10 };
    const spot = JSON.parse(document.querySelector('main').dataset.patientTargets).find(h => h.id === target);
    return {
      x: bounds.left + (spot.x - view.x) * bounds.width / view.width,
      y: bounds.top + (spot.y - view.y) * bounds.height / view.height,
    };
  }, target);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
  await page.waitForFunction(() => !document.body.classList.contains('dragging'));
}

async function performAssessment(page) {
  const room = page.locator('main[data-mission=ASSESSMENT]');
  await dragTool(page, 'stethoscope', null);
  assert.equal(await room.getAttribute('data-mistakes'), '0', 'Cancel must not count');
  for (const n of [1, 2]) {
    await dragTool(page, 'stethoscope', 'head');
    await room.locator('.interaction-toast.error').waitFor();
    assert.equal(await room.getAttribute('data-mistakes'), String(n));
    if (n === 2) await capture(page, '02-two-wrong-drops');
    await room.locator('.interaction-toast.error').waitFor({ state: 'detached' });
  }
  await dragTool(page, 'stethoscope', 'chest');
  await room.locator('.interaction-toast.success').waitFor();
  assert.equal(await room.getAttribute('data-mistakes'), '2');
  const moves = await page.evaluate(() => window.__observedMoves.filter(event => event.stageId === 'ASSESSMENT'));
  assert.deepEqual(moves.map(m => [m.kind, m.caseId, m.itemId, m.targetId]), [
    ['wrong_target', 'case-01', 'stethoscope', 'head'],
    ['wrong_target', 'case-01', 'stethoscope', 'head'],
    ['step_success', 'case-01', 'stethoscope', 'chest'],
  ]);
  assert.deepEqual(moves.map(m => m.reason), ['wrong_target', 'wrong_target', undefined],
    'A wrong hotspot remains distinct from a checklist sequence error');
  assert.equal(new Set(moves.map(m => m.eventId)).size, 3);
  return moves;
}

async function login(page, account) {
  await page.locator('[data-backend-fixture="' + account + '"]').click();
  if (account !== 'admin') await page.locator('[data-name-later]').click();
  await page.locator(account === 'admin' ? '[data-testid=admin-dashboard]' : '[data-backend-restore]').waitFor();
  const { body: { user, demo, google } } = await call(page, '/session');
  assert.equal(demo, true);
  assert.equal(google, false);
  assert.equal(user.id, 'demo:' + account);
  assert.equal(user.role, account === 'admin' ? 'admin' : 'player');
  // Production bundles intentionally have no fixture buttons. Only the loopback
  // provider selection above uses the development page; all following learner
  // and admin actions in release mode use the candidate dist files.
  if (releaseXlsx) await useBuiltClient(page);
  return user;
}

async function savedRound(page, id, step, ready = () => true) {
  return eventually(async () => {
    const { status, body } = await call(page, '/progress', id);
    assert.equal(status, 200);
    assert(body.rounds.length <= 1, 'Unexpected round from a different player or duplicate import');
    return body.rounds.find(round => round.data.step === step && Object.keys(round.data.preAnswers).length === 10 && ready(round));
  }, id + ' did not sync course step ' + step);
}

async function checkGuest(browser, origin) {
  const { page, writes, context } = await actor(browser, origin);
  if (releaseXlsx) await useBuiltClient(page);
  await page.locator('[data-backend-local]').click();
  await page.locator('[data-name-input]').fill('ผู้เยี่ยมชม ทดสอบ');
  await page.locator('[data-name-confirm]').click();
  await submitQuiz(page, 0);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.confidence-scale').first().waitFor();
  await enterCase(page);
  const moves = await performAssessment(page);
  const local = await page.evaluate(() => Object.keys(localStorage)
    .filter(key => key.startsWith('cardiosim.backend.v1:guest:event:'))
    .map(key => JSON.parse(localStorage.getItem(key))));
  assert(moves.every(move => local.some(event => event.eventId === move.eventId)), 'Guest events missing locally');
  assert.deepEqual(writes, [], 'No player details, progress, or event writes from Guest');
  assert.equal((await call(page, '/progress')).status, 401);
  assert.equal((await call(page, '/admin/players', null, {})).status, 401);
  await page.close();
  console.log('PASS Guest: local save survives reload; cancelled drag and two errors stored locally, no uploads');
  return context;
}

async function checkPlayer(browser, origin, account, existing) {
  const actorInfo = await actor(browser, origin, desktop, existing);
  const { page } = actorInfo;
  const user = await login(page, account);
  assert.equal((await call(page, '/admin/players', null, {})).status, 403);
  assert.equal((await call(page, '/progress', user.id)).body.rounds.length, 0);
  await page.locator('[data-backend-start]').click();
  await submitQuiz(page, account === 'kku' ? 0 : 1);
  const round = await savedRound(page, user.id, 'before');
  assert.equal(typeof round.data.preScore, 'number');
  assert(!('student' in round.data || 'feedback' in round.data || 'email' in round.data));
  console.log('PASS', account, 'player: submitted pretest persisted; admin route denied');
  return { ...actorInfo, user, round };
}

async function checkRestore(browser, origin, account) {
  // A separate browser context has no local storage and shares no cookies.
  const { page, context } = await actor(browser, origin, mobile);
  await page.locator('[data-backend-local]').waitFor();
  await capture(page, '01-entry-mobile');
  const user = await login(page, account.user.accountType);
  await page.locator('.backend-history li').waitFor();
  assert.equal(await page.locator('.backend-history li').count(), 1, 'Sign-in restores the learner’s own round automatically');
  await page.getByRole('button', { name: 'เปิดรอบนี้' }).click();
  await page.locator('.confidence-scale').first().waitFor();
  const saved = await savedRound(page, user.id, 'before');
  assert.equal(saved.roundId, account.round.roundId);
  assert.deepEqual(saved.data.preAnswers, account.round.data.preAnswers);
  console.log('PASS Fresh browser: login and restore saved course to confidence questionnaire');
  return { page, context };
}

async function checkReturnToFirstDevice(gmail, second, exampleMove) {
  const first = gmail.page, other = second.page;
  const route = '**' + api + '/progress';
  const rating = (page, n) => page.locator('.confidence-scale').first().getByRole('button', { name: String(n), exact: true });
  const check = async (page, n) => page.waitForFunction(n =>
    document.querySelector('.confidence-scale button[aria-label="' + n + '"]')?.getAttribute('aria-pressed') === 'true', n);
  const home = page => page.getByRole('button', { name: 'กลับหน้าหลัก', exact: true }).click();
  // Mid-stage edits stay local (deferSync) until stage submit, Home, or pagehide/visibilitychange.
  const flushDraft = page => page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const restore = page => page.locator('[data-backend-restore]').click();
  const cloud = n => eventually(async () => {
    const { body } = await call(other, '/progress', gmail.user.id);
    assert.equal(body.rounds.length, 1, 'The local-only divergent copy must never be uploaded');
    const record = body.rounds.find(r => r.roundId === gmail.round.roundId);
    return record?.data.confidenceBefore?.[1] === n && record;
  }, 'Server did not retain expected confidence response ' + n);

  const sessionRoute = '**' + api + '/session';
  let heldSession;
  await first.route(sessionRoute, request => { heldSession = request; }, { times: 1 });
  await first.reload({ waitUntil: 'domcontentloaded' });
  const retryAccount = first.getByRole('button', { name: /ลองยืนยัน|ตรวจ(?:สอบ)?บัญชีอีกครั้ง|ลองอีกครั้ง/ });
  // Do not release the simulated connection until the UI itself times out.
  // Returning a 503 first would not test a genuinely stalled request.
  try {
    await retryAccount.waitFor({ timeout: 25_000 });
    assert(heldSession, 'Expected one unanswered account check');
  } finally { await heldSession?.abort().catch(() => {}); }
  assert.equal(await first.locator('.confidence-scale, [data-backend-restore]').count(), 0,
    'No private round or cloud restore before the session is verified');
  await capture(first, '10-session-retry-protected');
  await Promise.all([
    first.waitForResponse(r => new URL(r.url()).pathname === api + '/session' && r.status() === 200),
    retryAccount.click(),
  ]);
  await first.locator('.confidence-scale').first().waitFor();
  assert.equal((await savedRound(first, gmail.user.id, 'before')).roundId, gmail.round.roundId);
  console.log('PASS unanswered session times out: same-account retry without leaking or switching to Guest');

  await home(first);
  await rating(other, 2).click();
  await check(other, 2);
  await flushDraft(other);
  const v2 = await cloud(2);
  await restore(first);
  await first.getByText(/โหลดเซฟใหม่จากเซิร์ฟเวอร์ 1 รอบ/).waitFor();
  await first.getByRole('button', { name: 'เปิดรอบนี้', exact: true }).click();
  await check(first, 2);

  let interrupted = false;
  await first.route(route, request => {
    if (request.request().method() !== 'PUT') return request.continue();
    interrupted = true;
    return request.abort('internetdisconnected');
  });
  await rating(first, 3).click();
  await check(first, 3);
  await home(first);
  await rating(other, 4).click();
  await check(other, 4);
  await flushDraft(other);
  const v4 = await cloud(4);
  assert(v4.revision > v2.revision);
  await restore(first);
  const conflict = first.locator('[data-backend-cloud-conflict]');
  await conflict.getByRole('heading', { name: 'พบเซฟสองฉบับ', exact: true }).waitFor();
  await capture(first, '09-two-device-save-choice');
  await conflict.getByRole('button', { name: 'เก็บฉบับนี้ในเครื่อง แล้วโหลดเซฟเซิร์ฟเวอร์', exact: true }).click();
  await conflict.waitFor({ state: 'detached' });
  const rows = first.locator('.backend-history li');
  const copy = rows.filter({ hasText: 'สำเนาในเครื่อง' });
  await copy.getByRole('button', { name: 'เปิดรอบนี้', exact: true }).click();
  await check(first, 3);
  await home(first);
  await rows.filter({ hasNotText: 'สำเนาในเครื่อง' }).getByRole('button', { name: 'เปิดรอบนี้', exact: true }).click();
  await check(first, 4);
  await first.unroute(route);
  await first.evaluate(() => dispatchEvent(new Event('online')));
  assert(interrupted, 'Expected to exercise the persisted offline outbox');
  await cloud(4);
  const stalledId = 'qa-stalled';
  const eventRoute = '**' + api + '/events';
  const held = [];
  let release = false;
  const readStalled = request => request.postDataJSON()?.events?.find(event => event.eventId === stalledId);
  await first.route(eventRoute, route => {
    const event = readStalled(route.request());
    if (!release && event) { held.push({ route, event }); return; }
    return route.fallback();
  });
  // Fail exactly this localStorage event write while leaving IndexedDB and
  // other storage operations usable. All data comes from a synthetic account.
  await first.evaluate(({ source, roundId, eventId }) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (this === localStorage && key.includes(':event:') && key.endsWith(':' + eventId))
        throw new DOMException('Synthetic gameplay storage quota', 'QuotaExceededError');
      return original.call(this, key, value);
    };
    window.dispatchEvent(new CustomEvent('cardiosim:telemetry', { detail: { ...source, roundId, eventId } }));
  }, { source: exampleMove, roundId: gmail.round.roundId, eventId: stalledId });
  try {
    await eventually(() => held.length > 0, 'Expected IndexedDB fallback event to start sending');
    const original = held[0].event;
    await rating(first, 5).click();
    await check(first, 5);
    await flushDraft(first);
    await cloud(5);
    assert(!release, 'Progress must reach the server without releasing the receipt');
    const beforeReload = held.length;
    await first.reload({ waitUntil: 'domcontentloaded' });
    await first.locator('.confidence-scale').first().waitFor();
    await eventually(() => held.length > beforeReload, 'Browser reload did not recover the gameplay event');
    assert.deepEqual(held.at(-1).event, original);
    const accepted = first.waitForResponse(r => r.url().endsWith('/events') && r.status() === 200 && readStalled(r.request()));
    release = true;
    await Promise.all(held.map(({ route }) => route.abort().catch(() => {})));
    await first.evaluate(() => dispatchEvent(new Event('online')));
    assert((await (await accepted).json()).accepted.includes(stalledId));
    console.log('PASS stalled gameplay POST does not strand newer progress, and IndexedDB survives reload with the same event ID');
  } finally {
    release = true;
    await Promise.all(held.map(({ route }) => route.abort().catch(() => {})));
    await first.unroute(eventRoute);
  }
  const badEvents = '**' + api + '/events';
  await first.route(badEvents, r => {
    const events = r.request().postDataJSON()?.events;
    return events?.some(event => event.eventId === 'qa-rejected')
      ? r.fulfill({ status: 400, json: { error: 'invalid_events' } }) : r.continue();
  });
  const rejected = first.waitForResponse(r => r.url().endsWith('/events') && r.status() === 400);
  await first.evaluate(({ source, roundId }) => window.dispatchEvent(new CustomEvent('cardiosim:telemetry', {
    detail: { ...source, roundId, eventId: 'qa-rejected' },
  })), { source: exampleMove, roundId: gmail.round.roundId });
  await rejected;
  await rating(first, 6).click();
  await check(first, 6);
  await flushDraft(first);
  await cloud(6);
  await first.getByText(/ส่งบางรายการไม่ได้/).waitFor();
  console.log('PASS a rejected telemetry batch remains visibly unsent without blocking the course');
  await first.unroute(badEvents);
  let heldBatch;
  const looksLikeBacklog = request => request.postDataJSON()?.events?.some(event => event.eventId.startsWith('qa-backlog-'));
  await first.route(eventRoute, route => {
    if (!heldBatch && looksLikeBacklog(route.request())) { heldBatch = route; return; }
    return route.fallback();
  });
  try {
    await first.evaluate(({ source, roundId }) => {
      for (let i = 0; i < 101; i++) window.dispatchEvent(new CustomEvent('cardiosim:telemetry', {
        detail: { ...source, roundId, eventId: 'qa-backlog-' + String(i).padStart(3, '0') },
      }));
    }, { source: exampleMove, roundId: gmail.round.roundId });
    await eventually(() => heldBatch, 'Expected first live backlog batch before rating update');
    const progressAck = first.waitForResponse(r => new URL(r.url()).pathname === api + '/progress'
      && r.request().method() === 'PUT'
      && r.request().postDataJSON()?.data?.confidenceBefore?.[1] === 7 && r.ok(), { timeout: 10_000 });
    await rating(first, 7).click();
    await check(first, 7);
    await flushDraft(first);
    await progressAck;
    await cloud(7);
    // This successful course write was observed before the event batch had any response.
    await heldBatch.continue().catch(() => {});
    console.log('PASS later course save reaches server without waiting for the older valid event batch');
  } finally {
    await heldBatch?.abort().catch(() => {});
    await first.unroute(eventRoute);
  }
  await home(first);
  await second.context.close();
  await gmail.context.close();
  console.log('PASS A→B→A: newer clean restore and two-device conflict keep both versions without uploading the local copy');
}

async function checkReport(adminPage, kku, gmail, moves, touch = false) {
  await adminPage.getByTestId('admin-player').filter({ hasText: kku.user.email }).waitFor();
  assert.equal(await adminPage.getByTestId('admin-player').count(), 2, 'No Guest profile or unrelated data');
  assert.equal(await adminPage.getByTestId('admin-mistakes').innerText(), '2');
  const overflow = () => adminPage.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  assert(!await overflow(), 'Report overflow');
  await capture(adminPage, touch ? '05-overview-mobile' : '03-overview-desktop');
  const selectAccount = async email => {
    // On a phone the open learner stands in front of the list.
    const back = adminPage.getByRole('button', { name: 'กลับไปดูภาพรวม' });
    if (touch && await back.isVisible()) await back.tap();
    const player = adminPage.getByTestId('admin-player').filter({ hasText: email });
    if (touch) await player.tap(); else await player.click();
  };
  await selectAccount(kku.user.email);
  await adminPage.getByRole('combobox', { name: 'รอบการเล่น', exact: true }).selectOption(kku.round.roundId);
  const issue = adminPage.getByTestId('admin-problem');
  await issue.first().getByText('2 ครั้ง', { exact: true }).waitFor();
  assert.equal(await issue.count(), 1, 'Identical mistakes must be grouped at one target');
  await adminPage.locator('summary').filter({ hasText: 'ลำดับการเล่น' }).click();
  const log = adminPage.getByTestId('admin-event');
  assert(await log.count() >= moves.length);
  assert(!await overflow(), 'Timeline overflow');
  if (touch) await adminPage.locator('#ca-inspect').evaluate(h => h.scrollIntoView({ block: 'start' }));
  await capture(adminPage, touch ? '06-attempt-mobile' : '04-attempt-desktop');
  const finalMoves = (await log.allInnerTexts()).slice(-3);
  assert(finalMoves.slice(0, 2).every(t => t.includes('ผิดตำแหน่ง') && t.includes('ศีรษะ')));
  assert(finalMoves[2].includes('ทำสำเร็จ') && finalMoves[2].includes('ทรวงอก'));
  if (touch && captures) {
    await log.last().evaluate(el => el.scrollIntoView({ block: 'center' }));
    await capture(adminPage, '07-move-log-mobile');
  }
  await selectAccount(gmail.user.email);
  const gmRound = adminPage.getByRole('combobox', { name: 'รอบการเล่น', exact: true });
  await gmRound.locator('option[value="' + gmail.round.roundId + '"]').waitFor({ state: 'attached' });
  await eventually(async () => (await adminPage.getByTestId('admin-mistakes').innerText()) === '0', 'Wrong account scope');
  assert.equal(await adminPage.getByTestId('admin-event').count(), 0);
  console.log('PASS Admin', touch ? 'mobile' : 'desktop', ': both providers, per-round issues and timeline');
}


async function checkSequenceLabel(room, admin, owner) {
  // Put the synthetic test round just before ABC, then use the rendered controls.
  await room.addInitScript(() => {
    if (location.pathname !== '/game.html' || sessionStorage.getItem('qa-abc-seeded')) return;
    const bridge = JSON.parse(sessionStorage.getItem('cardiosim.game.return.v1'));
    const key = 'cardiosim.player.' + encodeURIComponent('round:' + bridge.roundId) + '.checkpoint.cardiosim-vertical-slice.v3';
    const point = JSON.parse(localStorage.getItem(key));
    if (!point) throw new Error('Missing synthetic ABC test checkpoint');
    localStorage.setItem(key, JSON.stringify({
      ...point, mission: 'ABC_ASSESSMENT', completed: [], decisions: [], responses: {}, decisionConfirmed: false,
    }));
    sessionStorage.setItem('qa-abc-seeded', '1');
  });
  await room.reload({ waitUntil: 'domcontentloaded' });
  await room.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).click();
  const abc = room.locator('main[data-mission=ABC_ASSESSMENT]');
  await abc.waitFor();
  const before = Number(await abc.getAttribute('data-mistakes'));
  await dragTool(room, 'hand', 'chest');
  const feedback = abc.locator('.interaction-toast.error');
  await feedback.waitFor();
  assert.match(await feedback.innerText(), /ตามลำดับ/);
  assert.equal(Number(await abc.getAttribute('data-mistakes')), before + 1);
  const attempts = await room.evaluate(() => window.__observedMoves.filter(e => e.stageId === 'ABC_ASSESSMENT'));
  assert.deepEqual(attempts.map(e => [e.reason, e.targetId]), [['out_of_order', 'chest']]);
  await eventually(async () => {
    const { status, body } = await call(admin, '/admin/player', null, { playerId: owner, stageId: 'ABC_ASSESSMENT' });
    assert.equal(status, 200);
    return body.player.events.find(e => e.eventId === attempts[0].eventId && e.reason === 'out_of_order');
  }, 'The ABC sequence reason did not reach the admin API');
  await admin.reload({ waitUntil: 'domcontentloaded' });
  const row = admin.getByTestId('admin-problem').filter({ hasText: 'ประเมิน ABC → ทรวงอก' });
  await row.getByText('ผิดลำดับ', { exact: true }).waitFor();
  await row.getByText('1 ครั้ง', { exact: true }).waitFor();
  await row.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await capture(admin, '08-abc-wrong-order-mobile');
  console.log('PASS ABC Game → API → Admin: one wrong-order attempt, now labeled distinctly');
}

async function resumeNearCaseFinish(room, caseId, elapsed) {
  // Prepare the last step in a synthetic case without creating a course
  // completion record. All saves/receipts are then produced by real UI actions.
  const checkpoint = await room.evaluate(async ({ caseId, elapsed }) => {
    const { CaseEngine } = await import('/src/game/core/CaseEngine.ts');
    const { getGameCase } = await import('/src/game/cases/index.ts');
    const game = new CaseEngine(getGameCase(caseId));
    game.mission.jumpTo('PATIENT_STABILIZED');
    return { ...game.checkpoint(), phaseElapsed: 7000, elapsed };
  }, { caseId, elapsed });
  await room.addInitScript(cp => {
    const seed = 'qa-completion-seeded-' + cp.elapsed;
    if (location.pathname !== '/game.html' || sessionStorage.getItem(seed)) return;
    const bridge = JSON.parse(sessionStorage.getItem('cardiosim.game.return.v1'));
    if (!bridge?.roundId) throw Error('Missing synthetic course handoff');
    const player = encodeURIComponent('round:' + (bridge.gameStorageId ?? bridge.roundId));
    const key = 'cardiosim.player.' + player + '.checkpoint.' + cp.caseId + '.v3';
    const prior = JSON.parse(localStorage.getItem(key));
    if (!prior?.score) throw Error('Missing prior scenario state');
    localStorage.setItem(key, JSON.stringify({ ...cp, chart: prior.chart, attemptId: prior.attemptId,
      score: { ...cp.score, scorePolicy: prior.score.scorePolicy,
        breakdown: prior.score.breakdown, mistakeCount: prior.score.mistakeCount, hintCount: prior.score.hintCount, attempts: prior.score.attempts },
    }));
    sessionStorage.setItem(seed, '1');
  }, checkpoint);
  await room.reload({ waitUntil: 'domcontentloaded' });
  await room.getByRole('button', { name: 'เล่นต่อจากจุดบันทึก' }).click();
  const stable = room.locator('main[data-mission=PATIENT_STABILIZED]');
  await stable.waitFor();
  const expectedMistakes = Number(await stable.getAttribute('data-mistakes'));
  await room.getByRole('button', { name: 'ดูผลภารกิจ' }).click();
  await room.locator('.result-posttest').waitFor();
  return expectedMistakes;
}

async function finishCase(room, admin, owner, elapsed) {
  const expectedMistakes = await resumeNearCaseFinish(room, 'case-01', elapsed);
  // On replay an older report already exists. Wait for the new completion.
  const snapshot = await savedRound(room, owner.id, 'report', r => r.data.cases[0]?.durationMs >= elapsed);
  assert.equal(snapshot.data.cases.length, 1, 'Only one preferred summary per case and round');
  const [result] = snapshot.data.cases;
  assert.equal(result.caseId, 'case-01');
  assert.equal(result.mistakes, expectedMistakes);
  assert(Number.isFinite(Date.parse(result.completedAt)));
  assert.equal(typeof result.score, 'number');

  await admin.reload({ waitUntil: 'domcontentloaded' });
  await admin.getByTestId('admin-player').filter({ hasText: owner.email }).click();
  await admin.getByRole('combobox', { name: 'รอบการเล่น', exact: true }).selectOption(snapshot.roundId);
  const scores = admin.locator('.ca-scores');
  await scores.getByText(new RegExp('นับผิดในผลเคส ' + result.mistakes + ' ครั้ง')).waitFor();
  await scores.getByText(new RegExp('คะแนนฝึก ' + result.score)).waitFor();
  return snapshot;
}

async function checkCaseFinishAndRestore(browser, origin, room, admin, owner) {
  const first = await finishCase(room, admin, owner, 90_000);
  await room.getByRole('button', { name: 'เล่นซ้ำ', exact: true }).click();
  await interviewPatient(room);
  await dragTool(room, 'stethoscope', 'chest');
  await room.locator('.interaction-toast.success').waitFor();
  const secondMove = await room.evaluate(() => window.__observedMoves.find(e => e.stageId === 'ASSESSMENT'));
  assert(secondMove?.attemptId && secondMove.roundId === first.roundId);
  const params = { playerId: owner.id, roundId: first.roundId };
  const events = await eventually(async () => {
    const { status, body } = await call(admin, '/admin/player', null, params);
    assert.equal(status, 200);
    return body.player.events.some(e => e.eventId === secondMove.eventId) && body.player.events;
  }, 'Play Again did not send the new assessment event');
  assert.equal(new Set(events.map(e => e.attemptId)).size, 2);
  assert(events.every(e => e.caseId === 'case-01' && e.roundId === first.roundId &&
    e.attemptNumber === (e.attemptId === secondMove.attemptId ? 2 : 1)));
  const snapshot = await finishCase(room, admin, owner, 120_000);
  assert.equal(snapshot.roundId, first.roundId);
  assert(snapshot.revision > first.revision);
  assert.notEqual(snapshot.data.cases[0].completedAt, first.data.cases[0].completedAt);
  assert(first.data.cases[0].mistakes > 0 && snapshot.data.cases[0].mistakes === 0);
  await admin.locator('summary').filter({ hasText: 'ลำดับการเล่น' }).click();
  const log = admin.getByTestId('admin-event');
  const wrong = log.filter({ hasText: 'ผิดตำแหน่ง' });
  assert.equal(await wrong.count(), 2, 'Play Again must not delete or duplicate earlier mistakes');
  assert.equal(await wrong.filter({ hasText: 'ครั้งที่เข้าเคส 1' }).count(), 2);
  const second = log.filter({ hasText: 'ครั้งที่เข้าเคส 2' });
  await second.filter({ hasText: 'ทำสำเร็จ' }).filter({ hasText: 'ทรวงอก' }).waitFor();
  await second.first().evaluate(el => el.scrollIntoView({ block: 'center' }));
  await capture(admin, '15-play-again-mobile');
  console.log('PASS Play Again: two numbered visits to case 1 in one Admin timeline; only latest scored summary retained');

  await room.locator('.result-posttest').click();
  await room.locator('main[data-course=report]').waitFor();
  const scores = admin.locator('.ca-scores');

  const fresh = await actor(browser, origin, mobile);
  await login(fresh.page, 'kku');
  await fresh.page.locator('[data-backend-restore]').click();
  await fresh.page.getByRole('button', { name: 'เปิดรอบนี้', exact: true }).click();
  const report = fresh.page.locator('main[data-course=report]');
  await report.waitFor();
  await report.getByText('ข้อมูลที่ซิงก์มีเฉพาะผลรวม ไม่มีรายละเอียดรายด่าน', { exact: true }).waitFor();
  await capture(fresh.page, '13-case-finish-restored');
  await report.getByRole('button', { name: 'ไปแบบทดสอบหลังเรียน', exact: true }).click();
  console.log('PASS synthetic case finish uses real receipt, syncs score/time/mistakes, restores across browsers and unlocks post-test');

  const endPage = fresh.page;
  const observed = [];
  endPage.on('request', request => {
    if (request.method() === 'PUT' && new URL(request.url()).pathname === api + '/progress') {
      observed.push(request.postDataJSON());
    }
  });
  const privateText = 'QA private comment (synthetic)';
  for (const [step, count, selector] of [
    ['post', 10, '.quiz-choice'], ['after', 17], ['survey', 10],
  ]) {
    const deck = endPage.locator('main[data-course=' + step + ']');
    await deck.waitFor();
    if (!selector) {
      await answerGroupedForm(deck, count, id => step === 'after' ? (id === 1 ? 0 : 10) : 1,
        () => step === 'survey' && deck.locator('textarea').fill(privateText));
      continue;
    }
    for (let id = 1; id <= count; id++) await deck.locator(`[data-form-item="${id}"] ${selector}`).nth(1).click();
    await deck.locator('.form-dock .primary-course').click();
  }
  await endPage.locator('main[data-course=results]').waitFor();
  const done = await savedRound(endPage, owner.id, 'results');
  assert.equal(done.roundId, snapshot.roundId);
  assert.equal(Object.keys(done.data.postAnswers).length, 10);
  assert.equal(Object.keys(done.data.confidenceAfter).length, 17);
  assert.equal(Object.keys(done.data.surveyScores).length, 10);
  assert.equal(done.data.confidenceAfter[1], 0);
  assert.equal(done.data.confidenceAfter[17], 10);
  assert.equal(done.data.surveyScores.q10, 4);
  assert(Number.isFinite(Date.parse(done.data.completedAt)));
  assert(observed.length > 0 && !JSON.stringify(observed).includes(privateText), 'Free text must stay off progress sync');
  const localFeedback = await endPage.evaluate(async id => {
    const { loadRound } = await import('/src/course/session.ts');
    return (await loadRound(id))?.telemetry.feedbackText;
  }, done.roundId);
  assert.equal(localFeedback, privateText);
  await fresh.context.close();

  const next = await actor(browser, origin, mobile);
  await login(next.page, 'kku');
  await next.page.locator('[data-backend-restore]').click();
  await next.page.getByRole('button', { name: 'เปิดรอบนี้', exact: true }).click();
  const restored = next.page.locator('main[data-course=results]');
  await restored.getByText('ความพึงพอใจเฉลี่ย 4.00 / 5', { exact: true }).waitFor();
  assert.equal(await restored.locator('.receive-cert').count(), 0, 'The demo cannot issue certificates');
  assert(!(await restored.innerText()).includes(privateText));
  await capture(next.page, '14-completed-course-restored');
  await next.context.close();

  await admin.bringToFront();
  await admin.reload({ waitUntil: 'domcontentloaded' });
  await admin.getByTestId('admin-player').filter({ hasText: owner.email }).click();
  await admin.getByRole('combobox', { name: 'รอบการเล่น', exact: true }).selectOption(done.roundId);
  for (const title of ['คำตอบหลังเรียน', 'ความมั่นใจหลังเรียน', 'แบบสอบถาม']) {
    await scores.getByText(title, { exact: true }).waitFor();
  }
  assert(!(await scores.innerText()).includes(privateText));
  console.log('PASS signed-in post-test, confidence and survey reach results on a second device and Admin; private comments stay local');
}

async function checkCaseTwoRoundIsolation(browser, origin, firstCourse) {
  const learner = await actor(browser, origin);
  const restored = await actor(browser, origin, mobile);
  const admin = await actor(browser, origin, mobile);
  try {
    const { page } = learner;
    const user = await login(page, 'kku');
    await page.locator('[data-backend-start]').click();
    await submitQuiz(page, 2);
    await enterCase(page, 2);
    const roundId = await page.evaluate(() =>
      JSON.parse(sessionStorage.getItem('cardiosim.game.return.v1')).roundId);
    assert(roundId && roundId !== firstCourse.round.roundId, 'Case 2 must run in a new course round');
    const elapsed = 61_000;
    const mistakes = await resumeNearCaseFinish(page, 'case-02', elapsed);
    const summary = await eventually(async () => {
      const { status, body } = await call(page, '/progress', user.id);
      assert.equal(status, 200);
      const round = body.rounds.find(r => r.roundId === roundId);
      return round?.data.cases.length && round.data;
    }, 'Case 2-only result must reach the server');
    assert.equal(summary.step, 'report');
    assert.equal(summary.postScore, undefined);
    assert.deepEqual(summary.postAnswers, {});
    assert.equal(summary.cases.length, 1);
    const [result] = summary.cases;
    assert.equal(result.caseId, 'case-02');
    assert(Number.isFinite(result.score) && result.score >= 0 && result.score <= 100);
    assert.equal(result.mistakes, mistakes);
    assert(result.durationMs >= elapsed && Number.isFinite(Date.parse(result.completedAt)));

    const assertCaseTwoReport = async page => {
      const report = page.locator('main[data-course=report]');
      const caseTwo = report.getByRole('button', { name: /^เคส 2 ·/ });
      await caseTwo.waitFor();
      assert.equal(Number((await caseTwo.innerText()).match(/· ([\d.]+)\/100/)?.[1]), result.score);
      await report.getByRole('button', { name: 'เคส 1 · ยังไม่มีผล', exact: true }).waitFor();
      assert.equal(await page.evaluate(() => sessionStorage.getItem('cardiosim.active.v2')), roundId);
      return report;
    };
    await page.getByRole('button', { name: 'ไปทำแบบทดสอบหลังเรียน', exact: true }).click();
    await assertCaseTwoReport(page);

    await login(restored.page, 'kku');
    await restored.page.locator('.backend-history li').nth(1).waitFor();
    // The other course is already fully completed under this same account.
    // Open the unfinished Case 2 round and verify its active ID and score.
    const unfinished = restored.page.locator('.backend-history li').filter({ hasText: 'ยังฝึกไม่จบ' });
    await unfinished.getByRole('button', { name: 'เปิดรอบนี้', exact: true }).click();
    const restoredReport = await assertCaseTwoReport(restored.page);
    await restoredReport.getByText('ข้อมูลที่ซิงก์มีเฉพาะผลรวม ไม่มีรายละเอียดรายด่าน', { exact: true }).waitFor();
    const fields = await restoredReport.locator('dl[aria-label="สรุปผลเคส 2"]').evaluate(list =>
      Object.fromEntries(Array.from(list.querySelectorAll('dt'), dt =>
        [dt.textContent, dt.nextElementSibling.textContent])));
    const seconds = Math.round(result.durationMs / 1000);
    assert.deepEqual(fields, {
      'การกระทำในเกม': result.attempts + ' ครั้ง',
      'ทำพลาด': result.mistakes + ' ครั้ง',
      'ใช้คำใบ้': result.hints + ' ครั้ง',
      'เวลาที่ใช้': Math.floor(seconds / 60) + ' นาที ' + (seconds % 60) + ' วิ',
    });
    await capture(restored.page, '16-case-2-round-restored');
    await restoredReport.getByRole('button', { name: 'ไปแบบทดสอบหลังเรียน', exact: true }).click();
    await restored.page.locator('main[data-course=post]').waitFor();

    await login(admin.page, 'admin');
    await admin.page.getByTestId('admin-player').filter({ hasText: user.email }).click();
    const roundPicker = admin.page.getByRole('combobox', { name: 'รอบการเล่น', exact: true });
    const scorePanel = admin.page.locator('.ca-scores');
    // A visit count is a separate row, not a case result.
    const caseResult = n => scorePanel.locator('p').filter({ hasText: new RegExp('^เคส ' + n + ' · การกระทำในผลเคส ') });
    await roundPicker.selectOption(firstCourse.round.roundId);
    await caseResult(1).waitFor();
    assert.equal(await caseResult(2).count(), 0);
    await roundPicker.selectOption(roundId);
    const caseLine = caseResult(2)
      .filter({ hasText: 'นับผิดในผลเคส ' + mistakes + ' ครั้ง' })
      .filter({ hasText: Math.floor(seconds / 60) + ' นาที ' + seconds % 60 + ' วิ · คะแนนฝึก ' });
    await caseLine.waitFor();
    assert.equal(Number((await caseLine.innerText()).match(/คะแนนฝึก ([\d.]+)$/)?.[1]), result.score);
    assert.equal(await caseResult(1).count(), 0);
    await caseLine.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await capture(admin.page, '17-case-2-round-admin');
    console.log('PASS Case 2-only course: exact score/time/mistakes restored, post-test opens, and Admin switching between two same-account rounds does not mix cases');
  } finally {
    await Promise.all([learner.context.close(), restored.context.close(), admin.context.close()]);
  }
}

async function waitForSignedOutEntry(page) {
  const start = page.locator('.illustrated-cover-start button');
  const guest = page.locator('[data-backend-local]');
  await start.or(guest).first().waitFor();
  if (await start.isVisible()) await start.click();
  await guest.waitFor();
}

async function checkLogoutWithPendingCase(browser, origin) {
  const actorInfo = await actor(browser, origin, mobile);
  const { page, context, writes } = actorInfo;
  const user = await login(page, 'kku');
  await page.locator('[data-backend-restore]').click();
  await page.locator('.backend-history li').first().waitFor();
  const receipt = await page.evaluate(async id => {
    const { rounds } = await import('/src/course/session.ts');
    const { writeGameReturn } = await import('/src/types/cardioGameBridge.ts');
    const [round] = await rounds('cardiosim-account:' + id);
    const completionId = crypto.randomUUID();
    if (!writeGameReturn({
      student: round.telemetry.student, telemetry: round.telemetry, roundId: round.id,
      roundRevision: round.writeRevision, gameStorageId: round.gameStorageId,
      pendingResult: { completionId, elapsedSeconds: 25, result: {
        caseId: 'case-01', completedAt: new Date().toISOString(), durationMs: 25000,
        scoreStatus: 'demo', demoScore: 70, attempts: 5, mistakes: 1, hints: 0, clinicalStatus: 'synthetic', findings: [],
      }},
    })) throw Error('Synthetic pending result fixture could not be staged');
    return completionId;
  }, user.id);
  await page.locator('[data-backend-logout]').click();
  const guard = page.locator('[data-backend-logout-draft]');
  await guard.waitFor();
  assert.equal(writes.filter(path => path.endsWith('/auth/logout')).length, 0);
  const savedReceipt = () => page.evaluate(() =>
    JSON.parse(sessionStorage.getItem('cardiosim.game.return.v1'))?.pendingResult?.completionId);
  assert.equal(await savedReceipt(), receipt);
  await capture(page, '11-log-out-keep-case-result');
  page.once('dialog', d => d.accept());
  const downloadPending = page.waitForEvent('download');
  await guard.getByRole('button', { name: 'สำรองผลเคส', exact: true }).click();
  const backup = JSON.parse(await readFile(await (await downloadPending).path(), 'utf8'));
  assert.equal(backup.pendingResult.completionId, receipt);
  assert.equal(await savedReceipt(), receipt, 'Downloading is not implicit discard');
  const explicit = guard.locator('[data-backend-discard-and-logout]');
  page.once('dialog', d => d.dismiss());
  await explicit.click();
  assert.equal(await savedReceipt(), receipt, 'Cancelling the explicit discard keeps the exact draft');
  assert.equal(writes.filter(path => path.endsWith('/auth/logout')).length, 0);
  page.once('dialog', d => d.accept());
  await explicit.click();
  await waitForSignedOutEntry(page);
  const { body: { user: ended } } = await call(page, '/session');
  assert.equal(ended, null);
  assert.equal(await savedReceipt(), undefined);
  await context.close();
  console.log('PASS logout protects a staged case result, exports exact backup and requires explicit discard');
}

async function checkLogoutDeadline(page) {
  let held;
  await page.route('**' + api + '/auth/logout', route => { held = route; }, { times: 1 });
  await page.locator('[data-backend-logout]').click();
  const state = page.locator('[data-backend-logout-state]');
  const retry = page.locator('[data-backend-retry-logout]');
  try {
    await state.waitFor();
    assert.equal(await page.locator('[data-backend-restore], .backend-history').count(), 0,
      'Shared machines must hide account details immediately while sign-out is pending');
    await retry.waitFor({ timeout: 25_000 });
    assert(held, 'Test must hold response until the retry button appears');
    const { body: { user } } = await call(page, '/session');
    assert.equal(user?.role, 'admin', 'Without server acknowledgement the test session was not revoked');
    await capture(page, '12-log-out-timeout-retry');
  } finally { await held?.abort().catch(() => {}); }
  await retry.click();
  await waitForSignedOutEntry(page);
  assert.equal((await call(page, '/admin/players', null, {})).status, 401);
  console.log('PASS unanswered logout times out, hides local details and safely retries before session revocation');
}


async function checkLogoutAcrossAccounts(browser, origin) {
  const oldTab = await actor(browser, origin, mobile);
  const { page, context, writes } = oldTab;
  await login(page, 'kku');
  let held;
  await page.route('**' + api + '/auth/logout', route => { held = route; }, { times: 1 });
  await page.locator('[data-backend-logout]').click();
  await page.locator('[data-backend-logout-state]').waitFor();
  const sibling = await actor(browser, origin, desktop, context);
  const newUser = await login(sibling.page, 'gmail');
  const retry = page.locator('[data-backend-retry-logout]');
  try {
    await retry.waitFor({ timeout: 25_000 });
    assert(held, 'The old tab must have started a separate logout request');
  } finally { await held?.abort().catch(() => {}); }
  await page.bringToFront();
  await page.goto(origin + '/game.html?case=case-01&from=web&backend=1', { waitUntil: 'commit' });
  await page.waitForURL(origin + '/?backend=1');
  await page.locator('[data-backend-logout-state]').waitFor();
  assert.equal(await page.locator('.phaser-host, canvas').count(), 0, 'Old-room link remains closed in the pending-logout tab');
  await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === api + '/auth/logout' && r.status() === 403),
    retry.click(),
  ]);
  await page.locator('[data-backend-logout-state="different-account"]').waitFor();
  assert.equal(await page.locator('.backend-history, [data-backend-restore]').count(), 0);
  const callsBeforeLocalExit = writes.filter(path => path.endsWith('/auth/logout')).length;
  await page.locator('[data-backend-guest-after-mismatch]').click();
  await waitForSignedOutEntry(page);
  assert.equal(writes.filter(path => path.endsWith('/auth/logout')).length, callsBeforeLocalExit);
  assert.equal((await call(sibling.page, '/session')).body.user.id, newUser.id);
  assert.equal(await page.getByText(newUser.email, { exact: false }).count(), 0,
    'The old tab must not adopt the other tab’s new account');
  await context.close();
  console.log('PASS two real tabs: stale logout cannot revoke new shared-cookie owner, and local Guest exit touches no server session');
}

async function checkPagedProgress(browser, origin, snapshot) {
  const writer = await actor(browser, origin);
  const user = await login(writer.page, 'gmail');
  const created = await writer.page.evaluate(async ({ api, owner, data }) => {
    const ids = [];
    for (let i = 1; i <= 53; i++) {
      const roundId = 'qa-pager-' + String(i).padStart(3,'0');
      const saved = await fetch(api + '/progress', {
        method: 'PUT',
        headers: { 'Content-Type':'application/json', 'X-Cardiosim-Owner': owner },
        body: JSON.stringify({ roundId, revision: 0, data }),
      });
      if (!saved.ok) throw Error('Synthetic progress fixture not admitted: ' + saved.status);
      ids.push(roundId);
    }
    return ids;
  }, { api, owner: user.id, data: snapshot.data });
  await writer.context.close();
  const device = await actor(browser, origin, mobile);
  const network = [];
  device.page.on('request', r => {
    const url = new URL(r.url());
    if (r.method() === 'GET' && url.pathname === api + '/progress')
      network.push({ after: r.headers()['x-cardiosim-after'], query: url.search });
  });
  let heldPage;
  await device.page.route('**' + api + '/progress', route => {
    const request = route.request();
    if (!heldPage && request.method() === 'GET' && request.headers()['x-cardiosim-after']) {
      heldPage = route;
      return;
    }
    return route.fallback();
  });
  const restore = device.page.locator('[data-backend-restore]');
  await login(device.page, 'gmail');
  try {
    await eventually(() => heldPage, 'The next page must arrive before server failure is simulated');
    await device.page.getByRole('status').filter({ hasText: 'กำลังโหลดรอบจากเซิร์ฟเวอร์…' }).waitFor();
    assert.equal(await restore.getAttribute('aria-busy'), 'true');
    await heldPage.fulfill({ status: 503, json: { error: 'synthetic_second_page_unavailable' } });
  } finally { await heldPage?.abort().catch(() => {}); }
  await device.page.getByRole('alert').filter({ hasText: 'เปิดเซฟบนเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง' }).waitFor();
  assert.equal(await restore.getAttribute('aria-busy'), 'false');
  assert.equal(await device.page.locator('.backend-history li').count(), 0, 'Partial traversal must not create a misleading partial history');
  const partial = await device.page.evaluate(async owner => {
    const { rounds } = await import('/src/course/session.ts');
    return (await rounds('cardiosim-account:' + owner)).length;
  }, user.id);
  assert.equal(partial, 0);
  await device.page.locator('[data-backend-restore]').click();
  // 53 seeded rounds plus the independently earned earlier round from this account.
  await device.page.waitForFunction(() => document.querySelectorAll('.backend-history li').length === 54);
  const ids = await device.page.evaluate(async owner => {
    const { rounds } = await import('/src/course/session.ts');
    return (await rounds('cardiosim-account:' + owner)).map(round => round.id);
  }, user.id);
  assert.equal(ids.length, new Set(ids).size);
  assert(created.every(id => ids.includes(id)));
  assert(network.length > 1 && network.some(r => r.after) && network.every(r => !r.query));
  await device.context.close();
  console.log('PASS paged history: second-page failure imports nothing, then retry loads all 54 without cursors in URLs');
}

async function checkPracticeTransfer(browser, origin) {
  const source = await checkPlayer(browser, origin, 'kku');
  await enterCase(source.page);
  await savedRound(source.page, source.user.id, 'cases');
  await source.page.goto(origin + '/?backend=1');
  await source.page.getByRole('button', { name: 'กลับหน้าหลัก', exact: true }).click();
  await source.page.locator('.be-transfer summary').click();
  const [download] = await Promise.all([
    source.page.waitForEvent('download'),
    source.page.getByRole('button', { name: 'ส่งออกจุดเล่นต่อ' }).click(),
  ]);
  const other = await actor(browser, origin, mobile);
  await login(other.page, 'kku');
  const transfer = other.page.locator('.be-transfer');
  await transfer.locator('summary').click();
  const input = transfer.locator('input[type=file]');
  await input.setInputFiles(await download.path());
  await transfer.getByText(/นำเข้าแล้ว/).waitFor();
  await input.setInputFiles(await download.path());
  await transfer.getByText(/จึงไม่ได้เขียนทับ/).waitFor();
  await other.page.getByRole('button', { name: 'เปิดรอบนี้', exact: true }).click();
  await other.page.getByRole('button', { name: 'เล่นต่อสถานการณ์ที่ 1', exact: true }).click();
  await other.page.locator('.saved-round-resume').click();
  await other.page.locator('main[data-mission=ASSESSMENT]').waitFor();
  await other.context.close();
  await source.context.close();
  assert.deepEqual(errors, []);
  console.log('PASS device transfer: preserved the local copy and resumed the assessment in a fresh mobile browser');
}

async function runSuite(browser, origin) {
  const guestContext = await checkGuest(browser, origin);
  // The same browser profile signs in. No Guest event or round should be imported.
  const kku = await checkPlayer(browser, origin, 'kku', guestContext);
  const gmail = await checkPlayer(browser, origin, 'gmail');
  assert.notEqual(kku.round.roundId, gmail.round.roundId);
  assert.notDeepEqual(kku.round.data.preAnswers, gmail.round.data.preAnswers);
  assert.equal((await call(kku.page, '/progress', gmail.user.id)).status, 403, 'Refuse other owner');
  const secondGmailDevice = await checkRestore(browser, origin, gmail);

  await enterCase(kku.page);
  // Drop one real event request without changing the game's code or its data.
  let interruptedCount = 0;
  await kku.page.route('**' + api + '/events', route => {
    if (interruptedCount === 0 && route.request().postDataJSON().events.some(e => e.kind === 'wrong_target')) {
      interruptedCount++;
      return route.abort('internetdisconnected');
    }
    return route.continue();
  });
  const moves = await performAssessment(kku.page);
  // Wait for the real coalesced telemetry batch (eventDelayMs = 10_000) to trigger the single simulated drop.
  await eventually(() => interruptedCount === 1, 'Expected one simulated network interruption while recording the errors');
  assert.equal(interruptedCount, 1, 'Expected exactly one simulated network interruption');
  assert(moves.every(m => m.roundId === kku.round.roundId), 'Room linked to wrong round');
  const saved = await savedRound(kku.page, kku.user.id, 'cases');
  assert.equal(Object.keys(saved.data.confidenceBefore).length, 17);

  const admin = await actor(browser, origin);
  await login(admin.page, 'admin');
  async function storedMoves() {
    const { status, body } = await call(admin.page, '/admin/player', null, { playerId: kku.user.id, eventLimit: 100 });
    assert.equal(status, 200);
    const all = body.player.events;
    assert(all.every(e => e.roundId === kku.round.roundId), 'Unexpected Guest event in player records');
    return all.filter(e => e.stageId === 'ASSESSMENT').sort((a, b) => a.atMs - b.atMs)
      .map(({ roundNumber, attemptNumber, ...event }) => event);
  }
  await eventually(async () => (await storedMoves()).length >= 3, 'Game drop receipts did not reach server');
  assert.deepEqual(await storedMoves(), moves);
  const replay = await call(kku.page, '/events', kku.user.id, { events: moves });
  assert.equal(replay.status, 200);
  assert.deepEqual(replay.body.accepted, moves.map(m => m.eventId));
  assert.deepEqual(await storedMoves(), moves, 'A retry must not duplicate mistakes');
  console.log('PASS Game → server: cancelled drag, two mistakes on the head, recovery on chest, interrupted sync retried, replay deduplicated');
  await admin.page.reload({ waitUntil: 'domcontentloaded' });
  await checkReport(admin.page, kku, gmail, moves);
  if (releaseXlsx) {
    await verifyDownloadedReports(admin.page, kku, gmail);
    assert.deepEqual(errors, []);
    return;
  }
  await admin.context.close();
  const phone = await actor(browser, origin, mobile);
  await login(phone.page, 'admin');
  await checkReport(phone.page, kku, gmail, moves, true);
  await checkSequenceLabel(kku.page, phone.page, kku.user.id);
  await checkCaseFinishAndRestore(browser, origin, kku.page, phone.page, kku.user);
  await kku.context.close();
  await phone.page.getByRole('link', { name: 'กลับหน้าเกม' }).click();
  await checkLogoutDeadline(phone.page);
  await phone.context.close();
  await checkReturnToFirstDevice(gmail, secondGmailDevice, moves[0]);
  await checkLogoutWithPendingCase(browser, origin);
  await checkLogoutAcrossAccounts(browser, origin);
  await checkPagedProgress(browser, origin, gmail.round);
  await checkCaseTwoRoundIsolation(browser, origin, kku);
  assert.deepEqual(errors, [], 'Unexpected browser errors or writes');
  console.log('PASS Logout removes admin access. Synthetic data only.');
}

let harness;
let browser;
try {
  harness = await startPrototype({ port: 0 });
  const { origin } = harness;
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  browser = await chromium.launch({
    args: ['--disable-webgl'],
    executablePath: process.env.CARDIOSIM_CHROMIUM || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  if (transfer) await checkPracticeTransfer(browser, origin);
  else await runSuite(browser, origin);
} finally {
  await browser?.close();
  await harness?.close();
}
