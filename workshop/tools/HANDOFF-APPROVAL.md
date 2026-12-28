# H10 集成批准和复原

面向集成者，在 `workshop` 执行。使用 [接收登记](HANDOFF.md) 中的不可变证明。批准只覆盖限定演练的选定成员。作者区无批准权限。

1. 按 [审批程序](handoff-approval.ts) 和 [正反例](handoff-approval.test.ts) 编写决定。`label` 在一个接收库内唯一。保存操作者 `actor` 和实际预算依据 `source`。决定的 `base` 只填原工单 `task.base.approval` 的 64 位批准摘要字符串，不能复制整个 `task.base` 对象。`previous` 首次为 null，换版为直接上一合集批准号。
2. 确定有序 `members` 和其中的 `defaultKey`。每个 ID 只取一个修订。逐项核 `key`、`proof`、`classification`、`reason`、`negative`、`random` 和 `limits`。本轮 `approve` 只接受 `classification=A`，限复用已授权双包及工具。B 类另议专项授权，C 类登记基座缺口，这两类均不可用本命令批准。反例顺序与冻结文件一致。
3. `collection` 需已核定的非负整数上限。安装与关卡按成员检查。合集只计一次各共享模型。按成员顺序逐个传入真实的签发包目录。以下示例为两个成员。

```powershell
$reviewId = node --import tsx tools/handoff-approval.ts approve $registry $decision $firstKit $secondKit
if ($LASTEXITCODE -ne 0 -or $reviewId -cnotmatch '^[a-f0-9]{64}$') { throw '本次合集批准失败或标识无效' }
node --import tsx tools/handoff-approval.ts verify $reviewId
if ($LASTEXITCODE -ne 0) { throw '批准档案核验失败' }
node --import tsx tools/workshop.ts test --all --approved $reviewId
if ($LASTEXITCODE -ne 0) { throw '选定合集复测未通过' }
node --import tsx tools/handoff-approval.ts restore $reviewId $newRestore
if ($LASTEXITCODE -ne 0) { throw '档案复原失败' }
```

`$reviewId` 取本次合集批准输出。签发工单时的基座号与这个新号分别保管。`$newRestore` 使用档案外的全新目录。检查 `evidence/approved` 的决定、来源、交付及索引。登记库采用单写者。中断后先核原件完整性，孤立的目录不证明索引或验收完成。换版还需[计量](BATCH-METERING.md)、复测和工作台复核。

## 登记生产内容后才可导出站点

基础研发阶段生产清单为空，[站点导出](release.ts)会报 `E_NO_PRODUCTION`。此时跳过下方命令。日常 H10 交接演练只到接收和重复接收检查，不会替集成者作批准决定。

在有有效生产登记且已获相应授权时，`publish` 可将批准站点写到另一个全新本地目录。此步骤不上传站点，也不授予对外发布资格。

```powershell
node --import tsx tools/handoff-approval.ts publish $reviewId $newSite
if ($LASTEXITCODE -ne 0) { throw '站点导出失败' }
```
