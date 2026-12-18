import assert from 'node:assert/strict';
import { checkInventory } from './qa/inventory.mjs';
import { createHash } from 'node:crypto';
import { trialCheckout } from './qa/trial-checkout.mjs';
import { publishTrialArchive } from './qa/publish-trial.mjs';
import { withTrialStaging } from './qa/trial-staging.mjs';
import { cpSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const checkout = trialCheckout();
const { revision, worktreeDirty: dirty } = checkout;
const checkoutNote = !checkout.checkoutTree
  ? 'ระบุ Git tree ไม่ได้: มีไฟล์ที่ยังไม่ได้ stage หรือยังไม่ถูกติดตาม'
  : 'Git tree ขณะจัดชุด: ' + checkout.checkoutTree + (dirty ? ' (stage แล้ว ยังไม่ commit)' : ' (ตรงกับคอมมิต)');
const name = `cardiosim-trial-${revision.slice(0, 7)}${dirty ? '-working' : ''}`;
const outputDirectory = resolve('tmp');
const provenance = JSON.parse(readFileSync('docs/supplied-runtime-assets.json', 'utf8'));
const art = new Map(provenance.map(record => [record.file, record.sha256]));
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const files = directory => readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)]);
// The course certificate is bundled by Vite, not copied from public/.
// Reproduce from the supplied certificate PDF with pdftoppm -f 1 -l 1
// -scale-to 2400 -jpeg -jpegopt quality=94 -singlefile. Fail closed if
// either the reviewed source or this exact production export changes.
const certificate = provenance.find(record => record.file === '/assets/ui/certificate-frame.webp');
const certificateSourceHash = 'c791e4e1557d5481fd95955b525cd003bcea0e95bfef364e6c4e9bb3f75c35ae';
const certificateImageHash = '8873377989ae25d1519bd17152f3690b96d09e48f355613f55055d563e982d2b';
const certificateOutput = 'assets/achievement-DKB8c6JL.jpg';
assert.equal(certificate?.provider, 'user-supplied-branding', 'Certificate provenance missing');
assert.equal(certificate.sourceSha256, certificateSourceHash, 'Certificate source record changed');
assert.equal(digest(certificate.source), certificateSourceHash, 'Certificate source PDF changed');
assert.equal(digest('src/course/achievement.jpg'), certificateImageHash, 'Certificate JPEG changed');
assert.equal(digest(join('dist', certificateOutput)), certificateImageHash, 'Bundled certificate changed');
art.set('/' + certificateOutput, certificateImageHash);
// Verify both directions: no missing media and no private exports, stale
// bundles, source maps or unrelated artifacts copied from the working folder.
checkInventory('dist', art);
const result = withTrialStaging(outputDirectory, stage => {
  cpSync('dist', stage, { recursive: true });
  cpSync('scripts/qa/play-trial.py', join(stage, 'play-trial.py'));
  writeFileSync(join(stage, 'TRIAL_README.md'), `# CardioSim — ชุดเว็บสำหรับทดลอง\n\nคอมมิตตั้งต้น: ${revision}\n${checkoutNote}\nใช้ SHA-256 ของ ZIP เพื่อยืนยันไฟล์ที่ทดสอบจริง รหัส Git tree ไม่ยืนยันว่าได้บิลด์เว็บใหม่หรือได้รับอนุมัติเนื้อหา\n\nสถานะเนื้อหา: รอผู้เชี่ยวชาญรับรอง คะแนนจาก Case 1 และ Case 2 เป็นคะแนนจำลอง ไม่ใช่ผลประเมินทางคลินิก หากมีผลรอบฝึกเดิมที่ไม่คิดคะแนน ระบบจะแสดงว่าไม่คิดคะแนน ช่องผลข้างเคียงของ Case 1 บันทึกคำตอบโดยยังไม่ตัดสินถูกผิด\n\n## เปิดทดลอง\n\nแตก ZIP ทั้งโฟลเดอร์ แล้วเปิดเทอร์มินัลในโฟลเดอร์นั้น:\n\n- Windows: py -3 play-trial.py\n- macOS / Linux: python3 play-trial.py\n\nตัวเปิดจะตรวจไฟล์ที่แตกจาก ZIP ก่อนแสดงลิงก์ หากแจ้งว่าไฟล์ขาดหรือไม่ตรงรุ่น ให้แตก ZIP ทั้งหมดลงโฟลเดอร์ใหม่ แล้วรันตัวเปิดในโฟลเดอร์นั้น ไม่ต้องล้างข้อมูลเบราว์เซอร์\n\nเปิดลิงก์ที่แสดงในเทอร์มินัล เลือกหน้าแรกหรือเข้า Case 1 / Case 2 โดยตรง ตัวเปิดเกมรับการเชื่อมต่อจากคอมเครื่องนี้เท่านั้น ใช้พอร์ต 4178 ทุกครั้งเพื่อให้เบราว์เซอร์เดิมเห็นรอบที่บันทึกไว้ ถ้าเคยใช้พอร์ตอื่น ให้เติม --port N โดยแทน N ด้วยพอร์ตใน URL เดิม หากพอร์ตไม่ว่าง ให้ปิดตัวเปิดเกมเดิมหรือเลือกพอร์ตอื่นแล้วใช้พอร์ตนั้นทุกครั้ง (--port 0 จะเลือกพอร์ตชั่วคราว) กด Ctrl+C เมื่อต้องการปิด\n\nเมื่อเปลี่ยนรุ่น ให้ปิดตัวเปิดเกมเดิม แตก ZIP รุ่นใหม่ในโฟลเดอร์ใหม่ แล้วรันตัวเปิดจากโฟลเดอร์นั้นด้วยพอร์ตเดิม หากยังเห็นหน้ารุ่นเก่าหลังอัปเกรด ให้รีโหลดหน้าโดยข้ามแคช (Windows/Linux: Ctrl+Shift+R, macOS: Cmd+Shift+R) ไม่ต้องล้างข้อมูลเว็บไซต์ เพราะจะทำให้ประวัติรอบที่เก็บในเบราว์เซอร์หาย\n\n- หน้าแรก: /\n- Case 1: /game.html?case=case-01\n- Case 2: /game.html?case=case-02\n\nต้องอัปโหลด index.html, game.html, assets, icons, manifest และไฟล์อื่นทั้งหมดร่วมกัน การเปิดไฟล์ HTML โดยตรงผ่าน file:// ไม่ใช่วิธีทดสอบชุดนี้ การติดตั้งใต้ subfolder ต้องปรับเส้นทางก่อน\n\nชุดนี้ใช้รูปเวชนิทัศน์และ favicon ที่ผู้ใช้ให้มา ไม่รวมภาพ AI ที่เก็บไว้ใน archive ของ repository\n\nเอกสารตรวจเนื้อหา: โฟลเดอร์ docs/clinical-review ในโค้ดเวอร์ชันเดียวกัน\n\nการเผยแพร่ชุด ZIP นี้ยังไม่ใช่การ deploy เว็บไซต์สาธารณะ และยังไม่มี clinical sign-off\n`);
  // Optional reproducible-build convention. Default trial builds retain their actual timestamp.
  const epoch = process.env.SOURCE_DATE_EPOCH;
  if (epoch !== undefined) assert(/^\d+$/.test(epoch), 'SOURCE_DATE_EPOCH must be UTC seconds');
  const builtAt = (epoch === undefined ? new Date() : new Date(Number(epoch) * 1000)).toISOString();
  const manifest = {
    ...checkout, builtAt, clinicalApproval: 'pending',
    intendedUse: 'trial-and-review', hostingBase: '/', localLauncher: 'play-trial.py',
    hashes: Object.fromEntries(files(stage).sort().map(file => [file.slice(stage.length + 1).replaceAll('\\', '/'), digest(file)])),
  };
  writeFileSync(join(stage, 'trial-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return {
    ...publishTrialArchive(stage, outputDirectory, name),
    files: Object.keys(manifest.hashes).length + 1,
    checkoutState: checkout.checkoutState, checkoutTree: checkout.checkoutTree,
    clinicalApproval: manifest.clinicalApproval,
  };
});
console.log(JSON.stringify(result, null, 2));
