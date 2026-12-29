# 小小物境 · A 系列基础交互与 B 系列空间摆放

六份独立的关卡教材，面向使用工坊的 AI 作者和关卡设计者。A 系列制作基线为 `da6cc17`，B 系列为 `f0630d8`。两组使用相同的关卡格式，B 系列另调整了导出页的窄屏署名布局。教材不占用生产关卡编号，不随空白作者包安装，也不改变回归夹具。

**给 AI 作者的入口**　先按下表选一关，或在[能力对照表](CAPABILITIES.md)按能力 ID 查到具体字段。A1、A2、A3 的当前例为修订 2，B1、B2 为修订 3，B3 为修订 1。按索引中的 `revision` 读取。想对比平移与偏心推、吸附与锁定，另读[同一关卡的不同做法](VARIANTS.md)。查语法、默认值和冲突时以配套作者包的 `docs/LEVEL-FORMAT.md` 和 `author inspect` 为准。

六关均选用 `perspective`，B1、B2 用 `mild@1` 减小远近造成的视觉差异，其余用 `natural@1`。通过 `scene.orbit` 开放水平环绕、俯仰和缩放。拖动空白处转镜，滚轮或双指缩放。点“近看”便于选中小目标，各关的俯看按钮方便核对相对位置。“重置镜头”只恢复构图，保留游戏进度。

初始构图为转镜留出了空间。制作新关卡时，要在窄屏、斜看和转到背面时分别检查目标大小及遮挡。用 A 系列的 `reacquire-after-view` 学习如何切换视角后重新拾取目标，再复位核对进度。自由拖动转镜还需要在导出的玩家页面另行测试。

## 从要解决的问题选例

| 需求 | 先看哪关 | 读哪些字段 | 别漏掉什么 |
|---|---|---|---|
| 清空、移出、放稳、避免压线 | [A1 弹珠清场](a1-marble/README.md) | `zones`、`drag`、`hold`、`countInZone` | 手里拿着和越界都不能算成功 |
| 单轴滑动、选站、多解、信号匹配 | [A2 小火车选站](a2-train/README.md) | `rail`、`click` 的 `action`、`any`、`not`、`at` | 两侧都亮时，两条分支都要拒绝 |
| 追踪移动目标、分类点击、误触后恢复 | [A3 温室送蝶](a3-garden/README.md) | `wander`、`eliminated`、`compare` 的 `property` | 蜜蜂能重复操作，放飞进度独立保留 |
| 推书角转向、横书竖放、架内成排 | [B1 彩书上架](b1-books/README.md) | `book`、`pushLift`、`row.assist`、`row`、`compare` | 书在桌面排齐仍未上架。分别验证架板高度、架内范围、整组前后差和换序 |
| 收拾散落物品、从上方入盒、辅助归位 | [B2 八色蜡笔收纳](b2-crayons/README.md) | `physics.parts`、`snap`、`viaTop`、`countInZone`、`angle`、`at` | 七支入盒不算完成。两支交换色位、自然落入后也应计数，拿出后计数回退 |
| 短推、长提、真实堆叠 | [B3 三层积木塔](b3-tower/README.md) | `pushLift`、`carryHeight`、`stack`、`still` | 逐层核对支撑和组合重心，手里举得够高也不能结算 |

[机器可读索引](case-index.json) 中，先用 `byCapability` 或 `byAsset` 找到当前案例代码，再用 `examples[].code` 找到文件。每关的 `capabilities` 含完整依赖，扣除本关的 `dependencyOnly` 即得直接选择或由字段启用的能力。例如查 `studio@1` 可看 A1、A3，A2 由 `railway@1` 间接引入。旧版对照单列于 `variants`。每次只使用同一修订的规则、布局、解法与预期。

## 怎样复用

1. **先写成功与差一步的状态。** 读该关的 `example/level.json`，从 `winCondition` 往前追到标签或对象 ID、行为和物理类型。对照 `verification/solution.json` 与 `verification/acceptance.json`，找出哪一步改变了结果。单关说明另列出需要额外观察的情况。
2. **选择外观和交互。** 在 `example/layout.json` 按 `bind` 找到对象的外观，区分目录模型、几何造型和纯装饰。B1 用组合几何定义书脊朝向，B2 混用目录笔和几何笔。交互均作用于整物，未示范操纵模型内部的可动部件。
3. **另建作品或派生修订。** 新作品从作者包 `create` 返回的目录开始。改已有作品先用 `revise` 指定父版，使用命令返回的新键。核对关卡 `id`、两份验证文件的 `levelId`、三份文件的 `revision` 与 `seed`，以及布局的 `navigation[].revision`。修改对象 ID 时跟查绑定、规则、信号和回放目标。
4. **先定预期再运行。** 在新项目中写出可区分误操作与成功的末帧状态和结算次数，再执行下方检查。验证材料只供作者使用，玩家文件用作者包导出。不要把参考库、解法或测试记录放进玩家文件。

## 在空白作者包中复现原例

复现原例时才需要复制父版。下面使用 PowerShell，在干净的同版作者包根目录运行，教材目录与作者包并排摆放。先按包内 `docs/QUICKSTART.md` 预检环境。选定一个未创建的 ID，不覆盖已有项目。原例四份源文件必须使用同一个修订。完整工具包已含模型，运行时不从外站取资源。

```powershell
$library = Resolve-Path ../reference-library
$entry = (Get-Content (Join-Path $library 'case-index.json') -Raw | ConvertFrom-Json).examples |
    Where-Object { $_.code -eq 'A1' }
$id = $entry.id
$key = "$id@$($entry.revision)"
if (Test-Path -LiteralPath "projects/$id") { throw "项目已存在，请在新的空包中复现" }
node tools/level.mjs create $id $entry.seed
if ($LASTEXITCODE) { throw "项目创建失败" }
for ($r = 1; $r -lt $entry.revision; $r++) {
    $parent = Join-Path $library "$id/revisions/$r"
    $base = "projects/$id/data/levels/$id/$r"
    foreach ($file in 'example/level.json','example/layout.json','verification/solution.json','verification/acceptance.json') {
        Copy-Item -LiteralPath (Join-Path $parent $file) -Destination $base -ErrorAction Stop
    }
    $result = node tools/level.mjs revise "$id@$r"
    if ($LASTEXITCODE -or ($result | ConvertFrom-Json).key -ne "$id@$($r + 1)") { throw "修订号不符" }
}
$target = "projects/$id/data/levels/$id/$($entry.revision)"
foreach ($file in $entry.level, $entry.layout, $entry.verification.solution, $entry.verification.cases) {
    Copy-Item -LiteralPath (Join-Path $library $file) -Destination $target -ErrorAction Stop
}
foreach ($step in 'compose','draft','layout','inputs','cover','check','verified') {
    node tools/level.mjs $step $key
    if ($LASTEXITCODE) { throw "$step 未通过" }
}
```

将选择条件中的 `A1` 换成 `A2`、`A3`、`B1`、`B2` 或 `B3` 即可复现对应关卡。图形步骤需要本机兼容浏览器和 WebGL 2。仅具备静态条件时，先运行到 `inputs`。结果和自动生成的美术文件保留在新项目中。每个案例按单关导出，不共用关卡进度。

## 怎样从验收用例查到连续帧

读 B 系列时，先从索引的 `examples[].teaching` 选目标。沿 `paths` 找到规则，按 `cases` 查验收用例。末帧的 `expected.raw` 能证明最后停在哪里，但拿起后又放回原处，末帧可能和没动过一样。要核实中途发生的动作，按以下步骤读取刚才运行的那一局。

1. 在作者包根目录执行 `node tools/level.mjs verified b2-crayons@3`，或换成刚通过 `check` 的关卡键。核对输出中的 `key` 和 `seed`。从 `selfcheck.path` 打开本次回放的 `summary.json`。下文各路径都相对 `projects/<id>/`。重复执行 `verified` 只复核已有记录，不会多跑一局。
2. 在 `summary.json` 的 `cases` 里按 `caseId` 和 `mode` 选一条。例如查 `free-swap` 的 `mouse`，再用 `touch` 复查另一端。正解用 `kind: "solution"`、`caseId: "solve"`。打开该条的 `path`，从单局 `evidence` 数组找到以 `.frames.json` 结尾的路径。不要猜测用例序号或选最新目录。
3. 在这份帧文件里，顶层 `input` 记录实收手势，各物理步的 `frames[].inputs` 记录动作。按物体 ID 对照 `frames[].objects`，结合 `tick` 追踪操作前后变化。核对整局结算次数，再检查关键帧。

| 想确认的操作 | 选用例与观察点 |
|---|---|
| [B1 推书角](b1-books/README.md) | `corner-push` 查 `pushes` 的受力物体和触点，再看蓝书的 `rotation` 与位置是否变化。 |
| [B2 不靠吸附入盒](b2-crayons/README.md) | `free-swap` 对照 `solve`，按 `inputs` 中 `type: "snap"` 的 `id` 核对哪些笔受过辅助。`take-back` 用 `inZone` 和红笔位置核对取回。 |
| [B3 重新搭塔](b3-tower/README.md) | `rebuild` 比较顶块落在塔旁和重新叠好后的 `contacts`、各块 `mass` 与 `worldCom`，核对 `elapsed` 何时开始累积。 |

若要自动检查指定对象确实被推动或提起，在派生作品中按作者包 `docs/INTERACTION.md` 的「声明输入意图」为相关按下步骤指定 `object`、`gesture` 和 `result`，重新执行 `check`。验证短推时，`gesture: "push"` 与 `result: "moved"` 可一起使用。位移包括 Y 方向，要确认水平推移仍需检查 X、Z 的变化。
