<!-- trail:start -->
## Trail — repo context graph

This repo is indexed in `.trail/cache/`: small linked markdown nodes that explain each
system and carry exact file:line spans, kept in sync with the code through git.

For ANY task here — understanding how something works, finding where code lives,
or scoping a change — get context from the graph before grepping or opening
source files. Re-ask freely (it's cheap) and reuse literal identifiers you
already have (symbol, error string, file name) as the query. New to this repo?
Run `trail map` first — a token-budgeted orientation (dir clusters, hubs,
hotspots), no LLM, no key.

- Run `trail ask "<your question>" --source` → ranked nodes with the relevant
  code spans inlined (each hit's ≤8-line crux by default; `--full` for whole
  definitions when the crux isn't enough). Match the tool to the task shape:
  for understanding or editing, the top node IS the answer — cite its
  `covers:` file:line spans and edit straight from `--source`. For
  exhaustive tasks ("every occurrence / every caller of this pattern"), ranked
  results are top-N, not complete — run `trail grep "<literal>"` instead
  (exhaustive over indexed files, grouped by enclosing symbol), falling back
  to raw `grep -rn` only for unindexed files.
- `trail skeleton <file>` → every definition's signature + span, ~10× cheaper
  than reading the file; use it to skim an API surface.
- `trail callers <symbol>` gives precomputed, exact edges — who calls this.
  Add `--direction out` for what it calls, or `--depth N` to walk
  transitively for the full blast radius. For structural questions, skip
  ranking and use this directly.
- Or browse: `.trail/cache/INDEX.md` lists every node; follow the links.
- Monorepos and folders of multiple repos rank fairly across sub-projects —
  hits carry `[scope/]` labels naming which one they're from. Narrow with
  `trail ask "<task>" --in <scope>/` once you know where you're working.

If a returned span is truncated ("+N more lines"), open the file at that exact
range before finalizing. Only open source files when a node genuinely lacks a
needed detail, and then at the exact file:line the node points to — never
re-read whole files.

After big code changes, refresh the graph with `trail build` (deterministic,
no API key, $0).
<!-- trail:end -->

## CardioSim project skills

Use the project-local skills when their workflow fits the user's request:

- [cardiosim-plan-write](.agents/skills/cardiosim-plan-write/SKILL.md): scope a change from a local spec or ticket, with ownership and observable acceptance.
- [cardiosim-plan-run](.agents/skills/cardiosim-plan-run/SKILL.md): execute an agreed plan, using authorized Orca specialists and relevant project checks.
- [cardiosim-agent-report](.agents/skills/cardiosim-agent-report/SKILL.md): report actual commands, output, failures and checks not run.

Read [the integration guide](docs/skill-integration/README.md) for usage and [the pilot](docs/skill-integration/pilot.md) for the bounded two-case browser journey. Keep the Trail instructions above as the first context lookup; if the command or cache is unavailable, disclose that limitation and use focused documentation, configuration and source searches.

The QA gate entry point is `node scripts/skills/gate.mjs --help`. In a shared checkout, select owned files explicitly with repeatable `--file` flags. A dry run explains check selection; it does not prove those checks passed. Scratch and ledger default to ignored `tmp/skills/<run-slug>/`, browser evidence to `screenshots/qa/<task-slug>/<run>/`; verify ignore before writing artifacts. Browser suites run serially.

The user enabled automatic continuation after quota resets for this local workspace. If `tmp/skills/resume-state.json` and `tmp/skills/resume-handoff.md` exist, checkpoint an authorized task interrupted by a usage limit there: save the current scope, owned files, worker identities, remaining work and the provider's actual reset timestamp; set `complete=false`, `nextAttemptAt` to that timestamp and release the lease. Without a known reset time, defer at least one hour and disclose the estimate. On completion set `complete=true` and release the lease; leave the local scheduler enabled but idle for the next authorized task. Do not reactivate finished work, duplicate an active coordinator, infer new scope or bypass provider limits. These ignored local files may be absent in a fresh clone.
