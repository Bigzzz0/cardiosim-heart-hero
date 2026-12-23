# Independent reflection review — 23 ธันวาคม 2026

> Coordinator resolution, 23 December: the P2 below was fixed after this review. Research JSON now retains scoped full-case history and score accounting through the result sanitizer. A replay regression preserves intake `123` and scores `[98, 85]`, excludes foreign evidence and restart checkpoints, and checks non-mutation. Final game suite: 213/213; production build passed. See [final verification](verification-2026-12-23.md). This is a coordinator resolution note, not an additional independent approval; the original review follows unchanged.

**Verdict: request changes — พบ P2 หนึ่งรายการที่ research export; ไม่พบ P1 หรือข้อแก้ไขคะแนน/false-pass อื่นในขอบเขตที่ตรวจ** งานนี้เป็นหนึ่ง bounded review เท่านั้น ไม่ใช่ release/clinical approval และไม่ใช่ผลรัน suites ของ Coordinator

อ่านแผนและ actual tracked diff/new files โดยยึดการตัดสินใจท้ายแผน (`docs/superpowers/plans/2026-12-22-team-reflection.md:152`): legacy active runs คง policy เดิม; stage replacement ใช้ effective stages/cap ร่วมและ composite ที่ครบ earn pass ได้ ไม่เปิดประเด็นเหล่านี้ใหม่ ผู้ตรวจเคยทำ score audit แต่ไม่ได้ implement code ในรอบนี้

## Required fix

### P2 — Research JSON ไม่ส่งประวัติ full-case attempts ทำให้คำตอบ calculation ก่อน replay หายจากรายงาน

- Trigger: จบ case-01 รอบแรกด้วย calculation ผิด (เก็บ attempted intake `123`, final 98), แล้วเล่น **เต็มเคสใหม่** และ calculation ถูกแต่ผิดกิจกรรมอื่นจน latest score 85
- Local state ถูกต้อง: `src/course/session.ts:275–297` append full `GameResult` ของแต่ละ completion; `src/types/courseProgress.ts:39–79` ใช้ history นี้รักษา pass; คำตอบเดิมยังอยู่ใน `caseAttemptHistory[0].result.breakdown.calculationAttempts`
- Effect: `src/services/researchExporter.ts:130–135` whitelist round fields โดยไม่ส่ง `caseAttemptHistory`; `:110–115` whitelist result โดยไม่ส่ง `scorePolicy`/`breakdown` ด้วย ดังนั้น research JSON หลัง full-case replay เหลือ latest result และไม่มี attempted answer ของรอบก่อน ผู้วิจัยไม่สามารถทวนคำตอบที่เคย reveal หรืออธิบาย earned pass เทียบกับ latest attempt จากไฟล์นี้ได้
- ขอบเขตที่ไม่หาย: latest fresh result ที่มีครบเจ็ด stages ยังส่ง calculation ผ่าน `stages[].breakdown` อยู่ และ stage replacement ยังมี `originalStages`/`retries` จึงไม่ใช่การสูญทุก calculation ทุก export ปัญหาที่พิสูจน์คือ **prior full-case attempt history** ซึ่งไม่ได้อยู่ใน latest stages/retries
- เกี่ยวข้องกับ T3 ที่ให้เก็บ attempted answers ใน research export และ demo acceptance ที่ให้ตรวจ exported research records หลัง reveal (`แผน:104,158`) รวมทั้งกติกาเก็บ actual attempts หลัง replay
- แก้เฉพาะ seam: export sanitized learning-attempt history และ score policy/accounting ที่จำเป็น โดยยังตัด `starts`/device checkpoints/local receipt identifiers ตาม exporter contract เดิม ไม่ต้อง export raw storage หรือขยาย backend เพิ่ม regression test ที่ส่ง wrong calculation → full-case lower replay → `asJSON` แล้วพบ submitted values เดิมและ latest score จริงทั้งคู่
- Coverage gap: `src/game/tests/research.test.ts:61–88` เปลี่ยน fixture เป็น **legacy** ไม่มี accounting; `casePassAchievements.test.ts:56–76,125–148` ตรวจ local history แต่ไม่เรียก `asJSON` จึงยังตรวจไม่ถึง export seam นี้

Pure probe ผลจริง (ใช้ synthetic objects ที่มีเจ็ด stages; ไม่เปิด browser/network ไม่รัน test suite):

```text
EVIDENCE
cwd: C:\Users\USER\orca\workspaces\cardiosim-heart-hero\oarfish
$ git check-ignore -- tmp/skills/reflection-2026-12-22/review/snapshot.json
tmp/skills/reflection-2026-12-22/review/snapshot.json
exit: 0
$ node --import tsx tmp/skills/reflection-2026-12-22/review/export-probe.ts
{"storedHistoryScores":[98,85],"storedWrongAnswer":"123","exportedAttemptHistory":null,"exportedLatestScore":85,"exportedLatestPolicy":null,"exportedIncludesOriginalWrongAnswer":false,"exportedLatestStageCalculation":"1100"}
exit: 0
```

Probe source: `tmp/skills/reflection-2026-12-22/review/export-probe.ts` เป็น ignored scratch ที่เพิ่มในงานนี้ เก็บไว้ให้ owner ใช้ reproduce

## เส้นทางสำคัญที่อ่านแล้ว ไม่พบ required fix เพิ่ม

| ขอบเขต | Source observation / tests ที่ตรวจเนื้อหา (ไม่ได้รัน) |
| --- | --- |
| -1 unique / cap5 / raw telemetry | `ScoreSystem.ts:13–15,56–64` ใช้ unique keys กับ cap แต่เพิ่ม raw mistakes ทุก rejection; `CaseEngine.ts:165–185` ไม่ charge outside/no-tool/completed duplicate; `inspectionPenalty.test.ts:7–73` มีทั้งสองเคส/repeat/cancel/refresh/legacy และ detached snapshots |
| -2 calculation / care แยก / attempted answer | `CaseEngine.ts:377–424` แยก submit calculation, readiness, first submission; lock submitted numbers/direction (`:208–240`); final confirm ยัง grade care/sorting; `ScoreSystem.ts:66–73` ไม่ charge ซ้ำ; `fluidCalculation.test.ts:15–99` ตรวจ wrong direction/multiple/magnitude/incomplete/localized/restore/legacy signed และ no refund จาก reveal |
| Old checkpoint policy / effective-stage replay | `ScoreSystem.ts:18–51`, `checkpoint.ts:48–51`, `CaseEngine.ts:490–532` ไม่สร้าง fresh ledger ให้ damaged v2 และ deep clone; `stages.ts:22–110` measure accounting delta แล้วรวม effective keys/cap ครั้งเดียว, reset retry ตาม policy, retain original/retries; `reflectionScoreReplay.test.ts:29–90` มี recomposition ข้าม stage, legacy และ 69/70/71 |
| Question versions / historical grading | `knowledgeVersions.ts:6–14,75–85` เลือก legacy/current ชัดและ unknown เป็น null; `session.ts:83–95` preserve version; `Quiz.tsx:252–285` ไม่ resubmit/regrade submitted quiz; `backend/restore.ts:8–18,38` preserve known versions; `knowledgeVersions.test.ts:42–180` ตรวจ actual quiz callbacks/unknown/restore/old scores |
| Durable pre-score acknowledgment | `preTestResultState.ts:3–23` ใช้ persisted pre receipt กับ pre step; `App.tsx:375–386` ป้องกัน stale/double activation และ busy ส่งเข้า view; `PreTestResultView.tsx:5–19` continuation รอ save; `reflectionCourseForms.test.ts:24–79` และ browser script `reflection-forms.browser.mjs:96–130` มี submit/double/reload/ack |
| Independent observations / captured touch | `presentationAssets.ts:10–23` mask BP และ oxygen แยกตาม finding/time โดยไม่ null simulation; main monitor/chart (`main.tsx:591–592,960–964,1040`) และ MissionPanel readings/findings ใช้ masked values; `reflectionObservations.test.ts:11–57` มี pending/completed/order/restore/historical-card checks; `ObjectWorkbench.tsx:139–175` touch pointerup pickup พร้อม consume compatibility click แยก mouse/keyboard; `test-reflection-bedside-ui.mjs:288–357` มี native touch capture/cancel/drag-then-tap assertions |
| Both-case >=70 / earned pass / latest low / owner-round | `courseProgress.ts:21–79` validate final reflection arithmetic, same-round provenance/history-backed pass; `session.ts:275–333` append/idempotent receipt/CAS; `backend/restore.ts:61–85` same-owner/round local detail retention; `casePassAchievements.test.ts:29–148` มี 69/70/71, missing/null/partial/unknown, lower replay, isolation และ historical certificate policy |
| Certificate render/print seam | `eligibility.ts:8–29` ใช้ทั้งสอง earned passes + assessments/owner และ explicit historical-certificate exception; `CertificateModal.tsx:77,88–101,127–131` ใช้ predicate เดียวทั้ง render/open/print; `App.tsx:727–736` ตรวจ current live round ก่อน issue; `test-reflection-certificate.mjs:87–150` มี print/reload/low replay/incomplete/direct component assertions |

ตารางเป็นผล code review และการอ่าน assertions เท่านั้น ไม่ได้ยืนยันว่า scripts/tests เหล่านี้รันผ่านใน snapshot นี้ อ่าน grouped form implementation และ diagnosis/case configuration diff ด้วย ไม่พบการเปลี่ยน medical keys นอก supplied change ที่เป็นประเด็นใน review นี้ ไม่ได้ทำ independent medical judgment

## Snapshot / hashes / limitations

- Base HEAD ที่ตรวจ `703ef9bfe8ef1615444f14b50cceaf26c9cc1227`; shared checkout มี uncommitted implementation (57 tracked files ใน diff-stat เริ่ม review และ new files) จึงห้ามถือ HEAD อย่างเดียวเป็น implementation identity
- Full SHA-256 manifest ของ 36 key examined source/test/script files อยู่ `tmp/skills/reflection-2026-12-22/review/snapshot.json`; manifest SHA-256 `dc886da3c819efd3e7596469e24439c19d339ba20abc0ec34af5550d10d98db8`
- สำคัญ: `researchExporter.ts` = `c5146d5a2baade906da73a0738c97fe66bc4cb92571c1ab0eb39a0a30c0061e1`; `session.ts` = `32a2c79665dcaa62cc93c28aa6820592defbec30e3f2fd7d97fc395fdbb24d75`; `courseProgress.ts` = `6d5177895082bd8d910095fff2aed107b1afe3c9a1810ce8eb685d15c9f82c65`; `main.tsx` = `d56f810d8b361686d1f19ef0d0128540dcf5f73925d272f72b33cb63760eac71`
- Read-only source; owned tracked output คือรายงานนี้เท่านั้น; scratch probe/manifest อยู่ ignored path ไม่แก้ implementation/tests หรือเอกสารคนอื่น ไม่ spawn workers
- Trail probe: `Get-Command trail -ErrorAction SilentlyContinue` ไม่มีผล; `Test-Path .trail/cache/INDEX.md` ได้ `False` จึง focused fallback ไม่อ้าง graph มี exploratory lookup `src/course/research.ts` ไม่พบ (os error 2); resolve ผ่าน `Research.tsx` imports/`rg --files` ไปไฟล์จริง `src/services/researchExporter.ts` แล้วอ่าน exact exporter range ไม่ถือ failed lookup เป็นการตรวจผ่าน
- NOT RUN: typecheck/unit/full suites/browser/server/install/build/commits/pushes ตาม dispatch; Coordinator เป็นเจ้าของ final verification ไม่ใช้ผลรายงาน workers ก่อนหน้าเป็นคำตอบหรือ approval แทน independent review ไม่มี invented test totals
- Held scope ยังคงเป็น leg target, V1/V2 anatomical mapping และ four limb leads ไม่มี acceptance ทางกายวิภาค/อุปกรณ์จริง/iPad Safari จากงานนี้

Next owner: Coordinator จัด owner แก้ export seam พร้อม focused regression แล้วใช้ final checks ที่มีอยู่; review นี้ไม่เริ่มรอบตรวจซ้ำเอง
