# 查询与绑定模型部件

在工具包根目录执行只读查询。找模型用素材 ID，选部件用返回的稳定键。模型、部件和已装配能力分别检查。

```sh
node tools/level.mjs assets doorbell
node tools/level.mjs author parts cozy-home/doorbell@1
node tools/level.mjs author parts nvidia-simready/appliance-radio-old-a01@1
```

## 判断可用范围

| 返回内容 | 如何使用 |
|---|---|
| `verified` | 模型、来源、版本和标定表匹配。继续检查各部件自己的状态 |
| `pending` | 未完成标定。整件模型可按原流程选用，不能激活这个部件 |
| `missing` | 当前目录没有该 ID 或版本。查看 `suggestions`，确认后再选版本 |
| `forbidden` | 许可、来源证明或摘要未通过核对。恢复同版可信工具包或另选模型 |

后三种查询会返回非零退出码。工具按版本和摘要核对来源及模型。不要手工改公共目录和派生记录。

- 只绑定 `status` 为 `verified`、`access` 为 `drive` 的部件。`readOnly` 仅说明随父件运动的关系，不能单独驱动。多个部件可以同名，标签、场景路径和节点名不能替代 `partId`。
- `supports` 列出几何适配的动作。当前可以拾取已绑定的部件并检查捕获过程。`installed` 为空时尚不执行限位运动和联动。此时不要填写 `controls` 或将待开发动作加入能力引用。
- `joint` 的轴和枢轴位于局部坐标，成品采用米制、Y 向上，角度用度。`rest` 是 GLB 静止平移，`endpoints.rest` 是关节初始值。读取已标定端点，不能假定初始值为零。`unknown` 表示缺少行程依据，`unbounded` 表示源关节明确无界，两者均不能直接启用。
- `anchor.point` 是模型局部表面点，`eye` 表示从目标指向取样视角的方向。换实例、视角、比例后需重验遮挡。静态标定不能说明真实触控与碰撞效果。

## 给单个实例分配角色

在 [布局](LAYOUT.md) 的单个模型摆放项上填写已有的 `asset` 和 `bind`。增加可选 `partBindings` 对象，键为该机身内自定的角色名，值为本版模型的 `partId`。可选 `partRequirements` 用相同角色名声明需要的几何动作及其主版本。例如角色 `actuator` 可以绑定门铃上键 `upper`，要求 `press@1`。下键是独立部件 `lower`。声明要求不会安装能力。

每个角色只绑定一次，同一实例内的两个角色不得驱动同一节点。部件模型只能正数等比缩放。不能覆盖来源、许可、行程、轴或枢轴。静态旧布局不加这两个字段，沿用原流程。

## 部件输入

正解与反例均使用 [交互步骤](INTERACTION.md)。`target` 填机身 ID，`part` 填该机身下的作者角色。若机身为 panel，upper 绑定的角色为 alarm，按下步骤填 panel 和 alarm。手势滑过另一个按钮时，保持原捕获者。移到画布外可以继续完成一次真实操作，自动回放使用可投影且可送达的坐标。手势取消后须重新按下，不能沿用失效的按下点。

静态输入检查无法知道遮挡和当前投影，`requires-part-surface` 或 `captured-view-offset` 需在真实回放中复核。收到 `wrong-part` 时对照 `expectedPart`、`hitPart` 和 `hitPartId`，先检查绑定和前景。收到 `part-capture-lost` 时核查指针、切屏、视口尺寸变化及取消原因。小于 44 CSS 像素的控件优先调整构图。

## 确认与修订

使用显式作品键执行 `compose`、`draft`、`layout`、`inputs` 和 `diagnose … --review`。组合结果的 `art.json` 记录部件协议版本和描述摘要。错误信息中的 `object`、`role`、`path` 定位到实例与字段，`available` 和 `next` 帮助找回可用选择。优先修正作者源文件。涉及许可或标定的问题交资产维护者处理。

换模型或改要求时，对已交件先 `revise`。重新查询目标版本并核对角色，再执行组合、采图和[自检](TESTING.md)。[跨机移交](TRANSFER.md) 只传既有源文件，绑定随布局传递。接收端使用同版可信目录复建，不能沿用旧采集、验收和导出。
