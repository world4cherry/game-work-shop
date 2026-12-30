# 从能力找到配置和验证方法

基础交互看 [A1 弹珠清场](a1-marble/README.md)、[A2 小火车选站](a2-train/README.md)、[A3 温室送蝶](a3-garden/README.md)。空间摆放看 [B1 彩书上架](b1-books/README.md)、[B2 八色蜡笔收纳](b2-crayons/README.md)、[B3 三层积木塔](b3-tower/README.md)。机械操作看 [C1 双泵配方](c1-pumps/README.md)、[C2 合盖再通电](c2-kettle/README.md)、[C3 录放键试机](c3-radio/README.md)。组合联动看 [D1 静夜寻台](d1-radio/README.md)、[D2 早餐订单](d2-toaster/README.md) 和 [D3 港口吊装](d3-harbor/README.md)。接线、同机身分区操作与冲量传递看 [E1 环灯谜盒](e1-lights/README.md)、[E2 晨雾苗圃](e2-garden/README.md) 和 [E3 桌上气垫球](e3-air-hockey/README.md)。

交叉轨道、抽片落珠与从动仪表看 [F1 双车出勤](f1-dispatch/README.md)、[F2 彩珠装管](f2-beads/README.md) 和 [F3 脆底披萨](f3-pizza/README.md)。

十八关共引用本版全部 **38 个注册 ID**。36 个由示例直接选择或通过字段启用，`pointer@1` 和 `solid@1` 仅作为依赖出现。A、B、C 九关已经覆盖这 38 个 ID，D 至 F 系列侧重这些能力的组合。统计按 ID 去重，一个 ID 可以有多种手势、选项或兼容用法。C1 沿泵头行程下拖后松手的判定、C2 的壶底红灯和 C3 的磁带、收音节目与录制功能属于[关卡应用](c-series/README.md)，不计入工坊能力。D2 的[吐司和托架随动](d2-toaster/app/toast.ts)与 D3 的[控摆、风力和连续调车](d-series/port/shift.ts)也单列在应用层。

## 先查一种操作，再看整关

在同版作者包根目录运行。下例假设教材与作者包并排放置。

```sh
node tools/level.mjs author inspect drag@1 orbit@1
node tools/level.mjs author inspect click@1 wander@1
node tools/level.mjs assets cozy-parts/locomotive@1
node tools/level.mjs author refs ../reference-library/a2-train/example/level.json
node tools/level.mjs author inspect drag@1 snap@1 angle@1
node tools/level.mjs author refs ../reference-library/b2-crayons/example/level.json
node tools/level.mjs author inspect press@1 link@1 state@1 indicator@1
node tools/level.mjs author inspect hinge@1 toggle@1
node tools/level.mjs author inspect rotate@1 slide@1 signalAudio@1
node tools/level.mjs author refs ../reference-library/c3-radio/example/level.json
node tools/level.mjs author refs ../reference-library/d1-radio/example/level.json
node tools/level.mjs author refs ../reference-library/d2-toaster/example/level.json
node tools/level.mjs author refs ../reference-library/d3-harbor/example/level.json
node tools/level.mjs author refs ../reference-library/e1-lights/example/level.json
node tools/level.mjs author refs ../reference-library/e2-garden/example/level.json
node tools/level.mjs author refs ../reference-library/e3-air-hockey/example/level.json
node tools/level.mjs author refs ../reference-library/f1-dispatch/example/level.json
node tools/level.mjs author refs ../reference-library/f2-beads/example/level.json
node tools/level.mjs author refs ../reference-library/f3-pizza/example/level.json
```

用 `inspect` 检查准备组合的行为。把 `drag@1` 和 `click@1` 放在同一对象上会冲突。A2 把拖动给车，把点击给两盏灯，因此三者可以同场出现。用 `refs` 查整关，返回值的 `paths` 包含依赖来源，例如 A2 的 `railway@1` 和 `studio@1` 都指向 `/scene/template`，这里只填一个模板。

下表每行给出一个实际入口。路径以各关 `example/level.json` 为根，数组从 0 开始。通过 [case-index.json](case-index.json) 的 `byCapability` 可找齐使用同一能力的其他关卡。复制到新作品时按对象 ID 或规则类型重新定位，数组顺序可能改变。

## 场景、物体与输入

| 注册 ID | 示例与路径 | 怎样使用和检查 |
|---|---|---|
| `studio@1` | A1 `/scene/template` | Y 向上，桌面为 XZ 平面。A1 的重力沿负 Y，球落在固定桌面上。 |
| `railway@1` | A2 `/scene/template` | 兼容场景，依赖 studio。另查机车的 `rail` 和布局中的两段铁轨，模板自身不限制车位。 |
| `orbit@1` | A1 `/scene/orbit` | 空白处拖动转镜。示例使用固定中心和命名视图，`yawLimit: 180` 允许全周旋转。切换后重新拾取目标。 |
| `pointer@1` | A2 `/objects/0/behaviors/0/type` | 自动依赖。拖动、点击和转镜共用主指针输入，无需再写一个行为。分别从物体和空白处起手。 |
| `box@1` | A2 `/objects/0/prefab` | 长方体决定机车的默认碰撞形状。改车模后用叠图核对 `size` 与车身轮廓。 |
| `ball@1` | A1 `/objects/5/prefab` | 球体的三个尺寸均为直径 1.03 m。判断压线用半径 0.515 m。 |
| `rock@1` | A1 `/objects/6/prefab` | 球体兼容别名，依赖 ball。两颗球按同一套几何规则判定。 |
| `book@1` | B1 `/objects/5/prefab` | 按长方体处理书的宽、厚、深。模型尺寸和碰撞尺寸分别设置，换书后重算相邻净距。 |
| `solid@1` | A2 `/objects/0/prefab` | 预制体自动引入的基础着色依赖。可见机车另由布局绑定，物理材质也独立配置。 |
| `drag@1` | A1 `/objects/5/behaviors/0/type` | A1 动态球可以沿 XZ 平面拖动。对照 A2，车是运动学体，仅开放 X 平移，并指定整站间距。 |
| `snap@1` | B2 `/objects/2/behaviors/1/type` | 同色位只提供辅助。检查松手位置、净空和 `viaTop` 路径，`lock: false` 保留取回能力。锁定版见[修订对照](VARIANTS.md)。 |
| `click@1` | A3 `/objects/0/behaviors/0/type` | 读同一项的 `action`。蝴蝶用 `eliminate` 离场，蜂与 A2 车灯用 `toggle` 可反复切换。 |
| `wander@1` | A3 `/objects/2/behaviors/1/type` | 运动学体用 `min`、`max` 限定移动范围。按当前帧点选，检查边缘和最后一个目标的移动。 |

## 部件操作与联动

| 注册 ID | 示例与路径 | 怎样使用和检查 |
|---|---|---|
| `press@1` | C1 `/objects/0/controls/0/type` | 用泵头各自的 `initial`、`pressed` 和 `returnSteps` 限定行程与回弹。`long-once` 长按只计一次。对照 C3 `/objects/0/pressGroups`，观察录音带动播放保持。 |
| `hinge@1` | C2 `/objects/0/controls/0/type` | 从盖缘沿弧线拖动。`strict` 要求有效轨迹，`snap` 为关节端点吸合比例，和 B2 的整物 `snap@1` 分开。用 `preview-at-end` 检查未松手状态。 |
| `toggle@1` | C2 `/objects/0/controls/1/type` | 在机身开关上有效点按后切换。用 `switch-outside` 验证移出取消，`switch-off` 验证再次切换。A2 的灯使用整物 `click` 的 `toggle` 动作。 |
| `rotate@1` | C3 `/objects/0/controls/6/type` | 音源用 `axisDrag` 沿轴拨到三个非等距 `stops`。对比下一个控件的 `arcDrag`、`reverse` 和 `map`，转动调频旋钮看连续读数。 |
| `slide@1` | C3 `/objects/0/controls/11/type` | 沿标定轴拉仓门，机身保持不动。`door-open` 中试停通过且三键保持，仓门敞开仍不能完成。 |
| `link@1` | C1 `/links/0/type` | C1 用 `activate` 触发 `increment`，C2 两条 `enable` 构成互锁，C3 监听录音键的 `unlatched`，用 `clear` 记录试停。对照 `controlEvents` 和 `writes`。 |
| `state@1` | C1 `/winCondition/children/0/type` | C1 同时检查次数和实际位置。C2 在 `hold` 内要求许可、通电且开关未被按住。C3 检查派生的 `ready`。用 `three-without-test` 排除只看三键状态的误判。 |
| `signalAudio@1` | C3 `/outputs/5/type`、`/outputs/6/type` | `gain` 和 `noise` 控制同一条程序噪声。另行试玩时开启声音、切到 RADIO，靠近 87.6 MHz 并抬天线，比较杂音条与实际声音。试机回放不验证节目播放或录音。 |

`author refs` 的 `featurePaths` 还能定位 C3 的 `pressGroups`、`partProfile`、`stops`、`mechanicalEvents` 等选项。复用时按所选部件重查档案。C3 的 `switch2` 同时允许切换和旋转，本关需要三个档位，因此给它绑定一个带 `stops` 的旋转控件。

**部件验证范围**　C1、C2 的回放操作了两只泵头、壶盖和开关。C3 的回放操作了六个按键、音源拨杆和仓门。调频、音量、麦克风旋钮与天线另按索引 C3 的 `verification.manual` 实操。原生试机里转动麦克风旋钮只改变读数，不申请麦克风。

## D 系列怎样组合已有能力

以 A、B、C 的九个当前关卡和七个保留修订为对照。[机器索引](case-index.json)的 `byUsage` 在 A 至 D 中选了 31 种原生字段或组合，其中 24 种在这套教材里首次见于 D。这里按用法计数，同一配置可命中多个标签。可用 `author refs` 的 `signalPlan` 核对信号顺序与单位，用 `featurePaths` 核对机械选项。下面的路径相对各关的 `example/level.json`。

| 学习目标 | 从配置追到结果 | 和旧例对照、检验误用 |
|---|---|---|
| [D1 双表和限幅](d1-radio/README.md) | `/signals/3` 读天线的 `q`，经角度和接收率映射影响信号。两条 `progress` 输出在 `/outputs/2`、`/outputs/3`。`/signals/19` 用 `clamp` 限制试听增益 | C3 已演示调谐和程序杂音。D1 的 `high-volume` 说明限幅不会改变 `/signals/13` 判断的原始音量。`nearby-frequency` 验证双表合格仍可能偏台 |
| D1 移动部件特写与指名松手 | `/scene/orbit/views/2/focus/part` 在选镜时重新聚焦天线。`/signals/17` 从 `matched` 开始判稳，`released` 指名音源、调频、音量与天线 | C 系列已有命名特写。D1、D2 加了部件定位，三关均支持 `orbit.pan`。D1 的 `held-on-target` 数值合格但仍握着天线，放手后须连续 60 步 |
| [D2 反向档表和锁扣](d2-toaster/README.md) | `/objects/0/controls/0/stops` 随 `q` 增大从 5 降到 1。`controls/1/latch` 设置两段阈值、`cancelControl` 和 `completeSignal`。`/signals/4` 用 `or` 合并锁住、回程两段忙碌期 | C3 保持键组已有 `input.latched` 和 `unlatched` 事件。在 D2，`latched` 状态持续多步，`/links/1` 只在锁住事件到达时加一次轮次。观察 `back-before-release` 和 `deep-second-pull` |
| D2 条件写入与控件灯 | `/links/2` 在脱扣时检查 `ready` 并写 `qualified`，`/links/4` 回顶时再按资格写 `served`。`/outputs/4` 和 `/outputs/5` 用 `lamp` 分别着色压杆和旋钮 | C2 壶底红窗由应用绘制。D2 的灯可在原生单关复现，两片吐司由应用绘制。对照 `cancel-before-done` 和 `wrong-grade-then-adjust`，回顶和事后改档都不能补发资格 |
| [D3 限制移动和姿态](d3-harbor/README.md) | `/objects/4/physics/translations` 锁 Z，`/objects/4/behaviors/0` 设竖提和松手余速。`/signals/0` 至 `/signals/8` 从整物 X、Y、Z 和抓取状态算落位。`/winCondition/child/children/4` 与 `5` 分别限倾斜和偏航 | B 系列已有推挤和竖提，B3 已保留松手速度，B2 已限制直立角。D3 加查绕 Y 轴偏航。对照 `moving-release` 和 `lift-again`，看松手后箱心是否漂出范围、是否连续稳定 21 步 |
| D3 过线与三车发运 | 原生 `/onWin/0/motion/finish` 沿负 Z 出线，以可见包围盒最大 Z 检查箱尾。它发生在单箱胜利之后 | 应用的[班次逻辑](d-series/port/shift.ts)自行处理吊具、风、预测、换车及车箱共同离场。三份单箱结果由应用汇总，不能把绿区或演出当成落稳判据 |

**怎样迁移。** 先查模型和真实部件，再按对象 ID、信号 ID 和事件定位配置。`byUsage` 中的 `input.y` 指 `kind: "input"`、`property: "y"` 的整物信号。`link.set.when` 指带 `when` 的 `set` 动作。`pushLift.lockZ` 合并竖提与 Z 轴平移限制，`motion.finish.-z` 合并结束轴与方向。不要把这些标签直接写成 JSON 键。

**怎样复现手势。** `byReplayUsage` 另查正解与验收步骤。C3 已显式使用 `click.anchor=face` 和 `down.anchor=face`。D1、D2 首次示范 `down.anchor=rim` 与 `click.view=back`，D1 另有 `down.anchor=center`。只统计步骤上显式填写的字段。例如定位 D1 的天线时，先看正解的 `steps[13]` 与 `steps[19]`，再读[专项测试](d-series/TESTING.md)分辨原生回放、工程检查和试玩操作。

## E 系列怎样复用信号和碰撞

以 A 至 D 十二个当前案例及七个保留修订为对照。E 首次展示以下 11 种原生配置用法，另有 1 个回放选项。这里的英文检索标签用于 [case-index.json](case-index.json) 的 `byUsage`。实际写法查该关配置和 `teaching[].paths`，不要把组合标签当成字段或注册 ID。

| 想做的机制 | 新用法与原生配置 | 检查一个容易误判的场景 |
| --- | --- | --- |
| [E1](e1-lights/README.md) 两盏灯复用一段线路 | `select.boolean` 和 `select.shared`。C3 和 D1 选取数值，E1 的两条分支都是布尔值。先读 `switch1` 与 `switch5`，用 `cross` 供 `lamp4`、`lamp8` 复用，各再接一枚开关 | `wrong-light` 与 `extra-pair`。仅看亮灯总数或只检查应亮的位置会得到错误结论 |
| [E2](e2-garden/README.md) 瓶身横拖、扳机按压 | `drag+press` 与 `input.activations`。同一机身的 `behaviors` 和 `controls` 各管一个操作面。激活数可直接读取 | `still-dragging` 和 `slip-off`。拖瓶未放不就绪，滑出扳机释放没有机械激活 |
| E2 自主移动物体改变操作时机 | `wander+input.x`。`/objects/1/behaviors/0` 驱动 `bee`，`/signals/1` 的 `beeX` 读取同一对象的 X。A3 让玩家点击飞虫，D3 读取被拖货箱的 X | `bee-crossing` 中 `blocked2` 让 `ready2` 中断。只读 `bottleX` 会漏掉移动的蜂 |
| E2 同一按压给三个目标分别判定 | `link.activate.when=stable` 与 `link.activate.multiWhen`。用 `ready1` 到 `ready3` 门控同一 `activate` 的三条写入，各自写一盆，按下到释放要在同一个有效窗口 | `bee-crossing` 夹在按下与松开之间，结束时又合格也不能补记。`same-twice` 的机械激活数大于已喷盆数 |
| [E3](e3-air-hockey/README.md) 玩家操作与胜利目标分开 | `drag.canPush.kinematic`、`physics.pushable.noDrag`、`physics.rotations=Y`。击槌普通拖动，球饼接受冲量且无拖动行为，只允许绕竖轴旋转，保留重力下落 | `held` 与 `release-after-hold`。用球饼三轴位置和静稳判进球，同时检查槌也已松开 |
| E3 击槌贴桌，球饼可下沉 | `physics.translations=XZ`。`/objects/0/physics/translations` 为 `[true,false,true]`。A2 只放开 X，D3 放开 X、Y，本关放开 X、Z | `beam-stop` 检查击槌受梁阻挡，`right-bank` 检查球能入槽。若球饼也锁 Y，便无法下沉 |

**按用途反查。** 先在 `byUsage` 取关卡代码，再按 `examples[].code` 读这一关的教学路径。检查 E1 的 `extra-pair` 时，从 `noExtras` 追到 `dark5`、`dark6` 及对应的两盏灯，找到共同的 `switch6`。检查 E2 时对照 `activations`、当次 `writes` 和 `wet` 的变化。检查 E3 时先区分平移与转动，再查 `hold` 的 15 步。E3 教材另列将 `still` 换成两条 `compare` 的改写练习，原例的 `byCapability` 只收录实际引用。

**回放专用**　在 `byReplayUsage` 查 `click.repeat`。E1 的 [repeat 用例](e1-lights/verification/acceptance.json)再次使用旧屏幕位置，把原开关拨回。换镜或移动物件后应重新取点。

**应用专用**　E1 独立灯罩和面板辅助、E2 大扳机和喷雾、E3 换挡板和三轮累计分别见[应用层对照](e-series/README.md)。[标准作者包复现](README.md#在空白作者包中复现原例)只使用单关的规则、布局、正解及验收文件。

## F 系列怎样处理互挡、落料与从动仪表

对照 A 至 E 十五个当前案例和七个保留修订，[索引](case-index.json)的 `byUsage` 新列 18 种首次出现的原生用法，F1、F2 各 4 种，F3 有 10 种。标签只用于检索，配置以单关 `level.json` 为准。全库累计选列 60 种用法，仍对应 38 个已登记的能力 ID。`byReplayUsage` 另列两个首次使用的回放选项。模型数量、脚本效果和验收用例均单独统计。

| 想做的机制 | 检索标签与实际配置 | 容易误判的地方 |
|---|---|---|
| [F1 横纵互挡](f1-dispatch/README.md#从九辆车推导轨道) | `physics.translations=Z`、`drag.rail.X+Z`。A2 只沿 X 移动。这里比较 `objects[0]` 和 `objects[1]`，A 只沿 X，B 只沿 Z。各自的 `rail` 填车心起点、终点和站距 | `blocked-a` 中长拖也不能穿过 B。用 `before-half` 和 `past-half` 检查松手后按实际可达位置停格 |
| F1 重新聚焦整车，再看车尾出线 | `views.focus.object.keepAngles`、`motion.finish.+x`。特写只指定 `focus.object`，省略 `part`、`yaw` 和 `pitch`。D3 沿负 Z 看最大 Z，F1 沿正 X 看最小 X | `refocus-and-finish` 要在移动后再次选特写，镜头不会跟车。物理车心到站后，消防车才在演出里越线 |
| [F2 抽走支撑](f2-beads/README.md#从撤去支撑到落位) | `click.eliminate.fixed`、`input.alive`。A3 消除移动的蝴蝶，F2 用 `objects[6]` 的 `click.action="eliminate"` 移除固定托片，`signals[0]` 读取其存活状态 | `upper-first` 中红珠会落到蓝珠上，左下片仍在。`after-rest` 核实久置后抽片仍会落珠 |
| [F2 按颜色验收](f2-beads/README.md#用同色交换表达层序) | `physics.rotations=Z`、`any.all.at.swap`。D3 已用 XY 平移，F2 的珠子另限绕 Z 旋转。蓝、金各写两组 `all(at,at)`，同一组里两颗球交换目标层，用 `any` 接受两种排列 | `wrong-layers` 六片都已抽走，但红白放反。层序和连续 18 步静稳要一起通过。两组同色可互换不代表四种编号摆法都能按顺序投出 |
| [F3 均匀分档](f3-pizza/README.md#从机械档位算两路火力) | `rotate.steps`、`input.index`。C3、D2 用 `stops` 列档。F3 两盘的 `steps` 分别设为 5 和 4，含端点共 6 档和 5 档。机械序号递增，两条 `map` 反向取值 | `power-only` 换段只动总量，上下火比例仍旧。两路相加等于通电时的总量，停火后两路都归零 |
| [F3 同型号旋钮作手调盘和仪表](f3-pizza/README.md#同一个部件怎样分成输入和输出) | `rotate.driver=link`、`link.drive`。`objects[2..3]` 的旋钮设 `driver="link"`，`links[0..1]` 的 `op="drive"` 分别传入归一化行程。两路数值共用 `activePower`，可与 E1 共享布尔 `select` 对照 | `driven-readonly` 检查点击小表后的读数，拖动另做手测。`preview-drive` 中小表已经跟随手调盘，仍要检查手调盘是否松开 |
| F3 区分改档与松手 | `link.on.changed`、`link.on.released`。`links[8..9]` 监听同一 `power.dial`，各写一个计数器，计数不参与判胜 | `no-change` 和 `turn-back` 都只记一次松手。只有提交到另一档才同时记一次换档 |
| [F3 按阶段拨动同一开关](f3-pizza/README.md#让预览松手和确认各司其职) | `link.changed.when=stable`、`link.changed.multiWhen`。E2 为同一 `activate` 写不同盆。F3 用两个互斥的 `stable` 窗口筛选同一摇臂的 `changed`，分别写入 `crust` 和 `off` | `second-first` 无法跳过第一段。`finish-ready` 还没停火。`stable.released` 应列两只手调盘与炉门，若列确认开关，按下时会取消自己的资格 |
| [F3 跨机身同时松手](f3-pizza/example/level.json) | `stable.released.multiObject`。[D1](d1-radio/example/level.json) 的 `signals[17].released` 有四个控件，都在一台收音机上。F3 的 `signals[29]` 和 `signals[33]` 各自列出 `power.dial`、`share.dial` 和 `oven.door`。按同一份名单中的不同 `object` 计数 | `preview-drive` 已有目标读数，但占比盘仍被抓住。`first-ready` 中三处均放开，持续达标 36 步才允许确认 |
| [F3 已提交门角的下限](f3-pizza/README.md#让预览松手和确认各司其职) | `state.gte.deg`。`signals[21]` 读 `committed`，`winCondition.child.children[3]` 用 `state` 和 `>=` 直接比较 80°，两端单位均为 `deg`。[C1](c1-pumps/example/level.json) 比较数值相等，[C2](c2-kettle/example/level.json) 将盖角经 `between` 转成布尔量，[D3](d3-harbor/example/level.json) 用 `angle` 查刚体朝向 | `ajar` 松手但开度不足，`door-held` 拉开仍未松手。`swap-knobs` 完成两段后开门松手，门角和 `doorActive == false` 同时保持 15 步才结算 |

**回放专用**　`click.view=pan` 见 [F1 验收](f1-dispatch/verification/acceptance.json) 的 `refocus-and-finish`。步骤下标 1 和 5 切换平移模式，中间的手势从车库外空白处起手。`click.anchor=center` 见 [F3 正解](f3-pizza/verification/solution.json) 的步骤 11 和 23，点击开关中心。盘与门则从 `down.anchor=center` 起手接 `move`、`up`，这项取点 D1 已用过。

**应用专用**　F1 [随车底座和救护车离场](f-series/art/dispatch.ts)、F2 [逐颗出料与提前提示](f-series/beads.ts)、F3 [微调按钮](f-series/panel.ts)和[烤色变化](f-series/art/pizza.ts)见[试玩应用](f-series/README.md)。标准导出可先抽上层托片，原生验收保留该反例，应用另加操作限制。复查 18 条九步车阵解、90 条逐颗出料路径与每阶段 30 组火力组合，见[原生专项检查](f-series/checks/native.mjs)和[验证说明](f-series/TESTING.md)。

## 规则与反馈

| 注册 ID | 示例与路径 | 怎样使用和检查 |
|---|---|---|
| `hold@1` | A1 `/winCondition/type` | 整组条件连续成立 0.5 秒才通过。中断后重新计时，回放的 `wait` 只负责等待。 |
| `all@1` | A1 `/winCondition/child/type` | 所有 `children` 同时成立。拿着最后一颗球时，框虽空，松手条件仍为假。 |
| `targetsValid@1` | A1 `/winCondition/child/children/0/type` | 用 `marbles` 和 `requirePresent: true` 防止失效或缺失的对象被算作清空。 |
| `allReleased@1` | A2 `/winCondition/children/0/type` | 把车辆松手条件置于左右两条分支外，两条路径都要受它约束。 |
| `still@1` | A1 `/winCondition/child/children/2/type` | 按线速度、角速度阈值判稳。物体仍在移动时要看实际速度，单帧位置不能证明停稳。 |
| `countInZone@1` | A1 `/winCondition/child/children/3/type` | 区域按相交对象去重。用 `edge-overlap` 对照完整移出的正解，并核实球确实移动。 |
| `compare@1` | A1 `/winCondition/child/children/4/type` | A1 比较坐标范围，A2、A3 比较整物的布尔属性 `on`。对象 ID 填在 `target`。 |
| `any@1` | A2 `/winCondition/children/1/type` | 每站写一组完整条件，任一组成立即可。左站看正解，右站看 `restore-right`。 |
| `not@1` | A3 `/winCondition/children/1/type` | 对单个 `child` 取反。三蝶离场但蜂仍警戒时，最后一项阻止结算。 |
| `at@1` | A2 `/winCondition/children/1/children/0/children/2/type` | 查车心到世界坐标目标的距离，容差 0.15 m。指针落点与车心可能有偏差。 |
| `row@1` | B1 `/winCondition/child/children/3/type` | 按 X 排序并检查整组深度差、净距、姿态和架板高度。用 `desk-row` 验证桌面齐排仍不成立，`swap-and-shift` 验证换序。 |
| `angle@1` | B2 `/winCondition/child/children/5/type` | `axis: "up"` 检查笔的局部朝上方向与世界竖直方向的夹角。横放以 90° 为中心，调换笔尖的水平朝向仍可通过。 |
| `stack@1` | B3 `/winCondition/child/children/0/type` | 沿指定底座逐层检查实际接触和支撑。使用推提手势时还要检查每层上方的组合重心。 |
| `eliminated@1` | A3 `/winCondition/children/0/type` | 按 `butterflies` 标签统计离场的不同对象。蜂不在该组，增减蝴蝶需同步修改目标数。 |
| `indicator@1` | A2 `/outputs/0/type` | 本例 `mode` 为 `text`，`source` 引用输入信号 `leftLit`。核对画面文字、灯态和判胜一致。 |
| `impact@1` | A1 `/objects/5/physics/material` | 材质字段引入碰撞音色。开启声音，让球撞击边栏。轻贴或持续抵住不保证发声。摩擦和恢复系数另行配置。 |
| `showSuccess@1` | A3 `/onWin/0/type` | 在成功时显示 `message`。核对正解只结算一次，反例不出现成功页。 |

## 从模型追到互动对象

在 [A1 布局](a1-marble/example/layout.json)、[A2 布局](a2-train/example/layout.json)、[A3 布局](a3-garden/example/layout.json) 中先查下表的项。用 `bind` 对照同关 `level.json` 的 `objects[].id`。有行为的对象需要外观绑定，同一对象在 `placements` 与 `models` 合计只能绑定一次。

| 布局入口 | 外观 | 玩法由谁负责 |
|---|---|---|
| A1 `placements[0]` | `cozy-parts/tabletop@1`，顶面对齐 | 固定对象 `table` 和四条边栏承接碰撞，蓝框另由 `zones` 检测 |
| A1 `placements[1..2]` | 两个 `cozy-parts/marble@1` 实例 | 分别绑定 `pearl`、`berry`，同一标签供规则分组 |
| A2 `placements[0]` 和 `placements[1..2]` | `cozy-parts/locomotive@1` 和两段 `cozy-parts/railway@1` | 只有机车绑定 `train`，两段铁轨按世界坐标摆放 |
| A2 `models[1..2]` | 两组几何灯头 | 分别绑定 `left`、`right`，两灯独立可点 |
| A3 `placements[0]` 和 `models[6..8]` | `cozy-animals/cute-bee@1` 与三组几何蝴蝶 | 蜂绑定 `bee`，蝶绑定 `west`、`east`、`south`。局部 `flutter` 振翅，整体 `wander` 移动 |
| [B1 布局](b1-books/example/layout.json) | 桌面、木架和三本图案书 | 书用 `models[].bind` 绑定动态体，竖立书脊为零姿态。书架用底板、侧板和背板承托。横放书模见修订对照。 |
| [B2 布局](b2-crayons/example/layout.json) | `crayon-a`、`crayon-b`、六支组合几何笔和桌面 | 八支笔各绑定独立刚体。盒底和四壁是同一固定体的五个分件，彩色标记只用来提示。 |
| [B3 布局](b3-tower/example/layout.json) | 三色 `block-*` 和桌面 | 三个动态箱体独立受力。后沿小塔和箭头仅提示目标，任意颜色均能作为底块。 |
| [C1 布局](c1-pumps/example/layout.json) `placements[0..1]` | `nvidia-simready/cleaning-soapdispenser-d01@1`、`nvidia-simready/cleaning-soapdispenser-e01@1` | 分别绑定 `tall`、`short`。两者的原始部件名都是 `pump`，压入行程约为 11 mm 和 4 mm。 |
| [C2 布局](c2-kettle/example/layout.json) `placements[0]` | `nvidia-simready/kitchenware-kettle-x01@1` | 固定机身 `kettle` 上的 `lid` 和 `power` 分别开合与切换。[红灯脚本](c2-kettle/app/lamp.ts)只接收通电结果。 |
| [C3 布局](c3-radio/example/layout.json) `placements[1]` | `nvidia-simready/appliance-radio-old-a01@1` | `radio` 绑定 12 个部件，`placements[0]` 的桌面仅作布景。带子、音轨和收听进度见[应用说明](c3-radio/app/README.md)。 |
| [D1 布局](d1-radio/example/layout.json) `placements[0]` | 同一台 `appliance-radio-old-a01@1` | 只绑定 `switch2`、`knob6`、`knob2`、`antenna`。可以从 `byPart` 反查这四个原件在 C3 和 D1 的不同手势上下文 |
| [D2 布局](d2-toaster/example/layout.json) `placements[0]` | `nvidia-simready/appliance-toaster-a01@1` | `dial`、`lever`、`cancel` 是可驱动部件。面包和托架随动不列为原生操作 |
| [D3 布局](d3-harbor/example/layout.json) `models` | 原生辊台与橙箱用组合几何，不占用目录模型 | 按 `bind` 查到 `cargo` 和 `bed`。应用中的[起重机和箱体](d-series/port/rig.ts)、[车辆](d-series/port/lorry.ts)使用独立绘制的几何 |
| [E1 布局](e1-lights/example/layout.json) `placements` | `nvidia-simready/fixture-switch-old-a01@1` | 八个实例分别绑定 `rocker`。用机身 ID 区分同名控件 |
| [E2 布局](e2-garden/example/layout.json) `placements` | `cozy-home/spray-bottle@1`、`cozy-alchemy/herb-garden-pot@1`、`cozy-animals/cute-bee@1` | 瓶身可横拖，扳机可按。蜂的位移用 `wander`，翅膀由应用绘制 |
| [E3 布局](e3-air-hockey/example/layout.json) `models` | 程序球台、击槌、球饼和限高梁 | 按 `bind` 对照物理尺寸。三局试玩添加可碰撞的侧挡 |
| [F1 布局](f1-dispatch/example/layout.json) `placements[0..8]` | `cozy-vehicles` 和 `cozy-cars` 的九种车 | 按 `bind` 查 A 至 I。横车模型绕 Y 转 90°，碰撞盒按世界轴填写。消防车模型比三格占位短，试玩另画底座 |
| [F2 布局](f2-beads/example/layout.json) `models` | 几何彩珠、托片、管壁和样条，`placements` 为空 | 查 `left1` 对照承重托片。样条只给玩家看，层序取实际珠心 |
| [F3 布局](f3-pizza/example/layout.json) `placements[0..6]` | `cozy-home/thermostat@1`、E1 的摇臂开关、`cozy-home/oven@1` 与 `cozy-kitchen-food/pizza@1` | 四个 `dial` 用机身 ID 区分。炉门绑定 `door`。披萨固定在烤架上，无可拖动部件 |

目录模型用 `extent` 指定等比缩放后的最长边，若有 `stretch` 再按各轴比例缩放，`yaw` 绕 Y 轴旋转。已绑定时，`position` 相对刚体中心，未绑定时按世界坐标。替换外观后重查 `pivot`、可拾取面、接地和活动范围。运行 `compose` 后用 `cover` 的原图与碰撞叠图对照。修改源布局，派生的 `art.json` 由工具重建。

## 从动作找到可用部件

1. **按操作筛选。** 在同版作者包执行下列命令。`--action` 会检查同一个部件的动作和可驱动状态。只按“收音机”搜索还会看到其他部件，不能据此推断旋钮也能按压。

   ```sh
   node tools/level.mjs assets 泵头 --action press@1
   node tools/level.mjs assets 壶盖 --action hinge@1
   node tools/level.mjs assets 开关 --action toggle@1
   node tools/level.mjs assets "收音机 旋钮" --action rotate@1
   node tools/level.mjs assets 收音机 --action slide@1
   node tools/level.mjs author parts nvidia-simready/appliance-radio-old-a01@1
   node tools/level.mjs author parts cozy-home/thermostat@1
   node tools/level.mjs author parts cozy-home/oven@1
   ```

2. **核对原件与版本。** `author parts` 返回的顶层 `installed` 列出工具包装配的控件版本。在 `parts[]` 按 `partId` 找到部件，核对 `status=verified`、`access=drive`，再取它的 `supports` 与 `installed` 的交集。关节端点按原件的米或度填写，不随布局的显示倍率放大。初值还须符合游戏开局，见[水壶初值](c2-kettle/README.md#先找两个不同的命中区)。
3. **找配置和反例。** 查 `byPart["nvidia-simready/appliance-radio-old-a01@1"]["button2"]`，按返回的 `path` 在本关规则里找到控件。用 `play-stop` 和 `trial-only` 对照，确认哪种释放事件才会完成试停。
4. **从案例反查其他模型。** 查 `byCapability["press@1"]` 得到 C1 和 C3。换模型前重新执行 `assets … --action press@1` 与 `author parts`。索引只覆盖已绑定部件，完整候选以作者包为准。替换后重算特写、命中点、正解和差一步用例。来源和许可见 `byAsset`，复用 NVIDIA SimReady 模型时按作者包的 `licenses/ASSETS.md` 保留署名。

以 C3 的红圈键为例，沿 `button2 → rec → press@1` 核对下面四处。

| 读取位置 | 本例的值与用途 |
|---|---|
| [布局](c3-radio/example/layout.json)的 `placements[].bind`、`partBindings.rec` | 机身是 `radio`。局部角色 `rec` 绑定模型原始部件 `button2` |
| 同一项的 `partRequirements.rec` 和[控件](c3-radio/example/level.json)的 `type` | 布局要求 `press@1`，关卡为这个角色选择 `press` |
| [正解](c3-radio/verification/solution.json)的 `target`、`part` | 回放用机身 `radio` 和角色 `rec` 取点。若只改控件 ID，角色仍可保留 |
| `pressGroups`、`links[].on.control`、`controlEvents[].control` | 引用控件 ID `rec`。本关让 ID 和角色同名，改控件 ID 时还要查信号、组内引用和应用命令 |

模型记录说明哪些键能按。双左箭头用作倒带、双右箭头用作快进，是[本关对走带方向的约定](c3-radio/README.md#从实物定位到关节)。原生按钮只产生机械事件，带位由应用管理。

## 同样是拖动，怎样选摆放机制

- **上架成排**　看 B1。偏心推使书转向。长提后由 `row.assist` 尝试扶正，架内位置与整组排列分别判定。
- **自由收纳**　看 B2。用 `pushLift` 竖提，`snap` 可辅助平放。用 `free-swap` 检查错色入盒也有效，再用 `take-back` 检查取出后进度回退。
- **真实堆叠**　看 B3。同为 `pushLift`，短移可以推，长按可提。移除指定落点，依靠实际接触承重。手持顶块、塔身仍在摇晃都不能通过。
- **限制深度后竖提**　看 D3。箱体沿 X 移动、沿 Y 升降，Z 轴平移锁住。提起可以越过台沿，松手后仍有横向余速，须给制动和重新抓取留出空间。

## 转镜和验证的边界

十八关的 `camera` 都是 `perspective`。`natural@1` 和 `mild@1` 是 `framing.profile` 的取景选项，`art@1` 是美术配置标识。改变活动范围后同时核对 `framing.min/max`、`orbit.center` 和各视图的中心与角度。竖提时还要看最高位置是否出屏。C 系列用命名特写靠近小部件，切镜后按当前表面重新取点。D 至 F 系列原生配置用 `orbit.pan` 平移，D1、D2、E2 通过 `views[].focus.part` 在选择特写时重新定位部件，F1 通过 `focus.object` 重新定位整车。移动物体后再点同一特写可验证聚焦点发生改变。D3 试玩的[港口镜头](d-series/port/view.ts)根据实景取景，单独处理投影、吊机遮挡和换车。

A 系列的 `reacquire-after-view` 依次点击近看、斜看，操作目标，再点俯看和重置。B 系列可对照 B1 的 `swap-and-shift`、B2 的 `free-swap` 和 B3 的 `other-order`。对照末帧检查游戏状态。要检查构图恢复，应比较固定地标。要检查自由转镜和缩放，另从空白处拖动，用滚轮或双指缩放后再点选。

读 `acceptance.json` 时，先看 `steps` 要把局面变成什么样，再看 `expected.raw` 有没有证据表明操作命中了目标。它只核对末帧。`expected.settlements` 统计整局结算次数，例如 A2 的 `restore-right` 和 B3 的 `rebuild` 都要求 1 次。A2 的 `still-holding` 要求 0 次，同时检查灯态、车心 X 和抓持状态，能排除根本没拖动车的情况。`expected.tolerance` 是数值断言的误差，和玩法中 `at.tolerance` 的到站距离分开设置。具体复现步骤见[总指南](README.md)。
