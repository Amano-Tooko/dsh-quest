# Quest Verifier

**0.4.0** · [Custom rule SDK v1](SDK.md) · [Rule directory](https://github.com/Amano-Tooko/dsh-quest/tree/main/verifiers)

**0.3.0 compatible** · [Independent API, JSON v1, CLI, Python and read-only MCP](CORE.md) · [Python example](example.py)

English · [简体中文](README.zh.md) · [Trace and effect audits](HOST.md) · [Changes](CHANGELOG.md) · [Testing and releases](RELEASING.md)

Check a fresh artifact, named Node tests and numerical thresholds before handoff. Audit external receipts, successful reads before writes and repeated writes across runs offline. Independently versioned, Node 22+, zero runtime dependencies. The host decides whether to submit. Quest owns coordination, scheduling, budgets, repair, recovery and notifications.

**Protect the full suite** · [Host integration](SUITE.md) pins tests and sources before a repair. A named-test list alone only requires the listed names.

## Run standalone

Start in an empty directory. This Python example exercises missing files, absent measurements, equality at a strict limit, repair and superseded runs.

```sh
# Published base features only. For the SDK use the local archive above.
npm install --ignore-scripts dsh-quest-verifier@0.4.0
python node_modules/dsh-quest-verifier/example.py
```

Use `dsh-quest-verifier/core` for evidence, `/trace` and `/effect` for host audits. Require a bound current run, successful transport, passed and ready=true. Verification is read-only. Only a persistent begin creates or replaces the host's current record outside the workspace. The host must supply trustworthy evidence. Forged logs and omitted calls cannot be detected reliably.

Quest Verifier is designed for AI agents across frameworks. It checks artifacts, test results and metrics offline against your criteria without a running Quest service.

**Integration options** · Use the DSH plugin, standalone CLI, JavaScript API or read-only MCP interface. [Try the demo](https://amano-tooko.github.io/dsh-quest/en/?case=verifier)

## DSH plugin

A read-only DSH tool for members of a [dsh-Go Hive](https://github.com/ccch1mneyyy/dsh-Go/blob/main/docs/design/agent-hive.md). Check this attempt's files, test results and numerical limits before handing off a task. No Quest service, tokens, account, network requests, or other plugins are needed for the checks.

**Advisory only.** The member decides whether to finish. Hive accepts a native `done` even with failed checks. The plugin never calls `work`, runs commands, changes a board, writes files, or enforces a Quest dependency gate. For enforcement use a separately controlled Quest job with a supported acceptance policy.

## Install from source

Use a spare **local** DSH web profile with Node 22+ and the usual DSH package manager. Tested with Node 24.23.0 and DSH 0.3.0-rc.3. No public package or marketplace installation is assumed. From the repository root:

```sh
npm pack ./plugins/quest-verifier --ignore-scripts
dsh plugin --profile web add --offline ./dsh-quest-verifier-0.4.0.tgz
```

Select the profile running the DSH member. Start a fresh member after loading that profile. It should offer `quest_verify` alongside existing tools. To remove it, use `dsh plugin --profile web remove dsh-quest-verifier`. Removal leaves your evidence files alone. The profile manager may need an initialized local package cache. No change to dsh-Go or the full Quest plugin is required.

## A reproducible handoff

1. Take a free task via `work` (exposed as `peers_work` by the DSH bridge), for example `{"take":"t123ab"}`. Replace the example ID everywhere with the actual task ID. Start a **new attempt before running the job** by calling `quest_verify`:

```json
{"action":"begin","task":"t123ab","artifact":"out.json","metrics":["val_loss < 0.1"]}
```

2. Use the returned relative `folder` and `run`. In an authorized terminal in a disposable session workspace, replace FOLDER with the returned folder. This example computes a squared error but deliberately omits the artifact. The verifier itself never runs the command.

```sh
node -e "const fs=require('node:fs'),p='FOLDER'; fs.mkdirSync(p,{recursive:true}); fs.writeFileSync(p+'/metrics.log','INFO: val_loss='+((0.7-0.5)**2))"
```

3. Even though that script exits 0, this tool call must return `ready:false`, artifact failed and metric passed:

```json
{"action":"check","task":"t123ab","run":"RUN"}
```

Do not call `done`. Fix the producer or ask the person through `peers_work` with `{"ask":"The output file is missing. Rebuild?","options":["Rebuild","Wait"]}`. If you ask, end your turn until answered. Use `drop` with a short reason to release a task you cannot continue.

4. Repeat **begin** with the same requirements. Use its **new** folder below, then check with its new run ID.

```sh
node -e "const fs=require('node:fs'),p='FOLDER',v=(0.7-0.5)**2; fs.mkdirSync(p,{recursive:true}); fs.writeFileSync(p+'/metrics.log','INFO: val_loss='+v); fs.writeFileSync(p+'/out.json',JSON.stringify({loss:v}))"
```

5. Only on `ready:true`, pass the returned **report object unchanged** with a short `done` to `peers_work`. Example for the two checks above:

```json
{"done":"Rebuilt output and verified loss.","report":{"summary":"Quest checks passed","checks":[{"name":"Artifact","state":"passed"},{"name":"Metric 1","state":"passed"}]}}
```

Hive accepts `report` only together with `done`. A check is `passed`, `failed` or `skipped` (unverified). All must pass. Read the separate `evidence` array locally. Neither the run folder nor raw logs belong in the report. Hive tracks actual output attachments separately via `made`.

## Evidence contract

- Declare `tests`, `metrics`, or both. Optionally require one fresh nonempty artifact. Use a single ASCII basename starting with a letter or digit, up to 48 letters/digits/underscores/hyphens before the extension. Supported extensions are json, csv, txt, png, bin, zip, pdf, xml, dat, step and stp. No reserved names, links, directories or globs. Existence does not validate contents.
- For example, add `"tests":["smoke"]` and capture the unmodified stdout of `node --test --test-reporter=tap smoke.test.cjs` as `tests.tap` in the new folder. Use 1–256 unique flat test names of up to 48 letters (ASCII or basic Chinese), digits, spaces, underscores or hyphens. Require a complete Node TAP 13 summary, each required named test and zero failures, cancellations, skips or todos. Avoid nested suites and duplicate names. A file-only pass is insufficient.
- Write `metrics.log` with standalone assignments such as `INFO: val_loss=4e-2 accuracy: 0.93`. Use 1–6 comparisons of up to 80 characters with `< <= > >=`. Identifiers start with an ASCII letter or underscore, allow digits and dots and are at most 31 characters. The last assignment to each exact case-insensitive name wins, including invalid values. Missing, malformed or non-finite values are unverified. Metric numbers in the report follow declaration order.
- Both text files require UTF-8, up to 256 KiB each. Wait for the producer to finish. Missing output or a measured violation fails. Unsupported or unreadable evidence cannot pass. Check errors require correction, never submission.
- The tool reads only `quest-evidence/<random-run>/` under the local session's policy-matched workspace. No path or start-time overrides. One active contract per session, at most 256 per plugin instance, valid for one hour. Rechecks read again. A new begin replaces the previous run. Restart, eviction or workspace changes require a new begin. Use a new run for every retry.
- Freshness uses a new random directory plus creation and modification times. Coarse clocks may reject valid files. The member supplies the task ID and agreed checks. The tool cannot authenticate task ownership, detect deliberately re-created evidence or defend against an adversarial local writer. Use trusted producers and an isolated workspace. Delete only your own test output when finished.

## Maintainer checks

From the source root set `DSH_CLI` to the installed DSH `lib/bin.js`, and optionally `DSH_GO_ROOT` to a dsh-Go checkout (tested at `2fd1604` with the stock room fixture). Without it Hive tests are skipped.

```sh
node --test tests/quest-verifier.mjs
node tools/check-quest-verifier-host.mjs ./dsh-quest-verifier-0.4.0.tgz
```

The second check creates a throwaway DSH profile in `qa/`, uses only loopback and synthetic inputs, and removes the plugin from that profile. It exercises a real local DSH agent and tool pipeline without invoking a model. The upstream in-process fixture simulates participants. No Android testing is implied.

[Source](https://github.com/Amano-Tooko/dsh-quest/tree/main/plugins/quest-verifier) · [Issues](https://github.com/Amano-Tooko/dsh-quest/issues) · [MIT](LICENSE)
