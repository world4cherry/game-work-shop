# C1 双泵配方 · 泡泡工坊

**玩家目标**　托盘上的两只泵分别要按几次？高粉方瓶前有两个红点，矮青圆瓶前有一个青点。按住黑色泵头再松手，等它弹回才可再按。顺序自由，换视角也要认瓶型。

**教学边界**　计数、回弹、限额、反馈和判胜都使用工坊现有配置。空白作者包可复现原处按放的完整玩法。[C 系列应用](../c-series/README.md)额外支持手指沿下压方向滑过泵头后松手，计数仍读同一组信号。本关只模拟定量泵的按压次数，没有液体或容器体积计算。

## 从模型查到可操作的泵头

从作者包根目录查询。先确认部件的 `status=verified`、`access=drive`，再核对 `supports` 和 `installed` 都包含 `press@1`。

```sh
node tools/level.mjs author inspect press@1 link@1 state@1 indicator@1
node tools/level.mjs author parts nvidia-simready/cleaning-soapdispenser-d01@1
node tools/level.mjs author parts nvidia-simready/cleaning-soapdispenser-e01@1
```

[布局](example/layout.json) 的两项 `placements` 用 `bind` 绑定不同的机身。各自的 `partBindings` 把局部角色 `pump` 对应到该资产的同名部件，`partRequirements` 声明要求 `press@1`。[规则](example/level.json) 中两台机身都是固定的 `box@1`，分别在 `controls` 中配置按压。只有命中泵头才会驱动该关节。

| 机身 ID | 原件 | 静止端 / 压入端，单位 mm，约值 | 配额 |
|---|---|---|---|
| `tall` | d01 | −0.436 / −11.436 | 2 |
| `short` | e01 | −0.987 / −4.987 | 1 |

两泵的行程分别约 11 mm 和 4 mm。将模型记录的 `endpoints.rest` 原值填入 `initial`，`endpoints.pressed` 原值填入 `pressed`，本例前者也是 `max`、后者是 `min`。**关节配置使用米并保留完整精度**。布局按约 17 倍等比展示两瓶，关节参数仍按原件填写。托盘和色点为 `layout.models` 中的装饰，手势与通关都不读取它们。

## 工坊如何给一次有效按放计数

以高瓶为例，读 `signals`、`links`、`outputs` 和 `winCondition` 时按下表顺着查。

| 阶段 | 关键字段和可见结果 |
|---|---|
| 按住 | `active` 为真，`q` 到压入端。一直按住不会增加次数。 |
| 原处松手 | `link@1` 监听 `object=tall`、`control=pump` 的 `activate` 事件，向 `tallCount` 执行一次 `increment`。移出后松手或取消均不写入。 |
| 回弹 | `returnSteps=12`，60 Hz 下约 0.2 秒。`requireReturn=true` 拒绝回程中的再次按下。重按需要重新起手，另一瓶仍可独立操作。 |
| 限额与反馈 | `tallCount` 是 0 到 2 的整数。`tallAvailable` 检查是否落在含端点的 [0, 1]，用 `enable` 控制高瓶。`indicator@1` 直接显示已完成次数。 |
| 结算 | `state@1` 比较两项计数和两项实时位置，`all@1` 需要四项同时达标，随后执行 `showSuccess@1`。 |

矮瓶的 `shortCount` 上限为 1，所以 `shortAvailable` 的区间是 [0, 0]。两只泵都叫 `pump`，要连同机身一起查。跟读高瓶的一次按放时，分清三个名字。

- [正解](verification/solution.json)里 `target=tall` 指机身，`part=pump` 指该机身的局部角色。布局的 `partBindings.pump` 才给出原始部件 ID。
- `objects[].controls[].part` 指向该角色，`controls[].id` 给出控件 ID。`links[].on.control` 和帧里的 `controls.tall.pump` 都按控件 ID 读取。
- 此处三者同名。对照 [C3 红圈键](../c3-radio/README.md#从实物定位到关节)，角色和控件 ID 都是 `rec`，原始部件却叫 `button2`。

**计满和弹回可能发生在不同帧。** 计满时关闭输入，当前回程仍继续。普通泵的 `committed` 在回弹期间也可能等于静止端，不能单独用来判胜。`tallPosition` 和 `shortPosition` 分别从当前的 `q` 读数，单位 `m`。判断回位时也要分别使用各自准确的静止端。

## 试玩应用如何接住下拖

泵头压到底后，手指往往还会继续向下移动。原生按放会检查松手位置，轻触时也会复核按压前的表面。超过该范围的下拖由 [press.ts](app/press.ts) 在应用里识别。它只用于 C1 的鼠标和触控输入，关卡 JSON 中没有下拖判定字段。

1. 必须先按中可用的真实泵头，记录这次抓到的瓶子、泵头和起点。从瓶身或空白处起手不会补触发。
2. 用关节在当前镜头中的投影判断下压方向。允许少量横向偏移。沿泵头方向越过短行程，在画布内松手仍算有效。朝侧面或向上拖离泵头、移到另一瓶、离开画布或发生系统中断都可取消。
3. 只在释放时向原控件传一次结果。计数仍须经过 `activate → increment`，后续由工坊回弹、检查配额和判胜。点按、键盘、长按均不另写计数。

对照[下拖回归](../c-series/checks/pump-gesture.mjs)，用鼠标和模拟触控在全景、双泵近看和单瓶特写分别检查两只泵。更换模型时要重查投影方向和两瓶间距，特别是侧移时会不会误算。

## 验证与复用

从[参考库入口](../README.md)按 `c1-pumps@1`、种子 `4301` 复建。用 `author refs` 检查实际引用和信号计划。[正解](verification/solution.json) 切到“双泵近看”，按高、矮、高，间隔给回程留余量。[验收用例](verification/acceptance.json) 中有以下对照。

| 用例 | 要复核的结果 |
|---|---|
| `idle`、`holding` | 空等无效。确实压到底但未松手时，计数仍为 0。 |
| `slide-out`、`long-once` | 拖出松手为 0，长按后原处松手只计 1。录制长按用同点 `click` 和持续时间，滑出则用完整的按下、移动、松手轨迹。 |
| `tall-full`、`missing-last` | 分别缺矮瓶和高瓶的最后一次，满额一侧已停用，另一侧可继续。 |
| `tall-first`、`short-first`、`switch-between` | 三种顺序都只成功一次。切换单瓶特写和重置镜头后要重新拾取当前泵头，次数保留。 |

**额外边界复核**　上表的回放没有逐步断言第 11、12 步。需要精确检验时，在固定步模拟中对高瓶完成第一次按放。推进 11 步后抢按，`activations` 应保持不变。到第 12 步重新按下，此时才应接受。最后一次 `activate` 已让两瓶计满，仍要等两泵回位才结算。真机上另看矮瓶短行程是否清楚，可切换“矮瓶泵头”近看。

## 改成高瓶三份、矮瓶两份

1. **原生关卡。** 在派生作品中把两个计数上限改成 3、2，把可操作区间改成 [0, 2]、[0, 1]。同步修改 `outputs` 的目标和范围、`winCondition` 所需次数、任务文字、`onWin` 文案和托盘色点。两项回位检查保留。换泵头才需要按新原件重查端点、面向和近景取点。
2. **正解和反例。** 重写正解和原有收满顺序的预期。用旧配方 2＋1 确认不能提前完成，再分别测试只缺高瓶一次和只缺矮瓶一次。测试满额一侧不能多写，另一侧仍能操作。
3. **独立应用。** 若还要做增强版，同步修改 [app.ts](../c-series/app.ts) 的 `c12Panel` 配额与格数、`drawC12` 的填格上限和满额提示，以及 [ui.ts](../c-series/ui.ts) 的任务与成功文案。应用读取工坊计数和结算事件，自行绘制这些界面。改原生 `outputs` 不会更新应用面板。
