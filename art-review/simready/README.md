# NVIDIA SimReady 入库

本目录保留 15 件原始 USD 的选择、转换和审查工具。已核对的 GLB 在 [模型目录](../catalog/assets.json)，来源、包哈希、原件摘要、关节和变更说明见 [SimReady 记录](../catalog/simready.json)。使用 [NVIDIA 固定修订](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844) 的 CC BY 4.0 原件。原有收音机保持原记录，加上这 15 件，共 16 件。新增件均来自 `selection.json` 指定的原始目录。

原批次表摘录 `workbook.json` 可在提交 `24eda25` 追溯，不能作为当前源表。现行原表和版本见[六库登记](../../reference-library/art-resources/sources.json)。作者版另选的 8 件使用[独立来源记录和复现步骤](../author/README.md)，无需改写上述 16 件的证明。

## 再现方式

使用 Node.js 24，在仓库根运行 `npm run setup` 安装锁定依赖，其中包括 `workshop` 使用的 `tsx`。从仓库根开始，按示例切换目录，输出使用全新路径。原件目录下按大小写保留每个官方目录和内部层级，需要 `com.nvidia.simready.packaging.json`、`.metadata` 中的 BOM、许可及完整 `simready_usd` 依赖。可不取缩略图。请只对可信本地原件执行转换。转换依赖 Python 3.12、OpenUSD 的 `usd-core` 26.11、NumPy 和 Pillow。运行作品不需安装它们。

```powershell
python -B art-review/simready/convert_usd.py .cache/inputs .cache/imported-01
Set-Location workshop
node --import tsx ../art-review/simready/assemble.mjs ../.cache/imported-01 ../.cache/candidate-01
Set-Location ..
```

`convert_usd.py` 逐件复核包声明、许可、BOM 和输入摘要，展开实例的可见 USD 网格、材质子集、法线、UV 和原图。保持米制，坐标从 (X,Y,Z) 旋为 (X,Z,−Y)。保留原面并三角化，在相同位置、法线和 UV 上合并重复顶点。材质取 USD Preview Surface，嵌入压缩贴图，排除物理代理。无需生成替代模型。工具只接纳已审的物件结构，遇到未知关节、材质或枢轴会报错。

`assemble.mjs` 在新目录生成待审的模型、索引和白名单。只对选定节点标定操作，沿真实表面复核射线，不从名称推断行程。`assets.json` 和 `simready.json` 对应 `art-review/catalog`，`imported.json` 对应 `workshop/contracts/parts` 中的标定记录。`provenance.json` 只生成这批原件的署名记录，完整署名表还包括[作者预装模型](../author/README.md)新增的记录，不能用单批文件覆盖。目录尺寸按 GLB 的零姿计算，应用关节的初始值后再测静止姿势。泵头和升降杆的行程上限不一定为零。

## 比对与验证

`.cache/candidate-01` 仅含本次 15 件 GLB 和四份清单。先把候选模型按文件名和摘要与 `art-review/catalog/objects/` 对照，再逐项比对上述四份清单的对应文件。若是内容更新，记录差异、来源与审核结论。不要用本地候选直接覆盖已审资料。

以下命令检查**仓库中已经登记**的模型和部件。`--source` 指定对应的 USD 原件目录，用于附加核对源数据。它不会把前一步的候选目录设为待测模型库。

```powershell
node qa/parts/simready.mjs --source .cache/inputs
npm run verify:source
```

更新时先比对四份清单和模型字节，再复验 `workshop/tools/intake-pins.json`、`scripts/source-policy.json`、应用内授权、署名、部件上下限与素材预算。只有实际被关卡引用的副本才进入 `production/models`。原始下载、临时截图和调试数据不随玩家交付。
