# 同一关卡的不同做法

先按制作任务选择一行，再看该修订内的四份文件。表中前两行是当前玩法，后四行是早期做法，保留它们方便研究同一能力在不同目标下的用法。完整复现方法见[总指南](README.md)。

| 你需要教给 AI 的判断 | 规则和模型 | 正解与反例 |
|---|---|---|
| **B1 修订 3**　桌上横放的书怎样在木架内站立成行？用 `pushLift` 和 `row.assist` 搬动、扶正，用 `row`、坐标限制和真实承托判断。先比较换序上架与在桌上排齐。 | [规则](b1-books/example/level.json) · [布局](b1-books/example/layout.json) | [解法](b1-books/verification/solution.json) · [验收](b1-books/verification/acceptance.json) |
| **B2 修订 3**　收进盒子就能完成，怎样让吸附成为帮助？用 `snap.viaTop` 与 `lock: false`，对所有笔应用同一组盒内条件。比较正常归位与红色、粉色交换后自然落下。 | [规则](b2-crayons/example/level.json) · [布局](b2-crayons/example/layout.json) | [解法](b2-crayons/verification/solution.json) · [验收](b2-crayons/verification/acceptance.json) |
| B1 修订 1　拖动时始终保持书的方向。普通拖动配 `liftMode: "adaptive"`，明确写出 `stackSurface` 和旋转锁。 | [规则](b1-books/revisions/1/example/level.json) · [布局](b1-books/revisions/1/example/layout.json) | [解法](b1-books/revisions/1/verification/solution.json) · [验收](b1-books/revisions/1/verification/acceptance.json) |
| B1 修订 2　同样的三本平放目录书怎样从桌上推转？在书角施力和从中心提起会得到不同结果。看 `corner-push` 和 `lift-to-straighten`。 | [规则](b1-books/revisions/2/example/level.json) · [布局](b1-books/revisions/2/example/layout.json) | [解法](b1-books/revisions/2/verification/solution.json) · [验收](b1-books/revisions/2/verification/acceptance.json) |
| B2 修订 1　圆形笔筒怎样留空？用底托和分段筒壁构造真实空腔，核对笔长、入口和旋转时扫过的空间。 | [规则](b2-crayons/revisions/1/example/level.json) · [布局](b2-crayons/revisions/1/example/layout.json) | [解法](b2-crayons/revisions/1/verification/solution.json) · [验收](b2-crayons/revisions/1/verification/acceptance.json) |
| B2 修订 2　需要按指定位置锁住零件时，在 `snap` 行为中设 `lock: true`。用 `at` 查位置，用 `type: "angle"` 配 `axis: "up"` 查笔尖朝向，用 `type: "compare"` 配 `property: "locked"` 检查是否锁定。自然落入但未锁定时不能完成，锁定后不能取回。 | [规则](b2-crayons/revisions/2/example/level.json) · [布局](b2-crayons/revisions/2/example/layout.json) | [解法](b2-crayons/revisions/2/verification/solution.json) · [验收](b2-crayons/revisions/2/verification/acceptance.json) |

## 怎样从玩家要求找到例子

- 查[机器可读索引](case-index.json)的 `byCapability` 或 `byAsset` 得到现行案例代码。B1、B2 和 [B3 三层积木塔](b3-tower/README.md) 都有 `examples[].teaching`。按 `goal` 选目标，沿 `paths` 中的 JSON Pointer 读取本关 `level.json`，再按 `cases` 中的 ID 查 `verification.cases` 指向的验收文件。教学索引只列代表用例，复现时仍需运行全部用例。
- 查旧目录模型时用 `byVariantAsset`，例如 `cozy-parts/book-red@1` 可查到 B1 的两个平放版本。按案例代码和修订号从 `variants` 找到同版文件。索引中的案例代号用于选例，运行命令时要用项目 ID 和修订号，例如 `b1-books@2`。
- 复现旧版时把总指南中选中的条目换为 `$entry = $index.variants | Where-Object { $_.code -eq 'B2' -and $_.revision -eq 2 }`。先用 `$index = Get-Content (Join-Path $library 'case-index.json') -Raw | ConvertFrom-Json` 读取索引。新项目应另起 ID，重新制定尺寸、成功条件、反例和操作轨迹。

**迁移前先问**　改变摆放顺序是否仍应通过？物品放对后是否允许取回？已经进入容器却没有触发吸附时，玩家的目标是否已经完成？用回答决定是否固定位置和锁定，再选实际判胜字段。
