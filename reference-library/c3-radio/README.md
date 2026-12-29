# C3 给电台的声音来信 · 旧物电台

**完整应用**　从指定磁带的节目预告里找到频率，切到收音机，调清目标电台的问题。换上留言带，录下回答，停带、倒带，再回听这段留言。先看[试玩入口](../c-series/README.md)和[应用层教材](app/README.md)，再按[应用验收设计](../c-series/TESTING.md)逐项检查各阶段的成功与反例。

**工坊原生练习**　同一台设备先做「录放键试机」。选“按键”近看，按红圈使录音与播放双键落下，按 STOP 验证能否一起弹起。最后让录音、播放和暂停三键都保持按下。暂停可以提前按，也可以再按一次释放。若切换了音源或拉开了仓门，回到 TAPE 并关严仓门。

两条路径共用[机械配置](example/level.json)和[外观布局](example/layout.json)，目标与验证范围不同。用标准作者包复现 `c3-radio@1` 时只取这两份文件和 [solution.json](verification/solution.json)、[acceptance.json](verification/acceptance.json)，按[总指南](../README.md)运行。不要把应用脚本或音轨放进关卡数据目录。

## 谁负责什么

| 玩家操作 | 工坊提供 | 本关应用添加 |
|---|---|---|
| 按录音、播放、暂停、停止 | `press@1` 的机械行程、保持组和事件来源 | 选择录音来源、录制、播放、暂停位置与录音保护 |
| 按倒带或快进 | 两个瞬时键各自的有效按放与回弹 | 移动当前磁带的播放位置，检查是否跳过目标片段 |
| 拉开磁带仓 | `slide@1` 只移动前门，给出行程和松手状态 | 允许换带、区分预告与留言带、把内容绑定到本局的带子 |
| 切音源、调频、调音量、抬天线 | `rotate@1` 产生档位、数值和角度。原生练习以 `signalAudio@1` 控制一条程序噪声 | 选择本地节目、混合人声与杂音、处理字幕和音量。频道是关卡内的模拟电台 |
| 判断任务完成 | `link@1`、`state@1` 和 `indicator@1` 记录并展示试停与保持状态 | 另行判断听到预告、收到问题、倒回并回听本次留言。应用不沿用“试机”作为终局条件 |

[本关音频代码](app/audio.ts)中 `station` 混合节目与杂音，`play`、`pause`、`resume` 处理本地音轨，`startRecording` 开启麦克风申请流程。只在玩家同意后收音。播放器保留当前会话中的留言，重开或离开时释放。不愿开麦或设备不可用时可以选择示例留言。标准工具包导出的试机页没有这些音轨、录音和带位管理。

## 从实物定位到关节

先在配套作者包核对部件、手势、档案和组合限制。

```sh
node tools/level.mjs author parts nvidia-simready/appliance-radio-old-a01@1
node tools/level.mjs author inspect press@1 rotate@1 slide@1 link@1 state@1 indicator@1 signalAudio@1
node tools/level.mjs author refs projects/c3-radio/data/levels/c3-radio/1/level.json
```

机身 `radio` 是固定的 `box@1`。一个模型由 `placements[].bind` 对应机身，`partBindings` 把局部角色映射到已标定部件，`partRequirements` 给出所需动作。本例故意让角色名和控件 ID 相同，回放的 `part` 引用角色，事件的 `control` 引用控件，二者都与模型的原始部件名分开。复用时先核对 `status=verified`、`access=drive` 和 `supports`。

| 角色及控件 ID | 原始部件 | 核对要点 |
|---|---|---|
| `pause`、`rec`、`rew`、`play`、`stop`、`ff` | 从左到右 `button1` 至 `button6` | 依次配 `radio-button1@1` 至 `radio-button6@1`。按各键的 `endpoints.rest` 和 `pressed` 赋值，保留精度。特写后用 `face` 再取点 |
| `source` | `switch2` | `radio-function@1` 给出非等距三档。沿轴拨动，值 0、1、2 对应 LINE IN、RADIO、TAPE。初始 2。相邻的 TAPE SELECT 控件表示带型 |
| `tuning`、`volume` | `knob6`、`knob2` | 分别按 `radio-tuning@1`、`radio-volume@1` 沿外缘绕心转动，使用 `reverse` 对齐印字。调频 76–90 MHz，音量 0–100%。频率读数看面板数值，未标定的旧机指针不参与判定 |
| `mic` | `knob1` | MIC FADER 的原关节无界。本例自行选取 −140° 到 140°，反向映射到 0–100%，应用将它用于录音输入电平 |
| `antenna` | `antenna` | `radio-antenna@1` 范围 −200° 到 0°。天线近看时从背后看横杆，离开左侧转轴沿弧向上抬，约 −90° 时竖直 |
| `door` | `door` | 沿正 Z 轴滑出约 18.67 mm。在“磁带仓”视图抓门框上沿向下拉，反向推回。透明窗片不能代替门框作为可控部件 |

本关按操作图约定双左箭头倒带、双右箭头快进。档案备注按单左三角的走带方向给出相反的建议。档案提供原始端点和按面定位，走带方向由本关赋予，改编时须同步核对提示与音频操作。

摆放选 `pivot: "center"`，目录模型长边约 0.53115 m，展示长边 `extent` 为 5.3115，比例为 10。机身中心高度约 1.31855，底面与桌面 Y = 0 对齐。关节仍用原始米制或角度，勿把显示倍率再乘进 `min`、`max` 和 `pressed`。全景只用于认识机身，窄屏可横滑视角栏，用命名特写操作。旋转件与仓门都用严格手势。点旋钮中心、抓在转轴上或拖过轴心可能退化，重新抓可见边缘再操作。

## 两个键落下，只有一次主动点击

录放组 `transport` 可以从空闲进入播放，也能从空闲或播放切到录音。录音模式的 `also: ["play"]` 让播放键一起保持。播放在先时，切到录音不会重复产生一次播放进入事件。在录音模式再按播放受限，重复按录音也会忽略。暂停属于独立的 `brake` 组，`repeat: "release"` 允许再按释放。STOP 是录放组的 `release`，它不会替玩家解除暂停。

| 按放后 | 录音保持 | 播放保持 | 暂停保持 | 试停通过 |
|---|---|---|---|---|
| 红圈 | 是 | 是 | 否 | 否 |
| 接着 STOP | 否 | 否 | 否 | 是 |
| 接着 PAUSE | 否 | 否 | 是 | 是 |
| 再按红圈 | 是 | 是 | 是 | 是 |

最初 `unchecked=true`。唯一写入者监听录音键的 `unlatched`，用 `clear` 清除待检标记。因为本例只有 STOP 能释放录音，空按 STOP、仅播放后停止都不能通过试停。若增加能释放录音的模式，先重审这条推理。事件批次按整组更新后的状态判断，不能再用“录音仍保持”作释放事件的必要条件。

保存试停历史的是 `unchecked`，`tested` 每次由它取反得到。`playing`、`recording`、`paused` 则读取三个键当前的 `latched`。试停记录可以在录放键弹起后保留。当前保持位仍受按键组约束，录音必带动播放，暂停独立。原生练习用 `state@1` 检查 `ready`，还要同时满足下列条件。

| 条件 | 值到位 | 手已松开 |
|---|---|---|
| 音源 | `tape` 要求 `mode=2` | `settled` 要求 `source.active=false` |
| 仓门 | `closed` 要求 `door.ratio` 在 [0, 0.03] | `shut` 要求 `door.active=false` |

用 `door-open` 排查仓门。门全开后松手，`shut=true` 与 `closed=false` 同时成立。即使试停已通过、三键都保持，仍不能结算。若门停在 5% 处，也超出原生试机的 3% 门限。[应用换带与走带](app/README.md#磁带怎样跟着仓门移动)另有门限。

## 调频与噪声的联系

先从 TAPE 拨到 RADIO，按住不放，再拨回原档松手。原生 `mode` 读取实时 `source.value`，经过 RADIO 时值为 1，`broadcast` 已成立，杂音条可随之变化。`settled` 限制试机判胜，不阻止噪声预览。完整应用[只按已提交的档位切换节目](app/README.md#为什么拨片经过-radio-时不能先放出杂音)，做同一个动作时会保留原音源。

要检查原生噪声，切到中间 RADIO 档并松手，打开播放器声音，转动调频旋钮靠近 87.6 MHz，抬高天线。也可以静音观察杂音条。

1. `difference` 取频率与目标之差的绝对值。从 0.1 到 1.3 MHz 线性映射到 1 至 0，越界取端点。
2. 天线偏离 −90° 的角度，从 10° 到 90° 映射到 1 至 0.35。与上一步相乘得到 `clarity`。
3. `hiss` 把清晰度反向映射。只有 RADIO 档把它送往 `noise`，其他档送 0。音量由 `gain` 控制，两项共同调节同一条合成底噪。

例如调到目标频率但天线仍平放时，杂音条为 65%。抬到 −90° 附近，杂音条降至 0%。机械版此时变安静，节目人声只在应用中播放。

## 如何复核

[正解](verification/solution.json)执行上表的四次按放，零失误时结算一次。[反例](verification/acceptance.json)均从重置后开始，逐条验证零次结算。

| 反例 | 预期差异 |
|---|---|
| `idle`、`three-without-test` | 空等不通过。红圈再暂停，三键已落下，试停仍为否，播放的主动激活次数为 0 |
| `play-stop`、`trial-only` | 两条路径最终都只剩暂停。只停播放不会通过试停，实际释放录放双键才会通过 |
| `still-pressed` | 试停后持住最后的红圈键，`active=true`，录放两键尚未提交保持 |
| `transport-only`、`mode-ignored` | 快进、倒带各激活一次且不保持。重复录音和被禁止的播放都不能新增激活，暂停两次回到弹起 |
| `tape-not-selected`、`door-open` | 即使试停通过且三键保持，源档为 0 或仓门完全打开时仍不能通关。切回 TAPE 或推回门框可恢复 |

按[连续帧指南](../README.md#怎样从验收用例查到连续帧)核对 `partInputs` 的角色与 `partId`。读 `controlEvents` 时先看 `object`、`control` 和 `kind`，再按事件类型取字段。仅收到 `released` 不能说明已经激活。

| 操作 | 应出现的事件 | 可以据此判断什么 |
|---|---|---|
| 从空闲按红圈并松手 | 仅 `rec` 主动 `activate`。同一 `sequence` 下，`play` 与 `rec` 各有一条 `latched`，两条都带 `group=transport`、`source=rec` | 播放键由录音键带动，不能另算一次播放命令 |
| 接着按 STOP | 同组两条 `unlatched` 的 `source=stop`。查 `writes`，只有录音键的释放会清除 `unchecked` | 试停通过。是否写入留言要查[应用的录音结果](app/README.md#为什么试停通过仍可能没有留言) |
| 单独按快进或倒带 | 普通 `activate` 和 `released` 没有 `sequence`、`group` 或 `source` | 只证明按键有效。原生关卡没有磁带播放位置 |

**另行操作四个部件。** 原生正解和九组验收用例操作了六个按键、音源拨杆和仓门。按[索引](../case-index.json)中 C3 的 `verification.manual` 再做两组检查。

1. 重新开始原生试机，先别完成正解，以免结算后模拟停止。打开声音，在“音源”把 FUNCTION 拨至 RADIO 并松手。在“调频”转到 87.6 MHz 附近，在“天线近看”抬杆，核对杂音条从 65% 降到 0%。放下天线或转离目标台，在“音量与麦克风”转动大旋钮。音量降到 0% 时，杂音条仍可非零，但应听不到噪声。
2. 沿同一视角左侧小旋钮 MIC FADER 的外缘拖动。原生页面会显示“旋钮”和百分比，音量与杂音条应保持不变，也不会请求麦克风。实际采集与回听需要运行独立应用。
