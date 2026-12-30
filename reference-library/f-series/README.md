# 小小物境 · F 系列

先抽哪片托片才能露出红珠？怎样调火能让两张表同时达标？哪辆车只挪一格就能给别的车腾出位置？这三关都可以用鼠标或单指操作。

## 先试玩

在研发工程根目录按[源码试玩说明](../../README.md#从源码试玩)安装依赖，使用 Node.js 24、npm 11。

```powershell
node reference-library/f-series/play.mjs
```

打开[选关页](http://127.0.0.1:4299/)。服务只监听本机，`--port` 可换端口，`--only f2` 等参数可只装配一关。源文件改动后重启。离线单页和静态站分别用下面的命令导出，每次选择新的输出路径。

```powershell
node reference-library/f-series/play.mjs --offline .cache/f-play.html
node reference-library/f-series/play.mjs --out .cache/f-site
```

| 关卡 | 上手方法 | 遇到困难时 |
|---|---|---|
| [F2 彩珠装管](http://127.0.0.1:4299/#f2) | 从样条底端读起。点亮的金色托片或匣名，等珠子落稳再选下一颗 | 先观察两颗蓝珠各自压着哪种颜色。装错后点“整管重装” |
| [F3 脆底披萨](http://127.0.0.1:4299/#f3) | 沿下排大旋钮的外圈拧，或用加减微调。两表都到刻线后松手，稳定再拨一次开关。换段后再调一遍 | 上排小表只显示结果。停火后选“炉门”，从把手向右下方画弧，最后往下拉，开到 80° 以上再松手 |
| [F1 双车出勤](http://127.0.0.1:4299/#f1) | 沿着车身挪车，消防车对红箭头，救护车对蓝十字。两车要同时就位 | 点“看车位”俯看。一次能挪多格，也能只挪一格给旁车腾位。撤销能跨车退回 |

从场景外的空白处拖动可转镜，滚轮或双指可缩放，点平移按钮可切换操作方式。特写后用返回箭头回到上个镜头。右上角的重开会清空本关进度，结算时镜头固定并展示结果。点左上角图标回选关，声音默认关闭。

## 给 AI 作者的迁移路线

对照 A–E 的 15 份现行原例和 7 份保留修订，F1 和 F2 各首次展示 4 种原生用法，F3 首次展示 10 种，合计 18 种。另有两种首次出现的回放选项。已登记的 38 个能力 ID 保持不变。用[能力表](../CAPABILITIES.md#f-系列怎样处理互挡落料与从动仪表)看语义，用[机器索引](../case-index.json)按能力、用法、模型或部件找例子。`byUsage` 记录选列的原生用法，`byReplayUsage` 单列验证手势，`applications` 指向试玩实现。

| 原例与对照 | 工坊在四份原生文件中演示的内容 | 回放中值得复查的差异 | 只在试玩应用中出现 |
|---|---|---|---|
| [F2 教材](../f2-beads/README.md) · [A3](../a3-garden/README.md)、[B3](../b3-tower/README.md) | [规则](../f2-beads/example/level.json) · [布局](../f2-beads/example/layout.json)　固定承重体 `eliminate` 和 `input.alive`。只绕 Z 滚动。蓝、金两组各用 `any → all → at` 接受同色互换 | [正解](../f2-beads/verification/solution.json) · [反例](../f2-beads/verification/acceptance.json)　先拆上片、久置后下落、连续拆两片、六颗全到却错层 | [逐颗出料](beads.ts)和[面板](panel.ts)只开放当前可取的托片，观察实测落位再解锁，识别死路。[外观](art/beads.ts)加玻璃管与撕片动画 |
| [F3 教材](../f3-pizza/README.md) · [C2](../c2-kettle/README.md)、[D1](../d1-radio/README.md)、[D2](../d2-toaster/README.md) | [规则](../f3-pizza/example/level.json) · [布局](../f3-pizza/example/layout.json)　`rotate.steps` 和 `input.index` 分档。`op="drive"` 带动两块 `driver="link"` 表。分别订阅 `changed`、`released`。三处机身松手后，按两个稳定窗口分流同一摇臂的变化。出炉直接比较已提交门角与 80° | [正解](../f3-pizza/verification/solution.json) · [反例](../f3-pizza/verification/acceptance.json)　在预览达标时保持按住，再对照原档松手、折返和换段。显式 `click.anchor="center"` 点击拨杆属于回放 | [火力面板](panel.ts)转发单档调节、确认和切换镜头。[厨房外观](art/pizza.ts)画铭牌、热管、火候与滑出托盘。没有模拟热传导 |
| [F1 教材](../f1-dispatch/README.md) · [A2](../a2-train/README.md)、[D3](../d3-harbor/README.md) | [规则](../f1-dispatch/example/level.json) · [布局](../f1-dispatch/example/layout.json)　仅开 Z 平移的纵车与 X 轨道交叉。整物 `focus.object` 保留观察角度。单车沿 +X 按可见车尾越线结束 | [正解](../f1-dispatch/verification/solution.json) · [反例](../f1-dispatch/verification/acceptance.json)　半格两侧、先到再退、终点抓持、`click.view="pan"` 和移车后重取特写。撤销另用实际按钮验证 | [面板](panel.ts)调用原生撤销，读取步数做最短路评价。[车库外观](art/dispatch.ts)补随车底座、阻挡提示、灯光与救护车的离场演示 |

按[空白作者包复现方法](../README.md#在空白作者包中复现原例)取同一修订的四份 JSON。以 F3 为例，先核对文件之间的对应关系。

| 文件 | 复现前核对 |
|---|---|
| `example/level.json` | 以 `id="f3-pizza"`、`revision=1`、`seed=5603` 为准 |
| `example/layout.json` | `navigation[0].id` 和 `navigation[0].revision` 对应本关与修订。按 `bind` 对照机身，再核对部件绑定和动作要求。布局没有顶层 `seed` |
| `verification/solution.json`、`verification/acceptance.json` | 两份的 `levelId` 分别匹配规则的 `id`，`revision` 和 `seed` 也都与规则一致 |

规则与布局决定单关运行内容。两份验证文件供作者工具注入输入和核对预期。[工程检查](TESTING.md)另做枚举、边界和应用交互复核。单关导出不带选关大厅、辅助按钮、额外演出、测试或证据。改编时新建副本，调整几何、阈值和回放取点，重新推导预期。

## 试玩程序和素材

[装配入口](play.mjs)核对 ID、修订、种子、模型摘要和部件绑定。[应用入口](app.ts)管理路由、提示和重开。[场景](scene.ts)按工坊的固定步运行，胜负只读原生结算。复用 D 系列的[模型装配](../d-series/models.ts)和[界面工具](../d-series/ui.ts)。三关源文件共引用 13 件不同目录模型，F2 仅用程序几何。F1 车辆与 F3 烤箱、温控器和披萨来自 Grab3D，采用 CC0。F3 的 NVIDIA SimReady 开关采用 CC BY 4.0。选关页或游戏内的“作品与素材”列出署名、来源与运行库许可。

[验证方法与边界](TESTING.md)说明怎样核对原生回放、独立测试和应用体验。
