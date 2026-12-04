<p align="center">
  <img src="assets/banner.svg" alt="/army: one general, many soldiers" width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-7c5cff?style=for-the-badge" alt="Claude Code plugin">
  <img src="https://img.shields.io/badge/soldiers-up%20to%201000-22d3ee?style=for-the-badge" alt="Up to 1000 soldiers">
  <img src="https://img.shields.io/badge/default%20model-Haiku%205.5-a78bfa?style=for-the-badge" alt="Default model Haiku 5.5">
  <img src="https://img.shields.io/badge/API%20key-not%20needed-10b981?style=for-the-badge" alt="No API key needed">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-f59e0b?style=for-the-badge" alt="MIT license"></a>
</p>

<p align="center">
  <b>Type one command. The model in your chat becomes a general,<br>splits the mission into orders and sends an army of parallel agents to carry them out.</b>
</p>

<p align="center">
  <a href="#-quick-start">Quick start</a> ·
  <a href="#-how-it-works">How it works</a> ·
  <a href="#-usage">Usage</a> ·
  <a href="#-safety">Safety</a> ·
  <a href="#-limits-and-cost">Limits and cost</a>
</p>

---

<sub>Illustrative session:</sub>

```text
/army 40 Check every file in src/ for unhandled promise rejections
```

```text
★ General   Scouted src/: 40 files, one order per file.
            40 Haiku soldiers · read-only · 2 squads. Launching.

  ▸ Soldiers   ████████████████████████████████████████  40/40
  ▸ Sergeants  ██                                         2/2

★ General   38 done · 2 partial · 0 failed
            7 unhandled rejections found, 5 confirmed by spot-check:
            src/api/client.ts:88, src/jobs/sync.ts:41, ...
            Send 7 soldiers to fix them? (yes / no)
```

## ✨ Features

| | |
|---|---|
| 🎖️ **The general stays in command** | The main model plans, writes self-contained orders, judges every report and decides on the next wave. |
| ⚡ **Massively parallel** | Up to 1000 soldiers per call, run through the Claude Code workflow runtime. |
| 🪖 **Sergeants per squad** | Every 25 soldiers get a sergeant that condenses their reports, so 1000 answers never flood the general's context. |
| 📋 **Structured reports** | Each soldier returns `status`, `result`, `issues` and `files_changed` as validated JSON. |
| 🔒 **Read-only by default** | Writing needs `--write`, and then every file belongs to exactly one soldier, enforced by the script. |
| 🛑 **Confirmation gates** | Big armies need your yes in chat; 200 and more need you to type the number. |
| 🌊 **Waves** | Armies above 960 run in waves, and later waves can be re-planned from what earlier waves found. |
| 🔑 **No API key** | Runs on your Claude Code plan through its built-in workflow runtime. |

## 🚀 Quick start

```bash
claude plugin marketplace add eronbubi/army
claude plugin install army@army-local --scope user
```

Restart Claude Code, then:

```text
/army 10 Summarize what each folder in this repo is for
```

## 🧠 How it works

```mermaid
flowchart TD
    U([You]) -->|"/army 300 mission"| G["★ General<br/>main model in the chat"]
    G -->|scout the project| P[Write N self-contained orders]
    P --> C{N ≥ 50?}
    C -->|yes| Q[Ask you in chat]
    C -->|no| W
    Q -->|go| W[Workflow run]
    W --> S1[Squad 1<br/>25 Haiku soldiers]
    W --> S2[Squad 2<br/>25 Haiku soldiers]
    W --> S3[Squad …<br/>25 Haiku soldiers]
    S1 --> R1[Sergeant 1]
    S2 --> R2[Sergeant 2]
    S3 --> R3[Sergeant …]
    R1 & R2 & R3 --> G2["★ General<br/>spot-checks and reports"]
    G2 -->|next wave?| P
    G2 --> U

    classDef general fill:#1e1b4b,stroke:#a78bfa,color:#e9d5ff
    classDef soldier fill:#0b2530,stroke:#22d3ee,color:#e0f2fe
    class G,G2 general
    class S1,S2,S3,R1,R2,R3 soldier
```

1. **Parse.** The general reads `N`, the flags and the mission.
2. **Scout and plan.** It looks at the project and writes exactly N orders that do not overlap and need no chat context. If the mission only splits into fewer useful pieces, it uses fewer soldiers and tells you why.
3. **Confirm.** Depending on N, it launches right away or asks you first.
4. **Deploy.** One workflow agent per order; at most about 14 run at once on a 16-core PC, the rest queue.
5. **Condense.** One sergeant per squad merges its soldiers' reports and keeps their ids.
6. **Judge and report.** The general spot-checks what matters, reports done / partial / failed / missing, and proposes a next wave if needed.

## 🎮 Usage

```text
/army <N> [--model haiku|sonnet|opus] [--write] [--squad K] [--words W] <mission>
```

| Option | Default | Meaning |
|---|---|---|
| `N` | `10` | Number of soldiers, 1-1000 |
| `--model` | `haiku` | Soldier model: `haiku`, `sonnet` or `opus` |
| `--write` | off | Soldiers may change the files their order owns |
| `--squad K` | `25` | Soldiers per sergeant, 5-100 |
| `--words W` | `150` | Maximum words in each soldier's result, 20-1000 |

### Example missions

```text
/army 30 Review every React component in src/components for accessibility problems
/army 100 Write one unit test file per module in lib/, each in tests/<module>.test.ts --write
/army 20 --model sonnet Compare the 20 open-source licenses in licenses/ and list their obligations
/army 500 Translate each of the 500 strings in i18n/en.json into German, one string per soldier
```

## 🔒 Safety

| Army size | What happens |
|---|---|
| 1-49 | The general shows the plan and launches. |
| 50-199 | The general shows the plan and the cost note, then waits for your **yes**. |
| 200-1000 | You must reply with the number, for example **`go 500`**. Anything else does not launch. |

- **Read-only** is the default: soldiers may not create, change or delete files or run commands that change state.
- With **`--write`**, every order lists its files, and the script refuses the run if a file belongs to two orders.
- Soldiers never commit, push, install or delete.
- The general treats soldier reports as claims and spot-checks the ones that matter before reporting.

## 📊 Limits and cost

| | |
|---|---|
| Soldiers per `/army` call | 1-1000 |
| Agents per workflow run | 1000, sergeants included, so at most 960 soldiers per run |
| Larger armies | waves of at most 500, one workflow run each |
| Running at the same time | `min(16, CPU cores - 2)`, the rest queue |

> [!WARNING]
> Every soldier is a full agent with tools and counts against your Claude plan's usage limits.
> In a measured test run, 6 Haiku soldiers and 2 sergeants used **652,345 tokens** in 14 seconds, about **80,000 tokens per agent**, mostly system prompt and tool definitions.
> **1000 soldiers are therefore roughly 80 million tokens.** Start small.

> [!NOTE]
> Soldiers make mistakes. In the same test, one of 6 soldiers reported 52 lines for a 73-line file because it counted only non-empty lines. That is why the general spot-checks.

## 📁 Repository layout

```text
.claude-plugin/marketplace.json   marketplace definition (army-local)
plugins/army/
├── .claude-plugin/plugin.json    plugin manifest
├── commands/army.md              the general's instructions for /army
├── workflows/army.js             workflow script: soldiers, squads, sergeants, limits
└── bin/army-info.js              prints the script path and limits into the command
assets/banner.svg                 the banner above
```

## ❓ FAQ

**Does it need an Anthropic API key?**
No. It runs through Claude Code's built-in workflow runtime on your plan.

**Why not all 1000 at exactly the same time?**
Claude Code caps how many workflow agents run at once. All 1000 still run; they queue and the army finishes in waves.

**Can soldiers talk to each other?**
No. Each soldier sees only the mission and its own order. Coordination is the general's job, between waves.

**Can I use stronger soldiers?**
Yes: `--model sonnet` or `--model opus`. They cost more usage per soldier.

## 📜 License

[MIT](LICENSE) © 2026 eronbubi
