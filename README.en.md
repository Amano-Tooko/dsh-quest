<h1 align="center">dsh-quest</h1>

<h3 align="center">A reliable task execution layer for the AI agents you already use</h3>

<p align="center">
  Run builds, tests and batch jobs in the background. Quest checks each step against your criteria.<br>Quest runs locally, supports MCP and shows progress, logs and results for each step in the dashboard.
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> &nbsp;·&nbsp;
  <a href="#demo">Dashboard</a> &nbsp;·&nbsp;
  <a href="PLAN-TEMPLATE.md">Plan example</a> &nbsp;·&nbsp;
  <a href="README-MCP.md">MCP guide</a> &nbsp;·&nbsp;
  <a href="https://github.com/Amano-Tooko/dsh-quest/issues">Issues</a>
</p>

<p align="center">
  <sub><strong>English</strong> · <a href="README.md">简体中文</a></sub>
</p>

<p align="center">
  <a href="https://github.com/Amano-Tooko/dsh-quest/releases"><img alt="version" src="https://img.shields.io/github/v/tag/Amano-Tooko/dsh-quest?label=version&amp;sort=semver"></a>
  <a href="https://www.npmjs.com/package/dsh-quest-service"><img alt="npm" src="https://img.shields.io/npm/v/dsh-quest-service"></a>
  <a href="https://registry.modelcontextprotocol.io/v0.1/servers/io.github.Amano-Tooko%2Fdsh-quest/versions/latest"><img alt="Official MCP Registry: io.github.Amano-Tooko/dsh-quest" src="https://img.shields.io/badge/MCP%20Registry-listed-237d54"></a>
  <br>
  <a href="https://glama.ai/mcp/servers/Amano-Tooko/dsh-quest"><img alt="Glama score" src="https://glama.ai/mcp/servers/Amano-Tooko/dsh-quest/badges/score.svg"></a>
  <a href="https://mcprush.com/to/dsh-quest-mcp?ref=badge"><img alt="Dsh Quest MCP on mcprush" src="https://mcprush.com/badge/dsh-quest-mcp/score.svg"></a>
  <a href="https://www.tensorblock.co/mcp/servers/github-amano-tooko-dsh-quest-a95ab611"><img alt="Indexed on TensorBlock MCP Index" src="https://mcp-index.tensorblock.co/v1/servers/github-amano-tooko-dsh-quest-a95ab611/badge.svg"></a>
</p>

---

## Why Quest

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <strong>Background jobs and checkpoints</strong><br><br>
      Training, simulations and builds keep running after you close the chat. After a reboot, jobs that support checkpoints can resume from the last save.
    </td>
    <td width="50%" valign="top">
      <strong>Dependencies and conditional branches</strong><br><br>
      After a simulation, Quest checks the data. Set the workflow to start training if the checks pass or rerun missing cases if they fail.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Automatic checks and repairs</strong><br><br>
      Even after a clean exit, Quest checks the logs, files or metrics you specify. Enable automatic repairs to retry failed tasks within a set limit.
    </td>
    <td width="50%" valign="top">
      <strong>Agent roles and permissions</strong><br><br>
      Set permissions per agent and route receipts back to the assigning chat. The task ledger shows who assigned each job, who ran it and whether it passed.
    </td>
  </tr>
</table>

---

<a id="demo"></a>

## Inside the dashboard

<p align="center">
  <a href="assets/dashboard-tasks.png"><img src="assets/dashboard-tasks.png" alt="Quest dashboard showing task status, verdicts and logs" width="100%"></a>
</p>

Suppose a batch of 50 simulations produces 50 files. One case might still be missing if another ran twice. Add a step that checks case IDs against the expected list, then run training only if that check passes.

---

## Quick start

Use Node.js 20 or later and npm. Choose one setup path.

| Client | Setup |
| --- | --- |
| **DeepSeek Harness (DSH)** | Run `npx dsh-quest-service install` and select components in the [browser wizard](assets/installer.png). [Manual setup](#manual-setup-from-source). |
| **Codex** | Use the script below to install the workflow plugin, Skill and MCP server. |
| Other MCP clients | Configure `mcpServers` using the [MCP guide](README-MCP.md). |

### Install from source for Codex

You need Git and a Codex CLI with `codex plugin` support. If you have a checkout, start at `npm ci` in the repository root.

```sh
git clone https://github.com/Amano-Tooko/dsh-quest.git
cd dsh-quest
npm ci
node tools/install-codex.mjs
codex mcp get quest
```

**Keep the checkout after installation.** The installer preserves existing Quest MCP settings. Check that the last command points to this checkout’s `mcp-server.mjs`. Use `quest_wait` to retrieve results or [enable thread receipts](README-MCP.md#codex).

### First run (5 minutes)

Start a new session, check that `quest_run`, `quest_plan` and `quest_log` are available, then try this prompt.

> Use quest_run in this workspace to run `node -e "console.log(42)"` with 42 as the success keyword. Show me the verdict and log when it finishes.

Open the [local dashboard](http://127.0.0.1:3110/dashboard). Look for `42` in the log and an `ok` verdict.

---

## More

- **Guides** · [User guide](docs/GUIDE.md) · [Roles and approvals](docs/CODEX-GOVERNANCE.zh-CN.md) · [Workspace templates](templates/) · [Artifacts](docs/ARCHIVE.md)
- **Development** · [Architecture](docs/ARCHITECTURE.md) · [Design notes](docs/DESIGN.md) · [Changelog](CHANGELOG.md)
- **Related projects** · [cae-lanes](https://github.com/Amano-Tooko/cae-lanes) · [paper-fetch-mcp](https://github.com/Amano-Tooko/paper-fetch-mcp) · [mcp-libre](https://github.com/Amano-Tooko/mcp-libre) · [qq-bridge-work](https://github.com/Amano-Tooko/qq-bridge-work)
- 🎄 [Your year in Quest](tree/README.md)
- **License** · [MIT](LICENSE)

If Quest helps your workflow, give it a star or share your use case in [Issues](https://github.com/Amano-Tooko/dsh-quest/issues).

<details>
<summary><strong>Plan syntax, architecture and manual setup</strong></summary>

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

</details>

<details>
<summary><strong>Star history</strong></summary>

<p align="center">
  <a href="https://www.star-history.com/#Amano-Tooko/dsh-quest&amp;Date"><img src="https://api.star-history.com/svg?repos=Amano-Tooko/dsh-quest&amp;type=Date" alt="dsh-quest GitHub star history" width="760"></a>
</p>

</details>
