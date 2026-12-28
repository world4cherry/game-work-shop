# H10 任务登记和接收

此流程覆盖隔离演练。回归入口为仓根 `npm run test:handoff -- H10`。手工操作在 `workshop` 执行，参数由授权集成者在独立库提供。作者只拿任务允许的材料。

## 核对任务

[结构](handoff.ts) 限定 `schemaVersion=2`、`scope=H10`、`purpose=rehearsal`。任务号、连续版次、会话、需求原文、关卡修订键和 uint32 种子须完全一致。有效时间从 `issuedAt` 起至 `expiresAt` 之前。基座由批准快照确定，绑定提交、工作区状态、正式及观测播放器摘要。

- `plan` 必含不重复的反例编号。鼠标 1280×720，触摸 390×844，布局另测 360×800 和 430×932。`budget` 记录已知的安装、关卡与合集字节上限。
- 首次任务的 `parent`、`retry` 均为 null。返修使用直接父键、交付摘要、批准、批次、退回事件及脱敏意见，另给 `issue` 传 `--return-home` 指向授权退回库。技术拒收续交时，`retry.key`、`retry.taskHash`、`retry.refusal` 分别填旧关卡键、旧任务摘要和拒收摘要。新 `task.key` 保持同一关卡 ID，修订号须大于被拒修订。任务版次也要递增。不能把旧交件改写成新的提案。
- `$issuer` 指向受控 JSON，仅含 `history` 唯一历史键数组和 `parent` 独立父证明。先核历史、批准、身份和真实授权，再用 [登记器](handoff-register.ts) 绑定。持续使用同一个独立登记根。

```powershell
node --import tsx tools/handoff-cli.ts base $approval
if ($LASTEXITCODE -ne 0) { throw '基座核验失败' }
node --import tsx tools/handoff-cli.ts issue $registry $taskFile $issuer
if ($LASTEXITCODE -ne 0) { throw '工单未签发' }
$receipt = node tools/kit-pack.mjs $kit --task $registry $taskFile
if ($LASTEXITCODE -ne 0) { throw '装配或绑定失败，保留本次目录' }
$kitHash = ($receipt | ConvertFrom-Json).digest
if (-not $kitHash -or $kitHash -ne (Get-FileHash -LiteralPath (Join-Path $kit 'public.tsv') -Algorithm SHA256).Hash) { throw '包清单摘要不符' }
$result = node --import tsx tools/handoff-cli.ts check $registry $taskFile $kitHash
if ($LASTEXITCODE -ne 0) { throw '工单或工具包核验失败' }
$binding = $result | ConvertFrom-Json
if ($binding.status -cne 'authorized' -or $binding.bound -ne $true) { throw '未获授权或未完成绑定' }
$binding
```

以上是首次任务。`$kit` 是父目录已存在的新目录，不能和登记库相互包含。`issue` 只登记工单。[装配器](kit-pack.mjs)按工单校验基座和播放器、生成清单并绑定 `digest`。`check` 必须返回 `status=authorized` 且 `bound=true`，再与发放记录核对。任何一步失败都应停止分发，保留原始输出并查明原因。

返修时给 `issue` 追加 `--return-home $returnHome`，装配行改用 `$receipt = node tools/kit-pack.mjs $kit --task $registry $taskFile $parentDir`。`$parentDir` 指向直接父版的授权交付目录。技术拒收续交按其工单的 `parent` 和 `retry` 核实，不得混用别的父版。

按 [材料核验](ADMISSION.md) 和 [受控通道](CHANNEL.md) 的条件向任务作者提供 [限定工具](TASK-DELIVERY.md)。提案到达后核对发放摘要、原工单和本次尝试，登记接收并另建只读清单。

```powershell
node --import tsx workbench/handoff.ts receive $registry $taskFile $kit $author $attempt
node --import tsx workbench/handoff.ts list $registry $newHtml
```

接收成功进入待集成。技术拒收使用 `tools/handoff-cli.ts reject` 加登记库、工单和原拒收文件。撤销使用 `revoke` 加登记库和工单。拒收、撤销和体验退回要分开记录。随后见 [集成批准](HANDOFF-APPROVAL.md)。
