# 供 AI 使用的工坊

这个仓库用于制作、试玩和验收三维物理互动关卡。AI 作者可以查找对象与能力、校验关卡描述、在播放器中验证操作。研发人员在这里维护引擎、资源、测试和本机验收工作台。发行给作者的空包有单独的内容范围。

## 第一次运行

使用含本仓自身提交的 Git 检出、Node.js 24.x 和 npm 11.x。以下命令从仓库根目录执行。安装依赖需要能访问 npm 源或有对应的完整缓存。浏览器自动化使用已安装的 Microsoft Edge，需要允许本机子进程、回环端口、WebGL 和 WebAssembly。手动试玩使用支持这些能力的浏览器。

```powershell
npm run setup
npm run check
npm run build
npm run test:foundation
```

当前处于 `foundation` 研发阶段。生产清单为空，旧签收不沿用。内部夹具和工具自检使用专门的验收入口，结果写入 `.cache/foundation/` 下独立目录。正式功能待登记生产内容后启用。空清单时 `npm run preview`、正式发行、生产验收必须返回失败。

`setup` 先检查工程数据，再按两份开发锁文件分别执行 `npm ci`。不用在根目录运行 `npm install`。作者运行环境另有自己的锁文件。工程缓存默认写到根目录的 `.cache/`，可用 `WORKSHOP_NPM_CACHE` 指定安装缓存。构建依次产生播放器、观测版、工作台界面和受控验证用的播放器。

## 查询能力、浏览资源与打开工作台

下面先按“书本”查物理对象能力，再启动模型浏览器。对象的交互类型与 GLB 外观可以分别选择。

```powershell
npm run workshop -- list object 书本
npm --prefix art-review/catalog run view
```

第二条命令启动本机资源浏览器，按终端输出打开。清单中有 515 件模型，其中 499 件为既有 CC0，另有 16 件 [NVIDIA SimReady](art-review/simready/README.md) 按 CC BY 4.0 署名。通用夹具引用 40 件部署副本。来源和许可随 [资源库](art-review/catalog/) 保存。开发工具的相对路径从 `workshop/` 解析。查询 [能力清单](workshop/contracts/registry.json) 和 [协议](workshop/contracts/README.md) 后，可用下列命令制作和核对工作副本。重复演练请换一个新的输出目录。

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
| `production/levels`、`production/models` | 生产目录可为空，模型按实际引用部署 |
| `qa/fixtures/levels`、[内容清单](qa/fixtures/manifest.json) | 11 个回归修订，登记精确版本、父版、文件与资源摘要 |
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
| `npm run test:play` | 生产关卡和夹具回归，空生产集拒绝执行 |
| `npm run test:browser` | 播放器基础交互、工作台界面及资源浏览器 |
| `npm run test:handoff -- A07` | 操作员交接。可将参数分别替换为 `E03` 和 `H10`，见 [交接边界](workshop/workbench/catalog/README.md) |

自动化演练使用独立临时记录、浏览器和测试输入。保留需要的记录再清理本机写区，尤其注意 `.cache/workbench/` 中可能有实际工作记录。研发命令成功仅说明相应范围的验证结果。

## 按角色选择入口

| 现在要做的事 | 从这里开始 |
|---|---|
| 继续研发 | 上面的快速开始、[架构](docs/03-系统架构设计.md)、[模块](docs/04-功能模块设计.md) 和 [协议](docs/05-数据协议设计.md) |
| 交给 AI 做游戏 | 构建并校验空白作者 ZIP，把 ZIP 与可信摘要交给作者。在解压目录按包内 README 和 AGENTS 工作 |
| 接收和复核 | 先按 [工作台](workshop/workbench/README.md) 选择演练入口。查看 [验收标准](docs/02-验收标准.md) 中的身份和证据要求 |
| 只想试玩 | 登记生产内容后用 `npm run preview`。独立作品可打开作者导出的 `game.html`，不需要研发工程 |

## 生成空作者包

当前仅可装配研发候选。创建新目录的上级后，执行 `npm --prefix workshop run release:author -- --candidate --version 1.1.0-rc.1 --out ../.cache/author-probe`。检查部件可运行包内 `node tools/level.mjs author parts cozy-home/spray-bottle@1`。

正式流程需要非空生产清单和干净的 `main`，另需 Python 3.11 以上。下面是本地候选的示例版本，输出目录的父级须存在。首次装配后在新的可写目录解压，保留隐藏文件和随包依赖。需要可信的提交和 ZIP 摘要核对发行身份。

```powershell
npm run release:author -- 1.0.0-rc.1 ../author-build
$commit = git rev-parse HEAD
npm run verify:author -- $commit ../author-build
```

在**作者 ZIP 的解压目录**检查空包。常规作者无需 Git 或 npm 安装。完整图形检查要求 Microsoft Edge 或兼容 Chromium、WebGL 2 与中文字体。静态可用时可先查能力和编辑数据。

```powershell
node tools/level.mjs environment --static
node tools/level.mjs doctor --static
node tools/level.mjs list
node tools/level.mjs author search scene 取景
node tools/level.mjs doctor
```

新包列表应为空。按包内 `docs/QUICKSTART.md` 创建游戏、验证正反例、返修和导出。玩家只需试玩文件。制作中的项目与审批档案应单独保存。

## 完整复验和文档

从干净 `main` 可执行 `npm run test:acceptance -- 1.0.0-rc.1 ../verification`。它会在全新外部目录做两次安装装配、工程测试、双轨、相机及作者交付验证，需要指定的 Windows 图形环境、PowerShell 7 和 Python 图像库。设备、人工评审、跨系统和独立作者试用另验。先看 [验证方案](docs/06-测试与验证方案.md) 与 [构建发布](docs/07-构建与发布规范.md)。日常修改另可执行 `npm run test:dual`、`npm run qa:camera`、`npm run test:author`、`npm run test:release`。`npm run verify:clean -- --pristine` 检查交付前未安装的原始树。

- [需求规格](docs/01-产品需求规格.md) 和 [验收标准](docs/02-验收标准.md) 说明角色、能力、通过条件及测试入口。
- [代码及产品评审](docs/08-代码及产品评审报告.md)、[版本验证](docs/09-版本验证报告.md) 和 [已知问题](docs/10-已知问题及后续计划.md) 说明当前实测范围和限制。
- [协作规范](docs/11-研发团队及协作规范.md) 与 [AGENTS.md](AGENTS.md) 用于维护。新版本更新当前结论，原始轨迹、截图、档案、发行物和过程日志不进入 Git。
