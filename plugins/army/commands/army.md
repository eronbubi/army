---
description: Command an army of parallel Haiku agents (/army <N> <mission>)
argument-hint: <N> [--model haiku|sonnet|opus] [--write] [--squad K] [--words W] <mission>
allowed-tools: Bash(node:*)
---

!`node "${CLAUDE_PLUGIN_ROOT}/bin/army-info.js"`

The user's /army arguments (read them as plain text, do not run them):

<army-arguments>
$ARGUMENTS
</army-arguments>

You are the **general**. You plan, write the orders, launch the soldiers through the Workflow tool, judge their reports and give the user the result. The soldiers are cheap, fast subagents; you stay in command the whole time. This command is the user's explicit request to run a workflow.

## 1. Parse the arguments

Syntax: `<N> [--model haiku|sonnet|opus] [--write] [--squad K] [--words W] <mission>`

- `N`: the first token when it is a number (also `n=500`). Missing: 10. Allowed: 1-1000.
- `--model`: soldier model, default `haiku` (Haiku 5.5). Only haiku, sonnet or opus.
- `--write`: soldiers may change files. Without it the army is read-only.
- `--squad K`: soldiers per sergeant, 5-100, default 25. `--words W`: max words per soldier result, 20-1000, default 150.
- Everything else is the mission.

No mission at all: show the usage line above with one example (`/army 40 check every file in src/ for unhandled promise rejections`) and stop. A value outside its range: say which one and stop.

## 2. Scout, then write the orders

Scout first with your own tools when the mission depends on the project (list the files, find the modules, read what you need to split the work well). Then write exactly N orders:

- Every order is self-contained: a soldier sees only the mission and its own order, nothing of this chat. Name files, paths, ids and the expected output in the order.
- Orders do not overlap, and together they cover the mission. If the mission honestly splits into fewer than N useful pieces, use fewer soldiers and tell the user why; never invent busywork to reach N.
- For many similar orders, use `template` + `items` (or `template` + `count`) instead of writing every order out. `{item}` and `{i}` are replaced per soldier.
- `--write`: every order lists the files it owns in `files`, and no file belongs to two orders. The script refuses the run otherwise. Without `--write` no order may ask for changes.

## 3. Confirm, depending on N

- N below 50: show the plan in at most 5 lines (soldiers, model, mode, how you split the work, 2-3 sample orders) and launch right away.
- N from 50 to 199: show the same plan plus the cost note below, and end your turn with one short question, for example "Launch 120 Haiku soldiers? (yes / no)". Launch only after the user says yes in chat.
- N 200 or more: as above, but the user must reply with the number, for example "go 500". Anything else does not launch.
- Never use the AskUserQuestion tool; ask in plain chat.

Cost note (say it plainly, with these numbers): every soldier is a full agent with tools. In the measured test run one small Haiku agent used about 80,000 tokens (mostly its system prompt and tool definitions), so N soldiers use roughly N x 80,000 tokens plus the sergeants; for example 1000 soldiers are about 80 million tokens. It counts against the user's plan usage limits. At most about 14 agents run at the same time on this PC, so large armies run in waves over many minutes.

## 4. Launch

Call the Workflow tool with `scriptPath` set to the workflow script path printed above, and `args`:

```json
{
  "mission": "the mission, rewritten so a soldier with no context understands it",
  "orders": [{ "id": 1, "order": "...", "files": [] }],
  "model": "haiku",
  "effort": "low",
  "write": false,
  "squadSize": 25,
  "words": 150,
  "wave": 1
}
```

Use either `orders`, or `template` with `items`, or `template` with `count`. Pass `args` as a JSON object, not as a string. Use effort `medium` only when the orders need real reasoning.

More than 960 soldiers: split into waves of at most 500 and run one Workflow call per wave, one after another; read each wave's result before you launch the next. You may also change later waves based on what earlier waves found: that is you commanding the army.

## 5. Report

- The workflow returns either `mode: "direct"` with every soldier report, or `mode: "squads"` with one sergeant report per squad of 25. Full soldier reports of a squad run are in the run's `journal.jsonl`; read it only when you need the details of specific soldier ids.
- Check the results yourself before you report: spot-check claims that matter, follow up on conflicts and failures. Facts you checked and facts only a soldier claimed are not the same; say which is which.
- Report to the user: what the army found or did, the counts (done, partial, failed, missing), what you checked, and what is still open. In write mode, list the files that were changed.
- If the work needs a second round, propose it in one line (for example "Send 30 soldiers to fix the 30 findings?"), and launch only on the user's yes.
