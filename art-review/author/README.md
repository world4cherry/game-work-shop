# 作者版模型

[研发基线](../catalog/README.md)、默认预装、旧件恢复和玩家文件分别核验。发行器离线工作，不下载原件，也不修改已批准的证明。

| 集合 | 本版范围 | 用途 |
|---|---|---|
| 原始基线 | 499 件 Grab3D 和 16 件 NVIDIA | 研发、回归和旧版本溯源，保留原始记录与成品 |
| 预装 | 29 件 Cozy、24 件 NVIDIA、12 件 NeoWorld | 教学实际引用和标定部件用件全保留，补充日常用品，65 件合计 85,771,544 字节 |
| 旧件恢复 | 其余 470 件 Cozy，含拆分件 | 默认仅带登记，无成品。需要时使用同版可选 ZIP 或原项目 |
| 项目件 | 按项目和修订登记 | 使用外部模型时保留原件、成品、证明和锁。玩家只带本次使用的成品及许可 |

[选择清单](selection.json)中的 `keep` 只列保留的 Cozy ID，原有 SimReady 证明不变。`simready` 和 `glb` 分别列出新增转换件和原件。新增 20 件作为整物，实物预览只说明外观，不能推断可操作部件。查[完整索引](../../reference-library/art-resources/README.md)时保留同名候选和来源差异。

## 复验与扩展

1. 先核对目录的来源、原始修订、许可和摘要。仓内只存已复核的 GLB、[转换记录](simready-extra.json)和[原件证明](manifest.json)。本轮原件分别取自 [NVIDIA SimReady 固定版本](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844) 和 [NeoWorld 固定版本](https://huggingface.co/datasets/Doxi-AI/NeoWorld-10K/tree/2ce0608fac64c3f35b084447deaf395f1a1a9b66)，署名与变更见[素材许可](../../workshop/author/licenses/ASSETS.md)。
2. 复现本轮候选时按[转换环境](../simready/README.md)准备 Node.js、Python 和 USD 依赖。将各个完整 USD 目录放在 `.cache/inputs`，原件 GLB 按目录编号存为 `.cache/raw/NW-0045.glb` 等。以下命令从仓根执行，输出必须是新路径。省略 `--select` 保留原批次的默认行为。

```powershell
$selection = Get-Content art-review/author/selection.json -Raw | ConvertFrom-Json
$slugs = $selection.simready.PSObject.Properties.Name
python -B art-review/simready/convert_usd.py .cache/inputs .cache/converted --select $slugs
Push-Location workshop
node --import tsx ../art-review/author/prepare.mjs ../.cache/converted ../.cache/raw ../.cache/reviewed
Pop-Location
```

3. 比较文件摘要和字节、尺寸、初始姿态、材质、贴图预算和署名。使用同一镜头查看每件实物。新增来源先按[来源登记](../../reference-library/art-resources/README.md)核实单件与接入方式，只有经复核的原件才可纳入预装。核对 `keep` 与案例及部件索引的并集。演练夹具与已退役案例不能扩大预装。
4. [装配](edition.mjs)生成独立的预装与旧件目录。用下列只读命令对照[作者版摘要](../../workshop/tools/author-pins.json)和[项目件登记](../../workshop/tools/project-assets/pins.json)。工作台和作者工具共用[署名表](../../workshop/contracts/parts/provenance.json)，内容须与 `edition.mjs` 导出的 `attribution` 一致。工作台按已核准的清单摘要识别项目，登记署名不会添加部件能力。核准后才更新对应数据和独立预期。已存在的原件升为预装后保留原项目的单件证明和 ID，严禁改写旧锁。另跑[独立验证](../../docs/06-测试与验证方案.md#作者项目整物)。

```powershell
node --input-type=module -e "import {proposal} from './art-review/author/edition.mjs'; console.log(JSON.stringify(proposal,null,2))"
node reference-library/delivery/propose-pins.mjs
```

## 旧项目

有完整项目时先用副本核验 `data/models/`。仅有布局时，可以从原可信包按原文件摘要恢复，也可在仓根单独制作可选介质。

```powershell
node art-review/author/archive.mjs .cache/Cozy-optional.zip
```

在独立渠道核对 SHA-256 后，将 `optional-models/` 解压到作者根（完整工坊为 `author/`）。只需要其中几件时可以按 `runtime/catalog/legacy.json` 选取同名文件。目录里不放脚本或映射表。组合时优先核对项目副本，缺件再查可选目录，文件损坏时拒绝替换。重新组合后可移开可选目录，后续修订继续按项目文件校验。详见[作者指南](../../workshop/author/docs/ASSETS.md#复用旧项目)。
