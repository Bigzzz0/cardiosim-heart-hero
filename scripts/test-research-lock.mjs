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
    } else {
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
  console.log('PASS: wrong-sized file contents never read, fixed-size key verified, scoped local reads and CSV/JSON (no account/Guest payloads), lock and focus, lifecycle relock and slow-read cancellation (synthetic only).');
} finally {
  await browser?.close();
  await server?.close();
  await rm(temp, { recursive: true, force: true });
}
