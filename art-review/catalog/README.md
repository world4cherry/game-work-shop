# 美术资源库

[运行目录](assets.json) 登记 499 份不同的 GLB，共 347,574,788 字节。17 个指定来源有 481 条收录关系，其中玩具熊由两个来源共用，得到 480 份不同的原模型，另有 19 件拆分模型。24 份含美术的关卡修订使用其中 47 件的部署副本。运行时使用本仓文件。无需下载原始制作档案。

## 浏览与校验

从工程根运行 `npm run setup`，随后执行以下命令。浏览器查看器按终端地址访问，默认在回环端口 4196。可选套装、名称、标签或 ID，点开单件旋转缩放。缩略图分别取景，实际物理比例看米制尺寸与场景中的对照。

```powershell
npm --prefix art-review/catalog run view
node art-review/catalog/choose.mjs art-review/catalog/plan.json
npm --prefix art-review/catalog run check
npm --prefix art-review/catalog test
node --test art-review/catalog/viewer.test.mjs
node production/gallery.mjs
```

- [计划](plan.json) 和 [预期](selected.json) 可复验槽位选择、预算及去重。无匹配时检查 `E_NO_MATCH`，预算不足时检查 `E_BUDGET`。模型摘要和轴向需与布局一致。
- [来源登记](grab3d.json)、[批准范围](approved.json)、[装配锁](../../workshop/tools/intake-pins.json) 与模型中的声明共同限定可分发集合。目录标注为 CC0-1.0。保留 [随包许可说明](../../workshop/author/licenses/ASSETS.md)。[来源索引](sources.json) 不授予自动收录权限。
- `check` 校验来源、收录关系、转换、拆分及模型实物。浏览器测试逐件加载并核尺寸和中心。另需抽查接地、正向、尺度、结构、遮挡和操作空间，参照 [视觉质量](../../workshop/author/docs/VISUAL-QUALITY.md)。
- `convert.mjs`、`parts.py` 用于已有授权输入的重新加工。若缺少原始制作输入，仍可使用和验证全部已收录成品。加工仅在独立目录进行。修改目录需同步审查许可、哈希、预算、锁、部署副本、引用修订和美术复验。
