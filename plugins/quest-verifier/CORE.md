# Quest Verifier 0.3.0 · Host integration

[简体中文](CORE.zh.md) · [DSH 0.1 compatibility](README.md) · [JSON Schema](schema.json)

This local candidate works with Node 22+ and no runtime dependencies. The package name and default DSH export stay unchanged. Hosts own the task, agreement, producer and final decision. No interface executes the producer or blocks another system's completion call.

## Try it

From the source root run `npm pack ./plugins/quest-verifier --ignore-scripts`. Put the archive in an empty directory, then run the following. The [Python 3 example](example.py) uses a separate process on each call and a disposable workspace. It also checks idempotence and rejection of a superseded run.

```sh
npm install --offline --ignore-scripts --no-audit --no-fund ./dsh-quest-verifier-0.3.0.tgz
python node_modules/dsh-quest-verifier/example.py
```

```text
missing output failed exit 1
missing measurement unverified exit 2
equal to limit failed exit 1
repaired passed exit 0
```

## JavaScript

```js
import { createVerifier } from 'dsh-quest-verifier/core';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const workspace = process.cwd(); // Run inside a disposable job workspace.
const verifier = createVerifier({workspace});
const task = {schemaVersion: 1, task: 'fit-01'};
const a = await verifier.begin({...task, metrics: ['val_loss < 0.1']});
if (a.status !== 'begun') throw Error(a.code);
const folder = join(workspace, a.folder);
await mkdir(folder, {recursive:true});
await writeFile(join(folder,'metrics.log'), 'INFO: val_loss=0.04\n');
const v = await verifier.verify({...task, run:a.run});
console.log(v.status, v.ready); // passed true
```

Pass absolute roots from trusted host configuration. With only `workspace`, keep the same verifier object for the attempt. Memory holds up to 256 tasks. For cross-process use pass `createVerifier({workspace, stateDir})`. The synchronous filesystem reads are bounded. Both methods return promises. Each DSH session uses its own memory instance and the original `quest_verify` begin/check shape. Hive sees unverified checks as skipped.

## CLI and JSON v1

Start each process in the approved local workspace. The host creates a private sibling control directory first. Invoke `quest-verifier begin --state-dir ABSOLUTE_DIR`, then `quest-verifier verify --state-dir ABSOLUTE_DIR`. Without a PATH entry use `node /path/to/cli.js` from the package. Send one UTF-8 object (maximum 16 KiB) on stdin, close stdin and read one JSON object on stdout. These are the two request shapes. Substitute the actual returned run ID.

```json
{"schemaVersion":1,"task":"fit-01","tests":["smoke"],"metrics":["val_loss < 0.1"],"artifact":"result.json"}
```

```json
{"schemaVersion":1,"task":"fit-01","run":"0123456789abcdef0123456789abcdef"}
```

Use a case-sensitive task ID of 1–64 ASCII letters, digits, hyphens, dots or underscores starting with a letter or digit. Use globally distinct names within one control store, including an owner prefix if necessary. Declare a named test, metric or [host-pinned baseline](SUITE.md). A baseline replaces the named-test list. See [evidence limits](README.md#evidence-contract) for supported names, UTF-8 TAP and metric conventions. The schema defines envelopes. Runtime validation also checks finite numbers, filenames, scope and freshness.

| status | ready | CLI exit | Meaning |
| --- | --- | --- | --- |
| begun | false | 0 | Store run and relative folder, then let the authorized producer populate it. |
| passed | true | 0 | Every required check passed. |
| failed | false | 1 | A required artifact is absent or empty, a test failed or a measurement missed its target. |
| unverified | false | 2 | No observed failure but evidence is missing, stale, unsupported, unsafe or incomplete. |
| error | false | 3 | Invalid input, storage error, wrong identity or unavailable run. |

Verification results include `run` and ordered `checks` with name, state and short reason. An observed failure outranks unverified checks. Keep each item's state. Errors include a stable category in `code`. Only release work for a valid v1 verify result matching the expected run with `status=passed`, `ready=true` and successful transport. Fail closed on a timeout, malformed reply or version mismatch. Exit 0 alone is insufficient.

## Read-only MCP

Launch `quest-verifier mcp --state-dir ABSOLUTE_DIR` over stdio with the same working directory. The host starts runs separately through CLI or API. Only `quest_verify` is offered. It accepts exactly the verify request above, no action, path or contract. It returns the v1 result as structuredContent and JSON text. An error has isError=true. A negative verification is a normal tool response. No listeners or network are required. Tested with the official Node MCP client 1.30.0.

## Trust boundary

- Each begin selects a previously absent `quest-evidence/<run>/` with a fresh nonce. The run identifier is derived from the workspace and store identities, task, timestamp, nonce and exact contract. It is a correlation ID, not authentication. A successful begin supersedes that task's previous run. Always begin again on retry, and stop on a failed begin. One hour lifetime. Verification re-reads the evidence and rechecks the active record.
- A persistent begin writes a small atomic record only to the dedicated control directory, containing the task, checked names, thresholds and run metadata. Keep this directory outside the workspace, private and inaccessible to the producer. Do not submit its location via model arguments. Remove this dedicated store after all consumers finish. There is one record per task, no automatic pruning. No process writes to the evidence workspace through the verifier.
- Use an isolated, quiescent local filesystem. Do not run producers concurrently with verification. No protection against a malicious local writer, restored control-store backups, forged TAP, copied evidence rewritten with fresh timestamps or fabricated measurements. The verifier checks file evidence, not producer identity, process exit or semantic content. A host must independently require any execution or authorization guarantees. Do not grant the MCP process access to untrusted clients.
