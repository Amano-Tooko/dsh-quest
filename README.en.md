# dsh-quest

<p align="center">
  <img src="assets/dashboard-tasks.png" alt="dsh-quest console" width="760">
</p>

<h3 align="center">dsh-quest — a task workflow for AI</h3>

<p align="center">
Give any MCP client (Claude Code / Codex / Cursor / DSH…) a task-execution lane: commands run in a detached background process,<br>
the machine checks your success criterion when they finish, and a receipt goes back to the session that dispatched the task.
</p>

<p align="center">
  <sub>Also search: AI task queue · background jobs · MCP workflow · long-running agent tasks · task orchestration</sub>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> &nbsp;·&nbsp;
  <a href="README-MCP.md">MCP guide</a> &nbsp;·&nbsp;
  <a href="https://www.npmjs.com/package/dsh-quest-service">npm</a> &nbsp;·&nbsp;
  <a href="docs/ARCHITECTURE.md">Architecture</a> &nbsp;·&nbsp;
  <a href="PLAN-TEMPLATE.md">Plan format</a>
</p>

<p align="center">
  <sub>
    <strong>English</strong> ·
    <a href="README.md">简体中文</a>
  </sub>
</p>

[![version](https://img.shields.io/github/v/tag/Amano-Tooko/dsh-quest?label=version&sort=semver)](https://github.com/Amano-Tooko/dsh-quest/releases) [![npm](https://img.shields.io/npm/v/dsh-quest-service)](https://www.npmjs.com/package/dsh-quest-service) [![Dsh Quest MCP on mcprush](https://mcprush.com/badge/dsh-quest-mcp/score.svg)](https://mcprush.com/to/dsh-quest-mcp?ref=badge)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-amano-tooko-dsh-quest-a95ab611/badge.svg)](https://www.tensorblock.co/mcp/servers/github-amano-tooko-dsh-quest-a95ab611)


---

## What it gives you

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <strong>1. Long tasks off your terminal</strong><br><br>
      Training, simulation and builds run in detached background processes — the chat turn is never blocked, and the process survives the session exiting.
    </td>
    <td width="50%" valign="top">
      <strong>2. Machine-verified acceptance</strong><br><br>
      Declare the success criterion up front (keyword / artifact / metric); the judge enforces it at the end instead of trusting the model's self-report.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>3. Multi-node pipelines</strong><br><br>
      <code>after</code> for dependencies, <code>when</code> for conditional branches; intent nodes let you declare work before the code exists.
    </td>
    <td width="50%" valign="top">
      <strong>4. Receipts to the right session + console</strong><br><br>
      Whoever dispatched a task gets its receipt; the console shows the task roadmap, what is running, and each node's status / verdict / duration.
    </td>
  </tr>
</table>

---

## More highlights

- **Multi-agent collaboration** — spawned child conversations push large stages with a bounded brief contract; failed nodes get a budgeted minimal `auto_fix`.
- **Experiment ledger & environment fingerprint** — every terminal state appends a record (command, lane, interpreter version + git HEAD, verdict); query "what did we try, what came out" after any page flip.
- **Runtime guards** — `watch_rules` watch NaN/OOM (optional kill), `progress_minutes` pushes progress, five-level verdict, timeout guard.
- **Reboot recovery** — tasks cut off by a machine restart are detected; with `resume_on_boot` they can be resumed.
- **Provider-agnostic notifications** — bridge / webhook (Telegram / DingTalk / Feishu / WeCom / ntfy templates included).
- **[Codex receipts](README-MCP.md#codex)** — Query results by job ID or opt in to queue updates in the originating thread. Resume is best effort.
- **23 MCP tools, including optional Codex roles** — Claude Code / Codex / ZCode / Cursor can all drive it; the quest engine itself needs no model at all.

## Quick start

- **Any MCP client (Claude Code / Cursor / Codex / ZCode …)**: see [README-MCP.md](README-MCP.md).
- **GUI installer**: `npx dsh-quest-service install` (browser wizard, mirror-accelerated for China).
- **From source (DSH plugin / service ops)**: see "Manual setup" below.

### First run (5 minutes)

1. Install: `npx dsh-quest-service install` (or the `mcpServers` config from README-MCP.md).
2. Confirm you can see the quest tools in your AI client (`quest_run`, `quest_plan`, `quest_log`, …).
3. Create a `hello.py` containing `print("hello")` and tell the AI:

   > use quest_run to run `python hello.py`, success keyword `hello`

   Open http://127.0.0.1:3110/dashboard — you should see the task, its verdict (ok) and the log tail.
4. Multi-step work: `quest_plan` writes a task line (`---node: id---` blocks) and `after:` chains dependencies.
5. Paste [README-MCP.md](README-MCP.md)'s "usage discipline" into your `AGENTS.md` / `CLAUDE.md` — or generate it:
   `node tools/gen-agents-md.mjs` (add `--force` to overwrite an existing file).
6. Validate a plan before submitting: `node tools/plan-lint.mjs plan.md` — errors on missing `success`, unknown `after` targets, cycles, suspicious `when`; warnings for missing `handoff` / `expect_minutes`.

## Task line format

```markdown
# Task line: <one sentence about what is being verified>
workspace: <abs path>

---node: train---
command: <python abs path> train.py --lr 1e-4
cwd: <working dir>
expect_minutes: 240          # timeout guard = 2x
after: gen-data              # dependency: auto-run after upstream succeeds
success: log tail contains "training complete" and produces model.pt
auto_fix: true
fix_budget: 2
handoff: |
  verify X under condition Y;
  watch val_loss, healthy < 1e-3;
  OOM prints batch retry first...
```

Full field reference and a five-stage research pipeline skeleton: [PLAN-TEMPLATE.md](PLAN-TEMPLATE.md). Design notes: [docs/DESIGN.md](docs/DESIGN.md).

## Architecture

Runtime topology and the layered governance model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) ·
`docs/architecture.svg` · plan-node traceability: `docs/plan-node-trace.png`.

## Manual setup (from source)

Requires Node.js ≥ 20. **DSH is not required** — quest runs standalone (mechanical mode); DSH is only needed for optional task summaries and auto-fix.

```bash
git clone https://github.com/Amano-Tooko/dsh-quest.git && cd dsh-quest
node server.mjs                # service starts: dashboard http://127.0.0.1:3110/dashboard
# MCP server: node mcp-server.mjs (stdio; wire it into any MCP host)
```

Then edit `~/.dsh/quests/quest-config.json` (notification sink; off by default) and restart the service.
For DSH: link/copy `dsh-plugin/` into your profile and add `"dsh-quest"` to `dsh.profile.bundles`; copy `presets/quest-worker` and `presets/quest-fixer` into `~/.dsh/.agent-presets/`.

## Listing

- Glama: https://glama.ai/mcp/servers/Amano-Tooko/dsh-quest
- Official MCP Registry: `io.github.Amano-Tooko/dsh-quest`
- npm: https://www.npmjs.com/package/dsh-quest-service

## Related

- [cae-lanes](https://github.com/Amano-Tooko/cae-lanes) — automation lanes for COMSOL / Abaqus / Creo (MCP).
- [paper-fetch-mcp](https://github.com/Amano-Tooko/paper-fetch-mcp) — full-text paper fetching for AI research.

## License

[MIT](LICENSE)

If this project is useful, a star helps others find it.
