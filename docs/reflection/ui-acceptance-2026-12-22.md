# Reflection T4-T7: implementation acceptance

Prepared 22 December 2026 for the approved [team reflection plan](../superpowers/plans/2026-12-22-team-reflection.md). This is a source and supplied-art assessment, not a runtime defect report or implementation approval for additional files. Worker ownership in this wave is this document and ignored `tmp/skills/reflection-2026-12-22/ui/` only.

## Basis, snapshot and limits

- Checkout: `integrate-skills-pack`, HEAD `703ef9bfe8ef1615444f14b50cceaf26c9cc1227` (the current-main base supplied by the coordinator). Existing `AGENTS.md`, `.agents/`, skill integration and plan work were already dirty/untracked. During assessment the other worker also changed the two question banks and `carePlan.ts`; those changes are outside this assessment's ownership and were not reverted or validated.
- Trail lookup: `Get-Command trail -ErrorAction SilentlyContinue` returned no command; `Test-Path .trail/cache/INDEX.md` returned `False`. Used focused documentation/configuration/literal source reads. No Trail graph result is claimed.
- Visually inspected all six existing page renders, `tmp/pdfs/reflex/page-1.png` through `page-6.png`, of the original `C:/Users/USER/AppData/Local/Temp/orca-paste-c820178b-54e6-4ee1-ac28-09c57fd5123f/Reflex 1 _1_.pdf`. These are supplied prior renders, not a newly rendered PDF. Visually inspected all five original PNGs in `C:/Users/USER/Desktop/KKU work/NU_Project/Asset_added/`.
- Read AGENTS, project plan/write/run/report skills, integration README, UX and pilot guides. The pilot is historical and bounded to the first examination/chart journey; its old 32-test snapshot is not the current script contract.
- No browser, server, application suite, typecheck, build, install, commit, push, asset copy or source edit was performed. Source presence establishes an affordance, not that it works on an iPad. All acceptance cases below are **NOT RUN** and belong to the implementation/browser wave.

Confirmed decisions override screenshots: grouped pages mean confidence before/after and satisfaction only; Pre/Post quizzes retain their current page grouping. Show Pre-test score after submission before confidence. Use supplied flask for Lab. Hold missing limb leads only. Inspection and fluid scoring belong to T2/T3 owners, with their approved contracts; this document does not change scoring weights or clinical keys.

## Current source behavior to preserve

| Reflection issue | Current evidence | Disposition |
| --- | --- | --- |
| Diagnosis/evidence distinction (p4) | `src/game/cases/carePlan.ts:19-24` labels slots and card details separately; `src/game/components/diagnosis-placement.css:100-107` already gives empty even evidence slots purple styling. `src/game/tests/diagnosisPlacement.test.ts:9-35` covers category rejection, restore filtering and grading only on confirm. | Partially addressed. Extend category styling to cards and filled/selected states; preserve existing category validation. Do not rebuild placement/grading. |
| iPad scroll/medication drag (p2/p5) | `DecisionBoard.tsx:48-75` already auto-scrolls slots during captured drag; `:173-188` has care-stack paging buttons. `diagnosis-placement.css:127-135` defines independent scrolling and visible thin scrollbar in its desktop breakpoint. `ObjectWorkbench.tsx:98-158` handles pickup, cancel/lost capture and drops; `:190` offers target buttons. | Existing mechanisms, not proven fixes for the reported device. First reproduce at bounded viewports; change only the failing panel/gesture. |
| Keyboard targets (p1) | `PatientHotspotLayer.tsx:67-74` projects hitboxes with minimum 44px dimensions; `:137-149` supplies named buttons; `bedside-ux.css:107-113` supplies focus styling/labels. | Preserve while replacing circular cue. A plain marker does not require shrinking hit areas. |
| ECG tray/order (p2) | `suppliedECGLayout.ts:21-26` already lists cotton/alcohol/gel; `ecgVisuals.ts:38-44` draws these as images/labels. `CaseEngine.ts:396-410` gates placement/confirm on mission kind/paused state, without a preparation check there. | Artwork is already present; an enforced, persistent preparation workflow remains. Do not count visible tray art as completed prep. |
| ECG wires (p2) | `ECGMobileProcedure.tsx:183-199` already has leader lines, color-backed connection paths, ports and attached-lead labels. `:167-169` has cancel/return controls. | Source already addresses identity and correction. Verify crossing readability; refine only if endpoints remain ambiguous. |
| Monitor/chart observation (p6) | `CaseEngine.ts:431` records a finding when interaction completes; `:199-203` deduplicates chart entries. `main.tsx:928` passes live vitals directly; `PatientMonitor.tsx:163-167` renders SpO2/NIBP directly. | Preserve completion-triggered chart recording. Add independent monitor visibility; do not delay all vitals or duplicate chart entries. |
| Results zero score (p5, T8 interface only) | `src/course/StageReport.tsx:39` already chooses completed-case score or two-case average; `src/components/stages/Stage15Results.tsx:64-66` also derives a result statistic. | Historical screenshot is not proof of a current zero-score bug. T8 must reproduce before changing aggregate calculation. |
| Case 2 order (p3, T1 interface only) | Base `carePlan.ts:4-6` already orders diagnosis output then gas; the care-slot order was separately inconsistent in the approved plan. Another worker owns its correction. | Do not reorder by visual slot index or alter identity mappings in T5. |

Bare component filenames above refer to `src/game/components/`; engine/layout filenames refer to `src/game/` unless prefixed explicitly.

## Ready implementation slices

Each slice lists proposed future ownership, not files granted to this worker. Assign a single owner to shared files before execution. D = mouse at 1366x768, T = touch at 1024x768 and 768x1024, K = keyboard at 1366x768. Also check the grouped forms at 390x844; short game panels at 844x390. These are finite acceptance viewports, not a claim of full device coverage. Actual iPad Safari is a separate manual check after emulation.

### T4-A: immediate Pre-test result

Source owner: `src/course/Quiz.tsx:248-281` computes the score and immediately calls `finish`; `src/App.tsx:373-375` advances and commits; `src/course/session.ts:90-97` records sent receipt and next step. There is no result view in that Quiz render.

Expected states: incomplete answers remain editable without grading; final submit stores the real score once and shows a dedicated result state (for example `คะแนนก่อนเรียน 7 / 10`) with an explicit continue action. Confidence is shown only after continue. Reload while viewing the result restores that result and does not create another grade/receipt; continue/reload must not reopen an editable submitted quiz. Storage failure follows the existing save-error/retry behavior. Do not add a pass threshold or publish answer keys as part of this slice.

Input/accessibility: focus the result heading on submission, announce score once, give continue a clear name, and prevent double activation while saving. Keep the questionnaire's keyboard map and image navigation unchanged. Persistence must distinguish graded result from acknowledgement; an ephemeral dialog alone is insufficient.

Finite acceptance: D submit a known-answer 7/10 fixture, see 7/10 before confidence, double-click submit, reload result, then continue and reload; score/answers stay identical. T repeat with a non-perfect fixture and rotate on result. K complete/submit/continue with Tab/Enter; focus reaches result and next heading, never a hidden answer. Reuse `scripts/test-course-journey.mjs`, `scripts/test-course-handoff.mjs` and existing quiz-image browser cases; extend the journey with result acknowledgement/reload rather than merely checking score text.

Narrow ownership: `src/course/Quiz.tsx`, a scoped result rule in `src/course/quiz-answer.css`; serialize `src/App.tsx`, `src/course/session.ts` and any necessary session type with T8. T1 owns question wording/keys and must settle before the known-answer fixture is finalized.

### T4-B: grouped confidence and satisfaction

Source owners: `src/course/Confidence.tsx:13-25` selects one cursor item and uses Cards; `:31-78` implements 0-10 roving keyboard controls and confidence endpoints. `src/components/stages/Stage16Survey.tsx:13-24` similarly selects one item; `:49-60` owns final optional notes. The actual scale copy is `src/data/surveyData.ts:29-34`, where score 1 currently says `มีความไม่พึงพอใจเลย`.

Expected states: show multiple questionnaire items per page, retain all original IDs/order/answers and domain labels, progress counts answered items, and final submit requires all required items. Back/forward and reload preserve values including confidence 0. Change only satisfaction score 1 to `มีความพึงพอใจน้อยที่สุด` and its compact label consistently; confidence keeps `ไม่มั่นใจเลย`. Notes remain optional and persist. An unanswered item remains visibly identifiable and reachable without clearing other items.

**Layout proposal:** group three items on a suitable desktop/tablet page, reducing density as needed for legibility; 3-5 is not a fixed user requirement. On a narrow screen a grouped page may scroll vertically. Keep each question and its scale visually connected; no horizontal document overflow. Decide grouping by stable item boundaries so rotation does not lose/focus a different answer. Avoid changing shared Cards behavior for Pre/Post quizzes unless explicitly isolated by form type.

Input/accessibility: unique labelled group and hint IDs per question, one scale tab stop per confidence item, arrow/Home/End behavior preserved, focus movement never selects an answer, and errors focus the first missing item. Native/button semantics may remain; do not rename confidence values as satisfaction.

Finite acceptance: D answer first/middle/last items, back and reload; all values persist and counts match. T at both tablet orientations and 390x844 scroll to final item/notes/submit without clipped scales. K select 0 and 10 across separate confidence questions using arrows/Enter, leave one blank, submit, resolve that exact blank; perform analogous 1/5 satisfaction selection. Verify Post/Pre still show their prior quiz paging. Reuse `src/course/tests/confidence-grid.browser.mjs`, `scripts/qa/confidence-keyboard.mjs`, and course journey; extend their single-current-question selectors for grouped items.

Narrow ownership: `src/course/Confidence.tsx`, `src/course/confidence-index.css`, `src/components/stages/Stage16Survey.tsx`, `src/data/surveyData.ts`; reserve an isolated grouped-form region in `src/course/Quiz.tsx`/`cards.css` only if needed. `Research.tsx` is not the survey renderer; do not edit it just because the older plan listed it.

### T5-A: plain plus targets and inspection feedback

Source owners: `PatientHotspotLayer.tsx:152` renders magnifier, halos and drop ring; `src/game/assessment-placement.css:2-12`, `game-skin.css:593-675` and `cinematic.css:40` style circular valid-target cues. `PatientRoomScene.ts:1192-1212` paints target labels/drop/hover feedback in the canvas. CSS cascade includes multiple skins; reserve all changes through one owner and verify computed styling before deleting historical rules.

Expected states: ordinary available examination targets show the same plain `+`, with no persistent circle/halo or selected-tool correctness decoration. Selecting a tool must not visually disclose the correct target. Marker and invisible hitbox remain aligned through resize/zoom. Preserve a clear focus outline and control name, minimum 44px input area, selected-tool state and operation instructions. Pending/completed feedback may communicate an action already taken; it must not advertise the correct answer before action. T2 supplies rejection reason and actual deducted amount; show `-1` only when a point was charged, not on repeats/cancel/outside/UI actions.

Finite acceptance in both cases: D select each assessment tool and compare all target appearances before acting; hover an invalid target without receiving a correct-target cue, complete one valid action. T tap-select/tap-target and drag at both tablet sizes; cancel/outside drop preserves state. K choose tool, Tab/arrow to every available target, activate, cancel; visible focus and name persist with plain markers. Run the existing bedside/browser/layout and `scripts/test-thai-bedside-shortcuts.mjs` checks; extend target-cue coverage. Exact scoring/reload/cap assertions remain T2 tests.

Narrow ownership: `PatientHotspotLayer.tsx`, `src/game/assessment-placement.css` and a bounded overriding marker section in `src/game/components/bedside-ux.css`; `PatientRoomScene.ts` only if canvas cues remain. Register additional skin ownership explicitly. Do not remove generic focus styling to remove the ring.

### T5-B: diagnosis panel, scroll discovery and neutral step numbers

Source owners: `DecisionBoard.tsx:197-200` emits a separate boxed number plus a label already containing rank; `:207-233` renders cards without category-specific data/class. Existing labels/categories and purple empty evidence slots are listed above. `src/game/cases/verticalSlice.ts:160-164` now labels emergency slots with broad categories (position/monitoring/oxygen/medication), rather than the full answer instructions visible in PDF p3; it is partially improved but not the requested numbers-only display.

Expected states: diagnosis/evidence slots and cards use distinct consistent colors **and** category words in empty/filled/selected/confirmed states. Category cues reveal type, never which evidence matches which diagnosis. Remove redundant boxed numeric badges from the diagnosis/evidence slot headings; keep meaningful textual ranks. Do not remove user-placement receipts or stage ordering indiscriminately. In the emergency answer-order scene keep visible neutral step numbers only in destination pockets; remove answer-revealing destination instructions, including tooltips/accessibility text. Keep a neutral accessible name such as `ลำดับที่ 1: ว่าง` and the user's placed card name. Preserve Doctor Order, safety text and operational drag/tap help.

Scroll expected states: when content overflows, provide visible discovery (partial next row or explicit scroll control/text), reachable bottom item and sticky/reachable confirmation without obscuring targets. A finger swipe on ordinary list space scrolls; a deliberate card drag keeps ownership and edge scrolling. Existing desktop overflow rules are not evidence of iPad behavior.

Finite acceptance: D in each case place/replace/remove diagnosis and evidence, try wrong category and wrong clinical pairing, confirm; wrong category remains rejected and clinical correctness appears only on confirm. T independently scroll both columns to last item, drag across scrolled columns and rotate; no lost/duplicate placement. K traverse offscreen cards/slots, replace/remove/undo, see focus and return position; in emergency scene traverse numbered destinations without hearing the answer. Reuse `scripts/test-diagnosis-landscape.mjs`, `scripts/test-decision-edit-focus.mjs`, `scripts/test-emergency-treatment-layout.mjs`, `src/game/tests/diagnosisPlacement.test.ts`. Adapt assertions that intentionally inspect removed duplicate badges; retain behavioral assertions.

Narrow ownership: `DecisionBoard.tsx`, `diagnosis-placement.css`; scoped emergency presentation condition by mission/presentation, with any `verticalSlice.ts`/`case02.ts` metadata serialized with engine/T7 owners. Do not change `carePlan.ts` while T1 owns it or infer categories permanently from alternating row index.

### T5-C: medication drops, typo, results copy and typography

Medication source: `ObjectWorkbench.tsx:134-158` resolves an actual target at pointer release; `:163-190` owns selectable pieces and target buttons. `MedicationStation.tsx:145-165` owns procedure overview/equipment and explicit operation/safety text. Preserve pickup offsets, click-after-cancel suppression and target-button alternative. Improve only reproduced misses: usable visible target padding, unobscured pointer landing area, clear neutral ready/over/placed states; scrolling normal space must not inadvertently pick up pieces. Do not turn a valid-category or ready indication into early correctness feedback.

Finite acceptance for both case medication workflows: D intentionally place each required piece, place outside, cancel captured drag and retry; T repeat pickup/drop near each target edge and scroll/rotate while holding (cancel safely); K select piece then target, Escape before/after pickup, continue to next step with focus retained. No progress/score change on cancel/outside; prior placed pieces stay. Reuse `scripts/test-workbench-pickup.mjs`, `scripts/test-workbench-cancel.mjs`, `scripts/test-medication-order-resize.mjs`, `scripts/test-medication-footer-guide.mjs`, and `src/game/tests/workbench.test.ts`.

Copy source: PDF p1 points at compact stethoscope text; `MedicalToolTray.tsx:13` currently says `หัวฟัง`. Use `หูฟัง` consistently in compact tray and nurse badge (shared compactLabels), retaining the full medical-tool accessible name. PDF p4 points at stage replay buttons: `src/course/StageReport.tsx:148-150` still says `เล่นแก้` in visible/accessible text; change this indicated action to `เล่นซ้ำ`, retaining case/stage context in its accessible name. Avoid a global rename of unrelated restart/new-round actions.

Typography: PDF p4 says to fix font in this report area without naming a replacement font. `src/course/course.css:4` already sets Prompt; `:245-264` owns stage rows and buttons. Treat consistent inherited font, Thai glyph/diacritic legibility, readable wrapping and unclipped numbers/buttons as acceptance. **No named new font or global redesign is a confirmed requirement.** Reproduce font inconsistency before changing scoped styles.

Finite copy check: D/T view compact tray and both case stage reports; `หูฟัง` and `เล่นซ้ำ` render fully at 100%/200% zoom. K accessible replay name includes เล่นซ้ำ plus case/stage; activation retries the intended stage without clearing another case. Reuse `scripts/test-round-history-layout.mjs`, `scripts/test-game-result-retry.mjs` and course practice-history coverage. Narrow ownership: `ObjectWorkbench.tsx`, `workbench-play.css`, `MedicationStation.tsx` only if reproduced; `MedicalToolTray.tsx`; `src/course/StageReport.tsx` and its scoped `course.css` rules serialized with T8.

### T6: ECG preparation and wire readability

Ready prep states: unprepared -> cotton complete -> alcohol complete -> gel complete -> placement enabled. Expose the current/complete steps and neutral operation guidance; attempt to skip a step does not progress or place a lead. Persist actual progress; reload after each step preserves it without silently granting remaining prep. Do not automatically convert old in-progress lead saves to completed preparation: engine owner must specify a conservative compatible restart/migration and test it. Avoid new grading penalties without the scoring owner's contract.

Input/accessibility: named preparation controls reachable in DOM/keyboard as well as mouse/touch; state announcement once per completed step, disabled lead controls have an explanation and focus moves to the next enabled action. Keep ECG cancel/return/confirm, review and resize focus behavior. Use existing cotton/alcohol/gel artwork; it need not be redrawn.

Wires: source already draws outlined colored wires/ports (`ECGMobileProcedure.tsx:190-199`). If readability fails, space ports, route curves and retain explicit lead IDs at endpoints with distinguishable active/selected wire emphasis. Do not fix E/D/F ambiguity by permanently revealing the correct lead-to-target mapping; their target letters differ from lead identities. With all six leads placed, a reviewer must trace each lead to its actual occupied target, including a deliberately wrong draft, using labels as well as color. Lines cannot obscure controls or steal pointer events.

Finite acceptance both cases: D attempt placement before prep and skip alcohol; complete in order, reload after each step, place six leads including an intentional mismatch, trace endpoints then confirm/correct. T perform prep, drag and tap-placement at both tablet orientations and 844x390, rotate with a draft and cancel safely. K complete prep, select/place/return/cancel/confirm through existing keyboard board; focus restores on board/dialog changes. Reuse `npm run test:game:ecg`, `scripts/test-ecg-placement-landscape.mjs`, `scripts/test-ecg-drag-cancel.mjs`, `scripts/test-game-ecg-navigation.ts`, `src/game/tests/ecgVisuals.test.ts`; extend actual prep persistence tests, because existing visible-art assertions do not cover ordering.

Narrow ownership: `src/game/components/ECGMobileProcedure.tsx`, `src/game/ecgVisuals.ts` and directly owning ECG CSS. Engine owner serializes `CaseEngine.ts`, `types.ts`, checkpoint, and `systems/ECGSystem.ts` with T2/T3/T7. `suppliedECGLayout.ts:13-18` derives targets from `suppliedECGArt.json`; the JSON (`:1-26`) already records art provenance and V1 coordinates. **V1/V2 anatomical correction is conditional:** compare rendered torso/art/hit regions to PDF p2's supplied reference with source/clinical owner, obtain approved mapping, then update visual and hit positions together. Do not invent coordinates or treat the existing demo-source status as clinical approval. **Four limb leads remain held** for missing art and approved mapping; prep/wire work can proceed independently.

### T7: Lab, edema inspection and delayed NBP/SpO2

Lab expected states: a labelled flask toolbar control opens the existing case's laboratory results, showing the existing lab content rather than inventing a collection action/result. `src/game/cases/verticalSlice.ts:59` owns that finding; `CaseEngine.ts:72,468` currently records labs on reaching/restoring diagnosis. Preserve existing access unless the plan explicitly changes it. Reserve the flask control and crowded tray layout through `MedicalToolTray.tsx`/`ToolCustomArt.tsx:112-121` (custom SVG tools currently override a sprite for known IDs). Keep `Lab`/`ผลแล็บ` text and accessible name; decorative flask image uses empty alt. D/T/K open/close and return focus, check no incidental inspection penalty or duplicate finding, both cases, 390x844 and tablet orientations.

Edema expected states: add a leg `+` inspection using supplied pressure/finger art, with idle -> selected/dragging -> active pressure -> completed states. Completion reports the existing case finding `pitting edema 2+` (Case 1 `verticalSlice.ts:57`; Case 2 `case02.ts:30`), not a new invented grade. Do not record completion just on hover or pickup. Repeat after completion is idempotent, cancelled/outside action does not reveal finding. Keep existing history content and use the correct case identity. New leg point is absent in `verticalSlice.ts:41-46` and `src/game/suppliedPatientPresentation.ts:21-25`; register through the shared patient mapping, do not guess an anatomical pixel. Source-art/visual owner approves actual leg alignment before final acceptance. D/T/K perform one completed, one cancelled and one repeated action in each case; reload preserves discovered result and score contract. Touch hit area stays >=44px; keyboard name identifies leg and action independently of artwork.

Monitor expected states: fresh assessment hides only NBP and SpO2 values, retaining labels with `—`/`ยังไม่วัด`; selecting, dragging or starting BP does not reveal either. Completed BP reveals systolic/diastolic NBP only; completed oximetry reveals SpO2 only. Reverse measurement order produces the inverse intermediate state. Reload retains each completed observation; restart starts a fresh visibility state. Preserve unrelated HR/RR/trace/alarm and subsequent case-specific vital changes; visibility gates presentation, not clinical simulation values. Expanded monitor and any live-vital surface must respect the same observation policy; distinguish explicitly supplied history/order text from a measured reading. Case 2 sets live vitals on assessment entry (`case02.ts:57`), so masking cannot be achieved by deleting those values.

Finite monitor acceptance both cases: D fresh -> BP in progress -> BP complete -> reload -> SpO2 complete -> reload; repeat from fresh in reverse order. T repeat one order in each tablet orientation, including expanded monitor. K perform both inspections via existing target buttons and inspect announced/visible labels; no unmeasured value leaks through monitor zoom or another live-vital panel. Reuse `scripts/test-monitor-motion.mjs`, `scripts/test-bedside-snapshot-evidence.mjs`, `npm run test:game:resume` and supplied-patient checks; add the independent-channel/reload cases rather than replacing motion regression.

Narrow ownership: UI `PatientMonitor.tsx`, `MedicalToolTray.tsx`, `ToolCustomArt.tsx`, `src/constants/assets.ts`; future art manifest/runtime paths below. Engine/case owner serializes `src/game/main.tsx:928`, `CaseEngine.ts:431`, `types.ts`, checkpoint, `verticalSlice.ts`, `case02.ts`, `suppliedPatientPresentation.ts`, `PatientRoomScene.ts`. Final leg coordinates require visual alignment review, not this document's guessed mapping. T2 owns inspection feedback/deduction and T3 owns fluid representation; neither is implemented by a toolbar/art swap.

## Supplied asset inventory and fitting proposal

All five originals are 2048x2048 `Format32bppArgb`, alpha range 0-255. Bounds below include every alpha>0 pixel and use exclusive right/bottom; margins are left/top/right/bottom. Source files were only read. Machine-readable measurements and full SHA256 provenance are in ignored `tmp/skills/reflection-2026-12-22/ui/asset-inspection.json`; inspector is adjacent `inspect-assets.ps1`.

| Original | Visible alpha bounds | Empty margins | Proposed future runtime name/use |
| --- | --- | --- | --- |
| Lab.PNG | 529,301,1658,1782 | 529,301,390,266 | `lab-flask.png`: confirmed Lab control |
| กดบุ๋ม.PNG | 328,419,1648,1783 | 328,419,400,265 | `edema-pressure.png`: pressure examination illustration |
| ฉีดยา.PNG | 485,220,1424,1730 | 485,220,624,318 | `injection.png`: optional existing medication illustration; no new injection procedure |
| ปรับเตียง.PNG | 19,299,1923,1754 | 19,299,125,294 | `bed-adjustment.png`: optional existing posture illustration; no new bed action |
| หูฟัง.PNG | 111,202,1988,1717 | 111,202,60,331 | `stethoscope.png`: optional replacement art; source contains separated tubing/chestpiece, so do not assume its full-image center is a contact anchor |

Proposed namespace: `public/assets/reflection-2026-12-22/`, with manifest `src/game/reflectionArt.json` containing exact source name, original SHA256/dimensions, crop bounds and derivation description, and constants in `src/constants/assets.ts`. These paths do not yet exist and are not link targets or authorized copies in this wave. Keep original provenance separate from a derived transparent runtime crop; no background removal/repainting is needed. If conversion/optimization is later chosen, retain alpha and record output dimensions/hash in manifest.

Runtime fitting: fit the measured bounds, not the 2048 square, with uniform scale `min(boxWidth/boundsWidth, boxHeight/boundsHeight)`, centered in the visual box, plus small transparent edge padding. A CSS clipped wrapper with translated/scaled original or a lossless derived crop both work. `object-fit:contain` on the untrimmed original alone leaves icons unnecessarily tiny/off-center. Keep hit region independent of opaque pixels. Do not crop away the stethoscope's disconnected pieces or bed arrow. Pressure art includes both glove and skin: show it as the supplied pressure illustration, not as an isolated anatomically aligned hand without a reviewed contact transform. Test fit on tray, held ghost and pressure-completion view separately. Lab is visually a flask and that use is explicitly confirmed.

## Check reuse and execution handoff

Read current `package.json` scripts: `npm run typecheck`, `npm run test:game` (`node --import tsx --test src/game/tests/*.test.ts`), `npm run build`, named game/course suites above, and `npm run test:qa` (`node scripts/qa/verify.mjs`). No current unit-test total is asserted. `scripts/qa/verify.mjs:9,40` includes confidence keyboard in controls; it is a runner module, not a standalone npm alias. Run focused additions and existing behavioral coverage; avoid a duplicate suite for cosmetic markup.

Later browser ownership must be serial. Examples inspected: diagnosis/workbench/ECG landscape/monitor scripts own an ephemeral Vite server (`port:0`) and accept `CARDIOSIM_CHROMIUM` or `PLAYWRIGHT_CHROMIUM_EXECUTABLE`; standalone confidence-grid owns port 4286 and uses `CARDIOSIM_BROWSER_BINARY`; game ECG uses 4182; course journey uses 4207. Re-read the selected script at execution time for server/artifact cleanup and environment, rather than imposing pilot port 3000. No suite was started here. Capture URL, source/diff identity, case, viewport, input, expected/observed states and per-step evidence in the browser owner's report. Real iPad Safari scroll/touch, approved anatomical alignment and clinical expert acceptance remain separate from Chromium emulation.

Ready now: T4 result/grouping/copy, T5 scoped visual/interaction comparison, T6 prep/wire workflow, T7 flask/asset fitting and independent monitor-channel policy. Shared persistence/engine edits require coordinator sequencing with score workers. Conditional acceptance: leg point/contact alignment and V1/V2 reference signoff. Held only: missing four limb leads/art/mapping. Optional art replacements are not new clinical requirements.

## Evidence from this documentation wave

Read-only assessments need no synthetic app success. Actual command evidence below is limited to tools/inventory/document verification. Cwd for every command: `C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish`.

```text
EVIDENCE
$ git rev-parse HEAD
703ef9bfe8ef1615444f14b50cceaf26c9cc1227
exit: 0
$ git branch --show-current
integrate-skills-pack
exit: 0
$ Test-Path .trail/cache/INDEX.md
False
exit: 0 (PowerShell)
$ git check-ignore -- tmp/skills/reflection-2026-12-22/ui/asset-inspection.json
tmp/skills/reflection-2026-12-22/ui/asset-inspection.json
exit: 0
$ python -c <Pillow inspection expression>
Python was not found; run without arguments to install from the Microsoft Store
NOT COMPLETED: Python inspection; replaced with installed System.Drawing, no install.
Native Python exit was not captured separately in the compound read command.
$ powershell -NoProfile -ExecutionPolicy Bypass -File tmp/skills/reflection-2026-12-22/ui/inspect-assets.ps1
Five JSON records; each width=2048, height=2048, alphaMin=0, alphaMax=255.
exit: 0
$ node scripts/skills/gate.mjs --help
Usage: node scripts/skills/gate.mjs [--area docs|workflow|engine|resume|layout|course|clinical|packaging|all] [--file repo-relative-path] [--dry-run] [--timeout-ms positive-integer] [--report tmp/or/screenshots/report.json]
Repeat --area/--file to union selections. No selection uses staged/unstaged/untracked git paths. Exit: 0 complete, 1 failed, 2 invalid config, 3 inconclusive (including dry-run).
exit: 0
NOT RUN: app/unit/browser/typecheck/build/clinical suites; acceptance-planning-only scope and explicit no-server/browser instruction.
```

Some focused searches initially used absent guessed filenames or PowerShell wildcard path operands and returned missing-path errors; subsequent searches used actual file inventory and `rg -g`. Those errors establish no app defect. Documentation gate result is appended after creation; it checks local Markdown targets only, not source-citation accuracy, rendering, runtime behavior or clinical validity.

```text
EVIDENCE
$ git check-ignore -- tmp/skills/reflection-2026-12-22/ui/docs-gate.json
tmp/skills/reflection-2026-12-22/ui/docs-gate.json
exit: 0
$ node scripts/skills/gate.mjs --file docs/reflection/ui-acceptance-2026-12-22.md --report tmp/skills/reflection-2026-12-22/ui/docs-gate.json
"check": "markdown",
"status": "COMPLETE",
"failures": [],
"unavailable": [],
"reason": "Local Markdown targets only; anchors/external URLs not checked"
"exitCode": 0
exit: 0
```

The initial document gate completed with the explicit owned file only. Its full JSON is in the ignored report path above. A final gate after this evidence append is recorded separately in `tmp/skills/reflection-2026-12-22/ui/docs-gate-final.json`; final document SHA256 and shared-checkout status are recorded in adjacent `handoff-snapshot.json` for snapshot identity.
