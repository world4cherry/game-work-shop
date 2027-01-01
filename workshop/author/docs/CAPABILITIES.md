# 查询能力与检查组合

跨库选材、项目取件和减量属于[作者工具](ASSETS.md)。不增加场景、控件、行为或规则。项目整物的摆放由布局完成，拖动和判胜仍由已有刚体、行为与规则完成。内置部件需单独核验。

在工具包根目录运行。先查场景和镜头，再把玩家目标拆成操作、状态、判定和反馈。下面的查询可直接执行，无需创建项目。它们只读本包装配和本地目录，不会启用镜头或下载内容。

```sh
node tools/level.mjs capabilities
node tools/level.mjs author search "*" 掉落
node tools/level.mjs author search "*" 整物旋转
node tools/level.mjs author search object 摩擦
node tools/level.mjs author inspect drag@1 stack@1 orbit@1
node tools/level.mjs capabilities scene
node tools/level.mjs author search scene 取景
node tools/level.mjs author search "*" 旋转视角
node tools/level.mjs author search interaction 平移
node tools/level.mjs author search interaction 聚焦
node tools/level.mjs author search interaction 预设视角
node tools/level.mjs author search interaction 恢复视角
node tools/level.mjs author inspect studio@1 orbit@1
node tools/level.mjs author search "*" 开关
node tools/level.mjs author list behavior drag@1
node tools/level.mjs author inspect drag@1 snap@1
node tools/level.mjs author list control
node tools/level.mjs author search control 按压
node tools/level.mjs author search control 按键组
node tools/level.mjs author search control 再压一次弹起
node tools/level.mjs author search control 非等距
node tools/level.mjs author inspect rotate@1 slide@1 press@1 link@1 state@1
node tools/level.mjs author search control knob
node tools/level.mjs author inspect drag@1 press@1
node tools/level.mjs author search link 联动
node tools/level.mjs author inspect press@1 toggle@1
node tools/level.mjs author inspect link@1 state@1 indicator@1 signalAudio@1
node tools/level.mjs assets 马克杯
```

## 公共能力

`capabilities [类别]` 和 `author list [类别] [关键词]` 返回描述符数组。省略参数列出全部。下表列出当前[能力目录](../runtime/contracts/registry.json)的 ID，主版本均为 1。以本包实际装配为准，逐项读来源 `source`、许可 `license`、依赖 `requires`、冲突 `conflicts`。素材及其授权另查[素材目录](ASSETS.md)。

| 类别 | ID | 用途 |
|---|---|---|
| scene | studio、railway | 场景、重力、镜头、[取景预设](LEVEL-FORMAT.md#取景预设)及可选美术 |
| object | ball、box、rock、book | 预制体及默认碰撞几何 |
| material | solid | 基础着色 |
| interaction | pointer、orbit | 鼠标、触摸、转镜、缩放，以及可选的[平移与命名视图](LEVEL-FORMAT.md#平移与命名视图) |
| behavior | drag、snap、click、wander | 拖动和推提、吸附、切换和消灭、自主移动 |
| control | press、toggle、rotate、slide、hinge | [单个部件](PARTS.md)按压、切换、旋转、滑动或开合 |
| link | link | [信号与联动](PARTS.md#信号与联动)，写入记忆、驱动或使能 |
| rule | state | 读取信号判胜 |
| rule | all、any、not、hold | 组合、取反、连续保持 |
| rule | targetsValid、allReleased、still | 有效性、松手及稳定性 |
| rule | at、angle、compare、eliminated、countInZone、stack、row | 位姿、属性、计数、叠放及排列 |
| feedback | showSuccess、impact、indicator、signalAudio | 结算、碰撞音效、指示和声音 |

## 先分清动作发生在哪里

- **只改变观察位置**。查 `orbit@1`。缩放改变当前画面的大小。平移能把屏幕边缘的物体移到中央。聚焦读取目标物体或部件当时的世界位置，预设还可以指定观察方向。选好视角后再拾取原目标，核对设备本身的位置、姿态与操作进度不变。
- **整件物品运动**。查 `drag@1` 与物体自由度。通过位移、姿态、接触与速度核实受力结果。如果只需点整物切换状态，使用 `click@1` 的 `toggle` 动作。
- **机身上的部件运动**。旋钮、拨杆、滑杆、按键先查[实物操作](PARTS.md#从实物选择操作)。模型要有已核准的可驱动部件，且 `supports` 与 `installed` 有符合需求的同版本控件。按下回弹用 `press@1`，按键互锁另配 `pressGroups`，点按切换两端用 `toggle@1`。真实手势查 `strict`，标定点查 `partProfile`，非等距档位查 `stops`。再查[信号与联动](PARTS.md#信号与联动)决定如何保持状态和反馈。
- **核对可选字段**。看 `author inspect` 返回的 `features` 与 `constraints`，例如 `pressGroups: 1` 表示当前包支持按键组第 1 版，`latch: 1` 可做[两段压杆](PARTS.md#两段压杆)。`author parts` 决定具体模型能用的部件和档案，`author refs` 记录当前配置实际引用的字段。选项名不能用作独立能力 ID。
- **部件改变玩法**。按[相邻开关练习](LEVEL-DESIGN.md#相邻开关练习)把几个输入合成同一个可观察的判据。用同一来源显示进度并判定完成，另测一次误操作和恢复。

## 按玩法查能力

先找玩家动作，再查物理条件和成功依据。表中第一列的词可以逐个用于 `author search "*"`。第二列给出要检查的能力或[字段](LEVEL-FORMAT.md)，第三列提示怎样区分真的达标和看起来达标。若只想查原始描述符，用 `capabilities` 或 `author list`。要看组合、近义词和缺口说明，用 `author search`。

| 想实现的效果 | 从哪里配置 | 要验证什么 |
|---|---|---|
| 重力、掉落、自由落体 | 场景的 `scene.gravity`，物体的 `physics.type` 和 `physics.translations` | Y 向上，负 Y 重力作用于允许竖直移动的动态体。放手后查高度变化、接触和最终静止 |
| 受力、推力、偏心推动 | `drag@1` 的 `gesture=pushLift`、`canPush`、`maxPushForce`，物体的 `physics.mass` | 比较中心与偏心落指后的位移和转动。普通拖动推开另一物体时另查对方的 `pushable` |
| 提起、松手惯性 | `drag@1` 的 `carryHeight`、`liftMode`、`releaseSpeed` | 立即移动与长按分测。悬空时不得结算，观察放手后的水平运动、下落与支撑 |
| 整物旋转、自由转动 | 初态 `rotation`，自由度 `physics.rotations`、`physics.lockRotation`，判定 `angle@1`、`still@1` | 检查受力后的整物朝向和角速度。转动模型部件用 `rotate@1`，转镜用 `orbit@1` |
| 质量、摩擦、弹性、阻尼 | `physics.mass`、`friction`、`restitution`、`damping`、`angularDamping` | 一次只改一个因素，比较移动距离、反弹和停止时间。两个接触面都要核对 |
| 碰撞、复合碰撞体、碰撞音效 | `physics.collider` 或 `physics.parts`，碰撞声由 `physics.material` 关联 `impact@1` | 查碰撞叠图、接触点和运动轨迹。碰撞声可关闭，判胜另查落点、朝向或区域 |
| 叠加、堆叠、承重 | `stack@1`、`targetsValid@1`、`allReleased@1`、`still@1`，由 `all@1` 组合再用 `hold@1` 保持 | 用等尺寸动态单箱和固定单箱底座。查真实支撑链，悬空不算。推提组额外检查逐层组合重心 |
| 横排、排齐、归位 | 自由排列查 `row@1`，精确锚点查 `snap@1` 与 `at@1` | 横排看全组深度差、姿态和相邻净距，不限顺序。横排成员不能同时吸附 |
| 分类、入区 | `countInZone@1`、`targetsValid@1`、`allReleased@1` | 区域按相交计入，须测部分进入、错区、移出和重复覆盖 |
| 旋转视角、缩放、双指缩放 | 在 `scene.orbit` 配置环绕和缩放范围，取景另查 `scene.framing` | 从空白处拖动，转镜后重新取点。滚轮和双指捏合另行实操，重开检查初始视角 |
| 平移、聚焦、局部特写、预设视角、恢复视角 | 查 `orbit@1` 的 `pan`、`views` 和 `viewClick`，配置[平移与命名视图](LEVEL-FORMAT.md#平移与命名视图)，回放用[镜头按钮与手势](INTERACTION.md#镜头按钮与手势) | 先挪动一个部件，再聚焦它，换到另一个视图后返回一次。核对最初的构图和已挪动的部件。重置镜头后再检查设备进度 |
| 按键、旋钮、滑块、开合 | 先核对[模型部件](PARTS.md)和行程，再选 `press@1`、`toggle@1`、`rotate@1`、`slide@1` 或 `hinge@1` | 真实按下必须命中正确实例与角色，另验取消、端点及释放 |
| 完全回弹、防连按 | 仅 `press@1` 可填 `requireReturn: true`。回程时长由 `returnSteps` 控制 | 提前按下不会中断回弹或增加计数。回到初值后重新按下才生效。省略或填 `false` 可连按 |
| 联动、计数、指示灯 | `link@1` 读写信号，`state@1` 判胜，`indicator@1` 和 `signalAudio@1` 提供反馈 | 长按不得重复计数，提前确认与保持被打断要分测，静音也能判断进度 |

“掉落”要组合场景、动态刚体和支撑面，单独搜索某一类可能没有直接结果。“碰撞次数判胜”涉及当前未开放的信号输入，碰撞声或静止状态都不能证明碰撞次数。遇到这类[能力缺口](LIMITATIONS.md)，记录原意、现有替代和改变的体验。

## 如何使用查询结果

1. **按词检索。** 用 `author search <类别> <关键词>`。跨类别请把星号写成 `"*"`，含空格的词也加引号。`results` 只列所选类别的已装配项。`via` 记录原字段、同义词或组合依据。再看 `constraints`、`parameters` 的单位和范围、`states`、`events`。例如开关要核对动作、状态比较与可见反馈是否同步。
2. **看提示。** `reason` 解释用词和限制，`fieldHints` 说明应填写的字段，`related` 可跨类别指向相关入口。三者都不改变依赖。按 `next` 检查推荐能力的 `features`。例如在 `control` 类查 `latch` 时，结果也可能包含相关开关。跟随推荐检查 `slide@1`，确认 `features.latch` 为 1 后再配置锁扣。遇到“旋转”先区分物体姿态和玩家转镜，遇到“变形”先排查[模型与投影](LIMITATIONS.md)。
3. **看空结果。** 普通查询退出 0。即使 `status` 为“缺失”，也只说明本次未命中。先查 `categories`，换词或列举实际类别。漏写类别时补上类别或 `"*"`。合法类别没有有效关键词时会列出整类，`via` 中的 `category` 表示没有按词筛选。
4. **查版本和组合。** 含 `@` 的词只按精确 `ID@主版本` 匹配，区分大小写。错类别、未知版本或缺失的精确查询在标准错误流报 `E_CAPABILITY` 并退出 1。用 `author inspect` 展开依赖并检查同一对象的冲突。引用错误或组合受限时读取标准输出 JSON 中的 `issues`，退出码为 1。
5. **从动作找模型。** `author search control` 查已装配的控件。跟随结果中的 `assetsCommand` [按动作找模型](ASSETS.md#按部件和动作找模型)。例如查到 `rotate@1` 后，用 `assets --action rotate@1` 找到支持旋转的部件，再按完整模型 ID 查 `author parts`。

## 哪些值能写进引用

| 设计意图 | 在关卡中填写 | 如何核对 |
|---|---|---|
| 场景 | `scene.template` 选 `studio@1` 或 `railway@1` | 两者都是能力。后者依赖前者，引用列表同时出现二者时，读原字段确定实际模板 |
| 投影与取景 | 按[取景预设](LEVEL-FORMAT.md#取景预设)选择 `scene.camera` 与 `scene.framing.profile` | `parallel@1` 配 `orthographic`，`mild@1`、`natural@1` 配 `perspective`。三个预设都是字段值，不填设计单的 `refs`。省略 `framing` 沿用旧取景 |
| 玩家转镜 | `scene.orbit` 填对象，固定时省略 | 交互能力是 `orbit@1`。不要把这个字符串写到对象位置。仅转镜可保留原取景 |
| 模型布局 | `scene.art` 填 `art@1` 并提供 `layout.json` | 这是字段值。模型 ID 在布局中引用，二者均不填能力 `refs` |
| 对象手势 | `objects[].behaviors` 填行为对象 | `snap@1` 依赖同一对象的 `drag@1`，后者依赖 `pointer@1`。拖动和点击在同一对象上冲突，分属不同对象时分开检查 |
| 部件操作 | `objects[].controls` 填控件对象 | 每项依赖 `pointer@1`。同一机身可以拖动，不能再用 `click@1`。不同角色可以重复使用同类控件。核对 `author parts` 返回的 `installed` 和各部件的 `supports` |
| 碰撞与结算 | `objects[].physics.material` 填材质值，`onWin` 配置结算反馈 | 材质关联 `impact@1`。结算项的 `type` 只能是 `showSuccess` |

以下是**预期拒绝**的只读示例。第一条在标准错误流指出取景字段，第二条在标准输出的 `issues` 中指出美术字段，两条都退出 1。按提示查父场景，在[设计单](LEVEL-DESIGN.md)的 `basis` 记录选型。

```sh
node tools/level.mjs author search scene natural@1
node tools/level.mjs author inspect art@1
```

## 核对实际引用

有信号时，`author refs` 结果中一个条目包含 `signalPlan`。其中 `signals` 按计算顺序列出路径和解析后的单位，另列出控件、联动、输出。信号种类是字段值，例如 `stable` 不能写成能力引用。按[联动说明](PARTS.md#信号与联动)配置和检查。

以下命令需把 `my-game`、修订号及路径换成实际值。先写完 `level.json`，对照 `author refs` 中的 `ref`、`category`、`paths`，核对直接引用及引入依赖的位置。用 `validate Level` 检查协议。启用美术时按[布局指南](LAYOUT.md)先组合，解法和反例齐备后再做 `draft`。

```sh
node tools/level.mjs author refs projects/my-game/data/levels/my-game/1/level.json
node tools/level.mjs validate Level projects/my-game/data/levels/my-game/1/level.json
node tools/level.mjs draft my-game@1
```

要确认实际取景，读源文件和实测 `observation.framing`。通过引用检查后仍要验证输入、碰撞、反馈和重置。按[交互指南](INTERACTION.md)编写可执行步骤，再按[测试流程](TESTING.md)保留证据。

遇到缺口时记录需求、查过的词或 ID、失败原因及可以实现的替代玩法。涉及底层变更时遵守[能力边界](LIMITATIONS.md)，不要修改能力目录、工具、公共素材或播放器。
