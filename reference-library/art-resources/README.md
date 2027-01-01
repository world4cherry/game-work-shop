# 美术资源与选材

先从玩家要看到的画面确定主体、可操作部位、承托面、环境、材质和镜头。明确用户对写实程度、模型来源、网络和交付形式的约束。按这些条件找素材。库存少或找不到同款时，列出缺口与可行方案，保留原场景和关键动作。不要把示例关卡或某个模型库当成选题范围。

## 离线查找

完整工坊优先在 `author/` 执行 `node tools/level.mjs assets 杯 --workshop ..`，按需求换词。核对 `sources` 和 `counts` 的匹配分布。若有 `nextPage`，追加 `--page 2` 等页码。查具体编号用 `node tools/level.mjs assets SR-0809 --workshop ..`。信任检查失败时恢复同版完整包，不能用内置范围代替。

优先用物件名和用途查主体、承托面和环境。比如查“杯”后，比较茶杯、马克杯、带盖杯的形状和拿取方式。先按编号、名称、目录与标签等匹配程度排序。条件相近时优先展示可用候选及不同来源，同一来源中名称和细分类都匹配的物件靠前。同词命中多时翻页核对，不能直接选 `results[0]`。`写实` 可命中已标注的模型，未分类的外部模型也可能符合，改用物件名继续查。只有真实需要已标定部件时才加 `--action` 或 `--drivable`，避免排除能用于整物交互的候选。

| 要确认的信息 | 目录原始字段 | `assets … --workshop ..` 返回值 |
|---|---|---|
| 候选与来源 | `id`、`source`、`status` | 同名字段。另有 `sources` 和 `counts`，表示全体命中分布 |
| 大小 | `sourceBytes`、`intake.bytes`、`intake.reduced.bytes` | `listedBytes`、`fileBytes`、`runtimeBytes`。最后一项为登记成品值，原件或内置可取本身大小，未知值不能当成零 |
| 模型与部件 | `builtIn.id`、`builtIn.parts[].actions`、`jointCount` | `asset`、`drivable`、`upstreamJointHints`。候选编号与可用模型 ID 分开 |
| 外部接入 | `intake.route`、`intake.declaration` | `route`、`licenseSource`、`next` 和可能出现的 `add`。`catalog-only` 表示仅供选材 |

在完整工坊的 `art-resources/` 目录下用下面的命令查看当前版本的真实范围。各来源会随版本增减。

```sh
node -e "const {sources,items}=require('./catalog.json');console.table(sources.map(s=>[s.id,s.file,s.count,s.credit]));console.log(items.length)"
node -e "const {items}=require('./catalog.json');const modes=Object.create(null);for(const r of items){const k=r.intake?.route??r.status;modes[k]=(modes[k]??0)+1}console.table(modes)"
```

完整工坊解压后可以直接查同版总表。若源码中只有原表和来源登记，先查对应工作簿的“资源清单”页，装配时才会生成总表和本版安装状态。单独的原生作者包不带总表。

本目录的 `catalog.json` 是同版原表快照，可以直接读文本。`sources` 列出来源、版本地址、署名线索、原文件名及工作簿摘要。`items` 每行一条，`source` 对应来源，`row` 对应原表“资源清单”页的行号。可按中文名称、类别、细分品类、资源包、用途、动作或目录名搜索。先找外形，再核实能否操作。

```sh
node -e "const {items}=require('./catalog.json');console.table(items.filter(x=>/茶杯|收纳盒|闹钟/.test(x.name)).map(x=>[x.id,x.name,x.source,x.status,x.builtIn?.id]))"
node -e "const {items}=require('./catalog.json'); console.table(items.filter(x=>/窗户|百叶窗/.test([x.name,x.category,x.subcategory].join(' '))).slice(0,12).map(x=>[x.id,x.name,x.status,x.format,x.jointCount]))"
node -e "const {items}=require('./catalog.json'); for(const x of items)for(const p of x.builtIn?.parts||[])if(p.actions.includes('slide@1'))console.log(x.id,x.builtIn.id,p.partId,p.actions)"
```

| `status` | 能怎样使用 |
|---|---|
| `installed` | 已随作者包提供。以 `builtIn.id` 查 `assets` 和 `author parts`，核对尺寸、部件和动作。 |
| `external-glb` | 有外部 GLB 线索，尚未安装。先看下表接入条件，再核实许可、纹理、比例和具体文件。 |
| `convert` | 待转换格式，例如 USD。需收齐引用、贴图和材质，转换并复核，单个入口文件常不能还原外观。 |
| `review` | 授权待核实，暂不取用或分发。跳过该件并保留原因。 |

首次取用外部候选须先取得项目模型 ID。旧件恢复见下方说明。原表「本地状态」只代表制表时。`SR-0039` 吐司机要查本版 `builtIn`，`RC-1515` 窗户有上游配置，仍待复核许可。`jointCount`、`actionHints`、`suggestedUse` 是上游线索。只有 `builtIn.parts[].actions` 列出已标定且本版可驱动的动作。整物行为需在关卡配置。

## 外部 GLB 预检

`intake` 仅出现在 `external-glb` 记录中。可能只有工作簿和 `catalog-only`，也可能按固定版本登记了单件信息。上游只有 Git 对象标识时，不能代替 SHA-256。先按上方命令统计本包，逐个核实许可、实际下载、模型内容、画面和交互。筛选时以同版目录和命令实际返回为准。

| `intake.route` | 使用条件 |
|---|---|
| `original` | 原件满足大小和摘要前提，尝试实际取得并校验 |
| `exact-match` | 只接收与表中原件字节完全一致的文件。上游可能返回转换前版本 |
| `optimize` | 有核定的减量方案，如 `NW-1193` 和 `NW-1199`。需明确允许，成品仍不得超过 12,000,000 字节 |
| `catalog-only`、`digest-review` | 仅供选材，或单件缺少可信摘要。不可自行加入 |
| `source-changed` | 示例 `CZ-0500` 实取与原表不符。停止，禁止自动更新摘要 |
| `needs-optimization`、`source-limit` | 前者暂无核准减量成品，后者原件超过 64 MiB，当前均不可加入 |
| `license-review` | 逐件核实多层来源与原件义务前不放行，例如 RoboCasa |

前三种具备尝试条件，不代表已逐一实测。只有 `asset add` 成功后才有可用的项目模型 ID。取件不修改全局目录、内置库或其他项目。

旧项目遇到 `catalog-only` 时检查 `next`。若提示旧版模型，按原 ID 和原文件摘要从项目或可选离线包恢复。不要以母件下载地址替代拆分件。恢复不改变全局状态，详见 `author/docs/ASSETS.md`。

## 原始清单

所有来源的原表相对路径均在 `sources[].file`。下面列出首批示例的差异，新库以同版记录为准。

| 来源示例 | 选材时要留意 |
|---|---|
| [Grab3D Cozy](grab3d-cozy/catalog.xls) | 29 件内置，470 件保留原 ID 和摘要供旧项目使用。`parent` 指出拆分件对应的母件，下载可能得到母件。`modelSha256`、尺寸和大小对应表中该件。 |
| [NVIDIA SimReady](nvidia-simready/catalog.xls) | 24 件内置。表中预览需要联网。核对版本和目录，内置 GLB 与源 USD 的字节不同。 |
| [RoboCasa365 GLB](robocasa365-glb/catalog.xls) | 目录指向 engine 版。核对具体变体，保留 UT Austin RoboCasa、Lightwheel、CodePawl 的[来源与许可说明](https://huggingface.co/datasets/codepawl/robocasa365-glb/blob/311591b638b8bb9629195c0f0c07de2ddfe58250/LICENSES.md)。 |
| [NeoWorld-10K](neoworld-10k/catalog.xls) | Doxi-AI。12 件内置。关节来自 URDF，不能据此假设 GLB 有活动部件。 |
| [Marso SimReady](marso-simready/catalog.xls) | 署名 marso by M-XR。`MS-0089` 工具车的来源关节运动测试未通过。 |
| [ArtVIP](artvip/catalog.xls) | X-Humanoid。部分预览为灰模，不能据此判断材质。库页与部分文件内部授权提示冲突，详见 `license`。 |

`sourceBytes` 在 Grab3D 行是模型大小，其他行可能按原表目录口径统计。运行预算以成品实测为准。`sourceUrl` 是来源，`downloadUrl` 是入口，`previewUrl`、`viewerUrl`、`physicsUrl` 如有则为辅助链接。原表内嵌的缩略图可以离线看，在线预览、上游文件和可用性没有随目录保证。`license` 是制表记录。使用前逐件核实适用条款、署名、修改说明和再分发范围，保留源声明。可对照 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)、[Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) 与 [CC0](https://creativecommons.org/publicdomain/zero/1.0/)。

## 从选材到交付

1. 把关键物件的检索词、候选编号、状态和选择理由写入已有的设计依据。比如“收纳”能查到多层连杆收纳盒 `NW-0448` 和伸缩分格收纳盒 `NW-0484`，两件均可试取，连杆或伸缩功能要另查操作依据。用户限定内置原件时只用已装模型。允许程序建模时，说明需要补的结构和画面影响，在实际镜头下复核。
2. 进入解压根的 `author/`，执行 `node tools/level.mjs assets 收纳 --workshop ..`。本机图形可用且允许取件时，按 `author/docs/ASSETS.md` 中的项目接入说明操作。替换返回的 `add` 中整个 `GAME@1`，例如目标是第二版就填 `room@2`。需要减量时先核对许可和画质损失，再显式选 `--optimize`。用成功返回的 `asset` 进入原生布局。自制应用从已组合项目按实际引用和摘要复制成品及署名，不能只读内置目录。
3. 交付只带作品实际使用的本地模型、贴图、字体、音频、代码及必要许可。移除远程加载、外链回退和制作机路径。在没有工具包和缓存的目录断网复开，检查初次加载、交互、结算与重开。不得把本目录、整套教材或下载缓存塞进玩家包。
