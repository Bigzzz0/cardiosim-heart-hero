# Score audit ก่อน T2 / T3 / T8 — 22 ธันวาคม 2026

ผลตรวจ: สูตรปัจจุบันของทั้งสองเคสคือ `max(0, 100 − 3M − 2H)` ไม่มี normalization หรือการหารตามจำนวนภารกิจ จึงเพิ่ม -1/-2 เป็น final points ได้โดยตรง แต่ต้องแยก raw mistakes ออกจากเหตุการณ์ที่มีค่าปรับ และแก้สูตร stage replay ด้วย มิฉะนั้น inspection/fluid จะถูกหักซ้ำ การเก็บ latest result ปัจจุบันไม่พอสำหรับรักษาสิทธิ์ผ่านหลังเล่นซ้ำคะแนนต่ำกว่าเดิม

เอกสารนี้เป็น source audit และข้อเสนอ interface ให้ Coordinator ประเมินก่อนมอบงาน engine ไม่ใช่การอนุมัติ migration หรือผลทดสอบเกม ไม่มี source/test changes, installs, browser/server, suites, commits หรือ pushes ในงานนี้ ผู้เขียนเป็น Orca worker `task_477f8ef86bb8` / dispatch `ctx_237ff59392ae`; ไม่มี helper workers

## Snapshot และขอบเขตหลักฐาน

- HEAD ที่อ่าน: `703ef9bfe8ef1615444f14b50cceaf26c9cc1227` (main context ที่ dispatch ระบุ)
- Working tree เริ่มงาน: ` M AGENTS.md`; untracked `.agents/`, `docs/skill-integration/`, `docs/superpowers/`, `scripts/skills/` เป็นงานเดิม ไม่แก้ไข
- Exclusive output: เอกสารนี้เท่านั้น Scratch ที่อนุญาต `tmp/skills/reflection-2026-12-22/score-audit/` ตรวจว่า ignored แล้ว แต่ไม่ได้เขียน scratch
- อ่าน AGENTS.md, `cardiosim-agent-report`, integration README/pilot และแผน `docs/superpowers/plans/2026-12-22-team-reflection.md` โดยยึด Confirmed requirements 2–4, 8, 10 และ T2/T3/T8
- Trail ตาม dispatch ใช้ไม่ได้ ตรวจซ้ำ `Get-Command trail -ErrorAction SilentlyContinue` ไม่มีรายการ และ `Test-Path .trail/cache/INDEX.md` ได้ `False`; ใช้ focused literal searches/range reads ไม่อ้าง graph
- **Observed** ในเอกสารหมายถึงพบใน source snapshot นี้; **Derived** หมายถึงคำนวณจากสูตร; **Recommended** หมายถึงข้อเสนอที่ยังไม่ implement ทั้งหมดไม่ใช่ UI/runtime observation

## 1. สูตรจริงและองค์ประกอบคะแนน

`src/game/systems/ScoreSystem.ts:3–7` เริ่ม counters เป็นศูนย์, `attempt(true)` เพิ่ม attempts อย่างเดียว, `attempt(false)` เพิ่ม attempts และ mistakeCount, hint เพิ่ม hintCount ไม่มี positive reward เติมคะแนนกลับ

| เคส | Initial / configuration ที่ observed | สูตรก่อนเปลี่ยน | สูตรใหม่ที่ recommended ตามกติกายืนยัน |
| --- | --- | --- | --- |
| case-01 (`cardiosim-vertical-slice`, version 4) | 100 / mistake 3 / hint 2 (`src/game/cases/verticalSlice.ts:23–26,37`) | `max(0,100−3M−2H)` | `max(0,100−3O−2H−I−F)` |
| case-02 (`case-02-acute-decompensated-heart-failure`, version 2) | clone case-01 แล้วเปลี่ยน id/version; ไม่มี scoring override (`src/game/cases/case02.ts:8–13`) | `max(0,100−3M−2H)` | `max(0,100−3O−2H−I−F)` |

`M` คือ aggregate scored mistakes เดิม; `O` คือจำนวนข้อผิดพลาดในกลุ่มเดิมที่ยังคง -3 หลังแยก inspection และ calculation ออก; `H` คือ charged hints เดิม; `I=min(5, จำนวน unique incorrect inspection mission/tool/target ใน case run)`; `F` คือ 0 หรือ 2 จาก first completed wrong calculation รวม direction ไม่ใช่ 2 ต่อ field

**ห้าม** ใช้ `M` เดิมในสูตรใหม่แล้วลบ `I,F` เพิ่ม หรือหา `O` ด้วย `M−จำนวน unique keys`: repeat inspection เพิ่ม raw M ได้หลายครั้งแต่ key เดียว และ fluid อาจผิดหลายครั้ง ต้องบันทึก provenance ขณะเกิดเหตุการณ์แทนการอนุมานย้อนหลัง

| องค์ประกอบ | case-01 ก่อน | case-02 ก่อน | หลังสำหรับ fresh run |
| --- | --- | --- | --- |
| Inspection rejection | -3 ทุก rejection ที่ gradable และไม่ใช่ completed objective duplicate | เช่นเดียวกัน | -1 ต่อ unique mission/tool/target; cap 5; repeats raw telemetry ยังนับ |
| Fluid numeric/direction mismatch | -3 ต่อ final invalid Confirm; net field record-only | -3 ต่อ final invalid Confirm รวม net | -2 ครั้งเดียวต่อ run เมื่อ calculation ครบและผิด; reveal/continue; แยกจาก care/sorting |
| Other graded mistakes | -3 ต่อ invalid attempt | -3 ต่อ invalid attempt | คง -3 ไม่มีการเพิ่มน้ำหนักใหม่ |
| Hint | -2 เมื่อเข้าเงื่อนไข | -2 เมื่อเข้าเงื่อนไข | คงเดิม |
| Correct action / completion / medals / speed | ไม่มีคะแนนบวก | ไม่มีคะแนนบวก | ไม่เปลี่ยน |
| Floor / normalization | floor 0 ไม่มี division/rounding | เช่นเดียวกัน | ใช้สูตรเดียวกันทุก consumer; floor 0 คงเดิม |

ที่ floor 0 ผลต่างคะแนนที่แสดงอาจต่ำกว่า 1/2 แม้ ledger บันทึกค่าปรับครบ นี่คือ saturation ของ floor เดิม ไม่ใช่ normalization ห้ามแสดง “-1/-2 จริง” เมื่อเป็น duplicate/cap/incomplete/UI action

HUD รับ `app.score.total` (`src/game/main.tsx:915`, `src/game/components/GameHud.tsx:175–177`); finished result ใช้ค่าเดียวกันเป็น `demoScore` เมื่อ case gradable (`src/game/main.tsx:757–774`) แต่ replay override ผลด้วย `replaceStage` จึงต้องปรับทั้งสองเส้นทาง ดาวใช้ >=90 / >=75 (`ScoreSystem.ts:10–11`); rank S/A ใช้เกณฑ์เดียวกัน (`MissionResultCard.tsx:68–71,155–159`); counter animation ปัดตัวเลขระหว่าง animation (`:48–64`) ไม่ใช่คะแนนที่เก็บ ไม่มี threshold 70 ใน reward เหล่านี้

Medals มาจาก finding IDs (`src/game/rewards.ts:3–12`) และ streak มาจาก event (`src/game/main.tsx:479,494–499`) ไม่ได้เพิ่มคะแนน `GameResult.medals` ถูกส่งที่ `main.tsx:762` ดังนั้นไม่ควรนำ medals/streak มาชดเชยค่าปรับ

### ตัวอย่างเลขจริง (Derived; ใช้ได้กับทั้งสองเคส)

| สถานการณ์ | สูตรเดิม | สูตรใหม่ที่เสนอ |
| --- | --- | --- |
| ทำถูกทั้งหมด | 100 | 100 |
| inspection pair เดิมผิด 3 ครั้ง | `100−3×3=91` | `100−1=99`; raw mistakes 3 |
| inspection 6 unique | `100−3×6=82` | `100−5=95`; raw mistakes 6 |
| calculation ผิดครบ 2 submissions, care/sort ถูก | `100−3×2=94` | `100−2=98`; key reveal ไม่คืนคะแนน |
| inspection cap + wrong calculation เท่านั้น | ขึ้นกับจำนวน attempts เดิม | `100−5−2=93` |
| ข้อผิดอื่น 2 + hint 1 + inspection 3 + calculation ผิด | เปรียบเทียบตรงไม่ได้ถ้าไม่รู้จำนวน repeat | `100−6−2−3−2=87` |

| Boundary | ก่อน: M,H | ผลเดิม | หลัง: O,H,I,F | ผลใหม่ |
| --- | --- | --- | --- | --- |
| 69 | 9,2 | `100−27−4=69` | 8,0,5,2 | `100−24−5−2=69` |
| 70 | 10,0 | `100−30=70` | 7,1,5,2 | `100−21−2−5−2=70` |
| 71 | 9,1 | `100−27−2=71` | 8,0,5,0 | `100−24−5=71` |

นี่เป็น reachable arithmetic configurations ไม่ใช่คำแนะนำให้เพิ่ม mistakes เพื่อปรับ distribution คะแนนทั้งสองเคสมี formula เดียวกันแต่โอกาสทำผิดไม่เหมือนกัน เช่น Case 2 emergency treatment ไม่คิดคะแนน จึงยังสรุป psychometric equivalence หรือความยากเท่ากันไม่ได้ ห้ามเปลี่ยน weights เพื่อให้ผ่าน 70 ง่าย/ยากขึ้นโดยอัตโนมัติ

## 2. Raw errors, hints และ clinical scope ที่ observed

Inspection pipeline: resolver แยก wrong_tool/wrong_target/out_of_order/no_tool/duplicate (`src/game/systems/InteractionSystem.ts:2–25`); engine ใช้ point หา hotspot (`CaseEngine.ts:145–163`) และ charge aggregate ทุก invalid ที่ไม่ใช่ duplicate เมื่อ mission gradable (`:165–188`) `outside` return ก่อน charge, ไม่มี selected tool return ก่อน charge; cancel/end drag null ไม่เรียก graded interaction (`:134–149`) UI selection ไม่ใช่ inspection error ดังนั้น T2 ต้อง intercept เฉพาะ rejection ใน pipeline นี้และใช้ resolved target ID ที่สอดคล้องกับ point ไม่รวม ECG/medication/IO placements

Completed-objective duplicate ปัจจุบันเป็น `ALREADY_RECORDED` ไม่เพิ่ม mistake; **repeated wrong pair** ปัจจุบันยังเป็น invalid และ charge ทุกครั้ง เป็นคนละประเภทกับ duplicate นี้ Raw telemetry ควรนับทุก wrong rejection แม้ ledger เต็มหรือ pair เคย charge; ไม่เปลี่ยน no_tool/cancel/UI ให้เป็น raw clinical mistake โดยไม่มี requirement

| กิจกรรม | ขอบเขตปัจจุบันที่ observed / source |
| --- | --- |
| ประวัติและตรวจผู้ป่วย/ABC | history, stethoscope/BP/SpO2 และ ordered ABC อยู่ `verticalSlice.ts:79–87,127–131`; Case 2 assessment override ยังคง gradable (`case02.ts:52–59`) |
| คำถามผู้ป่วย | irrelevant interview เพิ่ม mistake ผ่าน `askPatient` แยกจาก tool/target (`CaseEngine.ts:190–197`); คง -3 ไม่เอาไปรวม cap inspection |
| Diagnosis / nursing care | `verticalSlice.ts:88`, `case02.ts:60` ใช้ `carePlan`; slots/expected keys ที่ `carePlan.ts:18–30,33–51` ไม่มี gradable:false; invalid full decision -3 ต่อ confirm (`CaseEngine.ts:370–394`) ไม่คิดค่าปรับต่อช่อง |
| Case 1 medication | graded drug/dose/route/monitoring; side-effect required แต่ record-only ไม่อยู่ expectedResponses (`verticalSlice.ts:89–103`) |
| Medication steps | wrong step order/incomplete configured object action -3 (`CaseEngine.ts:250–289`); syringe tool/volume failure emit WRONG_ACTION แต่ไม่เรียก score.attempt(false) (`:261–275`) ข้อความ WRONG_ACTION จึงไม่เท่ากับ charged mistake เสมอ |
| Case 2 medication | side-effect/monitoring เป็น graded expectedResponses; steps=[] (`case02.ts:61–81`); ไม่ขยาย record-only key ของ Case 1 ไป case 2 |
| Case 1 fluid | 300+800=1100 intake, 3000 output; signed net -1900 required แต่ record-only, expected numeric keys เฉพาะ totals; direction negative และ careKey 1247 (`verticalSlice.ts:105–124`) |
| Case 2 fluid | 1000+300=1300 intake, 600 output, net +700; numeric keys ทั้งสาม graded, ยกเลิก record-only; positive และ careKey 1245 (`case02.ts:83–107`) |
| ECG placement | drop miss/cancel ไม่เสียคะแนน; graded set Confirm เพิ่มหนึ่ง invalid attempt ต่อชุด (`CaseEngine.ts:396–413`) ไม่อยู่ inspection cap |
| Rhythm | Case 1 Sinus tachycardia (`verticalSlice.ts:133–140`), Case 2 Ventricular tachycardia (`case02.ts:119–128`); confirmActivity graded -3 (`CaseEngine.ts:350–364`) |
| Emergency treatment | Case 1 matching + medication graded (`verticalSlice.ts:142–166`); Case 2 explicitly gradable:false (`case02.ts:131–154`), ไม่สร้าง clinical key ใหม่ |

Hint charge เฉพาะครั้งแรกที่ reveal ใน mission ที่ gradable และ activity gradable, ไม่ใช่ intro/transition/summary, decision ยังไม่ confirm, inspection ยังไม่เสร็จ, ECG ยังไม่ confirm (`CaseEngine.ts:416–423`); enter reset hint visibility (`:65`), checkpoint บันทึก missionHintRevealed (`:442,448–450`) จึงไม่ควรเดาว่าเคยเปิด hint จาก review marker ซึ่งรวม WRONG_ACTION ด้วย (`:53–56`)

Fluid ปัจจุบัน `activityReady` ตรวจครบ fields/selects, steps, items และ care 4 ตัว (`CaseEngine.ts:337–345`) แล้ว confirmDecision ตรวจรวม fields/direction/care/sorting ด้วย boolean เดียวและเรียก attempt(valid) ครั้งเดียว (`:370–394`) คำตอบไม่ครบ return ก่อน charge; ผิดหลาย field ใน submission เดียวเดิมก็ -3 เดียว แต่แยกเหตุไม่ได้ IO UI ไม่มี authority ให้ calculation ผ่านเป็นสถานะอิสระ (`IOBalanceBoard.tsx:28–43,150–181`, `IOReadiness.tsx:21–47`)

**Recommended:** calculation submission มี readiness และ result แยกต่างหาก ใช้ totals/magnitude/direction ของ calculation เท่านั้น; sorting/care ยังต้องครบและ graded ตามเดิมเมื่อ final confirm ห้ามตั้ง global `decisionConfirmed=true` เพียงเพราะ reveal calculation key ต้องไม่ส่ง calculation mismatch ซ้ำเข้า legacy invalid-attempt deduction; หาก care/sort ผิดในจังหวะ final confirm ให้หัก -3 สำหรับส่วนนั้นตามเดิมเท่านั้น กรณี calculation และ care ผิดร่วมกันจึงเป็น -2 calculation และ -3 care เมื่อถึงการตรวจแต่ละส่วน ไม่ใช่ -2 แล้ว -3 ซ้ำเพราะ calculation

Case 1 magnitude 1900 + Negative เป็นกติกาผู้ใช้ที่ยืนยันแล้ว ต้องเปลี่ยน label/notice/expectedResponses/success และบันทึก representation version ไปด้วย ไม่ใช่แก้เฉพาะ abs(Number(response)) ห้าม overwrite old signed attempted response หรือแปลงให้กลายเป็นคำตอบใหม่ที่ได้ grade

## 3. Persistence และ interface ขั้นต่ำที่แนะนำ

Observed interfaces: `ScoreData` มี review/mistakeCount/hintCount/attempts/completionTime เท่านั้น (`src/game/types.ts:117`); `Checkpoint` เก็บ score/responses/decisions/activity state/stageStarts (`:140–148`); engine snapshot shallow-copy score และ restore ทั้ง object (`CaseEngine.ts:441–472`) การเพิ่ม nested ledger ต้อง deep-copy ทั้งตอน export/restore เพื่อไม่ให้ checkpoint ใน memory เปลี่ยนตาม engine

Parser ตรวจ nonnegative finite aggregate counters (`checkpoint.ts:38–50`), รองรับ Case 1 versions 2/3 ไป 4 และ Case 2 v1 ไป2, บาง activity/decision state reset แต่เก็บ chart/completed (`:39–42,70–109,125–138`); optional stageStarts parse แบบ contiguous prefix (`:111–123`) serialization compact แค่ chart และ stageStarts (`:141–149`) ยังไม่มี ledger validation หรือ scoring schema จึงต้องเพิ่ม explicit decoder ไม่เพียง cast type

Recommended contract (ชื่อให้ engine owner ปรับได้ แต่ semantics ต้องคง):

```ts
type ScorePolicy = 'legacy-v1' | 'reflection-v2';
interface ScoreAccountingV2 {
  version: 2;
  otherMistakeCount: number; // -3; raw mistakeCount ยังคงมีแยกตามเดิม
  inspectionChargedKeys: Array<{ mission: string; tool: string; target: string }>;
  // unique, max 5; เมื่อเต็มแล้วทุก rejection เพิ่ม raw telemetry เท่านั้น
  fluidPenaltyApplied: boolean; // F = true ? 2 : 0
}
interface FluidCalculationAttempt {
  representation: 'magnitude-direction-v1';
  submittedResponses: Record<string, string>;
  direction: string;
  correct: boolean;
  revealed: boolean;
  // เก็บ first completed submission; reveal key มาจาก config ไม่แทน submitted values
}
```

ScoreData/checkpoint ต้องมี explicit policy + accounting และ calculation state ผูก case run; engine ใช้ API แยก `recordInspectionRejection`, `submitFluidCalculation`, `recordOtherAttempt`, `chargeHint` แทนส่งทุกอย่างไป attempt(false) คำนวณ point breakdown ร่วมจุดเดียว ส่ง actual charged delta/reason ไป UI แยกจาก WRONG_ACTION raw event; fresh run เริ่ม ledger ว่าง ใช้ persisted attemptId ของ storage เป็น run identity เมื่อ refresh (`checkpoint.ts:24–29`, `main.tsx:728–735`) ไม่สร้าง identity ใหม่ทุก render

GameResult ปัจจุบันมี demoScore, scoreStatus, mistakes/hints/attempts, stages/originalStages/retries/starts แต่ไม่มี score-policy หรือ breakdown (`src/types/game.ts:28–50`) แนะนำ optional `scorePolicy`, `scoreBreakdown` ที่มี other mistake/hint points + inspection keys/points + fluid points และ optional first calculation attempt; StageResult ต้อง carry accounting ที่ replay ใช้รวมได้ด้วย ค่าที่เก็บใน `demoScore` ยังคงเป็น final score จริง ไม่ต้องเปลี่ยนชื่อทุก consumer

### Old saves: ไม่สามารถ reconstruct unique ledger จาก M ได้

M=3 อาจเป็น wrong pair เดิมสามครั้ง, ต่างสาม pair, fluid/ECG/diagnosis หรือต่างชนิดรวมกัน; review ก็เป็นเพียง mission set และไม่ได้บอกชนิดหรือจำนวน key ดังนั้นการ `other=M−keys` หรือให้อดีตทุก error กลายเป็น inspection มีข้อมูลไม่พอ

**Recommended conservative migration:** old checkpoint/result ที่ไม่มี policy ให้ตีความเป็น legacy-v1 และคงสูตรเดิมตลอด run ที่กำลัง resume; old completed score ไม่ regrade; new reflection-v2 ใช้เมื่อเริ่ม fresh case run มี ledger ตั้งแต่ต้น ถ้าเก่าไม่เคย submit calculation อย่าอนุมานว่าถูก/ผิดจาก response ปัจจุบันหรือ completed marker UI ควรบอกว่ารอบเก่าใช้ scoring policy เดิม และเสนอเริ่มรอบใหม่โดยเก็บของเดิม

วิธีนี้รักษาคะแนนเก่าและไม่ charge pair เก่าซ้ำด้วย ledger ที่เดาขึ้นใหม่ แต่ต้องให้ Coordinator ประเมิน rollout นี้เพราะกติกาใหม่จะไม่ย้อนใช้กับ active legacy runs ทางเลือก “freeze legacy aggregate baseline แล้วเริ่ม ledger จากตอนนี้” ทำได้ทางเทคนิคแต่ไม่รับประกัน same historical pair zero และอาจเกิน inspection cap รวมของ run จึงไม่แนะนำโดยไม่มีการตัดสินใจชัดเจน

เมื่อ restore reflection-v2 ต้องตรวจ integer counters, unique structured keys, mission/tool/target validity, <=5 charged keys, boolean applied flag, finite bounded computed points, matching case/run และ bounded submitted-response data; invalid accounting ห้ามเงียบ ๆ fallback เป็น fresh ledger แล้ว charge ใหม่ หาก case content version เปลี่ยนต้อง migration state อย่างชัดเจน โดยไม่ regrade stale record-only response

## 4. Practice retries เป็น scoring path ที่ต้องมีเจ้าของ

Observed: seven stage boundaries อยู่ `src/course/stages.ts:4–12`; `measure` ใช้ counter differences และสูตร hardcoded `100−3M−2H` (`:22–34`); old snapshot ไม่มีครบเจ็ด starts จะไม่มี breakdown (`:36–41`) `retryStart` clone stage start แล้ว reset counters/time/practice (`:43–51`); `replaceStage` เปลี่ยน stage นั้น รวม mistakes/hints ทุก stage แล้วสร้าง demoScore ใหม่ เก็บ originalStages/retries (`:53–79`) engine ใช้ retryStage ไปหยุดที่ boundary ถัดไป (`CaseEngine.ts:59–64`) และ main เรียก replaceStage ก่อน commit (`main.tsx:774`)

นี่ไม่ใช่ average ของเจ็ด stage scores และไม่ใช่ full-case raw new attempt: เป็น composite result ที่แทนหนึ่ง stage หากเพิ่ม ledger ใน ScoreData แต่ปล่อย retryStart reset แค่ fields เดิม จะได้ stale ledger/counters ไม่ตรงกัน และหากปล่อย replaceStage เดิมไว้ raw repeats จะถูกหัก -3 อีก

Recommended: owner ของ T2 ต้องขยาย ownership ไป `src/course/stages.ts` และ relevant stage replay tests โดยประสาน Coordinator ก่อนเริ่ม shared-file work ใช้ score breakdown helper เดียวกันจาก engine/result/replay; measure เก็บ deltas ที่มี provenance; legacy retry คง legacy formula; reflection retry reset ใหม่อย่างสอดคล้อง ห้าม subtract scalar capped score เพื่อหา stage deductions เพราะ min(5,...) ไม่ additive

**ต้องประเมินก่อน implement:** partial stage retry ถือเป็น new case run สำหรับ inspection cap/fluid one-time หรือเป็น replacement ของ original composed run? ข้อเสนอที่ใกล้พฤติกรรมปัจจุบันที่สุดคือคง replacement semantics แล้ว recompute case-wide inspection cap 5 จาก effective stages และ fluid max2 จาก effective IO stage; stage retry attempt มี ledger ของตัวเองและประวัติเดิมยังคงอยู่ ต้องระบุด้วยว่าผล composite ที่ครบทุก stage และ >=70 ยัง earn pass ได้หรือไม่ (ปัจจุบันถือเป็น completed demo result) อย่าเปลี่ยนเงียบ ๆ เป็น practice-unscored เพราะจะเปลี่ยนพฤติกรรมเดิมนอกกติกาที่ระบุ

## 5. Certificate, earned pass และเจ้าของข้อมูล

Observed: `isStoredResult` ตรวจ caseId, completedAt, score range/status, findings array และ nonnegative summary counters (`src/types/courseProgress.ts:7–15`); ไม่มีพิสูจน์จาก stage completeness หรือ completion receipt ใน predicate นี้ `completedCaseKeys` ยอม demo score 0–100; `hasCompletedCase` ต้องเพียงหนึ่งเคส (`:34–40`)

`preferredResult` ให้ scored demo ชนะ unscored และเลือก timestamp ล่าสุดใน status เดียวกัน (`:17–23`); `gameResult` เป็นผลเดียวล่าสุด, `caseResults` มีผล preferred หนึ่งรายการต่อเคส, readResults รวม localStorage + gameResult + caseResults ด้วย policy นี้ (`:47–63`) จึงไม่สามารถเก็บ earned pass 70 เมื่อต่อมาผล 50 เข้ามาได้ และไม่สามารถหา passing attempt ที่สูญจาก overwrite แล้วกลับมาได้จาก latest-only store

`eligible(round)` ปัจจุบันต้อง results step, owner ตรง studentId, name, **หนึ่ง completed case**, sent pre/post/before/after/survey และ valid answered instruments ทั้งหมด (`src/course/eligibility.ts:8–24`) ไม่มี minimum post score และไม่มี per-case >=70 Modal ป้องกันทั้ง render และ print ด้วย eligible (`CertificateModal.tsx:75,120`) ต้องคง predicate กลางเพื่อไม่ให้ print bypass

Results display ปัจจุบันใช้คะแนนเคสเดียว หรือ average เมื่อครบสอง (`Stage15Results.tsx:64–66`, `course/StageReport.tsx:38–39,69–72`); `average` ใช้ `(a+b)/2` และ null หากขาด (`courseProgress.ts:71–74`) ไม่มีหลักฐาน source ว่าจบทุกเคสแล้วได้ 0 เสมอ R22 จึงยัง **unverified runtime** ไม่แก้ aggregate แบบเดา; 0 อาจเป็นคะแนนถูกต้องจาก floor ได้ ห้ามแทน 0 ด้วย fallback truthy

### Minimal local achievement contract (Recommended)

```ts
interface CasePassAchievement {
  caseId: 'case-01' | 'case-02';
  earnedAt: string;
  sourceCompletionId: string;
  score: number; // finite [70,100], exact final score at earning
  scorePolicy: 'legacy-v1' | 'reflection-v2';
}
// เพิ่มใน CourseSession ซึ่งมี id/owner อยู่แล้ว ไม่ใช้ player-wide global best
casePasses?: Partial<Record<'case-01' | 'case-02', CasePassAchievement>>;
```

ให้ owner/round จาก parent เป็น authority; ถ้าคัดลอก field ออกจาก parent ต้องตรวจ identity ด้วย สร้าง achievement หลังรับ valid completed scored result ของ case lane ใน same round เท่านั้น ไม่สร้างจาก bare UI number/non-null demoScore หรือ fabricated partial object และไม่ใช้ rounded display เป็น threshold ควรมี shared exported completion validator สำหรับ legacy valid result กับ new receipt-backed result; optional stages หายอย่างเดียวไม่แปลว่าผลเก่าเป็น partial เพราะ main เคยส่ง valid summary-only results ได้

`CourseSession` มี id/owner/telemetry/caseCompletions (`session.ts:20–45`); create สร้าง UUID และ empty caseResults (`:48–69`); `applyCaseResult` รวม preferred result แล้ว nextStep (`:261–272`); `saveCaseReturn` บันทึก result+receipt ใน saveRound และรับเฉพาะ matching durable receipt เมื่อ CAS conflict (`:282–307`) จึงเป็นจุดเหมาะสมที่จะบันทึก pass แบบ idempotent ใน transaction เดียวกัน คง latest low result ไว้และ OR earned achievement เดิม; replay failure ไม่ลบ pass

Storage checkpoint ผูก `storageOwner` เป็น round/gameStorage alias + retry lane (`src/types/cardioGameBridge.ts:61–65`, `checkpoint.ts:7–17`); result cache ใช้ `runKey(gameStorageId ?? roundId)` (`main.tsx:791–806`, `session.ts:113`) ไม่เอา player-only results.v1 มาเป็น proof ให้ทุก course round อัตโนมัติ ใช้ existing launch/owner/round checks ต่อไป ไม่เพิ่ม cross-device work

Backfill pass ที่หาย field ทำได้เฉพาะ valid completed >=70 ที่ยังอยู่ใน **same saved round** (หรือ historical attempt ที่มีหลักฐาน round เดียวกัน) พร้อม migration provenance ไม่ค้น player-wide cache เพื่อเติมรอบใหม่ ไม่เดาว่าเคยผ่านจาก certificateDates และไม่ประกาศย้อนหลังว่าผลที่โดน overwrite แล้วผ่าน

Preserving history: ปัจจุบัน `originalStages`/`retries` เก็บ stage history แต่ latest caseResults ไม่ใช่ append-only full-case attempt history (`types/game.ts:34–37`, `stages.ts:77–78`, `courseProgress.ts:17–30`) ถ้าต้องรักษาทุก replay attempt ตาม requirement ให้เพิ่ม local round `caseAttemptHistory` ที่ append ด้วย completionId ก่อน replace preferred result (เก็บ GameResult จริงหรือ reference ที่ไม่สูญข้อมูล); duplicates ไม่ append ซ้ำ ใช้ receipt เดิมเป็น key ห้ามเขียนทับต่ำด้วย best score และไม่ลบ old rounds ไม่ต้อง redesign backend

Certificate predicate ใหม่: existing assessment/owner checks **AND** both valid earned case passes. ยังแสดง latest score ของแต่ละเคส แยก earned-pass status และ unmet case ไม่เอาค่าเฉลี่ยแทน predicate

| First attempts ไม่มี prior achievement | Certificate เมื่อ assessments ครบ |
| --- | --- |
| (69,100) / (90,50) | ไม่ผ่าน |
| (70,70) / (70,71) / (71,70) | ผ่าน |
| case หนึ่งหาย / null / unscored / fabricated partial | ไม่ผ่าน |
| เคย (70,70), replay case-01 เป็น 69 | ยังมีสิทธิ์; latest display 69; history ต้องเก็บทั้ง 70 และ 69 |
| ทั้งคู่ผ่านแต่ required assessment ขาด | ไม่ผ่าน |

อย่าเปลี่ยน Post-test access ให้ต้องผ่านสองเคสโดยปริยาย แผนยังคง nextStep ที่ใช้ completion เดิม; เปลี่ยน certificate predicate แยกต่างหาก และอย่า invalidate/regrade historical certificates โดยไม่มี migration decision

## 6. ลำดับงานที่แนะนำให้ Coordinator ใช้

1. ประเมิน audit และตัดสิน rollout legacy active runs กับ stage retry semantics ด้านบนก่อนแก้ score; ยืนยัน ownership `stages.ts`, result/history/session interfaces ที่เพิ่มจากรายการเดิม ไม่มีเหตุผลเชิง source ให้เปลี่ยน -3/-2 ของ grading อื่น
2. Engine owner T2 วาง score-policy, structured accounting, charged-delta API, snapshot decoder/deep copies และ reset/restore; แยก raw telemetry ออกจาก charge path; tests unique/repeat/cap/no-tool/outside/cancel/mission scope/refresh/legacy
3. Owner เดียวกัน T3 เพิ่ม calculation submission state, approved magnitude/direction keys และ persisted attempted responses; แยก readiness/validation ของ calculation กับ sorting/care; incomplete/refresh/reconfirm ไม่ charge; old signed representation ไม่ regrade
4. แก้ `stages.ts` measure/retryStart/replaceStage ให้ใช้ accounting เดียวกันก่อนปล่อยผลใหม่ไป course; test fresh/legacy/composite retry, cap across effective stages, originalStages/retries และ raw history
5. T8 owner บันทึก local achievement/history ใน result commit แบบ idempotent, backfill เฉพาะ trustworthy same-round results; shared eligibility ทั้ง render/print; latest low display คงจริง; tests 69/70/71, (90,50), null/partial/missing, refresh, owner/round isolation, duplicate return
6. หลัง implementation ค่อย run typecheck/game targeted suites ตาม owned files และ serialized browser/resume/certificate journeys; ทวน result/HUD/export score ตรงกัน ตรวจ actual attempted response หลัง reveal และ lower replay แล้ว earned pass ยังอยู่ Build เมื่อ runtime integration เสร็จ

## 7. Verification และข้อจำกัด

EVIDENCE

```text
cwd: C:\Users\USER\orca\workspaces\cardiosim-heart-hero\oarfish
$ git rev-parse HEAD
703ef9bfe8ef1615444f14b50cceaf26c9cc1227
exit: 0
$ git status --short
 M AGENTS.md
?? .agents/
?? docs/skill-integration/
?? docs/superpowers/
?? scripts/skills/
exit: 0
$ git check-ignore -- tmp/skills/reflection-2026-12-22/score-audit/probe.json
tmp/skills/reflection-2026-12-22/score-audit/probe.json
exit: 0
```

Read-only arithmetic probe ใช้ `node -e` สร้าง before/after formula ตามตาราง (ไม่ import engine จึงพิสูจน์เลข ไม่พิสูจน์ implementation):

```text
$ node -e 'const before=(m,h)=>Math.max(0,100-3*m-2*h);const after=(o,h,i,f)=>Math.max(0,100-3*o-2*h-Math.min(5,i)-f); console.log(JSON.stringify({before:[before(9,2),before(10,0),before(9,1)],after:[after(8,0,5,2),after(7,1,5,2),after(8,0,5,0)],duplicateInspection:{old:before(3,0),new:after(0,0,1,0)},inspectionSix:{old:before(6,0),new:after(0,0,6,0)},fluidTwice:{old:before(2,0),new:after(0,0,0,2)}}))'
{"before":[69,70,71],"after":[69,70,71],"duplicateInspection":{"old":91,"new":99},"inspectionSix":{"old":82,"new":95},"fluidTwice":{"old":94,"new":98}}
exit: 0
```

Focused reads ใช้ PowerShell UTF-8 และ rg; มี exploratory search error สองรายการ: Windows glob `src/game/systems/*.ts` ได้ `The filename, directory name, or volume label syntax is incorrect. (os error 123)` และ path `src/game/components/CaseSummary.tsx` ไม่มี (`os error 2`) จึงอ่าน `ScoreSystem.ts`, `rewards.ts`, `MissionResultCard.tsx` ที่พบจริงแทน ไม่ใช้ผล search ที่ผิดเป็นหลักฐานความครบถ้วน ค่า exit ของแต่ละ rg ใน batch เหล่านี้ไม่ได้ capture แยก (batch สุดท้าย exit 0 ไม่แปลว่า rg ทุกตัวผ่าน)

Document checks: ครั้งแรกใช้ Node inline script แล้ว PowerShell ส่ง quote ไม่ครบ ทำให้ `SyntaxError: Invalid or unexpected token`; ไม่ได้ capture native Node exit แยกเพราะ batch ต่อด้วย git commands (batch exit 0 จึงไม่ใช่ผลผ่านของ Node) เปลี่ยนเป็น PowerShell พบ missing path หนึ่งรายการ (exit 1) คือ `CaseSummary.tsx` ที่จงใจบันทึกว่า lookup ล้มเหลวอยู่แล้ว จากนั้น exclude เฉพาะ documented failed lookup นั้น:

```powershell
$auditPath='docs/reflection/score-audit-2026-12-22.md'; $auditText=Get-Content -Raw -Encoding utf8 -LiteralPath $auditPath; $auditRefs=[regex]::Matches($auditText,'(?:src|docs)/[A-Za-z0-9_./-]+\.(?:tsx?|md)') | ForEach-Object {$_.Value} | Sort-Object -Unique; $missingRefs=@($auditRefs | Where-Object {$_ -ne 'src/game/components/CaseSummary.tsx' -and -not (Test-Path -LiteralPath $_)}); [pscustomobject]@{ReferencedFiles=$auditRefs.Count;MissingReferences=($missingRefs -join ',');ExcludedDocumentedFailedLookup='src/game/components/CaseSummary.tsx';TrailingWhitespace=@(($auditText -split "`n") | Where-Object {$_ -match '[ \t]+\r?$'}).Count;ReplacementCharacters=$auditText.Contains([char]0xfffd)} | ConvertTo-Json; if($missingRefs.Count){exit 1}
```

```text
EVIDENCE (cwd เดียวกับข้างบน; ก่อนเพิ่มบันทึก check ย่อหน้านี้)
ReferencedFiles: 15
MissingReferences: ""
ExcludedDocumentedFailedLookup: "src/game/components/CaseSummary.tsx"
TrailingWhitespace: 0
ReplacementCharacters: false
exit: 0
```

`git diff --name-only` ท้ายงานเห็น AGENTS.md และ source files จาก workers อื่น (`preTestData.ts`, `postTestData.ts`, `carePlan.ts`) เพิ่มจาก snapshot เริ่มงาน; ไม่ได้แก้ไฟล์เหล่านั้น ผล audit อ้าง baseline ข้างบน ไม่อ้างว่า source ทั้ง checkout ยังเหมือนเดิม

NOT RUN: application/typecheck/unit/browser/resume/certificate/build/clinical suites และ QA gate เพราะงานนี้เป็น read-only prerequisite audit และ dispatch ห้าม full suites/browser/server ไม่อ้าง pilot เดิมว่าเป็นผลของงานนี้ ไม่ได้ reproduce R22, ตรวจ clinical expert approval หรือทดสอบ cross-device

เหลือ Coordinator ประเมิน legacy rollout และ partial stage retry policy แล้วมอบ engine owner ตามลำดับข้างต้น; clinical limb-lead keys/art อยู่นอก audit นี้ ไม่มีการสร้าง key ทางการแพทย์ใหม่
