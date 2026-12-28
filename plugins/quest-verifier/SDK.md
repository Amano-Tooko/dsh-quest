# Verifier SDK v1

[简体中文](SDK.zh.md) · [Core and CLI](CORE.md) · [Rule directory](https://github.com/Amano-Tooko/dsh-quest/tree/main/verifiers)

Local candidate **0.4.0-rc.1**, Node 22+, ESM. No service, runtime dependencies or network required. This is an opt-in JavaScript host interface. The existing CLI, JSON v1, DSH, MCP and core entry points keep their policies and expose no third-party code loader.

## First rule

Run `npm pack ./plugins/quest-verifier --offline --ignore-scripts` at the repository root. Copy the archive into a clean directory and run `npm install --offline --ignore-scripts --no-audit --no-fund ./dsh-quest-verifier-0.4.0-rc.1.tgz`. Save as `check.mjs` and run `node check.mjs`.

```js
import {createRuleHost,defineRule} from 'dsh-quest-verifier/sdk';

const rule=defineRule({
  sdkVersion:1, id:'example.stock.minimum', version:'1.0.0',
  refs:['count'], criterion:'At least ten items',
  outcomes:{
    ENOUGH:{status:'passed',reason:'Minimum met'},
    SHORT:{status:'failed',reason:'Below minimum'},
    INVALID:{status:'unverified',reason:'Need a nonnegative integer'}
  },
  evaluate({evidence:{count}}) {
    if (!Number.isSafeInteger(count) || count<0) return {status:'unverified',code:'INVALID'};
    return count>=10 ? {status:'passed',code:'ENOUGH'} : {status:'failed',code:'SHORT'};
  }
});
const host=createRuleHost().register(rule);
const task={schemaVersion:1,task:'inventory'};
const start=host.begin(task);
if (start.status!=='begun') throw Error('begin');
const ref={...task,run:start.run};
const captured=host.capture({...ref,evidence:{count:10}});
if (captured.status!=='captured') throw Error('capture');
const report=await host.verify(ref);
console.log(report.status,host.canSubmit(report)); // passed true
```

For an external package, import a pinned, reviewed export in your host code. Use `import {rules} from 'quest-example-daily-rainfall'` and `const host=createRuleHost().load(rules)`. The array of descriptors replaces the inline rule. Supply the package's declared evidence. Never derive imports, URLs, commands, registry choices or policies from task data.

## Contract

- Export `sdkVersion` is 1. Use `defineRule(spec)` to validate a descriptor and freeze its metadata. Direct descriptors work too. The host registers a single descriptor with `register` or a nonempty array with `load`. Duplicate IDs, unknown fields, bad versions and unsupported options throw before registration. Configuration errors stop submission.
- A rule needs SDK version 1, a lowercase dotted ID, a numeric three-part version, a public criterion, 1–16 distinct `refs`, a dictionary of 1–32 outcomes and an `evaluate` function. Optional `measurements` names up to 16 public numeric outputs. Refs and measurement names start with a lowercase ASCII letter and use letters, digits or underscores, up to 48 characters. Codes are uppercase identifiers outside the reserved `SDK_` namespace. Each declares a status and a short static reason.
- The synchronous or async evaluator receives only the declared evidence view and an abort signal. Return `{status,code}` and optionally `measurements` containing only declared finite numbers. Reject malformed inputs explicitly. No raw log, path or dynamic reason belongs in a result. Do not perform writes, launch processes, fetch data or submit work. Keep rules deterministic so rechecks can reproduce the result.
- Use a private host instance per concurrent task. Its first valid `begin` seals all rules, up to 32 with at most 64 distinct refs. Each begin invalidates the previous round. Use a non-sensitive task alias (1–64 ASCII letters, digits, dots, underscores or hyphens, starting with a letter or digit). Use the freshly generated run exactly as returned. Capture once using evidence collected by the host for that attempt. A correction needs a new begin and capture.
- Supply plain JSON data, never live objects from untrusted JavaScript. Capture makes a frozen copy. Only registered top-level refs are accepted. Limits include 1 MiB serialized data, 50,000 values, depth 16, arrays of 10,000 elements and 256 keys per object. Cycles, non-finite numbers, accessors and unsafe keys are rejected. A missing or null ref makes its rule unverified. The trusted host must check begin and capture statuses and stop on any rejection.
- `verify(ref)` re-evaluates the same snapshot without recapturing or writing. Each rule runs sequentially with a 1,000 ms default timeout (`createRuleHost({timeoutMs:500})`, valid range 1–30,000 ms per rule). A thrown error, a timeout or an undeclared result makes that check unverified. Any measured failure dominates unknowns. Only all passed checks yield `passed` with `ready:true`. Invalid requests return `unverified` and a safe code. A superseded evaluation cannot replace a newer receipt.
- A full receipt carries schema version, task, run, policy and input SHA-256, aggregate status, ready and ordered checks. Each check records ID, version, criterion, referenced names and digests (null when absent), code, status, reason and optional measurements. Digests use UTF-8 JSON.stringify on copied data with sorted object keys, JS integer-key ordering and original array order. The policy digest covers ordered declarations and timeout, excluding function bodies. Pin the package hash separately. Never include secrets in aliases, declarations or readings. Even hashed low-entropy data may be guessable.
- Call `host.canSubmit(report)` immediately before a host-controlled handoff. Only the latest passing in-memory object from this host is accepted. Rechecking replaces the receipt. Copies, serialized reports, new rounds and restarted hosts cannot authorize work. The check does not consume a receipt or dispatch anything. The host owns durable identity, freshness, authenticity, idempotency and the decision to submit. A digest cannot detect a host that provided old or fabricated inputs for a new run.

## Trust and Quest integration

In-process plugins run with host privileges. Freeze and deadlines protect the protocol only. Blocking JavaScript may prevent timers from running, and asynchronous code can ignore abort. Review code and dependencies before import. Use process isolation and an external deadline if hard termination is needed.

In a checkout with Quest dependencies, run `npm --prefix plugins/quest-verifier run test:sdk --offline -- --gate`. The trusted test adapter alone emits a metric in a disposable plan with `strict_success: true` and `success: quality >= 1`. It emits 1 after a current pass, 0 on failure, and no metric when uncertain. Producer output is never forwarded. Four unsuccessful checks freeze the dependent report despite exit 0. Correcting coverage to 91 missing days with known units releases it once. In production, protect the adapter, policy, evidence collection and metric channel from producers. This demonstration adds no automatic plugin loading to Quest and cannot intercept a third-party completion call.
