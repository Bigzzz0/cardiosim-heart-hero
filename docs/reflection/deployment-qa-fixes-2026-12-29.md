# ผลแก้ deployment QA วันที่ 29 ธันวาคม 2026

**ผลแก้หลัง independent review:** P1/P2 มี implementation และ regression เพิ่มแล้ว (ไม่ใช่ independent approval) Backend ล่าสุด 119 tests: 113 pass, 0 fail, 6 skipped; frontend 355/355; actual Miniflare รวม 6 tests อยู่ใน backend run ที่ผ่าน เก็บคำตัดสิน review เดิมไว้และ append implementer resolution ใน [รายงาน review](deployment-qa-review-2026-12-29.md) ผล missing-dependency และ incomplete-trigger initialization ก่อนหน้านี้เป็นประวัติซึ่งถูก supersede ด้วยผลรันใหม่นี้

เพิ่ม `earned_case_passes` และ migration 0006 แยกหลักฐานสิทธิ์ผ่านจาก latest score ตัวเลือก `qualifyingAttempts` มี schema จำกัดสองเคสและ attempt/stage provenance ไม่ใช่ best-score flag เซิร์ฟเวอร์ใช้เฉพาะ events เจ้าของ+รอบ+attempt/ด่าน ตรวจความครอบคลุมภารกิจและ reconciliation เดิม ก่อน INSERT guarded proof การอ่านรอบส่งกลับเฉพาะ `earnedPasses` ที่ยังตรวจได้ การผ่าน 100 แล้ว replay 60 จึงออกครั้งแรกและกู้สิทธิ์บน storage ใหม่ได้ โดย latest ยังคง 60 Stage replacement รวมเฉพาะ ledger ของเจ็ดด่านที่ระบุจริง ไม่คิดผิด/สำเร็จด่านเดิมที่ถูกแทนซ้ำ และไม่ให้ stage-only claim แทน full-case evidence ประวัติเก่าที่ไม่มี provenance/events พอไม่ถูกเติมสิทธิ์ย้อนหลัง

Miniflare harness ใช้ SQL tokenizer ที่รักษา trigger BEGIN/CASE/END, comments และ quoted semicolons แทนการ split ทุก semicolon พร้อม regression บน Node SQLite และ actual Miniflare ว่า research protection trigger ยังปฏิเสธ DELETE เนื้อหา trigger ไม่ถูกลดทอน ไม่มี clinical snapshot source file เปลี่ยนและไม่ export snapshot; baseline clinical gate เดิมยังรอเจ้าของคลินิก

รายละเอียดช่วงแรกด้านล่างเป็นหลักฐานตามลำดับเวลา ไม่ใช่สถานะสุดท้ายหลัง review ส่วนผล typecheck/build/UI และ source identity ล่าสุดดู section follow-up ใน ignored fix-report

แก้บน branch `fix/deployment-qa-account-certificates` จาก `origin/main` ที่ `62e2e62ef065897555589ca99f5c9b7ab2731751` โดยเก็บ branch `integrate-skills-pack` ที่ `ccfb6f1` ไว้ ไม่มี commit, push, migration บนฐานจริง หรือ deploy

เกียรติบัตรบัญชีใหม่บันทึก receipt แยกจากโปรไฟล์ด้วย key บัญชี+รอบ เก็บชื่อที่ยืนยัน อีเมลจาก session และวันออกครั้งแรกจากเซิร์ฟเวอร์ ทั้ง Cloudflare D1 และ Node/SQLite ใช้ตัวตรวจ assessment และ `reconcileCaseScore` เดิมกับเหตุการณ์ของเจ้าของรอบ ก่อน INSERT ที่ตรวจ payload/revision/จำนวนเหตุการณ์ซ้ำแบบ atomic คำขอพร้อมกันและ retry หลังคำตอบสูญหายได้ receipt แรกเดียวกัน `GET /progress` แนบ receipt ของเจ้าของเฉพาะหน้าที่อ่าน UI ใช้ชื่อ/อีเมล/วันที่จากใบเดิม รวม print media การแก้โปรไฟล์และผล replay ที่ลดลงไม่ออกใบใหม่

เพิ่ม migration แบบ additive [0005_account_certificates.sql](../../cloudflare/migrations/0005_account_certificates.sql) และอัปเดต schema สำหรับฐานใหม่ Node สร้างตารางเพิ่มเมื่อเปิดฐานตามระบบเดิม ไม่เปลี่ยนข้อมูลวิจัยหรือ schema ของ progress payload และไม่อัปโหลดโปรไฟล์ทั้งชุด เกียรติบัตร local-only เดิมเก็บวันที่ในเครื่องต่อ แสดงข้อจำกัดว่าไม่มี server confirmation ไม่ backfill วันที่จาก client flags และไม่สร้าง receipt ให้ record เก่าที่ไม่มีหลักฐาน ไม่สามารถกู้ใบ local-only เดิมจากเครื่องอื่นได้ Guest ยังคงเป็น local-only

การ์ดฉุกเฉินปฏิเสธการใช้การ์ดเดียวในหลายช่องที่ engine ร่วมของ click/keyboard และ explicit drop แสดงคำแนะนำให้นำออกจากช่องเดิมก่อนย้าย ไม่มีการคิดคะแนนจากการจัด draft การแก้/นำออก/Undo ยังใช้เส้นทางเดิม Restore ล้างเฉพาะช่องซ้ำใน draft เก่าและปลด confirmed เพื่อให้จัดใหม่ได้ คงคะแนนและข้อมูลอื่น กฎการให้คะแนนและเนื้อหาคลินิกไม่เปลี่ยน

แก้ข้อความ login ให้บอกว่าซิงก์บทเรียนและผลเคส ส่วนจุดเล่นกลางเคสอยู่เครื่องเดิม อัปเดต privacy copy แยกชื่อบนใบที่ออกแล้วออกจากโปรไฟล์ในเครื่อง ใน dashboard ระหว่างโหลดรอบ แสดงสถานะโหลดแทนตารางคะแนน/จำนวนเคสชั่วคราว คะแนนจริง `0/10` ยังแสดงเป็นศูนย์ หน้าผล `Stage15Results` ใช้ null สำหรับคะแนนที่ยังไม่มีอยู่แล้ว จึงไม่แก้เส้นทางนั้นโดยเดาสาเหตุจากภาพ QA เก่า

ผลตรวจบน source ชุดนี้:

- `npm.cmd run test:game`: 354 tests, 354 pass, 0 fail/skip, exit 0
- targeted Node/D1/Cloudflare/auth/progress: 66 tests, 66 pass, 0 fail/skip, exit 0
- `node scripts/qa/test-account-certificate-ui.mjs`: PASS, exit 0; Chromium ใหม่บน loopback กับ API จำลอง ตรวจ failure/retry, ชื่อคงเดิม, email/print media, fresh-storage reprint ไม่ออกซ้ำ และ loading/คะแนนศูนย์ ไม่ใช่การตรวจ deployed backend หรือ physical cross-device
- `node src/backend/entry-data-notice.browser.mjs`: ผ่านทั้ง 390×844 และ 1280×800, exit 0 ตรวจ disclosure ผ่านคีย์บอร์ดบน isolated immutable build
- typecheck และ build: exit 0; build มีคำเตือน chunk >500 kB เดิม
- full backend: ยังติด `ERR_MODULE_NOT_FOUND` ของ `wrangler` ใน Miniflare; รายงานรอบเต็ม 107 tests, 100 pass, 1 fail, 6 skipped
- clinical snapshot check: exit 1 เพราะ snapshot stale บน `CaseEngine.ts` ซึ่งงานนี้ไม่แก้ ตรวจ bytes จาก HEAD พบ baseline stale เพิ่มที่ `Stage12CrisisEvent.tsx` และ `suppliedECGLayout.ts` ด้วย ไม่ export snapshot เพื่อทำให้ผ่าน และไม่เปลี่ยน expert reviews

หลักฐานดิบ คำสั่งตามลำดับ และ source identity อยู่ใน ignored `tmp/skills/deployment-qa-2026-12-29/fix-report.md` ผล QA เดิมอ่านจาก `report.md` และ `skydive-final-handoff.md` ในโฟลเดอร์เดียวกัน ไม่ถือเป็นการรันทดสอบใหม่ Trail CLI และ cache ไม่มี จึงใช้ focused documentation/source fallback และ refresh graph ไม่ได้

ผู้ประสานงานต้องทบทวน diff, จัด dependencies ที่ขาดสำหรับ Miniflare, ทบทวน snapshot baseline กับผู้รับผิดชอบคลินิก และจัดลำดับ migration/release ที่ได้รับอนุมัติแยกจากงานนี้ ยังไม่ได้ตรวจหน้าพิมพ์ด้วยเครื่องจริง มือถือจริง หรือ drag/keyboard บน browser เกมเต็ม การทดสอบการวางการ์ดครอบคลุม engine path และ Undo ไม่ใช่ physical input acceptance
