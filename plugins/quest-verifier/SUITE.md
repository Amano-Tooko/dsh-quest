# Protecting Node test suites · 保护完整测试套件

A partial list can miss deletions. Even an exact list of names cannot show whether assertions changed. This optional local candidate binds the original full run **including failures**, the test tree, the host's current run and the new independently captured result. It requires a trusted host and a private persistent control directory. Without those, keep results advisory.

普通 `tests` 支持 1–256 个指定名称，仍允许其他用例存在，不能证明断言保持原样。保护模式在动手修复前登记完整测试，包括失败项。宿主独立保存基线编号，使用同一工作区和受保护的状态目录。原有 DSH 工具不具备登记、批准和采集权限。

## Host API · 可信宿主

```js
import { createVerifier } from 'dsh-quest-verifier/core'
import { registerSuite, recordSuite } from 'dsh-quest-verifier/suite'

// The host creates two separate absolute directories and a dedicated tests/ tree.
// capture() is a trusted runner supplied by the host. It returns {tap,exitCode}
// from a fresh, unfiltered node --test --test-reporter=tap run.
const options = {workspace, stateDir}
const key = {schemaVersion:1, task:'regression'}
const enrolled = registerSuite(options, {...key, suite:'tests', ...capture()})
if (enrolled.status !== 'registered') throw Error(enrolled.code)
const {baseline} = enrolled // store in trusted policy, independently of the worker

// After the repair, grant no access to the control store to the producer.
const api = createVerifier(options)
const start = await api.begin({...key, baseline})
if (start.status !== 'begun') throw Error(start.code)
const req = {...key, run:start.run}
const receipt = recordSuite(options, {...req, baseline, ...capture()})
if (receipt.status !== 'recorded') throw Error(receipt.code)
const result = await api.verify(req)
if (result.run !== req.run || result.status !== 'passed' || result.ready !== true)
  throw Error('Hold delivery')
```

A trusted host registers once. The directory name is one simple ASCII component. Pass the pinned 64-character baseline to every begin, never fall back to a legacy run. Each capture is single-use. Retry with a fresh begin. A successful recording alone does not authorize submission. The v1 verify input works unchanged in CLI and read-only MCP after a host capture. Verify uses the protected record and rechecks sources, ignoring workspace tests.tap in this mode. The host serializes enrollment, capture, updates and delivery. If state is lost or corrupted, stop and recover it or start a newly reviewed task. Retire the dedicated control store when all checks are complete.

宿主只在确认可信的原始版本上调用一次 registerSuite。修复后每次 begin 都要带宿主固定的 baseline。由宿主亲自运行全量测试，将该轮真实标准输出与退出码交给 recordSuite，再用相同任务和 run 核验。每轮仅登记一次结果，复核只读，可跨进程。生产者目录中的 tests.tap 不能替代宿主采集。登记、采集、更新和交付由宿主串行操作。缺记录、错轮、损坏或版本不支持都必须停下，禁止降级到普通模式。控制目录保留每轮摘要，任务完成后由宿主清理。

## Review and limits · 复核与限制

- Flat Node TAP 13 only, 1–1024 unique named tests, up to 256 characters each, 2 MiB total. Skips and todos cannot be enrolled or pass. A matching fully executed suite must exit 0 and pass every case. Missing or extra cases fail the registered contract. Same names with changed files require review, even for a valid refactor.
- A dedicated folder covers each relative file path and byte content, including helpers. Keep fixtures, configuration and test dependencies under the same protection or pin them separately. Limits are 512 entries, eight nested levels, nonempty regular files up to 2 MiB each and 8 MiB total. No links. Only hashes, identifiers and counts are saved, no raw TAP, assertion text or test names.
- An authorized reviewer may explicitly register a new full capture with `replaces: baseline` after reviewing the diff. Pin the returned new ID and begin again. Existing runs become unusable. No automatic refresh.
- The host must protect its verifier, process environment, runner, workload snapshot and state store with real permissions. Never run untrusted code with those privileges. Reject cached, partial or externally supplied streams. Use immutable inputs during execution and verification. The verifier cannot authenticate a dishonest host, infer assertion quality, catch untracked dependencies, detect edits reverted between observations, or prevent state rollback. An ID is a binding, not an access credential.
- Use a trusted Quest wrapper to translate a passed result into a strict gate metric, suppressing all producer output. The live service test uses this adapter. Ordinary plans and third-party completion calls are unchanged.

支持完整平铺的 Node TAP 13，最多 1024 个不重名用例，含失败用例。登记时跳过、嵌套、缺项或报告无法解析均不可用。缺少或新增用例表示与清单不符，同名源码改动需复核，不能凭改动判断动机。合法重构由宿主审查差异，再带 `replaces: baseline` 和完整新报告重新登记。旧轮失效，新轮使用新编号。独立测试目录连同辅助文件一起核对相对路径和内容，禁止链接。宿主还需固定目录外依赖、启动参数和业务快照。用不同权限隔离执行者与控制目录，防止回滚、伪造与并发替换。程序无法从报告判断断言语义或发现采集间隔内已还原的改动。

## Reproduce · 复验

From the repository root, use synthetic cases only. The service test uses a local temporary Quest sandbox. The fixture simulates the host and producer with the same OS account, so it does not test OS account isolation.

```sh
node --test plugins/quest-verifier/test/suite.mjs
node tests/quest-suite-gate.mjs
npm --prefix plugins/quest-verifier run test:pack --offline
```

预期原始 117/120，只有业务修复直接放行。删除、替换、跳过、同名清空断言及未经复核的重构均停手。服务使用临时严格节点与可信包装器。测试采用同一系统账号模拟两个角色，未验证操作系统级权限隔离。
