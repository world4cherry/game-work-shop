# 关卡 JSON 编写速查

在项目的 `data/levels/<id>/<revision>/` 目录编写关卡。用 UTF-8 JSON，属性名和字符串加双引号，不含注释、尾逗号、额外字段或非有限数。字段名区分大小写。保留创建命令给出的 ID、修订号和种子。每次修改后重新验证引用、生成出图数据、回放输入。

| 文件 | 写入者 | 内容 |
|---|---|---|
| [level.json 的规则](../runtime/contracts/Level.schema.json) | 作者 | 场景、交互、物理、判定和胜利反馈 |
| [solution.json 的规则](../runtime/contracts/Solution.schema.json) | 作者 | 能实际通关的一组浏览器操作 |
| [acceptance.json 的规则](../runtime/contracts/Acceptance.schema.json) | 作者 | 防误判的反例及末帧断言 |
| `layout.json` | 作者 | 仅启用 `scene.art` 时提供，描述模型和几何 |
| `art.json` | 工具 | 组合后的美术配置和模型摘要 |
| `preview.webp`、`resources.json` | 工具 | 本机浏览器正式播放器的 390×844 封面和资源清单。封面不能作为手机真机实测证据 |

三个必写源文件的 `schemaVersion` 均为 1，`revision` 为 1–2147483647 的整数，`seed` 为 0–4294967295 的整数。关卡用 `id`，另外两份使用相同值的 `levelId`。对象、标签、区域、视图和用例 ID 由 1–96 个 ASCII 字母、数字、点、短横线或下划线组成，以字母或数字开头。关卡名还受项目创建命令限制。对象与区域共用 ID 空间。

## 场景和对象

`level.json` 顶层必须含 `schemaVersion`、`id`、`revision`、`seed`、`scene`、`objects`、`zones`、`winCondition`、`onWin`。位置和尺寸是三元素数组，顺序为 XYZ，单位为米，Y 向上。角度用度。尺寸是全长，球体填三轴相等的直径，圆柱填相等的 X、Z 直径及 Y 高度。

- **scene** 的 `template` 选 `studio@1` 或 `railway@1`，`gravity` 为加速度向量，单位 m/s²。使用重力时显式放置承重的固定碰撞体，不能靠美术网格承重。可选 `title` 和 `task`，各 1–80 个字符，避免尖括号和控制字符。可选 `art: "art@1"` 启用模型布局。
- **镜头** 可设 `camera` 为 `orthographic` 或 `perspective`。省略 `orbit` 时镜头固定，写入空对象可转镜和缩放。需要平移、特写或指定观察方向时，另配[平移与命名视图](#平移与命名视图)。
- **objects** 放 1–512 个对象。每个必填 `id`、`prefab`、`position`、`physics`。预制体选 `ball@1`、`box@1`、`book@1`、`rock@1`。可选 `tags` 去重数组、`size`、`rotation`、`color`（如 `#FF8800`）、`behaviors`。非固定对象的初始中心和镜头中心要求 X 在 −4 至 4、Y 在 −3 至 10、Z 在 −3.5 至 3.5。还要检查实际轮廓及触控可达性。
- **physics** 必填 `type`，可选 `fixed`、`dynamic`、`kinematic`。材质 `material` 可取 `wood`、`paper`、`ceramic`、`metal`、`plastic`、`stone`、`rubber`。可调 `mass`、`friction`、`restitution`、`damping`、`angularDamping`、`lockRotation`、`pushable`、`stackSurface`。`translations` 与 `rotations` 分别是允许平移和旋转的 XYZ 三个布尔值。
- **碰撞体** 可沿用预制体，或二选一填写 `physics.collider` 与 `physics.parts`。单体含 `shape`（`box`、`ball`、`cylinder`）和 `size`。复合体填 1–16 个分件，每件另加相对刚体的 `offset`。碰撞体尺寸、质心和可抓取位置需在实际运行中核对。
- **zones** 为 0–256 个区域，无区域也要写 `[]`。每项填 `id`、`shape: "box"`、`center` 和 `size`，用于判定范围。

按[玩法索引](CAPABILITIES.md#按玩法查能力)查物理组合。普通刚体默认锁转，使用 `pushLift` 时默认自由转动。若指定 `physics.rotations`，三轴开关优先于 `lockRotation`。偏离重心的水平推动可让动态物体自然转动，最终姿态还受碰撞和阻尼影响。要判是否朝上，用 `angle` 的 `axis: "up"`。指定角度和角速度阈值时分别用 `angle` 和 `still`。

质量 `mass` 以千克计，默认 1。摩擦系数 `friction` 默认 0.6，恢复系数 `restitution` 默认 0.2、范围 0–1。线性阻尼 `damping` 默认 1，角阻尼 `angularDamping` 省略时沿用它。检查接触双方的参数。材质名称决定碰撞音色，不会代填摩擦和弹性。只有动态体会响应重力，运动学体按指定路径移动。

## 取景预设

省略 `scene.framing` 时沿用原有取景，`camera` 缺省为正交，已指定的透视仍有效。需要按游戏活动范围取景时，显式填写 `scene.camera` 和 `scene.framing`。预设名写在 `framing.profile`，取景和能否转镜可分别选择。

| 目标 | `camera` | `framing.profile` |
|---|---|---|
| 精确对齐或沿轨道操作，保持平行边 | `orthographic` | `parallel@1` |
| 密集物件需要适度的远近差 | `perspective` | `mild@1` |
| 观察空间层次、摆放或收纳物件 | `perspective` | `natural@1` |

`framing` 只含 `profile`、`min` 和 `max` 三个必填字段。后两个字段是活动范围的世界坐标下界与上界，XYZ 三个有限数，单位米，各轴在 ±10000 内且下界严格小于上界。范围须包含 `orbit.center`。未指定中心时，美术场景取 `[0,0.4,0]`，其余取 `[0,0.6,0]`。同时设置 `orbit` 时，缩放区间须包含 1。

按实际可操作几何和正常移动路径定范围。提起物件时要算入物件顶端，不能只取中心高度。范围过紧可能漏掉目标，过宽会使远端物件变小。重新预览各尺寸，检查近远裁剪、边缘拾取、前景遮挡和界面留白，再采集并验证双端操作。改变取景后重新检查解法、反例和封面。

### 最小取景示意

下例只替换 `level.json` 中的 `scene`，不含任务、物体、操作或答案。数值用于讲解字段关系，按自己作品的范围重新测量。

```json
{
  "template": "studio@1",
  "gravity": [0, -9.81, 0],
  "camera": "perspective",
  "framing": {
    "profile": "mild@1",
    "min": [-1.8, -0.2, -1.2],
    "max": [1.8, 1.4, 1.2]
  },
  "orbit": { "center": [0, 0.6, 0], "minZoom": 0.8, "maxZoom": 1.6 }
}
```

- 固定视角时删除整个 `orbit`，确认范围仍包含默认中心。要转镜时写入对象。不要把 `orbit@1` 写成配置字符串。
- 自然透视只更改此例的 `profile`。改用正交取景时还要同步设 `camera` 为 `orthographic`。预设不接受自由焦距或任意视场角。
- 仅选 `camera` 而省略 `framing` 仍用原取景。玩家切换命名视图时，投影类型和 `framing.profile` 不变。核对[活动范围量法](LAYOUT.md#活动范围量法)和[诊断](TESTING.md#风险复核)。
- `physics.material` 关联碰撞反馈 `impact@1`。请在已开启声音的实际碰撞中核对。它不属于 `onWin`，不能用音效替代结算证据。

## 平移与命名视图

在 `scene.orbit` 中设置初始观察中心 `center` 和限位。`yawLimit` 限制左右各能转多少度，范围 0–180°，默认 180°。`minPitch`、`maxPitch` 各为 5–89°，默认 25–85°。缩放默认 0.75–1.8 倍。未配置命名视图时，`minZoom`、`maxZoom` 各为 0.1–5。**只有配置了非空 `views`，才可显式把 `maxZoom` 提高到 8**。`minZoom` 上限仍是 5。各组下限不得超过上限。

平移和命名视图可单独开启，也可并用。配置任一项后出现镜头工具栏，双指操作按[镜头按钮与手势](INTERACTION.md#镜头按钮与手势)处理。

- `pan` 是只含 `limit` 的对象。填大于 0 且不超过 30 的米数，限制观察中心相对初始中心或当前命名视图中心的偏移距离。分多次拖动不会重置基准。
- `views` 是 1–128 项的数组。每项必填唯一的 `id`、按钮文字 `label`（1–80 字符，不能全为空白）和绝对倍率 `zoom`（在当前缩放区间内）。ID 区分大小写，保留小写 `back`、`reset`、`pan`。回放按 ID 选择，建议用简短且容易区分的文字。

每项视图在 `focus` 和 `center` 中选一个。若给出方向，水平角 `yaw` 与俯仰角 `pitch` 必须成对填写且在限位内。

| 玩家需要 | 视图定位 |
|---|---|
| 看清某个物体或部件 | `focus.object` 填机身 ID，可加 `focus.part` 指定[本机绑定角色](LAYOUT.md#检查聚焦目标)。省略方向时保留玩家当前朝向 |
| 从指定方向看目标 | 在同一项的 `focus` 之外填写 `yaw` 和 `pitch` |
| 从固定方向观察一片区域 | 填 `center`、`yaw` 和 `pitch`。中心使用与 `orbit.center` 相同的 XYZ 范围 |

下面是放在 `scene.orbit` 的示例，沿用[两段压杆](PARTS.md#两段压杆)的机身 `device` 和角色 `handle`。第一项保留玩家的观察方向，第二项指定方向，第三项观察固定区域。换模型要核对朝向、遮挡和可用行程，并重新选中心与倍率。

```json
{
  "center":[0,0,0],"minPitch":5,"maxPitch":75,"maxZoom":3,
  "pan":{"limit":2},
  "views":[
    {"id":"whole","label":"整机","focus":{"object":"device"},"zoom":1.2},
    {"id":"detail","label":"手柄","focus":{"object":"device","part":"handle"},"yaw":13,"pitch":18,"zoom":2.16},
    {"id":"above","label":"俯视","center":[0,0,0],"yaw":0,"pitch":70,"zoom":1}
  ]
}
```

玩家下压并松手后，再选择手柄视图，应对准新的锁定位置。切到俯视，再点一次返回，应回到进入第一个视图之前的构图。可将 `{"type":"click","view":"detail","durationMs":0,"timeoutMs":2000}` 放入解法步骤，再按新的画面定位真实手柄。仅切换视图不会操作它。

## 行为组合

需要操作模型部件时，在对象上单列 `controls`，填 1–128 项。先指定 `scene.art` 为 `art@1`，在对应模型布局里绑定角色，再按[部件指南](PARTS.md)填写行程和操作方式。控件与机身 drag 可共用，和同一机身的 click 冲突。

以门铃上键为例。布局的 `placements[]` 用 `bind=panel` 指向机身，`partBindings` 把角色 `actuator` 绑定到模型的 `upper`。控件的 `id` 是 `ring`，`part` 填 `actuator`。输入步骤指定 `target=panel` 与 `part=actuator`，联动端口指定 `object=panel` 与 `control=ring`。详见[按键片段](PARTS.md#给角色配置控件)。

每个对象的 `behaviors` 最多 4 项，每种 `type` 只能出现一次。同一对象的 drag 与 click、wander 均冲突，click 和 wander 可以搭配。行为、控件、规则和反馈的 `version` 默认为 1。用[能力清单](../runtime/contracts/registry.json)核对类别、依赖、冲突和参数单位。以下片段只展示一项行为的字段组合。

```json
{"type":"drag","plane":"XZ","gesture":"pushLift","canPush":true,"carryHeight":0.7,"liftMode":"vertical"}
```

| type | 字段及限制 |
|---|---|
| drag | 必填 `plane: "XZ"`，固定体不可拖。立即推动和长按提起用 `gesture: "pushLift"`，要求动态体、自由旋转、允许 Y 向移动、`canPush: true` 及 `carryHeight` 在 0.05–6 米。不能用 `adaptive`。选 `vertical` 时省略 `lift`。推力上限 `maxPushForce` 只对启用推动者有效 |
| drag 的 rail | `[最小中心坐标,最大中心坐标,站距]`，仅限单一水平轴平移的运动学体，单独使用拖动行为。两端和起点在整站上，不启用提起和推动 |
| snap | 同一对象还须启用 drag。必填 `position` 和正数 `radius`。可选 `heightTolerance`、`rotation`、`lock`。指定 `viaTop: true` 要有 `aimHeight`，后者要求竖直提起 |
| click | `action` 取 `toggle` 或 `eliminate`。只有切换行为可设布尔值 `initial` |
| wander | 仅限运动学体，必填 `min`、`max` 两个向量和正数 `speed`。各轴下界不得高于上界，指定末个目标速度 `lastSpeed` 需要同物体可点击消灭 |

普通拖动推开障碍时，给拖动物设 `canPush: true`，给被推的动态体设 `physics.pushable: true`。使用 `pushLift` 时，短移在抓取点施加水平冲量。拿起后遇障会限制移动。两种推动都受 `maxPushForce` 限制，默认 15 N，允许大于 0 且不超过 500 N。长按 500 毫秒开始提起，另留 150 毫秒完成提升。`carryHeight` 表示中心的世界 Y 坐标。仅 `pushLift` 可设 `releaseSpeed`，范围 0–5 m/s，默认 0。它是提起后放手时保留的水平速度上限，实际速度还取决于放手前的移动。参看[交互与回放](INTERACTION.md)。

## 胜利条件与反馈

在 `level.json` 顶层按需加 `signals`、`links`、`outputs` 数组。分别允许 1–128、1–128、1–16 项，未用时省略。按[信号与联动](PARTS.md#信号与联动)选择输入、写入动作和反馈。持续反馈放在 `outputs`，成功呈现仍填 `onWin`。

`winCondition` 是单个带 `type` 的条件对象，最多 32 层、1024 个节点。引用的 `target` 为对象 ID，`tag` 必须出现在至少一个对象上。单个规则片段如下，具体对象和容差由设计决定。

```json
{"type":"angle","target":"item","axis":"up","value":0,"tolerance":8}
```

| type | 除 type 外的字段 |
|---|---|
| all、any | `children` 为 1–256 个条件，分别表示全部成立或至少一项成立 |
| not、hold | 各含 `child`。hold 还需 `seconds`，连续满足 0.001–3600 秒 |
| targetsValid | `tag`、`requirePresent: true` |
| allReleased、still | 各含 `tag`。still 可填 `linear`、`angular` 两个速度上限 |
| at、angle | 各含 `target` 和 `tolerance`。at 填 `position`，angle 填 `axis`（x、y、z、up）和 `value`，up 表示与世界竖直方向的夹角，取 0–180° |
| compare | `target`、`property`、`op`、`value`。属性为 x、y、z、speed、angularSpeed、on、alive、locked 或 dragging。`on` 只读取带 `click` 且 `action=toggle` 的整物。部件开关见下文 |
| state | `source` 填信号 ID，另填 `op`、`value`。布尔只用 == 或 !=。数值可选同信号的 `unit`，between 用两元素区间，approx 必填非负 `tolerance`，其余省略容差 |
| eliminated | `tag`、`op`、`value`。组内至少一个对象应支持点击消灭 |
| countInZone | `tag`、`zone`、`op`、`value`。区域 ID 必须存在 |
| row | `tag`、`centerY`、`tolerance`、`angle`、`maxGap`。至少两个有尺寸、无吸附的动态体。可选 `assist` 启用时要求根条件 hold 包裹 all，成员均可竖直提起且只属于一个辅助组 |
| stack | `tag`、`floor`。使用向下重力、固定支撑及两个以上等尺寸动态块。每个均为单一正立箱体，允许块竖直移动，不允许吸附锁定。若有块使用 pushLift，其余块也须允许自由旋转 |

数值比较支持 `<`、`<=`、`>`、`>=`、`between`（升序两数数组）和 `approx`（另填非负 `tolerance`）。速度、`eliminated`、`countInZone` 和数值型 `state` 也允许 `==`、`!=`，坐标不允许。`eliminated` 与 `countInZone` 的比较值必须为非负整数。布尔量仅支持 `==`、`!=`，使用 JSON 布尔值。不要写自定义脚本或未安装的 predicate。

清空区域的判定应写成 hold 包裹 all，并列同标签的 targetsValid、allReleased 和该区 countInZone 等于 0。stack 要在 hold 包裹的 all 中与同标签 targetsValid、allReleased、still 并列。对有掉落和回弹风险的玩法，实际复测未松手、短暂经过和落下后的结果。

机身上的 `controls[].type=toggle` 要用 `signals` 中的 `input`，指定机身 `object`、控件 `control` 和 `property=on`。用 `state` 对照这个布尔信号。弹回式按钮若需保持逻辑状态，改为让 `activate` 翻转 `flag`，再读取该标记。见[信号与联动](PARTS.md#信号与联动)。

`onWin` 为恰好一项的数组，项内 `type` 固定为 `showSuccess`，可写 `message`。需要终局移动时才加 `motion`，其中 `target` 为对象 ID，`to` 为终点向量，`seconds` 为 0.001–5 秒。可选 `finish` 填 `axis`、`direction`（1 或 −1）和 `line`，终点必须越过指定平面。

若同时使用 `scene.framing` 和平移或命名视图，请在初始构图中为终局物体的整段移动留出空间。播放器会优先沿用玩家当前的观察方向。若特写使物体越过裁剪范围，或镜头后移会穿过实体，播放器会尝试用初始构图展示这段移动。初始构图也不安全时需要调整场景或轨迹。制作后分别从全景和局部视图完成目标，再在演出期间改变窗口尺寸，核对目标全程可见且只结算一次。

## 美术布局

仅 `scene.art` 为 `art@1` 时写 `layout.json`。必填 `schemaVersion: 1`、`title`、`task`、`credit`、`palette`、`navigation`、`placements`。标题、任务和署名各 1–80 字符。`palette` 含 `sky`、`base`、`accent` 三个六位十六进制颜色。`navigation` 最多 12 项，每项填 `label`、`revision` 和可选的 `id`。单关只指向本版。

- `placements` 最多 80 项。每项含 `asset`、`position`（各轴 −30 至 30）、`extent`（0.01–20）、`yaw`（−360 至 360）、`pivot`，可选 `bind`、`stretch`（三轴各 0.01–20）。绑定部件时须指定机身 `bind`、`partBindings`，缩放限正数等比，可用 `partRequirements` 指定所需动作版本。定位和选材见[素材指南](ASSETS.md)。
- 可选 `models` 提供 1–100 组程序化几何。每组含非空 `parts` 和可选 `bind`，共计最多 600 个部件。每个部件含 `shape`、`at`、`size`、`color`，可选 `rotation`、`radius`、`tube`、`flutter`。支持 box、ball、cylinder、cone、ring、torus、capsule。
- 仅用程序化几何时保留 `placements: []`。省略 `models` 时，`placements` 和 `navigation` 均须非空。每个对象在两个数组中合计最多绑定一次。带行为的物体、终局运动目标和 `focus.object` 指定的对象都须绑定。

## 正解与反例

`solution.json` 除四个公共字段外，填整局 `timeoutMs` 和 `steps`（1–4096 步）。每步含 `type`、`durationMs`、`timeoutMs`。时长从 0 起，超时从 1 起，上限均为 3600000，单位为整数毫秒。拖动按 down、move、up 排列，完整松手。click 代表单击。wait 不带位置。

除 wait 外，每步只选一种[定位方式](INTERACTION.md#选择输入点)。画布操作选 `target`（可带 `part` 及一个可选 `anchor` 或 `deltaView`）、`world` 或 `x` 与 `y` 组合。仅 click 还可单独选 `repeat: true` 或镜头按钮 `view`。重复点击需有仍有效的前次按下记录。

`acceptance.json` 除四个公共字段外，填 `cases`（1–4096 项）。每项含唯一 `id`、`source: "author"`、`initial: "reset"`、`steps`、`observeMs`（1–3600000 毫秒）及 `expected`。作者自测至少一项要求零结算。空步骤可检查初态，另用有效操作验证[近失误](TESTING.md#从错误倒推反例)。反例用 `expected.settlements` 为 0，`expected.tolerance` 为非负数，`expected.raw` 为非空对象。键是末帧路径，例如 `objects/item/alive` 或 `objects/item/position/1`，值为布尔值或有限数。以实测结果验证断言能区分错误操作与正确通关。
