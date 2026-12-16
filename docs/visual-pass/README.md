# CardioSim · ผลตรวจรอบปรับภาพและการเคลื่อนไหว

[ดูภาพเปรียบเทียบ](index.html) · [วิดีโอเกมจริง](preview.mp4) · [ข้อมูลหลักสูตร](../course-verification.md) · [รายการรอผู้เชี่ยวชาญตรวจ](../clinical-review/findings.md)

ทดสอบใน Chromium ผ่าน Playwright บน Windows วันที่ 16 ธันวาคม 2569 โดยใช้ข้อมูลผู้เรียนทดสอบ คลิปตัวอย่าง H.264 ขนาด 1280 × 720 ยาว 22.6 วินาที ไม่มีเสียง และข้ามจากตัวอย่างข้อสอบไปหน้าเลือกเคสด้วยข้อมูลทดสอบ เสียงและวิดีโอในเกมตรวจแยกด้วยชุดทดสอบสื่อ

## การเปลี่ยนแปลงที่เห็นได้ระหว่างเล่น

- หน้าเปิดเกมแสดงความคืบหน้าการเตรียมภาพเมื่อโหลดช้า บัตรผู้เรียนและแฟ้มเล่นต่อแสดงข้อมูลรอบที่เลือก แผนที่ข้อสอบพับได้บนมือถือ
- ฉากรับเวรวางพยาบาลและแฟ้มแยกจากใบหน้าผู้ป่วยบนจอกว้าง ปรับกล้องและตำแหน่งปุ่มเริ่มบนมือถือ ข้อความผู้ป่วยแสดงทีละกลุ่มอักขระไทย
- จุดตรวจ อุปกรณ์ การจัดบัตร เตรียมยา สารน้ำ ABC และ ECG มีภาพตอบสนองตามสถานะ ท่าทางผู้ป่วยและพยาบาลเปลี่ยนตามเหตุการณ์
- หน้าสรุปแสดงแถบคะแนน เหรียญ และสมุดแยกเคส เมนูสำรองข้อมูลอยู่ด้านล่าง ปิดภาพเปิดซองได้โดยแตะ เกียรติบัตรที่พิมพ์ยังใช้ต้นฉบับเดิม

## ผลตรวจ

| ชุดทดสอบ | ผล |
|---|---|
| typecheck และ test:game | ผ่าน TypeScript และ unit tests 29 ข้อ |
| test:entry และ test:course:journey | ผ่านตั้งแต่ลงทะเบียน ทดสอบ ประเมิน เลือกเคสทั้งสองลำดับ จนถึงการพิมพ์เกียรติบัตร เล่นแก้ และดาวน์โหลด JSON ชุดทดสอบนี้ใช้จุดบันทึกตอนจบของแต่ละเคส |
| test:game:browser | เล่นกิจกรรมทั้งสองเคสในเบราว์เซอร์ผ่าน รวมตอบผิด ลองใหม่ เปิดแฟ้ม การลากและแตะ ECG และการกลับหน้าเลือกเคส |
| test:game:layout, test:game:polish | ผ่าน 7 ขนาด ตรวจจุดกด แป้นพิมพ์ รายละเอียดผล ดาว และความเปรียบต่างของข้อความในหน้าผล |
| test:game:patient, test:game:care | ผ่านที่ความกว้าง 1440, 1024 และ 390 พิกเซล รวมการซักประวัติ ตรวจร่างกาย ใบสั่งยา และพักฉากฉุกเฉิน |
| test:game:course, test:game:resume | ผ่านทั้งสองลำดับ เล่นซ้ำ เล่นต่อ และยกเลิกการลากโดยไม่เสียคะแนน |
| test:game:media | ถอดรหัสคลิป 4 ไฟล์และเสียง 5 ไฟล์ผ่าน ตรวจเล่น หยุด เล่นต่อ และปิดเสียง |
| node scripts/test-visual-pass.mjs | ผ่านการเปิดประวัติ คำตอบอัตโนมัติ แผนที่ข้อ แป้นพิมพ์ ฉากรับเวร 7 ขนาด และบทสนทนา |
| ตรวจเฉพาะจุด | คะแนน 69.5 ไม่ปลดล็อกเกียรติบัตร ส่วน 70 และ 90 ปลดล็อกเมื่อครบเงื่อนไข ทดสอบลดการเคลื่อนไหวและซ่อนแท็บวิดีโอ |
| clinical:review:check | ผ่านการเทียบไฟล์ต้นทาง 22 รายการ ข้อสอบ 20 ข้อ บทเรียน 6 หัวข้อ และรายการตรวจ 40 แถว สถานะยังรอผู้เชี่ยวชาญ |
| build | ผ่าน Vite แจ้งเตือนขนาดไฟล์ Phaser ประมาณ 1.48 MB ก่อน gzip |

ขนาดที่ตรวจในชุดทดสอบหน้าจอคือ 320×640, 390×844, 768×1024, 1024×768, 1280×720, 1366×768 และ 1440×900 ใช้การจำลองหน้าจอและสัมผัสใน Chromium ขอบเขตแต่ละชุดต่างกัน ยังไม่ได้ทดสอบเครื่องจริงหรือ Safari

การทดสอบ ECG ครั้งแรกเริ่มลากก่อนขนาดภาพ Phaser ตรงกับหน้าต่างหลังเปลี่ยนจอ จึงเปลี่ยนจากรอเวลาคงที่เป็นตรวจขนาด canvas และสัดส่วนกล้อง แล้วรันทั้งเส้นทางซ้ำจนผ่าน

## จุดตั้งต้น


[ภาพหน้าหลักและกิจกรรมก่อนปรับ](../course-preview/index.html) · [ภาพห้องผู้ป่วยก่อนปรับ](before/)

ตรวจจุดที่เห็นจากภาพต้นทาง ได้แก่ แฟ้มรับเวรทับตัวผู้ป่วย พื้นที่ว่างเหนือโลโก้ในจอแนวตั้ง ตัวเลือก 17 ข้อแย่งพื้นที่หน้าจอ และหน้าผลงานมือถือที่รวมข้อมูลทุกด่านกับปุ่มดาวน์โหลดไว้ในหน้าเดียว

การปรับภาพใช้สื่อของโครงการและรูปวาดเวกเตอร์ประกอบ ห้ามใช้สีหรือท่าทางที่ชี้นำคำตอบก่อนยืนยัน เก็บการวัดคะแนนและข้อมูลวิจัยในระบบเดิม

## ประวัติการปรับภาพ

รายการนี้รวมคอมมิตหลัง 81020ef จนถึงก่อนคอมมิตเอกสารส่งมอบ ตรวจรายการพร้อมคอมมิตส่งมอบด้วย `git log --reverse --oneline 81020ef..HEAD`

```text
a3b8b98 docs(ui): capture visual polish baseline
48b1723 feat(ui): unify game motion and feedback
adc78b9 feat(ui): animate title screen and loading experience
50f5ebb feat(ui): polish student identity and saved journeys
542a7d0 feat(ui): add animated learning transitions
7aa0ddb feat(ui): enhance illustrated assessment cards
54e943e feat(ui): enrich interactive learning illustrations
f66979e feat(ui): animate patient case selection
d50bae5 feat(game): introduce animated case briefing
7fec361 feat(game): improve bedside composition and lighting
1cf6ad1 feat(game): refine patient breathing and expressions
3834713 fix(game): keep the portrait briefing clear of the monitor
b1a8105 feat(game): expand nurse gestures and reactions
889cad7 feat(game): polish dialogue and chart interactions
3b6bd3a fix(game): preserve Thai speech clarity and type support
3192a19 feat(game): enhance examination tool feedback
d335afb feat(game): polish nursing card interactions
f410ba3 feat(game): refine medication and fluid animations
1768007 feat(game): enhance emergency scene transitions
773dac6 feat(game): improve recovery presentation
7f878e7 feat(ui): create animated mission completion
c899945 feat(ui): redesign performance review as a game journal
faec47f feat(ui): animate certificate reveal
51c2a5d polish(ui): refine audio and reduced motion support
f926921 perf(ui): optimize animation and mobile layouts
adbef58 fix(ui): keep briefing controls accessible on short screens
634c19d fix(ui): align journal icons with Thai labels
73bdef4 test(game): wait for the resized ECG camera before dragging
981fc72 test(ui): cover saved journeys and responsive case briefings
```
