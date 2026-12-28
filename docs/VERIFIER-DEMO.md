# Quest Verifier replay · 工作台验收案例

A synthetic **candidate** case in the existing workbench. No public deployment is required. Choose **Verifier** in the demo bar or the workspace selector. Select a change to compare the Node report, expected suite, source changes and delivery decision. Reset returns to the original 117/120. The browser plays back results and never runs user code.

在工作台演示条或工作区选择器中打开 **Verifier**。点击六种修改，对照测试报告、实际核验、差异和后续任务是否允许执行。点击重置可恢复修复前的结果。当前为候选功能，全部使用合成测试的本地实测回放，未上传数据。源码变化需要审查，不能据此推断动机。

## Local preview · 本地预览

After building, open `_site/index.html` directly in Edge and click **Verifier**. Keep the two locale folders and assets together. The optional server below reproduces the GitHub Pages subpath.

直接用 Edge 打开构建产物中的 `index.html`，点击 **Verifier** 即可离线使用。解压时保留所有文件和英文子目录。下方的临时预览服务仅用于复验 Pages 子路径。

From the repository root with Node.js 24 and Python 3. The preview only serves the static file allowlist on loopback, at a random free port. Press Ctrl+C to stop it. No key, Quest service, DSH, model or phone is involved.

```sh
node tools/record-verifier-demo.mjs
node tools/build-pages.mjs
python tools/check-verifier-pages.py --serve
```

Use the printed host address and the following paths. Sharing a case preserves the selected change. The selector also supports `?case=build` and `?case=simulation`.

- `/dsh-quest/?case=verifier`
- `/dsh-quest/en/?case=verifier`
- `/dsh-quest/?case=verifier&choice=empty`

按终端输出地址打开。服务仅监听本机回环，手机不能直接访问该地址。静态案例保留中英文切换，刷新或复制链接可保留当前选择。地址只记录演示枚举值。

## Evidence · 实测来源

The recorder uses [the shared fixture](../plugins/quest-verifier/test/fixture.mjs) and the [protected suite API](../plugins/quest-verifier/SUITE.md). Each run uses actual Node assertions in a disposable directory. The browser receives only aggregate counts, a source-change flag, an exit code and the measured verdict. This is a recorded example of the host's policy. A green test report alone cannot authorize delivery. A changed suite fails the pinned inventory. Unverified evidence requires human review.

第一次命令会独立重跑实际测试并核对静态样本。仅在主动审核案例变更后使用 `node tools/record-verifier-demo.mjs --write` 重新生成样本，再构建页面。浏览器验证需要 Python Playwright 和本地 Edge。检查包括桌面及触控模拟、七组状态、链接直达和刷新、主题、语言、重置、越界及请求范围。旧案例由最后一条命令回归。

```sh
python tools/check-verifier-pages.py
python tools/check-pages.py
```

Screenshots go to the ignored qa directory. Touch emulation does not verify physical Android devices, remote access or a public deployment.
