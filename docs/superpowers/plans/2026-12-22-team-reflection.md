# CardioSim team reflection implementation plan

Status: planning only; no application, question-bank or asset changes made.
Author: Coordinator using cardiosim-plan-write. Planned implementer: Wolf; UX acceptance: Panda; regression design: Viper; independent requirement/code review: Falcon; serialized browser verification: Hawk. These are responsibilities, not new agents already started.
Base: integrate-skills-pack at 703ef9b, updated from origin/main. Keep the existing uncommitted skill integration. Do not include origin/codex/backend-login-readiness automatically.
Date: 2026-12-22, Asia/Bangkok.

## Sources and precedence

- S1: `C:/Users/USER/AppData/Local/Temp/orca-paste-c820178b-54e6-4ee1-ac28-09c57fd5123f/Reflex 1 _1_.pdf`, all six pages visually read. Page numbers below are PDF pages, not screenshot numbering.
- S2: user decisions in this conversation: defer cross-device work; require both cases individually >=70/100 for certification with all existing required assessments completed; fluid calculation errors reveal the answer, deduct points and permit continuation; confirmed inspection penalty rule below; Case 2 diagnosis order is Decreased cardiac output then Impaired gas exchange.
- S3: `C:/Users/USER/Desktop/KKU work/NU_Project/แก้ไขข้อสอบPre-posttest วันที่ 20 12 69.docx`, OOXML paragraphs P6–12 and P23–29 extracted, including choices, keys and explanations. Only question 2 in each bank is revised. There are no tracked insertions/deletions. The document also embeds two images of the old questions; extraction is not a Word layout/render verification.
- S4: `C:/Users/USER/Desktop/KKU work/NU_Project/Asset_added/`, five PNGs inspected: Lab.PNG, กดบุ๋ม.PNG, ฉีดยา.PNG, ปรับเตียง.PNG, หูฟัง.PNG. Lab.PNG visually depicts an Erlenmeyer flask, not a specimen tube. No limb-lead artwork is present in this supplied directory.

Explicit user decisions override ambiguous screenshots and the older storyboard. Copy user-supplied clinical wording and keys accurately; do not manufacture missing clinical criteria. Keep the project's separate expert-review status accurate.

Trail map was attempted, but CLI and .trail/cache/INDEX.md are unavailable. Context was obtained from focused literal searches and exact relevant source ranges. No graph results or runtime verification are claimed.

## Confirmed requirements

1. Cross-device/cloud continuation is deferred for this round.
2. Certificate: both case-01 and case-02 must have valid completed scores >=70/100 separately. An average >=70 does not qualify. Existing answered pre/post tests, confidence and survey completeness still apply. No minimum Post-test score has been specified.
3. Fluid calculation: the first complete incorrect submission deducts two final-score points once per case run, reveals the correct answer and explanation, then allows progression. Multiple wrong fields or a wrong magnitude/direction in that submission still cost two points in total. Missing input does not deduct. Repeated confirmation, viewing the revealed key or restoring the same run cannot charge again. Preserve the submitted answer separately from the revealed key. Subsequent nursing-care choices retain their separate grading rules.
4. Inspection errors: deduct one final-score point for the first unique (case run, mission, tool, target) incorrect inspection. Repeated attempts at the same pair in the same mission do not deduct again, but still contribute to raw error telemetry. Cap only this inspection deduction at five final-score points per case. Cancellation, outside drops and UI clicks have no inspection deduction. Show a reason and -1 only when a point was actually deducted. Other activity grading remains separate.
5. Case 2 diagnosis order: Decreased cardiac output, Impaired gas exchange. Preserve the existing diagnosis/evidence identity mapping when changing display order elsewhere.
6. S3 Pre-test question 2: replace the old NYHA question with the provided 65-year-old male scenario, four provided choices, key ก and the provided explanation. Post-test question 2: use the provided 68-year-old female scenario, choices, key ข and explanation. Other question IDs/keys remain unchanged.
7. Use the supplied Lab.PNG flask as the Lab icon. Wait for limb-lead artwork; this holds only the limb-lead subtask.
8. Retain a case's earned passing achievement after a later lower replay. Preserve actual attempt scores and latest-result history separately; do not overwrite a low attempt with a best score. Keep achievements scoped to the same learner/course round, with no transfer between learners.
9. Group multiple questions on a page for confidence before/after and satisfaction only. Pre-test/Post-test page grouping is unchanged. Responsive grouping density is an implementation choice to verify with Panda.
10. Show fluid net-balance as a magnitude with direction selected separately: for the Case 1 example, 1900 mL plus Negative. Update the old signed-field label and validation together; do not present Intake minus Output as a positive signed result. Keep old attempted responses intact when distinguishing old and new representations.

## Decision register and remaining scope notes

- Q1 resolved by user: use the flask as the Lab toolbar icon and wait for limb-lead artwork. Limb-lead target mapping still needs the supplied reference before implementation.
- Q2 resolved by user: fluid calculation errors cost two points once per case run under confirmed requirement 3. This is separate from the inspection ledger and its five-point cap. Audit the overall score distribution before implementing the new penalties so the >=70 threshold remains consistent with the intended complete-case assessment.
- Q3 resolved by user: keep an earned pass after lower replays. Current result selection prefers the latest compatible result (src/types/courseProgress.ts:17–33); add an explicit achievement record without changing the meaning of latest-result history.
- Q4 resolved by user: confidence before/after plus satisfaction; not the Pre/Post question pages. A group of 3–5 on suitable screens is a possible layout, not a user-mandated number.
- Q5 resolved by user: magnitude 1900 with Negative selected separately. Current signed-field label and record-only behavior (src/game/cases/verticalSlice.ts:111–119) must be deliberately updated together, including saved response representation and feedback.
- Q6: certificate access requires both passed cases, but the user has not requested that Post-test access itself be postponed until both pass. Proposed: preserve existing Post-test access until a separate change is requested; gate the certificate independently.

User has answered Q1–Q5 and reconfirmed the complete inspection penalty rule. Q6 remains a scope note: no change to Post-test access has been requested. Limb-lead artwork/mapping remains an external dependency for that subtask. The overall score audit below precedes implementation of T2/T3/T8; do not silently change unrelated grading weights to make the new threshold easier or harder.

## Reflection trace matrix

| ID | Source | Requested change | Planned task / disposition |
| --- | --- | --- | --- |
| R01 | S1 p1 | History on another device | Deferred by S2 |
| R02 | S1 p1 | More than one assessment question per page | T4, Q4 |
| R03 | S1 p1 | Show Pre-test score before confidence assessment | T4 |
| R04 | S1 p1 | Fix indicated tool-label typo | T5; locate exact label from screenshot before editing |
| R05 | S1 p1 | Plain + markers, no circular target cue; wrong clicks deduct | T2 + T5 |
| R06 | S1 p2 | Make iPad scrolling discoverable and usable | T5 |
| R07 | S1 p2 | Remove duplicated boxed numbers from evidence slots | T5 |
| R08 | S1 p2 | Evaluate/reveal fluid calculation before continuation | T3, Q2/Q5; S2 permits continued play after penalty |
| R09 | S1 p2 | Cotton -> alcohol -> gel before placing ECG | T6 |
| R10 | S1 p2 | Add four limb leads | T6 held for missing art/approved mapping |
| R11 | S1 p2 | Correct V1/V2 visual location to supplied reference | T6; visual/clinical reference check before coordinates change |
| R12 | S1 p2 | Clarify crossing E/D/F lead wires | T6 |
| R13 | S1 p3 | Keep step numbers without instructions giving answers away | T5; preserve accessible labels and necessary safety/operation text |
| R14 | S1 p3 | Use มีความพึงพอใจน้อยที่สุด | T4; apply to satisfaction scale, not confidence semantics |
| R15 | S1 p3 | Lab tool and leg + / finger pressure assessment | T7, Q1 |
| R16 | S1 p3 + S2 | Case 2 diagnosis order | T1; inspect both diagnosis and care-plan views |
| R17 | S1 p4 | Correct typography | T5; identify affected screen/text, no global font rewrite |
| R18 | S1 p4 | Button label เล่นซ้ำ | T4/T5 in the indicated results flow |
| R19 | S1 p4 + S2 | Certificate threshold | T8: each of both cases >=70 |
| R20 | S1 p4 | Visually distinguish diagnoses from evidence | T5; retain category validation |
| R21 | S1 p5 | Medication pieces hard to drag into answers | T5 |
| R22 | S1 p5 | Completed play shows 0 instead of combined game score | T8; reproduce on current main before treating as open bug |
| R23 | S1 p6 | NBP/SpO2 appear on monitor after their measurements | T7 |
| R24 | S3 | Revised Pre/Post question 2 | T1 |
| R25 | S4 | New supplied illustrations | T7; optional icons must not introduce new clinical actions |

## Implementation tasks

### T1 — Question-bank update and Case 2 order audit

Owner: Wolf (content); review: Viper + Panda. Depends on: no other task.
Files: src/data/preTestData.ts, src/data/postTestData.ts; src/game/cases/carePlan.ts only if the confirmed display order is inconsistent; focused question-bank tests under src/game/tests/; docs/clinical-review/questions.md and snapshot/checklist via the existing review workflow, preserving completed reviewer entries.

Current evidence: question 2 is at preTestData.ts:28–51 and postTestData.ts:28–51; Pre key currently ค and Post key ข. carePlan.ts:4–6 already defines output then gas. carePlan.ts:28–31 reverses those first two care slots for Case 2. Do not reorder correct diagnosis logic simply because the reflect predates main.

Acceptance: exactly the two supplied questions, choices, keys and reasons are represented without changing the other 18 questions. Pre-test key becomes ก; Post-test remains ข but new wording/options are used. Both intended Case 2 views have the confirmed order while evidence mappings remain intact. Existing historic attempts retain their recorded version/score; if question-version metadata is needed, scope it explicitly before changing session formats. Review export and clinical consistency check must not be used to imply expert approval.

Checks at implementation: targeted question-bank/source fixtures; npm run typecheck; npm run test:game; existing quiz navigation/browser checks and clinical:review:check after controlled snapshot update. NOT RUN during planning.

### T2 — Inspection penalty ledger and persistence

Owner: Wolf (engine). Depends on: none. Exclusive files: src/game/systems/ScoreSystem.ts, src/game/systems/InteractionSystem.ts, src/game/core/CaseEngine.ts, src/game/core/checkpoint.ts, src/game/types.ts, src/types/game.ts as required for persistent fields; src/game/tests/inspectionPenalty.test.ts (new). Other tasks must schedule changes to these shared files through the same owner.

Pre-implementation score audit (Coordinator + Viper): trace initial score, existing wrong-answer/hint deductions, case-specific gradable and record-only fields, normalization/rounding and final result persistence. Produce a per-case table showing the existing rule, confirmed new inspection cap (0–5), confirmed fluid deduction (0 or 2), other unchanged deductions and representative outcomes around 69/70/71. Confirm no existing aggregate mistake penalty double-charges the same inspection or fluid error and that the final result, HUD and certificate use consistent values. Report any need to change unrelated weights as a proposal rather than automatically altering them. Save the audit with implementation evidence before changing scoring code.

Current evidence: ScoreSystem.ts:3–7 derives score from aggregate mistakeCount; CaseEngine.ts:173 onwards handles rejection and scoring. Snapshot export/restore at CaseEngine.ts:442–472 stores score data. A distinct ledger is required so raw telemetry can count every rejection without every rejection costing a point.

Acceptance: first incorrect tool-target pair in a mission costs exactly one final 0–100 score point; same pair repeated costs zero more, another pair costs one, sixth charged error cannot exceed the case cap of five. Repeated same error after refresh does not deduct again. Outside/cancel/UI actions cost zero. Non-inspection grading remains unchanged. Restore older saves conservatively; do not reconstruct a unique-pair ledger from aggregate historical mistakes or grant stale marks a new grade. Confirm case reset creates a new ledger and no score normalization turns -1 into a different final-score deduction.

Checks: meaningful engine tests for unique pairs, cap, cancel, refresh, legacy save and telemetry separation; existing game:browser and game:resume suites. Browser: both cases, mouse/touch/keyboard, confirm visible -1 only for actual deduction and persisted totals. NOT RUN.

### T3 — Fluid calculation feedback and one-time penalty

Owner: same Wolf engine owner, with UI task ownership explicitly sequenced. Depends on: the score audit in T2; Q2/Q5 are resolved to a two-point one-time penalty and magnitude plus direction. T2 shared-file edits must settle before concurrent work.
Files: src/game/core/CaseEngine.ts, src/game/cases/verticalSlice.ts, src/game/cases/case02.ts, src/game/components/IOBalanceBoard.tsx, src/game/components/IOReadiness.tsx, src/game/types.ts/checkpoint fields if needed; focused tests under src/game/tests/ and scripts/test-io-readiness.mjs, scripts/test-io-localized-paste.mjs, scripts/test-io-compact-sorting.mjs as affected.

Current evidence: CaseEngine.ts:370–393 currently validates fields with the full decision and confirms only a valid decision. Case 1 net-balance is record-only at verticalSlice.ts:115 and has no expected net key at :117; Case 2 has separate numeric expectedResponses at case02.ts:88. Preserve the separate scope of calculation versus sorting/care choices.

Acceptance: submitting a complete incorrect calculation preserves the attempted values, shows the approved correct values and explanation, deducts exactly two final-score points once per case run, then permits calculation progression. Case 1 uses magnitude 1900 and a separate Negative selection; verify magnitude and direction individually, with clear labels. One or several wrong calculation fields/direction in the same submission cost two points total, with no duplicate existing aggregate penalty. Repeated confirm/refresh cannot repeat the deduction or replace the submitted answer with the key in research export. Correct calculation receives no error penalty. Missing input is not treated as a wrong submitted calculation. Other decision correctness rules, including nursing-care choices, are not accidentally bypassed globally. Include magnitude/direction mismatches, localized input, old signed-response compatibility, both cases, case-run reset and restore tests. Show -2 only on an actual deduction; disclosure of the correct answer cannot refund the original deduction within the run.

### T4 — Course questionnaires, immediate Pre-test result and copy

Owner: Wolf (course UI); acceptance: Panda. Depends on: T1 before validating the revised question result. Q4 is resolved for confidence before/after and satisfaction only.
Files: src/course/Confidence.tsx, src/course/Quiz.tsx, src/course/Research.tsx, src/course/confidence-index.css, src/course/quiz-answer.css, src/App.tsx and src/course/session.ts only where transition persistence needs a field; appropriate existing src/course/tests/ browser checks.

Acceptance: show the real Pre-test score immediately after final submission and before proceeding to confidence; reload must not resubmit/regrade. Group only confirmed questionnaire types; preserve every answer, keyboard focus, progress, validation and small-screen scrolling. Apply satisfaction wording to the satisfaction scale while retaining confidence labels. Use เล่นซ้ำ on the indicated results action. Browser: finish a known-answer Pre-test, see its score, continue, reload, and verify state; validate agreed grouped assessment on desktop and iPad-sized viewport. No minimum Post-test score is added.

### T5 — Bedside interaction and layout corrections

Owner: Wolf (bedside UI); reviewer: Panda. Depends on: T2 interface for penalty feedback; final comparison against current main, since many layout improvements were already pulled.
Files: src/game/components/DecisionBoard.tsx, ObjectWorkbench.tsx, MedicationStation.tsx, MedicalToolTray.tsx, PatientHotspotLayer.tsx; diagnosis-placement.css, workbench-play.css, bedside-ux.css and other directly owning CSS only; src/game/scenes/PatientRoomScene.ts if the scene paints the circular cue. Register any additional CSS ownership before parallel edits.

Acceptance: standard + markers have no answer-revealing circular decoration; do not remove accessible hit areas, focus rings or touch affordances. iPad-sized panels have clear scrolling affordances and usable touch scroll without hijacking drags. Remove duplicated slot numbers, retain useful ordered labels, and distinguish diagnosis/evidence by text/category plus visual color. Keep necessary accessible control names even where explanatory answer hints are hidden. Medication drop regions accept correct intentional drag/tap with cancel preserving prior state. Check indicated typo/font/result labels against S1 screenshots; avoid a project-wide redesign.

Checks: existing diagnosis landscape, decision edit focus, workbench pickup/cancel, game:layout and game:browser checks where affected. Actual iPad Safari touch acceptance remains a device check, not established by Chromium emulation.

### T6 — ECG preparation, visual targets and lead presentation

Owner: Wolf (ECG), accepted visually by Panda and source owner. Depends on: T2/T3 shared engine edits serialized; limb-lead subtask additionally requires S4 missing material and approved mapping.
Files: src/game/components/ECGMobileProcedure.tsx, src/game/suppliedECGLayout.ts, src/game/suppliedECGArt.json, src/game/systems/ECGSystem.ts, src/game/types.ts, src/game/core/CaseEngine.ts/checkpoint, ECG styling; existing ECG browser/unit tests.

Current evidence: suppliedECGLayout.ts:22–24 already lists cotton/alcohol/gel artwork; tray presence does not establish enforced ordering. ECGMobileProcedure.tsx:183–196 draws leader lines; current targets cover V1–V6. Use the existing workbench/input patterns rather than duplicating incompatible drag logic.

Acceptance: cotton -> alcohol -> gel must complete before lead placement, with persistent progress and no silent skip after reload. Wire endpoint identity is clear at desktop/mobile sizes and lines do not hide labels/targets. Align artwork and hit regions together for V1/V2, using the team's approved reference; visual changes do not by themselves establish clinical target approval. Do not fabricate four limb-lead targets or expand validation until missing materials/mapping are supplied. Ready chest/preparation work may ship separately if the held scope is clearly recorded.

### T7 — Supplied assets, leg assessment and measurement disclosure

Owner: Wolf (asset/UI integration), Panda checks placement; shared case/engine files serialized with T1–T3/T6.
Files: public/assets/supplied/reflection-2026-12/ (new optimized derivatives only after implementation is authorized), src/game/presentationAssets.ts, src/game/suppliedPatientPresentation.ts, src/game/components/MedicalToolTray.tsx, PatientHotspotLayer.tsx, PatientMonitor.tsx, src/game/scenes/PatientRoomScene.ts, src/game/cases/verticalSlice.ts and case02.ts where tool-objective definitions require changes; focused manifest/provenance docs.

Keep the five source PNGs intact. Record original name/hash/dimensions/alpha, create correctly fitted runtime images without transparency halos or large empty margins, and test caching/paths in production builds. Existing asset-coverage/provenance checks must be updated consciously.

Acceptance: approved Lab icon is available in the tray and reveals only the case's existing lab findings; finger-pressure art is associated with the intended leg + and existing approved edema finding, not a new invented value. The syringe/bed/stethoscope art is used only where suitable and approved, without redesigning unrelated equipment. Before measuring BP/SpO2, show unknown/not measured; reveal each value only when its own observation completes, preserving that state after reload. Do not hide unrelated monitor channels or expose unmeasured vitals through another panel. Check both case-specific findings and mouse/touch/keyboard operation.

### T8 — Both-case certification and correct results display

Owner: Wolf (course/results). Depends on: T2/T3 final score contract; T4 shared course/session edits must be serialized. Q3 is resolved: earned case passes survive lower replays.
Files: src/course/eligibility.ts, src/types/courseProgress.ts, src/course/StageReport.tsx, src/components/stages/Stage15Results.tsx, src/components/common/CertificateModal.tsx, src/App.tsx and course session/bridge persistence only as needed; affected courseProgress/research tests, certificate/browser journey scripts and README description of completion.

Current evidence: eligibility.ts:16 calls hasCompletedCase, and courseProgress.ts:40 accepts one completed case. Stage15Results.tsx:64–66 uses the single completed case or average of both for display. Average may remain a display statistic, never a certificate eligibility rule.

Acceptance matrix for first attempts/no prior pass: (70,70) qualifies with complete assessments; (90,50), (69,100), one missing case, null/unscored values, fabricated partial results or incomplete required assessments do not qualify. (70,71) qualifies. A valid earned >=70 pass remains achieved after a lower replay, without altering the lower attempt's stored/displayed score. Verify refresh/restore, learner/round isolation and the distinction between latest score and achieved pass. Use valid completed per-case results, not a non-null UI number or rounded-up display. Direct certificate/print access respects the same predicate. Display each case score and unmet requirement clearly; reproduce R22 against current state before changing aggregate score logic. Preserve old round history. No automatic invalidation/regrading of historical certificates without an explicit migration decision.

## Scheduling and verification

Coordinator assessment of score audit (execution wave 2): accept docs/reflection/score-audit-2026-12-22.md as the prerequisite. Keep other mistakes at -3 and hints at -2; fresh runs use explicit reflection accounting. Existing active legacy runs retain their recorded legacy score policy until a fresh run starts; never reconstruct an inspection ledger or regrade old results from aggregate mistakes. Preserve existing stage-replacement practice behavior: compute the composite score from the effective stages with one case-wide inspection cap5 and effective fluid charge0/2, retain actual prior/retry attempt history, and allow a legitimately completed composite case score to earn a pass. A retry is a distinct attempt, not a refund by merely revealing/reconfirming within the same attempt. These choices preserve current practice functionality and prior data rather than adding a new grading weight. Engine ownership must include src/course/stages.ts and the shared game result accounting interface.

Start with T1 question-bank work and asset inventory; T2 engine work is a separate ownership lane. T4 can be planned alongside it with the confirmed confidence/satisfaction scope. T3, T6 and the case/scene changes in T7 share core files and must be queued, not dispatched concurrently to those same files. T8 follows the final score contract. Panda may review independent UI states while Viper prepares fixtures. Only one Hawk/browser owner runs at a time.

Implementation checks: npm run typecheck; npm run test:game; selected existing browser scripts listed per task; npm run build after asset/config/runtime integration. Update the currently literal QA-gate completion assumptions only if actual script output changes; inspect current package.json rather than relying on the pre-pull 32-test snapshot. Use clinical:review:check against a deliberately versioned export after updating only the authorized supplied content; never erase filled review records to get a green check.

Demo: fresh learner -> revised Pre-test Q2 and immediate score -> confirmed grouped confidence page -> Case 1 inspection duplicate/cap and IO wrong-answer feedback -> Case 1 result -> Case 2 ordered diagnosis/care and ECG preparation -> both case scores and certificate eligibility; repeat key states with a low/missing case and incomplete assessment. Save/reload at each newly persistent state. Preserve actual attempted answers and inspect exported research records after a revealed answer.

Evidence: unique ignored tmp/skills/reflection-2026-12-22/<run>/ and screenshots/qa/reflection-2026-12-22/<run>/, after git check-ignore. Report historical and newly executed checks separately. Human iPad Safari, supplied anatomical target acceptance and content-owner review remain explicitly assigned acceptance tasks.

Planning verification: sources/content and paths inspected; application/unit/browser/build checks NOT RUN at the planning stage. Implementation was subsequently authorized and the ready scope completed; see [final verification](../../reflection/verification-2026-12-23.md) for current checks and the held leg/V1/V2/limb-lead scope. The user subsequently authorized committing and pushing the work branch. Deployment and merge to main remain outside scope.
