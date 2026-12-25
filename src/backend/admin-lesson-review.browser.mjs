// Exercise lesson marking, account sync, the Admin detail and real XLSX downloads on loopback fixtures.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
import { unzipSync, strFromU8 } from 'fflate';
import { createBackendStore } from '../../server/backend-store.mjs';
import { startPrototype } from '../../server/backend-demo.mjs';

const dir = await mkdtemp(join(tmpdir(), 'cardiosim-reviewed-')), dbPath = join(dir, 'synthetic.sqlite');
const store = createBackendStore(dbPath), evidence = process.env.CARDIOSIM_LESSON_EXPORT_EVIDENCE;
let app, browser;
try {
  const user = { id: 'demo:kku', email: 'kku@example.invalid', accountType: 'kku' };
  for (const [roundId, step, reviewed] of [['partial', 'lessons', [6]], ['none', 'pre', []]]) {
    store.putRound(user, { roundId, revision: 0, data: { version: 'final-1', step, cursor: 0, selectedLesson: 2,
      reviewed, sent: [], preAnswers: {}, postAnswers: {}, cases: [] } });
  }
  store.addEvents(user, [{ eventId: 'visit', roundId: 'events-only', caseId: 'case-01', stageId: 'ASSESSMENT',
    kind: 'step_success', atMs: 1700000000000 }]);
  app = await startPrototype({ dbPath });
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_CHROMIUM || undefined, args: ['--disable-webgl'] });
  const signIn = async (name, viewport) => {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    page.setDefaultTimeout(12000);
    await page.route('**/*', route => new URL(route.request().url()).origin === app.origin ? route.continue() : route.abort());
    await page.goto(app.origin + '/?backend=1');
    await page.locator('[data-backend-fixture="' + name + '"]').click();
    if (name !== 'admin') await page.locator('[data-name-later]').click();
    await (name === 'admin' ? page.getByTestId('admin-dashboard') : page.locator('[data-backend-restore]')).waitFor();
    return page;
  };
  const learner = await signIn('kku', { width: 390, height: 844 });
  await learner.locator('[data-backend-restore]').click();
  await learner.locator('.backend-history li').filter({ hasText: 'บทเรียน · บทที่ 2' }).getByRole('button').click();
  const saved = learner.waitForResponse(r => r.url().endsWith('/progress') && r.request().method() === 'PUT'
    && r.request().postDataJSON().data.reviewed.includes(2) && r.ok());
  await learner.getByRole('button', { name: 'บันทึกว่าอ่านหัวข้อนี้แล้ว' }).click();
  await saved;
  assert.deepEqual([...store.rounds(user.id).find(r => r.roundId === 'partial').data.reviewed].sort(), [2, 6]);
  const admin = await signIn('admin', { width: 1280, height: 800 });
  await admin.getByTestId('admin-player').filter({ hasText: user.email }).click();
  const picker = admin.getByRole('combobox', { name: 'รอบการเล่น' });
  const area = admin.locator('.ca-scores');
  const count = 'จำนวนบทที่บันทึกว่าทบทวนแล้ว', ids = 'หมายเลขบทที่บันทึกว่าทบทวนแล้ว';
  async function download(button, filename) {
    const [file] = await Promise.all([admin.waitForEvent('download'), area.getByRole('button', { name: button }).click()]);
    assert.equal(file.suggestedFilename(), 'cardiosim-rounds.xlsx');
    if (evidence) { await mkdir(evidence, { recursive: true }); await file.saveAs(join(evidence, filename)); }
    const xml = strFromU8(unzipSync(await readFile(await file.path()))['xl/worksheets/sheet1.xml']);
    return admin.evaluate(({ xml, count, ids }) => {
      const rows = [...new DOMParser().parseFromString(xml, 'application/xml').querySelectorAll('row')];
      const column = header => [...rows[0].children].find(c => c.textContent === header)?.getAttribute('r').replace(/\d+$/, '');
      const cols = [column(count), column(ids)];
      if (!cols.every(Boolean)) throw Error('Missing reviewed lesson columns in downloaded round summary');
      return rows.slice(1).map(row => cols.map(col => {
        const cell = row.querySelector('[r="' + col + row.getAttribute('r') + '"]');
        return cell ? (cell.hasAttribute('t') ? cell.textContent : Number(cell.textContent)) : null;
      }));
    }, { xml, count, ids });
  }
  await picker.selectOption('partial');
  await area.getByText(/บทเรียนที่ทบทวน: (2, 6|6, 2)/).waitFor();
  assert.deepEqual(await download('ดาวน์โหลดรอบนี้ (.xlsx)', 'selected.xlsx'), [[2, '2, 6']]);
  await picker.selectOption('');
  assert.deepEqual(await download('ดาวน์โหลดทุกรอบ (.xlsx)', 'all.xlsx'), [[2, '2, 6'], [0, null], [null, null]]);
  console.log('PASS: learner marks a lesson at 390px and syncs; admin sees matching lessons at 1280px and downloads selected/all XLSX. Zero reviewed differs from no progress snapshot.');
} finally {
  try { await browser?.close(); } finally {
    try { await app?.close(); } finally { store.close(); await rm(dir, { recursive: true, force: true }); }
  }
}
