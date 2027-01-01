# 从素材库选模型

先按画面列出主体、配景、运动部位、尺度和材质。完整工坊先查解压根的 `art-resources/catalog.json`，用 `art-resources/README.md` 中的例子按名称、类别和用途找候选。在设计依据中说明选用或放弃的原因。写实程度要看实际模型和镜头效果，不能只看品牌。

在本作者目录运行。先确定要查哪个范围。离线检索不会下载模型。

| 目标 | 命令 | 如何读结果 |
|---|---|---|
| 选题、找写实物件 | `node tools/level.mjs assets 摄影三脚架 --workshop ..` | 查同版完整工坊，读 `matched`、`counts`、`sources` 和 `nextPage`。用 `--page 2` 翻页。可按中文名称或目录关键词换词查 |
| 只查已装件 | `node tools/level.mjs assets 按钮 --action press` | 查 [NVIDIA 原件](#按操作选择-nvidia-原件)及其他内置模型。`author assets` 也可用。单独作者包不含外层资源目录 |
| 查询项目已有物件 | `node tools/level.mjs assets 支架 --project my-game@1` | 内置加本修订。`projectMatches` 只计项目件。`--action` 和 `--drivable` 只返回确实有标定的内置部件 |

`--workshop ..` 和 `--project` 二选一。两者都可用 `--page 2` 等页码。两者都省略时，`assets` 和 `choose` 只查内置。按命令区分返回字段。

- 普通 `assets` 读 `status`、`code` 和 `results[].parts`，最多展示 12 件。无结果或未知动作也可能正常退出，见下方错误表。
- `--workshop ..` 读各条 `id`、`source`、`status`、`route`、`next` 和 `drivable`。目录编号用于检索与取件，只有内置的 `asset` 非空。`listedBytes` 可能是整目录，`fileBytes` 是单件，`runtimeBytes` 是登记的成品。未知值不等于零。`upstreamJointHints` 和 `upstreamMotion` 仅是上游线索。`catalog-only` 只供选材，没有 `add` 时不能自行下载加入。
- `--project my-game@1` 读 `projectMatches` 和 `results[].id`，项目整物的 `state` 为 `whole-object`，`parts` 为空。复查完整 ID 与项目修订，两者的版本号彼此独立。
- 带范围的两种查询均先检查退出码。合法查询没有命中时的结果为 `matched: 0` 与 `results: []`，换名称、用途或来源再查。无效动作以非零退出，在标准错误中返回 `E_ACTION_UNAVAILABLE`。不要套用普通命令的顶层 `status` 和 `code`。

## 把外部整物加入当前作品

在完整工坊的 `author/` 目录操作。先检索再决定取哪件。下面用背景支架做原件示例，三脚架展示减量，按需要分别执行。已建项时跳过 `create`，换成确切的项目与修订。仅用户允许联网制作且许可与交付用途匹配时执行在线取件。

```sh
node tools/level.mjs assets 背景布支架 --workshop ..
node tools/level.mjs create my-game 42
node tools/level.mjs asset add my-game@1 NW-1060 --workshop ..
node tools/level.mjs asset add my-game@1 NW-1193 --workshop .. --optimize
node tools/level.mjs assets 支架 --project my-game@1
```

- `original` 与 `exact-match` 只接收已登记字节。`optimize` 须显式指定 `--optimize`。`NW-1193` 和 `NW-1199` 是两份已核定的减量示例，保持几何与材质，把三张数据贴图缩到 2048。近看握把、镜筒或拉丝细纹会变软。要求原件时不要减量。没有核定成品的超限件仍不可用。
- 作者命令只读取同版记录，使用固定的 HTTPS 来源。网络需要代理时使用无凭据的 `HTTPS_PROXY`，代理支持要求 Node 24.5 以上。追加 `--offline` 只复用同一项目经核验的原件，新项目无缓存会停止。已加入件重复执行会核验、复用并返回同一模型。原件、证据或成品摘要不符时恢复可信的同版备份，不手改摘要。
- 成功后按修订锁定用途、来源、原件和成品摘要，减量件还记录配方与作者处理程序的摘要。下载中断可重试。写入冲突 `E_BUSY` 时等另一条命令结束。若异常退出后仍被阻止，先备份整个项目，确认没有其他写入者且锁与原件可核验，再移走遗留的空目录 `assets/.write`。不要手工补锁或移动 `objects/`、`proofs/` 内的文件。
- 单原件上限 64 MiB，单成品上限 12,000,000 字节。一个修订最多 80 个项目件，原件共 384 MiB、成品贴图共 128 × 1024² 像素。再核对 `usage` 与真实设备开销。原始动画不播放。外部整物不能用 `partBindings`，如要按快门须另评估操作方案。
- 使用成功结果中的 `asset`，例如 `project/nw-1060@1`。`@1` 是模型版本。按 `entry.size`、`center`、支点和实际朝向复查。按[双件选型](#原件和减量件一起选型)组合，或直接填 `placements[].asset`。不能填写资源目录编号、网址或文件路径。
- 给可动物件配置 `bind`、刚体和行为。`fit`、`compose`、`preview`、`cover`、`check`、`verified`、`usage` 与 `export` 读取同一修订。核对碰撞、可见面、实际抓取、误放、复原和松手。项目的 `assets/objects`、`proofs`、`locks` 随完整项目保留。增补后重跑组合、采集与自检。导出后用 `revise my-game@1` 继承原修订引用，旧证据不继承。v1 单修订移交不支持项目件。
- 用户限定内置原件时只取已装模型。允许程序建模时比较实物后可用 `models` 补结构。需要自制应用的额外行为、加载和交付另验。

## 1. 搜索名称和标签

```sh
node tools/level.mjs assets 给皂器
node tools/level.mjs assets 家具
node tools/level.mjs assets chair
node tools/level.mjs assets nvidia-simready
```

`assets` 是 `author assets` 的简写。关键词可以是模型 ID、标签、角色、部件名或常用别名。查特定版本时用[完整目录](../runtime/catalog/assets.json)中的 `id`，保留包名前缀和 `@版本`。

### 按部件和动作找模型

```sh
node tools/level.mjs author assets 按钮 --action press@1
node tools/level.mjs assets 旋钮 --action rotate
node tools/level.mjs assets --drivable
```

关键词、`--action` 和 `--drivable` 至少给一项。只知道动作时可用 `assets --action 按压`，动作也可写 `press` 或 `press@1`。用 `--drivable` 查含任意可驱动部件的模型。两种筛选都要求部件已核准（`verified`）、允许驱动（`drive`），且 `supports` 与当前包的 `installed` 包含同一版本的动作。

多个词放在同一对引号里。例如 `assets "收音机 旋钮" --action rotate` 要求模型是收音机，且**同一个部件**既是旋钮又支持旋转。收音机另有可按压的按钮，不能据此把旋钮当成按钮。

普通关键词同时检索模型名称和动作，例如 `press` 也能找到冲压机。只查能按压的部件时用 `--action press`。若 `via` 含 `unbound`，说明只有模型字段命中，没有对应的可绑定部件。同一部件的多个可用动作供选型时比较，一个角色只能绑定一个控件。

下面三步用于普通 `assets` 的返回值。外层目录按上方 `drivable` 数组读，按模型和部件复查，不用外部关节数代替标定。

1. **看范围。** `action` 是筛选的动作版本，未指定时为 `null`。顶层 `drivable` 表示是否筛选可驱动部件。`matched` 和 `restricted` 分别是命中与受限的模型数，`partCount` 和 `drivableCount` 分别是全部命中部件数和其中可驱动的数量。`results` 最多显示前 12 件模型，每件只列匹配的部件。
2. **核对部件。** 看 `via` 了解命中依据，再看 `parts` 中的 `partId`、`state`、`actions`、行程 `range` 和单位 `unit`。例如恒温器 `cozy-home/thermostat@1` 的旋钮是 `dial`。跟随 `partsCommand` 用 `author parts` 核验整机、轴向和端点。有 `profiles` 时再核对档案、取点与刻度。详见[判断可用范围](PARTS.md#判断可用范围)。
3. **确认状态。** 模型的 `state` 为 `drivable` 时，仍须逐个检查部件。只绑定同为 `drivable` 且支持目标动作的部件。遇到只读（`readOnly`）、待标定（`pending`）、装饰（`decorative`）或不可用（`unavailable`）的结果，另选操作对象。

### 按模型包查看

| 包 | 件数 | 内容 |
|---|---:|---|
| cozy-home | 46 | 家居 |
| cozy-kids-room-toys | 39 | 儿童房玩具 |
| cozy-bathroom | 28 | 卫浴 |
| cozy-kitchen-food | 51 | 厨房食品 |
| cozy-cafe | 30 | 咖啡烘焙 |
| grab3d | 1 | 独立作品 |
| cozy-cars | 30 | 汽车 |
| cozy-vehicles | 36 | 车辆 |
| cozy-retro-cars | 30 | 复古汽车 |
| cozy-downtown-city | 30 | 城市街区 |
| cozy-mechanical-parts | 30 | 机械零件 |
| cozy-factory-automation | 30 | 工厂自动化 |
| cozy-alchemy | 30 | 魔法炼金 |
| cozy-animals | 30 | 动物 |
| cozy-fairy-village | 30 | 童话村庄 |
| cozy-japanese-garden | 9 | 日式庭院 |
| cozy-parts | 19 | 拆分部件 |
| nvidia-simready | 16 | 写实电器、卫浴、桌面物件、食品、仓储和运动物品，CC BY 4.0 |

Grab3D 的 499 件使用 `cozy` 风格，NVIDIA 的 16 件使用 `realistic` 风格。515 个运行模型共 371,155,016 字节。标签只用于检索，仍需看实物和碰撞图。不同来源按件核验，作品内的“素材署名”根据目录生成。各包作者和许可见[素材许可](../licenses/ASSETS.md)。

**先分清模型数和部件数。** 本版的部件记录覆盖 11 件模型，其中 6 件来自 NVIDIA，5 件来自 Grab3D。共 37 条部件记录，32 条已经核准且可驱动。其余 10 件 NVIDIA 模型仍可用作整物，整件模型没有部件表时，`author parts` 返回 `pending` 和非零退出码。顶层 `verified` 的模型也可能含有待标定或只读的部件。实际制作时按完整 ID 查看[部件状态和动作](PARTS.md#判断可用范围)，不能把整件入库当成所有部件可操作。

### 按操作选择 NVIDIA 原件

先用 `assets` 查中文名或目录中的短名。以下 ID 均带前缀 `nvidia-simready/` 和后缀 `@1`。将完整 ID 传给 `author parts`，按返回值绑定。两种给皂器的初始偏移和行程不同，即使部件同名也要重新取数。

| 需要的操作 | 短名 | 稳定部件键或使用方式 |
|---|---|---|
| 按压泵头 | `cleaning-soapdispenser-d01`、`cleaning-soapdispenser-e01` | `pump` 支持按压 |
| 拨动墙壁开关 | `fixture-switch-old-a01` | `rocker` 支持开关 |
| 壶盖和壶身开关 | `kitchenware-kettle-x01` | `lid` 为铰链，`power` 为开关 |
| 旋钮、压杆、按钮 | `appliance-toaster-a01` | `dial` 旋转，`lever` 滑动，`cancel` 按压 |
| 多部件设备 | `appliance-radio-old-a01` | 调频 `knob6`、音量 `knob2`。旋钮、按键、拨杆、滑门、天线和提手逐项查验，先[读面板](PARTS.md#读懂面板和刻度) |
| 整物排列与分拣 | `decor-book-taiwanese-c10`、`decor-book-taiwanese-c12`、`food-produce-orange-j01`、`food-produce-banana-r01` | 绑定整物，校准朝向、拾取面与碰撞体 |
| 受力与支撑 | `stationery-magnet-red-a01`、`misc-golfball-a03`、`box-cube-a07`、`pallet-rackable-solid-top-blue-a02`、`table-metal-stainless-a03`、`utensil-servingtray-plastic-a01` | 物理和支撑面单独声明。磁贴模型没有自动磁力，盘内承托面低于盘沿 |

静态模型可以绑定整物交互。标定过的部件也要在具体镜头下核对遮挡和取点。要求只用原模型时使用 `placements`，不添加程序化模型，碰撞体只参与模拟。

## 2. 在预算内选型

`style` 和 `pack` 都是精确过滤条件。在内置库中，`style: realistic` 或 `pack: nvidia-simready` 只会找到 16 件。NeoWorld 的项目件是 `unclassified`，仍可有写实外观。按目标镜头判断，除非用户限定，先不设这两项。

在已创建项目的 `selfcheck/choose.json` 写入需求。下例按物件及用途找一个装饰槽位，保留所有内置来源。实际使用时重新设计关键词、坐标、尺寸和预算。

```json
{
  "maxBytes": 2000000,
  "slots": [
    {
      "keywords": ["给皂器", "按压泵"],
      "position": [0, 0, 0],
      "extent": 0.6,
      "pivot": "base",
      "yaw": 0
    }
  ]
}
```

将命令中的 `my-game` 替换为实际项目 ID。

```sh
node tools/level.mjs choose projects/my-game/selfcheck/choose.json
```

省略 `style` 或 `pack` 就不限制该项。每次允许 1–32 个槽位，`maxBytes` 为正整数字节。单槽内的关键词须全部匹配，优先考虑匹配完整 ID、标签或角色较多的模型，随后按字节数、面数排序。工具逐槽选择，重复使用同一摘要只计一次，不会替后续槽位预留预算。输出 `bytes` 只计模型。最终还要核对完整关卡用量。

### 原件和减量件一起选型

以下用前面成功加入的背景布支架和摄影三脚架。在同一修订的 `projects/my-game/selfcheck/choose.json` 改用下例。只选原件时保留第一个槽位。第一个例子的 2,000,000 字节连支架原件都放不下。这里两件合计 2,104,220 + 8,015,660 = 10,119,880 字节。12,000,000 是本示例的组合预算，恰好与单件硬上限相同，两者分别检查。

```json
{
  "maxBytes": 12000000,
  "slots": [
    {
      "keywords": [
        "project/nw-1060@1"
      ],
      "exact": true,
      "position": [
        0,
        0,
        -1.85
      ],
      "extent": 3.83,
      "yaw": 0,
      "pivot": "base"
    },
    {
      "keywords": [
        "project/nw-1193@1"
      ],
      "exact": true,
      "position": [
        0,
        0,
        0
      ],
      "extent": 1.64,
      "yaw": 0,
      "pivot": "center",
      "bind": "tripod"
    }
  ]
}
```

```sh
node tools/level.mjs choose projects/my-game/selfcheck/choose.json --project my-game@1
```

按 `bytes` 和 `matches` 确认是这两件。把返回的 `placements` 放到本修订 `layout.json` 的同名数组，`level.json` 的 `scene.art` 设为 `art@1`。第一个槽位只作布景。第二个槽位的 `bind` 指向 `level.json` 中 ID 为 `tripod` 的刚体。为它定义位置、尺寸、碰撞体和可用的拖动行为。按中心对齐，复核轴向、支脚接触和抓取点。不能把项目整物写为 `partBindings`。见[布局](LAYOUT.md)和[单件适配](VISUAL-QUALITY.md)。

遇到 `E_NO_MATCH` 先核对 `--project`、项目修订、完整模型 ID 和额外筛选。遇到 `E_BUDGET` 先区分选型总额与单件上限。选型成功仍需组合、采图、测试和导出。

**从部件查询转入选型。** `choose` 和 `fit` 只在模型 ID、标签和角色中匹配关键词。将 `assets` 结果中的 `choose` 片段合入槽位，保留其完整 ID 和 `exact: true`，另填位置、尺寸和预算。用 `fit` 复查空间时，将完整 ID 填入 `category`。仅复制“旋钮”一词可能漏掉恒温器或选到其他模型。

默认允许子串。按槽位查看 `matches` 的 `tags`、`roles` 和 `partial`。当预算不足时，`cup` 可能只匹配到 `cupcake` 的一部分，此时 `partial` 会列出 `cup`。给该槽位加 `"exact": true` 可要求每个词都与某一完整字段相符，忽略大小写和关键词两端的空格。需要特定款式时用完整 ID。精确标签也不能证明模型具有可用开口、可分离零件或正确的朝向。需按空间筛选时使用[样板指南的 fit](VISUAL-QUALITY.md)。

从结果取 `placements` 数组放入 `layout.json` 对应字段。`items` 用于复核来源、尺寸和建议形状，`assets` 元数据由组合工具生成。多个槽位复用同一模型时，每个可交互实例仍要绑定不同的对象。

`choose` 不会替作者填写 `partBindings`。在每个需要部件互动的摆放项上确认 `bind` 指向机身，再把自定角色映射到稳定部件键。可选 `partRequirements` 声明需要的动作版本。[布置与复测](LAYOUT.md#核对可动部件)时先看模型本地轴，再看转向后的实际正面。

## 3. 校准尺寸和抓取点

- `size`、`center` 是模型原坐标中的 XYZ 包围盒尺寸与中心，Y 朝上。目录以米记，仍要按场景校准实际比例。
- 缩放后、旋转前各轴长度等于原长乘以 `extent / max(size)`，再逐轴乘可选的 `stretch`。绑定可动部件时三轴必须为相同正数，也可以省略 `stretch`。`yaw` 绕 Y 轴旋转，单位为度。
- 装饰物省略 `bind`，按世界坐标放置。可操控物件设置 `bind` 为对象 ID，此时 `position` 是**相对刚体中心**的偏移。用 `pivot: "center"` 对齐中心，用 `base` 或 `top` 对齐底面或顶面。切换枢轴后重算偏移。
- `suggestedCollider` 给出起点，实际刚体、碰撞形状及行为在 `level.json` 声明。视觉网格不会自动生成碰撞体。检查轮廓、可抓取区域、开口、接触面及投影，必要时使用多个简单碰撞体。
- 在实际画面中核对朝向、穿插、遮挡和操作反馈。对比同一尺寸的碰撞叠图，修改布局后重新生成派生文件并复测。

## 4. 排错

| 提示 | 处理 |
|---|---|
| `E_ASSET_MISSING` | 未找到模型或部件。核对关键词、完整 ID 和版本 |
| `E_NO_MATCHING_PART` | 有候选但没有部件满足筛选条件。先移除动作筛选，按完整 ID 复查部件状态和支持的动作 |
| `E_ACTION_UNAVAILABLE` | 当前包没有该动作版本。用 `author list control` 查可选动作。拆卸等未开放操作不能用近义词代替 |
| `E_NO_MATCH` | 逐个关键词检索，检查风格和包名，再缩小范围 |
| `E_BUDGET` | 复用相同模型，调整挑选顺序或更换较小的模型 |
| `E_HASH`、`E_LICENSE`、`E_PROOF` | 停止使用相关资源，核对完整安装来源和对应版本，保留失败记录 |
| `E_REF`、`E_MISSING` | 检查 `bind`、模型 ID、重复绑定和漏绑的交互对象 |

仅普通 `assets` 遇到表中前三种情况仍正常退出，读取 `status`、`code` 和 `results`。带范围命令按本页开头的退出码和字段处理。没有同款时先查同风格近似物件和独立拆分件，确认替代后同步修改文案。保留交互提示和碰撞调试，仍有缺口时注明需补充的素材。不要编辑公共目录、原模型、许可或校验摘要。

## 从素材转入实物验证

先写下物体的用途、长宽高、正面、支点和可动部件。把 `choose` 当作按关键词和预算缩小候选的工具，把 `fit` 用于检查统一倍率和真实空间。区分转向前的模型轴与转向后的世界轴。请按[三维质量](VISUAL-QUALITY.md)保留选择理由和不合适的候选，不能只凭名称决定模型。

- **放不下**　先核单位、朝向、锚点和绑定偏移。仍超限则换型或调整场景，不能只压缩竖轴。风格相近但语义有变化时同步核对玩家文案、规则与任务要求。影响核心目标先确认。
- **组合或拆件**　核对接口、部件间距和整件轮廓。视觉连接与物理承重分别验证。程序几何用于确有必要的结构时也要说明比例依据和简化理由，不能绕过送审。
- **比例看起来异常**　先核源模型尺寸和组合后 XYZ 比例，再用正、侧、斜视图比对真实轮廓。若同一物件转镜时世界尺寸未变，检查[取景](LEVEL-FORMAT.md#取景预设)、画布纵横比和近端裁切。
