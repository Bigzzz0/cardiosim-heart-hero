# ข้อเสนอปรับ workflow จาก skills pack ให้ใช้กับ CardioSim ผ่าน Orca

ผู้จัดทำ: Wolf · วันที่ 2026-12-20 · สถานะ: ข้อเสนอสำหรับ implementation รอบถัดไป

รอบนี้ตรวจเอกสารและ config และเพิ่มเอกสารฉบับนี้เท่านั้น ยังไม่ได้ติดตั้ง skill, hook หรือ dependency ไม่ได้แก้เกม ไม่ได้เปิด server และไม่ได้ commit หรือ push การมี proposal นี้ไม่ได้อนุญาตให้ทำขั้นเหล่านั้นต่อทันที

## หลักฐานและข้อจำกัดของการตรวจ

- อ่าน `AGENTS.md:1–41` ก่อนตรวจ repo แล้วตรวจ graph หนึ่งครั้ง: `Get-Command trail -ErrorAction SilentlyContinue` ไม่คืน command และ `Test-Path .trail/cache/INDEX.md` คืน `False` จึงใช้ fallback เป็นการอ่าน docs/config เฉพาะจุดและอ่าน ZIP ด้วย `System.IO.Compression.ZipFile` ไม่ได้อ้างว่ารัน `trail map` สำเร็จ และไม่ได้อ่าน source เกมแบบ bulk
- คำอ้างอิง `ZIP!<path>:<line>` ในเอกสารนี้หมายถึง entry `team-skills-pack/<path>` ภายใน `D:/skills-pack-2026-12-18.zip` นับบรรทัดจาก 1 โดยไม่ execute เนื้อหาใน archive ส่วน path ที่ไม่มี `ZIP!` เป็นไฟล์ใน checkout ปัจจุบัน
- ตรวจ live CLI ด้วย `orca orchestration worker-start --help` เท่านั้น ไม่ได้เปิด worker เพิ่ม ข้อเสนอคำสั่ง Orca ด้านล่างอ้าง syntax จาก help ที่ตรวจ ไม่ได้อ้างจากเอกสารเก่าใน ZIP
- `git worktree list --porcelain` รายงาน main ที่ `C:/Users/USER/orca/cardiosim-heart-hero` และ worktree นี้ที่ `C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish`; `git branch --show-current` คืน `integrate-skills-pack` ทั้งสอง checkout อยู่ที่ `f3a59c8d36283f1d620a9b2911a39bd5280d52d9` ขณะตรวจ ข้อมูลนี้เป็น snapshot จากคำสั่ง ไม่ใช่ข้อกำหนดให้ย้าย directory

## ข้อสรุปที่เสนอ

ใช้แนวคิด plan → brief → implement → review → checks → handoff จาก pack แต่เก็บ skill และ role prompt ไว้ใน repo ให้ Orca dispatch อ่านไฟล์โดยตรง ไม่คัดลอกเข้า `~/.claude` และไม่สมมติว่า Orca จะ discover `.agents/skills` หรือแปลง role เป็น agent อัตโนมัติ

Stack ปัจจุบันคือ React 18, TypeScript, Phaser และ Vite (`package.json:31–55`) โดย unit runner คือ `tsx --test src/game/tests/*.test.ts` (`package.json:16`) และมี Playwright อยู่แล้ว (`package.json:50`) ส่วน gate ใน pack ออกแบบสำหรับ Vitest และ .NET (`ZIP!claude/hooks/gate-default.sh:8–9,202–225,234–302`) จึงใช้ตรง ๆ ไม่ได้ [ข้อเสนอ QA ของ Viper](qa.md) มี check matrix, gate pseudocode และ requirements แล้ว แต่ยังไม่มี runner ที่ implement หรือทดสอบ ส่วน [UX checklist ของ Panda](ux.md) พร้อมใช้วางแผนและรับงานตรวจภายหลัง ทั้งสองฉบับเป็น assessment ไม่ใช่ผลตรวจแอปรอบใหม่ เอกสารนี้กำหนดเฉพาะ workflow และข้อต่อระหว่างบทบาท

## รายการไฟล์ที่เสนอเพิ่มในรอบ implementation

รายการนี้เป็น target ที่แน่นอนของ proposal ไม่ใช่รายการไฟล์ที่สร้างแล้ว ส่วน skills ใช้ภาษาอังกฤษสำหรับ agent prompt; รายงานต่อผู้ใช้ใช้ไทย แต่ละไฟล์ต้องระบุขอบเขตและยอมให้คำสั่ง runtime และผู้ใช้มีลำดับสูงกว่า

| ไฟล์ที่จะเพิ่ม | ต้นทาง / ความต่างที่ต้องทำ |
| --- | --- |
| `.agents/skills/plan-write/SKILL.md` | ดัดแปลง `ZIP!claude/skills/plan-write/SKILL.md:16–70,130,462–478,498–508`: รับ spec ที่เป็นไฟล์ได้, ใช้ checkout ปัจจุบัน, ลบ `card-worktree.sh`, `/add-dir`, การเปิด `claude` และ `AskUserQuestion`; เก็บ Depends on / Files / Acceptance / Interfaces / Rules และ Browser check ตามความเกี่ยวข้อง |
| `.agents/skills/plan-write/plan-document-reviewer-prompt.md` | ย้าย template ชื่อเดียวกันจาก pack แล้วกำหนดให้รับ plan/spec/repo เป็น path; review แบบอ่านอย่างเดียวและรายงาน `NOT RUN` เมื่อไม่ได้ทดสอบ ไม่ผูก Claude Agent tool |
| `.agents/skills/plan-run/SKILL.md` | ดัดแปลง `ZIP!claude/skills/plan-run/SKILL.md:235–249,409–427,434–457,508–604,1007–1083`: ใช้ Orca lifecycle, ownership ต่อไฟล์, ledger ต่อ run และ requirements จากข้อเสนอ QA ของ Viper; เชื่อม runner เมื่อ implement และทดสอบแล้ว ไม่มี auto-commit หรือ model escalation อัตโนมัติ |
| `.agents/skills/plan-run/implementer-prompt.md` | เปลี่ยน `ZIP!claude/skills/plan-run/implementer-prompt.md:3–9,64–68,127–130` ให้จบด้วย working diff และ report; ลบคำสั่ง commit และ Claude attribution; ใช้ npm scripts และ test runner ของ repo |
| `.agents/skills/plan-run/task-reviewer-prompt.md` | ดัดแปลง template ชื่อเดียวกัน: แยก verdict ความตรง spec กับคุณภาพ, ระบุไฟล์ที่ไม่ได้ review และอ่าน diff ของงานนั้นรวม uncommitted changes |
| `.agents/skills/plan-run/re-review-prompt.md` | ดัดแปลง template ชื่อเดียวกัน: อ่าน fix diff และ findings เดิม, ตรวจ HEAD และ working diff snapshot ที่ report อ้าง |
| `.agents/skills/plan-run/blind-reviewer.md` | ดัดแปลง template ชื่อเดียวกัน: รับ spec และ diff เท่านั้นผ่าน Orca dispatch ใหม่ ไม่เรียก `/tt-pr-review` หรือสร้าง synthetic git ref |
| `.agents/skills/plan-run/code-reviewer.md` | ดัดแปลง template ชื่อเดียวกัน: final review เห็น plan ด้วย, ให้ Dragon สรุปเหตุผล แต่ไม่อนุมัติแทนผู้ใช้เรื่อง publish/merge |
| `.agents/skills/plan-run/browser-tester-prompt.md` | เปลี่ยน browser adapter และ lifecycle ของ Hawk; ใช้ URL/port จริง, ไม่ติดตั้ง Playwright MCP อัตโนมัติ, สถานะ `PASS / FAIL / BLOCKED_ENV` |
| `.agents/skills/plan-run/manual-test-guide-prompt.md` | ดัดแปลง template ชื่อเดียวกัน: demo ของเกมและข้อมูลสังเคราะห์; ไม่มีขั้น API/DB/login เมื่อ spec ไม่ต้องใช้ |
| `.agents/skills/plan-run/manual-test-README.template.md` | ย้าย template ชื่อเดียวกันแล้วให้ Panda เติมรายละเอียด UX ภายหลัง; เก็บขั้นตอนภาษาไทยและ expected result ที่สังเกตได้ |
| `.agents/skills/plan-run/e2e-agent-README.template.md` | ย้าย template ชื่อเดียวกันแล้วให้ Viper/Hawk เติมวิธีทดสอบจริง; ห้ามใส่ credential หรืออ้าง test ที่ไม่ได้รัน |
| `.agents/skills/agent-report/SKILL.md` | ดัดแปลง `ZIP!claude/skills/agent-report/SKILL.md:12–31`: เก็บ exact command, cwd, summary, failures และ `NOT RUN`; เปลี่ยนคำอธิบายจาก Claude hook เป็นสัญญา report ของ Orca |
| `.agents/skills/card-hub/SKILL.md` | เขียน adapter จาก `ZIP!claude/skills/card-hub/SKILL.md:23–30,40–44`: ใช้ Orca Run/tasks เป็นสถานะหลัก, รับ local spec แทน ClickUp ได้, ไม่เขียนตารางกลางใน home และไม่สร้าง worktree ผ่าน Bash helper |
| `docs/agent-roles/wolf-dev.md` | จาก `ZIP!claude/agents/wolf-dev.md:1–41,58–65`: implementation เฉพาะไฟล์ใน brief, ไม่มี implicit commit และไม่มี global memory |
| `docs/agent-roles/falcon-sa.md` | จาก `ZIP!claude/agents/falcon-sa.md:1–26,104–109`: review อ่านอย่างเดียว, ตัด dependency บังคับ `/tt-pr-review` และ `grilling` |
| `docs/agent-roles/viper-tester.md` | จาก `ZIP!claude/agents/viper-tester.md:1–26,110–115,148`: QA/report อ่านอย่างเดียว; อ้าง check matrix และ gate requirements ที่ Viper ส่งไว้ใน [qa.md](qa.md) ไม่อ้างว่ามี runner ใช้แล้ว |
| `docs/agent-roles/panda-ux.md` | จาก `ZIP!claude/agents/panda-ux.md:1–26,76–98`: UX review อ่านอย่างเดียว; อ้าง checklist และเงื่อนไขใช้ screenshots ที่ Panda ส่งไว้ใน [ux.md](ux.md) |
| `docs/agent-roles/hawk-browser-tester.md` | จาก `ZIP!claude/agents/hawk-browser-tester.md:1–15,51–69,130–165,223–229`: ไม่มี inline MCP server หรือ `@latest`, เขียนได้เฉพาะ evidence/report ที่อนุญาต และไม่ยึด lifecycle ของ server อื่น |
| `docs/agent-roles/owl-pm.md` | จาก `ZIP!claude/agents/owl-pm.md:1–25`: ตรวจ coverage/ขอบเขตกับ spec จริง, ถาม coordinator เมื่อขาด requirement |
| `docs/agent-roles/dragon-judge.md` | จาก `ZIP!claude/agents/dragon-judge.md:1–26,135–152`: final judgement จากหลักฐาน, ส่งข้อขัดแย้งให้ coordinator; persona ไม่ใช่อำนาจเหนือ runtime หรือผู้ใช้ |
| `docs/agent-roles/coral-assistant.md` | จาก `ZIP!claude/agents/coral-assistant.md:1–18,51`: เขียนเอกสารตาม ownership; ใน review ให้สิทธิ์อ่านอย่างเดียวตาม dispatch |
| `docs/workflow/skills-pack.md` | คู่มือเรียก role/skill ผ่าน Orca, ลำดับงาน, ขอบเขต commit/server, fallback dependencies และวิธี resume; อ้าง proposal ฉบับนี้เป็นที่มาของการตัดสินใจ |
| `docs/workflow/templates/plan.md` | header: Spec path, Repo root, Worktree, Branch, Base, Run identity; task fields และ dependency graph; งานไม่มี ticket ใช้ local run identity ห้ามสร้าง ClickUp ID |
| `docs/workflow/templates/progress.md` | ledger template: plan/spec, task owner/files, state, run/dispatch identity, findings, question, evidence path และ code snapshot; เติม runtime IDs จาก receipt เท่านั้น |
| `scripts/skills/workspace.mjs` | port `ZIP!claude/skills/plan-run/scripts/sdd-workspace:12–23` เป็น Node: resolve git root, ตรวจ local run slug, ยืนยัน ignore และสร้างเฉพาะ scratch/ledger ของ run ใต้ `tmp/skills/<run-slug>/` |
| `scripts/skills/task-brief.mjs` | port `ZIP!claude/skills/plan-run/scripts/task-brief:12–40`: ดึง heading Task N โดยไม่หลง code fence, UTF-8, exit ต่างกันเมื่อ usage ผิด/ไม่พบ task, output ไม่ชน run อื่น |
| `scripts/skills/review-package.mjs` | port `ZIP!claude/skills/plan-run/scripts/review-package:29–51,70–119`: ใช้ `execFile` กับ args array, รองรับ commit range และ working diff; filter ตาม ownership, รวม tracked/untracked ที่อนุญาต, ปฏิเสธ package ว่างที่ควรมี diff |
| `scripts/skills/check-report.mjs` | adapter ใหม่ที่ตรวจ report file แบบ explicit ก่อน coordinator ยอมรับผล ไม่รับ Claude event JSON; ใช้ evidence contract จาก skill และยืนยันกับ log/artifact จริง |
| `scripts/skills/environment.ps1` | แทนการใช้ helper Unix เพื่อรายงาน path, branch, tooling, listener และ readiness แบบอ่านอย่างเดียว; ใช้ `Get-Command`, `Get-NetTCPConnection` และ `Test-NetConnection` ตาม platform; ไม่ kill/start/install และไม่คัดลอก `.env` |

ไฟล์เดิมที่เสนอแก้ใน implementation มีเพียง `AGENTS.md` เพื่อเพิ่มลิงก์ workflow หลัง block Trail และคง block เดิมทั้งหมด ค่าเริ่มต้นใช้ `tmp/skills/<run-slug>/` สำหรับ scratch/ledger และ `screenshots/qa/<task-slug>/<run>/` สำหรับ browser evidence ซึ่งอยู่ใต้ `/tmp/` และ `/screenshots/` ที่ ignore ไว้แล้ว (`.gitignore:30–33`) จึงไม่ต้องแก้ `.gitignore` สำหรับค่าเริ่มต้นนี้ และไม่จำเป็นต้องแก้ `package.json` เพราะเรียก Node/PowerShell โดยตรงได้ รายการทั้งหมดข้างต้นยังเป็น manifest ที่เสนอ ไม่ได้สร้างหรือติดตั้งใน assessment นี้

ไฟล์ที่ **ไม่เสนอให้นำเข้า**: `install.sh`, `claude/CLAUDE.md`, `settings-snippet.json`, hooks ของ Claude ทั้งสามตัว, `card-worktree.sh`, `serve-worktree.py`, `port-listening.sh`, `context-size`, `scripts/blind-ref`, `scripts/check-commit-msg.mjs`, review docs ที่ผูก stack เดิม และโฟลเดอร์ที่ไม่มี skill file การประเมินนี้ยังไม่เสนอ import `tt-card-explain` หรือ `playwright-testing`; เลือกส่วนที่ใช้ได้ผ่านเจ้าของงานก่อน ห้ามคัดลอกทั้ง ZIP เป็น active skills

## แทนที่คำสั่ง Model และ hook ของ Claude อย่างไร

| ของเดิมใน pack | ข้อเสนอสำหรับ Orca |
| --- | --- |
| `Agent`, `Task`, `subagent_type`, `SendMessage`, `SubagentHandback` | ให้ coordinator ใช้ `orca orchestration worker-start` พร้อม spec file ที่ระบุ role path และ Files ownership; ถาม/ตอบผ่าน `ask`, `reply`; จบด้วย `worker_done` หนึ่งครั้งตาม preamble จริง ไม่คัดลอก terminal/task/dispatch IDs จากตัวอย่าง |
| `/plan-write`, `/plan-run`, `/card-hub` | ใช้เป็นชื่อ workflow ได้ แต่ไม่อ้างว่า slash command ติดตั้งแล้ว; dispatch ต้องบอกให้เปิด `.agents/skills/<name>/SKILL.md` โดยตรงและส่ง spec/plan path |
| `model: sonnet`, `model: opus`, การเพิ่ม tier ระหว่าง fix | เอา frontmatter และคำสั่ง escalation เหล่านี้ออกจาก role prompts (`ZIP!claude/skills/plan-run/SKILL.md:434–457`); ใช้ agent/model ที่ runtime และผู้ใช้เลือกอยู่ ไม่เดา provider ID หรือสลับ model เอง |
| `tools`, `permissionMode`, `memory: user`, `effort`, `skills`, `mcpServers` ใน agent YAML | แปลงเป็นข้อความระบุขอบเขตงานและสิทธิ์ใน brief; ไม่อ้างว่า YAML บังคับ permission ได้ใน Orca และไม่ทำ user memory กลาง; `skills` กลายเป็น explicit file paths (`ZIP!claude/agents/wolf-dev.md:1–11`, `ZIP!claude/agents/hawk-browser-tester.md:1–15`) |
| `AskUserQuestion`, `/add-dir`, `cd … && claude` | worker ถาม coordinator ตาม Orca preamble แล้วพักเมื่อเป็น blocker; ใช้ worktree/terminal ที่ Orca ส่งให้ ไม่เพิ่ม permission prompt ของ Claude (`ZIP!claude/skills/plan-write/SKILL.md:65–70,504–506`) |
| `rtk proxy git` และ Bash utilities | ใช้ `git` ผ่าน Node `execFile` หรือ PowerShell native; ไม่ต้องติดตั้ง rtk, awk, lsof, shasum หรือ shell toolchain (`ZIP!claude/skills/plan-run/scripts/review-package:29–51,70–75`) |
| `SubagentStop` / `PreToolUse` hooks | ไม่มีสมมติฐานว่า Orca รับ event schema ของ Claude; ใช้ explicit report validation ใน coordinator แทน (`ZIP!claude/settings-snippet.json:3–16`, `ZIP!claude/hooks/report-evidence.mjs:21–22,54–64`) |
| `pr-review-route.mjs` | ไม่ import: hook ตรวจ marker ของ `/tt-pr-review` ที่ไม่ได้อยู่ใน ZIP (`ZIP!claude/hooks/pr-review-route.mjs:7–22`); review local diff ทำได้โดยไม่มี PR ส่วน review PR จริงต้องเพิ่ม adapter ที่มี base/head, CI และ permission ชัดเจนก่อน |
| `context-size` | ไม่ port: อ่าน Claude session JSONL ใน home โดยตรง (`ZIP!claude/bin/context-size:2–10`); ใช้ brief/report ที่สั้นและ ledger เพื่อ resume แทนการเดา context API |

ต้องคง `.claude/settings.json:2–13` โดยเฉพาะ `SessionStart` ที่เรียก `.trail/hook.cjs` บรรทัด 8 และ timeout บรรทัด 9 ไว้ครบ ไม่เอา block hooks จาก ZIP ไปทับหรือเพิ่มโดยอัตโนมัติ รอบ implementation ที่เสนอนี้ไม่ต้องแก้ไฟล์ settings ดังกล่าวเลย ส่วน hook เดิมใช้ shell expression ของ Claude อยู่แล้ว; ไม่ยกมาเป็นคำสั่ง PowerShell และไม่ได้ทดสอบ hook ในรอบนี้

`report-evidence.mjs` เดิมยอมปล่อย report หลังปฏิเสธสองครั้ง (`ZIP!claude/hooks/report-evidence.mjs:17–19`) จึงไม่ใช่หลักฐานว่า check รันจริง adapter ควรแยก `reported`, `verified`, `failed`, `NOT RUN` และเก็บ log path/cwd/code snapshot; regex พบคำว่า EVIDENCE อย่างเดียวไม่เพียงพอให้บอกว่างานผ่าน

## รักษา worktree และทำงานร่วมกัน

1. ใช้ `git rev-parse --show-toplevel` และ `git worktree list --porcelain` เพื่อยืนยัน path จาก plan กับ checkout ที่ runtime ให้มา ห้าม derive path ด้วยการสมมติว่า parent ชื่อ `main` helper เก่าบังคับ layout และแนะนำย้าย repo (`ZIP!claude/bin/card-worktree.sh:60–69`) ซึ่งไม่ตรงกับ snapshot ของ Orca นี้
2. งาน specialist ใน checkout เดียวใช้ `--worktree current` พร้อม Files ที่ไม่ทับกัน แต่ละ role เป็น prompt ไม่ใช่ค่า `--agent wolf` เพราะ live help ระบุ `--agent` เป็น TUI เช่น `codex` หรือ `claude` หากงานอนาคตต้องแยก branch ให้ coordinator ใช้ Orca `new-child` หรือ `new-top-level` กับ repo/base ที่ตรวจแล้ว ไม่สร้างซ้อนด้วย `card-worktree.sh`
3. ให้ task เดียวมี owner ต่อ tracked file; ไม่ reset/stash/checkout/clean การเปลี่ยนแปลงของคนอื่น และไม่ stage ทั้ง repo pack เองใช้หลัก shared worktree และไม่ให้แต่ละ implementer สร้าง worktree แยก (`ZIP!claude/skills/plan-run/SKILL.md:409–427`) แต่การ commit ใน pack ต้องเปลี่ยนเป็นขั้นที่ coordinator จัดคิวเมื่อได้รับ authorization จริง
4. ไม่ clone `node_modules` ด้วย APFS `cp -c` และไม่คัดลอก local secrets/config (`ZIP!claude/bin/card-worktree.sh:24–31,49–57,276–299`) ให้รายงาน readiness เท่านั้น การอนุญาตติดตั้ง dependencies ไม่ได้เกิดจากการเปิด worker
5. plan ที่ต้องเก็บใน repo เสนอไว้ที่ `docs/superpowers/plans/<date>-<slug>.md` เพื่อคงเส้นทางจาก pack (`ZIP!claude/skills/plan-write/SKILL.md:16–17`) ไม่ต้องสร้าง directory นี้สำหรับงานที่ไม่ต้องเก็บ plan ค่าเริ่มต้นของ scratch/brief/report/ledger คือ `tmp/skills/<run-slug>/` และ browser evidence คือ `screenshots/qa/<task-slug>/<run>/` ภายใน checkout ที่ coordinator ระบุแน่นอน สอดคล้องกับ [QA artifact policy](qa.md#playwrighthawkreport-adapter) และ [UX pilot](ux.md#งานนำร่องที่เสนอ-หาอุปกรณ์แรก--ตรวจผู้ป่วย--เปิดแฟ้ม) ไม่เดาว่าเป็น sibling ชื่อ main
6. local run/task slug ใช้ชื่อจริงของงาน เช่น `skills-pack-pilot` หรือ `first-interaction` และระบุ `Ticket: none` เมื่อไม่มี ticket ไม่ต้องมี ClickUp ID ก่อนเขียน scratch หรือ evidence จริง ให้ตรวจ `git check-ignore -- <artifact-path>` จาก repo root; ถ้าไม่ ignored ให้หยุดเขียนและรายงานปัญหา การเลือกค่าเริ่มต้นในขอบเขตงานที่ได้รับมอบหมายไม่ต้องขออนุมัติ setup เพิ่ม บันทึก HEAD พร้อม working diff snapshot เพราะ HEAD อย่างเดียวไม่ครอบคลุมงานที่ยังไม่ commit
7. หากหลายงานต้องใช้ browser/shared port ให้ coordinator จัดคิวทีละ run ห้ามฆ่า listener ที่ไม่ทราบเจ้าของ ตัวอย่างใน pack ใช้ 3000/8000 (`ZIP!claude/skills/plan-write/SKILL.md:176–177`) แต่ repo นี้กำหนด Vite 3000 (`vite.config.ts:13–15`) จึงไม่สมมติว่ามี backend 8000 หรือ login

`.superpowers/sdd/<run-slug>/` และ `work-memory/<run-slug>/` เป็นทางเลือกสำหรับ legacy compatibility เท่านั้น หากเลือกใช้ภายหลัง ต้องกำหนด ignore สำหรับ path เหล่านั้นโดยชัดแจ้งและตรวจยืนยันก่อนเขียน ไม่ใช่ prerequisite ของเส้นทางค่าเริ่มต้นหรือเหตุให้แก้ `.gitignore` ในรอบนี้

ตัวอย่างสำหรับ coordinator ในรอบที่ได้รับอนุญาตให้ใช้ workers แล้วเท่านั้น: `orca orchestration worker-start --spec-file <brief-path> --worktree current --agent codex --keep-open --task-title <title> --json` ต้องใช้ path/title จริงและค่า agent ที่ environment รองรับ receipt เป็นแหล่ง worker/dispatch IDs; `--keep-open` ใช้เมื่อผู้ใช้ต้องการคงแท็บให้เห็น และไม่มี `--model` override ตัวอย่างนี้ไม่ได้ถูก execute

## Dependencies: อะไรเลือกใช้ได้ และอะไรทำให้งานติด

| รายการ | ผลต่อ workflow ที่ปรับแล้ว |
| --- | --- |
| Git, Orca และ Node | เป็นเงื่อนไขหลักของ adapter; รอบนี้ Git/Orca ใช้คำสั่งอ่านข้อมูลได้จริง Node ยังไม่ได้ตรวจ version หรือรัน helper ใหม่เพราะยังไม่ได้ implement |
| npm dependencies ของ CardioSim | ต้องพร้อมเฉพาะ checks ที่เลือกตาม scope; งานเอกสารไม่ต้องติดตั้ง npm/browser เพิ่ม manifest ประกาศ tsx/TypeScript/Playwright/Vite (`package.json:43–55`) แต่ manifest ไม่พิสูจน์ว่า install หรือ browser executable พร้อม ถ้าขาดสำหรับ required check ให้ `BLOCKED_ENV` ไม่ติดตั้งเองจากคำสั่งใน pack |
| Trail CLI และ graph cache | ยังขาดใน checkout นี้ จึงใช้ graph-assisted lookup/refresh ไม่ได้ แต่ไม่ block proposal หรือ pilot เอกสารเมื่อบันทึก fallback แล้ว เตรียม Trail เฉพาะเมื่อทดสอบส่วน graph integration ไม่บังคับเป็น setup ของทุกงาน |
| ClickUp MCP / ticket จริง | optional สำหรับ local spec; ถ้าผู้ใช้สั่งอ่านการ์ดจริงและเข้าถึงไม่ได้ถือว่า block เฉพาะงานนั้น ไม่สร้าง ID/AC ขึ้นแทน pack อ้าง ClickUp ไว้ที่ `ZIP!README.md:150` |
| `tt-pr-review`, `tt-git-ship`, `tt-write-thai` | ไม่มีใน ZIP ตาม `ZIP!README.md:133–144`; block workflow เดิมที่เรียกโดยตรง แต่ไม่ block local plan/review เมื่อแทนด้วย adapter ดังที่เสนอ ขั้น ship และการ post ภายนอกอยู่นอก pilot |
| `grilling` | มีชื่อเป็น dependency ในหลาย role (`ZIP!claude/agents/wolf-dev.md:8–10`, `ZIP!claude/agents/falcon-sa.md:8–10`) แต่ไม่มี entry ใน ZIP inventory; เอา implicit preload ออก ไม่ใช่ blocker ของบทบาทที่มี brief ครบ |
| `tt-db-inspect`, `tt-pii-redact`, `tt-annotated-screenshots`, `tt-diff-shots` | optional ตามงาน เป็น chain ที่ pack อ้างแต่ไม่ได้แนบ (`ZIP!README.md:88–90,144`) ไม่บังคับกับเกม local; ถ้างานต้องใช้ข้อมูลจริงแต่ไม่มีวิธีจัดการที่ได้รับอนุญาตให้หยุดเฉพาะส่วนนั้น |
| Claude Code, Bash, Python, rtk, .NET, pnpm, Vitest | ไม่ใช่ requirement ของ adapter นี้ ใช้ PowerShell/Node/npm และ runner ของ repo แทน; ไม่เพิ่ม dependency เพื่อให้ template เก่ารันได้ |
| Playwright MCP และ `secrets.env` | optional เพราะใช้ Playwright ของ repo หรือ browser tool ที่ runtime รองรับได้ ไม่มีเหตุผลให้ขอ credential ถ้า local game flow ไม่ต้อง login; ถ้า flow ต้อง auth แต่ไม่มี test account ให้ block เฉพาะ flow นั้น (`ZIP!README.md:151`, `ZIP!claude/agents/hawk-browser-tester.md:10–14,186–189`) |
| gh และ GitHub login | optional สำหรับ local assessment/checks; จำเป็นเฉพาะขั้นอ่าน PR/CI หรือ ship ที่ได้รับอนุญาต ไม่ต้อง login หรือ push ใน pilot (`ZIP!README.md:148`) |

## Minimal rollout และ acceptance checks ที่เสนอ

1. **เตรียม local assets:** เลือก subset จาก manifest ที่ต้องใช้ใน pilot แล้วเพิ่ม skill/role/template และ link จาก AGENTS โดยรักษา Trail block ไม่ต้องติดตั้งทุก role หรือ helper เพื่อเริ่มงานเอกสาร ตรวจ diff ว่าไม่มี global config, game change, dependency หรือ hidden install command; เปรียบเทียบ `.claude/settings.json` กับ baseline ให้ byte content เดิม ไม่ต้องแก้ `.gitignore` สำหรับค่าเริ่มต้น
2. **Dry run จาก local spec:** เลือกงานเอกสารขนาดเล็กหนึ่งงาน สร้าง brief/ledger ใต้ `tmp/skills/<run-slug>/` หลังยืนยัน ignore และเปิด specialist ผ่าน Orca ตาม authorization ของงานนั้น ตรวจว่า spec/plan/Files/role path ตรงกัน ใช้ local slug ได้โดยไม่มี ClickUp ID reviewer อ่านได้อย่างเดียว และ resume จาก ledger โดยไม่ dispatch งาน complete ซ้ำ
3. **ตรวจ helper ก่อนใช้จริง:** ให้ Node helper อ่าน fixture Markdown ที่มี Task heading ใน code fence, task ที่ไม่มีอยู่, path มีช่องว่าง/ไทย และ concurrent run สองชื่อ ตรวจ exit status และ UTF-8; review-package ต้องแสดง diff ของงานที่ยังไม่ commit และไฟล์ใหม่ที่อนุญาตได้ ไม่ตกหล่นเพราะใช้เฉพาะ commit range ตรวจ traversal/outside-workspace ถูกปฏิเสธและ output ไม่ชนกัน
4. **ตรวจ evidence contract:** report ที่อ้าง pass แต่ไม่มี output ต้องไม่ถูกนับ verified; `NOT RUN` ต้องไม่กลายเป็น pass; log failures และ filtered scope ต้องคงอยู่ reviewer failure/no report ไม่ใช่ clean review ตรวจว่าการแก้ code snapshot ทำให้ผลเดิมต้อง reverify ตามแนวคิด `ZIP!claude/skills/plan-run/SKILL.md:1065–1083`
5. **เชื่อม QA/UX ที่มีข้อเสนอแล้ว:** ใช้ matrix/requirements และ pseudocode จาก [qa.md](qa.md#gate-pseudocode-ที่เสนอ-ยังไม่ใช่-runner-ที่เปิดใช้) เพื่อ implement และทดสอบ runner ในรอบถัดไป เลือก `npm run typecheck`, `npm run test:game`, `npm run build` และ browser suites ตาม scope (`package.json:14–18`) ไม่เรียก Vitest/.NET หรือเพิ่ม lint framework งาน docs-only ใช้ scope/citation review และบันทึกเหตุผลที่ไม่เลือก app checks ตาม QA proposal ส่วน [ux.md](ux.md) มี checklist และ pilot acceptance พร้อมแล้ว ไม่ได้รอเอกสารจาก Viper/Panda และไม่อ้างว่ามี runnable gate หรือผลตรวจ UX ใหม่
6. **Pilot browser เฉพาะงานที่ต้องตรวจ UI:** ใช้ start command จาก repo และ URL/port ของ suite ที่ยืนยันแล้วตาม [ตาราง QA](qa.md#สภาพแวดล้อมและพอร์ตจริง) ตรวจ owner ของ port ก่อน reuse แยก automated headless regression ที่มีอยู่จาก visible manual acceptance ของ Hawk และใช้ [UX pilot](ux.md) เมื่ออยู่ใน scope เก็บ evidence ที่ `screenshots/qa/<task-slug>/<run>/` หลังยืนยัน ignore ถ้าเริ่ม service/เข้าถึง browser ไม่ได้ ให้ `BLOCKED_ENV` ไม่อ้าง PASS งานเอกสารไม่ต้องเปิด server/browser และไม่มีการเริ่ม server ใน assessment นี้

ตั้ง fix loop ของ adapter ให้ไม่เกินสามรอบตาม skill ตัวจริง (`ZIP!claude/skills/plan-run/SKILL.md:1224–1227`) แล้ว escalate ปัญหาที่ยังเปิด ไม่ให้ตัดสินว่าผ่านเพียงเพราะครบจำนวนรอบ README ของ pack กลับระบุห้ารอบและเพิ่ม model ในรอบ 4–5 (`ZIP!README.md:81–82`) จึงต้องแก้ความขัดแย้งนี้ก่อนเปิดใช้ ส่วน plan document review เป็นคนละ loop: สะอาดสองรอบติดหรือหยุดที่ห้ารอบพร้อมรายการค้าง (`ZIP!claude/skills/plan-write/SKILL.md:462–478`) การหยุด loop ไม่ใช่การ waive requirement

## สถานะตรวจจริงและสิ่งที่ยังค้าง

ทำจริงแล้ว: อ่าน AGENTS, ตรวจ graph availability หนึ่งครั้ง, อ่าน package/settings/ignore/Vite config, อ่าน entry ที่เกี่ยวข้องใน ZIP โดยไม่รัน installer, ตรวจ worktree/branch และอ่าน help ของ Orca worker-start

NOT RUN: typecheck, unit tests, build, browser tests, helper fixtures, hook validation, Trail build และ end-to-end pilot — specialist work ใน run นี้ทั้งหมดเป็น assessment ไม่มีผล pass ของ implementation checks เหล่านี้ ข้อเสนอ QA พร้อม gate pseudocode/requirements และ UX checklist ส่งแล้วที่ [qa.md](qa.md) กับ [ux.md](ux.md) ไม่มี blocker ที่ขวางการส่ง proposal; การเปิดใช้จริงยังต้อง implement/test local adapters และ QA runner ตาม subset ที่ coordinator เลือก และตรวจ readiness เฉพาะ runtime/browser/graph ที่งานนั้นต้องใช้ ไม่ต้องติดตั้งสิ่งเหล่านี้เพื่อจบ assessment
