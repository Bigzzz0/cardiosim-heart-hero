// Focused UI checks. The only API target is a fresh local synthetic server.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { strFromU8, unzipSync } from 'fflate';
import { startPrototype } from '../../server/backend-demo.mjs';
import { createBackendStore } from '../../server/backend-store.mjs';

const directory = await mkdtemp(join(tmpdir(), 'cardio-admin-qa-'));
const dbPath = join(directory, 'synthetic.sqlite');
const app = await startPrototype({ dbPath });
const shots = process.env.CARDIOSIM_ADMIN_SHOTS;
const mobileWidths = [[390, 844], [320, 480], [568, 320]];

async function screen(page, id, fullPage = false) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id + ' horizontal overflow');
  if (shots) {
    await mkdir(shots, { recursive: true });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.screenshot({ path: join(shots, id + '.png'), fullPage, animations: 'disabled' });
  }
}

async function tapInside(page, locator, label) {
  await locator.scrollIntoViewIfNeeded();
  const point = await locator.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    return { x, y, width: rect.width, height: rect.height, hit: element.contains(hit) };
  });
  assert(point.width >= 43.9 && point.height >= 43.9, label + ': too small for touch ' + JSON.stringify(point));
  assert(point.hit, label + ': an overlay blocks the center ' + JSON.stringify(point));
  await page.touchscreen.tap(point.x, point.y);
}

async function contrast(labels) {
  for (const label of labels) {
    // Computed contrast for ordinary text on its painted surface. For linear
    // gradient surfaces, conservatively check every color stop.
    const metrics = await label.evaluate(el => {
      const colors = source => [...source.matchAll(/rgba?\(([^)]+)\)/g)].map(([, values]) => {
        const [r, g, b, a = 1] = values.split(/,\s*/).map(Number);
        return [r, g, b, a];
      });
      const layers = [];
      let opacity = 1;
      for (let node = el; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        layers.push({ flat: colors(style.backgroundColor)[0], stops: colors(style.backgroundImage) });
        opacity *= Number(style.opacity);
        if (layers.at(-1)?.flat?.[3] === 1) break;
      }
      const overlay = ([r, g, b, a], bg) => [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
      const luminance = color => color.reduce((sum, n, i) => sum + [0.2126, 0.7152, 0.0722][i] *
        (n / 255 <= 0.04045 ? n / (255 * 12.92) : Math.pow(((n / 255) + 0.055) / 1.055, 2.4)), 0);
      let backgrounds = [[255, 255, 255]];
      for (const { flat, stops } of layers.reverse()) {
        if (flat && flat[3] > 0) backgrounds = backgrounds.map(bg => overlay(flat, bg));
        if (stops.length) backgrounds = backgrounds.flatMap(bg => stops.map(stop => overlay(stop, bg)));
      }
      const { color, fontWeight, fontSize } = getComputedStyle(el);
      const ink = colors(color)[0];
      const ratios = backgrounds.map(bg => {
        const tinted = luminance(overlay([...ink.slice(0, 3), opacity * ink[3]], bg));
        const back = luminance(bg);
        return (Math.max(tinted, back) + 0.05) / (Math.min(tinted, back) + 0.05);
      });
      const font = parseFloat(fontSize);
      return { ratios, color, threshold: font >= 24 || (font >= 18.67 && Number(fontWeight) >= 700) ? 3 : 4.5 };
    });
    assert(Math.min(...metrics.ratios) >= metrics.threshold - 0.05,
      (await label.innerText()).trim() + ': contrast ' + JSON.stringify(metrics));
  }
}

let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, hasTouch: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(12_000);
  const errors = [];
  const reportRequests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => {
    const url = new URL(req.url());
    if (url.pathname.startsWith('/api/cardiosim/v1/admin/')) {
      reportRequests.push({ path: url.pathname, method: req.method(), hasQuery: Boolean(url.search), at: Date.now() });
    }
  });
  await page.route('**/*', r => new URL(r.request().url()).origin === app.origin ? r.continue() : r.abort());
  async function getWorkbook(control, name, sampleName = name) {
    const pending = page.waitForEvent('download');
    await control.click();
    const download = await pending;
    assert.equal(download.suggestedFilename(), name);
    const path = join(directory, name);
    await download.saveAs(path);
    if (process.env.CARDIOSIM_EXPORT_QA) {
      await mkdir(process.env.CARDIOSIM_EXPORT_QA, { recursive: true });
      await download.saveAs(join(process.env.CARDIOSIM_EXPORT_QA, sampleName));
    }
    return Object.fromEntries(Object.entries(unzipSync(await readFile(path))).map(([key, bytes]) => [key, strFromU8(bytes)]));
  }
  const list = page.getByTestId('admin-player');
  const count = page.getByTestId('admin-mistakes');
  const issue = page.getByTestId('admin-problem');
  const reload = page.getByRole('button', { name: 'โหลดใหม่' });
  const isPlayers = url => url.pathname.endsWith('/admin/players');
  const refresh = async () => { await Promise.all([page.waitForResponse(r => isPlayers(new URL(r.url()))), reload.click()]); };
  const waitCount = async n => page.waitForFunction(n => document.querySelector('[data-testid="admin-mistakes"]')?.textContent?.trim() === String(n), n);
  const waitRows = async n => page.waitForFunction(n => document.querySelectorAll('[data-testid="admin-player"]').length === n, n);
  const call = async (url, body, method = 'POST', account = 'kku') => {
    const response = await page.request.fetch(app.origin + '/api/cardiosim/v1' + url, {
      method, data: body, headers: { Origin: app.origin, 'X-Cardiosim-Owner': 'demo:' + account },
    });
    assert.equal(response.status(), 200, url + ': ' + (await response.text()));
  };
  const logIn = account => call('/auth/demo', { account });
  await page.goto(app.origin + '/?backend-admin=1');
  await page.getByText('โปรดเข้าสู่ระบบด้วยบัญชีผู้ดูแล').waitFor();
  await logIn('admin');
  await refresh();
  await page.getByText('ยังไม่มีผู้เล่นที่ส่งข้อมูล').waitFor();
  await logIn('kku');
  await reload.click();
  await page.getByText('เฉพาะผู้ดูแลระบบเท่านั้นที่ดูรายงานนี้ได้').waitFor();

  const event = {
    caseId: 'case-01', stageId: 'ASSESSMENT', kind: 'wrong_target', roundId: 'A',
    attemptId: 'visit-1', itemId: 'stethoscope', targetId: 'wrist',
  };
  const startMs = Date.now() - 20_000;
  const events = [
    event, event, { ...event, kind: 'step_success', targetId: 'chest' },
    { ...event, attemptId: 'visit-2', stageId: 'ECG_PLACEMENT', kind: 'wrong_confirmation', itemId: 'V1:V2', targetId: 'V2:V1' },
    { ...event, caseId: 'case-02', stageId: 'IO_BALANCE', roundId: 'B', itemId: 'iv-intake', targetId: 'output' },
  ].map((e, i) => ({ ...e, eventId: 'test-' + i, atMs: startMs + i * 1000 }));
  await call('/events', { events });
  await call('/progress', {
    roundId: 'A', revision: 0,
    data: { step: 'post', version: 'test', selectedLesson: 1, cursor: 0, reviewed: [], sent: ['pre'],
      preAnswers: { 1: 'ก', 2: 'ง' }, postAnswers: {}, preScore: 0, confidenceBefore: { 1: 0 }, surveyScores: { q10: 4, q2: 1, q1: 3 },
      cases: [{ caseId: 'case-01', durationMs: 12345, attempts: 4, mistakes: 2, hints: 1, score: null }] },
  }, 'PUT');
  await logIn('gmail');
  await call('/progress', {
    roundId: 'C', revision: 0,
    data: { step: 'cases', version: 'test', selectedLesson: 2, cursor: 0, reviewed: [1, 2], sent: ['pre'],
      preAnswers: { 1: 'ข' }, postAnswers: {}, preScore: 1, cases: [] },
  }, 'PUT', 'gmail');
  await logIn('admin');
  await refresh();
  const gmail = list.filter({ hasText: 'gmail@example.invalid' });
  const kku = list.filter({ hasText: 'kku@example.invalid' });
  await kku.waitFor();
  assert.equal(await list.count(), 2, 'Both account types in the overview');
  await waitCount(4);
  assert.equal(await issue.count(), 4);
  assert.match(await issue.first().innerText(), /2 ครั้ง/);
  await issue.first().getByText('ไม่ตรงเงื่อนไข (บันทึกเดิม)', { exact: true }).waitFor();
  await contrast([page.getByRole('heading', { level: 1 }), reload, page.getByRole('link', { name: 'กลับหน้าเกม' }),
    kku.locator('strong'), kku.locator('em'), page.locator('.ca-summary span').first(), page.locator('.ca-summary b').first(),
    issue.first().locator('strong'), issue.first().locator('b')]);
  const ecg = page.locator('.ca-echo');
  assert.equal(await ecg.getAttribute('aria-hidden'), 'true', 'Decorative ECG must not sound like player evidence');
  await screen(page, 'desktop-overview');
  for (const [width, height] of mobileWidths) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, 0));
    await screen(page, 'overview-' + width);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const provider = page.getByRole('group', { name: 'ประเภทบัญชี' });
  const gmailFilter = provider.getByRole('button', { name: 'Gmail', exact: true });
  await gmailFilter.click();
  assert.equal(await gmailFilter.getAttribute('aria-pressed'), 'true');
  await gmail.waitFor();
  assert.equal(await list.count(), 1);
  await waitCount(0);
  const exportRoster = page.getByRole('button', { name: 'ดาวน์โหลดรายชื่อผู้เล่น (.xlsx)', exact: true });
  const filtered = await getWorkbook(exportRoster, 'cardiosim-players.xlsx');
  const names = filtered['xl/worksheets/sheet1.xml'];
  assert.match(names, /gmail@example\.invalid/);
  assert.doesNotMatch(names, /kku@example\.invalid/);
  const kkuFilter = provider.getByRole('button', { name: 'KKU Mail', exact: true });
  await kkuFilter.click();
  assert.equal(await kkuFilter.getAttribute('aria-pressed'), 'true');
  await kku.waitFor();
  assert.equal(await list.count(), 1);
  await waitCount(4);
  await provider.getByRole('button', { name: 'ทั้งหมด', exact: true }).click();
  await waitRows(2);
  const caseChoices = page.getByRole('group', { name: 'เลือกเคส' });
  const case2 = caseChoices.getByRole('button', { name: 'เคส 2', exact: true });
  await case2.click();
  assert.equal(await case2.getAttribute('aria-pressed'), 'true');
  await waitCount(1);
  await issue.getByText('สารน้ำ IV → สารน้ำออก').waitFor();
  await caseChoices.getByRole('button', { name: 'ทุกเคส', exact: true }).click();
  await waitCount(4);
  await page.getByRole('searchbox').fill('nobody');
  await page.getByText('ไม่พบผู้เล่นที่ตรงกับตัวกรอง', { exact: true }).waitFor();
  assert.equal(await list.count(), 0);
  await page.getByRole('searchbox').fill('KKU');
  await kku.waitFor();
  // Use actual keyboard Tab before activating the first roster item. Do not
  // just call locator.focus() and assume the focus indicator paints.
  const wanted = kku;
  for (let i = 0; i < 14 && !await wanted.evaluate(el => document.activeElement === el); i++) {
    await page.keyboard.press('Tab');
  }
  const focus = await wanted.evaluate(el => {
    const style = getComputedStyle(el);
    return { active: document.activeElement === el, match: el.matches(':focus-visible'),
      painted: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2 };
  });
  assert.deepEqual(focus, { active: true, match: true, painted: true }, 'Roster item needs a visible keyboard indicator');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'ca-inspect');
  assert.equal(await wanted.getAttribute('aria-pressed'), 'true');
  const round = page.getByRole('combobox', { name: 'รอบการเล่น' });
  const stage = page.getByRole('combobox', { name: 'กรองเคสและขั้นตอน' });
  const allRounds = await getWorkbook(page.getByRole('button', { name: 'ดาวน์โหลดทุกรอบ (.xlsx)', exact: true }),
    'cardiosim-rounds.xlsx', 'CardioSim-Admin-Example.xlsx');
  assert.match(allRounds['xl/worksheets/sheet1.xml'], /มีเฉพาะเหตุการณ์/);
  assert.match(allRounds['xl/worksheets/sheet2.xml'], /12\.345/);
  // Four actual events in round A (three mistakes, not the two scored penalties);
  // the event-only round B still exports its own 1/1 without raw event history.
  const totalsSheet = allRounds['xl/worksheets/sheet1.xml'];
  for (const [cell, value] of [['L2', 4], ['M2', 3], ['L3', 1], ['M3', 1]]) {
    assert.ok(totalsSheet.includes(`<c r="${cell}"><v>${value}</v></c>`), 'Missing synced count at ' + cell);
  }
  assert.match(allRounds['xl/worksheets/sheet3.xml'], /ก<\/t>/);
  await round.selectOption('A');
  await stage.selectOption({ label: 'เคส 1 · ติดขั้ว ECG' });
  await waitCount(1);
  assert.equal(await issue.count(), 2);
  assert.match(await issue.first().innerText(), /V1 → V2/);
  assert.match(await issue.last().innerText(), /V2 → V1/);
  await page.locator('summary').filter({ hasText: 'ลำดับการเล่น' }).click();
  assert.equal(await page.getByTestId('admin-event').count(), 4);
  await page.getByText('1: ก').waitFor();
  // The learner can jump between survey questions. Both admin views must show
  // the same numeric question order, with the original ratings and no invented answers.
  const surveyPanel = page.locator('.ca-answers').filter({ has: page.getByText('แบบสอบถาม', { exact: true }) });
  const display = await surveyPanel.locator('span').allTextContents();
  const workbook = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    return Array.from(doc.getElementsByTagName('row'), row => Array.from(row.children, cell => cell.textContent))
      .filter(cells => cells[2] === 'ความพึงพอใจ').map(cells => cells.slice(3, 5).map(Number));
  }, allRounds['xl/worksheets/sheet3.xml']);
  assert.deepEqual({ display, workbook }, {
    display: ['q1: 3', 'q2: 1', 'q10: 4'], workbook: [[1, 3], [2, 1], [10, 4]],
  }, 'Survey answers follow question numbers in admin and Excel, not click order');
  if (shots) await page.locator('.ca-scores').screenshot({ path: join(shots, 'survey-question-order.png') });
  assert.match(await page.locator('.ca-scores').innerText(), /คะแนนก่อนเรียน 0/);
  assert.match(await page.locator('.ca-scores').innerText(), /นับผิดในผลเคส 2 ครั้ง.*ไม่คิดคะแนน/);
  await stage.selectOption('');
  await contrast([page.locator('#ca-inspect'), issue.first().locator('strong'), issue.first().locator('b'),
    page.locator('.ca-timeline .ca-wrong').first(), page.locator('.ca-timeline .ca-right').first(), stage]);
  const reduced = await page.evaluate(() => {
    const widgets = [...document.querySelectorAll('[data-testid=admin-dashboard] *')];
    return {
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      lastingAnimations: widgets.filter(w => w.getAnimations().some(a => a.effect?.getComputedTiming().endTime > 120)).length,
    };
  });
  assert.deepEqual(reduced, { reduced: true, lastingAnimations: 0 });
  await page.evaluate(() => scrollTo(0, 0));
  await screen(page, 'desktop-detail');
  for (const [width, height] of [[768, 1024], ...mobileWidths]) {
    await page.setViewportSize({ width, height });
    const back = page.getByRole('button', { name: 'กลับไปดูภาพรวม' });
    await tapInside(page, back, width + ' Overview button');
    await tapInside(page, wanted, width + ' Player button');
    await page.waitForFunction(() => document.activeElement?.id === 'ca-inspect');
    await round.selectOption('A');
    const fitsRound = await round.evaluate(select => {
      const style = getComputedStyle(select);
      const context = document.createElement('canvas').getContext('2d');
      context.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      const available = select.clientWidth - parseFloat(style.paddingInlineStart) -
        parseFloat(style.paddingInlineEnd) - 18; // native select chevron
      const required = context.measureText(select.selectedOptions[0].text).width;
      return { fits: available >= required, available, required };
    });
    assert(fitsRound.fits, width + ': selected round date/time clipped: ' + JSON.stringify(fitsRound));
    const detailCase = page.getByRole('group', { name: 'เลือกเคส' });
    await tapInside(page, detailCase.getByRole('button', { name: 'เคส 2', exact: true }), width + ' Case filter');
    await waitCount(0);
    await tapInside(page, detailCase.getByRole('button', { name: 'ทุกเคส', exact: true }), width + ' Clear case filter');
    await waitCount(3);
    const timeline = page.locator('summary').filter({ hasText: 'ลำดับการเล่น' });
    await tapInside(page, timeline, width + ' Timeline button');
    assert.equal(await page.getByTestId('admin-event').count(), 4);
    await page.locator('#ca-inspect').evaluate(e => e.scrollIntoView({ block: 'start' }));
    await screen(page, 'detail-' + width);
    if (width === 390 && shots) {
      await timeline.evaluate(e => e.scrollIntoView({ block: 'start' }));
      await screen(page, 'timeline-390');
    }
  }
  await round.selectOption('B');
  await waitCount(1);
  assert.equal(await issue.count(), 1);
  await issue.getByText('สารน้ำ IV → สารน้ำออก').waitFor();
  await page.getByRole('button', { name: 'กลับไปดูภาพรวม' }).tap();
  await waitCount(4);
  await page.route(isPlayers, async route => {
    await page.getByText('กำลังโหลดผลการเล่น…', { exact: true }).waitFor();
    assert(await reload.isDisabled(), 'Duplicate refresh should be disabled while loading');
    assert.equal(await list.count(), 0, 'Stale roster should clear during reload');
    await route.fulfill({ status: 500 });
  }, { times: 1 });
  await refresh();
  await page.getByText('โหลดผลการเล่นไม่สำเร็จ กรุณาลองอีกครั้ง').waitFor();
  assert.equal(await list.count(), 0);
  await screen(page, 'retry-error-mobile');
  await refresh();
  await list.first().waitFor();
  const seeded = createBackendStore(dbPath, { scope: 'demo' });
  try {
    for (let i = 0; i < 27; i++) {
      const id = String(i).padStart(2, '0');
      const data = Array.from({ length: i === 0 ? 27 : 1 }, (_, n) => {
        const code = String(n).padStart(2, '0');
        return {
          eventId: 'e-' + code, roundId: 'qa-round-' + code, attemptId: 'visit', atMs: startMs + n,
          caseId: 'case-01', stageId: 'ABC_ASSESSMENT', kind: i === 0 ? 'wrong_target' : 'step_success',
          itemId: 'fixture-' + code, targetId: 'chest',
          ...(i === 0 && n > 0 ? { reason: n === 1 ? 'out_of_order' : 'wrong_target' } : {}),
        };
      });
      seeded.addEvents({ id: 'demo:pager-' + id, email: 'pager-' + id + '@example.invalid', accountType: i % 2 ? 'gmail' : 'kku' }, data);
    }
  } finally { seeded.close(); }
  await refresh();
  await page.getByRole('searchbox').fill('pager-');
  const rosterPages = page.getByRole('group', { name: 'หน้ารายชื่อผู้เล่น' });
  await rosterPages.getByText('1–25 จาก 27', { exact: true }).waitFor();
  await waitRows(25);
  const backToLoaded = 'กลับหน้าที่ดูล่าสุด';
  // An ordinary failed page request must not trap the admin at Retry, force
  // them to edit their search, or refetch the already loaded page.
  await page.route(isPlayers, route => {
    assert.equal(route.request().postDataJSON().offset, 25);
    return route.fulfill({ status: 503 });
  }, { times: 1 });
  await rosterPages.getByRole('button', { name: 'ถัดไป' }).click();
  await page.locator('.ca-roster').getByRole('alert').waitFor();
  assert.equal(await list.count(), 0, 'Do not show page 1 as if it were page 2');
  const rosterBeforeBack = reportRequests.length;
  await page.locator('.ca-roster').getByRole('button', { name: backToLoaded }).click();
  await rosterPages.getByText('1–25 จาก 27', { exact: true }).waitFor();
  assert.equal(await page.getByRole('searchbox').inputValue(), 'pager-');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'ค้นหาอีเมล');
  assert.equal(reportRequests.length, rosterBeforeBack);
  await rosterPages.getByRole('button', { name: 'ถัดไป' }).click();
  await rosterPages.getByText('26–27 จาก 27', { exact: true }).waitFor();
  await waitRows(2);
  await waitCount(27);
  await rosterPages.getByRole('button', { name: 'ก่อนหน้า' }).click();
  await list.filter({ hasText: 'pager-00@example.invalid' }).click();
  await issue.getByText('ผิดลำดับ', { exact: true }).waitFor();
  await issue.getByText('ไม่ตรงเงื่อนไข (บันทึกเดิม)', { exact: true }).waitFor();
  const issuePages = page.getByRole('group', { name: 'หน้ารายการจุดที่พลาด' });
  await issuePages.getByRole('button', { name: 'ถัดไป' }).click();
  await issuePages.getByText('13–24 จาก 27', { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="admin-problem"]').length === 12);
  await waitCount(27);
  await page.locator('summary').filter({ hasText: 'ลำดับการเล่น' }).click();
  const eventPages = page.getByRole('group', { name: 'หน้าลำดับการเล่น' });
  const reportDetail = url => url.pathname === '/api/cardiosim/v1/admin/player';
  let failedPage = false, rateTime = 0;
  await page.route(reportDetail, r => {
    const body = r.request().postDataJSON();
    if (body?.playerId === 'demo:pager-00' && body?.eventOffset === 25) {
      if (!failedPage) {
        failedPage = true;
        return r.fulfill({ status: 500, json: { error: 'synthetic_unavailable' } });
      }
      if (!rateTime) {
        rateTime = Date.now();
        return r.fulfill({ status: 429, headers: { 'Retry-After': '3' }, json: { error: 'report_rate_limited' } });
      }
    }
    return r.fallback();
  });
  await eventPages.getByRole('button', { name: 'ถัดไป' }).click();
  const timelineError = page.locator('details.ca-toggle').filter({ hasText: 'ลำดับการเล่น' });
  await timelineError.getByRole('alert').waitFor();
  assert(failedPage);
  if (shots) {
    await page.setViewportSize({ width: 390, height: 844 });
    await timelineError.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await screen(page, 'private-report-scoped-retry');
  }
  // A 500 has no cooldown. Its first Retry intentionally hits the synthetic
  // 429 so we can exercise an uncached page without manipulating application state.
  assert(!(await timelineError.getByRole('button', { name: 'ลองอีกครั้ง', exact: true }).isDisabled()));
  await timelineError.getByRole('button', { name: 'ลองอีกครั้ง', exact: true }).click();
  const cooldown = page.getByTestId('admin-report-cooldown');
  const timelineRetry = timelineError.getByRole('button', { name: 'ลองอีกครั้ง', exact: true });
  const issueNext = issuePages.getByRole('button', { name: 'ถัดไป' });
  await cooldown.getByText('ระบบกำลังจำกัดการเรียกรายงาน', { exact: true }).waitFor();
  assert(await timelineRetry.isDisabled());
  assert(await reload.isDisabled());
  const triedSibling = !(await issueNext.isDisabled());
  if (triedSibling) await issueNext.click();
  if (shots) {
    await cooldown.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await screen(page, 'report-cooldown');
  }
  await cooldown.waitFor({ state: 'detached' });
  assert(rateTime > 0 && !reportRequests.some(r => r.at > rateTime && r.at < rateTime + 2500),
    'A scope sharing the admin cooldown must not contact the server while waiting');
  assert.equal(await page.getByRole('searchbox').inputValue(), 'pager-');
  await page.waitForFunction(() => document.getElementById('ca-inspect')?.textContent?.trim() === 'pager-00@example.invalid');
  await timelineRetry.click();
  await eventPages.getByText('26–27 จาก 27', { exact: true }).waitFor();
  await page.getByTestId('admin-event').filter({ hasText: 'fixture-26' }).waitFor();
  if (triedSibling) {
    await page.locator('.ca-issues').getByRole('button', { name: 'ลองอีกครั้ง', exact: true }).click();
    await issuePages.getByText('25–27 จาก 27', { exact: true }).waitFor();
  }
  await waitCount(27);
  console.log('PASS scoped and sibling report cooldown hold 429 Retry-After and retain prior selections');

  const roundPages = page.getByRole('group', { name: 'หน้ารอบการเล่น' });
  await roundPages.getByRole('button', { name: 'ถัดไป' }).click();
  await roundPages.getByText('26–27 จาก 27', { exact: true }).waitFor();
  // The same recovery must work in the reverse direction. Page two stays
  // selected, with the same player's round list, without another report call.
  await page.route(reportDetail, route => {
    assert.equal(route.request().postDataJSON().roundOffset, 0);
    return route.fulfill({ status: 503 });
  }, { times: 1 });
  await roundPages.getByRole('button', { name: 'ก่อนหน้า' }).click();
  const roundPageError = page.getByTestId('admin-player-detail');
  await roundPageError.getByRole('alert').waitFor();
  assert.equal(await round.count(), 0);
  if (shots) {
    await roundPageError.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await screen(page, 'admin-return-to-loaded-round-page');
  }
  const detailBeforeBack = reportRequests.length;
  await roundPageError.getByRole('button', { name: backToLoaded }).click();
  await roundPages.getByText('26–27 จาก 27', { exact: true }).waitFor();
  assert.equal(await page.locator('#ca-inspect').innerText(), 'pager-00@example.invalid');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'รอบการเล่น');
  assert.equal(reportRequests.length, detailBeforeBack);
  console.log('PASS failed roster and round paging restores the last loaded page without another report request');
  // The list was loaded when round 27 had only events. A learner sync before
  // selection must appear in the scoped report, not the earlier picker data.
  const round27 = round.locator('option[value="qa-round-26"]');
  assert.match(await round27.textContent(), /มีเฉพาะเหตุการณ์/);
  const laterSave = createBackendStore(dbPath, { scope: 'demo' });
  try {
    laterSave.putRound({ id: 'demo:pager-00', email: 'pager-00@example.invalid', accountType: 'kku' }, {
      roundId: 'qa-round-26', revision: 0,
      data: { step: 'post', version: 'test', selectedLesson: 1, cursor: 0, reviewed: [], sent: ['pre'],
        preAnswers: { 1: 'ง' }, postAnswers: {}, preScore: 9, cases: [] },
    });
  } finally { laterSave.close(); }
  await round.selectOption('qa-round-26');
  await page.locator('summary').filter({ hasText: 'ลำดับการเล่น (1 เหตุการณ์)' }).waitFor();
  const scorePanel = page.locator('.ca-scores');
  await scorePanel.getByText('1: ง', { exact: true }).waitFor();
  assert.match(await scorePanel.innerText(), /คะแนนก่อนเรียน 9/);
  assert.match(await scorePanel.locator('summary').innerText(), /รอบ 27/);
  assert.doesNotMatch(await round27.textContent(), /มีเฉพาะเหตุการณ์/);
  console.log('PASS admin selected later round shows one coherent snapshot after a learner sync, retaining its stable round number');
  const exportRound = page.getByRole('button', { name: 'ดาวน์โหลดรอบนี้ (.xlsx)', exact: true });
  if (shots) {
    await page.setViewportSize({ width: 390, height: 844 });
    await exportRound.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await screen(page, 'excel-export-mobile');
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  const one = await getWorkbook(exportRound, 'cardiosim-rounds.xlsx');
  assert.match(one['xl/worksheets/sheet1.xml'], /<c r="B2"><v>27<\/v><\/c>/);
  assert.match(one['xl/worksheets/sheet1.xml'], /<c r="F2"><v>9<\/v><\/c>/);
  assert.doesNotMatch(one['xl/worksheets/sheet1.xml'], /r="A3"/);
  assert.match(one['xl/worksheets/sheet3.xml'], /ง<\/t>/);
  const all = await getWorkbook(exportRoster, 'cardiosim-players.xlsx');
  assert.match(all['xl/worksheets/sheet1.xml'], /pager-26@example\.invalid/);
  assert.doesNotMatch(all['xl/worksheets/sheet1.xml'], /gmail@example\.invalid/);
  console.log('PASS Excel downloads match roster filters across pages and isolate the selected round');

  // Revoke the visible report's role via the shared browser cookie without a
  // focus/navigation signal. A periodic session check must remove the old report.
  await page.bringToFront();
  await page.evaluate(() => {
    window.__qaVisibilityChanges = 0;
    document.addEventListener('visibilitychange', () => window.__qaVisibilityChanges++);
  });
  await logIn('gmail');
  await page.getByText('เฉพาะผู้ดูแลระบบเท่านั้นที่ดูรายงานนี้ได้').waitFor({ timeout: 50_000 });
  assert.equal(await list.count(), 0);
  assert.equal(await page.getByRole('searchbox').count(), 0);
  assert.equal(await page.getByTestId('admin-event').count(), 0);
  assert.equal(await page.evaluate(() => window.__qaVisibilityChanges), 0);
  await page.evaluate(() => scrollTo(0, 0));
  await screen(page, 'admin-report-blocked');
  assert(reportRequests.length > 12 && reportRequests.every(r => r.method === 'POST' && !r.hasQuery),
    'Report filters and identifiers must stay out of browser URLs');
  await page.getByRole('link', { name: 'กลับหน้าเกม' }).tap();
  await page.waitForURL(app.origin + '/?backend=1');
  assert.deepEqual(errors, []);
  console.log('PASS admin: real synthetic sessions, two providers, case and round filters, scoped counts, no overflow, contrast, keyboard focus, reduced motion, 44px measured touch targets at portrait and short landscape, paging, scoped retry, session revalidation and POST-only private report filters.');
} finally {
  await browser?.close();
  await app.close();
  await rm(directory, { recursive: true, force: true });
}
