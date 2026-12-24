---
name: cardiosim-agent-report
description: Report CardioSim work and verification with exact commands, output, failures, and unrun checks. Use for implementation handoffs, QA or browser results, and summaries that make validation claims.
---

# Report evidence

Write the user-facing report in Thai; keep commands, identifiers, and copied output exact. Lead with the observed outcome, changed files, acceptance coverage, and remaining issues. Match the runtime's handoff format, including Orca's current worker preamble when dispatched.

For every validation claim, include an `EVIDENCE` block with the real working directory, command in execution order, native exit code, and copied summary lines. Link longer raw logs/artifacts when available. For example, use this shape with actual values:

```text
EVIDENCE
cwd: absolute repository path
$ exact command executed
exact summary lines from stdout/stderr
exit: actual native exit code
NOT RUN: required check · specific reason
```

- State the selected files, suite/filter, environment, and HEAD plus relevant working-diff identity. A result applies to the snapshot tested; changes afterward may require rechecking.
- Preserve failures, skipped/cancelled/todo results and error names. A later successful retry does not erase an earlier failure; explain what changed. A command that merely finds a tool proves availability, not application correctness.
- Copy test totals from the runner without combining separate runs or counting nested tests twice. Browser scripts without totals get their completion result and exit code, with test count unknown; never invent assertion counts. `--dry-run` proves selection only.
- `SKIPPED` means not applicable to scope, or an explicitly permitted omission with its reason. A required check blocked by dependencies, timeout, missing summary or environment is `INCONCLUSIVE`/`BLOCKED_ENV` or `NOT RUN`, not a skipped pass. Report gate exits faithfully: 0 complete, 1 failed, 2 usage/config, 3 inconclusive/environment. Docs-only completion does not establish runtime behavior.
- Separate observations from historical results. Cite historical source/date and describe its limits; do not present old screenshots, reports, or another worker's claims as a new run. Findings from reading cite `file:line`; UI findings include steps and observed state when checked, otherwise label them unverified.
- Plans and read-only assessments need no synthetic success evidence. List required checks not run and why. Clinical snapshot consistency is not expert approval.

Write scratch/logs to `tmp/skills/<run-slug>/` and browser evidence to `screenshots/qa/<task-slug>/<run>/` when a file report is useful. Check `git check-ignore -- <artifact-path>` before writing, retain separate run/round artifacts, and omit secrets or real learner information. A local slug needs no ClickUp ID.

End with remaining failures, blockers or limitations and the next responsible owner. Do not claim complete acceptance, regression coverage, installation, or release unless the evidence and assignment support it. This evidence contract is explicit; it does not install or depend on a Claude hook.
