# 双轨验证

## 基础阶段运行什么

在仓库根目录完成 `npm run setup` 后执行 `npm run test:dual`。工具自测覆盖[登记与封存](rt-registration.test.mjs)、[供电连续性](rt-power.test.mjs)、[矩阵](matrix.test.mjs)、[受控预期](ct-expect.test.mjs)、[输入约束](input-contract.test.mjs)、[受控取点](ct-input.test.mjs)、[实时触摸](rt-touch.test.mjs)和[胜负复算](rt-oracle.test.mjs)。[基础回归](../foundation/README.md)与[相机场景演练](../camera/README.md)另跑。它们均不生成生产批次结论。

[生产入口](run.mjs)先检查生产清单。当前 `current` 与 `history` 都为空，`focus` 为 `null`。`npm run qa:dual` 及各阶段、[正式时钟对照](clock-compare.mjs)均应因 `E_NO_PRODUCTION` 停止。安装依赖和新建输出目录不能代替登记。

当前判据是 [rules.v3.json](registration/rules.v3.json)，配套输入仍是 [batch.v2.json](registration/batch.v2.json) 和同名摘要。批次和判据分别编号。[rules.v2.json](registration/rules.v2.json) 只对应早期记录，按原位封存保留，不能据此重建当前结论。

### 机械交互演练

在仓根执行 `npm run test:mechanical`。默认重建播放器并新建受控构建。若已执行 `npm run build`，可用 `npm run test:mechanical -- <受控构建绝对路径>` 搭配同轮 `workshop/dist-test`。每次在 `workshop/evidence/mechanical-*` 新建结果目录。先看 `suite.json`，再查受控的 `summary.json`、实时的 `realtime.json` 和各会话的原始记录。用同一场景分别对照三件事。

1. [脚本](input-contract.mjs)在输入前确定坐标来源、手势归属和唯一偏移。当前批次每份正解的首个非等待动作须为有目标的按下或点击。只有偏移行在该点横向加 4 CSS 像素，按实收的 Float32 精度核对。普通作者回放仍可先切视角。
2. [独立几何检查](input-geometry.mjs)用关卡绑定、部件标定和本次绘制重建操作点。中心、外缘及表面分别证明可见性。对拖动核对起点、捕获、十段移动和释放。视角操作核对按钮、实收、抬起时焦点、保存姿态及后续重绘。切换后须重新采样。受控回放按物理时钟和事件屏障取证，实时回放按采样时刻、派发时限和实收时刻取证。
3. [场景](mechanical-scenes.mjs)检查按键互斥、旋钮提交角度、压杆锁定与脱扣回程。[平移场景](pan-scene.mjs)检查返回保留平移、复位恢复初始视角，单独移动镜头不能通关。压杆脱扣、归位、抬指和结算是四个事件，分别核对回程步数、稳定时间和通关前抬指。

[受控演练](mechanical-browser.mjs)在鼠标、模拟触摸下分别跑 4 个正解和 4 个反例，另跑一次外缘偏移，共 17 场。[故障对照](mechanical-faults.mjs)只改内存副本，核对拒绝原因并回读原件。[实时演练](mechanical-realtime.mjs)用独立页面跑 4 个模拟触摸正解。以上均为本机工程检查，不计入正式双轨或真机签收。

### 受控浏览器演练

先在仓根执行 `npm run build`，保留本轮公开版、观测版和末行给出的受控构建。进入 `workshop/`，使用 Edge，在提示处输入相对该目录的受控路径或绝对路径。采集成功后再运行复核，复测更换写区。

```powershell
$ctBuild = (Resolve-Path -LiteralPath (Read-Host '本次受控构建目录')).Path
$round = [guid]::NewGuid().ToString('N')
$capture = "evidence/ct-capture-$round"
node --import tsx ../qa/dual/ct-rehearsal.mjs capture $ctBuild $capture
if ($LASTEXITCODE -eq 0) {
  node --import tsx ../qa/dual/ct-rehearsal.mjs audit $capture "evidence/ct-audit-$round"
}
```

[本地演练](ct-rehearsal.mjs)使用移动目标的正解，以及无操作、仅等待和部分操作三种反例。13 行各用三种推进，共 39 个独立会话。核 18 个负例会话、21 次结算、3 个偏移会话和 12 个无实收会话。复核读回原始轨迹、PNG 及三份构建的摘要，检查 16 项受控故障和 5 项观察错配，拒绝后重验正常输入。`audit.json` 中的跨轨拒绝使用合成实时记录，不能计作实时回放。

## 变更登记

1. 先审查[生产与回归套件](../../workshop/tools/suites.json)、实际修订、解法、作者反例和内容清单。按[矩阵](matrix.mjs)独立编写[有序批次](registration/batch.v2.json)并更新[整文件字节摘要](registration/batch.v2.sha256)。`dataRef` 绑定完整内容清单。按套件顺序列出当前条目，每个条目声明 `key`、`seed`、`random`、`negative` 和 `condition`，反例 ID 须与输入同序且至少一个，每个反例结算为零。含 `wander` 要登记随机性。
2. `focus` 必须是当前条目。所有当前条目的正解第一个非等待步骤须为有目标的 `click` 或 `down`。兼容、实验和图集键按 `history`、`lab`、`gallery` 顺序核对，允许 `history` 为空。`interaction` 单独用于研发回归。重复、缺失、错版、错序、未登记或无法复算的输入均应停下查明。
3. [固定判据](registration/rules.v3.json)与[触摸环境](../../workshop/experiments/touch-environment.json)分别锁定摘要。调整环境或判据应先评审[读取器](rt-registration.mjs)和控制用例，不能在测量中换版本或根据运行结果回填。工程通道和已审通道分别核实。

### 如何计算本轮分母

令 `C` 为当前套件的路径总数，`R` 为当前、兼容、实验、图集四类常规路径之和。以下均按一次独立路径计算，不能把每步操作、截图、复核或注入故障另加到分母。

| 范围 | 从登记推导 |
|---|---|
| 当前 | 每个修订有 n 个作者反例时，鼠标和触摸各跑 n 个反例和 3 次正解，再加一次触摸横向偏移 4 CSS 像素的正解，共 2n + 7。随机正解依次用种子 42、43、44，非随机正解重复登记种子。反例与偏移用修订种子 |
| 兼容、实验、图集 | 每个修订两种输入各跑全部反例和一次正解。实验与图集双端均为 390×844，其余套件鼠标 1280×720、触摸 390×844。空兼容清单不创建该组 |
| 受控回放 CT | 仅当前套件。按键、组、模式和用例排定，每行依次跑 A、B、C，共 `3C` 个独立会话。计划和载荷由[另一份展开规则](ct-expect.mjs)校对 |
| 实时回放 RT | 常规 `R`，并发压力 1 组，独立重跑当前 `C`，串行窗口 5 组。每组跑 3 轮，每轮依次用种子 42、43、44，各跑居中和横偏 4 像素两种操作，合计 `R + C + 6 × 3 × 3 × 2`。只有压力组与常规套件并发 |
| 独立窗口复核 | [X26](../../workshop/experiments/check-x26.mjs)重新读取独立当前套件及 5 组窗口原件，核每条的修订、顺序、种子、偏移、发收、结算与唯一性。按实际脚本计算事件数，不新增运行路径 |

## 生产双轨如何启动

在已提交并完成安装的干净 `main`，按[测试方案](../../docs/06-测试与验证方案.md)分阶段执行或在仓根用 `npm run qa:dual -- all ../new-run`。输出目录须尚不存在，父目录已存在，位置在工程外或仓根的 `.cache/` 内。可用 `WORKSHOP_NPM_CACHE` 指向锁文件对应的依赖缓存。本轮需要独立检出与安装、Edge、Windows x64、PowerShell 及可读的系统事件通道。

## 如何审核

1. `prepare` 生成独立的 `src/` 检出并安装、构建、预检受控计划。对照 `logs/pin.json`、`candidate.json`、`review/seal.json` 和 `opened.json`，核两个检出的主分支、提交、源树、工具、构建、内容、批次及计划。`review/exclusion.json` 初始为空，独立检出禁止带入已有轨迹。
2. `ct` 分三轮运行五份具名逻辑测试，再做[内存故障](fault-probe.mjs)与恢复、受控执行和报告。[附加操作](extra-proof.mjs)核对 40 组操作的控制器指令与实收记录。[运动对照](motion-matrix.mjs)核 32 组离线投影和射线。[视口保护](view-guard.mjs)用双端正常与过期对照确认旧采样零派发、零实收。[时钟](ct-clock.mjs)在两套安装用相同输入做 3 种频率 × 3 种节奏 × 3 个种子，检查暂停、长帧和恢复。以上专项均另计。
3. [受控复核](ct-review.mjs)先查封存计划，取得同批实时对照后再查跨轨错用。每秒 3,000 整数单位，每步 50 单位。A 单步，B 以 1、7、13 步分块并在边界切开，C 插入 600 ms 启动等待及 75 ms 采样等待。三者规范化状态、实收顺序和结算步须一致。反例从脚本结束起覆盖完整的 `observeMs`，并至少推进到下一个物理步。空步骤和仅等待也要满足这一条件，有输入时末步必须晚于最后一次实收。无美术输入不得夹带美术文件，声明美术时须核模型文件、字节和摘要。
4. `rt` 先取[电源事件锚点](rt-power.mjs)，执行派发延迟对照和并发组。常规与压力都结束后做 3 次无输入探测，再跑独立当前。独立审核结束至少 30 秒后再做 3 次探测，接着串行跑 5 组，组间至少 15 秒。页面须可见、同一浏览器与渲染器、零输入，帧间隔严格介于 14 和 19 ms，延迟小于间隔三分之一。每个计时宿主核交流电、进程掩码 4095 和 1 ms 计时的申请及释放。末尾复核事件时间和序号，睡眠、掉电、时钟跳变或日志缺口均阻止通过。
5. [独立判据](rt-oracle.mjs)从登记的胜负条件逐步复算对象、姿态、传感器、支撑、信号、持有、命中和保持时间。首次结算不得早于首次满足，至多晚 1 步。正解只结算一次，反例不得结算。对照成对输入、成功页和适用的终局运动。传感器检查使用逐碰撞体观测，对未旋转盒体另算分离轴，接触边界保留求解器证据。
6. `review` 对照 `logs/steps.jsonl`、各步骤退出码和原始输出摘要。[实时复核](rt-review.mjs)核命令、报告、图像、轨迹和环境。[排重](history.mjs)核独立性，[故障挑战](rt-challenge.mjs)核篡改拒绝和恢复。各阶段仅执行一次，失败和阻塞保留原件。只有两轨及专项均通过才生成 [关联结果](attach.mjs) `review/linked.json`。核对 `result.json` 中的 `passed`、`linked` 与 `scope`。工程结论不授予发布批准。

[派发诊断](dispatch-profile.mjs)只供另行定位故障。在独立 Windows 回放子进程显式预加载并设 `TOUCH_CHECK=touch-dispatch`，短时提升子进程优先级，退出时恢复，记录写入 `.cache/dispatch`。已登记的计时窗口禁止加载。

## 验收编号与检查位置

| 编号 | 检查内容 | 入口或依据 | 复核要点 |
|---|---|---|---|
| AT01 | 身份与矩阵 | rt-registration、matrix、rt-seal | 固定主分支、工具版本、候选、构建、内容、分母和空排除表。拒绝缺件、错序和串版。 |
| AT02 | 控制隔离 | workshop/qa、ct-review、extra-proof | 核第零步静止、会话与序号、越界推进、重复指令、销毁和跨入口拒绝。发行包禁入控制器。 |
| AT03 | 计时精度 | workshop/player、ct-review | 核整数时间、分段进位、同刻输入及步边界。合成推进不得算作设备时钟。 |
| AT04 | 逻辑与独立期望 | 三轮逻辑、rt-fault、rt-oracle | 三轮用例身份必须相同。提前成行、占区误通过、重复消除记分分别注入，拒绝后恢复。同一物理步内两次拨动仍须按顺序检查，瞬间失效的保持条件清零，未受影响的条件保留计时。 |
| AT05 | 手势边界 | 播放器单测、ct-extra、extra-proof | 鼠标 4/5、触摸 8/9 像素，长按 499/500/501 ms，抬升 150 ms，取消和重新按下分别验。 |
| AT06 | 屏幕拾取 | motion-matrix、view-guard、相机 targets | 查移动、中心、偏移、转向和过期取样。视口变更后旧采样不得派发。区分离线与浏览器证据。 |
| AT07 | 全局流程 | ct-expect、ct-review | 按修订核正解、作者反例、持有、观察截止、首次结算、终局和重开。附加项另计。 |
| AT08 | 重演和排重 | ct-review、history | 每个登记行三次独立初始化。单步、分块和插入等待应取得一致状态与输入。禁止复用原始记录。 |
| AT09 | 生产时钟 | clock-compare、ct-clock | 两份同候选安装施加一致合成节奏、长帧、暂停及恢复，逐步对照状态。不能据此推断设备时延。 |
| AT10 | 实时路径 | realtime、rt-review | 按批次核常规套件和并发压力组。真实浏览器操作、模型、命令、回放与逐局报告须可重建。 |
| AT11 | 派发时效 | dispatch-delay、rt-controls、replay-browser 测试 | 注入延迟，区分始终过期、首次过期后恢复、临发过期和发后状态。 |
| AT12 | 统计可信度 | rt-observe、rt-touch、rt-probes | 核采样窗口、帧耗时、时标、重复步和派发截止。保留尖峰。首次偏移按 Float32 比较横向加 4、纵向不变。静止物体的零时长点击需核对登记行为、可见性、绘制中心、实收和共享时限。移动目标另核投影与派发截止，不能冒用静止采样。 |
| AT13 | 超时与销毁 | replay-deadline、replay-failure 单测 | 核输入和步骤时限、永不回包、失去绘制、隔离与首错附件。 |
| AT14 | 环境可复验 | timed.ps1、rt-power、touch-policy | 计时申请与释放、交流电、版本、探测和日志连续性。区分工程与已审通道。 |
| AT15 | 独立窗口 | check-x26、rt-review | 复核独立当前、五组窗口、串行顺序、偏移、实收、结算与轨迹唯一性。总数和事件数按批次与正解重算。 |
| AT16 | 证据检错 | rt-challenge、rt-controls、ct-review | 实时 24 类、受控 16 类故障含跨轨错用、错版、错目标、错结算和复用。恢复后重查，仍须独立窗口原件。 |
| AT17 | 工作台审批 | qa/workbench、工作台测试、交付组 desk | 换包、撤销、返修、缺件、演练混入及来源失配。空库演练和合成冲突不能用作正式记录。 |
| AT18 | 作者与发行 | qa/release、解压与实玩 | 同提交双构建、逐字节比对、解压、诊断、操作、导出及离线复开。 |
| AT19 | 综合回归 | scripts/acceptance.mjs | 核用例名称和条件跳过，分开登记合成计算、浏览器实跑、手工检查与设备。 |
| AT20 | 独立裁决与回退 | 工程评审及发布负责人 | 核当前候选和既有签发实物、凭证、首败、复验及恢复。缺少可验证回退件时单列缺口，异版负例不能代替恢复。 |
