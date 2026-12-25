---
name: cardiosim-plan-run
description: Execute a scoped CardioSim plan with file ownership, proportionate review, project checks, and evidence. Use when implementing an agreed plan, resuming its tasks, or coordinating authorized Orca specialists.
---

# Execute a CardioSim plan

Use English task instructions and Thai user-facing reports. Read the spec, plan, current authorization, and `AGENTS.md`; confirmed user instructions take precedence over the plan. Follow Trail guidance when available. If the CLI/cache is unavailable, disclose focused docs/config/search fallback rather than inventing graph results.

## Scope and progress

- Confirm the checkout/branch and inspect existing changes. Preserve others' work; use explicit file ownership. Stay in the current checkout unless isolation is needed and arranged through Orca. Do not relocate the repository or copy local secrets/dependencies from another worktree.
- Execute simple tasks directly. For work that needs durable handoffs, keep a brief/report and ledger at `tmp/skills/<run-slug>/`; record task owner/files, dependencies, status, questions, review findings, evidence, and HEAD plus working-diff identity. Resume from actual files and ledger; do not repeat completed work without a reason.
- Browser evidence defaults to `screenshots/qa/<task-slug>/<run>/`. Verify ignore with `git check-ignore -- <artifact-path>` before writing scratch or evidence. Use local slugs without ClickUp IDs. Neither legacy `.superpowers/sdd` nor `work-memory` is required.
- Do not infer permission for installs, global settings, commits, pushes, external posts, or service changes from a plan template. Continue already-authorized work without repeated approval requests; stop only dependent work when a genuinely unresolved decision blocks it.

## Delegation when appropriate and authorized

Read [roles.md](references/roles.md) only when selecting specialists. Delegation is optional; role labels are prompt responsibilities, not Orca agent IDs or permissions.

Before using Orca orchestration, fetch its installed guide once with `orca skills get orchestration` and follow that guide and the live worker preamble. A coordinator sends a self-contained spec with source/plan paths, owned files, constraints, acceptance, and report destination. Use the selected TUI agent, not `--agent wolf`; no model override unless the user selected it. Independent workers may share a checkout only with disjoint ownership.

- A dispatched worker uses its current Task/Dispatch identity. For a blocking question, use the preamble's `ask` and end the turn; Orca wakes it with the answer. A coordinator answers with `reply --id` when the answer is established.
- On a wake that requests `check`, run that command. Do not poll, watch, or scrape terminals for status. Follow command receipts and recovery instructions rather than retrying blindly.
- Send exactly one `worker_done` for the active dispatch after finishing, then end the turn. Finished work can report failing checks; distinguish that outcome from inability to complete the assignment. Pending CI/review must be disclosed, not silently treated as approval.

## Implement, review, and check

Implement ready tasks within scope. Keep failures visible and fix their causes with scoped changes. Use review proportional to risk: independent review is useful for substantial or consequential changes, while a small docs edit may need only a focused review. Do not impose universal review counts or model escalation. If findings remain unresolved, report their impact or the blocking decision; a loop ending does not make them pass.

The agreed gate interface is:

```text
node scripts/skills/gate.mjs [--area docs|workflow|engine|resume|layout|course|clinical|packaging|all] [--file repo-relative-path] [--dry-run] [--timeout-ms positive-integer] [--report repo-relative-json-path]
```

`--area` and `--file` are repeatable. No arguments selects current git changes; in a shared checkout use explicit owned files so another task's changes are not silently included. Report paths must be under ignored `tmp/` or `screenshots/`. The implemented gate's `--dry-run` returns exit 3 with `NOT_RUN` even when selection succeeds: this is expected selection-only behavior, not a broken invocation or real verification. Exit codes: 0 complete, 1 failed, 2 usage/config error, 3 inconclusive/environment (including dry-run). Unknown-file routing is inconclusive; do not relabel files as docs to bypass it.

The docs-only gate validates that local Markdown link file targets exist. It does not check anchors, external URLs, rendering, content correctness, or encoding. Scope, citation, content, and encoding review remain human/agent review; docs-only gate completion is neither that broader review nor an app test pass. See `docs/skill-integration/README.md` for the current quick-start and limits.

This interface was agreed while Viper's runner was in progress. Before first use, establish current implementation/readiness with `--help` and the coordinator's latest evidence; do not claim runner validation from this skill. If unavailable, report the limitation and use relevant established npm commands only when authorized and ready. Consult `docs/skill-integration/qa.md` for routing requirements and `docs/skill-integration/ux.md` for applicable acceptance; package scripts are the executable contract.

Run browser suites serially; honor each suite's actual port, server ownership, and artifact behavior. Separate existing headless regression from Hawk's visible manual acceptance. Do not kill someone else's listener. A missing required environment is blocked/inconclusive, not a skipped pass. Never automatically export clinical snapshots to make a stale check green; structural checks do not substitute for clinical expert approval.

Complete only when deliverables and relevant checks support the acceptance criteria, or explicitly report partial/blocked results. Reverify affected checks if the code snapshot changes. Use [cardiosim-agent-report](../cardiosim-agent-report/SKILL.md) for commands, output, failures, unrun checks, and the final handoff; do not turn a task's completion into an unsupported ship/merge claim.
