# F3 脆底披萨 · 两只手调盘怎样带动两块表

开局上火 20，底火 20。上火已经对了，试着把总火力从 40 调到 80。两表一起升到 40。要把新增的火力都给饼底，还得把上火占比从 50% 调到 25%。再看小表，上火回到 20，底火升到 60。松开两只大盘，等开关亮起，拨到上色档。

**相对 A–E 的新用法**　[C3](../c3-radio/README.md) 和 [D2](../d2-toaster/README.md) 展示过非等距 `stops`，[D1](../d1-radio/README.md) 已经用过双表和松手稳定窗口。F3 首次从等距 `rotate.steps` 读取 `input.index`，用两条 `op: "drive"` 带动两只 `driver: "link"` 的只读旋钮，并在同一个手调盘上分别计数 `changed` 和 `released`。看 [preview-drive](verification/acceptance.json) 就能发现，从动表的提交值已经到位时，玩家可能还握着手调盘。

本关还用两个互斥的稳定窗口筛选同一摇臂的 `changed`，分别确认烤底、上色。[索引](../case-index.json)将以上写法和下文的跨机身松手 `stable.released.multiObject`、门角下限 `state.gte.deg` 合计列为 10 种首次用法。这两个标签只供查例，写关卡时使用下文的实际字段。

| 层次 | 复现范围 |
|---|---|
| 工坊原生 `f3-pizza@1`，种子 `5603` | [规则](example/level.json)、[布局](example/layout.json)、[正解](verification/solution.json)、[验收](verification/acceptance.json) 四份文件。按[空白作者包复现步骤](../README.md#在空白作者包中复现原例)即可调火、换档、停火、开门和结算 |
| 试玩应用 | [面板](../f-series/panel.ts)增加目标刻线、稳定时间、加减一档、确认按钮和炉门镜头切换。[外观](../f-series/art/pizza.ts)增加铭牌、随实际转角移动的表针、炉管发光、披萨上色及通关后托盘滑出。加减键经 `controls.down → drag → up`，确认键经 `down → up`，资格和胜负仍由工坊计算 |

火力是游戏内的分配数值。炉管根据 `topHeat` 和 `bottomHeat` 发光，披萨色泽跟随 `crust` 和 `off`。没有热传导模拟或可抓取的托盘。

## 同一个部件怎样分成输入和输出

在同版作者包根目录核对部件、动作与关卡引用。检查可驱动部件的 `status=verified`、`access=drive`、动作、轴向和端点，再对照布局里的 `bind`、`partBindings` 和 `partRequirements`。末行假设参考库与作者包并列放置。

```sh
node tools/level.mjs author parts cozy-home/thermostat@1
node tools/level.mjs author parts nvidia-simready/fixture-switch-old-a01@1
node tools/level.mjs author parts cozy-home/oven@1
node tools/level.mjs author inspect rotate@1 toggle@1 hinge@1 link@1 indicator@1
node tools/level.mjs author refs ../reference-library/f3-pizza/example/level.json
```

| 机身与角色 | 装配和操控 |
|---|---|
| `power.dial`、`share.dial` | 两台 `cozy-home/thermostat@1`，`extent=0.25`。选“总火力”或“上火占比”近看，沿盘面外圈画弧。正面顺时针增大读数。使用 `strict` 和 `arcDrag` |
| `top.dial`、`bottom.dial` | 同型号缩至 `extent=0.148`，上、下各一块表。保留模型绑定和 `rotate@1`，每块表只接一个 `drive` 源，屏蔽手调。精确数值由原生 `indicator` 显示 |
| `switch.rocker` | `nvidia-simready/fixture-switch-old-a01@1` 绕竖轴转 −90° 朝前，`toggle@1` 从 −15° 拨至 0° 再拨回。保留 NVIDIA SimReady 的 CC BY 4.0 署名 |
| `oven.door`、`pizza` | `cozy-home/oven@1` 的炉门绕 +X 轴转 0–90°，门玻璃随动。机身旋钮、下方抽屉均未绑定。六块固定碰撞体围出炉腔和烤架，架面约在 `y=0.4123`，托住固定摆放的 `cozy-kitchen-food/pizza@1`。炉门转动只驱动部件外观 |

例如回放的 `target: "power", part: "dial"` 先选机身再找布局角色。信号的 `object: "power", control: "dial"` 指向该机身下的控件 ID。四个角色同名，换机身就会读到另一只盘。

**先查部件资格，再选驱动方式。** 目录的 `access=drive` 表示该部件可以由工坊驱动。手调盘和从动表都用这个部件。对比[规则](example/level.json)中的 `/objects/0/controls/0` 和 `/objects/2/controls/0`。前者接受手势，后者在该实例上设 `driver="link"`，不配置手调手势。再沿 `/links/0` 找到上火表的唯一驱动源 `topDrive`，单位为 `"1"`，范围 0–1。底火表沿 `/links/1` 找 `bottomDrive`。`drive` 会更新从动表的 `q` 和 `committed`，不会产生手动 `activate`、`changed` 或 `released` 事件。需要记录玩家行为时，监听手调盘。

**回放首次用法**　[正解](verification/solution.json)的 `steps[11]` 和 `steps[23]` 显式使用 `click.anchor="center"`，两次都要在刚切换的开关视图重新定位 `switch.rocker`。A–E 已有的 `down.anchor="center"` 用于按下后继续拖动。两种取点选项都属于作者回放，不能写进关卡控件。应用画出的表针只跟随原生角度，不接管手势。

**怎样写弧拖回放**　先切近景，再用 `anchor: "center"` 按下标定点。手调盘的标定点在外圈，绕 +Z 轴转动。总火力盘的世界轴心为 `(0.474, 0.36, 0.25125)`。外圈抓点在角度 `q` 时的世界位置约为 `(0.474 + 0.04625 cos q, 0.36 + 0.04625 sin q, 0.2832609)`。计算三角函数时把度数换成弧度。正解从 38.8° 经 17.2° 拖到 −4.4°，逐点写入 `move.world`，最后在同一终点松手。炉门则从 `(0, 0.743, 0.3404)` 附近的把手，绕 `(0, 0.208, 0.2965)` 的 +X 轴转动。改布局后重新换算世界位置，勿抄屏幕像素。

## 从机械档位算两路火力

手调盘取标定展示范围内的 −26° 到 82°，28° 对应中位。`steps` 是间隔数，含两端共 `steps + 1` 档。`reverse` 反转显示值，`index` 仍随机械角度递增，所以两条 `map` 都要从 1 映到 0。

| 手调盘 | 从最小角到最大角的档序 | 对应读数 |
|---|---|---|
| 总火力，`steps=5` | 0、1、2、3、4、5 | 100、80、60、40、20、0 |
| 上火占比，`steps=4` | 0、1、2、3、4 | 100%、75%、50%、25%、0% |

1. `powerIndex` 映出 `P = 1 − powerIndex / 5`。`shareIndex` 映出 `R = 1 − shareIndex / 4`。两者单位均为 `1`。`activePower` 用 `select(live, powerRatio, zero)` 选通火力，停火时归零。
2. `remaining` 用 `difference(one, shareRatio)` 算绝对差。这里 `0 ≤ R ≤ 1`，结果才等于 `1 − R`。通电时，两条 `product` 分别得到 `P × R` 和 `P × (1 − R)`。映到 0–100 后两表之和应等于总火力。
3. 同一对比例另经 `topDrive` 和 `bottomDrive` 反向映到 1–0，再送入两只表的机械行程。`drive` 接收归一化位置。以上火 20 为例，位置 0.8 对应 `q = −26 + 108 × 0.8 = 60.4°`。直接把数值 20 送入行程会失去这层映射。

| 状态 | 两盘档序 | 总火力与上火占比 | 上火与底火 | 后续动作 |
|---|---|---|---|---|
| 开局 | 3、2 | 40、50% | 20、20 | 调低分给上火的比例，提高总量 |
| 烤底 | 1、3 | 80、25% | 20、60 | 稳定后拨一次，写入 `crust` |
| 上色 | 2、1 | 60、75% | 45、15 | 稳定后拨回，写入 `off` |
| 停火 | 2、1 | 保留最后设定 | 0、0 | 两大盘锁定，拉门出炉 |

## 让预览、松手和确认各司其职

- **预览**　拖动手调盘时 `index` 实时变化，两个从动盘的 `q` 和 `committed` 同步更新。此时手调盘自己的 `committed` 仍可停在旧档。要观察真正的提交，追踪输入源。
- **松手**　`power.dial` 释放在新档时，`changed` 和 `released` 各加一。原档松手或扫过几档又折回，只有 `released` 加一。两个计数器只记录总火力盘，不参与判胜。
- **稳定**　每段检查当前阶段、门角 0–2° 和两表各自的目标 ±2。`crustReady`、`finishReady` 分别要求连续 0.6 秒，即 36 个固定步。中途再抓或离开范围就重新计时。
- **确认**　两段就绪信号取 `or` 得 `canConfirm`，同时驱动开关灯和开关的 `enable`。在同一段就绪期间按下并在开关上松开，拨杆的 `changed` 分别经 `when: "crustReady"`、`when: "finishReady"` 写入 `crust`、`off`。第 35 步提前按下，等到亮灯才松手不会补记。移出开关再松手或取消后，须重新按下确认。停火后 `off` 解锁炉门。
- **出炉**　从上方门把向右下方画弧，拉到至少 80° 再松手。`hold` 内同时检查 `crust`、`off`、`doorAngle ≥ 80°` 和 `doorActive == false`，连续 0.25 秒即 15 步。若第 14 步又抓住门，旧的 `committed` 可能仍为 90°。把 `active` 放在持续条件内，才能从重新松手开始计时。

**互锁从哪儿读**　`links[4..7]` 的 `enable` 控制实际操作权限。初始 `off=false`，`live=not(off)` 为真，两只手调盘可操作，炉门锁住。第二次合格确认后 `off=true`，炉门解锁，两盘禁用。确认开关另看 `canConfirm`。只在应用层改变按钮颜色无法阻止玩家直接拖模型，复用时要分别验证控件的启用状态和指示灯。

| 从目标找到配置 | 与旧案例对照 | 怎样验证 |
|---|---|---|
| **跨机身松手**　`/signals/29/released` 和 `/signals/33/released` 各列 `power.dial`、`share.dial`、`oven.door`。把 `switch.rocker` 留在名单外，避免一按就丢失确认资格 | [D1](../d1-radio/example/level.json) 的 `/signals/17/released` 有四个控件，`object` 都是 `radio`。按同一名单里互不相同的 `object` 计数，F3 有三个 | 比较 `preview-drive` 和 `first-ready`。两表都达标时，占比盘仍被抓住就不能进入就绪状态 |
| **门角下限**　`/signals/21` 从 `oven.door` 读 `committed`，单位 `deg`。`/winCondition/child/children/3` 写 `{"type":"state","source":"doorAngle","op":">=","value":80,"unit":"deg"}`。`/signals/22` 读 `active`，同级 `children[2]` 要求它为假 | 本关前两段先用 `between` 将门角转为闭合状态。[D3](../d3-harbor/example/level.json) 的 `angle` 检查整个刚体的朝向 | 比较 `ajar` 和 `door-held`。再用固定步检查确认停火后放开在 79.9° 不累计，放开在 80° 才开始累计 |

## 用反例检查改编

查 [验收文件](verification/acceptance.json) 的 `expected.raw`，再按[总指南](../README.md)查看同一输入帧的 `controls`、`controlEvents`、`writes` 和 `signals`。

| 用例 | 应观察到什么 |
|---|---|
| `no-change`、`turn-back` | 两种手势最终都停在原档，计数为 0 次换档、1 次松手 |
| `preview-drive`、`first-ready` | 同为 20 和 60，前者还握着占比盘，后者已松手稳定。只有后者能拨开关 |
| `leave-ready`、`second-first` | 亮灯后改错会熄灯。开局直接调出第二段数值再点开关也不能跳步 |
| `driven-readonly`、`locked-door` | 点小表无法改火力。停火前在把手位置按住，门仍禁用，`doorActive` 为假，角度保持 0° |
| `power-only`、`finish-ready` | 换段后只改总量得到 15 和 45。再改占比才允许停火，确认之前门仍锁住 |
| `door-held`、`ajar` | 门拉到 90° 仍按住，或只开到约 72° 就松手，均不结算 |
| `swap-knobs`、[正解](verification/solution.json) | 两盘调节先后可交换，两个阶段顺序固定，末次拉门松手后只结算一次 |

`locked-door` 采用把手的世界坐标按下。看帧文件顶层的 `input`，命中 `oven` 的 `door`，但 `capturedId` 为空。锁定的门没有接管手势，此时追加整段 `move` 会缺少移动回执。开锁后的 `door-held` 才沿整条弧线拖到终点，检查手还没松开时的预览角和提交角。

在研发工程根目录可另运行 `node reference-library/f-series/checks/native.mjs f3`。[独立检查](../f-series/checks/native.mjs)逐步推进工坊模拟，核对第 35 与 36 步的拨杆资格、门角 80° 的边界，以及第 14 步重抓门后重新计时。它不依赖参考答案或试玩界面，空白作者包仍用本关的两个回放文件。

换配方时，先枚举 6 × 5 共 30 组档序，逐组独立计算两路火力并按目标区间筛选。本例两段各有一组解，换段必须两盘都动。若采用总火力 0，同一对零读数有五组占比，要先决定是否接受多解。随后同步更新两个阶段的 `between` 范围、任务文字、正解与反例。沿用试玩应用时同步修改面板刻线及炉管旁的合格提示。更换模型时重新核对轴心、行程、视角和回放世界点。
