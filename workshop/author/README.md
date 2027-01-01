# AI 关卡开发工具包

用自然语言需求制作三维浏览器游戏。交给玩家可试玩的文件，给后续作者留下可编辑的项目，给验收人提供可复核的结果。先读 [作者工作约定](AGENTS.md) 和 [快速开始](docs/QUICKSTART.md)。不需要 Git、历史项目、授权服务或联网安装。

这是空白创作工具。先确认运行环境，再把需求写成一句可试玩的目标。玩家从哪里看出下一步，该做什么动作，做错后怎样在这一局修回来？预先想出一种“只差一步”的情况，写清它为何还不能过关。可从[相邻开关练习](docs/LEVEL-DESIGN.md#相邻开关练习)学习设计，再按本次目标重新选材和验证。

## 先确认手里的包

完整工坊的作者根是 `author/`。先在这里运行 `node tools/level.mjs assets 摄影三脚架 --workshop ..`，用需求中的物件和用途查同版外层 `art-resources/catalog.json`。普通 `assets` 只查内置。按[选材步骤](docs/ASSETS.md)加入项目后，`assets 关键词 --project 项目@修订` 查看可用整物。单独作者包的作者根是解压根，未附外层目录和案例。可用内置件制作，或复验同版已锁定且文件齐全的项目。`asset add` 即使带 `--offline` 也需要同版完整工坊。

通过独立可信渠道核对发行 ZIP 的 SHA-256 和版本，解压到可写普通目录，保留原 ZIP、隐藏文件和依赖。以下所有命令从作者根运行。准备 Node.js 24，核对 `package.json`、全量清单 `CONTENTS.sha256` 和实物。不要修改固定文件。换包时使用另一个空目录。

```sh
node --version
node -p "require('./package.json').version"
node tools/level.mjs environment --static
node tools/level.mjs doctor --static
node tools/level.mjs list
```

首次空包的作品列表是 `[]`。静态检查失败时先[排错](docs/TROUBLESHOOTING.md)，不要创建或接收作品。静态可用时按实际环境选一条路线。

| 当前情形 | 直接下一步 | 何时停下 |
|---|---|---|
| 本机有 Edge 或兼容 Chromium 和中文字体 | 运行 `node tools/level.mjs doctor`、`node tools/level.mjs environment`。按[首次制作](docs/QUICKSTART.md)分解玩法与验证 | 读 `graphicsReady` 和首个失败阶段。不能实际绘制时转静态路线 |
| 没有 WebGL、浏览器或图形桌面 | 做静态检查。无项目件的修订可按 [v1 跨机续验](docs/TRANSFER.md)移交 | 含项目件时暂停图形验收。首次取件前先确认制作机能绘制。不声称已出图、可玩或已签收 |
| 接手续修或异机验收 | 对照 `list` 核对项目与父版。移交 JSON 先[核验并接收](docs/TRANSFER.md)。已交作品按[修订说明](docs/QUICKSTART.md#修订与换包)另开版本 | 同名、摘要不符或来源不明时保留原件，不能覆盖 |

## 先找能力，再决定做法

从[玩法索引](docs/CAPABILITIES.md#按玩法查能力)按玩家要做的事查找。完整清单有 9 类 38 项，物理参数分布在场景、物体和行为中。例如查“受力”可以找到推动方式、质量、可动轴和姿态检查。用下面的命令列出本包能力、查组合与取景。

```sh
node tools/level.mjs capabilities
node tools/level.mjs author search "*" 受力
node tools/level.mjs capabilities scene
node tools/level.mjs author search scene 取景
node tools/level.mjs author search "*" 旋转视角
```

要操作模型上的旋钮、滑杆或按键，先按[部件指南](docs/PARTS.md#从实物选择操作)查询准确的模型版本，再创建作品。例子可用 `node tools/level.mjs author parts nvidia-simready/appliance-radio-old-a01@1`。先找真实面板上的用途，再核对 `partId`、可驱动状态和动作版本。最后确认手势、行程、刻度和松手后的状态。目录能查到模型，并不保证每个部件都能动。

已有按键或滑杆可以配置[保持、互锁与再次压入脱扣](docs/PARTS.md#把机构用到其他设备)。用 `node tools/level.mjs author inspect press@1 slide@1 orbit@1` 查当前包的可选功能。近看小部件时可配[平移、聚焦和预设视角](docs/LEVEL-FORMAT.md#平移与命名视图)，用真实按钮切换、返回或重置镜头。

`scene.camera` 选择投影，`scene.framing` 选择取景和活动范围，`scene.orbit` 决定是否可转。三者分别核对。再查玩家动作、状态、判定和反馈。使用 `node tools/level.mjs help` 查看命令。写入限 `projects/<id>/`，导出由工具生成到 `output/`。

| 当前问题 | 使用手册 |
|---|---|
| 选材、比例、接地、部件和多角度样板如何检查 | [三维质量与样板](docs/VISUAL-QUALITY.md) |
| 如何查询能绑定的部件、端点和动作限制 | [模型部件与角色绑定](docs/PARTS.md) |
| 如何把操作连到灯光、声音和胜利条件 | [信号与联动](docs/PARTS.md#信号与联动) · [反例断言](docs/INTERACTION.md#反例和实收证据) |
| 如何判断能否实现，如何设计挑战 | [能力查询](docs/CAPABILITIES.md) · [玩法设计](docs/LEVEL-DESIGN.md) · [能力边界](docs/LIMITATIONS.md) |
| JSON、三维模型、物理体如何配置 | [字段](docs/LEVEL-FORMAT.md) · [素材](docs/ASSETS.md) · [布局](docs/LAYOUT.md) |
| 怎么验证操作、画面与结算 | [解法与反例](docs/INTERACTION.md) · [测试](docs/TESTING.md) · [排错](docs/TROUBLESHOOTING.md) |
| 如何交付试玩、备份或空包 | [独立游戏和可编辑项目](docs/EXPORT.md) |

### 目录

- `projects/<id>/` 保存作者项目、测试结果和各次修订。由 `create` 按需创建。
- `output/<id>/<revision>/` 保存导出结果。用 `game.html` 直接体验，或运行本地站。
- `runtime/`、`licenses/`、`tools/` 为固定发行内容。[素材许可](licenses/ASSETS.md)与[运行库声明](licenses/LIBRARIES.md)随工具交付。

项目和输出默认不进入本工具的版本控制。请单独备份。需要给另一位作者一份空工具包时运行 `npm run pack -- fresh-kit`，仅分发 `bundles/fresh-kit/`。它包含安装好的运行依赖，不带当前项目、操作记录或仓库历史。
