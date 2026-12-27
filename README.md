# 供 AI 使用的工坊

这个仓库用于制作、试玩和验收三维物理互动关卡。AI 作者可以查找对象与能力、校验关卡描述、在播放器中验证操作。研发人员在这里维护引擎、资源、测试和本机验收工作台。发行给作者的空包有单独的内容范围。

## 第一次运行

使用含本仓自身提交的 Git 检出、Node.js 24.x 和 npm 11.x。以下命令从仓库根目录执行。安装依赖需要能访问 npm 源或有对应的完整缓存。浏览器自动化使用已安装的 Microsoft Edge，需要允许本机子进程、回环端口、WebGL 和 WebAssembly。手动试玩使用支持这些能力的浏览器。

```powershell
npm run setup
npm run check
npm run build
npm run preview
```

打开终端打印的地址，默认是 http://127.0.0.1:4183/ 。在页面切换关卡，或停止服务后指定启动关卡。使用 Ctrl+C 退出。端口冲突时可先在当前 PowerShell 设定 `$env:PORT = '4184'`。

| 启动参数 | 样例 | 部署模型引用 |
|---|---|---:|
| `npm run preview -- --play L01@6` | 整理书桌 | 11 |
| `npm run preview -- --play L02@6` | 清理铁轨 | 6 |
| `npm run preview -- --play L03@6` | 送蜜蜂回家 | 8 |

`setup` 先检查工程数据，再按两份开发锁文件分别执行 `npm ci`。不用在根目录运行 `npm install`。作者运行环境另有自己的锁文件。工程缓存默认写到根目录的 `.cache/`，可用 `WORKSHOP_NPM_CACHE` 指定安装缓存。构建依次产生播放器、观测版、工作台界面和受控验证用的播放器。

## 找资源与打开工作台

```powershell
npm run workshop -- list object 书本
npm --prefix art-review/catalog run view
```

第二条命令启动本机资源浏览器，按终端输出打开。清单中有 499 件模型，按摘要部署的 47 件由样例及测试共享。来源和许可随 [资源库](art-review/catalog/) 保存。开发工具的相对路径从 `workshop/` 解析。查询 [能力清单](workshop/contracts/registry.json) 和 [协议](workshop/contracts/README.md) 后，可用下列命令制作和核对工作副本。重复演练请换一个新的输出目录。

```powershell
npm run workshop -- init --from ../qa/fixtures/levels/lab/1 --out .cache/try/levels/lab/1
npm run workshop -- validate --dir .cache/try/levels/lab/1
npm run workshop -- diff --from ../qa/fixtures/levels/lab/1 --to .cache/try/levels/lab/1
npm run workshop -- --help
```

使用成品模型不需要重新加工。可选的 `art-review/catalog/parts.py` 需要 Python、NumPy、SciPy 和另备的加工输入。向它传入包含 `compact/` 的独立工作目录，产物写到该目录新建的 `parts/`，包括待核对的 `cozy-shapes.json`。工具不自动替换仓内模型和播放器数据。

```powershell
npm run workbench -- --local
```

打开 http://127.0.0.1:4192/desk/ 。首次使用为空的演练记录，关卡来自仓内数据。可用 `--port 4193` 换端口。Windows 也可从 `workshop/R09.cmd` 启动。该入口会准备构建并打开浏览器。普通、批量、美术复核的配置和恢复说明见 [工作台](workshop/workbench/README.md)。

## 数据放在哪里

| 位置 | 用途 |
|---|---|
| `workshop/engine`、`player`、`capabilities`、`contracts` | 物理与规则、播放、通用能力、协议和校验 |
| `workshop/tools`、`author`、`author-player` | 开发工具、作者模板和独立播放器入口 |
| `production/levels`、`production/models` | 默认三关及部署副本 |
| `qa/fixtures/levels`、[内容清单](qa/fixtures/manifest.json) | 23 个回归修订，登记精确版本、父版、文件与资源摘要 |
| `workshop/qa`、`workshop/experiments`、`qa/workbench` | 受控驱动、专项工具、验收链路测试 |
| `.cache/`、`workshop/.cache/`、`workshop/evidence/` | 本机缓存、独立演练写区和当次输出，均不入 Git |

## 怎样验证改动

先完成安装及构建，再按需要逐项执行。运行浏览器或大量文件用例时建议让前一项结束，保留原始超时阈值和失败输出。

| 命令 | 检查内容 |
|---|---|
| `npm run verify:source` | 工程数据、锁文件、声明、模型及部署副本的完整性 |
| `npm run check` | 完整性、TypeScript、资源库及关卡美术引用 |
| `npm test` | 工坊默认测试及资源库测试 |
| `npm run test:observe` | 工坊观测配置下的测试 |
| `npm run test:desk` | 只跑工作台单元测试 |
| `npm run test:integration` | 数据位置、预览范围、独立库、端口冲突和三种验收模式 |
| `npm run test:play` | 样例及指定夹具的加载、重置、模型请求和三关结算 |
| `npm run test:browser` | 播放器基础交互、工作台界面及资源浏览器 |
| `npm run test:handoff -- A07` | 操作员交接。可将参数分别替换为 `E03` 和 `H10`，见 [交接边界](workshop/workbench/catalog/README.md) |

自动化演练使用独立临时记录、浏览器和测试输入。保留需要的记录再清理本机写区，尤其注意 `.cache/workbench/` 中可能有实际工作记录。正式判定所需的独立双轨、相机、真机及发行包验收需另行完成。研发命令成功仅说明相应范围的验证结果。开发约定见 [AGENTS.md](AGENTS.md)。
