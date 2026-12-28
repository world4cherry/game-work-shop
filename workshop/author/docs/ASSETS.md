# 从素材库选模型

在工具包根目录运行。离线查询无需访问来源网站。制作实物互动关卡时，优先查 [NVIDIA SimReady 原件](#按操作选择-nvidia-原件)，再看可驱动部件。按需求限定素材来源。只使用原件时不自行生成三维模型。基础预制体可用于非渲染物理体，按[关卡格式](LEVEL-FORMAT.md)编写。

## 1. 搜索名称和标签

```sh
node tools/level.mjs assets nvidia-simready
node tools/level.mjs assets 给皂器
node tools/level.mjs assets 家具
node tools/level.mjs assets chair
```

每次传一个连续关键词，按 ID、标签和角色做子串匹配，最多列出前 12 个结果。查看 `matched`、`restricted` 和 `results`。零命中时换中文同义词、英文部件名或包名。需要精确筛选时，读取[完整目录](../runtime/catalog/assets.json)的 `assets` 数组。只用目录中的完整 `id`，保留包名前缀和 `@版本`。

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

在已创建项目的 `selfcheck/choose.json` 写入需求。下例是**单个装饰槽位**的参数示例，不包含玩法。实际使用时重新设计坐标、尺寸和预算。

```json
{
  "style": "realistic",
  "pack": "nvidia-simready",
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
| `E_NO_MATCH` | 逐个关键词检索，检查风格和包名，再缩小范围 |
| `E_BUDGET` | 复用相同模型，调整挑选顺序或更换较小的模型 |
| `E_HASH`、`E_LICENSE`、`E_PROOF` | 停止使用相关资源，核对完整安装来源和对应版本，保留失败记录 |
| `E_REF`、`E_MISSING` | 检查 `bind`、模型 ID、重复绑定和漏绑的交互对象 |

若没有同款，先查可独立使用的同风格近似物件和拆分部件，确认替代后同步修改文案。保留交互提示和碰撞调试，仍有缺口时注明需要补充的素材。不要编辑公共目录、原模型、许可或校验摘要。

## 从素材转入实物验证

先写下物体的用途、长宽高、正面、支点和可动部件。把 `choose` 当作按关键词和预算缩小候选的工具，把 `fit` 用于检查统一倍率和真实空间。区分转向前的模型轴与转向后的世界轴。请按[三维质量](VISUAL-QUALITY.md)保留选择理由和不合适的候选，不能只凭名称决定模型。

- **放不下**　先核单位、朝向、锚点和绑定偏移。仍超限则换型或调整场景，不能只压缩竖轴。风格相近但语义有变化时同步核对玩家文案、规则与任务要求。影响核心目标先确认。
- **组合或拆件**　核对接口、部件间距和整件轮廓。视觉连接与物理承重分别验证。程序几何用于确有必要的结构时也要说明比例依据和简化理由，不能绕过送审。
- **比例看起来异常**　先核源模型尺寸和组合后 XYZ 比例，再用正、侧、斜视图比对真实轮廓。若同一物件转镜时世界尺寸未变，检查[取景](LEVEL-FORMAT.md#取景预设)、画布纵横比和近端裁切。
