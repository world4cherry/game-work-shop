# 从能力找到配置和验证方法

基础交互看 [A1 弹珠清场](a1-marble/README.md)、[A2 小火车选站](a2-train/README.md)、[A3 温室送蝶](a3-garden/README.md)。空间摆放看 [B1 彩书上架](b1-books/README.md)、[B2 八色蜡笔收纳](b2-crayons/README.md)、[B3 三层积木塔](b3-tower/README.md)。六关共引用 30 个注册 ID。其中 28 个由示例直接选择或通过字段启用，另有 2 个只作为依赖出现。一个注册 ID 可以有多种用法，也可能是兼容别名。

## 先查一种操作，再看整关

在同版作者包根目录运行。下例假设教材与作者包并排放置。

```sh
node tools/level.mjs author inspect drag@1 orbit@1
node tools/level.mjs author inspect click@1 wander@1
node tools/level.mjs assets cozy-parts/locomotive@1
node tools/level.mjs author refs ../reference-library/a2-train/example/level.json
node tools/level.mjs author inspect drag@1 snap@1 angle@1
node tools/level.mjs author refs ../reference-library/b2-crayons/example/level.json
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

目录模型用 `extent` 指定等比缩放后的最长边，若有 `stretch` 再按各轴比例缩放，`yaw` 绕 Y 轴旋转。已绑定时，`position` 相对刚体中心，未绑定时按世界坐标。替换外观后重查 `pivot`、可拾取面、接地和活动范围。运行 `compose` 后用 `cover` 的原图与碰撞叠图对照。修改源布局，派生的 `art.json` 由工具重建。

## 同样是拖动，怎样选摆放机制

- **上架成排**　看 B1。偏心推使书转向。长提后由 `row.assist` 尝试扶正，架内位置与整组排列分别判定。
- **自由收纳**　看 B2。用 `pushLift` 竖提，`snap` 可辅助平放。用 `free-swap` 检查错色入盒也有效，再用 `take-back` 检查取出后进度回退。
- **真实堆叠**　看 B3。同为 `pushLift`，短移可以推，长按可提。移除指定落点，依靠实际接触承重。手持顶块、塔身仍在摇晃都不能通过。

## 转镜和验证的边界

六关的 `camera` 都是 `perspective`。`natural@1` 和 `mild@1` 是 `framing.profile` 的取景选项，`art@1` 是美术配置标识。改变活动范围后同时核对 `framing.min/max`、`orbit.center` 和各视图的中心与角度。竖提时还要看最高位置是否出屏。六关未演示平移或跟踪部件。

A 系列的 `reacquire-after-view` 依次点击近看、斜看，操作目标，再点俯看和重置。B 系列可对照 B1 的 `swap-and-shift`、B2 的 `free-swap` 和 B3 的 `other-order`。对照末帧检查游戏状态。要检查构图恢复，应比较固定地标。要检查自由转镜和缩放，另从空白处拖动，用滚轮或双指缩放后再点选。

读 `acceptance.json` 时，先看 `steps` 要把局面变成什么样，再看 `expected.raw` 有没有证据表明操作命中了目标。它只核对末帧。`expected.settlements` 统计整局结算次数，例如 A2 的 `restore-right` 和 B3 的 `rebuild` 都要求 1 次。A2 的 `still-holding` 要求 0 次，同时检查灯态、车心 X 和抓持状态，能排除根本没拖动车的情况。`expected.tolerance` 是数值断言的误差，和玩法中 `at.tolerance` 的到站距离分开设置。具体复现步骤见[总指南](README.md)。
