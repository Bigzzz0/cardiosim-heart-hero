# คู่มือนำร่อง skills: ตรวจผู้ป่วยครั้งแรกแล้วเปิดแฟ้ม

วันที่ 20 ธันวาคม 2026 · Panda ทำหน้าที่ Hawk · สถานะ: รัน automated browser pilot แล้ว 6/6 PASS หลังแก้ fixture เคส 2; ดู [ผลจริงและ failure ครั้งแรก](pilot-results.md) ยังเหลือ human checks ด้านล่าง

**ส่งต่อแบบสั้น:** ตรวจ `case-01` และ `case-02` ด้วยเมาส์บน desktop, touch บน mobile และคีย์บอร์ดบน desktop อย่างละรอบ เริ่มรับเวร → ซักประวัติ → เลือกหัวฟังตรวจทรวงอก → เปิดแฟ้ม จบแค่นี้ ไม่เดินยา/ECG/หลักสูตร/เกียรติบัตร ใช้ผู้เล่นสมมติ เก็บผลจริงแยกจากข้อเสนอ UX และให้ Hawk ถือ browser เพียงคนเดียว

## ฐานข้อมูลและความพร้อม

อ่าน `AGENTS.md`; Trail ใน PATH และ `.trail/cache/INDEX.md` ไม่มีตามการตรวจที่บันทึกใน [ux.md](ux.md#ขอบเขตและที่มาของข้อมูล) จึงใช้ fallback: `rg` หา literal ที่เกี่ยวข้องใน docs/config/tests แล้วอ่าน source เฉพาะช่วงที่ระบุด้านล่าง การอ่านโค้ดยืนยันเพียงว่ามี affordance/เงื่อนไข ไม่ใช่ผล runtime

- [README](../../README.md): เปิดฉากด้วย query `case`; การทดสอบฉากโดยตรงไม่พิสูจน์การจบหลักสูตร
- [verticalSlice.ts:79](../../src/game/cases/verticalSlice.ts#L79)–86: เริ่มดูแล → `PATIENT_INFORMATION` ใช้ `interview` ที่ `head` → `ASSESSMENT` ใช้ `stethoscope` ที่ `chest` เป็นเครื่องมือแรกในรายการ
- [case02.ts:8](../../src/game/cases/case02.ts#L8)–9, 49–58: เคส 2 clone โครงเคสแรกและเปลี่ยนข้อมูล/feedback; ไม่ใช้ภาพหรือประวัติเคส 1 เป็น expected ของเคส 2
- [MedicalToolTray.tsx:51](../../src/game/components/MedicalToolTray.tsx#L51)–59: ปุ่มอุปกรณ์มี `data-tool-id`, `aria-pressed`, คีย์ลัดเลข และปุ่ม “เปิดแฟ้มผู้ป่วย” พร้อม F
- [PatientHotspotLayer.tsx:98](../../src/game/components/PatientHotspotLayer.tsx#L98)–108: จุดตรวจเป็น button มีชื่อและ `tabIndex=0` เมื่อยังเป็นเป้าหมายของภารกิจ; click ใช้ตำแหน่งจุดตรวจ
- [main.tsx:397](../../src/game/main.tsx#L397)–417, 420–443: คีย์ 1 เลือกเครื่องมือที่ยังใช้ได้, F เปิด/ปิดแฟ้ม, Escape ยกเลิก/ปิด; modal ย้าย focus ไปปุ่มปิด กัก Tab ภายใน และคืน focus เมื่อปิด
- [Interview.tsx:34](../../src/game/components/Interview.tsx#L34)–36, 66–80: คำถามเป็นปุ่ม; “เริ่มประเมิน” ปรากฏเมื่อถามคำถาม relevant ครบ ไม่กำหนดว่าถามครั้งเดียวแล้วข้ามได้
- [PatientChartModal.tsx:25](../../src/game/components/PatientChartModal.tsx#L25)–29, 81–92: แฟ้มใช้ entries ที่ค้นพบและมีปุ่ม “ปิด Chart”
- [test-game-storybook.mjs:18](../../scripts/test-game-storybook.mjs#L18)–40: ตัวอย่าง gesture ไป head/chest, ถาม `ask-1,3,5,6,7`, และตรวจจำนวนแฟ้มเพิ่มหลังการตรวจเสร็จ เป็นแนวทางอ่าน ไม่ได้รันในงานนี้

Gate เป็นผลงานอีก worker และยังไม่ถือว่าพร้อมจน Viper ส่งมอบ ห้ามใช้คู่มือนี้เป็นคำยืนยันว่าไฟล์ gate มีหรือทำงานแล้ว เมื่อส่งมอบแล้วจึงใช้ contract เช่น `node scripts/skills/gate.mjs --area layout --dry-run` หรือ `--area engine --dry-run` เพื่ออ่านแผน check ที่เกี่ยวข้อง ไม่เรียก flags ที่ยังไม่ได้ยืนยัน และไม่ถือ dry-run ว่าตรวจเกมแล้ว ดู [QA](qa.md) สำหรับ dependencies, พอร์ตเฉพาะ suite และข้อจำกัด lifecycle

## ก่อนเริ่มและเริ่มบริการ (ทำภายหลัง setup เท่านั้น)

ผู้ประสานงานระบุ commit/dirty state, ผู้ถือ browser, URL, เครื่องมือ/รุ่น และ run slug ไม่ต้องมี ClickUp ID งานนี้ห้าม agent อื่น navigate/reload session ระหว่าง Hawk ตรวจ Panda อ่านหลักฐานอย่างเดียว ไม่เริ่ม browser คู่ขนาน

ใช้ PowerShell จาก repo root ตรวจ dependencies และ listener ก่อน ไม่ติดตั้งหรือเปลี่ยน global settings ตามคู่มือนี้:

```powershell
Get-Location
git rev-parse --short HEAD
git status --short
Test-Path node_modules/vite/bin/vite.js
Get-NetTCPConnection -State Listen -LocalPort 3000 -ErrorAction SilentlyContinue
```

ถ้า dependencies/เครื่องมือ browser ที่เลือกไม่พร้อม ให้ `BLOCKED_ENV` พร้อมสิ่งที่ขาด หากพอร์ตมี listener ให้ผู้ประสานงานยืนยันว่าเป็นบริการ checkout/commit ที่ต้องการก่อนใช้ ห้าม kill ตามพอร์ตหรือเดาจาก HTTP 200 ว่าใช่ checkout นี้ ถ้ายืนยันไม่ได้ให้ block ถ้าพอร์ตว่างและการเริ่มบริการอยู่ในขอบเขตงานรอบนั้น ให้เปิด terminal ที่ผู้ประสานงานจัดให้แล้วรัน:

```powershell
npm.cmd run dev -- --host 127.0.0.1 --port 3000 --strictPort
```

จากอีก terminal ตรวจ readiness ที่ URL จริง (ลองใหม่ไม่เกิน 60 วินาทีแล้ว block พร้อม log):

```powershell
Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/game.html?case=case-01' -TimeoutSec 5 | Select-Object StatusCode
```

ต้องได้ response สำเร็จจากบริการที่ยืนยัน owner แล้ว และใน browser มี canvas, หน้ารับเวรและปุ่ม “เริ่มดูแลผู้ป่วย” ไม่ใช้ sleep คงที่แทน readiness หลังปรับ viewport รอ canvas/จุดตรวจอยู่ตรงภาพก่อนทำ gesture บันทึกบริการที่เริ่ม/ใช้ร่วม/เหลือไว้ ไม่หยุดบริการของ worker อื่น

## URL, fixture และ reset

- เคส 1: `http://127.0.0.1:3000/game.html?case=case-01`
- เคส 2: `http://127.0.0.1:3000/game.html?case=case-02`
- Desktop: 1366×768 CSS px, เมาส์จริงและรอบคีย์บอร์ดแยก; Mobile: 390×844 CSS px พร้อม touch emulation ระบุชัดว่าไม่ใช่เครื่องจริง
- Fixture = เริ่มฉากใหม่จากรับเวร ไม่มี seed checkpoint และไม่มี `from=web`/retry query เปิด browser context/profile ทดสอบใหม่ต่อคู่เคส/input รวม 6 รอบ (`case01-mouse`, `case02-mouse`, `case01-touch`, `case02-touch`, `case01-keyboard`, `case02-keyboard`) ไม่ใช้ปุ่ม resume และไม่ล้าง storage โปรไฟล์ผู้ใช้จริง
- ผู้เล่นสมมติใน run metadata: `SKILLS-PILOT-001`, ชื่อ “ผู้ทดสอบจำลอง” Direct scene ไม่มีขั้นลงทะเบียน จึงเป็นชื่อกำกับหลักฐาน ไม่อ้างว่าเกมบันทึก learner ID นี้; การแยกผู้เล่น/หลักสูตรอยู่นอก pilot
- เหตุผลที่แยก context: [checkpoint.ts:5](../../src/game/core/checkpoint.ts#L5)–7 และ [courseProgress.ts:21](../../src/types/courseProgress.ts#L21)–23 แสดงว่า direct scene ใช้ checkpoint ที่ไม่ผูก student ID แบบ `from=web` หากพบเซฟเดิมให้ปิด context ทดสอบและสร้างใหม่ ไม่แก้ key เองให้เหมือนเล่นสำเร็จ

## ขั้นตอนทำซ้ำแต่ละเคส

| ขั้น | เมาส์ / touch | คีย์บอร์ดบน desktop | Expected ที่อ่านได้จากระบบปัจจุบัน |
|---|---|---|---|
| 01 รับเวร | เปิด URL เคส กด/แตะ “เริ่มดูแลผู้ป่วย” | Tab ไปปุ่มแล้ว Enter | ข้อมูลรับเวรตรงเคส; เห็นภารกิจฟังอาการและอุปกรณ์ซักประวัติ |
| 02 ฟังผู้ป่วย | ลาก “ซักประวัติ” ไปศีรษะ หรือรอบทางเลือกแตะอุปกรณ์แล้วแตะศีรษะ โดยจดว่าทำแบบใด | กด 1; ตรวจสถานะ selected แล้ว Tab ไป button จุดศีรษะ กด Enter | เลือกอุปกรณ์อย่างเดียวไม่ทำการตรวจ; ใช้ที่ head แล้วเปิดแผ่นซักประวัติเมื่อกิจกรรมเสร็จ |
| 03 เข้าประเมิน | ถามปุ่มคำถามจนปุ่ม “เริ่มประเมิน” ปรากฏ แล้วกด/แตะ | Tab/Enter เลือกคำถาม เลื่อนรายการตามจำเป็น แล้วกด “เริ่มประเมิน” | เห็นคำตอบที่เลือกและเข้าภารกิจ ASSESSMENT; ผู้ตรวจใช้ fixture คำถาม `ask-1,3,5,6,7` ตามสคริปต์เดิมได้ แต่ไม่ตีความเป็นการรับรองคำตอบคลินิก |
| 04 เลือกหัวฟัง | กด/แตะ Stethoscope (“หัวฟัง” บนจอแคบ) โดยยังไม่กดจุดตรวจ | Tab ไปปุ่มเครื่องมือ `data-tool-id=stethoscope` แล้ว Enter หรือกด 1 ใน ASSESSMENT | aria-pressed/สถานะเลือกเปลี่ยน; จำนวนแฟ้มยังไม่เพิ่มจากการเลือกอย่างเดียว บันทึกจำนวนก่อนตรวจ |
| 05 ตรวจทรวงอก | ลากหัวฟังไปทรวงอก; สำหรับรอบ tap ทางเลือกให้แตะหัวฟังแล้วแตะจุดทรวงอกแทน | Tab ไป button “ทรวงอก · ใช้ Stethoscope” แล้ว Enter | มีสถานะกำลังตรวจ แล้วเสร็จ; entries เพิ่มหลังตรวจครบ ไม่ใช้แค่ภาพเครื่องมือแตะตัวเป็นหลักฐานว่าสำเร็จ |
| 06 เปิดแฟ้ม | กด/แตะ “เปิดแฟ้มผู้ป่วย” | Tab ไปปุ่มแฟ้มแล้ว Enter (ใช้ F ตรวจเสริมได้) | dialog “แฟ้มผู้ป่วย” มีข้อมูลที่ค้นพบและผลฟังปอดของเคสนั้น เคส 1 มีรายการ Auscultation; เคส 2 ใช้ข้อความเคส 2 ไม่ปะปนประวัติหญิง 65 ปี |
| 07 ปิดและจบ | กด/แตะ “ปิด Chart” | ตรวจ focus ที่ปิด Chart, Tab/Shift+Tab ภายใน dialog แล้ว Escape | แฟ้มปิดและ focus คืนผู้เปิดตามโค้ด; เก็บ console error และหยุดก่อนภารกิจถัดไป |

ใช้ locator/ชื่อปุ่มเพื่อหาสิ่งที่เห็นจริง ไม่ hardcode พิกัดโลก 550/395 เป็นพิกัดหน้าจอ หาก label เปลี่ยนให้บันทึกความต่าง อย่าข้ามไป control อื่นแล้วนับว่าขั้นเดิมสำเร็จ กรณีสั้นเกินจับสถานะกำลังตรวจ ให้บันทึกข้อจำกัด อย่าอ้างว่าตรวจ timing แล้วจากภาพหลังจบ

## เกณฑ์และการตัดสิน

**เกณฑ์ปัจจุบันที่มีที่มา:** mapping เครื่องมือ/จุดตรวจตาม case config, การถามครบก่อนเริ่มประเมิน, การใช้คีย์/ปุ่มที่ source ระบุ, entries หลังตรวจครบตาม [bedside Implementation](../cardiosim-bedside-playtest.md#implementation) และ focus modal ตาม source ข้างต้น ยังต้องสังเกตจริงก่อนให้ผล

**เกณฑ์ UX ที่เสนอเพิ่มเติม:** คนใหม่เข้าใจท่าลากโดยไม่สอน; จุดกดไม่ถูกบังทั้งสองขนาด; เส้นทางคีย์บอร์ดไม่มีจุดติดระหว่าง controls; การยกเลิกไม่สร้างข้อมูลซ้ำ; ไม่มี error ที่ขัดขวางงาน ข้อเสนอเหล่านี้ไม่ใช่คำยืนยันว่ารองรับครบหรือพบ bug แล้ว ให้ผู้ประสานงานระบุใน brief ว่ารับข้อใดเป็นเกณฑ์นำร่อง

- `PASS`: ทำขั้นที่ระบุครบ มี actual/หลักฐานตรง requirement หรือเกณฑ์ที่รับเป็นขอบเขตแล้ว; ผ่านเฉพาะคู่เคส/input นั้น
- `FAIL`: มีพฤติกรรมจริงขัดเกณฑ์ดังกล่าว พร้อมขั้นซ้ำและผลกระทบ ไม่สรุปจากภาพเก่าที่หายหรือจากโค้ดอย่างเดียว
- `BLOCKED_ENV`: dependencies/browser/server/owner/สิทธิ์เก็บหลักฐานไม่พร้อมจนตรวจไม่ได้ ระบุขั้นที่ยังไม่ได้ทำ
- `ยังไม่ตรวจ/ขาดหลักฐาน`: ยังไม่รันหรือหลักฐานไม่พอ ไม่เท่ากับ runtime failure และไม่ใช้เป็น PASS ความต้องการที่ยังเป็นข้อเสนอให้บันทึก observation แยก

## หลักฐานและตารางกรอกหลังตรวจจริง

Root: `screenshots/qa/skills-pilot/<run>/` เช่น `r0` เลือกรอบใหม่ไม่ทับเดิม ไม่ต้อง ClickUp ID หรืออนุมัติโฟลเดอร์ซ้ำ ภายในงานที่ได้รับมอบหมาย ก่อนเขียนจริงรัน:

```powershell
git check-ignore -- screenshots/qa/skills-pilot/r0/report.md
```

ต้องยืนยันว่า path ถูก ignore ก่อนสร้างหลักฐาน; ถ้าไม่ถูก ignore ให้ block การเขียนและส่งเหตุผล ห้ามแก้ ignore/settings เองตามคู่มือนี้ เก็บ `report.md`, `data/run-context.json`, `data/console.log` และภาพ `screenshots/<case>-<input>-s<NN>-<state>.png` เช่น `case02-touch-s05-chest-complete.png` ภาพต่อขั้นที่อ้างถึง ไม่จำเป็นต้องภาพทุก animation บันทึกจำนวนก่อน/ระหว่าง/หลังตรวจใน actual ด้วย ไม่บันทึกวิดีโอ เก็บชื่อดาวน์โหลดเดิมหากมีโดยไม่ได้ตั้งใจและระบุเหตุ ไม่สร้าง download เป็นขั้นเพิ่ม

คัดลอกตารางนี้แยกทั้ง 6 รอบ และเพิ่มส่วน gesture ทางเลือกเมื่อได้รับมอบหมาย; ช่องว่างไม่ได้หมายถึง PASS:

เคส: ____ · input: ____ · viewport: ____ · run/commit: ____ · ผู้ถือ browser: ____

| ขั้น | Expected/แหล่งเกณฑ์ | Actual ที่เห็น/ข้อความ/จำนวนแฟ้ม | ผล | หลักฐาน |
|---|---|---|---|---|
| 01 รับเวร | | | | |
| 02 ฟังผู้ป่วย | | | | |
| 03 เข้าประเมิน | | | | |
| 04 เลือกหัวฟัง | | | | |
| 05 ตรวจทรวงอก | | | | |
| 06 เปิดแฟ้ม | | | | |
| 07 ปิดแฟ้ม | | | | |

สรุปส่งต่อ: ทำได้ __/7 ขั้น · ไม่ได้ตรวจ ____ · อุปสรรคแรกและผลต่อผู้เรียน ____ · console ____ · path รายงาน ____ · profile/ข้อมูล/บริการที่เหลือ ____ · คืน browser ให้ผู้ประสานงานเมื่อ ____

## Human checks ที่ยังเหลือแน่นอน

1. ยังไม่ทำ five-player test: ใช้ผู้เล่นใหม่ 5 คนและคำสั่งเริ่มตาม [แผนเดิม](../cardiosim-bedside-playtest.md#five-player-test--not-yet-conducted) ไม่สอนท่าลาก เก็บ P1–P5, การลาก/ไปภารกิจถัดไปเอง, การขอความช่วยเหลือและเวลา รับตามแผนเดิมอย่างน้อย 4/5; ปัญหาซ้ำอย่างน้อย 2 คนต้องแก้และทดสอบกับผู้เล่นใหม่ งาน Hawk ไม่ทดแทนส่วนนี้
2. ยังไม่ตรวจเครื่องมือถือจริง/Safari, screen reader ภาษาไทย, zoom 200%, reduced motion, keyboard จอและเปลี่ยนแนว คู่มือสอง viewport และ DOM keyboard steps ไม่รับรอง accessibility ครบ
3. ผู้เชี่ยวชาญยังต้องพิจารณาเนื้อหาตาม [clinical review](../clinical-review/README.md) และรุ่น snapshot การเห็นข้อความตรงเคสไม่ใช่การรับรองทางคลินิก ไม่เพิ่มคำแนะนำการรักษาใน pilot

## คำขอดิบสำหรับทดลอง workflow เอกสารแยกต่างหาก

ส่งเฉพาะข้อความในกรอบนี้ให้ workflow trial ภายหลัง ไม่ใช้เป็นคำขอแก้ในงาน Panda นี้ และไม่แนบวิธีทำหรือคำตอบสำเร็จรูป:

> ปรับ quick-start ของ skill-integration ให้ developer ใหม่รู้วิธีรัน docs-only gate จาก PowerShell และหา report ที่ได้

สถานะเอกสาร: คู่มือนี้เริ่มจากการอ่าน source; ผลรัน dev server/browser pilot จริงและ docs gate บันทึกแยกใน [pilot-results.md](pilot-results.md) โดยเก็บ failure ครั้งแรกไว้ด้วย เคส 2 ต้องถาม `ask-1,2,4,6,7` ต่างจากตัวอย่าง fixture เคส 1 ด้านบน Human checks ยังไม่ได้รัน
