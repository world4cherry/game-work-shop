# D2 早餐订单 · 烤满时间与真正回顶

客人平时吃 3 档，今天要再深一档。转动旋钮，压过卡位后松手，等两片吐司弹起。压得太浅、烤错档、提前取消，都能在同一局重新来。

**先看新用法。** [C3](../c3-radio/README.md) 已有非等距档位和按键脱扣。这里让滑杆第一次下压后锁住，第二次深压、取消键和计时完成共用一次脱扣，再用独立的回顶事件交单。三个事件可在[规则](example/level.json)的 `links` 中对照。原生键为 `d2-toaster@1`，种子 `4402`。

| 层次 | 能复现什么 | 从哪里读 |
|---|---|---|
| 工坊原生 | 反向档表、严格弧拖和轴拖、两段锁扣、改档守卫、真实控件亮灯、计时、回顶与唯一结算 | [布局](example/layout.json)、[规则](example/level.json)、[正解](verification/solution.json)、[验收](verification/acceptance.json) |
| 关卡应用 | 两片有厚度的吐司、托架随动、烤色与回弹、色卡和精细操作、纠错提示 | [吐司绘制](app/toast.ts)、[状态取样](../d-series/scene.ts)、[操作面板](../d-series/panel.ts) |

按[总指南](../README.md#在空白作者包中复现原例)选 D2，单独导出的原生关能完成订单，画面中没有面包。看带吐司的版本，在研发工程根目录运行 `node reference-library/d-series/play.mjs`，进入 `#d2`。两种入口都由 `served` 判胜。

## 从原件找到三种操作

在同版作者包根目录查原件和允许的组合。`partBindings` 左边是局部角色，右边是原件的 `partId`。三个角色与本关控件 ID 恰好同名，设备对象为 `toaster`。

```sh
node tools/level.mjs author parts nvidia-simready/appliance-toaster-a01@1
node tools/level.mjs author inspect rotate@1 slide@1 press@1 link@1 indicator@1 state@1
```

| 控件与标定档案 | 拖动和反馈 | 要核对的值 |
|---|---|---|
| `dial` · `toaster-dial@1` | `rotate`、`strict`、`arcDrag`。按外缘画弧，过中心会丢失方向 | 按 `q` 递增写入五个 `stops`，档值依次为 5、4、3、2、1。初始 −91.7846° 对应 3 档。−127.9124° 的 `index` 为 1，`value` 为 4。订单读 `value` |
| `lever` · `toaster-lever@1` | `slide`、`strict`、`axisDrag`。顶端为 `max`，行程约 59 mm。下压深度是 `1 − ratio` | `latch.catchAt=0.70`，首次松手时仍须达到 70%。锁住后浅压会回到卡位，再压至 `tripAt=0.94` 即脱扣 |
| `cancel` · `toaster-cancel@1` | `press`，按下后在有效面松手。`returnSteps=6` 设置回弹时长，`requireReturn` 禁止回弹中重按 | `cancelControl` 写控件 ID。移出后取消按压不会触发取消烘烤。它与压杆的 21 步回程分别计时 |

## 为什么在脱扣时记资格，在回顶时交单

1. **调档。** `grade → correct` 严格检查 4 档。`busy = latched 或 returning`，`idle` 取反后用 `link.enable` 限制旋钮。回程中也不能补改档。`indicator.mode=lamp` 直接给压杆和旋钮着色，对照 [C2 的独立壶底灯](../c2-kettle/README.md)。
2. **锁住。** `latched` 事件令 `cycles` 加一。`stable(busy, 3 秒)` 产生 `baked`，同时用作 `latch.completeSignal`，让所有档位都能正常脱扣。只给 4 档脱扣会把烤错档的玩家留在锁定状态。
3. **脱扣。** 只在 `on.event=unlatched` 且 `when=ready` 时写 `qualified`。这里 `ready = baked 且 correct`。`busy` 跨越脱扣与回程，保证事件取值时不因锁扣刚释放而丢失计时。提前取消后回程也可能经过满 3 秒的时点，不能再补发这次脱扣。
4. **回顶。** `returned` 令 `arrivals` 加一。另一条 `returned` 链在 `qualified` 为真时设置 `served`。`winCondition.type=state` 读取它，工坊还会检查是否仍握着控件。若将 CANCEL 一直按到自然烤完，回顶时 `served` 已为真，松开按键后才结算。若改为多份订单，需要在下一轮前另行清除上一轮资格。

### 最容易写错的一步

| 4 档时序，60 步每秒 | 脱扣当步 | 回程中 | 回顶 |
|---|---|---|---|
| 第 179 步提前取消 | `qualified=false` | 计时可达到 180 步，资格仍为假 | `arrivals` 增加，0 次结算 |
| 第 180 步自然完成 | `qualified=true` | `returning=true`，`served=false` | 21 步后 `served=true`，无抓持时结算 1 次 |
| 完成、取消、深压落在同一步 | 工坊合并同一循环的原因，优先级为 `complete`、`cancel`、`manual` | 只发生一次回程 | 不重复出餐 |

**换设备时先核对触发顺序。** `completeSignal` 只能依赖同一机身的状态。压杆锁住期间，该信号从假变真才触发脱扣。持续为真不会为下一轮补发上升沿。让 `latched` 直接触发自身脱扣会产生即时循环。本例用 `stable` 延时，回顶后 `busy=false`，下次锁住重新计时。阈值以 `initial` 所在端为起点，若换成从最小值出发的滑杆，深度应读 `ratio`。

同一批机械事件先按写入前的状态判断所有 `when`，再统一写入。若把记资格和交单都挂在 `returned` 上，后者读不到前者刚要写入的值，调换数组顺序也无效。这里用两次相隔 21 步的事件传递资格。具体约束见作者包 `docs/PARTS.md` 的「两段压杆」。

**手指还按着时看哪个控件在活动。** 锁住后再浅握压杆，等自然脱扣，工坊会解除该次抓持并置 `lever.active=false`，手指未抬也能回顶结算。若一直按住 CANCEL 而未松手，按键仍在活动，回顶后还要松手才会结算。两条路径见[浏览器用例](../d-series/checks/browser.mjs)。第 179、180 步的差异由[固定步测试](../d-series/checks/rules.mjs)核实。

## 对照正解与六条反例

[正解](verification/solution.json)先按默认 3 档锁住，按 CANCEL，回到特写前并等回顶。再从 `dial.rim` 沿弧转到 4 档，从 `lever.face` 下拉松手，回全景等待。检查两次锁住、两次回顶和恰好一次结算。回放在 `steps[9]` 用 `down` 的 `anchor: "rim"` 拾取旋钮外缘，`steps[14]` 取压杆的 `face`。世界坐标依赖本关的 `yaw=-90` 和原件标定，更换机身后须重采。

沿[连续帧](../README.md#怎样从验收用例查到连续帧)按 `controlEvents[].cycle` 将同轮的 `latched → unlatched → returned` 配对，再看 `cause`、`causes` 和 `writes`。循环标识取锁住那次按下的序号，允许跳号。本例正解中两轮的标识是 1 和 4，累计锁住次数 `cycles=2`，回顶次数 `arrivals=2`。第一轮取消后没有资格，第二轮回顶才写入 `served`。

| [验收 ID](verification/acceptance.json) | 末帧与过程应能区分什么 |
|---|---|
| `short-pull`、`back-before-release` | 一次没过线，另一次过线后退回再放。两者皆无锁住事件，`cycles=arrivals=0` |
| `shallow-second-pull` | 观察结束时仍锁住，旋钮禁用，尚未回顶 |
| `cancel-before-done`、`deep-second-pull` | 都回顶且未交单。前者取消键有效次数为 1，后者为 0 |
| `wrong-grade-then-adjust` | 前一轮烤够时间但档位错误。到顶后再调成 4 档，仍须重新压杆并烤满 |

## 吐司如何只读机械状态

[场景取样](../d-series/scene.ts)读取压杆深度、锁定与回程状态、循环标识和本轮档位。锁住时按 `windows.baked.ticks` 计算进度，回程来源为 `complete` 时将热量补到满值。[吐司绘制](app/toast.ts)按原件双槽位置生成两片吐司。托架 `tray_obj_01` 随压杆移动，吐司不参与光线拾取、碰撞或判胜。烤色读取本次锁住时的档位和计时窗口，提前退出时停止累积，出炉后旋转档位也不改变上一份的颜色。下一次锁住开始新一轮。色卡和辅助按钮经工坊控件的 `down → drag → up` 或按放操作进入相同规则。移植时请重新核对槽距、托架节点和行程，不能从“有吐司”推断新增了一个可抓刚体。
