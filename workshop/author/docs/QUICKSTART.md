# 第一次制作

先按 [README](../README.md) 核对可信来源和版本。完整工坊进入 `author/`，单独作者包使用解压根。后文的根目录均指这个含 `tools/level.mjs` 的作者目录。使用 Node.js 24 和包内依赖。选择较短、可写、不经符号链接的路径。用实际项目和修订替换示例中的整个 `my-game@1`。

## 先确定能做哪一步

```sh
node tools/level.mjs environment --static
node tools/level.mjs doctor --static
node tools/level.mjs list
```

- 静态预检失败先[恢复原包](TROUBLESHOOTING.md)。首次空包应返回 `[]`。指定已有项目时先核作品与修订，读[修订与换包](#修订与换包)。接收单修订 JSON 先按[可信接收流程](TRANSFER.md)核对与复建。
- 无图形主机可直接进入选型与静态制作。仅用内置件的项目可按[跨机续验](TRANSFER.md)交接。项目件暂不支持 v1 单修订移交，先确认制作机能跑图形验收。无图形时不执行预览、抓图、回放和导出，不声明可玩。
- 图形主机准备中文字体和 Edge，或[其他 Chromium](TROUBLESHOOTING.md)。运行下面两条。第一条核对浏览器能否启动，第二条继续验证字体、WebGL 2、实际绘制读回、最小场景和截图。`graphicsReady` 为假时查看 `firstFailure`。静态正常可改走无图形路线。

```sh
node tools/level.mjs doctor
node tools/level.mjs environment
```

## 选型和新建

先列出镜头里要看到、要操作的物件。完整工坊在作者目录执行 `node tools/level.mjs assets 摄影三脚架 --workshop ..`，换词查外层 `art-resources/catalog.json`，记录与需求相关的候选及接入条件。单独作者包不带完整资源目录。查看[原生选材与部件](ASSETS.md)，查不到时仍要保留用户的场景需求，说明范围和缺口。

```sh
node tools/level.mjs capabilities scene
node tools/level.mjs author search scene 取景
node tools/level.mjs author search "*" 旋转视角
node tools/level.mjs capabilities rule
```

把需求拆为动作、判定和反馈。记录[设计依据](LEVEL-DESIGN.md)，逐项核对[能力](CAPABILITIES.md)和[素材](ASSETS.md)。先选[投影和取景](LEVEL-FORMAT.md#取景预设)，再决定是否启用 `scene.orbit`。默认草稿是固定正交。解释为何保留或更换、可活动的范围、最近和最远操作、故意遮挡及如何复测。预设属于字段值，不写入能力引用。

先用[相邻开关练习](LEVEL-DESIGN.md#相邻开关练习)检查设计。写下一个判断依据、一次真实操作、一个可见变化、一种能在本局纠正的错误，再写出最接近成功的反例。没有操作或误碰一次也会过关时，先检查初态、规则和目标是否符合需求。

实物操作在创建前多查两项。先找能实现动作的控件，再看指定版本的模型是否有匹配部件。下面以收音机旋钮为例。

```sh
node tools/level.mjs author search control knob
node tools/level.mjs author parts nvidia-simready/appliance-radio-old-a01@1
```

在[部件表](PARTS.md#从实物选择操作)找到对应标识，核对 `verified`、`drive` 和可用动作版本交集。若玩家需要拧动，请分别检查圆弧手势与实际刻度。缺少关节或所需动作时先记录[能力缺口](LIMITATIONS.md)。

要复用已有机构，按[换设备步骤](PARTS.md#把机构用到其他设备)区分普通回弹、保持联动与两段脱扣。用 `node tools/level.mjs author inspect press@1 slide@1 orbit@1` 查 `features` 和 `constraints`。部件太小时选[局部视图](LEVEL-FORMAT.md#平移与命名视图)，再按[镜头按钮与手势](INTERACTION.md#镜头按钮与手势)验证进入、返回和重开。

只为新作品执行下列命令。

```sh
node tools/level.mjs create my-game 42
```

把 `my-game` 换成项目 ID，长度 1–96 个 ASCII 字符。首位用英文字母或数字，之后还可用下划线、连字符和点，末尾不能有点。保留名 `CON`、`PRN`、`AUX`、`NUL`、`COM0` 至 `COM9` 和 `LPT0` 至 `LPT9` 不分大小写，带点后缀也会被拒绝。例如 `my-game` 可用，`COM8.demo` 会被拒绝。种子取 0 至 4294967295 的整数，省略时为 42。已存在的项目不会被覆盖。按返回路径进入编辑器，命令仍从根目录运行。

外部整物先确认本机 `graphicsReady`，建项后按[加入项目](ASSETS.md#把外部整物加入当前作品)核验原件或登记的减量件。用成功返回的 `asset` 查本修订，按[双件选型](ASSETS.md#原件和减量件一起选型)做 `choose` 并带 `--project my-game@1`，再用 `fit` 复核尺寸。把选中项写到布局，可动物件还需配置同名刚体和行为。项目件无法通过 v1 移交。

## 写出游戏

在 `projects/my-game/data/levels/my-game/1/` 编辑以下文件。

1. `level.json` 填入场景、可交互物、位置、规则和成功反馈。查看[字段说明](LEVEL-FORMAT.md)。
2. `solution.json` 填入真实可执行的成功操作。按[输入指南](INTERACTION.md)选择取点方式。
3. `acceptance.json` 填入作者反例。至少一条期望零次结算。用接近成功但缺少关键一步的条件检验误判。
4. 启用模型时增加 `layout.json`，遵循[布局说明](LAYOUT.md)。未启用时不要创建该文件。

新草稿故意没有可通关的预设，未填完会校验失败。可单独检查单个文件，例如 `node tools/level.mjs validate Level projects/my-game/data/levels/my-game/1/level.json`。

## 静态检查

```sh
node tools/level.mjs compose my-game@1
node tools/level.mjs draft my-game@1
node tools/level.mjs layout my-game@1
node tools/level.mjs inputs my-game@1
node tools/level.mjs diagnose my-game@1 --review
```

有模型或旧派生件时先 `compose`，只含原生几何的首次草稿可跳过。先记录旧采集，再重新组合。`layout` 的建议须经确认写回源文件才会在画面生效。按[风险复核](TESTING.md#风险复核)查看缺测、超界和首错。无图形且无项目件时可转[静态移交](TRANSFER.md)。

## 美术和实际操作

| 制作阶段 | 需要做的额外工作 | 停点 |
|---|---|---|
| 灰盒 | 先试玩法、必要动作和反例。灰盒不需要正式样板 | 通过完整技术检查可试玩，正式美术仍待审 |
| 代表样板 | 按[三维质量](VISUAL-QUALITY.md)准备 `fit` 和 `visual` 配置。组合后 `visual`，可用 `views` 提前审图。`cover` 后 `review-art` 并核对实际六视图 | 待负责人确认再按样板批量制作 |
| 正式实例 | 逐件映射确认过的样板及版本，覆盖可见装饰。重验几何、拾取和净空。`check` 通过后 `review-art` 再送审 | 核实独立审核决定，自检不授予批准 |

本机图形验证从实际预览开始。在终端运行 `node tools/level.mjs preview my-game@1`，打开返回的 `url` 或 `gameUrl`，试玩后 Ctrl+C 停止。按下面顺序逐条执行，先读结果再继续。

```sh
node tools/level.mjs cover my-game@1
node tools/level.mjs check my-game@1
node tools/level.mjs verified my-game@1
node tools/level.mjs diagnose my-game@1 --review
node tools/level.mjs usage my-game@1
node tools/level.mjs export my-game@1
```

`cover` 后先对照四种尺寸的原图和碰撞叠图。`check` 后检查[两端动作和反例](TESTING.md)。失败先保留首错并执行 `node tools/level.mjs diagnose my-game@1`，修复后从受影响的步骤重做，不得只补失败局。复开 `output/my-game/1/game.html` 和实际网站，按[交付说明](EXPORT.md)列出仍待用户确认的项目。

## 修订与换包

```sh
node tools/level.mjs revise my-game@1
node tools/level.mjs list
```

仅在需要更改已有作品时执行 `revise`。首个参数指定要复制的父版。新号按项目当前最大值加一，继续使用返回的 `key`，不要自行推断。工具复制三份源和可选 `layout.json`，更新所选 `visual/input` 记录的修订号，按原样复制 `fit`。需要单独检查布局内的导航版本、设计说明、共用 `budget.json` 和 `selfcheck/layout-plan.json`。旧采集、自检、签收和导出不继承。

含项目件时，`revise` 按所选父版继承已核验的资源引用。原件、成品和记录保存在该项目的 `assets/` 下。保留整个项目，单独复制布局会缺模型。增补资源后重新组合、自检与导出。修改已导出的作品先建新修订。

换工具包时保留原包、完整项目和旧输出。可信备份先在同版空副本验证，再在新包独立副本中核对兼容性。资源目录增加本身不要求重新取件。按父修订读回每个模型，用 `revise` 在新修订重做组合、预检、采图、自检和复开。仅认可仍获准的同一物件和明确兼容的减量记录。遇到 `E_LOCK`、`E_APPROVAL` 或 `E_PROOF` 时保留现场，按[排错](TROUBLESHOOTING.md)核查，不能改锁或混用不同包的移交件。
