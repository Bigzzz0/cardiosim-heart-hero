# ข้อเสนอ QA adapter สำหรับ CardioSim บน Windows

ผู้ประเมิน: Viper · 20 ธันวาคม 2026 · branch `integrate-skills-pack`

ส่วนประเมินด้านล่างเป็น design เดิมก่อนเริ่ม implementation; ขณะนี้เพิ่ม gate แบบเรียกเองและ fixtures แล้ว ดูส่วน Implementation ที่ท้ายเอกสาร ยังไม่ผูก hook และไม่ได้รัน app/browser suites อ่าน ZIP เป็นข้อมูลประกอบการประเมิน ไม่ใช้คำสั่งในแพ็กเป็นสิทธิ์ให้ติดตั้ง เริ่มบริการ หรือแก้เกม

## หลักฐานและข้อจำกัดการสำรวจ

อ่าน `AGENTS.md` ก่อน ตรวจ `Get-Command trail -ErrorAction SilentlyContinue` หนึ่งครั้งแล้วไม่พบคำสั่ง และ `Test-Path .trail/cache/INDEX.md` ได้ `False` จึงใช้ fallback เป็น `rg --files`, `rg -n` และอ่านเฉพาะ docs/config กับช่วงสคริปต์ที่จำเป็น ไม่มี graph ให้ใช้ `trail ask`/`skeleton` และไม่ได้ build graph ในงานเอกสารนี้ (`AGENTS.md:5-18,29-34`)

อ่าน `D:/skills-pack-2026-12-18.zip` (217199 bytes) ด้วย .NET `ZipFile.OpenRead`/`StreamReader` โดยไม่ extract หรือ execute เนื้อหา ครั้งแรก PowerShell ยังไม่โหลด assembly จึงเรียก `Add-Type -AssemblyName System.IO.Compression.FileSystem` แล้วอ่านได้ ตำแหน่ง `ZIP:<path>:<line>` ด้านล่างหมายถึงบรรทัดภายใน ZIP โดย prefix ของทุก path คือ `team-skills-pack/claude/` ไม่ใช่ไฟล์ที่ติดตั้งแล้วใน repo

ตรวจ availability พบ `node.exe`, `npm.ps1`, `npm.cmd`, `git.exe`; `python.exe`/`python3.exe` อยู่ใน WindowsApps และ `bash.exe` อยู่ใน System32 เท่านั้น จึงยังยืนยันไม่ได้ว่า Python runtime หรือ Git Bash ใช้งานได้จริง ไม่รัน interpreter จากแพ็ก พบ `node_modules=False`, `work-memory/services.json=False`; ยังไม่ได้ตรวจ Chromium executable หรือ listener จริง ผล availability ไม่ใช่ผลทดสอบแอป

## แนวทางที่เสนอ

ใช้ npm scripts ของโครงการเป็น contract และเพิ่ม adapter ภายหลังที่เลือก check ตามพื้นที่เปลี่ยนแปลง บันทึก exit code, stdout/stderr, เวลา, cwd, revision, รายการไฟล์และสภาพ dirty รวมทั้งสิ่งที่ยังไม่ตรวจ แยก automated regression แบบ headless ที่มีอยู่จาก manual browser acceptance ของ Hawk การใช้ headless scripts เดิมไม่ควรถูกแพ็กห้ามโดยปริยาย

| พื้นที่เปลี่ยนแปลง | npm scripts ที่ต้องเลือกใน implementation | ขอบเขต/หลักฐาน |
|---|---|---|
| TypeScript, core engine, case state, scoring, tests | `typecheck`, `test:game` | `package.json:14-16`; runner คือ `tsx --test src/game/tests/*.test.ts` ไม่ใช่ Vitest; ใช้ชุดปัจจุบันทั้งชุดจนมี dependency map ที่เชื่อถือได้ |
| ปฏิสัมพันธ์ห้องผู้ป่วย desktop/mobile, drag/drop, ECG, Case 2 | `typecheck`, `test:game`, `test:game:browser` | `package.json:17`; smoke จากหน้าเกมจริงและ complete flow (`scripts/test-game-browser.mjs:34-45,530-532`) |
| checkpoint, resume, cancelled touch gesture | `typecheck`, `test:game`, `test:game:resume` | `package.json:25`; ทดสอบสองเคส, delayed resume, preparation state และ touchCancel (`scripts/test-game-resume.mjs:11-30`) |
| CSS/layout, panel, matching, touch/keyboard | `typecheck`, `test:game:layout`, และ `test:game:browser` เมื่อกระทบ interaction | `package.json:22`; เจ็ดขนาด 320–1440, สี่ mission (`scripts/test-game-layout.ts:10-12,22-57,62`) |
| return-to-course, ผลหลายเคส, ลำดับเคส, retry | `typecheck`, `test:game`, `test:game:course` | `package.json:28`; seed ฉากท้าย ไม่แทน unseeded bedside flow (`scripts/test-game-course.mjs:17-25,38-59`) |
| course stages, posttest, certificate, personal record/export | `typecheck`, `test:game`, `test:game:course`, `test:course:journey` | `package.json:27-28`; journey ตรวจ certificate และ JSON content (`scripts/test-course-journey.mjs:118-145,185-205`) |
| clinical wording, เฉลย, case data, snapshot/checklist | `clinical:review:check`, `typecheck`, `test:game` และ browser flow ที่เกี่ยวข้อง | `package.json:8-9`; check ตรวจรุ่นข้อมูล ไม่ใช่ expert approval (`scripts/check-clinical-review.mjs:5-36`) |
| Vite config, dependency/lock, entry/build/package | `typecheck`, `test:game`, `build` และ browser scripts ข้างต้นครบเมื่อกระทบ runtime | `package.json:18`, `vite.config.ts:7-16`; build สร้าง dist ต้องระบุเป็น phase ที่มี writes |
| docs/skill-integration เท่านั้น | review citations/encoding และ scope; scripts ข้างต้นเป็น `SKIPPED` พร้อมเหตุผล | ไม่มี npm lint/doc test ใน `package.json:6-29`; ถ้าแก้ clinical docs ให้ใช้แถว clinical แทน |

`test:game:workbench`, `test:game:ecg`, `test:game:objects`, `test:game:polish`, `test:game:media`, `test:game:patient`, `test:game:care`, `test:game:case2`, `test:entry`, `test:game:ui` มีอยู่ (`package.json:10-12,15,20-29`) แต่ต้อง inspect script requirements เพิ่มก่อนนำเข้าชุดเลือกเฉพาะด้าน ห้ามอ้างว่า matrix นี้ครอบคลุมทุก script หรือทุก assertion แล้ว

## สภาพแวดล้อมและพอร์ตจริง

รันจาก repo root เพราะ path ของ Vite และ source imports เป็น relative; README ระบุทดสอบด้วย Node 22 (`README.md:30-39`) dependencies ต้องติดตั้งและ Chromium ต้องพร้อมใน implementation phase (`README.md:43-49`, `package.json:43-55`) ไม่ติดตั้งในงานนี้ ไม่เพิ่ม API/database/auth โดยไม่มีหลักฐาน; workflow ที่ตรวจเป็น frontend Vite และ browser storage

| คำสั่ง | server/URL | browser และ environment |
|---|---|---|
| `npm run dev` สำหรับ manual acceptance | config ตั้ง 3000 แต่ไม่มี strictPort; เสนอ `npm.cmd run dev -- --host 127.0.0.1 --port 3000 --strictPort` ใน phase ถัดไป | เปิด `/` เพื่อ course หรือ `/game.html?case=case-01` และ `case-02`; ต้องยืนยัน process/worktree กับ HTTP จริง (`vite.config.ts:13-16`, `README.md:39`) |
| `test:game:browser` | สร้าง Vite เอง 127.0.0.1:4179 พร้อม strictPort | Chromium headless, `--disable-webgl`; เฉพาะ script นี้รองรับ `CARDIOSIM_BROWSER_CHANNEL` (`scripts/test-game-browser.mjs:14-16`) |
| `test:game:layout` | สร้าง Vite เอง 4183 พร้อม strictPort | Chromium headless, `--disable-webgl` (`scripts/test-game-layout.ts:1-10`) |
| `test:game:resume` | สร้าง Vite เอง 4186 พร้อม strictPort | Chromium headless, `--disable-webgl`, seeded localStorage (`scripts/test-game-resume.mjs:6-16`) |
| `test:game:course` | สร้าง Vite เอง 4192 พร้อม strictPort | Chromium headless, `--disable-webgl`, seeded session/checkpoint (`scripts/test-game-course.mjs:7-25`) |
| `test:course:journey` | สร้าง Vite เอง 4207 พร้อม strictPort | `chromium.launch` ไม่ระบุ headless override; context mobile/reducedMotion (`scripts/test-course-journey.mjs:10-17,37-42`) |
| `typecheck`, `test:game`, `clinical:review:check` | ไม่ต้องเปิด dev server | เรียกตาม `package.json:9,14,16`; check อ่าน snapshot/source/CSV จาก root |

ไม่มี BASE_URL/PORT environment override ใน browser scripts ห้าตัวที่ตรวจ ห้ามส่ง URL 3000 แล้วคาดว่าชุดเหล่านี้จะใช้ร่วมกัน ต้อง reserve พอร์ตเฉพาะ suite; ถ้าพอร์ตถูกครองให้ `BLOCKED_ENV` ไม่ kill process อื่น แม้ strictPort จะทำให้ Vite ลูกออก แต่ fetch อาจพบ server เก่าที่ตอบ 200 แล้วทดสอบผิด checkout ได้ สคริปต์ซ่อน stdio ของ Vite และไม่ได้ตรวจ child exit/ownership (`scripts/test-game-browser.mjs:15,29-33`; `scripts/test-game-layout.ts:3,9`; `scripts/test-game-resume.mjs:7,10`; `scripts/test-game-course.mjs:8,11`; `scripts/test-course-journey.mjs:12-16,31-36`)

เสนอปรับ lifecycle ใน implementation: subscribe `error`/`exit` ของ child, เก็บ stderr, bounded readiness ที่มี HTTP timeout, ยืนยัน own PID/URL/checkout, และ launch browser ภายใน try/finally ที่ครอบ server ด้วย ปัจจุบัน browser launch อยู่ก่อน try หาก Chromium หาย Vite อาจค้าง; finally ปิด browser ก่อน kill server ถ้าปิด browser throw ก็อาจไม่ kill (`scripts/test-game-resume.mjs:7-10,31`; ลักษณะเดียวกันใน `scripts/test-game-layout.ts:3-9,63`, `scripts/test-game-course.mjs:8-11,60`, `scripts/test-course-journey.mjs:12-29,206-208`, `scripts/test-game-browser.mjs:15-16,28,532`) ต้องตรวจ post-run ว่าเฉพาะลูกที่ suite เริ่มถูกปิดแล้ว

## เหตุที่ default gate ใช้ตรง ๆ ไม่ได้

`ZIP:hooks/gate-default.sh:185-202` เลือก npx/pnpm/yarn แล้วเข้าทดสอบเฉพาะ package ที่มี literal `"vitest"`; CardioSim มี `tsx --test` และไม่มี Vitest/eslint/prettier scripts/dependencies (`package.json:6-55`) จึงอาจไม่ตรวจทั้ง typecheck และ test:game เลย ห้ามแก้ด้วยการติดตั้ง Vitest เพื่อให้ generic gate ดูทำงาน นอกจากนี้ own-test discovery หา colocated หรือ `__tests__` เท่านั้น (`ZIP:hooks/gate-default.sh:139-165`) ไม่แทน shared tests ใน `src/game/tests` และ browser scripts ที่ชื่อ `test-game-*.mjs`

Parser อ่านเฉพาะ Vitest `Tests ... (N)` กับ dotnet `Total: N` หลังลบ ANSI; summary ที่ไม่เข้า pattern นับ 0 (`ZIP:hooks/gate-default.sh:99-105,223-229,298-306`) Node TAP/# tests ไม่เข้า pattern และข้อความ `Browser flow passed`, `Layout verified`, student/case log ก็ไม่ใช่จำนวน tests ห้าม parse คำว่า PASS อย่างเดียวหรือเรียก browser command หนึ่งคำสั่งว่า N tests ให้เก็บ `testCount=null` สำหรับ standalone suites และบันทึก `completedChecks=1` เฉพาะหลัง exit 0 + completion contract ส่วน node:test เสนอให้ reporter เป็น TAP ที่ explicit ผ่าน invocation ของ script แล้ว parse tests/pass/fail/cancelled/skipped/todo/plan พร้อมเก็บ raw log; fixture ยืนยันว่า nested/subtests ไม่ถูกบวกซ้ำ และ skipped/todo ไม่ใช่ executed passes

Default gate เก็บ rc จาก Vitest/dotnet แล้วสะสม `STATUS=1`; FAIL ชนะ INCONCLUSIVE ใน finish (`ZIP:hooks/gate-default.sh:85-113,223-230,298-310`) แต่บาง error เช่น git root/cd/temp failure กลับ exit 0 (`:40-44`), ไม่มี `set -e`/`pipefail` มีเพียง `set -u` (`:25`) จึงต้อง audit native/pipeline failures และ invalid `--base` เอง การสร้างรายการแบบ newline/sed และประกอบ `$rel`/`$tests` ไม่ quote เป็น array อาจแตก path ที่มีช่องว่าง (`:63-76,181-183,220-223`)

ความหมายของสถานะในแพ็ก: explicit path ที่ไม่ใช่ไฟล์ให้ SKIP; --full ถ้า explicit list ไม่เหลือไฟล์ให้ออก 3 (`:70-82`); หา/run tests ไม่ได้เป็น WARN ใน per-turn และ INCONCLUSIVE ใน full (`:89-97`); full ไม่มี tests รันให้ออก 3 (`:108-113,236-238`) แต่ `SKIP_UNIT_GATE=1` ทำให้ full ออกก่อน finish จึงอาจ exit 0 โดยไม่มี tests (`:201,237`) และ per-turn ไม่มี test ก็ exit 0 ได้ ไม่ใช่หลักฐานตรวจครบ

Adapter ควรใช้ exit 0 = required checks สำเร็จครบหรือ docs-only ที่ scope review ระบุชัด, 1 = check fail, 2 = usage/config invalid, 3 = inconclusive/environment block โดย FAIL ชนะ 3; `SKIPPED` ใช้กับ check ที่ไม่เกี่ยวกับ scope หรือได้รับอนุญาตข้ามพร้อมเหตุผลเท่านั้น required check ที่ dependencies หาย/timeout/ไม่มี summary/ไม่มี tests ต้อง `INCONCLUSIVE` หรือ `BLOCKED_ENV` ไม่ใช่ SKIPPED แล้วเขียว ไม่ให้ env skip เปลี่ยน required gate เป็น PASS

## การดัดแปลงแพ็กบน Windows

- `ZIP:bin/port-listening.sh:7-20` มี lsof/ss/netstat/curl fallback แต่บอกได้แค่ listener; curl ยอมรับ rc อื่นนอกจาก 7/28 จึงอาจรับ error บางชนิด ไม่ยืนยัน readiness หรือ owner เสนอ `Get-NetTCPConnection -State Listen -LocalPort <port>` + HTTP exact URL/status/content + process record ของเรา; ตรวจ IPv4/IPv6 และ host ตรงกับ URL ไม่ใช้แค่ netstat grep หรือ `Test-NetConnection` เป็นหลักฐานแอป
- `ZIP:bin/serve-worktree.py:70-94,131-177` ต้อง services.json, lsof, ps/pkill, POSIX groups/signals และ bash; ใช้บน native Windows โดยตรงไม่ได้ แถม switch หยุด service ตามพอร์ตได้แม้ owner เป็น outside project (`:239-253`) ไม่ควร adopt ตอนนี้ ไม่มี services.json ใน checkout เสนอ runner ที่เริ่มเฉพาะ Vite ของตนและเก็บ PID/start-time/command/cwd ของตน; Windows CIM CommandLine ช่วยตรวจได้แต่ไม่ยืนยัน cwd ของ arbitrary process ถ้ายืนยันไม่ได้ให้ block ห้ามเดาว่าใช่ checkout นี้
- `serve-worktree.py` เริ่มตาม list order และตรวจแค่ port ก่อน owner (`:17-19,182-189,255-275`); ต้องมี HTTP readiness deadline เพิ่ม ไม่ถือว่าไฟล์ตัวอย่าง dotnet/API/db คือ dependency ของ CardioSim
- `ZIP:bin/card-worktree.sh:60-70,230-238` บังคับ layout `<project>/main`; checkout นี้ชื่อ oarfish จึงไม่ควรเปลี่ยน layout อัตโนมัติ มี `cp -c`, libc.clonefile แบบ APFS (`:49-57,98-117,284-287`), fetch และ copy ignored config (`:259,276-299`) ไม่เทียบเท่า Windows dependency setup และอาจพา local secrets ไปด้วย ไม่ใช้เป็น gate prerequisite
- removal safety ใช้ lsof ซึ่ง missing อาจถูกกลบด้วย stderr แล้วตามด้วย force removal (`ZIP:bin/card-worktree.sh:130-164`); Windows adapter ต้องพิสูจน์ ownership/active processes และ resolved path containment ก่อนพิจารณางานจัดการ worktree แยกต่างหาก งาน QA นี้ไม่สร้าง/ย้าย/ลบ worktree
- ใช้ `npm.cmd` แทน npm.ps1 เพื่อไม่ต้องเปลี่ยน execution policy; ใช้ PowerShell argument arrays/ProcessStartInfo, literal paths และ UTF-8 ไม่ใช้ shell text interpolation; ห้าม npx auto-download, dependency install หรือ global config จาก gate กำหนด timeout แล้ว terminate เฉพาะ process tree ที่เริ่มเอง (native Windows timeout.exe ไม่ใช่ GNU timeout)

## Playwright/Hawk/report adapter

นำหลักการตรวจ readiness, fresh navigation หลังแก้ UI, เก็บชื่อ download เดิมและเปิดตรวจ content มาใช้ (`ZIP:skills/playwright-testing/SKILL.md:10-40,44-65`) แต่ไม่ทำตามคำแนะนำ kill-by-port หรือเพิ่ม synthetic row ใน shared environment โดยอัตโนมัติ (`:32-34,65`) และไม่บังคับเปิด services ที่ไม่ได้อยู่ใน scope

Hawk ในแพ็กใช้ `npx -y @playwright/mcp@latest`, profile/secrets ใน home (`ZIP:agents/hawk-browser-tester.md:10-14`) รวมทั้งกำหนด visible MCP browser และไม่ยอม Node headless scripts ตามปกติ (`:223-232`) เสนอแยก manual acceptance profile ที่ pin version และควบคุม session owner จาก regression scripts ที่ repo มีอยู่ ไม่ auto-install latest และไม่ตั้งค่าหรืออ่าน secrets โดยพลการ เวลา UI acceptance ระบุ preconditions/URL/steps/expected/mobile+desktop/console และผลต่อขั้นตาม template (`:240-272`); serial browser ownership เพื่อไม่ให้ agent คนอื่น navigate แข่ง (`:232`)

แพ็กบังคับ `work-memory` ที่มีอยู่และ ignored (`ZIP:agents/hawk-browser-tester.md:61-69`) แต่ `.gitignore:30-33` ของ repo รองรับ `/screenshots/`, `/tmp/`, `/.playwright-mcp/` และไม่มี work-memory rule จึงเสนอ artifact root `screenshots/qa/<task>/<run>/` ที่ unique ใน phase ถัดไป ตรวจ `git check-ignore` ก่อนเขียนจริง script เดิมใช้ชื่อ screenshot คงที่ (`scripts/test-game-browser.mjs:71-87`, `scripts/test-game-layout.ts:58`, `scripts/test-game-course.mjs:50`, `scripts/test-course-journey.mjs:19,30,68`) ต้อง serialize และ archive เป็น round ก่อน rerun จนกว่าจะมี output-dir support ไม่อ้างว่ารองรับ environment override อยู่แล้ว

Journey อ่าน download JSON และ assert ข้อมูลจริงอยู่แล้ว (`scripts/test-course-journey.mjs:185-195`) แต่ยังไม่ save เป็น evidence พร้อม suggestedFilename เสนอเพิ่มใน phase ถัดไปและตรวจ Thai text, schema, retry/certificate date/score และชื่อจริง ห้ามเปลี่ยนชื่อเพื่อซ่อนปัญหา download

`ZIP:skills/agent-report/SKILL.md:12-26` กำหนด EVIDENCE พร้อม command/summary และ NOT RUN; ใช้เป็นรูปแบบรายงานได้ แต่ regex hook ที่ตรวจคำว่า pass/ผ่าน (`:33-35`) ไม่ใช่ตัวพิสูจน์ผลหรือรองรับ structured runner ทุกรูปแบบ ให้แนบ rc, raw log และ counts จาก runner ด้วย browser scripts ส่วนมากไม่มี count จึงรายงาน completion contract + exit code แยกจาก test count ไม่แต่งจำนวน assertions

## ขอบเขต clinical review

`clinical:review:check` assert สถานะ pending, source hashes แบบ UTF-8/LF, จำนวน questions/cases/findings/topics, anchor locations, record-only fields, Thai CSV BOM และ 40 review rows (`scripts/check-clinical-review.mjs:5-36`) เป็น snapshot consistency/structural regression เท่านั้น ไม่ใช่การตรวจความเหมาะสมของการรักษา ไม่ยกระดับเป็น expert approval แม้ script exit 0 ต้องมี reviewer/qualification/date/decision/approved wording และทบทวนรุ่นข้อมูลแยก (`docs/clinical-review/README.md:3-5,23-38`) ห้าม auto-run export เพื่อทำ stale check เขียวเพราะ export เป็นการแก้ baseline และมีเงื่อนไขรักษาผล CSV (`:33-38`)

## Gate pseudocode ที่เสนอ (ยังไม่ใช่ runner ที่เปิดใช้)

```text
INPUT mode, baseRef or explicit file array, taskId, cwd
resolve repo root; validate git and input; native errors => CONFIG_ERROR(2)
collect staged + unstaged + untracked + deleted/renamed paths with git -z
preserve old/new names; do not drop deleted source files; compare requested base explicitly
plan = mapping table union; unknown runtime area => INCONCLUSIVE(3), never empty green
record scope + skipped-not-applicable reasons; docs-only => explicit scope-review result
preflight local npm.cmd/node/tools; missing deps => BLOCKED_ENV for required checks
for each required check serially:
    allocate unique log/round; require safe ignored artifact root
    browser check: reserve exact fixed port; existing listener => BLOCKED_ENV
    run npm.cmd with argument array from repo root; stream stdout/stderr to UTF-8 log
    enforce wall-clock timeout; track only owned process tree; save real native exit code
    nonzero exit => FAIL (retain original rc); timeout/infrastructure => INCONCLUSIVE
    node:test: explicit TAP reporter; parse fixture-tested totals, skips, todos, failures
        zero executed tests or missing/truncated summary => INCONCLUSIVE
    standalone browser: exit 0 AND exact expected final completion contract
        => completedChecks += 1; testCount = null (never invent assertion count)
    typecheck/build/clinical:review:check: exit 0 => completed non-test check
    finally: ensure owned children cleaned even if launch/close failed; verify own port freed
emit JSON + human EVIDENCE: command,cwd,start/end,exit,status,counts,logs,artifacts
aggregate FAIL(1) before INCONCLUSIVE/BLOCKED_ENV(3); invalid input => 2
return 0 only if all required checks completed; skip-unit flag cannot satisfy required checks
```

การส่ง reporter ให้ `tsx --test` ผ่าน npm ต้องทดลองใน implementation ว่าอาร์กิวเมนต์อยู่ก่อน glob และใช้ Node/tsx เวอร์ชันเป้าหมายจริง อย่าเพียง append option หลัง path แล้วเชื่อว่าจะได้ TAP; ถ้าต้องเปลี่ยน script contract ให้ review แยก ภาพรวม pseudocode นี้ยังต้องเขียนและทดสอบ process supervisor บน Windows ไม่อ้างว่ารันได้แล้ว

## Tests สำหรับ implementation phase

1. Adapter fixture: docs-only, source shared tests, clinical docs, unknown area, staged+unstaged+untracked, deletion, rename, base invalid, empty/missing explicit list และ path มีช่องว่าง/ภาษาไทย/อักขระพิเศษ; ต้องไม่ execute shell text จากชื่อไฟล์
2. Result fixture: exit 0/1/2/timeout, stdout PASS แต่ rc 1, stderr-only failure, missing executable, truncated/ANSI/CRLF log, zero tests, skipped/todo ทั้งหมด, nested TAP counts, browser missing completion, fail ร่วมกับ inconclusive และ skip flag; aggregate ต้องไม่กลืน failure
3. Windows lifecycle: occupied port (รวม server ที่ตอบ 200 แต่คนละ checkout), child exit ก่อน readiness, fetch ค้าง, Chromium หาย, browser.close throw, interruption/timeout, orphan child และยืนยันไม่หยุด sibling/บริการคนอื่น
4. เมื่อ environment พร้อมและได้รับ scope implementation: `npm.cmd run typecheck`, `npm.cmd run test:game`, `npm.cmd run clinical:review:check`; รัน browser scripts ห้าตัวแบบ serial บนพอร์ตในตาราง พร้อม raw logs และ screenshots; `npm.cmd run build` เมื่อเปลี่ยน config/dependency/runtime packaging
5. Manual acceptance: course → case-01/case-02 → results/posttest/certificate, delayed resume, retry, keyboard/touch และ narrow/tall desktop; JSON download ชื่อเดิม+content และ console/errors โดยใช้ task-owned browser session เท่านั้น ยังต้องให้ผู้เชี่ยวชาญพิจารณา clinical content แยก

## สถานะเมื่อจบ design phase

NOT RUN: typecheck, test:game, test:game:browser, test:game:resume, test:game:layout, test:game:course, test:course:journey, clinical:review:check, build และ manual browser acceptance — งานนี้เป็น design/read-only assessment และ `node_modules` ไม่มี; ไม่ติดตั้ง dependencies, Chromium หรือเปิด server/browser

ไม่มี blocker ต่อการส่งเอกสารนี้ ข้อจำกัดก่อน implementation คือยังไม่มี dependency/browser runtime ที่ยืนยันแล้ว, ไม่มี Trail/index, ต้องสร้างและทดสอบ Windows supervisor/result parser และยืนยัน artifact policy; clinical expert approval ยังเป็นงานแยก ผลนี้ไม่ได้รับรองว่า suite ใดสำเร็จ


## Implementation: gate ขั้นต่ำที่เรียกใช้งานได้แล้ว

เพิ่มเฉพาะ `scripts/skills/gate.mjs`, `scripts/skills/gate.test.mjs` และปรับเอกสารนี้ ไม่เปลี่ยน package.json, source เกม หรือ browser scripts เดิม ไม่ติดตั้ง dependency ไม่เปิด app server/browser ไม่ commit/push ใน shared checkout (git-history fixtures ใช้ temporary repos แล้วลบทิ้ง)

### วิธีเรียก

รันจาก repo root ด้วย Node 24/npm 11 ของเครื่อง:

```powershell
node scripts/skills/gate.mjs --help
node scripts/skills/gate.mjs --area engine --area resume --dry-run
node scripts/skills/gate.mjs --file docs/skill-integration/qa.md
node scripts/skills/gate.mjs --area workflow --timeout-ms 300000 --report tmp/skills/workflow-unique-run.json
node --test --test-reporter=tap scripts/skills/gate.test.mjs
```

ตัวอย่างข้างต้นเป็น invocation guide ไม่ได้แปลว่าทุกรายการรันใน checkout จริงแล้ว `--area` และ `--file` ซ้ำได้และเลือกแบบ union; explicit area เลือกพื้นที่นั้นโดยตั้งใจ โดยไม่เอารายการ git changed มาเพิ่มอัตโนมัติ ถ้าไม่มีทั้งสอง option จะรวม staged, unstaged, untracked และทั้งสองด้านของ rename/deletion จาก NUL-delimited git output (`scripts/skills/gate.mjs:24,76,86,149,277`) ชื่อ area ที่ไม่รู้จักได้ INCONCLUSIVE/exit 3; flags, timeout และ path ที่ไม่ถูกต้องเป็น config error/exit 2 ช่วง timeout 1–2147483647 ms

`--dry-run` แสดงแผนและสถานะ `NOT_RUN` แล้ว exit 3 อย่างตั้งใจ ไม่ใช่ผลตรวจสำเร็จ `--report` รับเฉพาะ JSON path ภายใต้ ignored `tmp/` หรือ `screenshots/` ต้องใช้ชื่อใหม่ ไม่เขียนทับรายงานเดิม ตรวจ containment รวม symlink ancestors และ `git check-ignore` ก่อนเขียน (`scripts/skills/gate.mjs:47,277`) CLI ผูก repo root กับตำแหน่ง gate ไม่ขึ้นกับ cwd ที่เรียก

การเลือก checks ใช้ตารางเดิมด้านบน โดย layout เพิ่ม game browser แบบ conservative, clinical เพิ่ม engine+browser+snapshot check, packaging เพิ่ม runtime regressions ทุกตัวและ build; ไม่เรียก clinical export เลย (`scripts/skills/gate.mjs:14,63`) `src/game/cases/**` เป็น clinical; `.agents/skills/cardiosim-*/**`, `docs/agent-roles/**` และตัว gate เป็น workflow; README/AGENTS เป็น docs `workflow` เรียก helper tests แยก process ไม่เรียก gate ซ้อนตัวเอง

### สิ่งที่ implement และมี fixture รองรับ

- Path ใช้ argument arrays และปฏิเสธ absolute/drive/ADS/traversal/outside symlinks; ภาษาไทยและช่องว่างยังเป็นอาร์กิวเมนต์เดียว (`scripts/skills/gate.mjs:47,101`; `scripts/skills/gate.test.mjs:55,94`)
- Native Windows ใช้ `node <npm-cli.js> run <script>` โดยไม่ส่ง filename ผ่าน cmd.exe หรือ npm.cmd; fixture รัน npm script จำลองแล้วรักษา exit 6 จริง (`scripts/skills/gate.mjs:234,244`; `scripts/skills/gate.test.mjs:162`) npm เองยังใช้กลไก package scripts ปกติของ npm จึงถือ package.json ของ repo เป็นโค้ดที่เชื่อถือได้
- แต่ละ process มี timeout, combined stdout/stderr raw log ไม่เกิน 2 MiB และ exit/signal/duration ใน JSON; log เกินขนาดทำให้ INCONCLUSIVE ไม่ใช้ส่วนที่ตัดทิ้งเป็นหลักฐาน (`scripts/skills/gate.mjs:101,189`) logs อยู่ `tmp/skills/<timestamp>-<uuid>/<check>.log` และตรวจว่า ignored ก่อนสร้าง ไม่เพิ่ม dependency ของ gate
- Timeout/SIGINT/SIGTERM ขอหยุดเฉพาะ live PID tree ที่ gate เริ่มเอง: Windows taskkill `/PID <own pid> /T /F`, POSIX process group; หาก parent ออกไปก่อนแต่ pipe ค้างจะเลิกรอหลัง grace 3 วินาทีและรายงาน inconclusive ไม่เสี่ยง kill PID ที่พิสูจน์ ownership ไม่ได้ เมื่อ interrupted จะระบุ remaining required checks เป็น NOT_RUN (`scripts/skills/gate.mjs:101,277`) fixture timeout ยืนยัน parent+descendant ไม่เหลือด้วย process liveness check (`scripts/skills/gate.test.mjs:111`)
- Suite พอร์ตคงที่ถูก preflight โดย bind loopback แล้วปิด probe ทันที ก่อนเริ่ม check จริง ถ้า occupied/unavailable เป็น BLOCKED_ENV และไม่ส่ง kill ไปยัง listener; fixtures พิสูจน์ refusal กับ listener จำลองบน 4183 (`scripts/skills/gate.mjs:182,244`; `scripts/skills/gate.test.mjs:179`) หลัง command ตรวจพอร์ตอีกครั้ง ถ้ายังไม่ว่างให้ inconclusive และไม่เดา ownership
- ไม่มี parallel browser execution ภายใน invocation เดียว ตรวจ ignored/safe screenshots directory ก่อน browser checks; ชื่อ artifact ของ scripts เดิมยังคงเดิม ไม่มี output-dir environment ใหม่ ต้อง archive หลักฐานก่อน rerun และให้ coordinator เป็นเจ้าของ suite run เพียงรายเดียว
- Node test summary ตรวจ runner totals/pass/fail/cancelled/skipped/todo ที่ครบและสอดคล้อง ไม่บวก subtests เอง; zero/missing summary หรือ skipped/cancelled/todo เป็น inconclusive, fail เป็น failure ส่วน browser/check standalone ใช้ exit 0 ร่วมกับ completion contract จาก source และคง `testCount=null` ไม่แต่ง assertion counts (`scripts/skills/gate.mjs:190`)
- `test:game:course` ไม่มี final PASS marker จึงตรวจ traversal records หกแถวตามลำดับจริงและ exit 0 (assert errors เกิดหลังบันทึกแถวท้ายใน script); แถวนั้นเป็น completion contract ไม่ใช่จำนวน tests (`scripts/test-game-course.mjs:52-60`; `scripts/skills/gate.test.mjs:172`)
- Missing local tools/dependency/browser, timeout, missing completion หรือ unknown scope เป็น inconclusive; FAIL ชนะ inconclusive ใน aggregate; env `SKIP_UNIT_GATE` ไม่มีทางข้าม required checks (`scripts/skills/gate.mjs:228,238,244`; `scripts/skills/gate.test.mjs:147`)
- Docs ตรวจ local inline/image/reference Markdown target existence รวม encoded/angle paths ข้าม fenced/inline code และ external URLs/anchors; ถ้า selected files ไม่มี Markdown จะค้น tracked+untracked Markdown ผ่าน git เมื่อเลือก area อย่างเดียว ไม่มีไฟล์ให้ตรวจเป็น inconclusive; missing target เป็น failure (`scripts/skills/gate.mjs:157,277`; `scripts/skills/gate.test.mjs:83`)

### ข้อจำกัดที่ยังต้องทดสอบกับแอปจริง

Port bind probe และเริ่ม Vite ไม่ใช่ atomic reservation: process อื่นอาจแย่งพอร์ตหลัง probe ได้; ไม่เพิ่ม server identity endpoint เพราะห้ามแก้แอป งานหลาย agent ต้องใช้ coordinator จัดคิว invocation ทั้งหมด ไม่ถือว่าการ serialize ภายใน process เป็น global lock และ helper fixture เองใช้ 4183 ชั่วครู่ จึงไม่รัน helpers พร้อม layout suite จาก process อื่น

Windows process-tree cleanup พิสูจน์แล้วกับ controlled timeout fixture แต่ไม่ใช่ Windows Job Object ไม่รับรอง detached/escaped grandchildren หรือ orphan หลัง parent ปิดก่อน timeout; หาก port ยังค้างรายงาน inconclusive และระบุ cleanup limitation ไม่หยุดใครตามพอร์ตโดยเดาเอง Force termination ของ gate/OS crash ยังอาจทิ้ง process ได้ การใช้ signal handlers ยังไม่ได้ทดสอบ manual Ctrl+C ใน terminal จริง

Browser preflight ตรวจ Playwright module และ Chromium path; สำหรับ `CARDIOSIM_BROWSER_CHANNEL` ของ browser script เดิม ให้ actual launch เป็นตัวพิสูจน์ channel availability และ launch failure เป็น inconclusive ไม่ตรวจสิทธิ์/capability ของ browser ด้วยการเปิด browser ในงานนี้ `node_modules` ที่กำลังเตรียมโดย coordinator ไม่ถูกใช้เป็นเหตุอ้างว่า app suites ตรวจแล้ว

Markdown validator ไม่ใช่ full CommonMark renderer: ไม่เช็ค heading anchors, URLs ภายนอก, dynamic/generated targets หรือ Markdown syntax ซับซ้อนอย่าง nested parentheses ไม่ใช้ผลนี้แทน editorial/UX/clinical review Node test summary parser ตั้งใจรองรับรูปแบบ Node runner ปัจจุบัน; format เปลี่ยนให้ inconclusive แทนเดาตัวเลข

### หลักฐานที่รันจริง

ครั้งแรก helper fixtures พบ `workflow helper execution has no recursion: a fixture test is run once` ล้มเหลว เพราะ inherited `NODE_TEST_CONTEXT` ทำให้ Node เตือน recursive run, ข้าม tests และออก 0 แก้โดยลบเฉพาะ test-worker context จาก environment ของ independent check subprocess และยืนยัน completion summary; ไม่แก้โดยยอมให้ zero tests เป็น COMPLETE

EVIDENCE
```text
$ cd C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish; node --test --test-reporter=tap scripts/skills/gate.test.mjs
# tests 18
# pass 17
# fail 1
not ok 17 - workflow helper execution has no recursion: a fixture test is run once
$ cd C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish; node --test --test-reporter=tap scripts/skills/gate.test.mjs
1..22
# tests 22
# suites 0
# pass 22
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 6871.0776
$ cd C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish; node scripts/skills/gate.mjs --area all --dry-run --report tmp/skills/viper-implementation-dry-run.json
"dryRun": true
"exitCode": 3
```

Dry-run JSON ที่ ignored path ด้านบนบันทึก 11 checks เป็น NOT_RUN ทั้งหมด; fixture CLI ใช้ spawnSync ยืนยัน native exit 3 ของ dry-run และ exit 2 ของ invalid flag โดยตรง ไม่อิง shell wrapper exit ที่อาจ normalize nonzero เป็น 1 Fixture ทั้ง 22 รายการใช้ temp repos/stub executables และไม่มี globally installed TS/browser dependency; npm fixture ใช้ npm CLI ที่มีอยู่จริงในเครื่อง

NOT RUN: real typecheck, test:game, test:game:browser, test:game:resume, test:game:layout, test:game:course, test:course:journey, clinical:review:check, build และ manual acceptance — coordinator จะจัด dependency และรันหลัง worker ส่งมอบ เพื่อหลีกเลี่ยง server conflicts ผล helper fixtures ไม่ใช่ผลรับรอง app/clinical content

ไม่มี blocker ต่อการส่งมอบ gate ขั้นต่ำ ขอบเขตถัดไปคือ coordinator รัน gate กับ scripts จริงแบบ serial และตรวจ lifecycle/artifact/completion contracts ในสภาพแวดล้อมพร้อมใช้งาน



## แก้ findings P2 หลัง Falcon review — 20 ธันวาคม 2026

แก้เฉพาะ `scripts/skills/gate.mjs`, `scripts/skills/gate.test.mjs` และเพิ่มผลรอบนี้ใน qa.md ตาม `tmp/skills/gate-review/report.md` ไม่แตะ source เกมหรือ browser scripts; ผล 22 fixtures ในส่วนก่อนหน้าเป็นประวัติ snapshot ก่อนรอบแก้นี้

1. `src/game/main.tsx` จัดเป็น existing conservative `packaging` area เหมือน interaction components/scenes จึงเลือก engine checks และ `test:game:browser` รวม runtime checks อื่นตาม area เดิม (`scripts/skills/gate.mjs:71`) เพิ่ม pure selection fixture ตรวจ entry path จริงและ union/dedup กับ engine (`scripts/skills/gate.test.mjs:55`)
2. nonzero compiler diagnostic ที่มี `TS<number>:` เป็น code failure ก่อนพิจารณา availability regex จึงไม่แปลง TS2307 จาก missing source import เป็น environment block (`scripts/skills/gate.mjs:192-197`) เพิ่ม fixture เรียก process จำลอง compiler ที่ออก 2 พร้อม TS2307 แล้วตรวจ `FAIL`, original exit/output และ aggregate exit 1 อีกทั้งตรวจ build evaluator ด้วย diagnostic เดียวกันและ Node process ที่ missing dependency จริงยังเป็น `INCONCLUSIVE` (`scripts/skills/gate.test.mjs:172`) นี่เป็น diagnostic fixture ไม่ใช่การรัน compiler ของแอป

Trail command/index ยังไม่พร้อมในรอบนี้ ใช้ focused reads ตาม fallback; อ่าน `cardiosim-agent-report` แล้วใช้รูปแบบ evidence ของ project skill ไม่มีการเปลี่ยน execution policy หรือ global settings

Snapshot ที่ทดสอบ: shared dirty checkout, HEAD `f3a59c8d36283f1d620a9b2911a39bd5280d52d9` ไม่ได้ commit ผลงานนี้ Hash ของโค้ดที่ทดสอบหลังแก้:

| File | SHA256 |
| --- | --- |
| scripts/skills/gate.mjs | C4287879E5562E24D7FA886712857A9098A34B4791C2241E0A7AD50BFE2A991D |
| scripts/skills/gate.test.mjs | 7A913F002368AB2F78641F3A6C0415B5BF5B81EC437AEB1ECBCC4B33A9E116DA |

ก่อนแก้ fixtures ใหม่ล้มเหลวตรงสอง findings ตามที่คาด: entry point ไม่มี browser selection และ TS2307 ถูกจัด INCONCLUSIVE หลังแก้ helper suite ทั้งชุดมี 24 tests, ผ่าน 24, ไม่มี failed/skipped/cancelled/todo

```text
EVIDENCE
cwd: C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish
$ node --test --test-reporter=tap --test-name-pattern='patient-room interaction|TS2307 source-import' scripts/skills/gate.test.mjs
not ok 1 - patient-room interaction entry point selects engine and browser regressions
not ok 2 - TS2307 source-import compiler diagnostics remain failures while missing runtime stays inconclusive
1..2
# tests 2
# suites 0
# pass 0
# fail 2
# cancelled 0
# skipped 0
# todo 0
# duration_ms 210.5947
exit: 1
$ node --test --test-reporter=tap scripts/skills/gate.test.mjs
1..24
# tests 24
# suites 0
# pass 24
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 5947.895
exit: 0 (captured $LASTEXITCODE; NATIVE_EXIT=0)
$ Get-FileHash -Algorithm SHA256 scripts/skills/gate.mjs,scripts/skills/gate.test.mjs | Format-List Path,Hash
Hash : C4287879E5562E24D7FA886712857A9098A34B4791C2241E0A7AD50BFE2A991D
Hash : 7A913F002368AB2F78641F3A6C0415B5BF5B81EC437AEB1ECBCC4B33A9E116DA
exit: n/a (PowerShell cmdlet)
NOT RUN: real app typecheck/unit/browser/build/clinical suites — งานนี้จำกัด helper fixtures; coordinator ดูแล integration และ Panda ถือ browser pilot
```

ไม่มี blocker ในสอง fixes นี้ ส่งต่อ coordinator ตรวจ snapshot/hash และให้ Panda ดำเนิน browser pilot ตาม ownership เดิม ข้อจำกัด port race/orphan process ของ gate ที่บันทึกก่อนหน้ายังเหมือนเดิม ไม่อ้าง acceptance ของแอปหรือ clinical expert approval จาก fixtures รอบนี้
