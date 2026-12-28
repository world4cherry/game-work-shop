# 三维部件的研发验收

[回归清单](../fixtures/manifest.json)登记 11 个修订，9 个可在工作台只读试玩。`foundation` 阶段的[生产套件](../../workshop/tools/suites.json)为空。基础回归验证通用机制、部件和工具，生产关卡需另行登记和双轨复核。

## 启动和复现

在仓库根目录使用 Node.js 24 和 npm 11。依赖、浏览器和候选包准备见[构建说明](../../docs/07-构建与发布规范.md)。

```powershell
npm run setup
npm run check
npm run build
npm run test:foundation
```

[运行器](run.mjs)先校验工程来源与内容隔离，再按[用例清单](cases.json)以观测模式执行 Vitest，最多两个工作进程。当前 **413 项**，Q01 至 Q07 依次为 196、73、39、27、36、35、7 项。来源和内容两项前置命令另计。清单中的路径以 `workshop/` 为基准，每个文件和完整用例名的组合只能出现一次。遗漏、多出、重复、失败、跳过、待办或空登记均不能通过。新用例在运行前独立登记。

控制台给出 `.cache/foundation/run-*`。对照 `registration.json`、`command-*.log`、`report.json` 和 `summary.json`。若前置命令已失败，先查对应日志，不能把尚未核实的用例都认定为断言失败。复测使用新目录并保留首败。

- 工程回归另执行 `npm test -- --maxWorkers=2`、`npm run test:observe -- --maxWorkers=2`、`npm run test:integration` 和 `npm run test:browser`。各模式覆盖有交集，按[验证方案](../../docs/06-测试与验证方案.md)分别清点。浏览器使用 Edge 和模拟触摸。
- [相机专项](../camera/README.md)区分几何、浏览器拾取、场景演练和计时。[双轨专项](../dual/README.md)区分工具自检、受控演练和已登记生产验证。预览生产内容、正式双轨、完整验收和根目录正式发行在空清单下应报 `E_NO_PRODUCTION`。
- 下述部件标定、真浏览器输入、作者包、性能和隔离创作均需单独安排。运行 `test:foundation` 不会自动执行这些专项。

## 冻结的独立期望

| 装置 | 输入及判据 | 证据边界 |
|---|---|---|
| Q01 | 固定 60 Hz。相交导轨只沿指定轴移动。区域清空 18 步后再进入，保持必须清零。松手后完整保持 30 步才结算。另测排列、竖直放入、偏心碰撞、运动点选和采样时效。 | 从间距、角度、目标身份、时标和固定步推导结果。分开复核物理观测、受控推进与回放工具。 |
| Q02 | 交叉核对六件标定资产的 GLB 节点、完整路径、局部轴、父链、取点与来源表。单件上限 12,000,000 字节。拒绝伪造摘要、错版本、缺证明、非等比、角色冲突和未知限位。 | 记录人工标注和源关节各自依据。位移用米，角度用度。静态几何检查不证明已装配的运行行为。 |
| Q03 | 1280×720、390×844、360×800、430×932 下核对鼠标和单指。手势从按下到释放只归属一处，跨件不换目标，取消后无残留。小于 44 CSS 像素报告风险。 | 首命中、捕获、移动、终止、下一次输入分别核对。时间戳和投影须能归属同一次手势。四屏检查另跑下方专项。 |
| Q04 | 直线键静止 +0.000455722 m、按下 −0.008315280 m。查短按、长按、取消、快速再按与 100 次循环。 | 回位误差 ≤0.000001 m，角度误差 ≤0.001°。核对激活事件、释放时刻和回弹步数。 |
| Q05 | 核对旋转、滑动、铰链的轴、行程、档位及父子关系。另用 0.5 与 2 倍缩放、父件旋转 90° 检验变换。 | 以独立局部测量核对世界变换与限位，拒绝越限、冲突及不可驱动的部件。 |
| Q06 | 1 秒需完整 60 步。第 59 步、提前按住、同一步断开又恢复、重复松手均不能提前结算。 | 逐步复算写入、资格、连续与离散输出。静音不改变胜负，检查指示器和音源回收。 |
| Q07 | 按准确版本查找联动、状态、指示和信号音频。区分带点的对象、控件和信号 ID，拒绝未知字段或错误类型。 | 7 项仅验证查询与回放工具。越权写入、复用证据及非法移交另查。独立创作须按下方流程取证。 |

## Q01 物理与回放

- [导轨](../../workshop/engine/guides.fixture.ts)上的两个 0.75 m 方块沿 X、Z 轴各走 −2 到 2 m，站距 1 m。核交叉占位、部分移出、限位、取消和撤销。单块探针与传感器首次接触时，中心距为 1 + 0.375 = 1.375 m。第 29 步后刚好接触、重叠 0.0001 m、移除、禁用或越界，都应中断保持。
- [球体与吸附夹具](../../workshop/engine/mechanisms.fixture.ts)分别测试受限球和自由滚动球。半径 0.575 m，初始 Z 为 2.23 m，速度 −1.8 m/s。受限球每步沿 Z 减少 0.03 m，第 18、19 步的中心分别为 1.69、1.66 m。两种球都以实测近端是否越过 1.1 m 核对入区时刻。
- [放置](../../workshop/engine/placement.fixture.ts)按实际宽度核三个方块的六种排列和最长连续段。10° 包含，超限拒绝。另测两个圆杆的两种放入顺序、低于入口的侧移、偏心件的局部朝上方向、越障净空和松手后的稳定时间。
- [运动目标](../../workshop/engine/motion.fixture.ts)和[独立测试](../../workshop/experiments/motion.test.ts)用种子 42、43、44 检查前 180 步的投影、转向和重置。三个目标各自的初速为 0.8、0.95、1.2 m/s，末个存活时分别为 2.4、2.1、2.7 m/s。初始只有一个时保持初速，三个变两个时也不加速。末步不能越过目标点，重复命中、遮挡、失效和过期触摸不能产生额外计数。

## Q02 来源与标定

按[构建说明](../../docs/07-构建与发布规范.md)在两个新目录装配研发候选，比较 ZIP 摘要后，将其中一份解压到干净目录。从仓根执行 `node qa/foundation/author.mjs <解压目录> <新写区>`，传入实际路径。脚本复制出发送和接收目录，两端从空列表开始。来源模型作为固定道具，用两个生成的方块核正反例，另查署名、许可、部件描述、导出和移交。

[标定工具](../../workshop/tools/part-calibration.ts)按[观测表](../../workshop/contracts/parts/observations.json)选择 5 件 Cozy 模型和 1 件收音机。[独立读取器](../parts/verify.mjs)核对这 6 件模型的 29 个部件和 24 个驱动件，每个驱动件 3 个姿态，共 72 个。命令见下方 Q04 与 Q05。当前[全库部件表](../../workshop/contracts/parts/records.ts)登记 11 件模型、37 个部件、32 个可驱动。[SimReady 专项](../parts/simready.mjs)另查扩充范围，不能把 72 个姿态当作全库覆盖。

[恒温器性能对照](bench/README.md)单独记录同机、同模型和镜头下的三轮复测。每轮拖调帧间隔 P95 ≤33.3 ms，输入至可见变化 P95 ≤100 ms。重开 20 次后核对监听和未销毁音源。该预算仅适用于相应桌面试验，硬件端到端延迟和真机手感另测。

## Q03 部件输入

在根目录构建后，从 `workshop` 执行以下命令。第一条使用当前观测版，原始输入、叠图、机身姿态和首个失败保存在自动创建的 `evidence/q03-*` 目录。按提示输入本次构建输出的受控目录和解压后的空白作者包目录。路径可含空格，输入时不加引号。每条测试完成后核对退出码和记录再继续。

```powershell
$ctBuild = (Resolve-Path -LiteralPath (Read-Host '本次受控构建目录')).Path
$authorKit = (Resolve-Path -LiteralPath (Read-Host '已核实的空白作者包目录')).Path
$runId = [guid]::NewGuid().ToString('N')
node --import tsx ../qa/foundation/q03.mjs dist-test
node --import tsx ../qa/foundation/q03-replay.mjs $ctBuild "evidence/q03-replay-$runId"
node --import tsx ../qa/foundation/part-author.mjs $authorKit "evidence/q03-author-$runId"
```

观测版须有 4 屏 × 2 类输入共 8 组、352 步、68 次终止及恢复、32 份测量和 88 张原图与叠图。独立判定器读取原 GLB 的位置、索引，计算首命中的三角形。检查每份运行的画面、投影、机身与角色、指针和逻辑帧。自动化环境中的隐藏页用生命周期事件注入，手机触控和真实系统切换另验。

回放分开检查两端的正解和近失误。实时及受控三种调度均实发输入。额外注入同机身错角色、实际遮挡、错误捕获、过期投影。通过的反例必须有实收，预期被拒的故障注入单列。候选作者包必须带 `part` 步骤完成一正一反各两端，至少一次拖调，错误绑定须在运行前拒绝。

## Q04 与 Q05 控件

在根目录执行 `node qa/foundation/kinematics.mjs <新目录>`，复算嵌套轴、非零回位、行程和 100 轮按压。再从 workshop 运行下列命令，每次使用新目录。受控目录由本次构建产生。

```powershell
$ctBuild = (Resolve-Path -LiteralPath (Read-Host '本次受控构建目录')).Path
$authorKit = (Resolve-Path -LiteralPath (Read-Host '已核实的空白作者包目录')).Path
$runId = [guid]::NewGuid().ToString('N')
$calibration = "evidence/parts-$runId"
node --import tsx tools/part-calibration.ts $calibration
node ../qa/parts/verify.mjs $calibration
node --import tsx ../qa/foundation/q04-q05.mjs dist-test
node --import tsx ../qa/foundation/q03-replay.mjs $ctBuild "evidence/controls-replay-$runId" --controls
node --import tsx ../qa/foundation/control-author.mjs $authorKit "evidence/controls-author-$runId"
```

24 个驱动件各复核三个姿态，其中 6 个无界旋钮仅以 −90°、0°、90° 作几何试算，实际关卡需配置自己的有限工作区。另有两个只读随动件、一个固定面板和两个待核准件。校验器分别读取 GLB 和每个部件的原始几何来源。观测版跑 4 屏 × 2 类输入，核对 120 次按压释放、80 张图和实际事件。V09–V10 数学试验的原始状态为 JSONL。回放扩展以实际控件重做双端正反例及三种调度，保留机身对照开关作为终止条件。在触发该开关之前观察六步完整回弹。作者 CLI 另核对按压和开关的有效提交、动作冲突和机械越限。

## Q06 信号、稳定窗口和本地反馈

在仓库根运行 `npm run build`，记录末行给出的本次受控构建目录。切换至 `workshop` 执行以下命令，使用同版 dist-test 和受控目录。构建与脚本在一轮测试中保持不变。

```powershell
$ctBuild = (Resolve-Path -LiteralPath (Read-Host '本次受控构建目录')).Path
node --import tsx ../qa/foundation/q06.mjs $ctBuild
```

命令写入新的 `workshop/evidence/q06-*`。运行器独立核算 18 组受控与 16 组实时操作，另核 98 张图、7 项故障和 6 项配置反例。三种调度分别执行有声正解、静音正解和早按反例，不能跳过故障注入。实时路径用四屏、两种输入和两种声音状态，每条路径均包含一次资格不足的释放、重新达标和有效确认。通过浏览器调试协议只读复核 Web Audio 节点，不测硬件响度。

## Q07 隔离创作复核

为每轮独立试验准备未公开的题目，事先确定预期、正反例和允许的干预。作者只接触同一版本的公开工具包和自己的工作目录。试验题面、项目、操作记录和结果保存在单独的验收目录。

1. 首位作者从空目录创建关卡，执行双端自检，导出可编辑数据和离线成品。
2. 用 `transfer create` 交接。两位接收者分别在另一份空包内运行 `transfer verify` 和 `transfer receive`，保留父版并各自创建不同修订。
3. 另行验证缺失能力的查询与拒绝路径。只提供一个 HTML 文件，让未接触作者包的人员在空目录复开。
4. 从实际命中、按下和释放时刻独立复算判定。核对正反例、双端覆盖、父版源文件、固定文件和离线交付清单，另查能力边界与复开记录。

把题面登记、干预、失败、复测与未覆盖范围分别保留。独立创作结果不计入前述单测数量。
