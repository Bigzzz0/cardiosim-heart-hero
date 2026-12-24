# นำ skills pack มาใช้กับ CardioSim

เอกสารชุดนี้สรุปการประเมิน `D:\skills-pack-2026-12-18.zip` โดย agent สามบทบาท วันที่ 20 ธันวาคม 2026 แต่ละตัวทำงานในแท็บ Orca แยกกันและเขียนคนละไฟล์

| บทบาท / แท็บ | ผลงาน | ใช้อ่านเมื่อ |
| --- | --- | --- |
| Wolf - Workflow | [ข้อเสนอ workflow](workflow.md) | จะปรับ skills, role prompts และ helper ให้ใช้กับ Codex / Orca |
| Viper - QA | [ข้อเสนอ QA adapter](qa.md) | จะเลือก npm checks และออกแบบ gate บน Windows |
| Panda - UX | [checklist UX และงานนำร่อง](ux.md) | จะตรวจเส้นทางเรียน ฉากเกมทั้งสองเคส มือถือ และการเข้าถึง |

## ข้อตกลงสำหรับการนำไปพัฒนาต่อ

- ใช้ checkout และ lifecycle ของ Orca ปัจจุบัน กำหนดเจ้าของไฟล์แต่ละงาน และจัดคิว browser checks ทีละงาน
- รับ requirement จาก local spec ได้ ใช้ task slug เมื่อไม่มี ticket; ClickUp เป็นทางเลือกตามงาน
- เรียก npm scripts ที่มีอยู่ใน [package.json](../../package.json) และเลือกชุดตามขอบเขตในเอกสาร QA ตัวอย่างเช่น `typecheck`, `test:game`, `test:game:resume` และ `test:game:layout`
- ใช้ `tmp/skills/<run-slug>/` สำหรับ scratch / ledger และ `screenshots/qa/<task-slug>/<run>/` สำหรับหลักฐาน browser เป็นค่าเริ่มต้น ทั้งสอง root มี ignore rule อยู่แล้ว; ตรวจ `git check-ignore` ก่อนเขียนหลักฐานจริง
- เก็บคำสั่ง ผลลัพธ์ ขอบเขตที่ตรวจ และรายการ `NOT RUN` ตามจริง การตรวจ snapshot ของเนื้อหาคลินิกแยกจากการรับรองโดยผู้เชี่ยวชาญตาม [ขั้นตอนของโครงการ](../clinical-review/README.md)

## สถานะ

Implementation รุ่นแรกและงานนำร่องเสร็จแล้ว: gate รวมผ่าน TypeScript, unit tests 32 ข้อและ helper tests 24 ข้อ; browser pilot ผ่าน 6/6 รอบ อ่าน [ผลตรวจรวมและข้อจำกัด](verification.md) และ [ผล browser พร้อมหลักฐาน](pilot-results.md) สำหรับขอบเขตที่ตรวจจริง

มี project-local skills สำหรับ [เขียนแผน](../../.agents/skills/cardiosim-plan-write/SKILL.md), [ทำตามแผน](../../.agents/skills/cardiosim-plan-run/SKILL.md) และ [รายงานหลักฐาน](../../.agents/skills/cardiosim-agent-report/SKILL.md) รวมถึง gate ที่เรียกผ่าน Node ได้แล้ว ตรวจ interface ปัจจุบันด้วย `node scripts/skills/gate.mjs --help` ก่อนใช้ ข้อเสนอใน workflow/QA/UX ยังต้องแยกจากความสามารถที่ตรวจพบจริง; การมี skills และ gate ไม่ได้ยืนยันว่าติดตั้ง hooks หรือทดสอบเกมแล้ว

## Quick-start: docs-only gate จาก PowerShell

เปิด PowerShell ที่ **repo root** (โฟลเดอร์ที่มี `package.json`, `AGENTS.md` และ `scripts/`) โดยต้องเรียก `node` และ `git` ได้ งานเอกสารนี้ไม่ต้องเปิด server/browser หรือรัน npm suites อ่าน [แผนงานตัวอย่าง](pilot-plan.md) สำหรับขอบเขตและเกณฑ์รับงาน; [pilot.md](pilot.md) เป็นงาน browser อีกขอบเขตหนึ่ง

```powershell
Get-Location
node --version
git --version
node scripts/skills/gate.mjs --help
if ($LASTEXITCODE -ne 0) { throw 'Gate help failed; resolve tool readiness first.' }
```

ตัวอย่างนี้เลือก README และแผนที่งานนี้เป็นเจ้าของด้วย `--file` ซ้ำ เพื่อไม่รวมงานของคนอื่นใน shared checkout หากใช้กับงานอื่นให้เปลี่ยนรายการเป็นไฟล์ของงานนั้น อย่าใช้ `--area docs` เพื่อบังคับไฟล์ที่ gate ยังรู้จักไม่ได้ให้ดูเหมือนตรวจผ่าน หากไม่ระบุ scope gate จะเลือก staged/unstaged/untracked changes ปัจจุบันทั้งหมด

สร้างชื่อ report ใหม่ทุกครั้งและตรวจ ignore ก่อนเขียน โดย `--report` ต้องเป็น repo-relative `.json` ใต้ `tmp/` หรือ `screenshots/` ที่ git ignore:

```powershell
$runId = [guid]::NewGuid().ToString('N')
$dryReport = "tmp/skills/forward-test/quick-start-$runId-dry.json"
$report = "tmp/skills/forward-test/quick-start-$runId.json"
git check-ignore -- $dryReport $report
if ($LASTEXITCODE -ne 0) { throw 'Report paths must be ignored; stop before writing.' }

node scripts/skills/gate.mjs --file docs/skill-integration/README.md --file docs/skill-integration/pilot-plan.md --dry-run --report $dryReport
$dryExit = $LASTEXITCODE
"Dry-run exit: $dryExit; report: $dryReport"
Get-Content -LiteralPath $dryReport -Encoding utf8
```

คาดว่า dry-run จะเลือก `plan.checks` เป็น `markdown`, มีผล `NOT_RUN` และ exit **3** เพราะอธิบายการเลือกเท่านั้น ยังไม่ได้ตรวจเอกสาร หาก scope หรือผลต่างจากนี้ ให้ตรวจ JSON ก่อนรันจริง

```powershell
node scripts/skills/gate.mjs --file docs/skill-integration/README.md --file docs/skill-integration/pilot-plan.md --report $report
$gateExit = $LASTEXITCODE
"Gate exit: $gateExit; report: $report"
Resolve-Path -LiteralPath $report
$result = Get-Content -LiteralPath $report -Raw -Encoding utf8 | ConvertFrom-Json
$result | Select-Object exitCode, dryRun
$result.plan
$result.results | Format-List
```

report อยู่ที่ค่าของ `$report` ภายใต้ repo root; `Resolve-Path` แสดงพาธเต็ม และ `Get-Content` ใช้เปิดอ่านได้ ผลที่คาดสำหรับสองไฟล์นี้คือ exit **0**, `dryRun: false`, check `markdown` สถานะ `COMPLETE` และ `failures`/`unavailable` ว่าง หากจะรันใหม่ ให้เริ่มสร้าง `$runId` ใหม่ เพราะ gate ไม่เขียนทับ report เดิม

| Exit | ความหมาย |
| --- | --- |
| 0 | ตรวจที่เลือกเสร็จครบ; docs-only เป็นผลตรวจขอบเขตเอกสาร |
| 1 | พบ check ล้มเหลว เช่น ลิงก์ภายในไม่มีปลายทาง |
| 2 | usage/config ไม่ถูกต้อง เช่น พาธ report ใช้ไม่ได้ |
| 3 | สรุปผลไม่ได้/สภาพแวดล้อมไม่พร้อม รวมถึง dry-run |

docs-only gate ตรวจว่าไฟล์ปลายทางของลิงก์ Markdown ภายในมีอยู่ ไม่ตรวจ anchors, URL ภายนอก, rendering, ความถูกต้องของข้อความ หรือ encoding จึงต้องอ่านทบทวนขอบเขต แหล่งอ้างอิง ลิงก์ และภาษาไทยเพิ่มเติม ผลนี้ไม่ใช่ app test pass; บันทึกคำสั่ง exit และรายการ checks ที่ไม่ได้รันตาม skill รายงานหลักฐาน
