# Plan: PowerShell docs-only quick-start

Source: approved Orca dispatch `ctx_edbee6b0b636`, task `task_a097e46d875d`, 2026-12-20: “ปรับ quick-start ของ skill-integration ให้ developer ใหม่รู้วิธีรัน docs-only gate จาก PowerShell และหา report ที่ได้”. This is a documentation task; the browser pilot in [pilot.md](pilot.md) is separate.

Checkout: current Orca workspace `C:/Users/USER/orca/workspaces/cardiosim-heart-hero/oarfish`, branch `integrate-skills-pack`, starting HEAD `f3a59c8d36283f1d620a9b2911a39bd5280d52d9`. Shared checkout already has integration changes; preserve them. Trail CLI and `.trail/cache/INDEX.md` are unavailable, so use focused documentation/configuration and gate source reads.

Owner: dispatched forward-testing worker, executing directly without helper workers. Exclusive owned files: [README.md](README.md) (edit) and this `pilot-plan.md` (create). Other workers own scripts, skills, QA/UX documents and the browser pilot.

1. Inspect AGENTS.md, the three project skills, integration docs, package scripts and current gate help/source. Establish actual supported flags and report behavior before documenting them. Dependency: the gate must support help, explicit file selection, dry-run and JSON reports; if readiness blocks execution, ask the coordinator and pause dependent work.
2. Update README with copyable PowerShell commands from repo root: explicit owned files, unique ignored report paths, dry-run, real docs gate, immediate native exit capture, and reading/finding JSON. Replace stale implementation status with bounded observed capability. Routine local edits and validation are already approved.
3. Run the documented dry-run and real gate against both owned files. Review scope, citations, local links and UTF-8 Thai text. Record exact commands, native exits, copied summaries and file hashes in verified ignored `tmp/skills/forward-test/`. Report skill ambiguities and unrun checks honestly in Thai.

Acceptance: a new developer can identify prerequisites and repo root, select only owned docs, distinguish dry-run exit 3 from a real result, find/read the uniquely named report and interpret exit codes. The dry-run must select only `markdown`; the real gate must complete that check with no missing local targets. Manual review must cover report limitations, PowerShell syntax, existing links and readable Thai. These checks establish documentation scope only.

Out of scope: app/global configuration/dependency changes, installs, browser/server startup, commits, pushes, and edits outside the two owned tracked files. App typecheck/unit/browser/build/clinical checks are not applicable to this docs-only change and will be listed as NOT RUN. No browser journey is required because application behavior and UI are unchanged. No open product decisions; JSON field names and exit behavior come from the current gate rather than assumptions from proposal documents.
