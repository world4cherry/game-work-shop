# 根据手上的材料选择入口

| 输入 | 先读什么 | 操作方式 |
| --- | --- | --- |
| 完整工坊 `AI-Workshop` | 解压根 `AGENTS.md` 和 `README.md` | 进入 `author/` 运行 `node tools/level.mjs`。资源清单与可复建案例在同级目录 |
| 作者组件 `AI-Level-Authoring` | 包内 [README](../author/README.md) 和 `AGENTS.md` | 在解压根运行 `node tools/level.mjs`。组件不带六库清单和案例。装配见[构建规范](../../docs/07-构建与发布规范.md) |
| 玩家作品 | 导出说明与许可 | 直接打开 `game.html` 或独立部署完整 `site/`，无需作者工具 |
| A07 独立操作包 | [操作员说明](OPERATOR.md) | 在 `workshop` 下无参数运行 `node tools/operator-kit.mjs`。从打印的 `author` 目录读 `README.md`，用 `npm run workshop --` 操作 `lab@1` |
| M1 兼容演练 | [交付说明](DELIVERY.md)的兼容章节 | 在 `workshop` 下无参数运行 `node tools/handoff.mjs`。进入打印目录下的 `author`，使用 `public/DELIVERY.md` 和 `public/author-run.mjs` |
| E03 限定样例包 | [交付说明](DELIVERY.md) | 给装配工具传入新目录，不带 `--task`。只演练 `lab@1` 和 `gallery@1`，下发时截取适用章节，按包内 `DELIVERY.md` 操作 |
| H10 签发任务包 | [任务说明](TASK-DELIVERY.md)、[布局](LAYOUT.md)、[输入](INPUT.md) | 集成者按[任务登记和绑定](HANDOFF.md)使用 `--task` 装配。仅限已授权的 `rehearsal` 任务，按包内 `DELIVERY.md` 和 `task.json` 操作 |

本页留在研发仓。E03 和 H10 的包内 `AUTHOR.md` 都来自[受控作者速查](../contracts/AUTHOR.md)，二者使用 `author-run.mjs`，按发放范围工作。A07 和 M1 的协议编辑示例 `receiving-pad@1` 不随通用作者 ZIP 提供。各项演练都不产生生产签收。集成者另查[材料核验](ADMISSION.md)、[隔离通道](CHANNEL.md)、[批准复原](HANDOFF-APPROVAL.md)、[批量计量](BATCH-METERING.md)和[回放](REPLAY.md)。
