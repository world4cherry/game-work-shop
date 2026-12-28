# 查询与绑定模型部件

在工具包根目录执行只读查询。找模型用素材 ID，选部件用返回的稳定键。模型、部件和已装配能力分别检查。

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

## 从实物选择操作

先看玩家面对的面板，再读部件标定。`partId` 标识同一件几何体，面板文字决定它在这台设备上做什么。机械行程、手指轨迹、松手后是否保持和输出数值是四个不同的问题。

| 玩家想做什么 | 选材与配置 | 必须亲自核对 |
|---|---|---|
| 按一下，按钮弹回 | 用 `press`，`initial` 对应静止端，`pressed` 对应压入端 | 按住时 `q` 到达压入端，`committed` 仍是初值。一次有效松手触发一次 `activate`，随后回弹。取消也回弹，不能计数 |
| 按一下保持通电 | 若真实按钮会弹回，用 `press` 的 `activate` 事件让 `link` 翻转 `flag`，由该标记控制灯光或声音 | 机械位移已归零或回到静止值，电源状态仍保留。下一次有效按放才翻转。`requireReturn` 只限制连按 |
| 拨到另一端并停住 | 用支持 `toggle@1` 的拨杆，例如 `nvidia-simready/fixture-switch-old-a01@1` 的 `rocker` | 点击后停在新端点。松手落到别处、移动超过点按阈值或取消都不翻转。要连续跟手拨动，另查部件是否支持相应的旋转或滑动 |
| 沿旋钮边缘拧动 | 用 `rotate` 并显式选 `gesture=arcDrag`。从可见外缘开始，手指绕轴心走弧线 | 核对两端、中间档、反向一小段、转镜后重拾。查[手势记录](INTERACTION.md#验证跟手动作)，排除退回水平拖动 |
| 沿轨道操作滑杆 | 用 `slide`，沿投影轴拖动选 `gesture=axisDrag`。用关节实际行程限定位置 | 测顺向、逆向、横向误划和到端后继续施力。滑到端点后如需再次下压才脱扣，要另查[能力边界](LIMITATIONS.md) |

### 读懂面板和刻度

- **收音机**　`nvidia-simready/appliance-radio-old-a01@1` 的 TUNING 对应 `knob6`，VOLUME 对应 `knob2`，`knob1` 标为 MIC FADER。前两者的源关节无界，需要按面板选择有限工作角，另设模拟频率或音量范围。天线 `antenna` 的角度可用于设计信号强度，其关系由作者定义。`button1` 标为 PAUSE，行程约 8.77 毫米，不能据此给它指定电源功能。`switch2` 的 FUNCTION 有 LINE IN、RADIO、TAPE 三种模式。要保留中间档，核实刻度后选支持分档的 `rotate`。二态 `toggle` 只能表达两端。
- **烤面包机**　`nvidia-simready/appliance-toaster-a01@1` 的 `dial` 绕局部 X 轴旋转。面对刻度盘检查左侧 1、上方 3、右侧 5 及红色指针。源关节无界，不能凭初始角 0 推定档位。先量指针与各刻度对应的角度，再决定上下限、初值和输出顺序。`lever` 的静止端约 −0.494 毫米，按下端约 −59.494 毫米，沿局部负 Y 方向移动约 59 毫米。填写配置时用查询返回的米制原值。`cancel` 是独立按键。
- **分档**　`steps` 是间隔数。均匀三档填 2，五档填 4。五档时 `index` 为 0–4，按机械位置从小到大编号。若刻度由小到大，`map` 可用 `[1,5]`。反向刻度需调整映射。`reverse` 只反转 `value`，不会转动指针、改变轴向或调换 `index`。逐档留存面板截图和实测值。非等距刻度要先评估等分是否合适。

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
| press | `pressed` 必填，在工作范围内且与初值不同。按下到位，松开或取消后用 `returnSteps` 个逻辑步回弹，默认 6，可填 1–600 的整数。仅此动作可用布尔字段 `requireReturn` 要求完全回弹后再按 |
| toggle | 初值取其中一个端点。一次有效点击切到另一端，松手后保持。`on` 为真时处于上限 |
| rotate | 设置有限角度，连续调节或分档。可水平拖动、按轴或绕中心拖动 |
| slide | 设置直线行程，可水平拖动或按轴拖动，禁止弧形拖动 |
| hinge | 设置开合角度。可选 `snap` 为 0–0.5，松开时按行程比例吸附到邻近端点。默认 0 |

按键省略 `requireReturn` 或填 `false` 时，回弹途中可再次按下。填 `true` 时，同一按键必须走完全部 `returnSteps` 步。回程中提前按下不会捕获指针、触发控件事件或打断回弹。按住等到回弹结束也不会自动生效，须重新按下。相邻按键与另一机身的同名控件仍可操作。测试时分别检查回程最后一步前后的 `q`、`activations` 与计数信号。

后三类默认 `gesture` 为 `horizontalDrag`。使用 `axisDrag` 或 `arcDrag` 时，可指定 `fallback` 为 `horizontalDrag` 处理投影退化。水平和沿轴拖动用 `travel` 调整拖满全程所需的画布短边比例，默认 0.5，范围 0.01–4。绕中心拖动按实际转角计算。可选 `steps` 为 1–10000 的整数，等分全程，两端都算档位，初值须在档位上。`driver` 默认 `input`，填 `link` 时只读，省略手势、回退、行程比例和吸附字段，并配置下述 drive 联动。

所有动作均可填 `map` 指定两个输出端点，例如 `[0,100]`，默认使用关节范围。可选 `unit` 为 1–16 字符的单位说明。`reverse` 设为真只颠倒数值映射，保持机械方向。

对照观测帧中的 `controls[机身ID][控件ID]`，检查实时位置 `q`、提交位置 `committed`、比例 `ratio`、输出 `value`、档位 `index`、操作状态 `active` 和可用状态 `enabled`。有效点按让按键或开关的 `activations` 增加一次。`controlEvents` 中的 `activate` 表示激活，`changed` 表示提交了不同位置，`released` 表示有效释放。取消时不发这些事件，拖动预览回到上次提交的位置。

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
| activations | 单位 `count`，只用于 press 或 toggle |

### 事件、时序与驱动

每项 `links` 都填 `type` 为 `link`，版本可省略或填 1。在下列两种方式中选一种。

1. **记忆一次操作**。按上方片段填写 `on` 和 `write`。press 和 toggle 的有效点按产生 `activate`，非 press 的提交位置改变产生 `changed`，有效释放产生 `released`。写 flag 时 `op` 用 set、clear 或 toggle。写 counter 用 increment，可填正整数 `by`，默认 1，到达上限后保持。每个记忆信号仅能有一个写入者。弹起式电源键用 press 的 activate 翻转 flag。
2. **持续控制**。填 `source` 为信号 ID，`target` 为带 object、control 的对象。用 `op` 为 enable 的布尔来源允许或禁止手动输入。不要让启用条件依赖自身预览。用 drive 将单位为字符串 `1` 且范围不超出 0–1 的信号映射到 `driver` 为 link 的控件。每个这样的控件都要有且仅有一条 drive。自动驱动会更新位置和提交值，不产生手动点按、改变或释放事件。需要观察联动结果时直接读取信号或控件状态。

使能来源变为假时，正在操作的控件会取消输入，已经提交的状态和累计次数仍保留。恢复使能后要重新按下。`enabled` 可在观测帧和 `expected.raw` 中检查。若其他逻辑也需要这项条件，复用使能的布尔来源，不能把 `enabled` 写成 `input` 的 `property`。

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
