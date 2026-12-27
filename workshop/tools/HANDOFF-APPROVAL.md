# H10 集成批准和复原

面向集成者，在 `workshop` 执行。使用 [接收登记](HANDOFF.md) 中的不可变证明。批准只覆盖限定演练的选定成员。作者区无批准权限。

1. 按 [审批程序](handoff-approval.ts) 和 [正反例](handoff-approval.test.ts) 编写决定。`label` 在一个接收库内唯一。保存操作者 `actor` 和实际预算依据 `source`。从原任务核对 `base`。`previous` 首次为 null，换版为直接上一合集批准号。
2. 确定有序 `members` 和其中的 `defaultKey`。每个 ID 只取一个修订。逐项核 `key`、`proof`、`classification`、`reason`、`negative`、`random` 和 `limits`。A 类只复用已授权双包及工具。B 类请求专项授权。C 类登记基座缺口。反例顺序与冻结文件一致。
3. `collection` 需已核定的非负整数上限。安装与关卡按成员检查。合集只计一次各共享模型。按成员顺序逐个传入真实的签发包目录。以下示例为两个成员。

```powershell
node --import tsx tools/handoff-approval.ts approve $registry $decision $firstKit $secondKit
node --import tsx tools/handoff-approval.ts verify $approval
node --import tsx tools/workshop.ts test --all --approved $approval
node --import tsx tools/handoff-approval.ts publish $approval $newSite
node --import tsx tools/handoff-approval.ts restore $approval $newRestore
```

`$approval` 取自本次批准输出。发布与恢复写入不同的全新目录。检查 `evidence/approved` 的决定、来源、交付及索引。登记库采用单写者。中断后先核原件完整性，孤立的目录不证明索引或验收完成。换版还需 [计量](BATCH-METERING.md)、复测和工作台复核。
