# 合集预算与制作计量

在 `workshop` 由集成者操作。输入只读，记录结果与退出状态。授权原件、批准快照、原始操作和计量资料不送给作者。

```powershell
node --import tsx tools/batch-budget.ts $approval $limits
node --import tsx tools/ledger.ts tools/ledger-example.json
```

## 字节预算

[预算程序](batch-budget.ts)读取经授权的 `$limits`。顶层填写 `source`、`approval`、`defaultKey`、有序 `members`，可另填合集上限 `collection`。每项包含 `key`、签发目录 `kit`、`public.tsv` 的 SHA-256 值 `kitHash` 和 `budget`。成员的 `budget` 只接受 `installation` 和 `level`。

签发包已经指定的上限须按原值提供，不能省略或放宽。未核定上限时只报告实测值。程序从批准记录读取 `previous`，换版时核对直接父关系。不要在 `$limits` 再加 `previous`，也不能漏成员或让同一 ID 出现多个版本。

逐关检查安装量，计入清单文件和清单自身，不把不同包的安装量相加。每关运行量计配置、美术和该关不同模型。合集按模型摘要跨关去重。例如两关配置各为 100 和 150 字节，共用 300 字节的一个模型，单关为 400 和 450，合集为 550。导航、播放器、截图、解法、压缩包大小和显存另计。审批规则见 [批准与复原](HANDOFF-APPROVAL.md)。

## 制作与返修

[台账](ledger.ts) 的版本 2 每次限定同一批次和用途。参考 [演练输入](ledger-example.json)。同关按修订递增，分别记录作者、接收时间、复用与增加需求、变更类别和事件。时间需含时区。变更范围按各次已核定的最高类别汇总。

- 外部 `fullAttempts` 包含失败或缺件的全检，核唯一尝试编号与事件逐一对应。草稿和局部检查单列。
- 可玩状态需 `inputProof` 与最近一次成功草稿摘要相符。人工介入要记录人、动作、理由和影响。人工代改须登记救场。
- 有凭据的模型或素材支出按币种分开，令牌计数需为非负安全整数。缺失项为未知。程序检查记录的结构和引用，原件真实性由集成者核对。
