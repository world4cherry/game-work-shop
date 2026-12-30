# 小小物境 · 基础交互、空间摆放、机械操作与联动

十五份独立的关卡教材，面向使用工坊的 AI 作者和关卡设计者。A 系列制作基线为 `da6cc17`，B 系列为 `f0630d8`，C 系列为 `3064948`，D 系列为 `bb9d1b4`，E 系列为 `d93faec`。五组使用相同的关卡格式，B 系列另调整了导出页的窄屏署名布局。教材不占用生产关卡编号，不随空白作者包安装，也不改变回归夹具。

**给 AI 作者的入口**　先按下表选一关，或在[能力对照表](CAPABILITIES.md)按能力 ID 查到具体字段。A1、A2、A3 的当前例为修订 2，B1、B2 为修订 3，B3 及 C、D、E 系列为修订 1。按索引中的 `revision` 读取。想对比平移与偏心推、吸附与锁定，另读[同一关卡的不同做法](VARIANTS.md)。查语法、默认值和冲突时以配套作者包的 `docs/LEVEL-FORMAT.md` 和 `author inspect` 为准。

十五关的原生配置均选用 `perspective`，B1、B2、C 系列、D1、D3 和 E 系列用 `mild@1` 减小远近造成的视觉差异，其余用 `natural@1`。通过 `scene.orbit` 开放水平环绕、俯仰和缩放。拖动空白处转镜，滚轮或双指缩放。A、B 系列可俯看相对位置，C 系列可切到泵头、壶盖、按键等特写，D、E 系列还可平移镜头。“重置镜头”只恢复构图，保留游戏进度。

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
| 按压计量、回弹、分瓶限额 | [C1 双泵配方](c1-pumps/README.md) | `press`、`requireReturn`、`link`、`state` | 按住不计次。原生练习移出有效范围松手会取消，应用另接纳沿下压方向拖出的松手。两泵计满还须各自回位 |
| 合盖松手、开关切换、双向互锁 | [C2 合盖再通电](c2-kettle/README.md) | `hinge`、`toggle`、`committed`、`active`、`enable`、`hold` | 盖到位但未松手，开关仍禁用。通电后锁盖，断电解锁 |
| 录放联动、暂停、调谐、拉仓门 | [C3 录放键试机](c3-radio/README.md) | `pressGroups`、`unlatched`、`rotate`、`stops`、`slide`、`signalAudio` | 三键都按下也可能没做过试停。另检查音源档位、仓门和松手状态 |
| 调频与串扰取舍、指名松手、试听限幅 | [D1 静夜寻台](d1-radio/README.md) | `progress`、`stable.released`、`clamp`、`focus.part` | 两表合格还要检查频偏、原始音量与音源，握住不计时 |
| 反向档位、压杆锁扣、到时脱扣和回顶 | [D2 早餐订单](d2-toaster/README.md) | `latch`、`completeSignal`、`unlatched`、`returned` | 提前取消也回顶，不能补发烤满资格。吐司外观只在应用中 |
| 锁深度提箱、余速、双角度限制和完整出线 | [D3 港口吊装](d3-harbor/README.md) | `translations`、`input.y`、`angle`、`hold`、`motion.finish` | 原生练一箱。松手时对齐未必落稳。吊具、风和三车调度由应用实现 |
| 多开关联动灯阵、解谜纠错 | [E1 环灯谜盒](e1-lights/README.md) | `input.on`、布尔 `select`、`not`、`and`、`state` | 四盏目标灯全亮时，额外亮起一盏也要拒绝 |
| 同机身横拖与按压、同一事件分给多个目标 | [E2 晨雾苗圃](e2-garden/README.md) | `drag`、`press`、`stable`、`activate`、`flag` | 按压中途蜜蜂闯入又离开也不计，扣动次数与浇过的盆数分开 |
| 运动学体偏击动态物体、落槽判稳 | [E3 桌上气垫球](e3-air-hockey/README.md) | `drag.canPush`、`physics.pushable`、`rotations`、`still` | 球饼不接受直接拖动。单球计分在工坊，三局赛制由应用控制 |

[机器可读索引](case-index.json) 中，先用 `byCapability` 或 `byAsset` 找到当前案例代码，再用 `examples[].code` 找到文件。每关的 `capabilities` 含完整依赖，扣除本关的 `dependencyOnly` 即得直接选择或由字段启用的能力。例如查 `studio@1` 可看 A1、A3，A2 由 `railway@1` 间接引入。旧版对照单列于 `variants`。每次只使用同一修订的规则、布局、解法与预期。

**从模型找操作**　`byAsset` 给出来源和许可。按完整模型 ID 和原始 `partId` 取 `byPart[模型 ID][partId]`，可查到样例、机身、角色、控件、动作版本以及在该关 `level.json` 中的路径。按模型和原始部件去重，十五关合计 21 个部件、32 条绑定。同一 `knob6` 可追到 C3 和 D1 的不同用途。想从“可按压的泵头”或“可转动的旋钮”反查候选模型，按[部件检索步骤](CAPABILITIES.md#从动作找到可用部件)查询同版工具包。

**从配置查案例**　`byUsage` 从十五关的 `level.json` 选列 42 种字段或组合。A 至 D 占 31 种，[E 系列](CAPABILITIES.md#e-系列怎样复用信号和碰撞)首次展示 11 种。比如查 `stable.released` 找 D1，查 `latch.cancelControl` 找 D2，查 `angle.axis=y` 找 D3。B 至 E 系列可按 `examples[].teaching` 的 `paths` 回到关卡配置，用 `cases` 找相应验收用例。`pushLift.lockZ` 和 `motion.finish.-z` 是组合标签，配置写法及与 A、B、C 的对照见[组合用法](CAPABILITIES.md#d-系列怎样组合已有能力)。完整依赖查 `byCapability`。

**跨系列对照**　A 至 D 共用 15 种目录模型，E 系列用到 4 种，其中 `cozy-animals/cute-bee@1` 在 A3 已出现，合计 18 种。按 `byAsset` 查这只蜜蜂可比较 A3 的点选和 E2 的避让。按 `byUsage["wander+input.x"]` 查 E2，沿 `beeX → blocked2 → clear2 → safe2 → ready2` 对照 `bee-crossing`。按 `byUsage["physics.translations=XZ"]` 查 E3，对比 A2、D3 与 E3 的轴向约束。查 `select.shared` 找 E1 的 `cross`，再与 C3、D1 中用于选数值的 `select` 对照。

**从回放查手势**　`byReplayUsage` 单列 6 种显式取点、复点与切镜操作。查 `down.anchor=rim` 可找到 D1 和 D2。每条记录的 `solutionSteps` 是正解 `steps` 的从零开始的下标，`cases` 是验收用例 ID。正解下标为空时，去验收用例里找，例如 D1 的 `down.anchor=face`。E1 的 `click.repeat` 复用上一屏幕点，镜头改变后应重新取点。不要把回放步骤写进 `level.json`。

## 试玩 C 系列时选哪条路径

先确定交付物，再选用教材。工坊定义控件怎样响应、信号怎样计算。各关 JSON 决定初始姿态、目标值和通关条件。独立应用另写输入处理、画面或媒体逻辑。

| 要交付什么 | 从哪里开始 | 玩家能得到什么 | 如何验证 |
|---|---|---|---|
| 标准作者包导出的单关 `game.html` 或网站 | 从索引 `examples` 取同修订的规则、布局、正解和验收用例，按下方步骤复建，在作者包运行 `node tools/level.mjs export <关卡键>` | C1 原处按放、C2 合盖通电、C3 录放键试机和可调合成噪声 | `verification` 只检查原生练习。C3 的 `verification.manual` 另列旋钮、天线和试听步骤 |
| C 系列完整试玩站点 | 看索引 `applications`。在研发工程根目录按[应用说明](c-series/README.md)运行 `node reference-library/c-series/play.mjs`，用 `--out` 另存站点 | C1 [下拖释放](c1-pumps/app/press.ts)、C2 [壶底红灯](c2-kettle/app/lamp.ts)、C3 [换带、节目、录音和回听](c3-radio/app/README.md) | 按[应用验收设计](c-series/TESTING.md)分别核对机械动作、声音、画面和任务进度 |

例如只要“按录音键带动播放键”就能用原生按键组。要“录下玩家的声音并听完这段留言”，还需要应用处理采集、存储和播放。标准导出不装入应用脚本、节目或麦克风功能。

## 试玩 D 系列时选哪条路径

按 [D 系列总览](d-series/README.md)进入选关，或从下方步骤复建同修订的原生单关。D1 双表与模拟杂音、D2 压杆与实体控件灯、D3 单箱重吊与辊台越线均能在原生关复现。试玩应用增加 D2 两片吐司和 D3 港口吊机、风向、三辆车及成绩。D3 每车都要通过工坊落位规则，交齐三车由应用汇总。具体边界见[验收设计](d-series/TESTING.md)。

机器读取 `applications.bySeries.C` 或 `applications.bySeries.D` 找对应说明和验证入口，再按 `applications.examples[].code` 找单关的 `source`，有 `sources` 时按职责追到采样、操作或结果处理。D 系列的 `examples[].engineering` 指向研发工程内的专项检查，不能在空白作者包内直接运行。原有 `applications.guide` 和 `applications.checks` 继续指向 C 系列。

## 试玩 E 系列时选哪条路径

从 [E 系列总览](e-series/README.md) 进入选关。标准作者包复现 E1 完整判灯、E2 三盆分别记录、E3 单球落槽。按关卡代码合并 `teaching[].paths` 后可沿 `sources` 追到信号输入。用 `verification` 定位作者回放，用 `engineering` 查研发工程专项检查。要实现实物面板辅助、喷雾表现或连续换局，再从 `applications.bySeries.E` 进入[分层对照](e-series/README.md#原生任务与应用扩展)，按 `applications.examples[].code` 查相应的 `source` 和 `sources`。

## 怎样复用

1. **先写成功与差一步的状态。** 读该关的 `example/level.json`，从 `winCondition` 往前追到标签或对象 ID、行为和物理类型。对照 `verification/solution.json` 与 `verification/acceptance.json`，找出哪一步改变了结果。单关说明另列出需要额外观察的情况。
2. **选择外观和交互。** 在 `example/layout.json` 按 `bind` 找到对象的外观，区分目录模型、几何造型和纯装饰。B1 用组合几何定义书脊朝向，B2 混用目录笔和几何笔。A、B 系列、D3 和 E3 操作整物。C 系列、D1、D2、E1 和 E2 从 `partBindings` 和 `partRequirements` 对照 `objects[].controls`，逐个核实可动部件的端点和手势。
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

将选择条件中的 `A1` 换成索引中任一当前案例代码，如 `B2`、`C3`、`D2` 或 `E3`，即可复现对应关卡。图形步骤需要本机兼容浏览器和 WebGL 2。仅具备静态条件时，先运行到 `inputs`。结果和自动生成的美术文件保留在新项目中。每个案例按单关导出，不共用关卡进度。

## 怎样从验收用例查到连续帧

读 B 至 E 系列时，先从索引的 `examples[].teaching` 选目标。沿 `paths` 找到规则，按 `cases` 查验收用例。末帧的 `expected.raw` 能证明最后停在哪里，但拿起后又放回原处，末帧可能和没动过一样。要核实中途发生的动作，按以下步骤读取刚才运行的那一局。

1. 在作者包根目录执行 `node tools/level.mjs verified b2-crayons@3`，或换成刚通过 `check` 的关卡键。核对输出中的 `key` 和 `seed`。`selfcheck.path` 已经指向本次回放的 `summary.json`，直接打开这个文件。下文各路径都相对 `projects/<id>/`。重复执行 `verified` 只复核已有记录，不会多跑一局。
2. 在 `summary.json` 的 `cases` 里按 `caseId` 和 `mode` 选一条。例如查 `free-swap` 的 `mouse`，再用 `touch` 复查另一端。正解用 `kind: "solution"`、`caseId: "solve"`。打开该条的 `path`，从单局 `evidence` 数组找到以 `.frames.json` 结尾的路径。不要猜测用例序号或选最新目录。
3. 在帧文件里，顶层 `input` 记录实收手势。按 `tick` 对照各步数据。整物操作查 `frames[].inputs` 和 `objects`。部件操作先在有输入的帧看 `partInputs` 的 `id`、`part`、`partId`，再追踪 `controls[机身][控件]`、`controlEvents`、`writes` 和 `signals`。单局结果中的 `actual.settlements` 给出整局结算次数。

| 想确认的操作 | 选用例与观察点 |
|---|---|
| [B1 推书角](b1-books/README.md) | `corner-push` 查 `pushes` 的受力物体和触点，再看蓝书的 `rotation` 与位置是否变化。 |
| [B2 不靠吸附入盒](b2-crayons/README.md) | `free-swap` 对照 `solve`，按 `inputs` 中 `type: "snap"` 的 `id` 核对哪些笔受过辅助。`take-back` 用 `inZone` 和红笔位置核对取回。 |
| [B3 重新搭塔](b3-tower/README.md) | `rebuild` 比较顶块落在塔旁和重新叠好后的 `contacts`、各块 `mass` 与 `worldCom`，核对 `elapsed` 何时开始累积。 |
| [C1 长按一次](c1-pumps/README.md) | `long-once` 查 `tall.pump` 的 `activate` 与写入 `tallCount` 的次数，和 `slide-out` 比较。按住和回弹期间都不应重复计数。 |
| [C2 合严但没松手](c2-kettle/README.md) | `preview-at-end` 的 `lid.q` 已到 0°，`committed` 仍为 −70°。对照 `closed-only`，看 `power.enabled` 何时变真。 |
| [C3 三键落下仍未通过](c3-radio/README.md) | `three-without-test` 对照 `solve`，查 STOP 引起的两条 `unlatched` 及对 `unchecked` 的写入。带动播放只产生保持事件，未主动点击播放。 |
| [D1 松手之前](d1-radio/README.md) | `held-on-target` 与 `solve` 对照。`matched` 都可以为真，抓住天线时 `ready` 不成立。 |
| [D2 同样回顶](d2-toaster/README.md) | 对照 `cancel-before-done` 和 `solve`。正解两轮的 `cycle` 标识分别为 1 和 4，第一轮取消，第二轮用 4 档烤满。查 `unlatched` 的原因与 `qualified` 写入，再查 `returned` 和 `served`。 |
| [D3 竖提后松手](d3-harbor/README.md) | 比较 `moving-release` 和 `lift-again`。看箱心在接触台面前后的偏移，重新抓起后再核对连续 21 步判稳。 |
| [E1 纠正多亮两灯](e1-lights/README.md) | 从 `extra-pair` 到 `held` 再到 `correct`，核对按下、松手时 `active6`、`switch6` 和 `lamp5`、`lamp6` 的变化。 |
| [E2 两次激活只完成一盆](e2-garden/README.md) | 在 `same-twice` 中按 `sequence` 区分两次激活，检查 `writes` 里 `wet2` 第二次写入前后都为真。 |
| [E3 进球后松槌](e3-air-hockey/README.md) | 对照 `held` 与 `release-after-hold`，看球入槽后 `released` 从哪一步为真，再查连续判稳的起点。 |

若要自动检查指定对象确实被推动或提起，在派生作品中按作者包 `docs/INTERACTION.md` 的「声明输入意图」为相关按下步骤指定 `object`、`gesture` 和 `result`，重新执行 `check`。验证短推时，`gesture: "push"` 与 `result: "moved"` 可一起使用。位移包括 Y 方向，要确认水平推移仍需检查 X、Z 的变化。
