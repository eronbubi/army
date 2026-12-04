# army

Command an army of parallel agents from the main model.

```
/army <N> [--model haiku|sonnet|opus] [--write] [--squad K] [--words W] <mission>
```

Example:

```
/army 40 Check every file in src/ for unhandled promise rejections
```

## How it works

1. **General** (the main model in the chat) parses the arguments, scouts the project and writes N self-contained, non-overlapping orders.
2. **Confirmation**: below 50 soldiers the general shows the plan and launches. From 50 to 199 it asks one yes/no question in chat. From 200 on the user must reply with the number (for example `go 500`).
3. **Soldiers** (Haiku 5.5 by default, effort low) run through the Claude Code Workflow tool, one agent per order, each returning a structured report: `status`, `result`, `issues`, `files_changed`.
4. **Sergeants**: when there is more than one squad (default 25 soldiers per squad), one sergeant agent per squad condenses its soldiers' reports, so 1000 reports do not flood the general's context. Full soldier reports stay in the run's `journal.jsonl`.
5. The general checks the results, reports to the user, and can command a next wave based on what the first one found.

## Modes

- **Read-only** (default): soldiers may not change files or state.
- **`--write`**: every order lists the files it owns; the workflow script refuses the run if one file belongs to two orders.

## Limits

- 1-1000 soldiers per `/army` call.
- The workflow runtime allows at most 1000 agents per run, sergeants included, so one run takes at most 960 soldiers. Larger armies run in waves of at most 500, one workflow run per wave.
- At most `min(16, CPU cores - 2)` agents run at the same time (14 on a 16-core PC); the rest queue.
- Every soldier is a full agent and counts against the plan's usage limits. Measured on 2026-12-04: a test run of 6 Haiku soldiers and 2 sergeants used 652,345 subagent tokens in 14 seconds, about 80,000 tokens per agent, mostly system prompt and tool definitions. 1000 soldiers are therefore roughly 80 million tokens.
- Soldiers make mistakes: in the same test one of 6 soldiers reported 52 lines for a 73-line file (it counted non-empty lines). The general must spot-check results that matter.

## Files

- `commands/army.md`: the general's instructions.
- `workflows/army.js`: the workflow script (soldiers, squads, sergeants, limits, write-mode file ownership check).
- `bin/army-info.js`: prints the script path and the limits into the command.

## License

MIT, see [LICENSE](../../LICENSE).

## Install

```
claude plugin marketplace add "<path-to>/army-marketplace"
claude plugin install army@army-local --scope user
```
