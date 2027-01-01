# AI 3D 互动游戏工坊

AI 和关卡设计者可以用这套工坊制作在浏览器里运行的 3D 互动游戏。用 JSON 选模型、绑定可动部件、配置物理行为和通关条件，再用鼠标和模拟触摸回放正解与反例。验证通过后，可把单关导出为离线 `game.html` 或静态网站。

**当前处于基础研发阶段（`foundation`）。** [生产清单](workshop/tools/suites.json)中没有正式关卡。仓库保留 [11 个回归修订](qa/fixtures/manifest.json)，其中 9 个可在工作台只读试玩。要马上体验推、提、掉落和堆叠，请打开工作台中的 **`interaction@3`（积木实验场）**。新装配的作者包从空项目开始。

| 你手上有什么 | 下一步 |
| --- | --- |
| 从 GitHub 检出源码，要制作游戏 | [从源码开始制作游戏](README.md#从源码开始制作游戏)，装配包含资源索引和教学案例的 `AI-Workshop` |
| 完整工坊 `AI-Workshop` | 从解压根读 `AGENTS.md`，先查 `art-resources/catalog.json`，再进入 `author/` 操作 |
| 单独的 `AI-Level-Authoring` | 按包内 `AGENTS.md` 和[首次制作指南](workshop/author/docs/QUICKSTART.md)使用原生工具。这个包只有内置模型，未附外层资源目录和教材 |
| 工坊源码，要查看引擎或试玩回归场景 | [从源码试玩](README.md#从源码试玩)，打开工作台 |
| 导出的作品 | 双击 `game.html`，或按[试玩交付说明](workshop/author/docs/EXPORT.md)启动随附站点 |

## 从源码开始制作游戏

**先按需求选场景，再按交付方式选模型。** [完整美术资源目录](reference-library/art-resources/README.md)按版本登记多个来源，解压后用下方命令核对实际范围。原生工具可直接摆放其中已安装的模型。写实是对画面的要求，不限定品牌。仅在用户要求只用内置原件时才把库存当作选材范围。

已拿到完整工坊时跳过装配。只有 Git 检出时，在仓库根用 Node.js 24、npm 11 和装有 `xlrd==2.0.2` 的 Python 3 运行以下 PowerShell 命令。详见[装配前提](docs/07-构建与发布规范.md#带教学案例的工程候选)。示例编号用于本地试作，每次使用新的输出和解压目录。

```powershell
npm run setup
New-Item -ItemType Directory -Path .cache -Force | Out-Null
node reference-library/delivery/build.mjs --candidate --version 0.0.0-rc.1 --out .cache/teaching-01
Get-FileHash -Algorithm SHA256 .cache/teaching-01/AI-Workshop-v0.0.0-rc.1.zip
```

核对 `build.json` 的候选状态、版本和摘要。向其他作者提供外层 `AI-Workshop-v*.zip` 及可信摘要，保留整个目录结构。本机试作时可以这样进入解压根，用本次需求的关键词替换示例。

```powershell
Expand-Archive -LiteralPath .cache/teaching-01/AI-Workshop-v0.0.0-rc.1.zip -DestinationPath .cache/game-01
Set-Location -LiteralPath .cache/game-01
node -e "const {sources,items}=require('./art-resources/catalog.json');console.log('来源数',sources.length,'候选数',items.length)"
Set-Location -LiteralPath author
node tools/level.mjs assets 手机 --workshop ..
node tools/level.mjs assets 收纳 --workshop ..
```

按[完整目录选材说明](reference-library/art-resources/README.md)比较外形、交互、接入成本和许可。例如直板手机 `NW-0365` 已装，可用 `asset`。翻盖手机 `NW-0351` 是可试取的整物，不能直接翻盖。允许制作期联网时按[作者操作示例](workshop/author/docs/ASSETS.md#把外部整物加入当前作品)执行返回的 `add`，使用成功返回的项目模型 ID。普通 `assets` 查内置，`--project` 查内置和该修订。玩家作品需在无工坊、无缓存、无外网条件下验证。

## 从源码试玩

在 Git 检出的仓库根目录使用 **Node.js 24.x 和 npm 11.x**。`setup` 在 `workshop/` 和 `art-review/catalog/` 分别执行 `npm ci`，需要可用的 npm 源或完整依赖缓存（可设置 `WORKSHOP_NPM_CACHE`）。试玩浏览器需要支持 WebGL 2 和 WebAssembly。

```powershell
npm run setup
npm run check
npm run build
npm run workbench -- --local
```

打开终端打印的地址，默认是 http://127.0.0.1:4192/desk/ 。端口占用时追加 `--port 4193`。服务运行期间保留终端，用 Ctrl+C 退出。

- **[`interaction@3`](qa/fixtures/levels/interaction/3/level.json)**　直接拖动能推积木，长按半秒再移动能提起积木。把三块积木叠稳，松手后保持一秒。拖动空白处转动视角，滚轮或双指缩放。
- **[`lab@2`](qa/fixtures/levels/lab/2/level.json)**　把两颗球都移到目标区外。拖出最后一颗时先按住，再松手等半秒，观察区域清空和实际通关的区别。
- **`gallery@1` 至 `gallery@6`**　从「小熊的书桌」到「木桌上的果实」，对照相同交互在不同美术场景中的表现。

工作台的演练记录不用于正式签收。换演练库、批量验收和美术复核见[工作台指南](workshop/workbench/README.md)。

## 可以组合哪些玩法

[能力注册表](workshop/contracts/registry.json)登记了 **9 类 38 项能力**。[按玩法查能力](workshop/author/docs/CAPABILITIES.md)适合选型，[验收标准](docs/02-验收标准.md)逐项对应实现和测试。

| 玩法 | 可以配置什么 | 设计时要验证什么 |
| --- | --- | --- |
| 搬运、整理与堆叠 | 重力、碰撞、拖动、吸附、推动与提起、区域计数、姿态和堆叠 | 用 `pushLift` 偏心推动可转动的刚体，检查落下、滑动和支撑。仍被拿着或尚未稳定时不能过关 |
| 观察与寻找 | 正交或透视取景，在 `scene.orbit` 选用转镜、缩放、[平移与命名视图](workshop/author/docs/LEVEL-FORMAT.md#平移与命名视图) | 先移动部件再聚焦，切换视角后返回原构图。重置镜头保留操作进度，重新开始则恢复整局 |
| 机械操作 | `press` 按压、`toggle` 切换、`rotate` 旋转、`slide` 滑动、`hinge` 开合。可配真实手势、刻度表、保持键组和两段锁扣 | 对照模型的轴、支点、端点和刻度，检查方向、限位、松手状态、联动和中断恢复 |
| 多步骤机关 | 用信号与 `link` 联动控件、指示器和声音，用 `state`、`all`、`hold` 等组合条件 | 测试顺序错误、短暂经过目标和缺少最后一步，确认玩家能看懂反馈并重试 |

[作者版](art-review/author/README.md)默认安装 **65 件**，其中 Grab3D Cozy 29 件、NVIDIA SimReady 24 件、NeoWorld 12 件。制作时从[完整资源清单](reference-library/art-resources/README.md)选材，按[许可要求](workshop/author/licenses/ASSETS.md)署名。[研发基线](art-review/catalog/README.md)保留 515 件旧模型，作者版复用其中 45 件并增补 20 件。其余 470 件沿用原 ID 和原文件，可从已组合项目或[可选离线包](art-review/author/README.md#旧项目)恢复。

其中 **11 件模型**有[部件记录](workshop/contracts/parts/records.ts)，共 37 个部件，其中 **32 个**已验证且可驱动。选材时分别核对外观、物理碰撞体和可动部件。

**换一台设备怎样复用**　先查模型允许的动作，再为实例分配角色和控件。[保持键组](workshop/author/docs/PARTS.md#保持键组)通过 `pressGroups` 引用同一机身的按键，可配置互斥、联动或再按释放。[两段压杆](workshop/author/docs/PARTS.md#两段压杆)用 `slide.latch` 表达卡位、再次压入脱扣和回程。换模型时保留规则，重查新部件的端点、方向与操作面。详见[跨设备复用](workshop/author/docs/PARTS.md#把机构用到其他设备)。这些选项按需启用，已有场景不会自动获得锁扣或改用新手势。

从仓库根目录查询对象和控件，或启动模型浏览器（默认端口 4196，查看后用 Ctrl+C 退出）。

```powershell
npm run workshop -- list object 书本
npm run workshop -- list control
npm --prefix art-review/catalog run view
```

当前还不支持真实拆卸与装回、自动导入任意 USD 关节，或让活动部件直接承重、推挤其他刚体。设计前先查[能力边界](workshop/author/docs/LIMITATIONS.md)。

## 让 AI 制作一个关卡

作者包提供模型、命令行工具、配置规范和播放器。你使用的 AI 负责理解需求、设计玩法和编写配置。包内不含大语言模型服务或账号。

从[完整工坊](README.md#从源码开始制作游戏)的 `art-resources/` 查素材，从 `reference-library/` 查同版的 [A 至 F 系列参考库](reference-library/README.md)，在 `author/` 创建空白项目。系列应用已装成可修改的本地网页，按各系列说明从 `demo/` 运行 `node start.mjs`。标准单关导出不包含这些网页。

按[能力对照表](reference-library/CAPABILITIES.md)查 A 系列的选站、追蝶，B 系列的上架、收纳、堆叠，C 系列的收录机多部件联动，D 系列的双表调谐、压杆锁扣和货箱放稳出线，E 系列的开关接线、喷瓶按压时机和击槌推球，F 系列的横纵轨道互挡、移除支撑后按层验色和分档调火。[参考库维护与校验](reference-library/README.md#维护清单和验证范围)覆盖案例、应用和兼容变体。教材与项目隔离，作者包仍从空项目开始。

在研发工程根目录运行 `node reference-library/c-series/play.mjs` 可以[试玩 C 系列](reference-library/c-series/README.md)。收录机的换带、节目、录音及回听属于关卡应用。标准作者包复现的是对应的原生机械关卡。

运行 `node reference-library/d-series/play.mjs` 可以[试玩 D 系列](reference-library/d-series/README.md)。静夜寻台、早餐订单和港口吊装的单箱落稳由工坊判定。D2 的吐司与烤色、D3 的吊机控摆、风力、平板车和三单调度在应用中实现。标准作者包导出 D3 时可复现[单箱转运练习](reference-library/d3-harbor/README.md)。

运行 `node reference-library/e-series/play.mjs` 可以[试玩 E 系列](reference-library/e-series/README.md)。工坊负责八开关灯阵、三盆独立的喷雾判定和单球落槽。立体灯罩、雾滴、辅助操作与三局比赛在应用中实现。

运行 `node reference-library/f-series/play.mjs` 可以[试玩 F 系列](reference-library/f-series/README.md)。工坊负责双车就位、彩珠按层判稳和披萨两段调火后开门。救护车离场、逐颗放行、调火辅助和托盘出炉在应用中实现。查[验证方法](reference-library/f-series/TESTING.md)可对照原生回放与试玩操作。

### 从源码装配空白作者包

仅在单独研发、测试或交付原生工具组件时使用。制作游戏请按[完整工坊入口](README.md#从源码开始制作游戏)操作，完整工坊已含此组件。研发人员在 `main` 上完成 `setup` 后，从仓库根目录运行下面的 PowerShell 命令。`0.0.0-rc.1` 只作本地演练编号。重复装配要换一个尚不存在的输出目录。

```powershell
npm --prefix workshop run release:author -- --candidate --version 0.0.0-rc.1 --out ../.cache/author-probe
```

输出在仓库的 `.cache/author-probe/`，包含 `AI-Level-Authoring-v*.zip`、`SHA256SUMS` 和 `build.json`。确认 `state` 为 `engineering-candidate`。该组件不含外层资源目录清单和教材。正式发行另有验收流程。

### 在作者包里查部件、建草稿

以下命令都在**解压后的作者包根目录**执行。使用 Node.js 24，无需安装 npm 依赖。首次 `list` 应返回 `[]`。

```powershell
node tools/level.mjs environment --static
node tools/level.mjs doctor --static
node tools/level.mjs list
node tools/level.mjs capabilities
node tools/level.mjs author search control 旋钮
node tools/level.mjs author search control 互锁
node tools/level.mjs author search control 再压一次弹起
node tools/level.mjs author inspect press@1 slide@1 orbit@1
node tools/level.mjs author assets 按钮 --action press@1
node tools/level.mjs assets 旋钮 --action rotate
node tools/level.mjs author parts cozy-home/thermostat@1
node tools/level.mjs author parts nvidia-simready/appliance-radio-old-a01@1
```

`author search control` 查工具包支持的动作，[`assets`](workshop/author/docs/ASSETS.md) 按名称、部件或动作找模型，`author parts` 按完整模型 ID 核对部件。例如查旋钮可以找到恒温器的 `dial` 和收音机的多个旋钮。用 `assets --drivable` 查看有哪些模型含可驱动部件。

创建前先写清玩家根据什么线索作选择，做错后能看见什么变化，怎样在这一局纠正。可以先看[相邻开关练习](workshop/author/docs/LEVEL-DESIGN.md#相邻开关练习)，再为自己的玩法设计一个[近失误反例](workshop/author/docs/TESTING.md#从错误倒推反例)。实物操作还要比对模型面板和部件查询结果。

```powershell
node tools/level.mjs create my-game 42
```

`create` 只建草稿。接下来编辑 `projects/my-game/data/levels/my-game/1/` 中的文件。以收音机调台为例，下面是配置思路，可对照教材中的 C3 和 D1。

| 文件 | 作者要完成的设计 |
| --- | --- |
| `layout.json` | 在 `level.json` 启用 `scene.art` 的 `art@1` 后，用 `placements[].bind` 绑定机身。按面板文字核对 `partBindings`，调频（TUNING）选 `knob6`，音量（VOLUME）选 `knob2`。只选 `verified` 且允许 `drive` 的部件，核对 `supports` 与 `installed` 的交集 |
| `level.json` | 在 `objects[].controls` 中为调频旋钮设置 `"type": "rotate"` 和 `"gesture": "arcDrag"`，按刻度设有限角度和模拟频率范围。结合模式、频率和天线位置给出信号强弱提示，松手并稳定达标才通关 |
| `solution.json` | 写出能实际重放的选模式、调节和松手步骤。操作步骤引用布局中的部件角色，换视角后重新核对取点 |
| `acceptance.json` | 至少写一条 `expected.settlements` 为 0 的反例，例如选错模式却把频率调准，或拖动中短暂扫过目标频段。用信号值核对未通关的原因 |

把真实操作写进[部件配置](workshop/author/docs/PARTS.md)和[回放步骤](workshop/author/docs/INTERACTION.md)。

- **按键与开关**　`button1` 对应磁带区的 PAUSE，支持 `press`，行程约 8.77 毫米，松手回弹。`requireReturn` 只控制再次按下的时机。若要额外设计供电开关，可选独立开关模型的 `rocker`。按键触发 `link` 翻转 `flag` 能保持逻辑状态，按键本身仍会回弹。
- **旋钮与滑杆**　默认手势是水平拖动。跟手绕中心转用 `arcDrag`，从可见外缘起手。沿轴滑动用 `axisDrag`。三档等分要设 `"steps": 2`，核对最小、中间和最大档。`reverse` 只反转数值映射。

### 验证后再交给玩家

1. **静态检查**　按[关卡格式](workshop/author/docs/LEVEL-FORMAT.md)填完草稿。含模型时先运行 `node tools/level.mjs compose my-game@1`，再将 `compose` 依次换成 `draft`、`layout` 和 `inputs`。纯几何新草稿可从 `draft` 开始。没有图形环境时按[移交指南](workshop/author/docs/TRANSFER.md)继续。
2. **试玩与回放**　在有 Edge 或兼容 Chromium、中文字体和 WebGL 2 的机器运行 `node tools/level.mjs doctor` 和 `node tools/level.mjs environment`。按[测试指南](workshop/author/docs/TESTING.md)依次执行 `preview`、`cover`、`check`、`verified`，核对画面和两种输入的正反例。
3. **导出**　当前修订的 `check` 完整通过后，运行 `node tools/level.mjs export my-game@1`，复开 `output/my-game/1/game.html` 和 `site/`。真机手感、可读性和挑战度还需实际试玩。

## 研发与验收

回到**仓库根目录**执行以下命令。先完成安装和构建。浏览器自动化需要 Edge、可用的本机回环端口及创建子进程的权限。

| 目的 | 命令 |
| --- | --- |
| 核对源文件、文档、类型和模型引用 | `npm run check`。单独核对文档索引和能力映射可运行 `npm run verify:docs` |
| 基础阶段回归 | `npm run test:foundation`，详见[基础验证](qa/foundation/README.md) |
| 默认、观测及集成测试 | `npm test`、`npm run test:observe`、`npm run test:integration` |
| 播放器、工作台与资源浏览器 | `npm run test:browser` |
| 机械交互与相机端到端回归 | `npm run test:mechanical`，在 Edge 中核对[受控回放、故障对照和实时触摸](qa/dual/README.md#机械交互演练) |
| 双轨工具自测与相机检查 | `npm run test:dual`、`npm run qa:camera`、`npm run qa:camera -- browser`。完整场景和性能采样另见[相机专项](qa/camera/README.md)中的 `-- scenarios` 和 `-- budget` |
| 交接演练 | `npm run test:handoff`，核对操作员演练、E03 受控作者样例及 H10 模拟签发、接收和重复接收 |

要试改回归场景，先复制到新目录。`npm run workshop` 的相对路径从 `workshop/` 解析。下面三条命令分别创建副本、校验并与原修订比较，未修改时应返回 `equal: true`。

```powershell
npm run workshop -- init --from ../qa/fixtures/levels/lab/1 --out .cache/try/levels/lab/1
npm run workshop -- validate --dir .cache/try/levels/lab/1
npm run workshop -- diff --from ../qa/fixtures/levels/lab/1 --to .cache/try/levels/lab/1
```

**独立发行完整工坊**　生产清单合法为空也可运行 `npm run release:workshop -- <版本> <仓外新目录>`，对生成的待审材料单独执行 `npm run verify:workshop -- <可信提交> <可信完整包SHA256> <本轮目录>`。先读[工坊独立发行与复核](docs/07-构建与发布规范.md#工坊独立发行与复核)。两条命令仅供研发和复核人员使用，AI 作者照常使用一个完整 ZIP。

**出现 `E_NO_PRODUCTION` 时**，先检查[生产登记](workshop/tools/suites.json)。当前生产清单为空，`npm run preview`、`npm run test:play`、`npm run qa:dual`、`npm run test:acceptance` 和根目录的 `npm run release:author` 会按设计停止。已有作品可在作者包内预览。`npm run verify:author` 用于核验正式流程装配的待审包，不能用来批准研发候选。

| 要查的内容 | 入口 |
| --- | --- |
| 引擎与数据 | [系统架构](docs/03-系统架构设计.md) · [能力实现](workshop/capabilities/) · [数据协议](docs/05-数据协议设计.md) · [协议源文件](workshop/contracts/) |
| 关卡设计与画面 | [玩法设计](workshop/author/docs/LEVEL-DESIGN.md) · [布局与碰撞](workshop/author/docs/LAYOUT.md) · [美术复核](workshop/author/docs/VISUAL-QUALITY.md) |
| 正式验收与发行 | [测试方案](docs/06-测试与验证方案.md) · [构建发布](docs/07-构建与发布规范.md)。游戏完整验收另需正式生产登记和独立计划 |
| 协作与交接 | [仓库约定](AGENTS.md) · [协作规范](docs/11-研发团队及协作规范.md) · [验收交接](workshop/workbench/catalog/README.md) |

[产品需求](docs/01-产品需求规格.md)定义交付对象，[模块说明](docs/04-功能模块设计.md)解释操作与反馈，[已知问题与待验项目](docs/10-已知问题及后续计划.md)列出当前限制。学习最小关卡的判断逻辑可看[包裹入位](workshop/contracts/README.md#示例包裹入位)，对照松手、擦边和停稳三个条件。

本机缓存、演练记录、审批档案和构建产物不随源码提交。清理前先确认 `.cache/workbench/` 等目录中是否有需要保留的工作记录。
