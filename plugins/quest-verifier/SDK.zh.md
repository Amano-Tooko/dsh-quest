# Verifier SDK v1

[English](SDK.md) · [内核与 CLI](CORE.zh.md) · [规则目录](https://github.com/Amano-Tooko/dsh-quest/tree/main/verifiers)

本地候选 **0.4.0-rc.1**，使用 Node 22+ 和 ESM，无需常驻服务、网络或额外运行时依赖。由 JavaScript 宿主选择启用。既有 CLI、JSON v1、DSH、MCP 和 core 继续使用原有策略，均未提供外部代码加载入口。

## 运行第一条规则

在仓库根目录运行 `npm pack ./plugins/quest-verifier --offline --ignore-scripts`。将生成的包复制到空目录，执行 `npm install --offline --ignore-scripts --no-audit --no-fund ./dsh-quest-verifier-0.4.0-rc.1.tgz`。将下方代码保存为 `check.mjs` 后运行 `node check.mjs`。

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

接入独立包时，宿主在代码中固定导入已审阅的版本。可用 `import {rules} from 'quest-example-daily-rainfall'` 和 `const host=createRuleHost().load(rules)` 替代内联规则，并提供降雨包要求的证据。任务数据不得决定导入路径、网址、命令、包或验收策略。

## 规则和调用约定

- 导出常量 `sdkVersion` 为 1。`defineRule(spec)` 校验并冻结规则元数据。宿主可直接用 `register` 登记一条声明，或用 `load` 一次性登记非空数组。重复 ID、未知字段、版本错误和不支持的配置会抛错，此时停止交付。
- 声明必填 SDK 版本 1、小写点分 ID、三段数字版本、公开短判据、1 至 16 个不重复的证据名、1 至 32 个结果码及 `evaluate` 函数。可选 `measurements` 最多声明 16 个公开数值名。证据名和数值名以小写英文字母开头，仅含英文字母、数字或下划线，最长 48 字符。结果码为大写标识，前缀 `SDK_` 为内核保留。每个结果码绑定状态和固定短原因。
- 同步或异步规则只收到已声明证据的只读视图和中止信号。返回 `{status,code}`，可附带仅含已声明有限数值的 `measurements`。明确处理畸形输入，禁止返回原始日志、路径或动态原因。规则应保持确定性，不写入、不启动进程、不自行联网或交单。
- 每个并发任务使用独立且私有的宿主实例。首次有效 `begin` 锁定所有规则，最多 32 条、合计最多 64 个不同证据名。每次开始使上轮失效。任务使用无敏感信息的别名，长度 1 至 64，仅含英文字母、数字、点、下划线和连字符，以字母或数字开头。必须使用刚返回的轮次。可信宿主逐轮采集并只登记一次，修正数据后重新开始。
- 输入限普通 JSON 数据，不接受不可信 JavaScript 活对象。采集时复制、冻结，仅允许声明过的顶层证据名。序列化上限 1 MiB，最多 50,000 个值、深度 16、单数组 10,000 项、单对象 256 个键。拒绝循环引用、非有限值、访问器和危险键。缺少证据或值为 null 时，相应规则未核实。宿主须检查开始和采集的结果，遇错停止。
- `verify(ref)` 对原快照逐项复核，不重新采集或写文件。每项默认限时 1,000 毫秒，可用 `createRuleHost({timeoutMs:500})` 设置 1 至 30,000 毫秒。异常、超时或返回值不合约时该项未核实。存在实测失败时总评失败，否则有未核实项就停止等待复核。仅全项通过时返回 `passed` 且 `ready:true`。无效调用返回 `unverified` 和安全原因码。迟到的旧结果不能覆盖新回执。
- 完整回执含协议版本、任务、轮次、策略与输入的 SHA-256、总评、ready 及逐项记录。每项保留规则 ID、版本、判据、证据名及摘要（缺失为 null）、结果码、状态、短原因和可选数值。输入按对象键排序复制，保留 JS 整数键顺序和数组顺序，经 JSON.stringify 后以 UTF-8 计算摘要。策略摘要覆盖有序声明和超时，不含函数体，宿主需另行锁定包哈希。别名、声明与测量值不得含隐私，低熵输入的摘要也可能被猜出。
- 交付前用 `host.canSubmit(report)` 检查，只接受当前实例最新通过的原始对象。复核会替换回执。副本、反序列化结果、旧轮和重启前回执均不能授权。检查不消费回执、不派单。持久身份、来源真实性、时效、幂等与决定交单均由宿主负责。宿主若将旧数据或伪造数据当成本轮证据登记，摘要无法识别。

## 信任与 Quest 联动

进程内代码具有宿主权限，冻结与超时仅保护协议。同步死循环会阻塞计时器，异步插件也可能忽略中止信号。导入前审阅代码和依赖。需要强制终止时采用进程隔离和外部时限。

已装主仓依赖后执行 `npm --prefix plugins/quest-verifier run test:sdk --offline -- --gate`。临时计划设置 `strict_success: true` 和 `success: quality >= 1`。仅可信测试适配器输出验收指标，通过输出 1，失败输出 0，未核实时不输出指标，不转发生产者日志。前四轮均退出 0 且下游冻结。修正为缺 91 天、单位明确后仅派发一次报告。实际接入须保护适配器、策略、采集与指标通道，避免生产者改写。Quest 未启用自动加载插件，第三方宿主的完成操作也仍由其自身决定。
