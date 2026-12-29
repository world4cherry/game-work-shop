# 小小物境 · A 系列基础交互

三份独立的关卡教材，面向使用工坊的 AI 作者和关卡设计者。对应工坊源码 `da6cc17`。它们不占用生产关卡编号，不随空白作者包安装，也不改变回归夹具。

**给 AI 作者的入口**　先按下表选一关，或在[能力对照表](CAPABILITIES.md)按能力 ID 查到具体字段。只读选中关卡的说明和相关 JSON 片段即可。当前示例均为修订 2，`revisions/1/` 只保留父版来源。查语法、默认值和冲突时以配套作者包的 `docs/LEVEL-FORMAT.md` 和 `author inspect` 为准。

三关均选用 `perspective` 和 `natural@1`，通过 `scene.orbit` 开放水平环绕、俯仰和缩放。拖动空白处转镜，滚轮或双指缩放。点“近看”便于选中小目标，“斜看”便于观察深度，各关的俯看按钮方便核对相对位置。“重置镜头”只恢复构图，保留游戏进度。

初始构图为转镜留出了空间。制作新关卡时，要在窄屏、斜看和转到背面时分别检查目标大小及遮挡。用 `reacquire-after-view` 学习如何切换视角后重新拾取目标，再复位核对进度。自由拖动转镜还需要在导出的玩家页面另行测试。

## 从要解决的问题选例

| 需求 | 先看哪关 | 读哪些字段 | 别漏掉什么 |
|---|---|---|---|
| 清空、移出、放稳、避免压线 | [A1 弹珠清场](a1-marble/README.md) | `zones`、`drag`、`hold`、`countInZone` | 手里拿着和越界都不能算成功 |
| 单轴滑动、选站、多解、信号匹配 | [A2 小火车选站](a2-train/README.md) | `rail`、`click` 的 `action`、`any`、`not`、`at` | 两侧都亮时，两条分支都要拒绝 |
| 追踪移动目标、分类点击、误触后恢复 | [A3 温室送蝶](a3-garden/README.md) | `wander`、`eliminated`、`compare` 的 `property` | 蜜蜂能重复操作，放飞进度独立保留 |

[机器可读索引](case-index.json) 中，先用 `byCapability` 或 `byAsset` 找到案例代码，再用 `examples[].code` 找到文件。每关的 `capabilities` 含完整依赖，扣除本关的 `dependencyOnly` 即得直接选择或由字段启用的能力。例如查 `studio@1` 优先看 A1、A3，A2 由 `railway@1` 间接引入。每关的 `parentDirectory` 保留修订 1 的四份原始文件。

## 怎样复用

1. **先写成功与差一步的状态。** 读该关的 `example/level.json`，从 `winCondition` 往前追到标签或对象 ID、行为和物理类型。对照 `verification/solution.json` 与 `verification/acceptance.json`，找出哪一步改变了结果。单关说明另列出需要额外观察的情况。
2. **选择外观和交互。** 在 `example/layout.json` 按 `bind` 找到对象的外观，区分目录模型、几何造型和纯装饰。三关共用到 5 件目录模型。交互均作用于整物，未示范操纵模型内部的可动部件。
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
$parent = Join-Path $library $entry.parentDirectory
$base = "projects/$id/data/levels/$id/$($entry.parentRevision)"
foreach ($file in 'example/level.json','example/layout.json','verification/solution.json','verification/acceptance.json') {
    Copy-Item -LiteralPath (Join-Path $parent $file) -Destination $base -ErrorAction Stop
}
$result = node tools/level.mjs revise "$id@$($entry.parentRevision)"
if ($LASTEXITCODE -or ($result | ConvertFrom-Json).key -ne $key) { throw "修订号不符" }
$target = "projects/$id/data/levels/$id/$($entry.revision)"
foreach ($file in $entry.level, $entry.layout, $entry.verification.solution, $entry.verification.cases) {
    Copy-Item -LiteralPath (Join-Path $library $file) -Destination $target -ErrorAction Stop
}
foreach ($step in 'compose','draft','layout','inputs','cover','check','verified') {
    node tools/level.mjs $step $key
    if ($LASTEXITCODE) { throw "$step 未通过" }
}
```

将选择条件中的 `A1` 换成 `A2` 或 `A3` 即可复现另两关。图形步骤需要本机兼容浏览器和 WebGL 2。仅具备静态条件时，先运行到 `inputs`。结果和自动生成的美术文件保留在新项目中。每个案例按单关导出，不共用关卡进度。
