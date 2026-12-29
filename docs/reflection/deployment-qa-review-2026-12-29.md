# ผลทบทวน account certificate และ deployment QA — 29 ธันวาคม 2026

พบ **P1 หนึ่งข้อในเส้นทางออกเกียรติบัตรครั้งแรก** ซึ่งยังขัดกับสัญญาผลิตภัณฑ์ และ **P2 หนึ่งข้อใน test harness เดิม** ที่อธิบาย Miniflare failure หลังคืน dependencies งานนี้แก้เฉพาะเอกสารฉบับนี้ ไม่แก้ implementation ไม่ติดตั้ง dependencies ไม่เปิด browser/server และไม่แตะบัญชีหรือข้อมูลผู้เรียน

ขอบเขต: read-only review ของ 35 deliverable files บน `fix/deployment-qa-account-certificates`, HEAD `62e2e62ef065897555589ca99f5c9b7ab2731751`; implementation identity ที่ได้รับมอบหมาย `d891ccb25c7cb1933b14b417cbd0babf39c240c4aee5b2c88082e894aafd817b` ตาม manifest ใน `tmp/skills/deployment-qa-2026-12-29/source-identity.json` ไม่คำนวณ identity ใหม่รวมรายงานฉบับนี้ อ่าน actual diff/new files เทียบกับรายงาน ไม่ใช้จำนวน tests เดิมเป็นผลรันใหม่

## P1 — ใช้คะแนนล่าสุดปฏิเสธการออกครั้งแรก แม้เคยผ่านในรอบเดียวกันแล้ว

จุดแก้หลัก: `cloudflare/certificates.mjs:26–28` โดยเฉพาะ `c.score >= 70`; เส้นทางข้อมูลคือ `src/backend/session.ts:316–319` และ schema validation ที่ `cloudflare/validation.mjs:162–165` ซึ่งไม่มีช่องส่ง earned attempt history

UI ใช้ `earnedCasePasses` ที่ `src/course/eligibility.ts:30–38`; ประวัติผ่านจากรอบ/เจ้าของเดียวกันคงอยู่ใน `src/types/courseProgress.ts:39–78` แม้ผลล่าสุดลดลง แต่ `courseSnapshot` ส่งเพียง `telemetry.caseResults` ล่าสุด ทั้ง Node และ D1 อ่าน latest `rounds.payload` มาตรวจ (`cloudflare/certificates.mjs:46–50`) โดยไม่ใช้ผลผ่านเดิมในรอบนั้น `reconcileCaseScore` ยังเลือก event attempt ล่าสุดเมื่อมี attempt IDs (`cloudflare/validation.mjs:61–72`) จึงไม่ใช่เพียงเปลี่ยนคะแนนที่ส่งเป็นคะแนนสูงสุดแล้วจะผูกหลักฐานถูกต้อง

ขั้นทำซ้ำโดยไม่ต้องมี receipt เดิม:

1. ใช้บัญชีจริงหนึ่งบัญชีและ round เดียว ทำ assessments ครบและจบทั้งสองเคสได้อย่างน้อย 70 เก็บผลและ events สำเร็จ แต่ยังไม่ออกใบ
2. จบ replay ของ case-01 ใน round เดิมด้วยคะแนน 60 และซิงก์ผลล่าสุดสำเร็จ
3. เครื่องเดิมยังมี earned pass จึงมีสิทธิ์รับใบตาม `eligible(round)` กดออกครั้งแรก
4. Server พบ latest case-01 score 60 จึงคืน `409 certificate_not_eligible` (`cloudflare/worker-app.mjs:613–615`, Node `server/backend-api.mjs:425–427`) UI แสดง retry ซึ่ง retry อย่างเดียวไม่แก้เงื่อนไข
5. หากโหลดจาก storage ใหม่ก่อนเคยมี receipt, `src/backend/restore.ts:31–38` สร้างได้เฉพาะผลล่าสุดที่ต่ำ และไม่มี earned history จาก server จึงเสียสิทธิ์ตั้งแต่ UI ด้วย

ยืนยัน branch divergence ด้วย pure synthetic probe ซึ่งเรียกฟังก์ชันจริง ไม่มี storage/network/browser: receipt เป็น null, latest 60, earned 100, local eligibility true และ server eligibility false แม้ให้ step-success evidence แก่ทั้งสองเคส นี่ไม่ใช่การทดสอบ live HTTP หรือ full application

ผลกระทบ: ผู้เรียนที่เคยผ่านตามเกณฑ์อาจออกใบครั้งแรกไม่ได้หลัง replay ต่ำ ต้องผ่านใหม่หรือมี intervention สวนทางข้อกำหนดที่ achievement ต้องคงอยู่โดย latest score ยังเป็นค่าต่ำจริง

แยกจาก baseline: การ sync เฉพาะ latest summary และไม่ส่ง earned history มีอยู่ก่อน diff นี้ แต่ server certificate gate ที่เพิ่มใหม่ทำให้ข้อจำกัดเดิมกลายเป็นการปฏิเสธ issuance จริง ก่อนหน้านี้ local issuance ใช้ earned pass ได้ จึงเป็น blocker ต่อ product contract ใน patch นี้ ไม่ใช่ข้อเสนอ broad auth redesign ส่วน receipt ที่ออกแล้วพิมพ์หลังคะแนนต่ำเป็นอีกกรณีหนึ่ง และ tests ที่เพิ่มใน `src/game/tests/rounds.test.ts:61–67` ทดสอบกรณีนั้น ไม่ครอบคลุม earned-before-first-receipt

ข้อแก้ที่ส่งต่อ: เก็บและตรวจหลักฐาน qualifying attempt ของ account+round+case บน server โดยผูกกับ attempt ที่ถูกต้องและไม่ทับ latest research score; restore earned evidence ได้ก่อนมีใบ เพิ่ม regression สำหรับผ่าน → replay ต่ำ → ออกครั้งแรก และ fresh-storage restore ของกรณีเดียวกัน ไม่ใช้ client pass flag ลอย ๆ เป็น authority

## P2 — Miniflare harness ตัด trigger กลางคำสั่ง เป็น defect เดิม

จุดแก้: `server/cloudflare-miniflare.test.mjs:86–94` และจุด execute `:116–117` ตัว splitter แบ่งทุก semicolon ตามด้วย newline จึงแบ่ง `CREATE TRIGGER ... BEGIN ... SELECT RAISE(...); END;` ใน `cloudflare/schema.sql:151–155` เป็นสองคำสั่ง โดยส่วนแรกไม่มี `END` และเกิด `D1_ERROR: incomplete input: SQLITE_ERROR`

ขั้นทำซ้ำ: ใช้ splitter เดิมกับ schema แล้ว execute statements ตามลำดับ จะล้มที่ trigger ก่อนเข้าทดสอบพฤติกรรม D1; probe ฐานข้อมูล SQLite ใน memory ยืนยันทั้ง `HEAD:cloudflare/schema.sql` และ working schema ว่า execute ทั้งก้อนสำเร็จ แต่ execute ผล split ล้มด้วย `incomplete input` ที่ trigger เดียวกัน การเพิ่มตาราง certificates ไม่ใช่ต้นเหตุ syntax failure นี้

เป็น pre-existing harness defect ไม่ใช่ regression ของ migration 0005; ควรแก้ตัวแบ่ง SQL ให้รักษา trigger body หรือใช้ schema application ที่รองรับทั้งก้อนใน harness แล้ว coordinator รัน Miniflare อีกครั้ง ไม่แก้/ลบ research protection trigger เพื่อทำให้ tests ผ่าน ผล full backend ล่าสุดที่ coordinator ส่งมาเป็น 110 tests, 101 pass, 3 fail, 6 skipped จาก `tmp/skills/deployment-qa-2026-12-29/coordinator-backend.log` ซึ่ง supersede รายงาน missing-wrangler เดิม ไม่ใช่ผลที่ reviewer รัน

## ส่วนอื่นที่ทบทวนและข้อจำกัด

ไม่พบ material finding เพิ่มจาก source paths ที่ตรวจ: routes ใช้ authenticated user กับ owner header เดิม, lookup/insert ผูก player+round, email มาจาก user; first receipt ใช้ primary key และ INSERT OR IGNORE พร้อม payload/revision/event-count guards; existing receipt ถูกคืนก่อนเช็กคะแนนใหม่ และ immutable name/email/date แยกจาก editable profile การเก็บ receipt หลัง response มี local commit ที่อาจ fail และ explicit retry ขอ receipt เดิมได้ ไม่มีการสร้างวันที่ใหม่แทน server date

Fresh restore อ่าน record-level receipt แยกจาก profile; conflict fork ล้าง receipt และมี parent/local-only guard; legacy local certificate dates ยังแยกเป็นข้อมูลเครื่องและมีคำชี้แจง ไม่อ้างว่า recover ข้ามเครื่องได้ Privacy/name copy อธิบายการส่งชื่อเมื่อออกใบ และ resume copy จำกัดจุดกลางเคสไว้เครื่องเดิม Loading path ที่แก้ซ่อนแถว provisional ระหว่าง explicit restore และ `progressScore` แยก absent/unknown จาก genuine zero ได้ตาม source ไม่ถือเป็นการตรวจ UX ทุก loading path

Emergency placement ตรวจ uniqueness ใน shared `chooseForSlot` ซึ่ง `chooseAnswer` ส่งต่อมา; same-pocket เป็น no-op, remove/Undo ใช้ guard เดิม, stale restore ลด repeated option/slot แล้ว clear confirmation โดยไม่แก้ score อ่าน regression fixtures ที่เปลี่ยนแล้ว ไม่พบการลบ negative committed-event assertions เพื่อหลบปัญหา รายงาน QA เดิม `tmp/skills/deployment-qa-2026-12-29/report.md:21–27` ระบุ duplicate Monitor submission ถูกปฏิเสธและหัก 3; ไม่เคยใช้เป็นหลักฐานว่าคำตอบซ้ำผ่าน

## หลักฐานของ reviewer

```text
EVIDENCE
cwd: C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish
$ orca orchestration brief --dispatch ctx_0e9d81ef7446
task_2e09092892c9; bounded read-only review
exit: 0
$ trail map
The term 'trail' is not recognized
exit: 1
$ Test-Path .trail/cache/INDEX.md
False
exit: 0
$ git rev-parse HEAD
62e2e62ef065897555589ca99f5c9b7ab2731751
exit: 0
$ git diff --check
(no output)
exit: 0
```

ใช้ focused `git diff`, `rg -n`, และ numbered source reads หลังยืนยัน Trail/cache ไม่พร้อม อ่าน AGENTS, project reporting skill, integration guide/pilot, implementation handoff และ canonical QA report; ไม่ refresh graph เพราะไม่มีเครื่องมือ

Probe แรกสร้าง `$probe` เป็น JavaScript จาก array ของบรรทัดใน PowerShell แล้วส่ง stdin ด้วยคำสั่งจริง `$probe | node --import tsx --input-type=module` (exit 0) สร้าง round ด้วย `start`, assessments ครบ, ผลสองเคส 100 ผ่าน `withCaseEvidence`; เปลี่ยนเฉพาะ latest case-01 เป็น 60 (15 attempts/14 mistakes/0 hints/6000ms) ผ่าน `withCaseEvidence` อีกครั้ง แล้ว project latest cases ด้วย fields เดียวกับ `courseSnapshot` เรียก `eligible` และ `certificateEligible` กับ step_success ต่อเคส Output จริง:

```text
EVIDENCE
cwd: C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish
$ $probe | node --import tsx --input-type=module
{"receipt":null,"latest":60,"earned":100,"localEligible":true,"serverEligible":false}
exit: 0
```

Probe ที่สองส่ง JavaScript เข้า stdin เช่นเดียวกัน อ่าน schema ด้วย `readFileSync` และ `git show HEAD:cloudflare/schema.sql`, ใช้ `DatabaseSync(':memory:')` ใหม่ต่อ schema, execute ทั้งก้อน แล้วใช้ regex splitter เดียวกับ harness execute ทีละ statement Output จริง:

```text
EVIDENCE
cwd: C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish
$ $probe | node --input-type=module
HEAD: whole schema accepted
HEAD: split failed: incomplete input; statement="CREATE TRIGGER IF NOT EXISTS protect_research_player\nBEFORE DELETE ON players\nBEGIN\n  SELECT RAISE(ABORT, 'research_player_delete_blocked')"
working: whole schema accepted
working: split failed: incomplete input; statement="CREATE TRIGGER IF NOT EXISTS protect_research_player\nBEFORE DELETE ON players\nBEGIN\n  SELECT RAISE(ABORT, 'research_player_delete_blocked')"
exit: 0
```

```text
EVIDENCE
cwd: C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish
$ git check-ignore -- tmp/skills/deployment-qa-2026-12-29/review-docs-gate.json
tmp/skills/deployment-qa-2026-12-29/review-docs-gate.json
exit: 0
$ git diff --check
(no output)
exit: 0
$ node scripts/skills/gate.mjs --file docs/reflection/deployment-qa-review-2026-12-29.md --report tmp/skills/deployment-qa-2026-12-29/review-docs-gate.json
markdown: COMPLETE; failures: []; unavailable: []; exitCode: 0
exit: 0
```

Docs gate ตรวจ local Markdown targets เท่านั้น ไม่ตรวจ anchors/external/rendering/runtime; เติมบล็อกหลักฐานนี้หลัง gate เสร็จ

NOT RUN: frontend/backend full suites, actual Miniflare retry, browser/server, live/authenticated sessions, physical cross-device/print, migration/deploy และ clinical snapshot checks — dispatch จำกัดเป็น source review กับ tiny synthetic probes; test totals ใน handoff เป็น historical evidence เท่านั้น ไม่ auto-export snapshot ที่ baseline stale และไม่รับรอง clinical/release acceptance ผู้รับช่วงคือ coordinator: แก้ P1, ซ่อม harness และตรวจ D1 ซ้ำก่อนตัดสินใจ release/migration แยกต่างหาก


## Implementer resolution — follow-up dispatch ctx_691d3b58e2d5

บันทึกนี้ append โดย implementer หลังแก้ ไม่ใช่ผลตรวจซ้ำหรือ approval ของ independent reviewer ข้อความ/คำตัดสิน review ด้านบนคงเป็นประวัติเดิมทั้งหมด (original byte SHA256 `5cf72f727827a12dbee367828bb89bef8809b42a97bc8f91e3f89d6d8357bab1`; สำเนาดิบอยู่ ignored `tmp/skills/deployment-qa-2026-12-29/review-original.md`)

P1: เพิ่ม strict bounded `qualifyingAttempts`, ตาราง server-validated `earned_case_passes` และ additive migration 0006; proof ผูก account+round+case กับ completion attempt จริง หรือที่มาของเจ็ดด่านสำหรับ stage replacement เซิร์ฟเวอร์ตรวจ events เฉพาะที่ตรงกัน ความครอบคลุมภารกิจ และ reconciliation เดิมก่อน guarded INSERT ไม่ใช้ latest score เป็นสิทธิ์ที่เคยได้มา ไม่ใช้ client best flags และไม่ทับ latest research/UI score การ restore รับ `earnedPasses` ที่ผ่านการตรวจจาก server แยกจาก raw candidates

Regression ใหม่ `server/earned-case-passes.test.mjs` ผ่านทั้ง Node และ D1: high100 → lower60/stage retry → first receipt, owner/round isolation, explicit stage ledger replacement ไม่ double-count, mixed/stage-only/fabricated proof rejection, late-event race และ migration replay `src/game/tests/earnedPassRestore.test.ts` ผ่าน projection/sync pull และ fresh restore ก่อนมี receipt โดย latest ยัง60, earned100 และ local eligibility true; raw unvalidated candidates ไม่คืนสิทธิ์ Production Miniflare account API regression ตรวจ event-late/progress-before-events, PUT เก็บ proof เดิมก่อนแทน latest, GET คืน earned100/latest60 และ POST ออกครั้งแรกได้

P2: ตัว loader ใน `server/sql-statements.mjs` รักษา BEGIN/CASE/END ของ trigger, comments และ quoted semicolons; ไม่แก้/ลบ protection trigger `server/sql-statements.test.mjs` และ actual Miniflare regression ยืนยัน CREATE สำเร็จและ DELETE ยังถูกปฏิเสธด้วย `research_player_delete_blocked`

EVIDENCE (implementer; cwd `C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish`)

```text
$ npm.cmd run test:backend
ℹ tests 119
ℹ pass 113
ℹ fail 0
ℹ skipped 6
exit: 0
$ npm.cmd run test:game
ℹ tests 355
ℹ pass 355
ℹ fail 0
ℹ skipped 0
exit: 0
$ npm.cmd run typecheck
> tsc --noEmit
exit: 0
$ npm.cmd run build
✓ built in 11.26s
exit: 0
$ node scripts/qa/test-account-certificate-ui.mjs
PASS: isolated certificate failure/retry, frozen name/email, fresh-storage reprint, print media and loading/genuine zero
exit: 0
```

Actual Miniflare 6 tests อยู่ใน backend run เดียวกัน ไม่บวก totals ซ้ำ คำสั่ง standalone ก่อนหน้า `node --test server/cloudflare-miniflare.test.mjs` ก็ผ่าน6/6; stdout แบบเต็มและลำดับ failure corrections อยู่ ignored `tmp/skills/deployment-qa-2026-12-29/fix-report.md` กับ `backend-review-fixes-final.log` และ `game-review-fixes-final.log` Source identity ล่าสุดอยู่ `source-identity.json` ในโฟลเดอร์เดียวกัน

ข้อจำกัด: legacy history ที่ไม่มี attempt provenance/events พอจะไม่ถูกสร้าง earned proof ย้อนหลัง; latest unnamed legacy result ใช้ envelope เดิมเฉพาะผลปัจจุบัน Existing receipt ยังคงใช้ reprint semantics เดิม ไม่มี source file ใน clinical snapshot เปลี่ยน ไม่ export snapshot, ไม่แตะ live sessions, ไม่มี commit/push/deploy/remote migration การทบทวน diff และการตัดสินใจ release ยังเป็นหน้าที่ coordinator


## Independent resolution verification — dispatch ctx_587afea10b9f

ผลตรวจซ้ำแบบ bounded: **P1 และ P2 เดิม resolved สำหรับ implementation ปัจจุบัน** ไม่พบ actionable P1/P2 เพิ่มในเส้นทางที่ได้รับมอบหมาย ข้อสรุปนี้อาศัย actual source/diff, regression definitions, implementer raw logs และ tiny pure probe ของ reviewer ไม่ใช่การรับรอง clinical หรือ release และไม่ได้รัน full suites/Miniflare/browser ซ้ำ

ผู้ตรวจ: task_70593c9e25b3, terminal term_cabf0dfefa94561fbf8db622a8782a93; HEAD `62e2e62ef065897555589ca99f5c9b7ab2731751`, implementation identity ที่ dispatch ระบุ `a17ed0235ea000a40d6448c3c6cde8823ce8daf67f0cfdc122f0edafe8791315` (45 deliverable files ก่อน append นี้) อ่าน follow-up ตามลำดับใน ignored `tmp/skills/deployment-qa-2026-12-29/fix-report.md` และ manifest โดยไม่อ้างว่า reviewer คำนวณ identity ใหม่ งานนี้เป็นเจ้าของเพียง section ที่ append ในเอกสารนี้ รักษา original review และ implementer resolution ไว้เป็นประวัติ

### P1 resolved — earned proof แยกจาก latest และใช้ได้ก่อนออกใบ

- `src/game/main.tsx:145–163` ใช้ attempt ID เดียวกับ completion receipt และ committed event binding; `src/course/session.ts:299–313` เก็บ provenance ของ full completion ครบเจ็ด stage lanes และเปลี่ยนเฉพาะ lane ที่ retry โดยอิงผลก่อนหน้า `src/backend/session.ts:305–317` ส่ง qualifying candidates ที่ผูก owner/round/completion และ `:333–335` ยังส่ง latest score จริงแยกกัน
- `cloudflare/validation.mjs:122–144` จำกัด candidate shape/จำนวน และเลือก events ด้วย case+attempt หรือ explicit stage lane+attempt ต้องมี required mission successes ก่อน reconciliation; Case 2 emergency ที่ไม่ graded ไม่ถูกนับเป็น scored requirement ไม่ใช้ latest-attempt heuristic มาทิ้งหลักฐานเก่า และไม่เอา stage-only success ไปเติม lane อื่น
- `cloudflare/certificates.mjs:49–78` อ่าน round/events/proofs ภายใต้ authenticated player และกรอง round ต่อแถว เก็บ verified proof ในตารางแยกพร้อม exact payload/revision/event-count guards แล้วตรวจ events ซ้ำเมื่ออ่าน `:90–98` ตรวจ earned evidence อีกครั้งตอนออกใบและคง receipt serialization/frozen fields เดิม `:32–34` ใช้ earned proof หรือ candidate ที่ตรวจจริง จึงไม่บังคับ latest >=70 เมื่อมี earned proof ที่ชอบด้วยหลักฐาน
- `cloudflare/worker-app.mjs:629–634` และ `server/backend-api.mjs:439–446` เก็บ proof ของ snapshot ก่อนทับ latest และตรวจหลัง save พร้อม recheck account หลัง await; GET คืน verified earnedPasses แยกจาก raw data.qualifyingAttempts การเก็บ `earned_case_passes` ใน `cloudflare/migrations/0006_earned_case_passes.sql:2–8` เป็น additive และผูก account+round+case+attempt ไม่ย้ายคะแนน latest
- `src/backend/sync.ts:621–622` project server earnedPasses, `src/backend/restore.ts:46–55` คืน history ภายใต้ owner/round ที่ restore โดยไม่เปลี่ยน latest caseResults; raw candidate ที่ยังไม่ verified ไม่ถูกนำมาคืน earned authority ส่วน merge ที่ `:97–104` รักษา remote/local evidence ของ round เดียวกัน

อ่าน regressions จริงใน `server/earned-case-passes.test.mjs`: Node/D1 high100 → lower60 ก่อน FIRST receipt, stage composition, owner/round isolation, late contradictory-event race และ migration replay; `src/game/tests/earnedPassRestore.test.ts` ตรวจจริงผ่าน snapshot/sync pull/fresh restore และ raw candidate negative ส่วน `server/cloudflare-miniflare.test.mjs:215–243` ใช้ actual D1 account API, progress ก่อน events, PUT เก็บ prior proof, GET latest60/earned100/no receipt แล้ว POST ครั้งแรกสำเร็จ และ round ที่ไม่มี events ถูกปฏิเสธ ไม่ใช้ existing receipt reprint แทนกรณีนี้

Reviewer รัน pure in-memory object probe เพียงหนึ่งครั้ง: เรียก start/applyCaseResult สำหรับ full100 สองเคสแล้ว lower60, สร้าง courseSnapshot จริง, restore ด้วย verified metadata จำลอง, เรียก local/server eligibility ด้วย committed mission events ที่ผูก full attempt และสลับ stage-6 source เป็น attempt ที่ไม่มี events เพื่อ negative check ไม่มี DB/network/browser หรือ persistent storage write ผลตรงข้ามกับ probe ที่ยืนยัน P1 เดิม: serverEligible เปลี่ยนจาก false เป็น true โดย latest ยัง 60

```text
EVIDENCE — reviewer
cwd: C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish
$ $probe | node --import tsx --input-type=module
{"receipt":null,"latest":60,"earned":100,"localEligible":true,"serverEligible":true,"validAttempt":true,"wrongStageAttempt":false}
exit: 0
```

คำสั่งส่ง JavaScript ที่สร้างในตัวแปร PowerShell $probe เข้า stdin; probe ใช้ function exports จาก source ปัจจุบัน ไม่ import test modules ไม่รัน suite และ server-earned metadata ใน probe เป็น synthetic input ไม่ใช่การพิสูจน์ database persistence เพิ่มจาก reviewer

ข้อจำกัด compatibility ที่ยังมีแต่ไม่ใช่ unresolved P1 เดิม: legacy history ที่ไม่มี attempt/stage provenance หรือ events พอไม่สามารถ fabricate historical grant ได้; unnamed legacy latest result ยังใช้ reconciliation envelope เดิม ไม่อ้างว่าประวัติทุกรุ่นกู้ย้อนหลังได้ การใช้งานใหม่ที่มี provenance และ earned proof ครอบคลุม contract ที่เป็นต้นเหตุ finding

### P2 resolved — trigger-safe harness และ protection ยังทำงาน

`server/cloudflare-miniflare.test.mjs:16` ใช้ helper ใหม่; `server/sql-statements.mjs:7–31` ข้าม quoted content/comments และนับ BEGIN/CASE/END ของ trigger จึงไม่ตัด internal semicolon แบบเดิม อ่าน `server/sql-statements.test.mjs:7–27` ซึ่งโหลด actual schema, ทดสอบ quoted/nested CASE และ reject DELETE รวมทั้ง actual Miniflare protection test ที่ `server/cloudflare-miniflare.test.mjs:208–213` ยืนยัน error `research_player_delete_blocked` และ row ยังอยู่ Production trigger body ไม่ถูกแก้/ลบใน schema diff; migration 0005/0006 เพิ่มเฉพาะตาราง

ตรวจ raw implementer log `tmp/skills/deployment-qa-2026-12-29/backend-review-fixes-final.log`: มี protection test และ earned-before-first-issuance API test ผ่าน พร้อม real Miniflare tests ทั้งหกใน run เดียว สถานะ missing dependency และ incomplete-trigger failure ด้านบนเป็น historical และไม่ใช่สถานะล่าสุด

```text
EVIDENCE — implementer log inspected; NOT a reviewer rerun
cwd: C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish
$ npm.cmd run test:backend
ℹ tests 119
ℹ pass 113
ℹ fail 0
ℹ skipped 6
exit: 0 (per chronological implementer handoff)
$ npm.cmd run test:game
ℹ tests 355
ℹ pass 355
ℹ fail 0
ℹ skipped 0
exit: 0 (per chronological implementer handoff)
```

หก backend skips เป็น environment skips ตาม handoff ไม่ใช่ Miniflare skips และไม่บวกหก Miniflare ซ้ำใน totals Frontend raw log ตรวจจาก `game-review-fixes-final.log`; typecheck/build/isolated UI success เป็น implementer evidence ตาม handoff ไม่ใช่ผลรันใหม่ของ reviewer

```text
EVIDENCE — reviewer context/hygiene
cwd: C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish
$ orca orchestration brief --dispatch ctx_587afea10b9f
task_70593c9e25b3; bounded verification
exit: 0
$ trail map
The term 'trail' is not recognized
PowerShell command failure; Trail did not launch
$ Test-Path .trail/cache/INDEX.md
False
$ git rev-parse HEAD
62e2e62ef065897555589ca99f5c9b7ab2731751
exit: 0
$ git diff --check
(no output)
exit: 0
```

ใช้ focused source/diff fallback ตาม AGENTS เมื่อ Trail/cache ไม่พร้อม; rg หนึ่งคำสั่งระบุ wildcard path ที่ไม่มีอยู่บน Windows แล้ว exit 1 ก่อนอ่าน exact committedAttempts path ต่อ ไม่ใช่ application failure ใช้ project reporting skill เดิม รายงานผลเฉพาะ snapshot ที่ dispatch ระบุ

NOT RUN โดย reviewer: full backend/frontend suites, actual Miniflare rerun, browser/server/live sessions, dependency install, production data, migration/deploy/commit/push, clinical checks และ snapshot export ตาม scope ไม่แตะ clinical baseline ที่ stale Coordinator รับช่วง final diff/commit และ release/migrations ที่ต้องได้รับอนุญาตแยกต่างหาก การ resolved ข้อค้นพบสองข้อนี้ไม่เท่ากับ release approval
