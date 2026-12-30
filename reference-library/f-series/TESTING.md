# F 系列 · 从玩家动作核对原生判断

按[试玩指南](README.md)打开应用。用工坊空白作者包复现时，每关只取同修订的两份配置和两份验证文件。以下分开记录各层能证明的结论。工程测试只在研发仓库运行，不放进原生导出或试玩文件。

## 原生输入和预期

按[空包复现步骤](../README.md#在空白作者包中复现原例)执行 `compose`、`draft`、`layout`、`inputs`、`diagnose --review`、`cover`、`check`、`verified` 和 `export`。先确认内容 ID、修订、种子和四份文件，再看两种输入是否分别完整通过。`solve` 表示该关的 `solution.json`，其他 ID 来自下表对应的 `acceptance.json`。

| 原例与种子 | 应结算一次 | 应保持零次 | 鼠标与模拟触摸合计 |
|---|---|---|---|
| [f2-beads@1](../f2-beads/verification/acceptance.json) · 5602 | `solve`、`reacquire` | `idle`、`upper-first`、`after-rest`、`same-blue`、`two-at-once`、`one-left`、`wrong-layers` | 18 |
| [f3-pizza@1](../f3-pizza/verification/acceptance.json) · 5603 | `solve`、`swap-knobs` | `no-change`、`turn-back`、`preview-drive`、`first-ready`、`leave-ready`、`locked-door`、`second-first`、`driven-readonly`、`power-only`、`finish-ready`、`door-held`、`ajar` | 28 |
| [f1-dispatch@1](../f1-dispatch/verification/acceptance.json) · 5601 | `solve`、`refocus-and-finish` | `idle`、`blocked-a`、`blocked-f`、`before-half`、`past-half`、`rescue-only`、`rescue-backs-up`、`not-released` | 20 |

每种输入 3 条解法加 30 条验收，其中验收有 3 条替代成功路径和 27 条反例。共 66 条。`verified` 和导出复开不再累加。按[连续帧查证方法](../README.md#怎样从验收用例查到连续帧)核对过程，不能仅凭末帧推断中途发生了什么。

## 末帧能证明什么

`expected.raw` 只校验所列末帧字段，数值按该用例的 `tolerance` 比对。`expected.settlements` 单独核对结算次数。下表右栏需要额外查看连续帧、工程测试或手测。

| 用例 | 末帧断言 | 过程或边界怎样查 |
|---|---|---|
| F2 `two-at-once` | 左、中下片的 `alive` 与对应 `In` 为假，上片仍在。左中两匣未空，`allSpent=false`、`elapsed=0`。没有珠位断言 | 用连续帧对照两片消失的步号与两珠的实际轨迹。不能据末帧断定同一步撤片、哪颗先入管或最终珠序 |
| F2 `wrong-layers` | 六片耗尽，逐颗核对球心 Y。第三层白、第六层红，结算零次 | 三维距离、线速、角速和连续 18 步看固定步检查。对照 `upper-first`、`after-rest` 检查失去支撑后的下落。导杆、斜道和侧墙有四处固定件有意搭接，另查活动球体净空 |
| F3 `preview-drive`、`first-ready` | 前者占比盘 `active=true`，已提交角仍为 28°，两块表已提交到 60.4° 和 17.2°，开关禁用。后者 `crustReady` 和 `canConfirm` 为真，开关可用，`crust` 仍为假 | 对照 `no-change`、`turn-back` 的 `controlEvents` 与计数。检查 `leave-ready` 的中断和 `finish-ready` 的阶段。第 35 步提前按下不可补记，第 36 步就绪后须重新按下并在同一就绪窗口内松开 |
| F3 `driven-readonly` | 调总火力后用 `click.world` 点击小表附近。上表 `active=false`，`q` 与 `committed` 均为 38.8°，上下火各 40 | 查看命中记录。按[索引](../case-index.json)中 F3 的 `verification.manual` 另试拖动。固定步检查两块从动表都拒绝手动按下，主盘换档时事件只来自主盘 |
| F3 `locked-door`、`door-held`、`ajar` | 分别核对锁定、开门仍抓持、松手角度不足，均未结算 | 用输入帧检查锁门时命中但未捕获。固定步另测 79.9° 与 80°、第 14 步重抓、重新松手后满 15 步 |
| F1 `idle`、`blocked-a` | 两者所列末帧完全相同，A、B 回到起点且已松开，`elapsed=0` | 在 `blocked-a` 找 `hitId=A`、`gesture=drag` 和抓持中的实际 X，消除取点失败的歧义。再比较 `before-half` 与 `past-half` 的请求点及整站结果 |
| F1 `refocus-and-finish` | 双车到站，结算一次 | 查平移前后的 `orbit.center`，重选 B 时中心 Z 从 −1.2 变到 1.2。查 `presentation.history` 中 A 的可见车尾沿 +X 越过 2.8。原生只演出 A，B 的离场另跑应用 |

## 复算与应用实测

<!-- source -->

从工程根运行。需要项目已安装的 Node.js 24、npm 11 与可供 Playwright 启动的本机 Edge。离线验证时参数也可用本轮新生成的 HTML 路径。`native.mjs` 和 `browser.mjs` 都可在末尾加 `f2`、`f3` 或 `f1`，分别验证单关。

```powershell
node reference-library/f-series/checks/native.mjs
node workshop/node_modules/typescript/bin/tsc -p reference-library/f-series/tsconfig.json
node reference-library/f-series/play.mjs --check
node reference-library/d-series/checks/library.mjs
node reference-library/f-series/checks/browser.mjs http://127.0.0.1:4299/
```

<!-- /source -->

| 项目 | 独立预期 | 应用实测 |
|---|---|---|
| [F2](../f2-beads/README.md) | 90 种逐颗落稳顺序中仅左、右、左、中、右、中成功。另构造 720 种珠位排列，蓝与金各自互换，合格排列有 4 种。构造判定不证明这些排列在斜槽中都能出现 | 先选中蓝再选金，能看见左蓝挡住红珠。重装，点上片和抢点均不跳步，实际点下片能落珠。六层确认后才完成 |
| [F3](../f3-pizza/README.md) | 两段各 30 组，两表同时满足各仅 1 组。抓持不就绪，35 与 36 步的状态不同。开门比较不到 80° 和恰到 80°、14 与 15 步 | 从外圈旋转，达到读数仍按住时确认键不可用。微调及拨杆均要走真实控件。停火后从炉门把手画弧，按住不结束，松手后出炉 |
| [F1](../f1-dispatch/README.md) | 从车阵独立搜索，最短 9 步，共 18 条最短路径。逐条复查物理可达性，另测越障、两端、回退、失效、抓持和稳停 | 猛拖被挡不加步。跨车连续撤销两次回到零步。切换特写，再移最后一辆并按住，不提前结算。松手后出现双车出勤和最短路线评价 |

[固定步测试](checks/native.mjs)独立构造输入，不读取作者解法或试玩脚本。[浏览器检查](checks/browser.mjs)使用可见按钮、鼠标和触摸事件，通过公开投影把模型坐标换成屏幕点，不向关卡注入成功状态。两种输入各从新页面开始，完成后再玩一次。浏览器模拟触摸不覆盖实机性能或真人首次理解程度。

<!-- source -->

## 本轮复核记录

- F2 的多珠实验出现过先撤片的珠子后到。原生判据以物理落位为准，应用的单珠放行另验。窄屏首图缩短任务文字后全量重测。早先导出占用同名目录，保留旧文件后另验新版。
- F3 首测发现重新抓门会继承此前稳定步数，已把松手条件并入持续判断。禁用门命中后没有捕获，回放追加移动缺少回执，改为按住查锁定，并在导出页面另做完整拖动。复核炉腔与披萨的碰撞体后改用分块固定碰撞。原生桌面重开按钮的高度提示保留，未改播放器。
- F1 的平移起点最初落在有模型的空车位，出现 `E_HIT`。换车库外真正空白处后两端通过。第二轮关闭浏览器超时，保留整轮失败记录，再用相同输入重新执行完整流程。应用首屏还发现全运动学关卡有隐式 `$base`，渲染已为它保留空组，未增加可点路面或改变物理。
- 应用首次检查发现车辆尺寸是可选字段，已按本关九辆车的实际配置取值。终审还调整了车库的受阻反馈，沿被挡的那一侧找邻车。炉门角度和稳定时间向下显示，避免 79.9° 显示成已到 80°。复核时不要把已点亮的仪表当作可确认信号。
- 开发阶段 `npm test` 首轮并发时 `workbench/batch/evidence.test.ts` 有一项超过 5 秒。错开其他任务，未改超时设置，原命令全量通过，工坊 2379 项通过、6 项跳过，资源库 13 项通过。`npm run check` 和 `npm run test:integration` 通过，集成 15 项。索引检查第一次因本说明尚未写入而中止，文件就位后原命令通过。
- 教材补齐后，`npm test` 默认并发首轮在 `author-review`、`kit-boundary`、`kit-materials`、`production` 和 `batch/evidence` 五个测试文件中合计 6 项超时。保持判据和超时设置，用 `npm test -- --maxWorkers=2` 完整重跑，工坊 2379 项通过、6 项按模式跳过，资源库 13 项通过。另跑 `npm run test:observe -- --maxWorkers=2 tools/input-diagnosis.test.ts tools/observe-r10.test.ts`，两个文件的 26 项均通过，覆盖默认模式跳过的 6 项，不重复累加。
- 此次另跑集成 15 项、F 系列固定步 20 项、新导出离线应用 Edge 鼠标与模拟触摸 6 条流程，全部通过。上表 66 条原生回放对应开发阶段的作者包复现，本次未重跑作者包。
- 所有重测使用新记录。保留首次失败及重试记录，研发自检与真人试玩、正式验收分开。未做异机验收、生产登记、工坊能力变更或 AI 自主制关测试。

<!-- /source -->
