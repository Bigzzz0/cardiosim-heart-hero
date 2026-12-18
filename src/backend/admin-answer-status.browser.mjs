// Local synthetic study data only. Classify answers by actual stage submission, never by count/score.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { strFromU8, unzipSync } from 'fflate';
import { startPrototype } from '../../server/backend-demo.mjs';

const app = await startPrototype();
const evidence = process.env.CARDIOSIM_ANSWER_EVIDENCE;
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(10000);
  await page.route('**/*', route => new URL(route.request().url()).origin === app.origin ? route.continue() : route.abort());
  if (evidence) await mkdir(evidence, { recursive: true });
  const api = app.origin + '/api/cardiosim/v1';
  const login = async account => assert.equal((await page.request.post(api + '/auth/demo', {
    data: { account }, headers: { Origin: app.origin },
  })).status(), 200);
  await login('kku');
  const quiz = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, 'ก']));
  const confidence = value => Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, value]));
  const first = { step: 'survey', cursor: 9, selectedLesson: 1, reviewed: [], version: 'synthetic',
    sent: ['pre', 'before', 'post', 'after'], preAnswers: quiz, postAnswers: { ...quiz, 1: 'ข' }, preScore: 0, postScore: 6,
    confidenceBefore: confidence(0), confidenceAfter: confidence(7), surveyScores: { q1: 3 }, cases: [] };
  const second = { step: 'pre', cursor: 9, selectedLesson: 1, reviewed: [], version: 'synthetic',
    sent: [], preAnswers: quiz, postAnswers: {}, cases: [] };
  const blank = { ...second, step: 'after', cursor: 16, confidenceAfter: {} };
  const unknown = { ...second, step: 'survey', cursor: 2 };
  for (const [roundId, data] of [['submitted', first], ['draft', second],
    ['blank', { ...blank, preAnswers: {} }], ['unknown', { ...unknown, preAnswers: {} }]]) {
    assert.equal((await page.request.put(api + '/progress', { data: { roundId, revision: 0, data },
      headers: { Origin: app.origin, 'X-Cardiosim-Owner': 'demo:kku' } })).status(), 200);
  }
  await login('admin');
  await page.goto(app.origin + '/?backend-admin=1');
  await page.getByTestId('admin-player').click();
  async function sheet(control, filename) {
    const [file] = await Promise.all([page.waitForEvent('download'), control.click()]);
    assert.equal(file.suggestedFilename(), 'cardiosim-rounds.xlsx');
    if (evidence) await file.saveAs(join(evidence, filename));
    const xml = strFromU8(unzipSync(await readFile(await file.path()))['xl/worksheets/sheet3.xml']);
    return page.evaluate(xml => [...new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('row')]
      .map(row => [...row.children].map(cell => cell.textContent)), xml);
  }
  const all = await sheet(page.getByRole('button', { name: 'ดาวน์โหลดทุกรอบ (.xlsx)' }), 'all-rounds.xlsx');
  const header = all.shift();
  assert.equal(header[5], 'สถานะการส่งแบบประเมิน', 'Answers sheet must distinguish saved answers from submitted instruments');
  const sent = 'ส่งแล้ว', pending = 'ยังไม่มีบันทึกการส่ง';
  assert.equal(all.length, 65, 'One row per actual answer: 54 submitted plus 11 saved-only');
  assert.ok(all.every(row => row[5] === (row[1] === '1' && row[2] !== 'ความพึงพอใจ' ? sent : pending)));
  assert.deepEqual(all.find(row => row[2] === 'ความมั่นใจก่อน').slice(3), ['1', '0', sent]);
  const picker = page.getByRole('combobox', { name: 'รอบการเล่น' });
  const panel = name => page.locator('.ca-answers').filter({ has: page.getByText(name, { exact: true }) });
  const savedPosition = text => page.locator('.ca-scores').getByText(text, { exact: true }).waitFor();
  await picker.selectOption('submitted');
  await savedPosition('ขั้นล่าสุด: แบบสอบถาม · ข้อที่ 10 · บันทึกคำตอบแล้ว 1 ข้อ');
  for (const title of ['คำตอบก่อนเรียน', 'คำตอบหลังเรียน', 'ความมั่นใจก่อนเรียน', 'ความมั่นใจหลังเรียน']) {
    await panel(title).getByText(sent, { exact: true }).waitFor();
  }
  await panel('แบบสอบถาม').getByText(pending, { exact: true }).waitFor();
  if (evidence) await page.locator('.ca-scores').screenshot({ path: join(evidence, 'answer-status-mobile.png') });
  await picker.selectOption('draft');
  await savedPosition('ขั้นล่าสุด: ทดสอบก่อนเรียน · ข้อที่ 10 · บันทึกคำตอบแล้ว 10 ข้อ');
  await panel('คำตอบก่อนเรียน').getByText(pending, { exact: true }).waitFor();
  assert.equal(await page.locator('.ca-answers').count(), 1);
  const selected = await sheet(page.getByRole('button', { name: 'ดาวน์โหลดรอบนี้ (.xlsx)' }), 'draft-only.xlsx');
  assert.deepEqual(selected.slice(1), all.filter(row => row[1] === '2'));
  await picker.selectOption('blank');
  await savedPosition('ขั้นล่าสุด: ประเมินหลังเรียน · ข้อที่ 17 · บันทึกคำตอบแล้ว 0 ข้อ');
  await picker.selectOption('unknown');
  await savedPosition('ขั้นล่าสุด: แบบสอบถาม · ข้อที่ 3 · บันทึกนี้ไม่ระบุข้อมูลคำตอบ');
  console.log('PASS: current questionnaire position is separate from answers saved; empty and missing maps differ.');
  console.log('PASS: actual Chromium admin UI and 2 XLSX downloads; all 5 instrument groups, identical complete quiz submitted vs not submitted, zero preserved, selected round isolated.');
} finally { await browser?.close(); await app.close(); }
