# ผลตรวจ integration ของ skills

วันที่ 20 ธันวาคม 2026 · branch `integrate-skills-pack` · ขอบเขต: skills ภายในโปรเจกต์, QA gate และ workflow นำร่อง งานยังอยู่ใน working tree

## ผลที่ส่งมอบ

- Skills สำหรับเขียนแผน ทำตามแผน และรายงานหลักฐาน อยู่ใน `.agents/skills/cardiosim-*` และเชื่อมจาก `AGENTS.md` แล้ว
- QA gate เลือก checks ตามไฟล์/พื้นที่เปลี่ยน รองรับ Windows, JSON reports, timeout และการรายงานผลที่ยังตรวจไม่ได้
- ทดลองใช้ skills ด้วย agent ที่ไม่ได้เขียน skills ให้ปรับ quick-start จาก requirement จนรัน docs-only gate และเปิด report ได้จริง ดู [แผนนำร่อง](pilot-plan.md)
- Review พบสอง P2 และแก้แล้ว: entry point ของหน้าจอเกมต้องเลือก browser regression; TS2307 จาก source import ต้องเป็น FAIL ผู้รีวิวตรวจซ้ำและปิดทั้งสอง finding

## ผลตรวจจริง

| การตรวจ | ผล |
| --- | --- |
| รูปแบบ skills ทั้งสาม | validator ผ่าน; plan-run ตรวจซ้ำหลังแก้ข้อความ |
| Gate รวม integration | exit 0; typecheck, test:game, markdown และ helpers เป็น COMPLETE |
| Game unit tests ผ่าน gate | 32 passed, 0 failed, 0 skipped |
| Gate helper tests ผ่าน gate | 24 passed, 0 failed, 0 skipped |
| Browser pilot | 6/6 PASS: case-01/02 × mouse, touch, keyboard |

Gate รวมใช้ `--area engine` และ `--file` ระบุ AGENTS.md กับไฟล์ skills/docs/helpers ของ integration; รายงานจริงอยู่ที่ [integration JSON](../../tmp/skills/integration-6719b399fb484b0c84e00c77f3267b49.json) ภายในเครื่องนี้ ผล browser และประวัติ fixture ที่แก้ไขอยู่ใน [pilot-results.md](pilot-results.md) พร้อมภาพและ logs ไม่รวมจำนวนรอบ pilot เป็นจำนวน assertions ของ unit runner

หลักฐาน review: [รายงานแรก](../../tmp/skills/gate-review/report.md) และ [ตรวจซ้ำ](../../tmp/skills/gate-review/re-review.md) ผล forward test อยู่ใน [รายงานทดลองใช้ skills](../../tmp/skills/forward-test/report.md) หลักฐานใต้ `tmp/` และ `screenshots/` ถูก ignore และไม่ติดไปกับ clone ใหม่

## ขอบเขตที่ยังไม่ครอบคลุม

Browser pilot ตรวจเฉพาะรับเวร → ซักประวัติ → หัวฟังตรวจทรวงอก → เปิด/ปิดแฟ้ม ผ่าน Playwright headless และ touch emulation รอบแรกเคส 2 ใช้ชุดคำถามผิดเคส; แก้ fixture แล้วรันใหม่ครบทั้งหกรอบ ไม่แก้เกมเพื่อทำให้ผ่าน

ยังไม่ได้ทำ human five-player test, ทดสอบมือถือจริง/Safari หรือรับรอง accessibility ทั้งระบบ; clinical expert approval เป็นขั้นตอนของโครงการแยกต่างหาก ไม่ได้รัน build, trial packaging หรือ browser regression suites เต็มทั้งหมดในรอบ integration นี้ ไม่มีการเปลี่ยน source ของเกม

Trail CLI และ graph cache ยังไม่มี จึงใช้ focused fallback ตามที่บันทึกไว้ในเอกสาร การตรวจลิงก์ Markdown ของ gate ตรวจไฟล์ปลายทางภายใน ไม่ตรวจ anchors, URLs ภายนอก หรือความถูกต้องของเนื้อหา
