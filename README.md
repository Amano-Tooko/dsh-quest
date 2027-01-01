<!-- mcp-name: io.github.Amano-Tooko/dsh-quest -->

<p align="center"><strong>English</strong> &nbsp;·&nbsp; <a href="README.zh.md">简体中文</a> · <a href="https://github.com/Amano-Tooko/dsh-quest/blob/main/CONTRIBUTING.md">Contributing</a> · <a href="https://github.com/Amano-Tooko/dsh-quest/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+label%3A%22good+first+issue%22">Good first issues</a></p>

# Quest · Run agents in parallel and check their work

In a Quest agent swarm, the lead assigns work and reviews receipts. In this example, integration tests wait for both agents. A failed check blocks the release.

[![API and UI work in parallel. A missing refund status blocks release until the UI is fixed and tests pass.](assets/quest-handoff-en.gif)](https://amano-tooko.github.io/dsh-quest/en/?case=build)

**[Try the release workflow](https://amano-tooko.github.io/dsh-quest/en/?case=build)** · [Which of 50 cases is missing?](#quest-verifier) · [Recover a lost order receipt](examples/07-interruption-recovery)

<p align="center">
  <a href="#quick-start">Quick start</a> &nbsp;·&nbsp;
  <a href="#codex-team">Multi-agent example</a> · <a href="#examples">Examples</a> · <a href="#demo">Dashboard</a> &nbsp;·&nbsp;
  <a href="#quest-map">Module map</a> &nbsp;·&nbsp;
  <a href="PLAN-TEMPLATE.md">Plan example</a> &nbsp;·&nbsp;
  <a href="README-MCP.md">MCP guide</a> &nbsp;·&nbsp;
  <a href="https://go.chimneys.ai/p/dsh-go-quest">Install via DSH Go Market</a> &nbsp;·&nbsp;
  <a href="plugins/orca-quest/">Orca plugin</a> &nbsp;·&nbsp;
  <a href="https://github.com/Amano-Tooko/dsh-quest/issues">Issues</a>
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

The animation illustrates a sample workflow. Run the [parallel join](examples/02-workflow) and [retry](examples/03-failure-recovery) examples to see when downstream work starts.

<a id="为什么用-quest"></a>

<a id="why-quest"></a>
<a id="quest-map"></a>

## Quest modules

![Quest connects Workflow, Teams and Workbench with Verifier, Recovery and Repair Budget](assets/quest-map-en.svg)

| Module | What it does |
| --- | --- |
| [Workflow](PLAN-TEMPLATE.md) | Run independent jobs in parallel. Start training only after the simulation data passes its checks. |
| [Teams](#codex-team) | Assign workers and a read-only reviewer. Follow each task back to the chat that requested it. |
| [Workbench](#demo) | Inspect jobs, logs and receipts by workspace. Open a frozen task to see which dependency failed. |
| [**Verifier**](#quest-verifier) | Check agent outputs, test results and metrics offline without running the Quest service. |
| [Recovery](docs/GUIDE.md) | Hold dependent tasks when a check fails. With automatic repair enabled, rerun the failed node and check it again. |
| [Repair budget](docs/GUIDE.md) | Set `fix_budget` to cap repair attempts per node and hand the task back to a human when the limit is reached. |

**Integrations** · [MCP](README-MCP.md) · [dsh-Go](plugins/dsh-go-quest/) · [Orca](plugins/orca-quest/) · [QQ Bridge](https://github.com/Amano-Tooko/qq-bridge-work)

## Quest Verifier

**50 results, 49 distinct cases.** Two agents submitted case 17 and both skipped case 23. This custom rule compares IDs against the plan, then checks the corrected batch.

[![Duplicate 17 and missing 23 fail the check. Each expected ID appears once in the corrected batch.](assets/quest-coverage-en.gif)](examples/case-coverage.mjs)

Run [the rule](examples/case-coverage.mjs) from a checkout with Node.js 22+. No server required.

```sh
node examples/case-coverage.mjs
```

This rule checks ID coverage only. Quest Verifier reads the evidence for the current run. The host decides whether to submit. Enable strict checks in a Quest plan to block dependent tasks automatically.

[DSH plugin installation and example](plugins/quest-verifier/README.md) · [Strict checks in Quest](docs/STRICT-SUCCESS.md)

[Try the standalone package](plugins/quest-verifier/README.md) · [CLI, JavaScript and MCP](plugins/quest-verifier/CORE.md) · [Audit tool calls and receipts](plugins/quest-verifier/HOST.md)

Use the [JavaScript SDK](plugins/quest-verifier/SDK.md) to register reviewed rules in a trusted host. [Rule directory and author template](verifiers/README.md) · [Daily rainfall](https://amano-tooko.github.io/dsh-quest/rules/?lang=en&choice=rain92) · [Mesh convergence](https://amano-tooko.github.io/dsh-quest/rules/?lang=en&choice=changing)

> **Quest 0.16.0 · Verifier 0.4.0** · [Try the test integrity demo](https://amano-tooko.github.io/dsh-quest/en/?case=verifier) · [Integration guide](plugins/quest-verifier/SUITE.md)
>
> Verifier runs independently on Node.js 22+. A trusted host captures the baseline, traces and receipts and decides when to hand off. Quest handles budgets, recovery and [strict checks](docs/STRICT-SUCCESS.md).

[Host call budgets](docs/TASK-BUDGET.md) · [External effect recovery](docs/EFFECT-RECOVERY.md)

<a id="codex-team"></a>

## Two developers, one reviewer, one final check

In the [Codex team example](examples/05-codex-team/README.md), one worker cleans up a name and a second writes the greeting. A read-only reviewer checks how the two files fit together. The assigning chat tests both a padded name and a blank one. **Three receipts can arrive before any acceptance test has passed.**

From a checkout with Node.js 22+ and `npm ci`, run `node examples/05-codex-team/run.mjs`. The example uses a real local Quest service and MCP bridge with scripted workers. It needs no model account.

For live Codex sessions, workers start read-only. An administrator can enable scoped writes so the main chat grants specific text files per job. Choose required commands or leave final testing to the main chat. Use `quest_wait` to check a job. `queue` requests a notice in the assigning thread. Only `resume` attempts to wake it, and that can use model credits.

<a id="demo"></a>
<a id="可视化工作台与-windows-托盘"></a>

## Workbench and Windows tray

<p align="center">
  <a href="https://amano-tooko.github.io/dsh-quest/en/?case=build"><img alt="Open Live Demo" src="https://img.shields.io/badge/Live_Demo-Open_Workbench-007d73?style=for-the-badge"></a><br>
  <sub>Step through a failed integration test, a retry and packaging. Synthetic data only. <a href="https://amano-tooko.github.io/dsh-quest/en/?case=simulation">Engineering simulation</a></sub>
</p>
<p align="center"><a href="https://amano-tooko.github.io/dsh-quest/en/?case=build"><img src="assets/workbench.gif" width="100%" alt="Quest · workflow, verification and recovery"></a></p>

**New in 0.15.0** · Open [Multi-agent](docs/AGENT-HUB.md) on the host computer to switch between Codex and DSH, pick a workspace and see its main chat, teams and jobs. To keep a report from running when a metric is missing, enable [strict checks](docs/STRICT-SUCCESS.md) on the preceding step. With `strict_success: true` and `success: val_loss < 0.1`, a clean exit without a value blocks the report. Existing plans keep their current behavior.

Open `/workbench/` on your local Quest service. Switch workspaces, follow running tasks, inspect logs and open dependencies to see why a node is blocked. Verification and receipt history distinguish retries. Task summaries and Python metrics are optional. The original dashboard remains available.

On Windows 11, click the tray icon to check progress, switch workspaces or see what needs attention. The optional portable app uses a local signed handshake. Startup is off by default. The executable is unsigned.

<p align="center"><img src="assets/tray-light.png" width="38%" alt="Quest Tray · light"> &nbsp; <img src="assets/tray-dark.png" width="38%" alt="Quest Tray · dark"></p>

[Windows x64 ZIP · v0.13.1](https://github.com/Amano-Tooko/dsh-quest/releases/download/v0.13.1/QuestTray-0.13.1-win-x64.zip) · [Install and uninstall](desktop/README.md) · [SHA-256](https://github.com/Amano-Tooko/dsh-quest/releases/tag/v0.13.1)

<a id="examples"></a>
<a id="四个可复现的用例"></a>

<a id="four-reproducible-examples"></a>

## Four more reproducible examples

From a source checkout, run `npm ci` with Node.js 22+ and follow the links. The first three use local scripts. Each example creates a temporary workspace.

1. [Background task](examples/01-background-task/) checks the output of a single command.
2. [Parallel workflow](examples/02-workflow/) joins two branches after both succeed.
3. [Failure and recovery](examples/03-failure-recovery/) blocks publication when output is missing and retries after repair.
4. [Open simulation](examples/04-cae-simulation/) runs a CalculiX beam study and independently checks the results with cae-lanes.

<a id="快速开始--quick-start"></a>

## Quick start

> [Upgrading from 0.12.2? Preserve unread notifications before stopping your service.](docs/UPGRADE-0.13.md)

Use Node.js 20 or later and npm. Choose one setup path.

| Client | Setup |
| --- | --- |
| **DeepSeek Harness (DSH)** | Run `npx dsh-quest-service install` and select components in the [browser wizard](docs/INSTALLER.md#english). [Manual setup](#manual-setup-from-source). |
| **Codex** | Use the script below to install the workflow plugin, Skill and MCP server. |
| **DSH Go** | [Install Quest from the DSH Go Market](https://go.chimneys.ai/p/dsh-go-quest) for a read-only view of task progress, verification results and blocked steps on your phone. Run Quest on the remote host. If you use the full plugin, choose a separate DSH Web profile. [Setup guide](plugins/dsh-go-quest/) |
| **Orca** | [Install the Quest plugin](plugins/orca-quest/). Orca can enable its MCP server for new workspaces by default. Under **Settings → MCP servers → From plugins**, limit it to trusted agents and workspaces. Keep only one Quest connection active. |
| Other MCP clients | Configure `mcpServers` using the [MCP guide](README-MCP.md). |

<a id="codex-源码安装"></a>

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

<a id="5-分钟上手--first-run"></a>

### First run (5 minutes)

Start a new session, check that `quest_run`, `quest_plan` and `quest_log` are available, then try this prompt.

> Use quest_run in this workspace to run `node -e "console.log(42)"` with 42 as the success keyword. Show me the verdict and log when it finishes.

Open the [local dashboard](http://127.0.0.1:3110/dashboard). Look for `42` in the log and an `ok` verdict.

---

<a id="更多"></a>

## More

- **DSH Super Kanban** · [Export a read-only job receipt to a task card](docs/SUPER-KANBAN.md) (manual snapshot, DSH only).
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

## Thanks to our contributors

- [Yheo-Nr1](https://github.com/Yheo-Nr1) tested how conflicting receipts affect recovery in both arrival orders [#6](https://github.com/Amano-Tooko/dsh-quest/pull/6).
- [wilsonccccc](https://github.com/wilsonccccc) added the TensorBlock MCP Index badge [#1](https://github.com/Amano-Tooko/dsh-quest/pull/1).

[All contributors](https://github.com/Amano-Tooko/dsh-quest/graphs/contributors) · [How to contribute](https://github.com/Amano-Tooko/dsh-quest/blob/main/CONTRIBUTING.md)

<details>
<summary><strong>Star history</strong></summary>

<p align="center">
  <a href="https://www.star-history.com/#Amano-Tooko/dsh-quest&amp;Date"><img src="https://api.star-history.com/svg?repos=Amano-Tooko/dsh-quest&amp;type=Date" alt="dsh-quest GitHub star history" width="760"></a>
</p>

</details>
