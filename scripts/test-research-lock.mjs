// Local UI integration only: disposable browser profile, synthetic key and synthetic local/account/Guest records.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const temp = await mkdtemp(join(await realpath(tmpdir()), 'cardiosim-research-ui-'));
const key = Buffer.alloc(32, 21);
let server, browser;
try {
  server = await createServer({ envDir: temp, cacheDir: join(temp, 'cache'),
    define: { 'import.meta.env.VITE_CARDIOSIM_ADMIN_HASH': JSON.stringify(createHash('sha256').update(key).digest('hex')) },
    server: { host: '127.0.0.1', port: 0, open: false, watch: null, hmr: false } });
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY, downloadsPath: temp });
  const page = await browser.newPage({ acceptDownloads: true });
  page.setDefaultTimeout(9000);
  await page.goto(new URL('?research=1', server.resolvedUrls.local[0]).href);
  await page.evaluate(async () => {
    const { saveRound, start, rounds } = await import('/src/course/session.ts');
    const { ownerOf, guestOwner } = await import('/src/backend/session.ts');
    const account = ownerOf('synthetic-account');
    for (const [id, owner, day] of [
      ['local-first', 'SYNTHETIC-ONLY', 1], ['local-last', 'SYNTHETIC-ONLY', 3],
      ['local-middle', 'SECOND-LOCAL', 2], ['old-empty-id', '', 1], ['account', account, 4], ['guest', guestOwner, 5],
    ]) {
      const row = start({ studentId: owner, name: 'Test learner', institution: 'Test' });
      if (id === 'local-last') {
        const stage = { stage: 1, mistakes: 2, hints: 0, attempts: 3, score: 94, durationMs: 1200, practice: ['ตัวอย่าง'] };
        const result = { caseId: 'case-01', completedAt: row.created, durationMs: 1200, attempts: 3,
          mistakes: 2, hints: 0, findings: [], clinicalStatus: 'simulation', demoScore: 94, scoreStatus: 'demo',
          stages: [stage], originalStages: [stage], retries: [{ ...stage, completedAt: row.created }],
          practiceAnswers: ['ตัวอย่าง'], starts: [{ mission: 'PATIENT_INFORMATION', responses: { draft: 'local replay fixture' } }] };
        row.telemetry.gameResult = result;
        row.telemetry.caseResults = { 'case-01': result, 'case-02': { ...result, caseId: 'case-02' } };
      }
      await saveRound({ ...row, id, updated: `2020-01-0${day}T00:00:00Z` }, null, { skipBackend: true });
    }
    const unclassified = start({ studentId: 'SYNTHETIC-UNCLASSIFIED', name: 'Synthetic fixture' });
    delete unclassified.owner;
    await saveRound(unclassified, null, { skipBackend: true });
    if ((await rounds(account))[0]?.id !== 'account' || (await rounds(guestOwner))[0]?.id !== 'guest' ||
        (await rounds('')).length !== 0) throw new Error('Explicit account/Guest or missing-owner lookup changed');

    // Observe which payloads a normal research unlock actually requests; an
    // output-only assertion would also pass if the UI read everything first.
    window.roundPayloadReads = [];
    window.selectedFileReads = [];
    const readFile = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      window.selectedFileReads.push(this.size);
      return readFile.call(this);
    };
    for (const prototype of [IDBObjectStore.prototype, IDBIndex.prototype]) {
      const getAll = prototype.getAll;
      prototype.getAll = function (query, ...rest) {
        if (this.name === 'rounds' || this.name === 'owner') window.roundPayloadReads.push([this.name, query ?? null]);
        return getAll.call(this, query, ...rest);
      };
    }
  });
  const chooser = page.getByLabel('ไฟล์กุญแจ');
  async function chooseKey(buffer = key) {
    const pending = page.waitForEvent('filechooser');
    await chooser.click();
    await (await pending).setFiles({ name: 'fixture.key', mimeType: 'application/octet-stream', buffer });
  }
  const lock = page.getByRole('button', { name: 'ล็อกข้อมูลวิจัย' });
  const csv = page.getByRole('button', { name: 'ดาวน์โหลด CSV' });
  const json = page.getByRole('button', { name: 'ดาวน์โหลด JSON' });
  const assertLocked = async () => {
    await page.getByText('ล็อกแล้ว เลือกไฟล์กุญแจอีกครั้งเพื่อส่งออกข้อมูล').waitFor();
    assert.equal(await csv.count() + await json.count(), 0);
    assert.equal(await chooser.inputValue(), '');
  };
  for (const size of [0, 31, 33, 4096]) {
    await chooseKey(Buffer.alloc(size));
    await page.getByText('ไฟล์กุญแจต้องมีขนาด 32 ไบต์ ระบบไม่ได้อ่านเนื้อหาไฟล์ที่เลือก').waitFor();
    assert.equal(await csv.count() + await json.count(), 0);
    assert.equal(await chooser.inputValue(), '');
  }
  assert.deepEqual(await page.evaluate(() => [window.selectedFileReads, window.roundPayloadReads]), [[], []]);
  // Size is only a preflight; a different valid-size key must still be checked.
  await chooseKey(Buffer.alloc(32, 22));
  await page.getByText('ไฟล์กุญแจไม่ตรงกับเครื่องที่ตั้งค่า').waitFor();
  assert.deepEqual(await page.evaluate(() => [window.selectedFileReads, window.roundPayloadReads]), [[32], []]);
  await chooseKey();
  await page.getByText('พบ 4 รอบในเบราว์เซอร์นี้').waitFor();
  assert.deepEqual(await page.evaluate(() => window.selectedFileReads), [32, 32]);
  assert.deepEqual(await page.evaluate(() => window.roundPayloadReads),
    [['owner', ''], ['owner', 'SECOND-LOCAL'], ['owner', 'SYNTHETIC-ONLY']]);
  for (const [format, button] of [['csv', csv], ['json', json]]) {
    const confirm = page.waitForEvent('dialog').then(dialog => dialog.accept());
    const result = page.waitForEvent('download');
    await button.click();
    await confirm;
    const download = await result;
    assert.ok(download.suggestedFilename().endsWith('.' + format));
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    const content = Buffer.concat(chunks).toString();
    if (format === 'json') {
      const rows = JSON.parse(content);
      assert.deepEqual(rows.map(row => row.id), ['local-last', 'local-middle', 'local-first', 'old-empty-id']);
      const { gameResult, caseResults } = rows[0].telemetry;
      for (const result of [gameResult, caseResults['case-01'], caseResults['case-02']]) {
        assert.equal(Object.hasOwn(result, 'starts'), false);
        assert.equal(result.originalStages[0].mistakes, 2);
        assert.equal(result.stages[0].attempts, 3);
        assert.deepEqual(result.retries[0].practice, ['ตัวอย่าง']);
        assert.equal(result.retries[0].hints, 0);
      }
      // Export must not change the local saved state needed for a later retry.
      assert.equal(await page.evaluate(async () => {
        const { rounds } = await import('/src/course/session.ts');
        return (await rounds('SYNTHETIC-ONLY'))[0].telemetry.gameResult.starts[0].responses.draft;
      }), 'local replay fixture');
    } else {
      assert.ok(!content.includes('local replay fixture'));
      assert.equal(content.split('\r\n').length, 5); // header + 4 local rounds
      assert.ok(content.includes('"SYNTHETIC-ONLY"') && content.includes('"SECOND-LOCAL"'));
      assert.ok(!content.includes('synthetic-account') && !content.includes('cardiosim-guest:prototype') &&
        !content.includes('SYNTHETIC-UNCLASSIFIED'));
    }
  }
  await lock.click();
  await assertLocked();
  assert.ok(await chooser.evaluate(element => element === document.activeElement));

  // Headless Chromium has no OS tab switcher. Exercise the page-visibility
  // event pair directly; returning to a visible document must not reopen it.
  await chooseKey();
  await csv.waitFor();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await assertLocked();
  await chooseKey();
  await csv.waitFor();
  await page.goto(server.resolvedUrls.local[0]);
  await page.goBack();
  await chooser.waitFor();
  assert.equal(await csv.count() + await json.count(), 0);

  // Give the user time to cancel an ordinary slow read of the synthetic file.
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      const result = await read.call(this);
      await new Promise(resolve => { window.finishFixtureRead = resolve; });
      return result;
    };
  });
  await chooseKey();
  await page.waitForFunction(() => typeof window.finishFixtureRead === 'function');
  await lock.click();
  await page.evaluate(() => window.finishFixtureRead());
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await assertLocked();
  // A shared foreground tab should stop offering exports when the operator
  // leaves it unattended. Test the real page using Chromium's virtual clock.
  await page.clock.install();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await chooseKey();
  await csv.waitFor();
  const extend = page.getByRole('button', { name: 'ต่อเวลาอีก 5 นาที' });
  const warning = page.getByRole('status').filter({ hasText: 'หน้าวิจัยจะล็อกภายใน 1 นาที' });
  const idleLocked = page.getByRole('status').filter({ hasText: 'ไม่มีการใช้งาน 5 นาที' });
  await page.clock.fastForward(241_000);
  await warning.waitFor();
  if (process.env.CARDIOSIM_RESEARCH_IDLE_SHOT) {
    await page.screenshot({ path: process.env.CARDIOSIM_RESEARCH_IDLE_SHOT, animations: 'disabled' });
  }
  await extend.focus();
  await extend.press('Enter');
  await page.getByText('พบ 4 รอบในเบราว์เซอร์นี้').waitFor();
  await page.clock.fastForward(241_000);
  await warning.waitFor();
  // A keyboard user reading or navigating the page also gets more time.
  await page.keyboard.press('Tab');
  await page.getByText('พบ 4 รอบในเบราว์เซอร์นี้').waitFor();
  await extend.focus();
  await page.clock.fastForward(301_000);
  await idleLocked.waitFor();
  assert.equal(await csv.count() + await json.count(), 0);
  assert.ok(await chooser.evaluate(el => el === document.activeElement));

  // An accepted native dialog need not imply a still-current key. Model the
  // wall time spent inside a suspended browser prompt, then return its real answer.
  await chooseKey();
  await csv.waitFor();
  let lateDownloads = 0;
  const downloaded = () => { lateDownloads++; };
  page.on('download', downloaded);
  await page.evaluate(() => {
    const confirm = window.confirm.bind(window);
    window.confirm = message => {
      const result = confirm(message);
      const afterIdle = Date.now() + 301_000;
      Date.now = () => afterIdle;
      return result;
    };
  });
  const lateConfirm = page.waitForEvent('dialog').then(dialog => dialog.accept());
  await json.click();
  await lateConfirm;
  await idleLocked.waitFor();
  assert.equal(await csv.count() + await json.count(), 0);
  assert.equal(lateDownloads, 0);
  page.off('download', downloaded);
  // Fresh key and ordinary prompt still download all authorized test records.
  await page.reload();
  await chooseKey();
  await json.waitFor();
  const confirmed = page.waitForEvent('dialog').then(dialog => dialog.accept());
  const afterUnlock = page.waitForEvent('download');
  await json.click();
  await confirmed;
  const finalDownload = await afterUnlock;
  assert.equal(await finalDownload.failure(), null);
  const finalChunks = [];
  for await (const chunk of await finalDownload.createReadStream()) finalChunks.push(chunk);
  assert.equal(JSON.parse(Buffer.concat(finalChunks).toString()).length, 4);
  console.log('PASS: wrong-sized file contents never read, fixed-size key verified, scoped local reads and CSV/JSON (no account/Guest payloads), research JSON keeps measured results without replay checkpoints and does not alter the saved round, lock and focus, lifecycle relock, slow-read cancellation, foreground idle warning and keyboard extension, expiration during confirmation, and fresh-key recovery (synthetic only).');
} finally {
  await browser?.close();
  await server?.close();
  await rm(temp, { recursive: true, force: true });
}
