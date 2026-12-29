# D1 静夜寻台 · 两条表都合格再松手

老街电台在 84.5 MHz。把夜间音量调到 15%–35%，让本台强度至少 60%、邻台串扰至多 50%。保持 RADIO 档，所有控件松手 1 秒。开局为 82 MHz、音量 60%、天线直立。

**先看新用法。** [C3](../c3-radio/README.md) 已经演示同一台收录机的音源、调频、音量、天线与模拟噪声。D1 把原来需要另行实操的旋钮和天线放进[原生正解回放](verification/solution.json)，同时展示两路 `progress`、`stable.released` 指名四个控件、`clamp` 限制听感、`orbit.pan` 和部件聚焦。目标是让 AI 学会区分“此刻读数对了”和“松手后一直稳定”。

| 层次 | 可以复建的内容 |
|---|---|
| 工坊原生 `d1-radio@1`，种子 `4401` | [模型绑定](example/layout.json)、[控件与信号](example/level.json)、进度表、布尔提示、程序噪声、视角与判胜。按[总指南](../README.md#在空白作者包中复现原例)复现 |
| [试玩应用](../d-series/README.md)的 `#d1` | [面板](../d-series/radio.ts)显示角度、阈值刻线、勾选、持续时间及提示。精细滑杆和拨回 RADIO 经过工坊控件操作。声音默认关闭，读表也可通关 |

本台和串扰是设计的两条数值曲线。原生和试玩应用都只使用一条合成杂音。若要学习磁带、节目和麦克风，另读 [C3 应用](../c3-radio/app/README.md)。

## 从同一原件挑出四个部件

在同版作者包根目录运行。把 `author parts` 中的原始 ID 对照布局的 `partBindings`，再按角色查 `objects[0].controls`。每个控件均配置 `rotate@1` 及严格手势。调节时请按标定的面或外缘拾取。

```sh
node tools/level.mjs assets 收音机 --action rotate@1
node tools/level.mjs author parts nvidia-simready/appliance-radio-old-a01@1
node tools/level.mjs author inspect rotate@1 orbit@1 indicator@1 signalAudio@1 state@1
```

| 原始部件 → 角色 | 标定、手势和读数 |
|---|---|
| `switch2 → source` | `radio-function@1`，沿轴拨动三档。LINE IN、RADIO、TAPE 的 `value` 依次为 0、1、2。用 `radioOn` 判断中间档 |
| `knob6 → tuning` | `radio-tuning@1`，沿外缘画弧。原轴无界，本关选用 −135° 至 135° 的模拟行程，用 `reverse` 反向映射至 76–90 MHz。判定读 `value`，原机指针没有标定传动 |
| `knob2 → volume` | `radio-volume@1`，弧拖。原轴无界，按印字标定的有效区间为 −100.301° 至 200.3241°，反向映射至 0–100，判胜读原始百分数 |
| `antenna → antenna` | `radio-antenna@1`，弧拖。这里只使用 [−90°, 0°] 的机械行程。抬角 `angle = −q`，直立为 90° |

`orbit.pan.limit` 为 0.3 m。调频、音量、音源和天线特写通过 `views[].focus.part` 在选中时取当前部件位置。放低天线后再点「天线」，聚焦点会随之更新。它不会每帧追着活动部件跑。「近握」用固定 `center` 放大根部，方便小屏抓取。在特写间连续切换后点「返回」，只恢复进入特写前的构图，当前调台进度保留。试玩应用点「全景」会重新设定返回基准。

## 读数、听感与通关各取哪一路

1. `difference` 得到绝对频偏 `d = |frequency − 84.5|`。`map` 将 [0, 2] MHz 映射为 [1, 0] 的接收系数，范围外沿用端值。`inBand` 单独要求频偏不超过 0.25 MHz。
2. `baseStrength` 从抬角 0° 的 0.4 线性增至 90° 的 1。`product` 乘以接收系数得到 `strength`。另一条 `map` 让 `noise` 在 30° 以下为 0，再升到 90° 的 1。两条 `indicator.mode=progress` 分开显示，分别由 `strong` 和 `clear` 判定。
3. `quiet` 直接比较音量。`volumeRatio → capped → gain` 则把 0–100 映射到 0–1，用 `clamp` 限到 0.35，再按 `radioOn` 选择输出或静音。`signalAudio` 的 `gain` 和 `noise` 控制同一条杂音。把音量调到零能静音，串扰读数保持不变，夜间音量条件也会失败。
4. `matched` 将 `radioOn`、`inBand`、`quiet`、`strong`、`clear` 合取。`ready` 用 `stable` 计 1 秒，在 `released` 逐一写 `{object, control}`。再抓任一控件都会中断，包括抓住原地不动。`state(ready == true)` 达成后只结算一次。

固定频率 84.5 MHz、音量 25%，以下结果用于校准两表。它们只说明这一刻是否满足数值条件。

| 抬角 | 本台 | 串扰 | 玩家可以怎样纠正 |
|---|---|---|---|
| 15° | 50% | 0% | 抬高天线 |
| 30° | 60% | 0% | 达到本台下限，可以松手 |
| 45° | 70% | 25% | 两边都有余量 |
| 60° | 80% | 50% | 达到串扰上限，可以松手 |
| 90° | 100% | 100% | 放低天线 |

**边界和显示精度。** 同样从一端拖到 60°，计算可能得到 `60.00000000000001`，使串扰略大于 0.5。本关在四个 `between` 的有效判定边界各留约 `1e-13` 的浮点余量，曲线和原始读数不取整。测试从两个方向靠近端点，另测极近的越界值。判断结果看布尔量，避免用四舍五入后的百分数倒推成功。

## 怎样录制弧拖和重新拾取

跟着[正解](verification/solution.json)的 `steps` 读。下标从 0 开始。`part` 使用布局中的角色，`anchor` 属于回放步骤。原生关卡在 `controls` 中选择手势，取点方法查作者包 `docs/INTERACTION.md` 和对应的部件档案。

1. 调频和音量分别在 `steps[1]`、`steps[6]` 按下，取 `anchor: "rim"`。沿旋钮外缘分段写 `move.world`，最后在末点 `up`。从圆心穿过时弧拖方向不可靠。换模型或转动机身后应重采路径。应用精调滑杆的频率步距为 0.05 MHz，原生调频旋钮保持连续映射。
2. `steps[11]` 用 `click` 和 `view: "back"` 返回，随后点天线特写。`steps[13]` 用 `anchor: "center"` 在可见杆身取点，别把取点理解成机械转轴。先向下拖得过低并松手。`steps[18]` 重选特写，`steps[19]` 按当前杆身位置重新拾取，再沿弧抬回有效区间。
3. 对照[连续帧](../README.md#怎样从验收用例查到连续帧)的 `controls.radio.antenna`、`signals` 与 `windows.ready`。在 `held-on-target` 末帧，预览 `q ≈ −45°`，已提交角度仍为 `−90°`。虽然 `matched=true`，但 `active=true`，计时为 0 步。正解全松手后达到 60 步。对比 [C2](../c2-kettle/README.md)，C2 直接用已提交位置控制互锁，D1 让双表实时反映当前角度，另外检查松手和稳定时间。

## 正解与六种差一步

| [验收 ID](verification/acceptance.json) | 为什么不会成功 |
|---|---|
| `upright-interference`、`low-reception` | 同一频点，直立时两表都满，低角度时本台只有 50%。要分别检查两项 |
| `high-volume` | 两表合格，试听增益只有 0.35，但原始音量仍是 60% |
| `nearby-frequency` | 84.125 MHz 时本台约 63.4%、串扰 45%，两表都达标，频偏仍超限 |
| `wrong-source` | 档值为 2，增益为 0。仅有合适的频点和角度无法代替 RADIO |
| `held-on-target` | `matched=true`，仍抓着天线，`ready=false`，0 次结算 |

[独立规则用例](../d-series/checks/rules.mjs)在第 59 个稳定步分别重新抓住四个控件，检查释放后需要重新累积 60 步。[浏览器用例](../d-series/checks/browser.mjs)在静音下实拖原件，[应用用例](../d-series/checks/application.mjs)检查精细操作、键盘按住和噪声通路。换作其他设备时先重新查关节范围、方向、单位和需松手的控件，再调整曲线。
