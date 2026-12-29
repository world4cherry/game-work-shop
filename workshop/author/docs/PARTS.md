# 查询与绑定模型部件

在工具包根目录执行只读查询。还没有素材 ID 时，先[按部件和动作找模型](ASSETS.md#按部件和动作找模型)。按完整 ID 查整机的全部部件，再用返回的稳定键选部件。模型、部件和已装配能力分别检查。

```sh
node tools/level.mjs assets doorbell
node tools/level.mjs author parts cozy-home/doorbell@1
node tools/level.mjs author parts nvidia-simready/appliance-radio-old-a01@1
```

## 判断可用范围

| 返回内容 | 如何使用 |
|---|---|
| `verified` | 模型、来源、版本和标定表匹配。继续检查各部件自己的状态 |
| `pending` | 未完成标定。整件模型可按原流程选用，不能激活这个部件 |
| `missing` | 当前目录没有该 ID 或版本。查看 `suggestions`，确认后再选版本 |
| `forbidden` | 许可、来源证明或摘要未通过核对。恢复同版可信工具包或另选模型 |

表中后三种状态指整次查询的顶层返回，退出码非零。顶层 `verified` 的结果中仍可能存在 `pending` 或只读的部件。工具按版本和摘要核对来源及模型。不要手工改公共目录和派生记录。

- 只绑定 `status` 为 `verified`、`access` 为 `drive` 的部件。`readOnly` 仅说明随父件运动的关系，不能单独驱动。多个部件可以同名，标签、场景路径和节点名不能替代 `partId`。
- `supports` 列出几何适配的动作，`installed` 列出已装配的动作。选择两者都包含的同一版本，按[能力表](CAPABILITIES.md)核对依赖。
- `joint` 的轴和枢轴位于局部坐标，成品采用米制、Y 向上，角度用度。部件的 `rest` 是 GLB 在关节坐标 `q=0` 时相对父节点的平移，`endpoints.rest` 才是物理静止位置。读取已标定端点，不能假定初始值为零。`unknown` 表示缺少行程依据，不能驱动。`unbounded` 表示源关节明确无界，须给可驱动部件指定有限工作范围。
- `anchor.point` 是部件节点自身局部坐标系中的表面点，`eye` 表示从目标指向取样视角的方向。换实例、视角、比例后需重验遮挡。静态标定不能说明真实触控与碰撞效果。
- 查询结果若有顶层 `profiles`，按同版模型和 `partId` 找档案。把完整 `id` 填入控件的 `partProfile`，工作范围落在 `range` 内。有 `stops` 时照录完整刻度表。`anchors` 提供这个部件可用的命名取点，实际能否命中由当前画面决定。未列出档案的部件仍按已有标定选动作。

## 从实物选择操作

先看玩家面对的面板，再读部件标定。`partId` 标识同一件几何体，面板文字决定它在这台设备上做什么。机械行程、手指轨迹、松手后是否保持和输出数值是四个不同的问题。

| 玩家想做什么 | 选材与配置 | 必须亲自核对 |
|---|---|---|
| 按一下，按钮弹回 | 用 `press`，`initial` 对应静止端，`pressed` 对应压入端 | 按住时 `q` 到达压入端，`committed` 仍是初值。一次有效松手触发一次 `activate`，随后回弹。取消也回弹，不能计数 |
| 按一下，键帽保持压下 | 给机身上的 `press` 控件配置[保持键组](#保持键组)。独立锁定与再按释放也可用只有一个模式的组 | 核 `latched`、实际行程与释放途径。被带动的键不能多算一次玩家点击 |
| 按一下保持通电 | 若真实按钮会弹回，用 `press` 的 `activate` 事件让 `link` 翻转 `flag`，由该标记控制灯光或声音 | 机械位移回到静止值后电源状态仍保留。下一次有效按放才翻转。`requireReturn` 只限制连按 |
| 拨到另一端并停住 | 用支持 `toggle@1` 的拨杆，例如 `nvidia-simready/fixture-switch-old-a01@1` 的 `rocker` | 点击后停在新端点。松手落到别处、移动超过点按阈值或取消都不翻转。要连续跟手拨动，另查部件是否支持相应的旋转或滑动 |
| 沿旋钮边缘拧动 | 用 `rotate` 并显式选 `gesture=arcDrag`、`strict=true`。从可见外缘开始，手指绕轴心走弧线 | 核对两端、中间档、反向一小段、转镜后重拾。查[手势记录](INTERACTION.md#验证跟手动作)，排除退回水平拖动 |
| 沿轨道操作滑杆 | 用 `slide`，沿投影轴拖动选 `gesture=axisDrag`。用关节实际行程限定位置 | 测顺向、逆向、横向误划和到端后继续施力。若需要自锁，预留脱扣行程并加[两段压杆](#两段压杆)配置 |

### 读懂面板和刻度

- **收音机**　`nvidia-simready/appliance-radio-old-a01@1` 的 TUNING 对应 `knob6`，VOLUME 对应 `knob2`，`knob1` 标为 MIC FADER。前两者的源关节无界，需要按面板选择有限工作角，另设模拟频率或音量范围。天线 `antenna` 的角度可用于设计信号强度，其关系由作者定义。`button1` 标为 PAUSE，行程约 8.77 毫米，不能据此给它指定电源功能。
- **二态或多档**　同一部件 `switch2` 的 FUNCTION 有 LINE IN、RADIO、TAPE 三种模式。只切换两端时用 `toggle`，省略 `partProfile` 和 `stops`，回放点击选 `center`。要保留中间档，用 `rotate` 和 `radio-function@1` 档案，照录查询返回的 `stops`，设置 `gesture` 为 `axisDrag`、`strict` 为 `true`，从 `face` 锚点操作。两种配置都要核对端点和初始值。如已声明 `partRequirements`，将该角色的要求同步改为对应的 `toggle@1` 或 `rotate@1`。换部件先查可用动作、档案与锚点。
- **烤面包机**　`nvidia-simready/appliance-toaster-a01@1` 的 `dial` 绕局部 X 轴旋转。面对刻度盘检查左侧 1、上方 3、右侧 5 及红色指针。源关节无界，不能凭初始角 0 推定档位。查询 `toaster-dial@1` 档案，采用[实测档位](#严格手势与实测档位)并逐档核对指针。`lever` 的静止端约 −0.494 毫米，按下端约 −59.494 毫米，沿局部负 Y 方向移动约 59 毫米。填写配置时用查询返回的米制原值。`cancel` 是独立按键。
- **分档**　`steps` 是间隔数。均匀三档填 2，五档填 4。五档时 `index` 为 0–4，按机械位置从小到大编号。若刻度由小到大，`map` 可用 `[1,5]`。反向刻度需调整映射。`reverse` 只反转 `value`，不会转动指针、改变轴向或调换 `index`。逐档留存面板截图和实测值。对非等距刻度使用 `stops`。

以上是模型识别与设计示例。换型号、换版或换观察面后重新校对。将按钮、连线和判胜串起来时，可参考[信号与联动](#信号与联动)和[相邻开关练习](LEVEL-DESIGN.md#相邻开关练习)。

## 给单个实例分配角色

在 [布局](LAYOUT.md) 的单个模型摆放项上填写已有的 `asset` 和 `bind`。增加可选 `partBindings` 对象，键为该机身内自定的角色名，值为本版模型的 `partId`。可选 `partRequirements` 用相同角色名声明需要的几何动作及其主版本。例如角色 `actuator` 可以绑定门铃上键 `upper`，要求 `press@1`。下键是独立部件 `lower`。声明要求不会安装能力。

每个角色只绑定一次，同一实例内的两个角色不得驱动同一节点。部件模型只能正数等比缩放。不能覆盖来源、许可、行程、轴或枢轴。静态旧布局不加这两个字段，沿用原流程。

## 给角色配置控件

在 [Level 对象](LEVEL-FORMAT.md) 的 `controls` 数组里，为每个动作分配机身内唯一的 `id`。`part` 填布局中的角色名，同一机身内每个角色最多用一次。`type` 填下表的动作名，可省略 `version` 或填数字 1。机身还可以用 `drag`，不能同时用 `click`。触碰控件时由部件先接收手势。

例如门铃上键已绑定角色 `actuator`，沿自身轴向墙内移动 3 毫米。下面是机身对象中的字段片段。这个小例子只演示如何接线和观察次数。完整挑战要另行设计判断依据、错误和恢复路径。

```json
{"controls":[{"id":"ring","part":"actuator","type":"press","min":0,"max":0.003,"initial":0,"pressed":0.003,"returnSteps":6}]}
```

每项都填 `min`、`max`、`initial`。前两者从小到大限定关节绝对位置，不能超出标定范围。初始位置在两端之间，含端点。直线用米，转动用度。所有位置和映射端点的绝对值最多为一百万。

| 动作 | 如何配置和验收 |
|---|---|
| press | `pressed` 必填，在工作范围内且与初值不同。普通瞬时键按下到位，松开或取消后用 `returnSteps` 个逻辑步回弹，默认 6，可填 1–600 的整数。保持键的释放由组决定。仅此动作可用布尔字段 `requireReturn` 要求完全回弹后再按 |
| toggle | 初值取其中一个端点。一次有效点击切到另一端，松手后保持。`on` 为真时处于上限 |
| rotate | 设置有限角度，连续调节或分档。可水平拖动、按轴或绕中心拖动 |
| slide | 设置直线行程，可水平拖动或按轴拖动，禁止弧形拖动 |
| hinge | 设置开合角度。可选 `snap` 为 0–0.5，松开时按行程比例吸附到邻近端点。默认 0 |

带回弹的按键省略 `requireReturn` 或填 `false` 时，回弹途中可再次按下。填 `true` 时，同一按键必须走完全部 `returnSteps` 步。回程中提前按下不会捕获指针、触发控件事件或打断回弹。按住等到回弹结束也不会自动生效，须重新按下。相邻按键与另一机身的同名控件仍可操作。测试时分别检查回程最后一步前后的 `q`、`activations` 与计数信号。

未启用严格手势的 rotate、slide、hinge 默认 `gesture` 为 `horizontalDrag`。使用 `axisDrag` 或 `arcDrag` 时，可指定 `fallback` 为 `horizontalDrag` 处理投影退化。水平和沿轴拖动用 `travel` 调整拖满全程所需的画布短边比例，默认 0.5，范围 0.01–4。绕中心拖动按实际转角计算。可选 `steps` 为 1–10000 的整数，等分全程，两端都算档位，初值须在档位上。`driver` 默认 `input`，填 `link` 时只读，省略手势、回退、行程比例和吸附字段，并配置下述 drive 联动。

没有显式 `stops` 时可填 `map` 指定两个输出端点，例如 `[0,100]`，默认使用关节范围。可选 `unit` 为 1–16 字符的单位说明。`reverse` 设为真只颠倒数值映射，保持机械方向。

对照观测帧中的 `controls[机身ID][控件ID]`，检查实时位置 `q`、提交位置 `committed`、比例 `ratio`、输出 `value`、档位 `index`、操作状态 `active` 和可用状态 `enabled`。检查 `activations` 的增量，识别真正生效的点击。`controlEvents` 中的 `activate` 表示激活，`changed` 表示提交了不同位置，`released` 表示有效释放。取消时不发这些事件，拖动预览回到上次提交的位置。

### 严格手势与实测档位

对沿轴拨动的旋转件，选 `gesture: "axisDrag"` 和 `strict: true`。从中档拨到一端，保持按住，沿原路经过中档再拨到另一端。反向再做一次，并在全景与特写中检查松手档位。如果某个方向几乎看不出行程，调整视角或倍率，让玩家能辨认运动方向。

先用 `node tools/level.mjs author inspect rotate@1 slide@1 press@1 link@1 state@1` 核对 `features` 和 `constraints`。下例用于已绑定烤面包机 `dial` 的角色 `browning`，放在该机身的 `controls` 数组中。

```json
{
  "id":"heat","part":"browning","type":"rotate","partProfile":"toaster-dial@1",
  "gesture":"arcDrag","strict":true,"unit":"档",
  "min":-165.2883,"max":-19.3291,"initial":-91.7846,
  "stops":[
    {"q":-165.2883,"value":5},{"q":-127.9124,"value":4},{"q":-91.7846,"value":3},
    {"q":-54.009,"value":2},{"q":-19.3291,"value":1}
  ]
}
```

- `strict:true` 只用于玩家手动控制。rotate、hinge 选 `arcDrag` 或 `axisDrag`，slide 选 `axisDrag`。省略 `travel` 和 `fallback`。从可见的离轴点起手，换镜头后重新取点。穿过轴心时先离开中心区，再沿外缘转动。
- 手动 rotate、slide 可用 2–10001 项 `stops`。机械位置 `q` 严格递增且覆盖两端，读数 `value` 严格递增或递减，初值属于该表。不要同时写 `steps`、`map`、`reverse` 或 `latch`。分界正中取机械序号较大的一档。上例从中档起，左 1 对应序号 4，右 5 对应序号 0。判档读 `value`，并按需求检查松手与持续时间。

### 保持键组

机身的 `pressGroups` 与 `controls` 同级。先将同一机身上四个按键分别绑定为控件 `play`、`rec`、`stop`、`pause`。每个按键使用自身的 `endpoints.rest` 与 `endpoints.pressed` 作 `initial` 与 `pressed`，保留原始精度。下例演示两个独立组，可替换控件 ID 与允许的转换。

```json
{
  "pressGroups":[
    {"id":"transport","release":"stop","modes":[
      {"key":"play","from":[null]},
      {"key":"rec","also":["play"],"from":[null,"play"]}
    ]},
    {"id":"hold","modes":[{"key":"pause","repeat":"release"}]}
  ]
}
```

1. `key` 是模式主键。可选 `from` 限定前一主模式，`null` 表示空闲。省略时允许从其他模式和空闲进入。当前主键默认再次按下会忽略，`repeat:"release"` 改为再次按下释放。每个模式都要有进入和退出路径。
2. `also` 列出同组一起保持的模式键，只改变直接列出的成员。禁止递归、自指和跨组引用。每个键仅属一组。组的 `release` 指向独立瞬时键，松手时清空本组，保留其他组的状态。
3. 按住时看 `active` 与 `q`。有效松手时整组同步更换保持状态，检查各自的 `latched`、`committed` 与实物位置。禁止转换、重复忽略只发 `released`。中断、越界松开或所需成员在操作中被禁用，不计本次点击。恢复后须重新按下。
4. 空闲按录音时，播放和录音一起保持。只有录音收到 `activate`。从播放转录音时播放键已保持，不能再计一次进入。随后按停止应释放两键，暂停键仍可独立开关。换机型、配置其他用途时重新核实面板和操作约定。

## 两段压杆

想做“按下卡住，再压一次弹起”，先用 `node tools/level.mjs author search control 二次下压` 找到 `slide@1`，检查 `features.latch`。选有剩余行程的手动压杆，给卡位和脱扣点留出玩家能操作的距离。以下取烤面包机的 `lever` 和 `cancel`，两处角色分别叫 `handle` 和 `abort`，机身 ID 为 `device`。请在布局中把两个角色绑定到这两个部件，能力分别填 `slide@1` 和 `press@1`。

将下面两项并入机身的 `controls`。数值端点来自各自部件档案，70% 卡位、94% 脱扣和 21 步回程是示例手感。换设备时重查端点和方向。

```json
{
  "controls":[
    {"id":"lever","part":"handle","type":"slide","partProfile":"toaster-lever@1",
      "gesture":"axisDrag","strict":true,"min":-0.05949397385120392,
      "max":-0.0004939734935760498,"initial":-0.0004939734935760498,
      "latch":{"catchAt":0.7,"tripAt":0.94,"returnSteps":21,
        "cancelControl":"cancel","completeSignal":"finished"}},
    {"id":"cancel","part":"abort","type":"press","partProfile":"toaster-cancel@1",
      "min":-0.003214240074157715,"max":-0.00021423399448394775,
      "initial":-0.00021423399448394775,"pressed":-0.003214240074157715}
  ]
}
```

将下列信号和联动并入关卡顶层。这里用锁定满 7 秒模拟完成，用 `returned` 只计真正回到顶部的次数。若只要手动脱扣，可以省略 `completeSignal` 和 `cancelControl`，同时移除用不到的计时、按钮和绑定。

```json
{
  "signals":[
    {"id":"caught","kind":"input","object":"device","control":"lever","property":"latched"},
    {"id":"moving","kind":"input","object":"device","control":"lever","property":"returning"},
    {"id":"finished","kind":"stable","sources":["caught"],"seconds":7},
    {"id":"arrivals","kind":"counter","initial":0,"min":0,"max":99,"unit":"count"}
  ],
  "links":[{"type":"link","on":{"object":"device","control":"lever","event":"returned"},
    "op":"increment","write":"arrivals"}]
}
```

- 从 `initial` 静止端向另一端量行程，要求 `0 < catchAt < tripAt ≤ 1`。使用连续轴向手势，去掉 `steps`、`stops`。此例从最大值出发，下压量为 `1 − ratio`。换成从最小值出发时用 `ratio`。
- 首次在卡位或更深处松手才锁住。先越线再退回、按到一半被打断，都应回到静止端。卡住后重新按下，向上拉或未到脱扣点就松手都保持卡位。再次向下触线立即弹回，手指留在屏上也要到位。
- `cancelControl` 取同机身的瞬时按键 ID。锁定期间，`completeSignal` 从假变真也会脱扣。直接把 `caught` 接回完成输入会形成即时循环。上例的 `stable` 留出了计时窗口。同一步内完成信号优先，其次是实体取消键，最后是手动脱扣。多个来源只启动一轮回程。
- 多根压杆在同一机身上联动时，把上游的 `returning` 接到下游的完成输入，可以在同一步脱扣。还可以用 `stable` 检测上游连续锁住 0.25 秒，再用 `not` 取反。满 15 步时取反结果变假，此后上游一解锁，取反结果当步变真，已锁住的下游随即脱扣。第 14 步脱扣还没有这个上升沿。第 15 步先计时达标再处理脱扣，已经可以触发。把压杆按依赖方向串联，避免让两根杆在同一步互相触发。
- `unlatched` 表示开始回程。`latch.returnSteps` 取 1–600 的整数，每秒 60 步。真正回到静止端才发 `returned`，这时 `moving` 为假。`arrivals` 包含提前取消与手动脱扣。计时器依赖锁定状态，脱扣后即复位，不宜用 `when:"finished"` 统计到位原因。检查本轮的触发来源请看[实收与事件](INTERACTION.md#验证跟手动作)中的 `cause`。若玩法还要核对附加条件，用独立且能保持到事件时刻的条件作 `when`。
- 一批机械动作完成后，先判断这一批事件各自的 `when`，再统一写入。以 `unlatched` 为例，此时本杆的 `latched` 已经为假。若两个事件同批发生，第二个事件不能依赖第一个事件刚要写入的标志。

## 把机构用到其他设备

同一条规则可以在多台设备上复用。先决定玩家松手后要发生什么，再找部件。只复制匹配的规则，并重新核对下列三层。

| 层次 | 换模型时要做什么 | 换同款实例时要做什么 |
|---|---|---|
| 模型原件 | 用 `author parts` 查确切版本、`partId`、可驱动状态、动作、关节轴、端点和可见面。仅在有对应档案时填写 `partProfile`，不能借用别的部件的档案 | 同版可以共用标定，分别检查朝向、大小、遮挡和最小可用行程 |
| 机身规则 | 在布局里重绑 `partBindings`、`partRequirements`。控件的 `part` 引用局部角色。键组、共同按键和取消键使用本机身的控件 ID | 两个机身可用同一套局部名称，分别保留锁位、回程和按键组合 |
| 关卡目标 | 分开测试手动输入、机械到位和胜利条件。区分源模型提供的事实、作者添加的模拟动作和用于游戏的数值 | 给机身不同的对象 ID，逐一更新信号、联动、视图、解法和反例中的对象引用。先操作其中一台，确认另一台保持原状态 |

### 三种改编

- **普通回弹**。查询 `nvidia-simready/cleaning-soapdispenser-d01@1` 的 `pump`。用 `press`，将静止端和压入端分别填入 `initial` 与 `pressed`。只需要松手弹回时，省略键组和锁扣。
- **双键互锁**。查询 `cozy-home/doorbell@1` 的 `upper`、`lower`。两键均支持 `press@1`，沿各自局部负 Z 轴压入 3 毫米。可把它们当作模拟控制台的两个选择键，控件名取 `a`、`b`。配置下方这个组后，按另一个键会切换，再按当前键会释放。若希望按 B 同时压住 A，给 B 的模式加 `"also":["a"]`。从空闲按 B 时，两键都保持，只给 B 计一次玩家激活。原门铃没有这条业务规则。
- **带锁扣的滑动件**。先找支持 `slide@1` 且静止在端点的部件。例如 `nvidia-simready/appliance-radio-old-a01@1` 的 `door` 从下限 0 沿局部正 Z 轴滑动。若要模拟两段机构，可改用 `"latch":{"catchAt":0.55,"tripAt":0.86,"returnSteps":15}`，同时保留 `strict:true` 与 `gesture:"axisDrag"`。滑门视角要能看见纵深位移。此例为模拟机关，不代表原设备具有该锁扣。若部件只支持按压或没有可靠行程，换用合适的滑动件。

下面的片段并入双键所在机身。两键的 `min`、`initial` 取 0，`max`、`pressed` 取 0.003。取点先用已有的 `center`，另有已核准表面档案时再选 `face`。

```json
{
  "pressGroups":[
    {"id":"choice","modes":[
      {"key":"a","repeat":"release"},
      {"key":"b","repeat":"release"}
    ]}
  ]
}
```

换设备后先验一次松手结果，再专门试一次有真实操作的近失误。例如锁住后向相反方向拉，或在脱扣前松开。若回到原位的原因很重要，同时看机械事件的来源。按键被带动、自动到时、单独取消都不能冒充玩家完成了指定动作。局部操作面过小可配[平移与命名视图](LEVEL-FORMAT.md#平移与命名视图)，重新测量实际可见范围。

## 信号与联动

先区分三种名字。布局用 `partBindings` 把角色绑定到稳定部件，控件的 `part` 和回放步骤的 `part` 都填角色。信号和联动引用控件时，`object` 填对象 ID，`control` 填该对象内的控件 ID。所有引用都用独立字段。ID 内可以有点，不要用点拼接路径。

假设上文按键所在对象叫 `panel`，希望按两次并显示进度。下面片段的三个数组与 `objects` 同级。将对象、控件、计数上限及提示替换为本次所需。

```json
{
  "signals":[{"id":"hits","kind":"counter","min":0,"max":2,"initial":0,"unit":"count"}],
  "links":[{"type":"link","on":{"object":"panel","control":"ring","event":"activate"},"op":"increment","write":"hits"}],
  "outputs":[{"type":"indicator","source":"hits","mode":"progress","range":[0,2],"label":"已按次数"}]
}
```

将以下单个条件放进 `winCondition`，或作为 `all` 等条件的子项。保留 `onWin` 的 `showSuccess`。只按一次时应看到进度一半但不能通关，反例检查 `signals/hits` 等于 1。

```json
{"type":"state","source":"hits","op":"==","value":2,"unit":"count"}
```

### 选择信号

每个 `signals` 项填唯一 `id` 与 `kind`。布尔量省略单位，数值输入明确写 `unit`。派生信号用 `sources` 数组按顺序列信号 ID。图中不能有环。

| kind | 需要的字段与语义 |
|---|---|
| flag、counter、constant | flag 的 `initial` 为布尔。counter 需要整数 `min`、`max`、`initial` 和单位 `count`。常量填 `initial`，数值常量另填单位 |
| input | 填 `object` 和 `property`。整物位置 x、y、z 用 m，alive、dragging 和整物开关 on 是布尔。读取部件时另填 `control`，见下表 |
| map、clamp、between | 一个数值源和二元 `range`。map 另填二元 `map` 和输出单位，按严格递增的输入区间映射，越界取端点。clamp 保持单位并限幅。between 返回是否在区间内，含端点 |
| difference、product | 两个数值源。difference 取同单位数值的差的绝对值。product 至少一方单位为 `1` |
| select | 三个源，依次为布尔条件、真时取值、假时取值。两项取值须同类型同单位 |
| and、or、not | 与、或接 2–16 个布尔源，非接一个 |
| stable | 一个布尔源和 `seconds`，大于 0 且不超过 600。可加 `released` 数组，每项填 `object` 和 `control`，要求指定控件均已松手 |

| 控件 property | 类型、单位及限制 |
|---|---|
| q、committed | 实时位置、提交位置，直线用 `m`，转动用 `deg` |
| ratio、index | 无量纲，单位为字符串 `1`。ratio 在 0–1，index 需配置分档 |
| value | 映射结果，单位同控件的 `unit`，控件未填单位时用字符串 `1` |
| active、on | 布尔。active 表示正在操作，on 只用于 toggle |
| latched | 布尔，用于模式键和两段压杆的锁定状态。瞬时释放键不能读此项 |
| returning | 布尔，仅用于两段压杆，脱扣到实际回到静止端之间为真 |
| activations | 单位 `count`，只用于 press 或 toggle |

### 事件、时序与驱动

每项 `links` 都填 `type` 为 `link`，版本可省略或填 1。在下列两种方式中选一种。

1. **记忆一次操作**。按上方片段填写 `on` 和 `write`。press 和 toggle 的成功激活产生 `activate`，非 press 的提交位置改变产生 `changed`，有效释放产生 `released`。写 flag 时 `op` 用 set、clear 或 toggle。写 counter 用 increment，可填正整数 `by`，默认 1，到达上限后保持。每个记忆信号仅能有一个写入者。弹起式电源键用 press 的 activate 翻转 flag。
2. **持续控制**。填 `source` 为信号 ID，`target` 为带 object、control 的对象。用 `op` 为 enable 的布尔来源允许或禁止手动输入。不要让启用条件依赖自身预览。用 drive 将单位为字符串 `1` 且范围不超出 0–1 的信号映射到 `driver` 为 link 的控件。每个这样的控件都要有且仅有一条 drive。自动驱动会更新位置和提交值，不产生手动点按、改变或释放事件。需要观察联动结果时直接读取信号或控件状态。

模式键还可订阅 `latched`、`unlatched`。仅在保持位发生改变时通知，包括被带动的成员。机械订阅在整组提交后用同一份状态检查 `when`，没有玩家按下资格。记录真实点击用 `activate`，需要按住时就满足的条件用输入事件的资格规则。用 `controlEvents` 的 `sequence`、`group`、`source` 与 `writes` 的订阅序号核对来源，避免把两种事件重复相加。

使能来源变为假时，正在操作的控件会取消输入，已经提交的状态和累计次数仍保留。恢复使能后要重新按下。`enabled` 可在观测帧和 `expected.raw` 中检查。若其他逻辑也需要这项条件，复用使能的布尔来源，不能把 `enabled` 写成 `input` 的 `property`。

如果按键 B 的 `also` 直接列出 A，按住 B 时也需要 A 可用。不要用“B 正在按下”的反值启用 A，否则按 B 会立即撤销自身，校验报 `E_CYCLE`。可让两键共用独立的电源状态。

锁扣的 `completeSignal` 只能依赖本机身。读取正在操作的按键，或把它列入 `stable.released` 时，还要检查它和直接共同键的使能来源。其他机身间的普通联动可以保留。启用条件生效并撤销无效输入后，才判断本次变化是否满足完成条件。同一步里玩家真实按下又松开，仍可触发一次完成。

要求连续满足后直接获胜可用 hold。若达标后还要确认，将调节量经 between 转为布尔，再交给 stable，并把调节控件列入 released。确认键的事件联动用 `when` 指向 stable 的 ID，写入 flag，最终由 state 判定这个 flag。保持 1 秒需 60 个完整合格步。中断清零，提前按住再等到达标无效，必须在就绪后重新按下并在同一窗口释放。确认键本身不要列入该窗口的 released。

### 让玩家读懂反馈

每项 `outputs` 填 `source` 为信号 ID。数值源必须填严格递增的二元 `range`，布尔源不能填。指示用 `type` 为 indicator，`mode` 为 lamp 时指定 object 和 control，灯只作用于该实例的该部件。progress、text 要填 `label`。可选 `color` 如 `#39B775`。声音用 signalAudio，模式 gain 或 noise 各最多一个，均要填 label。标签 1–28 字。让静音玩家也能读出进度，勿把声音作为判定依据。

## 部件输入

正解与反例均使用[交互步骤](INTERACTION.md)。门铃示例的四个名称各有用途。模型原件是 `upper`，机身是 `panel`，布局角色是 `actuator`，控件 ID 是 `ring`。步骤写 `target=panel`、`part=actuator`，事件写 `object=panel`、`control=ring`。上键收到手势后，划过下键不会把捕获权交给下键。取消后须重新按下。

真实输入可能在画布外仍有捕获。检查按键松开时的 `inside`、`restRelease` 和事件。按键压入后表面可能退到拾取射线之外，未发生明显移动且通过静止面复核时仍可有效释放。刻意移出有效区域再松手，应回弹且不激活。自动回放使用能投影且可送达的坐标。

静态输入检查无法知道遮挡和当前投影，`requires-part-surface` 或 `captured-view-offset` 需在真实回放中复核。收到 `wrong-part` 时对照 `expectedPart`、`hitPart` 和 `hitPartId`，先检查绑定和前景。收到 `part-capture-lost` 时核查指针、切屏、视口尺寸变化及取消原因。小于 44 CSS 像素的控件优先调整构图。

## 确认与修订

使用显式作品键执行 `compose`、`draft`、`layout`、`inputs` 和 `diagnose … --review`。组合结果的 `art.json` 记录部件协议版本和描述摘要。错误信息中的 `object`、`role`、`path` 定位到实例与字段，`available` 和 `next` 帮助找回可用选择。优先修正作者源文件。涉及许可或标定的问题交资产维护者处理。

换模型或改要求时，对已交件先 `revise`。重新查询目标版本并核对角色，再执行组合、采图和[自检](TESTING.md)。[跨机移交](TRANSFER.md) 只传既有源文件，绑定随布局传递。接收端使用同版可信目录复建，不能沿用旧采集、验收和导出。
