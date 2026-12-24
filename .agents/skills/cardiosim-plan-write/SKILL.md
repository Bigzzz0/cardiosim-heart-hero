---
name: cardiosim-plan-write
description: Plan a scoped CardioSim change from a local specification or ticket, with task ownership, dependencies, observable acceptance, and relevant checks. Use when implementation needs a written plan or task handoff.
---

# Plan a CardioSim change

Write agent instructions in English and user-facing summaries in Thai. Work within the user's current scope and authorization; do not ask again for decisions already supplied.

## Gather context

- Read the repository's `AGENTS.md`. Use Trail first when available: `trail map` for orientation, `trail ask "<question>" --source` for a scoped change, and `trail callers` or `trail grep` for structural or exhaustive questions. Read any truncated span before relying on it.
- If Trail or `.trail/cache/INDEX.md` is unavailable, state that limitation and use focused docs/config reads and literal searches. Do not invent graph results. This project's initial integration assessment found both unavailable; check current availability rather than treating that snapshot as permanent.
- Accept a local spec or an accessible ticket. Preserve exact requirements and their source; a local task slug needs no ClickUp ID. Separate confirmed requirements, proposed decisions, assumptions, and open questions. Ask only for missing information that materially blocks a correct plan.
- Inspect the relevant code and package scripts before specifying changes or checks. CardioSim uses React/TypeScript/Phaser/Vite, `tsx --test`, and Playwright; do not assume Vitest, a backend, online accounts, or a lint script.

## Make the plan proportional

For a small change, a short task list is enough. For a substantial handoff, save a Markdown plan at the agreed location, with the spec path, goal, checkout/branch, constraints, and out-of-scope work. Use the current checkout unless isolation is needed; preserve Orca's existing layout and let its coordinator arrange worktrees.

For each task record:

- Owner and exact files to create/change/delete, including tests. Avoid concurrent ownership of the same file.
- Dependencies and interfaces that later tasks consume; omit ceremony when there is only one task.
- Observable acceptance tied to the requirement, with relevant commands or manual steps and expected outcomes. Proposed UX improvements remain proposals until accepted as requirements.
- Checks appropriate to the change. Docs-only work needs scope, citation, link, and encoding review rather than app dependencies. Runtime changes need the applicable existing suites; do not prescribe tests that merely mirror implementation.

For user-visible changes, include a bounded browser journey with URL, preconditions, inputs, expected results, and evidence. Consult `docs/skill-integration/qa.md` for check selection and `docs/skill-integration/ux.md` for UX acceptance when relevant; distinguish their design proposals from implemented tooling or observed results.

Use `tmp/skills/<run-slug>/` for scratch/ledger and `screenshots/qa/<task-slug>/<run>/` for browser evidence. Verify `git check-ignore -- <artifact-path>` from the repo root before writing; if it is not ignored, stop that artifact write and report the issue. No new ignore configuration or ClickUp setup is required for these defaults.

Finish with the plan path or inline tasks, proposed decisions, and blockers in Thai. Planning does not imply tests ran or implementation started. When execution is requested, hand off to [cardiosim-plan-run](../cardiosim-plan-run/SKILL.md) with the spec and task scope.
