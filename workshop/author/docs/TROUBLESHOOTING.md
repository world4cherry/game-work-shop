# 排错

- **环境**　先确认 `node --version` 与本包推荐的 Node.js 24 一致。保留随包提供的 `node_modules`。使用可写的普通目录，路径过长时移至较短的目录，避免链接、云端占位文件和大小写不一致的路径。
- **浏览器**　默认通过 Playwright 启动 Microsoft Edge。也可显式指定兼容 Chromium 可执行文件的绝对路径。浏览器与字体由本机提供。必须可以运行本机回环服务、WebGL 和中文字体渲染。
- **完整性**　`E_INTEGRITY`、`E_DEPENDENCY` 或固定目录缺件时先备份作品，用同版本干净工具包复原。不要手改 `runtime-manifest.json`。升级工具包后重新采集和自测。

PowerShell 设置其他浏览器的示意如下，使用实际已安装的路径。

```powershell
$env:WORKSHOP_BROWSER_PATH = 'C:\Apps\Chromium\chrome.exe'
node tools/level.mjs doctor
```

Linux 示例要求本机已经具备对应系统依赖、字体和图形支持。

```sh
export WORKSHOP_BROWSER_PATH=/usr/bin/chromium
node tools/level.mjs doctor
```

## 常见故障

在受限环境遇到 `Target closed`、`80070005` 或启动即退出时，先核对宿主能否启动浏览器和打开本机端口。请使用获得授权的浏览器运行环境。静态预检不能代替浏览器验证。

| 提示或现象 | 处理 |
|---|---|
| E_ARGS、E_PATH | 从包根执行 `list`，核对 ID、版本、文件类型和大小写，避开[保留设备名](QUICKSTART.md#选型和新建)和目录链接 |
| E_MINITEMS | 空白草稿尚未填入对象、操作或反例，按提示路径补齐必要内容 |
| E_SCHEMA、E_REF、E_SOURCE、E_NEGATIVE | 按错误路径修复[源数据](LEVEL-FORMAT.md)，保证身份和种子一致，至少有一条作者用例预期零结算 |
| E_CAPABILITY、E_DESIGN | 先查[能力](CAPABILITIES.md)类别、精确主版本和设计引用路径。`natural@1` 是取景字段值，`art@1` 是布局字段值，不要把它们填成能力引用 |
| E_CONFLICT、E_RANGE | 检查 [投影和预设配对](LEVEL-FORMAT.md#取景预设)、上下界、中心及含 1 的缩放区间。漏中心时核默认值 |
| E_FRAMING | 读取实际深度范围和裁剪提示。用必要物件及路径重算活动范围，再复核俯角和预设。范围极小也可能越过近裁面 |
| framing-outside | 声明范围可能未覆盖已知姿态，按[量法](LAYOUT.md#活动范围量法)区分碰撞和外观、实际和建议。成功命令也可能包含此提示 |
| 画面看似压扁 | 按[选材](ASSETS.md)核对原始与装配比例、轴向及绑定，再看正侧斜图、投影、画布和裁切。不要用拉长模型抵消视角 |
| 无失败但作品不对 | 运行 `node tools/level.mjs diagnose my-game@1 --review`，按[证据](TESTING.md#风险复核)检查过期、缺失、未归属和首错 |
| E_BUDGET | 先区分单件限制与可调的选型、作品预算，见[项目资源排错](#项目资源排错)。只在用户同意后调整作品预算 |
| E_COMPOSE | 核对模型 ID、关卡、引用和布局。修正源文件后重新 `compose` 和 `cover`，不要手改派生清单。原件、成品或证明报错时先按下表处理 |
| E_STALE、预览刷新失败 | 新布局尚未组合或证据过期。重新组合后刷新网页，完整重跑 `cover`、`check` |
| E_LAYOUT、E_FONT、E_BROWSER | 检查四尺寸观测、字体和实际页面错误。画面没有加载完成时不能用空截图交付 |
| E_REPLAY、E_REPORT | 执行 `diagnose`，核对首次失败用例的期望、实收事件和状态。跨尺寸点偏时优先使用对象或世界坐标 |
| E_BROWSER_MISSING、图形不可用 | 读 `environment` 的 `firstFailure`。只有无项目件且静态检查通过时可走 [v1 移交](TRANSFER.md)。其余保留未绘制、未验收的说明，先恢复本机图形环境 |
| E_PLAN_CHANGED | 指定原计划及对应摘要继续，或另立新计划、新目录和可信摘要。不得替换旧记录 |
| E_EXISTS | 保留已有输出。使用 `revise` 建新版本，或把旧导出完整备份到别处 |

## 项目资源排错

记录命令、实际项目修订、完整模型 ID 或候选编号、错误码和第一个失败阶段。保留原目录与原包。先核对同版[选材流程](ASSETS.md)，不要靠重试覆盖原因。

| 现象 | 处理 |
|---|---|
| E_WORKSHOP、目录 E_HASH | 从完整工坊的 `author/` 执行，确认 `--workshop ..` 指向同版外层。恢复可信完整包。单独组件、拼接版本或自行复制目录都不能替代 |
| matched 为 0、E_ACTION_UNAVAILABLE | 换成物件名、用途或确切编号，必要时分词、翻页。按动作查只命中已标定内置部件。检查退出码和查询范围 |
| E_APPROVAL、E_UNKNOWN_ASSET | 查编号和 `route`。仅索引、许可待核、来源变化、缺摘要、待转换和未登记的减量分别保留原因。未核准就换候选，不能手填 URL、改登记或借用其他物件的许可 |
| E_OFFLINE | 同项目没有核验过的原件。允许联网且在完整工坊时去掉 `--offline` 重新取件，否则恢复可信完整项目备份或选内置模型 |
| E_DOWNLOAD、E_PROXY、E_ORIGIN | 核对上游可用性和无凭据的 `HTTPS_PROXY`。只对临时网络故障重试。地址或跳转被拒绝时停止，不自行换源或关闭检查 |
| E_BUDGET、E_LIMIT | 原件上限 64 MiB，成品上限 12,000,000 字节。只在返回 `optimize` 且许可和需求允许时显式加 `--optimize`。还要检查修订总件数、原件和像素上限。精简项目或换件。提高选型 `maxBytes` 无法解除单件和修订硬限制 |
| E_RECIPE、E_GLB、E_TEXTURE | 核对是否误加了减量选项、运行版本、配方和支持的贴图类型。成品不符或结构不受支持时停止，不能用未登记的处理结果替代 |
| E_HASH、E_PROOF、E_MISSING、E_LOCK | 停止写入，核对原包、锁、原件、成品和证明。换包失败先在旧版可信副本复查，保留首错。不得修改哈希、删除锁或靠 `cover` 重新授权 |
| E_NO_MATCH | 检查完整 `--project 项目@修订`、已加入的 `asset` 和 `exact`。移除无关的 `style`、`pack`。别把资源目录编号用作布局模型 ID |
| E_IMMUTABLE、E_CHANGED、E_BUSY | 已导出就先 `revise`。另有写入时等对方结束，再核对该修订。异常中断按[项目接入说明](ASSETS.md#把外部整物加入当前作品)恢复 |
| E_TRANSFER_ASSET | v1 不携带项目件。在制作机验收，可信备份保留完整项目。玩家用[离线导出](EXPORT.md) |

## 能运行但操作不对

| 现象 | 从哪里查起 | 复验办法 |
|---|---|---|
| 开局或随手一点就赢 | 核对初态、目标是否已经满足、计数是激活还是持续读取、判断是否过宽 | 加[空等和近失误](TESTING.md#从错误倒推反例)。记录少一步时玩家看到什么，如何纠正 |
| 整物动了，按钮没有动 | 对照 `author parts` 和 `partBindings`。检查机身 ID、角色、控件 ID 是否混用，模型前方是否有遮挡 | 按下时比对 `hitPart`、`hitPartId` 与 `capturedPartId`。查 `E_PART_PENDING`、`E_PART_ROLE`、`wrong-part` 或 `E_CAPTURE` 的首个位置 |
| 旋钮只能左右拉，或从中心开始拧不动 | 检查是否保留默认 `horizontalDrag`、轴心投影是否有效、`fallback` 是否生效 | 按[跟手动作](INTERACTION.md#验证跟手动作)从外缘绕心走弧线，确认实收 `partGesture`，检查两端和反向 |
| 刻度 1、3 对不上 | 先比对指针和 `q`，再查 `steps`、`index`、`map`、`reverse`。不要先翻转数值掩盖指针错位 | 逐档截图，在同一帧记录位置、档位和输出。换视角重测 |
| 松手按钮弹起或电源丢失 | `press` 本来就回弹。要保留通电状态，查 `activate` 是否只翻转一次 `flag`，指示与判定是否读同一个来源 | 保持按住、移出松手、有效松手和再次激活分别检查。需要物理锁定时查[能力边界](LIMITATIONS.md#机械操作的边界) |
| 禁用后仍算有效或刚解锁就结算 | 对照 `enabled`、按下时的资格、保持是否中断及原有计数。禁用不会清空已提交状态 | 确认真的点到[锁定的部件](INTERACTION.md#锁定操作的反例)，解锁后再按下验证 |

答复用户时区分工具故障和玩法缺口，提供失败命令、修订、环境、首个差异及[可行替代](LIMITATIONS.md)。
