# Rule template · 作者模板

Use Node 22+ and the verifier SDK v1. Copy this package, replace the example ID, criterion, refs and outcomes in [index.js](index.js), then test all three outcomes before sharing. The host chooses the package. Rule code should read only declared inputs, honor the abort signal, return declared codes and avoid side effects.

用 Node 22+ 和 SDK v1 复制此包，替换标识、判据、证据引用和结果字典。仅对已声明证据做只读判断，响应中止信号，避免副作用。用本地包安装后，将以下内容保存为 `check.mjs`，执行 `node check.mjs`。阈值 10 通过，9 失败，缺证时未核实。

```sh
npm install --offline --ignore-scripts --no-audit --no-fund ./dsh-quest-verifier-0.4.0-rc.1.tgz ./quest-example-author-template-1.0.0.tgz
```

```js
import {createRuleHost} from 'dsh-quest-verifier/sdk';
import {rule} from 'quest-example-author-template';
const host=createRuleHost().register(rule);
const task={schemaVersion:1,task:'inventory'};
for (const count of [10,9,null]) {
  const ref={...task,run:host.begin(task).run};
  if (host.capture({...ref,evidence:{count}}).status!=='captured') throw Error('capture');
  const report=await host.verify(ref);
  console.log(report.status,host.canSubmit(report));
}
```
