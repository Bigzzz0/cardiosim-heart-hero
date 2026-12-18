// Run against the local demo only: visits with synced evidence, not starts inferred from a score.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { unzipSync, strFromU8 } from 'fflate';
import { startPrototype } from '../../server/backend-demo.mjs';

const app = await startPrototype(), evidence = process.env.CARDIOSIM_VISIT_EVIDENCE;
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(10_000);
  await page.route('**/*', route => new URL(route.request().url()).origin === app.origin ? route.continue() : route.abort());
  const api = app.origin + '/api/cardiosim/v1';
  const login = async account => assert.equal((await page.request.post(api + '/auth/demo', {
    data: { account }, headers: { Origin: app.origin },
  })).status(), 200);
  const headers = user => ({ Origin: app.origin, 'X-Cardiosim-Owner': 'demo:' + user });
  const save = async (roundId, cases) => assert.equal((await page.request.put(api + '/progress', {
    headers: headers('kku'), data: { roundId, revision: 0, data: { step: 'cases', cursor: 0, selectedLesson: 1,
      reviewed: [], version: 'synthetic', sent: [], preAnswers: {}, postAnswers: {}, cases } },
  })).status(), 200);
  const action = (roundId, caseId, eventId, attemptId) => ({ roundId, caseId, eventId, ...(attemptId ? { attemptId } : {}),
    kind: 'step_success', stageId: 'ASSESSMENT', itemId: 'bp', targetId: 'arm', atMs: 1700000000000 });
  async function events(user, rows) {
    const res = await page.request.post(api + '/events', { headers: headers(user), data: { events: rows } });
    assert.equal(res.status(), 200);
  }
  await login('kku');
  await save('round-a', [{ caseId: 'case-01', durationMs: 14000, attempts: 13, mistakes: 1, hints: 0, score: 95 }]);
  await events('kku', [
    ...Array.from({ length: 25 }, (_, i) => action('round-a', 'case-01', 'a' + i, 'reused')),
    action('round-a', 'case-01', 'a25', 'second'), action('round-a', 'case-01', 'a26'),
    action('round-a', 'case-02', 'a27'), action('round-a', 'case-02', 'a28'),
    action('round-b', 'case-02', 'b1', 'reused'), action('round-b', 'case-02', 'b2', 'reused'),
  ]);
  await save('round-c', []);
  await login('gmail'); await events('gmail', [action('round-a', 'case-01', 'extra', 'unrelated')]);
  await login('admin');
  await page.goto(app.origin + '/?backend-admin=1');
  await page.getByTestId('admin-player').filter({ hasText: 'kku@example.invalid' }).click();
  const picker = page.getByRole('combobox', { name: 'รอบการเล่น' });
  const box = page.locator('.ca-scores');
  await picker.selectOption('round-a');
  await box.getByText('เคส 1 · ระบุได้ 2 ครั้ง · อีก 1 เหตุการณ์ไม่ระบุครั้งที่เข้า', { exact: true }).waitFor();
  await box.getByText('เคส 2 · ยังระบุจำนวนครั้งไม่ได้ · อีก 2 เหตุการณ์ไม่ระบุครั้งที่เข้า', { exact: true }).waitFor();
  assert.match(await box.innerText(), /การกระทำในผลเคส 13 ครั้ง/);
  if (evidence) {
    await mkdir(evidence, { recursive: true });
    await box.screenshot({ path: join(evidence, 'case-visits-390.png') });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await picker.selectOption('round-b');
  await box.getByText('เคส 2 · ระบุได้ 1 ครั้ง', { exact: true }).waitFor();
  assert.doesNotMatch(await box.innerText(), /การกระทำในผลเคส|เคส 1 ·/);
  async function workbook(single, rows) {
    const button = box.getByRole('button', { name: single ? 'ดาวน์โหลดรอบนี้ (.xlsx)' : 'ดาวน์โหลดทุกรอบ (.xlsx)' });
    const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
    const xml = strFromU8(unzipSync(await readFile(await file.path()))['xl/worksheets/sheet1.xml']);
    const tail = await page.evaluate(xml => [...new DOMParser().parseFromString(xml, 'application/xml').querySelectorAll('row')]
      .map(r => ['Q', 'R', 'S', 'T'].map(col => {
        const c = r.querySelector('[r="' + col + r.getAttribute('r') + '"]');
        return [c.textContent, c.getAttribute('t')];
      })), xml);
    assert.deepEqual(tail.shift().map(([s]) => s), ['เคส 1', 'เคส 2'].flatMap(s => [s + ': ครั้งที่เข้าเคสที่ระบุได้จากเหตุการณ์ซิงก์',
      s + ': เหตุการณ์ซิงก์ที่ไม่ระบุครั้งที่เข้า']));
    assert.deepEqual(tail, rows.map(r => r.map(n => [String(n), null])));
    if (evidence) await file.saveAs(join(evidence, single ? 'case-visits-selected.xlsx' : 'case-visits-all.xlsx'));
  }
  await workbook(true, [[0, 0, 1, 0]]);
  await picker.selectOption('round-c');
  await box.getByText('ยังไม่มีเหตุการณ์ที่ซิงก์สำหรับนับครั้งที่เข้าเคส').waitFor();
  await picker.selectOption('');
  await workbook(false, [[2, 1, 0, 2], [0, 0, 1, 0], [0, 0, 0, 0]]);
  console.log('PASS: 390px/1440px Chromium, 2 XLSX downloads; counted deduplicated identifiable visits beyond page one, isolated user/round/case, legacy-only and mixed events, no guessing from scores.');
} finally { await browser?.close(); await app.close(); }
