# 小小物境 · E 系列

这一组练习让玩家根据看到的变化调整下一步。点开关时要兼顾远处的灯，喷雾前要观察蜜蜂，击球时要预判挡板和反弹。都能用鼠标或单指操作。拖空白处转镜，滚轮或双指缩放，选特写可近看，返回保留操作进度。

## 先试玩

<!-- site -->

在研发工程根目录用 Node.js 24、npm 11。按[工程说明](../../README.md#从源码试玩)装好依赖后运行。

```powershell
node reference-library/e-series/play.mjs
```

打开[选关页](http://127.0.0.1:4298/)。默认只监听本机，端口可用 `--port` 指定。站点在启动时装配，源文件改动后重启。可加 `--only e3` 等参数只装配一关的数据。要另存单页或静态站，分别使用下列命令，每次改用未占用的输出路径。

```powershell
node reference-library/e-series/play.mjs --offline .cache/e-play.html
node reference-library/e-series/play.mjs --out .cache/e-site
```

<!-- /site -->

| 关卡 | 第一次怎么玩 | 看什么反馈 |
| --- | --- | --- |
| [E3 桌上气垫球](http://127.0.0.1:4298/#e3) | 按住橙色击槌，稍向右移再快速前推，擦球的右侧。手机可先选「开球」放大 | 蓝球可从低梁下穿过。入槽后松槌，等球停稳。第二局左边加挡板，第三局挡板换边，发球点也略有变化 |
| [E2 晨雾苗圃](http://127.0.0.1:4298/#e2) | 拖有星标的瓶身，对准一盆后松手。扳机亮起再按放，也可用「按动扳机」 | 扣动次数和完成盆数分开。蜜蜂进入时可先换一盆，喷到的盆留下水珠和勾号 |
| [E1 环灯谜盒](http://127.0.0.1:4298/#e1) | 点摇臂或它的圆面板。观察两端的灯，留意 1、5 号引出的铜色虚线 | 双圈灯全部亮、单圈灯全部灭才会开锁。多亮时沿接线找影响这盏灯的开关，拨错可以拨回 |

## 教给 AI 的新用法

制作基线为 `d93faec`。与 A 至 D 的主关和保留修订对照，E 系列首次示范[11 种原生配置用法和 1 种回放用法](../CAPABILITIES.md#e-系列怎样复用信号和碰撞)。工坊仍有 38 个能力 ID。用 [case-index.json](../case-index.json) 从 `byUsage`、`byPart` 或 `byAsset` 找例子，再用 `examples[].teaching[].paths` 查配置、`cases` 查预期。建议按 E3、E2、E1 的顺序，先观察物体怎样运动，再追踪操作事件，最后推演整组信号。

1. **[E3 击球](../e3-air-hockey/README.md)**　先对照 B3 的长按提举。查 `hand.behaviors` 里的普通拖动、`puck.physics` 的受推条件和绕 Y 轴转动限制。跟踪球饼经过低梁、擦过门线和真正落槽三个时刻。比较 `held` 与 `release-after-hold`，找出最后一次输入怎样改变胜利计时。
2. **[E2 喷雾](../e2-garden/README.md)**　同一个瓶子有整物和部件两种取点。由 `bottleX`、`beeX` 和 `free` 追到各盆的 `ready` 窗口，沿三条 `activate` 订阅检查 `wet1` 至 `wet3`。比较 `bee-crossing` 与 `same-twice`，说明机械事件成功和新进度产生的区别。
3. **[E1 接线](../e1-lights/README.md)**　C3 和 D1 的 `select` 输出数值，这里选择布尔分支，复用共享信号 `cross`。从 `matched` 反查两组灯位，再沿 `lamp4`、`lamp8` 查到同一段接线。回放的 `repeat` 反例展示怎样在镜头不变时复用上次屏幕点。

| 想迁移到什么玩法 | 先保留的机制 | 改题前先算什么 |
|---|---|---|
| 桌上推球、推块入槽 | E3 的 `physics.translations=XZ` 限制工具高度，目标物能受推、下落 | 工具和目标的净高、球门余量与静止中心范围 |
| 趁巡逻空隙开锁、移动喷头分区作业 | E2 的 `wander+input.x` 读取移动物位置，`stable` 与 `activate` 共同检查操作时机 | 通道方向、禁区、操作时长和中途失效时的重试方式 |
| 配电、翻牌、联动密码盘 | E1 的布尔选择、共享信号、应亮和应灭两组条件 | 每个输入影响的输出、目标可达性和最短解 |

## 原生任务与应用扩展

每关均为修订 1。按[原生复现指南](../README.md#在空白作者包中复现原例)，将其中的案例代码换为 E3、E2 或 E1，使用该关 `example` 下的规则与布局和 `verification` 下的正解与验收。种子按索引精确取值。每关的原生目标都可从空白作者包单独验证、导出。

| 原生关卡与工坊职责 | 作者验证材料，仅供复现和排错 | 试玩应用源码与职责 |
| --- | --- | --- |
| [E3 规则](../e3-air-hockey/example/level.json) · [布局](../e3-air-hockey/example/layout.json)　几何碰撞、限高梁、单球冲量、旋转限制、落槽、松槌与判稳。进一球即胜 | [正解](../e3-air-hockey/verification/solution.json)和[反例与替代路线](../e3-air-hockey/verification/acceptance.json)检查球路及单球结算 | [比赛](match.ts)换侧挡和发球点，合并冲量计击，开放停球重发，保留累计成绩。三轮累计后显示整关成功。[球台外观](art/hockey.ts)另绘挡板、台面和门灯 |
| [E2 规则](../e2-garden/example/level.json) · [布局](../e2-garden/example/layout.json)　横拖、扳机按放与回弹、蜜蜂位置、指示灯、连续资格、每盆记忆和三盆完成 | [正解](../e2-garden/verification/solution.json)和[反例](../e2-garden/verification/acceptance.json)区分取消、喷偏、遇蜂和重复喷 | [辅助扳机](trigger.ts)转发按下、松开和取消。[场景](scene.ts)记录中断以便提示。[苗圃外观](art/garden.ts)绘制雾滴、盆沿标记、蜂翼和水珠。精准评价比较激活数与完成数 |
| [E1 规则](../e1-lights/example/level.json) · [布局](../e1-lights/example/layout.json)　八个部件独立切换，原生控件灯显示灯信号，亮灭条件共同判胜 | [正解](../e1-lights/verification/solution.json)和[反例与替代解](../e1-lights/verification/acceptance.json)检查多亮、按住、重复、改错和不同顺序 | [面板辅助](plates.ts)扩大点按面。[灯阵](art/lights.ts)另绘独立灯罩、接线高亮和活动锁舌。最少步数只作评价 |

三关的透视、转镜、缩放、平移和命名视图来自原生 `scene.camera`、`scene.orbit` 与取景配置。试玩应用另做选关大厅、统一按钮和成绩页。标准导出只带本关所需的公开内容。`click.repeat` 留在作者回放中，`checks/` 下的检查仅在研发工程运行。

[应用入口](app.ts)管理选关、镜头、提示、进度与重开。[运行场景](scene.ts)复用工坊的输入、固定步模拟和渲染。模型校验和灯光沿用 [D 系列装配函数](../d-series/models.ts)，图标和触屏工具沿用 [D 系列界面函数](../d-series/ui.ts)。源码运行时保留这些相对路径。生成的离线页已装配所需模块、模型与许可，无须访问网络或加载验收文件。

[装配入口](play.mjs)校验版本、种子、关卡、布局和资源摘要。E1 使用 NVIDIA SimReady 的开关（CC BY 4.0），E2 三种模型来自 Grab3D（CC0），E3 为程序几何。页面「作品与素材」列有模型来源、署名与运行库许可。工程内的[验证入口](TESTING.md)与对外试玩文件分开。
