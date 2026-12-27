# H10 任务登记和接收

此流程覆盖隔离演练。回归入口为仓根 `npm run test:handoff -- H10`。手工操作在 `workshop` 执行，参数由授权集成者在独立库提供。作者只拿任务允许的材料。

## 核对任务

[结构](handoff.ts) 限定 `schemaVersion=2`、`scope=H10`、`purpose=rehearsal`。任务号、连续版次、会话、需求原文、关卡修订键和 uint32 种子须完全一致。有效时间从 `issuedAt` 起至 `expiresAt` 之前。基座由批准快照确定，绑定提交、工作区状态、正式及观测播放器摘要。

- `plan` 必含不重复的反例编号。鼠标 1280×720，触摸 390×844，布局另测 360×800 和 430×932。`budget` 记录已知的安装、关卡与合集字节上限。
- 首次任务的 `parent`、`retry` 均为 null。返修使用直接父键、交付摘要、批准、批次、退回事件及脱敏意见，另给 `issue` 传 `--return-home` 指向授权退回库。技术拒收续交用旧键、任务摘要和拒收摘要互证。不能把旧交件改写成新的提案。
- `$issuer` 指向受控 JSON，仅含 `history` 唯一历史键数组和 `parent` 独立父证明。先核历史、批准、身份和真实授权，再用 [登记器](handoff-register.ts) 绑定。持续使用同一个独立登记根。

```powershell
node --import tsx tools/handoff-cli.ts base $approval
node --import tsx tools/handoff-cli.ts issue $registry $taskFile $issuer
node --import tsx tools/handoff-cli.ts check $registry $taskFile $kitHash
```

按 [材料核验](ADMISSION.md) 和 [受控通道](CHANNEL.md) 的条件向任务作者提供 [限定工具](TASK-DELIVERY.md)。提案到达后核对发放摘要、原工单和本次尝试，登记接收并另建只读清单。

```powershell
node --import tsx workbench/handoff.ts receive $registry $taskFile $kit $author $attempt
node --import tsx workbench/handoff.ts list $registry $newHtml
```

接收成功进入待集成。技术拒收使用 `tools/handoff-cli.ts reject` 加登记库、工单和原拒收文件。撤销使用 `revoke` 加登记库和工单。拒收、撤销和体验退回要分开记录。随后见 [集成批准](HANDOFF-APPROVAL.md)。
