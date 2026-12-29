# C2 合盖再通电 · 茶歇时刻

**玩家目标**　抓住壶盖外缘，沿弧线合盖并松手。等“盖已合严”显示“是”，点击手柄顶部的黑色开关。松手后连续通电 0.6 秒完成。

| 从哪里试玩 | 工坊提供 | 关卡应用另做 |
|---|---|---|
| 作者包复建的 `c2-kettle@1` | 透视转镜、三个特写、铰链、点按开关、双向互锁、状态文字、持续判定和结算 | 单独导出的 `game.html` 不带应用层脚本，壶底红窗保持原件外观 |
| [C 系列应用入口](../c-series/play.mjs) | 读取同修订规则和布局，复用已绑定的机械控件与信号 | [红窗显示](app/lamp.ts) 根据 `powerOn` 处理壶身上的局部材质，通电亮起，断电熄灭 |

要看底灯效果，在研发工程根目录运行 `node reference-library/c-series/play.mjs`，打开启动地址的 `#c2`。只学习开合、通电和判定时，可照[总指南](../README.md)用种子 `4302` 在空白作者包中复建原生部分。这里的互锁与开关方向是关卡约定，玩法只模拟通电，不计算水温。

## 先找两个不同的命中区

从作者包根目录查询。

```sh
node tools/level.mjs author parts nvidia-simready/kitchenware-kettle-x01@1
node tools/level.mjs author inspect hinge@1 toggle@1 link@1 state@1 hold@1 indicator@1
```

在 [布局](example/layout.json) 的同一项 `placements` 中用 `bind: "kettle"` 指向固定机身。`partBindings` 把两个角色分别指向 `lid`、`power`。`partRequirements` 核对各自支持的动作。[关卡](example/level.json) 的 `objects[0].controls` 才给它们分配操作方式和初始姿态。

| 角色 | 控件 | 手势与约定 |
|---|---|---|
| `lid` | `hinge@1` | 初始 −70° 打开，0° 闭合。`gesture: "arcDrag"` 和 `strict: true` 要求沿真实枢轴转动。 |
| `power` | `toggle@1` | −21° 为关，0° 为开。有效点按松手时才切换，`on` 对应最大值。 |

**先检查空等会不会过关。** `author parts` 里两件原件的 `joint.initial` 和 `endpoints.rest` 都是 0°。照抄为关卡初值会使盖子已合严、开关已通电，空等 36 步就能通过。本关从 −70°、−21° 开始，要求玩家依次合盖和通电。换模型时先选可操作且未达标的开局，再跑 `idle`。

选择“壶盖侧面”，让视线尽量沿铰链轴看，从远离转轴的可见盖缘起手，沿壶口方向划弧。视射线接近垂直于铰链轴、起点靠近投影轴心或轨迹穿过轴心时，转动方向可能无法确定。此时换角度或从外缘重新起手。`strict` 不会改用横拖。开关较小，点“手柄开关”放大再操作。“底座”用于看红窗，红窗本身不接收通电命令。

排查拖不动时，按[连续帧指南](../README.md#怎样从验收用例查到连续帧)查帧文件的顶层 `input`。先找 `controlId=lid`、`partGesture=arcDrag`，检查 `degraded`、`fallback` 和出现时的 `dragIssue`。再按时序对照 `frames[].controls.kettle.lid` 的 `q`、`committed` 和 `active`，区分手势退化、尚未松手和已提交。

`snap: 0.1` 是铰链行程的端点阈值。70° 行程两端各有 7° 吸合区。合盖时在 −7° 松手会吸到 0°，在 −7.1° 松手会保持半合。靠近开盖端松手也会吸到 −70°。这项配置只调整关节，和拖放整物的 `snap@1` 分开。

## 互锁取决于哪一个状态

从[关卡信号](example/level.json) 的 `signals` 看条件，再追踪 `links` 的来源和目标。表中的控件属性在配置中分写为 `object`、`control` 与 `property`。

| 读数 | 派生信号和用途 |
|---|---|
| 壶盖的 `committed`、`active` | `lidAngle` 用度表示，落在 [0, 0] 时 `closed` 为真。`lidFree` 由 `lidActive` 取反，二者合取为 `ready`。它既控制电源的 `enable`，又驱动“盖已合严”文字。 |
| 开关的 `on` | `powerOn` 驱动“已通电”文字，取反得到 `powerOff`，用于壶盖的 `enable`。电源开启时无法开盖，关闭后解锁。 |
| 开关的 `active` | `powerActive` 只参与最终稳定判定。按下开关时中断计时，即使取消也须重新保持。 |

拖到闭合位置时，实时 `q` 已经是 0°，`committed` 可能仍为 −70°。松手提交并解除操作后才可启动。合严后又抓起壶盖时，`committed` 仍是 0°，此时 `lidFree` 已为假，许可立即撤销。两个反方向的操作都要考虑。

输入许可由 `link@1` 的 `enable` 实现。停用不会替玩家改变已提交的档位。开盖许可只依赖开关已提交的 `on`，防止两边互相引用正在操作的预览状态。`hold@1` 包住 `all@1`，三个 `state@1` 分别要求 `ready`、`powerOn` 为真且 `powerActive` 为假。60 Hz 下需连续满足 36 个逻辑步，期间断电则从头开始。

## 怎样验证

[正解](verification/solution.json) 先点“壶盖侧面”，在 `kettle` 的 `lid` 角色上起手。后续 `move.world` 沿当前壶盖的运动轨迹取样，并越过闭合端一点，控件仍受机械限位。松手后用“手柄开关”重新找 `power`。换模型、缩放、位移或旋转机身后都要重算世界坐标。旧的屏幕点不能替代重新拾取。

| [原生用例](verification/acceptance.json) | 关键差别 |
|---|---|
| `idle`、`partly-closed` | 初始或只合到约 −40° 时，电源禁用。 |
| `preview-at-end`、`closed-only` | 到达 0° 但仍按住时没有许可。合严后松手只开放电源，不能自动通电。 |
| `switch-held`、`switch-outside` | 两例都从断电开始。按住开关、移出松手都不会令它通电。 |
| `switch-off`、`switch-on` | 连续两次有效点按使电源复归关闭，壶盖可再开。通电后不再干预，锁盖并在连续保持后仅成功一次。 |

**补充反例 · 已通电再取消**　[应用验收设计](../c-series/TESTING.md)中的“开关取消都不亮”适用于起初断电的情形。取消会保留此前的开关状态。另从通电开始复核下面的操作，这条路径超出了上表的原生用例。

| 操作 | 工坊应给出的结果 | 应用中的红窗 |
|---|---|---|
| 通电 12 步时再次按住开关，持续 48 步 | `powerOn=true`、`powerActive=true`，保持进度清零，不能结算 | 仍亮 |
| 滑出开关再松手 | `powerOn=true`、`powerActive=false`，从头计时 | 仍亮 |
| 不再操作 | 自松手后连续满足条件 35 步时不通过，第 36 步通过一次 | 仍亮 |

**应用追加验收**　按[应用检查清单](../c-series/TESTING.md)实际看灯窗。合盖后灯仍灭，通电亮，及时断电或重新开始后恢复暗红。确认壶身、手柄和其他实例没有一起变亮。原生 `indicator@1` 的 `lamp` 面向已绑定控件，给 `power` 配灯会影响手柄拨片，无法定位壶底红窗。应用单独查找本修订的 `m_trans__plastic__kettle_x01` 材质，改变发光强度并控制附近的点光源。判断通关依赖原生信号，不能反读画面颜色。

**迁移练习**　把壶盖换成设备舱门。先核对资产允许的动作、门的开合端点和手势，再复用“门已合严且已松手才允许启动，运行时锁门”的两条联动。若设备有独立指示灯，另核对应用的材质绑定，保留半合、取消和运行中断的反例。

**改参数时同步检查。**

- 延长 `winCondition.seconds` 后，核对[正解](verification/solution.json)最后的 1250 毫秒等待、[验收用例](verification/acceptance.json)中 `switch-on` 的 1400 毫秒观察窗口和相关反例的时间，给稳定判定留足时间。应用还要核对 [app.ts](../c-series/app.ts) 的 `drawC12` 进度换算和提示、[ui.ts](../c-series/ui.ts) 的说明。
- 更换铰链时按新部件核对 `min`、`max`、`initial` 和 `snap`。若闭合端改变，将 `closed` 信号的 `range` 同步改为新闭合角的单点区间，重新取样开合轨迹。应用还要核对 `drawC12` 对“已打开”的判断和 [keyboard.ts](../c-series/keyboard.ts) 的滑条范围、步长与初值。
