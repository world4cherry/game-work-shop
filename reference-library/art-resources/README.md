# 美术资源与选材

先从玩家要看到的画面确定主体、可操作部位、承托面、环境、材质和镜头。明确用户对写实程度、模型来源、网络和交付形式的约束。按这些条件找素材。库存少或找不到同款时，列出缺口与可行方案，保留原场景和关键动作。不要把示例关卡或某个模型库当成选题范围。

## 离线查找

本目录的 `catalog.json` 是六份原表的同版快照，可直接读文本。`sources` 列出来源、版本地址、署名线索、原文件名及工作簿摘要。`items` 每行一件，`source` 对应来源，`row` 对应原表「资源清单」页的行号。按中文名称、类别、细分品类、资源包、用途、动作或目录名搜索。也可在本目录用 Node.js 试查，先找外形，再核实能否操作。

```sh
node -e "const {items}=require('./catalog.json'); console.table(items.filter(x=>/窗户|百叶窗/.test([x.name,x.category,x.subcategory].join(' '))).slice(0,12).map(x=>[x.id,x.name,x.status,x.format,x.jointCount]))"
node -e "const {items}=require('./catalog.json'); for(const x of items)for(const p of x.builtIn?.parts||[])if(p.actions.includes('slide@1'))console.log(x.id,x.builtIn.id,p.partId,p.actions)"
```

| `status` | 本版数量 | 能怎样使用 |
|---|---:|---|
| `installed` | 515 | 已随作者包提供。在 `author/` 以 `builtIn.id` 查 `assets` 和 `author parts`，核对实物、尺寸及部件。 |
| `external-glb` | 3,026 | 有外部 GLB 入口，尚未安装。先核实来源、许可、纹理、比例和具体文件。 |
| `convert` | 3,697 | 外部 USD 系列入口。需收齐引用、贴图和材质，转换并复核，单个入口文件常不能还原外观。 |
| `review` | 226 | 授权待核实，暂不取用或分发。跳过该件并保留原因。 |

`builtIn` 为空时不能填入原生 `placements`。原表「本地状态」只反映制表时的情况。以 `SR-0039` 吐司机为例，应查本版 `builtIn`。`RC-1515` 窗户虽有上游配置，本版没有对应的内置 ID。`jointCount`、`actionHints`、`suggestedUse` 只说明来源记录或设计建议。关节数为空表示未知或原表未提供。只有 `builtIn.parts[].actions` 列出已标定、可驱动且本版支持的动作，实际使用还要核对角色、限位、碰撞与拾取。静态模型可以用整物交互。

## 原始清单

| 来源 | 条目 | 选材时要留意 |
|---|---:|---|
| [Grab3D Cozy](grab3d-cozy/catalog.xls) | 625 | 499 件内置。`parent` 指出拆分件对应的母件，下载可能得到母件。`modelSha256`、尺寸和大小对应表中该件。 |
| [NVIDIA SimReady](nvidia-simready/catalog.xls) | 3,285 | 16 件内置。表中预览需要联网。核对版本和目录，内置 GLB 与源 USD 的字节不同。 |
| [RoboCasa365 GLB](robocasa365-glb/catalog.xls) | 1,576 | 目录指向 engine 版。核对具体变体，保留 UT Austin RoboCasa、Lightwheel、CodePawl 的[来源与许可说明](https://huggingface.co/datasets/codepawl/robocasa365-glb/blob/311591b638b8bb9629195c0f0c07de2ddfe58250/LICENSES.md)。 |
| [NeoWorld-10K](neoworld-10k/catalog.xls) | 1,324 | Doxi-AI。关节来自 URDF，不能据此假设 GLB 有活动部件。 |
| [Marso SimReady](marso-simready/catalog.xls) | 91 | 署名 marso by M-XR。`MS-0089` 工具车的来源关节运动测试未通过。 |
| [ArtVIP](artvip/catalog.xls) | 563 | X-Humanoid。部分预览为灰模，不能据此判断材质。库页与部分文件内部授权提示冲突，详见 `license`。 |

`sourceBytes` 在 Grab3D 行是模型大小，其他行按原表目录口径统计。运行预算以成品实测为准。`sourceUrl` 是来源，`downloadUrl` 是入口，`previewUrl`、`viewerUrl`、`physicsUrl` 如有则为辅助链接。原表内嵌的缩略图可以离线看，在线预览、上游文件和可用性没有随目录保证。`license` 是制表记录。使用前逐件核实适用条款、署名、修改说明和再分发范围，保留源声明。可对照 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)、[Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) 与 [CC0](https://creativecommons.org/publicdomain/zero/1.0/)。

## 从选材到交付

1. 用户限定只用内置原件时，只用已装模型。没有这种限制时，原生场景可按布局规范用程序模型补结构。写实要求需在实际镜头下复核轮廓、比例、质感、支撑与光照。不要用占位灰盒冒充成品。
2. 允许联网制作时，AI 可按需取得已核实授权的外部素材。只在新作品的隔离工作目录处理，记录来源、版本、文件摘要、依赖和变更。保留固定工具、模型目录和教材。当前标准命令不导入外部模型。自制应用需自行实现本地加载、交互与交付，原生 `compose` 和 `export` 不代办。若只交原生版且无法满足要求，说明具体缺口。
3. 交付只带作品实际使用的本地模型、贴图、字体、音频、代码及必要许可。移除远程加载、外链回退和制作机路径。在没有工具包和缓存的目录断网复开，检查初次加载、交互、结算与重开。不得把本目录、整套教材或下载缓存塞进玩家包。
