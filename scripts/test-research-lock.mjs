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
let server, unconfigured, browser;
try {
  server = await createServer({ envDir: temp, cacheDir: join(temp, 'cache'),
    define: { 'import.meta.env.VITE_CARDIOSIM_ADMIN_HASH': JSON.stringify(createHash('sha256').update(key).digest('hex')) },
    server: { host: '127.0.0.1', port: 0, open: false, watch: null, hmr: false } });
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CARDIOSIM_BROWSER_BINARY, downloadsPath: temp });
  // An ordinary bundle without a verifier must not request a private file it cannot use.
  unconfigured = await createServer({ envDir: temp, cacheDir: join(temp, 'cache-unconfigured'),
    define: { 'import.meta.env.VITE_CARDIOSIM_ADMIN_HASH': JSON.stringify('') },
    server: { host: '127.0.0.1', port: 0, open: false, watch: null, hmr: false } });
  await unconfigured.listen();
  const unavailable = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await unavailable.goto(new URL('?research=1', unconfigured.resolvedUrls.local[0]).href);
  await unavailable.getByRole('status').filter({ hasText: 'ยังไม่ได้ตั้งค่ากุญแจวิจัย' }).waitFor();
  assert.equal(await unavailable.locator('input[type=file]').count(), 0);
  assert.equal(await unavailable.getByRole('button', { name: /ดาวน์โหลด/ }).count(), 0);
  await unavailable.getByRole('link', { name: 'ออกจากหน้าผู้ดูแล' }).click();
  assert.equal(new URL(unavailable.url()).searchParams.has('research'), false);
  await unavailable.close();
  // Separately model a browser without the verification capability on a configured origin.
  const unsupported = await browser.newPage();
  await unsupported.addInitScript(() => Object.defineProperty(window.crypto, 'subtle', { value: undefined }));
  await unsupported.goto(new URL('?research=1', server.resolvedUrls.local[0]).href);
  await unsupported.getByRole('status').filter({ hasText: 'หน้านี้ตรวจไฟล์กุญแจไม่ได้' }).waitFor();
  assert.equal(await unsupported.locator('input[type=file]').count(), 0);
  await unsupported.close();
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
      if (id === 'local-middle') {
        row.telemetry.feedbackText = 'submitted synthetic comment';
        row.sent.survey = row.created;
        row.step = 'results';
      }
      if (id === 'local-last') {
        row.step = 'survey';
        row.telemetry.feedbackText = 'unsent synthetic draft';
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
  const counts = page.getByRole('button', { name: 'ดาวน์โหลดจำนวนรอบ (CSV)', exact: true });
  const feedback = page.getByRole('checkbox', { name: 'รวมข้อเสนอแนะที่ผู้เรียนส่งแล้ว' });
  const scope = page.getByRole('checkbox', { name: 'ส่งออกเฉพาะรอบที่ถึงหน้าผล' });
  const assertLocked = async () => {
    await page.getByText('ล็อกแล้ว เลือกไฟล์กุญแจอีกครั้งเพื่อส่งออกข้อมูล').waitFor();
    assert.equal(await csv.count() + await json.count() + await counts.count(), 0);
    assert.equal(await chooser.inputValue(), '');
    assert.equal(await feedback.count() + await scope.count(), 0);
  };
  for (const size of [0, 31, 33, 4096]) {
    await chooseKey(Buffer.alloc(size));
    await page.getByText('ไฟล์กุญแจต้องมีขนาด 32 ไบต์ ระบบไม่ได้อ่านเนื้อหาไฟล์ที่เลือก').waitFor();
    assert.equal(await csv.count() + await json.count() + await counts.count(), 0);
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
  assert.equal(await feedback.isChecked(), false);
  if (process.env.CARDIOSIM_RESEARCH_FEEDBACK_SHOT) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: process.env.CARDIOSIM_RESEARCH_FEEDBACK_SHOT, animations: 'disabled' });
  }
  async function readDownload(button, wantedNotice) {
    const downloadPage = button.page();
    const confirm = downloadPage.waitForEvent('dialog').then(async dialog => {
      const message = dialog.message();
      await dialog.accept();
      assert.ok(message.includes(wantedNotice), message);
    });
    const result = downloadPage.waitForEvent('download');
    await button.click();
    await confirm;
    const download = await result;
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    return { filename: download.suggestedFilename(), content: Buffer.concat(chunks).toString() };
  }
  for (const [format, button] of [['csv', csv], ['json', json]]) {
    const { filename, content } = await readDownload(button, 'ไม่รวมข้อความข้อเสนอแนะ');
    assert.ok(filename.endsWith('.' + format));
    assert.ok(!content.includes('submitted synthetic comment') && !content.includes('unsent synthetic draft'));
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
  await feedback.focus();
  await feedback.press('Space');
  assert.equal(await feedback.isChecked(), true);
  // A reviewer can collect final rows without downloading another learner's saved draft.
  assert.equal(await scope.isChecked(), false);
  await scope.focus();
  await scope.press('Space');
  await page.getByText('ไฟล์รายละเอียดจะมี 1 จาก 4 รอบ ไม่รวมรอบที่ยังไม่ถึงหน้าผล').waitFor();
  for (const [format, button] of [['csv', csv], ['json', json]]) {
    const { filename, content } = await readDownload(button, 'เฉพาะรอบที่ถึงหน้าผล');
    assert.equal(filename, 'CardioSim-research-results.' + format);
    if (format === 'json') assert.deepEqual(JSON.parse(content).map(r => r.id), ['local-middle']);
    else { assert.equal(content.split('\r\n').length, 2); assert.ok(content.split('\r\n')[1].startsWith('"local-middle",')); }
    assert.ok(content.includes('submitted synthetic comment') && !content.includes('SYNTHETIC-ONLY') && !content.includes('old-empty-id'));
  }
  // Neither detailed scope nor submitted comments reduce the all-round counts file.
  const aggregate = await readDownload(counts, 'ไม่มีข้อมูลรายคนหรือรายรอบ');
  assert.equal(aggregate.filename, 'CardioSim-round-counts.csv');
  assert.equal(aggregate.content, '\uFEFFtotal_rounds,results_rounds,in_progress_rounds\r\n4,1,3');
  if (process.env.CARDIOSIM_RESEARCH_COUNTS_SHOT) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: process.env.CARDIOSIM_RESEARCH_COUNTS_SHOT, fullPage: true, animations: 'disabled' });
  }
  await scope.uncheck();
  for (const [format, button] of [['csv', csv], ['json', json]]) {
    const { content } = await readDownload(button, 'รวมข้อเสนอแนะเฉพาะรอบที่ส่งแบบประเมินแล้ว');
    assert.ok(content.includes('submitted synthetic comment') && !content.includes('unsent synthetic draft'));
    if (format === 'json') {
      const rows = JSON.parse(content);
      assert.equal(rows.find(r => r.id === 'local-last').telemetry.feedbackText, '');
      assert.equal(rows.find(r => r.id === 'local-middle').telemetry.feedbackText, 'submitted synthetic comment');
    } else {
      assert.ok(content.split('\r\n').find(row => row.startsWith('"local-middle",')).includes('submitted synthetic comment'));
    }
  }
  // Omitting drafts from the export must never erase the learner's local edit.
  assert.equal(await page.evaluate(async () => {
    const { rounds } = await import('/src/course/session.ts');
    return (await rounds('SYNTHETIC-ONLY')).find(r => r.id === 'local-last').telemetry.feedbackText;
  }), 'unsent synthetic draft');
  await scope.check();
  await lock.click();
  await assertLocked();
  assert.ok(await chooser.evaluate(element => element === document.activeElement));

  // Headless Chromium has no OS tab switcher. Exercise the page-visibility
  // event pair directly; returning to a visible document must not reopen it.
  await chooseKey();
  await csv.waitFor();
  assert.equal(await feedback.isChecked(), false);
  assert.equal(await scope.isChecked(), false);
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
  assert.equal(await csv.count() + await json.count() + await counts.count(), 0);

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
  assert.equal(await csv.count() + await json.count() + await counts.count(), 0);
  assert.ok(await chooser.evaluate(el => el === document.activeElement));

  // A keyboard user may leave focus on the feedback opt-in, not a button.
  // Once its controls are removed the focus must return to the key picker;
  // an unrelated, still-visible exit link must keep its focus.
  const exit = page.getByRole('link', { name: 'ออกจากหน้าผู้ดูแล' });
  for (const [before, after] of [[feedback, chooser], [exit, exit]]) {
    await chooseKey();
    await feedback.waitFor();
    await before.focus();
    await page.clock.fastForward(301_000);
    await idleLocked.waitFor();
    assert.ok(await after.evaluate(el => document.activeElement === el), 'idle lock should preserve a useful focus target');
  }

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
  for (const button of [json, counts]) {
    if (button === counts) { await chooseKey(); await counts.waitFor(); }
    const lateConfirm = page.waitForEvent('dialog').then(dialog => dialog.accept());
    await button.click();
    await lateConfirm;
    await idleLocked.waitFor();
    assert.equal(await csv.count() + await json.count() + await counts.count(), 0);
    assert.equal(lateDownloads, 0);
  }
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
  // Both a truly empty browser and one containing only excluded account/Guest
  // rounds should yield the same zero-only report, but never a detailed download.
  const zero = await browser.newPage({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  await zero.goto(new URL('?research=1', server.resolvedUrls.local[0]).href);
  const zeroCount = zero.getByRole('button', { name: 'ดาวน์โหลดจำนวนรอบ (CSV)' });
  for (const withExcludedRows of [false, true]) {
    if (withExcludedRows) await zero.evaluate(async () => {
      const { start, saveRound } = await import('/src/course/session.ts');
      const { ownerOf, guestOwner } = await import('/src/backend/session.ts');
      for (const owner of [ownerOf('SYNTHETIC-EXCLUDED'), guestOwner]) {
        const row = start({ studentId: owner, name: 'Synthetic excluded learner' });
        row.step = 'results';
        await saveRound(row, null, { skipBackend: true });
      }
    });
    assert.equal(await zeroCount.count(), 0);
    await zero.getByLabel('ไฟล์กุญแจ').setInputFiles({ name: 'fixture.key', mimeType: 'application/octet-stream', buffer: key });
    await zero.getByText('ไม่มีรอบหลักสูตรในขอบเขตวิจัย จึงไม่มีไฟล์รายละเอียดรายรอบ').waitFor();
    assert.equal(await zero.getByRole('button', { name: /^ดาวน์โหลด/ }).count(), 1);
    assert.equal(await zero.getByRole('checkbox').count(), 0);
    const actual = await readDownload(zeroCount, 'ไม่มีข้อมูลรายคนหรือรายรอบ');
    assert.deepEqual(actual, { filename: 'CardioSim-round-counts.csv',
      content: '\uFEFFtotal_rounds,results_rounds,in_progress_rounds\r\n0,0,0' });
    if (withExcludedRows && process.env.CARDIOSIM_RESEARCH_ZERO_SHOT)
      await zero.screenshot({ path: process.env.CARDIOSIM_RESEARCH_ZERO_SHOT, fullPage: true, animations: 'disabled' });
    await zero.getByRole('button', { name: 'ล็อกข้อมูลวิจัย', exact: true }).click();
    await zero.getByText('ล็อกแล้ว เลือกไฟล์กุญแจอีกครั้งเพื่อส่งออกข้อมูล').waitFor();
    assert.equal(await zero.getByRole('button', { name: /^ดาวน์โหลด/ }).count(), 0);
  }
  await zero.close();
  console.log('PASS: empty and excluded-only profiles download exactly 0/0/0; no detail controls or identifiable output; relocking hides counts.');
  // Separate ordinary local profile containing an unfinished round only.
  const empty = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await empty.goto(new URL('?research=1', server.resolvedUrls.local[0]).href);
  await empty.evaluate(async () => {
    const { start, saveRound } = await import('/src/course/session.ts');
    await saveRound(start({ studentId: 'ONLY-UNFINISHED', name: 'Synthetic draft' }), null, { skipBackend: true });
  });
  await empty.getByLabel('ไฟล์กุญแจ').setInputFiles({ name: 'fixture.key', mimeType: 'application/octet-stream', buffer: key });
  await empty.getByRole('checkbox', { name: 'ส่งออกเฉพาะรอบที่ถึงหน้าผล' }).check();
  await empty.getByText('ยังไม่มีรอบที่ถึงหน้าผล จึงไม่มีไฟล์รายละเอียดให้ดาวน์โหลด').waitFor();
  for (const format of ['CSV', 'JSON']) assert.equal(await empty.getByRole('button', { name: 'ดาวน์โหลด ' + format, exact: true }).isDisabled(), true);
  assert.equal(await empty.getByRole('button', { name: 'ดาวน์โหลดจำนวนรอบ (CSV)' }).isEnabled(), true);
  await empty.close();
  console.log('PASS: final-only scope excludes unfinished rows from both real downloads, leaves aggregate totals unchanged, resets on lock, and refuses empty detail exports.');
  console.log('PASS: wrong-sized file contents never read, fixed-size key verified, scoped local reads and CSV/JSON (no account/Guest payloads), counts-only CSV contains exactly the local total/results/in-progress counts even with comments selected, comments off by default, optional submitted comments only, stored drafts intact and selection reset on relock, research JSON keeps measured results without replay checkpoints and does not alter the saved round, lock and focus, lifecycle relock, slow-read cancellation, foreground idle warning and keyboard extension, expiration during confirmation, and fresh-key recovery (synthetic only).');
} finally {
  await browser?.close();
  await unconfigured?.close();
  await server?.close();
  await rm(temp, { recursive: true, force: true });
}
