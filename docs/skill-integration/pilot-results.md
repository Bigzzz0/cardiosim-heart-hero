# ผลนำร่อง browser: รับเวรถึงเปิดแฟ้ม

วันที่ 20 ธันวาคม 2026 · Panda ทำหน้าที่ Hawk · ผลรอบแก้ automation: 6/6 PASS

การตรวจนี้เป็น automated emulation ด้วย Playwright headless ไม่ใช่ human usability test และไม่รับรองเครื่องมือถือจริงหรือ Safari ไม่แก้ game/source/clinical keys/scoring/storage เพื่อให้ผ่าน ใช้ context ใหม่ทุกคู่เคส/input เริ่ม handover จาก URL เคสจริง ไม่มี seed หรือ resume และหยุดก่อนตรวจความดัน/SpO₂ หรือภารกิจต่อไป

เปลี่ยนเฉพาะรายงานนี้และลิงก์สถานะใน pilot.md; script/logs อยู่ใน ignored paths ที่ยืนยันด้วย git check-ignore ก่อนเขียน ผู้เล่นสมมติ SKILLS-PILOT-001 / ผู้ทดสอบจำลอง เป็นชื่อกำกับหลักฐาน ไม่ใช่ ID ที่ลงทะเบียนในเกม

## ผลทั้งหกรอบหลังแก้ fixture

จำนวนเรียง ก่อนเลือก → หลังเลือก → ระหว่างตรวจ → หลังตรวจ

| เคส | Input/viewport CSS px | ผล | อุปสรรคแรก | จำนวนแฟ้ม | focus เมื่อปิด | หลักฐาน |
| --- | --- | --- | --- | --- | --- | --- |
| case-01 | mouse 1366×768 | PASS | ไม่มี | 6 → 6 → 6 → 7 | คืนผู้เปิด | [step log](../../tmp/skills/browser-pilot/trial-02/case-01-mouse-steps.json) |
| case-02 | mouse 1366×768 | PASS | ไม่มี | 6 → 6 → 6 → 7 | คืนผู้เปิด | [step log](../../tmp/skills/browser-pilot/trial-02/case-02-mouse-steps.json) |
| case-01 | touch 390×844 | PASS | ไม่มี | 6 → 6 → 6 → 7 | คืนผู้เปิด | [step log](../../tmp/skills/browser-pilot/trial-02/case-01-touch-steps.json) |
| case-02 | touch 390×844 | PASS | ไม่มี | 6 → 6 → 6 → 7 | คืนผู้เปิด | [step log](../../tmp/skills/browser-pilot/trial-02/case-02-touch-steps.json) |
| case-01 | keyboard 1366×768 | PASS | ไม่มี | 6 → 6 → 6 → 7 | คืนผู้เปิด | [step log](../../tmp/skills/browser-pilot/trial-02/case-01-keyboard-steps.json) |
| case-02 | keyboard 1366×768 | PASS | ไม่มี | 6 → 6 → 6 → 7 | คืนผู้เปิด | [step log](../../tmp/skills/browser-pilot/trial-02/case-02-keyboard-steps.json) |

ทั้งสองเคสมี History 6 และผลตรวจการหายใจ 1 หลังตรวจ รวม 7 articles เคส 1 แสดง “Auscultation / Bibasal fine crackles · ศีรษะสูง 45°” และหญิง 65 ปี เคส 2 แสดง “Auscultation / พบ fine crackles หอบและขาบวมทั้งสองข้าง · ศีรษะสูง 45°” และชาย 68 ปี; assert ว่าเคส 2 ไม่มีข้อความหญิง 65 ปี ชื่อ dialog “แฟ้มผู้ป่วย” และ focus แรก “ปิด Chart” ทุก input การตรวจ trap ใช้ Tab และ Shift+Tab อย่างละ 10 ครั้งเฉพาะสองรอบ keyboard; ทุกครั้งยังอยู่ใน dialog และ Escape คืนปุ่ม “เปิดแฟ้มผู้ป่วย”

Mouse ใช้ลาก interview → head และ stethoscope → chest โดยคำนวณจาก DOM bounds จริง; ใช้ mouse click เลือกหัวฟัง/คำถาม/แฟ้ม Touch ใช้ tool tap + hotspot tap (ทางเลือกตามคู่มือ) ไม่มี touch drag ใน pilot นี้ Keyboard ใช้ 1 สำหรับ interview และ Tab/Enter สำหรับ hotspot คำถาม หัวฟัง และแฟ้ม ไม่มี element.click ในรอบ keyboard ไม่มี internal engine call หรือ programmatic event dispatch

## ความล้มเหลวที่เก็บไว้และการแก้ automation

ครั้งแรก trial-01: case-01 ทั้ง mouse/touch/keyboard PASS; case-02 ทั้งสาม FAIL ที่ s03-questions-assessment ใช้ fixture ask-1,3,5,6,7 ตามตัวอย่างคู่มือแล้วเห็น “ประเด็นสำคัญ 3 / 5” ปุ่ม “เริ่มประเมิน” จึงไม่ปรากฏ Mouse/touch timeout 12000ms; keyboard รอปุ่มที่มองเห็นแล้ว timeout 12000ms ไม่ใช่หลักฐานว่าเกมเสีย

ตรวจปุ่มจริงและ [interviews.ts:15](../../src/game/cases/interviews.ts#L15)–22 พบ required ของเคส 2 เป็น ask-1,2,4,6,7 จึงแก้เฉพาะ ignored script ให้ถามปุ่มเหล่านี้และเพิ่ม assert เนื้อหาแฟ้ม/จำนวน articles แล้วเริ่มทั้ง 6 รอบใหม่จาก handover ไม่เปลี่ยน acceptance, app state หรือเนื้อหาคลินิก การรันครั้งแรก exit 1 และยังอยู่ใน [JSON trial-01](../../tmp/skills/browser-pilot/trial-01/results.json) พร้อม [script รุ่นแรก](../../tmp/skills/browser-pilot/trial-01/trial.mjs) และ [ภาพ failure](../../screenshots/qa/skills-pilot/trial-01/screenshots/case-02-mouse-s03-questions-assessment-failed.png)

ไม่พบ product bug เพิ่มในเส้นทางที่ตรวจ ความล้มเหลวรอบแรกเป็น fixture ไม่ตรงเคส ผล console warnings/errors และ pageerror ว่างทั้ง 12 context; raw [console trial-02](../../screenshots/qa/skills-pilot/trial-02/data/console.log) ไม่ครอบคลุมทุก network response หรือ browser diagnostic ภายนอก page

## หลักฐานรายขั้น

### case-01-mouse

ผล PASS; อุปสรรคแรก: ไม่มี; page errors 0; console error/warning 0

| ขั้น | Expected ตาม pilot | Actual | ผล | หลักฐาน |
| --- | --- | --- | --- | --- |
| 1 รับเวร | รับเวรตรงเคส เริ่มดูแลได้ | ข้อความรับเวรบันทึกเต็มใน JSON | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-mouse-s01-handover.png) |
| 2 ศีรษะ/ซักประวัติ | ใช้ interview ที่ head เปิดแผ่นซักประวัติ | mouse drag | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-mouse-s02-head-interview.png) |
| 3 ถามครบ/เริ่มประเมิน | ถาม relevant ครบ 5 แล้วเข้า ASSESSMENT | ถาม 1,3,5,6,7 → ASSESSMENT | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-mouse-s03-questions-assessment.png) |
| 4 เลือกหัวฟัง | เลือกจริง; จำนวนแฟ้มยังเท่าเดิม | ก่อน 6; เลือก 6 | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-mouse-s04-select-stethoscope.png) |
| 5 ตรวจทรวงอก | เห็น pending; entries เพิ่มหลังจบ | pending 6; จบ 7 | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-mouse-s05-chest.png) |
| 6 เปิดแฟ้ม | dialog/ผลตรวจตรงเคส; focus ปิด Chart | 7 articles; focus ปิด Chart | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-mouse-s06-chart.png) |
| 7 ปิดแฟ้ม | ปิดได้; focus คืนผู้เปิด | กด/แตะปิด; คืนผู้เปิด | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-mouse-s07-close.png) |

### case-02-mouse

ผล PASS; อุปสรรคแรก: ไม่มี; page errors 0; console error/warning 0

| ขั้น | Expected ตาม pilot | Actual | ผล | หลักฐาน |
| --- | --- | --- | --- | --- |
| 1 รับเวร | รับเวรตรงเคส เริ่มดูแลได้ | ข้อความรับเวรบันทึกเต็มใน JSON | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-mouse-s01-handover.png) |
| 2 ศีรษะ/ซักประวัติ | ใช้ interview ที่ head เปิดแผ่นซักประวัติ | mouse drag | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-mouse-s02-head-interview.png) |
| 3 ถามครบ/เริ่มประเมิน | ถาม relevant ครบ 5 แล้วเข้า ASSESSMENT | ถาม 1,2,4,6,7 → ASSESSMENT | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-mouse-s03-questions-assessment.png) |
| 4 เลือกหัวฟัง | เลือกจริง; จำนวนแฟ้มยังเท่าเดิม | ก่อน 6; เลือก 6 | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-mouse-s04-select-stethoscope.png) |
| 5 ตรวจทรวงอก | เห็น pending; entries เพิ่มหลังจบ | pending 6; จบ 7 | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-mouse-s05-chest.png) |
| 6 เปิดแฟ้ม | dialog/ผลตรวจตรงเคส; focus ปิด Chart | 7 articles; focus ปิด Chart | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-mouse-s06-chart.png) |
| 7 ปิดแฟ้ม | ปิดได้; focus คืนผู้เปิด | กด/แตะปิด; คืนผู้เปิด | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-mouse-s07-close.png) |

### case-01-touch

ผล PASS; อุปสรรคแรก: ไม่มี; page errors 0; console error/warning 0

| ขั้น | Expected ตาม pilot | Actual | ผล | หลักฐาน |
| --- | --- | --- | --- | --- |
| 1 รับเวร | รับเวรตรงเคส เริ่มดูแลได้ | ข้อความรับเวรบันทึกเต็มใน JSON | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-touch-s01-handover.png) |
| 2 ศีรษะ/ซักประวัติ | ใช้ interview ที่ head เปิดแผ่นซักประวัติ | tool tap + head tap | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-touch-s02-head-interview.png) |
| 3 ถามครบ/เริ่มประเมิน | ถาม relevant ครบ 5 แล้วเข้า ASSESSMENT | ถาม 1,3,5,6,7 → ASSESSMENT | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-touch-s03-questions-assessment.png) |
| 4 เลือกหัวฟัง | เลือกจริง; จำนวนแฟ้มยังเท่าเดิม | ก่อน 6; เลือก 6 | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-touch-s04-select-stethoscope.png) |
| 5 ตรวจทรวงอก | เห็น pending; entries เพิ่มหลังจบ | pending 6; จบ 7 | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-touch-s05-chest.png) |
| 6 เปิดแฟ้ม | dialog/ผลตรวจตรงเคส; focus ปิด Chart | 7 articles; focus ปิด Chart | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-touch-s06-chart.png) |
| 7 ปิดแฟ้ม | ปิดได้; focus คืนผู้เปิด | กด/แตะปิด; คืนผู้เปิด | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-touch-s07-close.png) |

### case-02-touch

ผล PASS; อุปสรรคแรก: ไม่มี; page errors 0; console error/warning 0

| ขั้น | Expected ตาม pilot | Actual | ผล | หลักฐาน |
| --- | --- | --- | --- | --- |
| 1 รับเวร | รับเวรตรงเคส เริ่มดูแลได้ | ข้อความรับเวรบันทึกเต็มใน JSON | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-touch-s01-handover.png) |
| 2 ศีรษะ/ซักประวัติ | ใช้ interview ที่ head เปิดแผ่นซักประวัติ | tool tap + head tap | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-touch-s02-head-interview.png) |
| 3 ถามครบ/เริ่มประเมิน | ถาม relevant ครบ 5 แล้วเข้า ASSESSMENT | ถาม 1,2,4,6,7 → ASSESSMENT | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-touch-s03-questions-assessment.png) |
| 4 เลือกหัวฟัง | เลือกจริง; จำนวนแฟ้มยังเท่าเดิม | ก่อน 6; เลือก 6 | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-touch-s04-select-stethoscope.png) |
| 5 ตรวจทรวงอก | เห็น pending; entries เพิ่มหลังจบ | pending 6; จบ 7 | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-touch-s05-chest.png) |
| 6 เปิดแฟ้ม | dialog/ผลตรวจตรงเคส; focus ปิด Chart | 7 articles; focus ปิด Chart | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-touch-s06-chart.png) |
| 7 ปิดแฟ้ม | ปิดได้; focus คืนผู้เปิด | กด/แตะปิด; คืนผู้เปิด | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-touch-s07-close.png) |

### case-01-keyboard

ผล PASS; อุปสรรคแรก: ไม่มี; page errors 0; console error/warning 0

| ขั้น | Expected ตาม pilot | Actual | ผล | หลักฐาน |
| --- | --- | --- | --- | --- |
| 1 รับเวร | รับเวรตรงเคส เริ่มดูแลได้ | ข้อความรับเวรบันทึกเต็มใน JSON | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-keyboard-s01-handover.png) |
| 2 ศีรษะ/ซักประวัติ | ใช้ interview ที่ head เปิดแผ่นซักประวัติ | 1 + Tab/Enter head | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-keyboard-s02-head-interview.png) |
| 3 ถามครบ/เริ่มประเมิน | ถาม relevant ครบ 5 แล้วเข้า ASSESSMENT | ถาม 1,3,5,6,7 → ASSESSMENT | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-keyboard-s03-questions-assessment.png) |
| 4 เลือกหัวฟัง | เลือกจริง; จำนวนแฟ้มยังเท่าเดิม | ก่อน 6; เลือก 6 | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-keyboard-s04-select-stethoscope.png) |
| 5 ตรวจทรวงอก | เห็น pending; entries เพิ่มหลังจบ | pending 6; จบ 7 | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-keyboard-s05-chest.png) |
| 6 เปิดแฟ้ม | dialog/ผลตรวจตรงเคส; focus ปิด Chart | 7 articles; focus ปิด Chart | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-keyboard-s06-chart.png) |
| 7 ปิดแฟ้ม | ปิดได้; focus คืนผู้เปิด | Tab 10 + Shift+Tab 10 อยู่ใน dialog; Escape; คืนผู้เปิด | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-01-keyboard-s07-close.png) |

### case-02-keyboard

ผล PASS; อุปสรรคแรก: ไม่มี; page errors 0; console error/warning 0

| ขั้น | Expected ตาม pilot | Actual | ผล | หลักฐาน |
| --- | --- | --- | --- | --- |
| 1 รับเวร | รับเวรตรงเคส เริ่มดูแลได้ | ข้อความรับเวรบันทึกเต็มใน JSON | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-keyboard-s01-handover.png) |
| 2 ศีรษะ/ซักประวัติ | ใช้ interview ที่ head เปิดแผ่นซักประวัติ | 1 + Tab/Enter head | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-keyboard-s02-head-interview.png) |
| 3 ถามครบ/เริ่มประเมิน | ถาม relevant ครบ 5 แล้วเข้า ASSESSMENT | ถาม 1,2,4,6,7 → ASSESSMENT | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-keyboard-s03-questions-assessment.png) |
| 4 เลือกหัวฟัง | เลือกจริง; จำนวนแฟ้มยังเท่าเดิม | ก่อน 6; เลือก 6 | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-keyboard-s04-select-stethoscope.png) |
| 5 ตรวจทรวงอก | เห็น pending; entries เพิ่มหลังจบ | pending 6; จบ 7 | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-keyboard-s05-chest.png) |
| 6 เปิดแฟ้ม | dialog/ผลตรวจตรงเคส; focus ปิด Chart | 7 articles; focus ปิด Chart | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-keyboard-s06-chart.png) |
| 7 ปิดแฟ้ม | ปิดได้; focus คืนผู้เปิด | Tab 10 + Shift+Tab 10 อยู่ใน dialog; Escape; คืนผู้เปิด | PASS | [ภาพ](../../screenshots/qa/skills-pilot/trial-02/screenshots/case-02-keyboard-s07-close.png) |

## Environment และ artifacts

- cwd: `C:\Users\USER\orca\workspaces\cardiosim-heart-hero\oarfish`
- HEAD: `f3a59c8d36283f1d620a9b2911a39bd5280d52d9`; Windows `win32`, Node `v24.21.0`, Chromium `151.0.7922.34`, local project Playwright; headless args `--disable-webgl` เช่น existing storybook test
- ตอนเริ่ม status มี `M AGENTS.md`, `?? .agents/`, `?? docs/skill-integration/`, `?? scripts/skills/`; ไม่ใช่งานที่รายงานนี้แก้ทั้งหมด source/public/game.html/package diff ว่างใน metadata ของทั้งสอง run ผลใช้กับ snapshot นี้
- [reusable script](../../tmp/skills/browser-pilot/trial.mjs) · [machine-readable results](../../tmp/skills/browser-pilot/trial-02/results.json) · [command stdout และ exit](../../tmp/skills/browser-pilot/trial-02-command.log) · [run context](../../screenshots/qa/skills-pilot/trial-02/data/run-context.json)
- [Vite stdout](../../tmp/skills/browser-pilot/trial-02/vite.stdout.log) · [Vite stderr](../../tmp/skills/browser-pilot/trial-02/vite.stderr.log)

พอร์ต 3000 ว่างก่อน spawn ทั้งสองรอบ ใช้ strictPort และตรวจ readiness แบบ bounded ไม่ใช้บริการผู้อื่น เปิด browser หลัง readiness ใน finally ปิด browser ก่อน taskkill.exe /PID เฉพาะ owned Vite /T /F; cleanup exit 0 ทั้งสองรอบ Vite child exit 1 จาก forced cleanup เป็น lifecycle หลังตรวจเสร็จ ไม่ใช่ startup failure metadata เก็บ PID/argv/child exit และข้อความยืนยันการหยุดทั้งต้นไม้ ไม่มีบริการที่งานนี้ตั้งใจเหลือไว้

## EVIDENCE

```text
EVIDENCE
cwd: C:\Users\USER\orca\workspaces\cardiosim-heart-hero\oarfish
$ trail map
trail : The term 'trail' is not recognized
exit: 1
$ trail ask "skill integration browser pilot handover interview assessment chart keyboard" --source
trail : The term 'trail' is not recognized
exit: 1
$ git check-ignore -- tmp/skills/browser-pilot/trial.mjs screenshots/qa/skills-pilot/run/probe.png
tmp/skills/browser-pilot/trial.mjs
screenshots/qa/skills-pilot/run/probe.png
exit: 0
$ node tmp/skills/browser-pilot/trial.mjs trial-01
case-01-mouse: PASS
case-02-mouse: FAIL first=s03-questions-assessment
case-01-touch: PASS
case-02-touch: FAIL first=s03-questions-assessment
case-01-keyboard: PASS
case-02-keyboard: FAIL first=s03-questions-assessment
RESULTS tmp/skills/browser-pilot/trial-01/results.json
exit: 1
$ node tmp/skills/browser-pilot/trial.mjs trial-02
case-01-mouse: PASS
case-02-mouse: PASS
case-01-touch: PASS
case-02-touch: PASS
case-01-keyboard: PASS
case-02-keyboard: PASS
RESULTS tmp/skills/browser-pilot/trial-02/results.json
exit: 0
```

สอง run นี้เป็น custom bounded pilot ไม่ใช่จำนวน assertions ของ test runner; ไม่รวมผล typecheck/32 unit tests ที่ coordinator แจ้งเป็นผลของผู้ตรวจนี้ Gate docs จะบันทึกแยกด้านล่าง ไม่ถือ docs gate เป็น app verification

## สิ่งที่ยังไม่ตรวจและผู้รับต่อ

NOT RUN: five-player test (อย่างน้อย 4/5 ตามแผน), มือถือจริง/Safari, screen reader ภาษาไทย, zoom 200%, reduced motion, เปลี่ยนแนวจอ และ keyboard viewport อื่น; ให้ผู้ประสานงานจัด human checks ต่อ ไม่รับรอง accessibility ทั้งระบบหรือเนื้อหาคลินิก ผู้เชี่ยวชาญยังต้อง review clinical snapshot ไม่มีการรัน browser regression suites อื่นหรือ build/package/course/ยา/ECG/หลักสูตร/เกียรติบัตร เพราะอยู่นอก bounded pilot คืนสิทธิ์ browser ให้ coordinator หลัง cleanup แล้ว

```text
EVIDENCE
cwd: C:\Users\USER\orca\workspaces\cardiosim-heart-hero\oarfish
$ node scripts/skills/gate.mjs --help
Usage: node scripts/skills/gate.mjs [--area docs|workflow|engine|resume|layout|course|clinical|packaging|all] [--file repo-relative-path] [--dry-run] [--timeout-ms positive-integer] [--report tmp/or/screenshots/report.json]
exit: 0
$ node scripts/skills/gate.mjs --file docs/skill-integration/pilot-results.md --file docs/skill-integration/pilot.md --report tmp/skills/browser-pilot/docs-gate.json
"check": "markdown"
"status": "COMPLETE"
"failures": []
"unavailable": []
"exitCode": 0
exit: 0
```

ผล docs gate ตรวจเฉพาะไฟล์สองรายการข้างต้น ผ่าน local file targets; ไม่ตรวจ anchor, external URL, rendering หรือความถูกต้องของข้อความ ดู [JSON gate](../../tmp/skills/browser-pilot/docs-gate.json) และ [รอบยืนยันเอกสารหลังเติมผล](../../tmp/skills/browser-pilot/docs-gate-final.json) ใช้ command เดียวกันโดยเปลี่ยน `--report` เป็น `tmp/skills/browser-pilot/docs-gate-final.json` (exit 1, markdown FAIL: missing local target ../../tmp/skills/browser-pilot/docs-gate-final.json เพราะลิงก์ไป report ก่อน gate สร้างไฟล์ ไม่ใช่ app defect; เก็บผลล้มเหลวนี้ไว้และรันยืนยันใหม่หลังไฟล์มีจริง) ตรวจหลัง cleanup ด้วย `Get-NetTCPConnection -State Listen -LocalPort 3000,4208 -ErrorAction SilentlyContinue` ไม่พบ listener; เป็นผล ณ เวลาตรวจ ไม่ได้อ้าง ownership ของบริการที่อาจเริ่มภายหลัง
```text
EVIDENCE
cwd: C:\Users\USER\orca\workspaces\cardiosim-heart-hero\oarfish
$ node scripts/skills/gate.mjs --file docs/skill-integration/pilot-results.md --file docs/skill-integration/pilot.md --report tmp/skills/browser-pilot/docs-gate-final.json
"status": "FAIL"
"docs/skill-integration/pilot-results.md: missing local target ../../tmp/skills/browser-pilot/docs-gate-final.json"
exit: 1
$ node scripts/skills/gate.mjs --file docs/skill-integration/pilot-results.md --file docs/skill-integration/pilot.md --report tmp/skills/browser-pilot/docs-gate-confirm.json
{"exitCode":0,"status":"COMPLETE","failures":[],"unavailable":[]}
exit: 0
```

ผลรอบยืนยันผ่านหลังเก็บ report failure ที่มีอยู่จริง ไม่เปลี่ยน QA runner หรือเงื่อนไขการตรวจ ลิงก์ artifact ในรายงานนี้ชี้ไปไฟล์ ignored ใน checkout นี้ จึงต้องส่ง artifacts แยกหากเผยแพร่เฉพาะ tracked docs; ไม่ได้ commit/push artifacts หรือ source