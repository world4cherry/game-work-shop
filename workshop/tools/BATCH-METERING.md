# 合集预算与制作计量

在 `workshop` 由集成者操作。输入只读，记录结果与退出状态。授权原件、批准快照、原始操作和计量资料不送给作者。

```powershell
node --import tsx tools/batch-budget.ts $approval $limits
node --import tsx tools/ledger.ts tools/ledger-example.json
```

## 字节预算

[预算程序](batch-budget.ts) 的 `$limits` 取自授权记录，字段有 `source`、`approval`、`defaultKey` 和有序 `members`。每项含 `key`、实际签发目录 `kit`、清单 public.tsv 的 SHA-256 `kitHash`、`budget`。预算对象可填 `installation` 和 `level`。未授权限额时只能报告实测值。更换版本另核 `previous` 及直接父关系，禁止漏掉成员或同 ID 多版。

逐关检查安装量，计入清单文件和清单自身，不把不同包的安装量相加。每关运行量计配置、美术和该关不同模型。合集按模型摘要跨关去重。例如两关配置各为 100 和 150 字节，共用 300 字节的一个模型，单关为 400 和 450，合集为 550。导航、播放器、截图、解法、压缩包大小和显存另计。审批规则见 [批准与复原](HANDOFF-APPROVAL.md)。

## 制作与返修

[台账](ledger.ts) 的版本 2 每次限定同一批次和用途。参考 [演练输入](ledger-example.json)。同关按修订递增，分别记录作者、接收时间、复用与增加需求、变更类别和事件。时间需含时区。变更范围按各次已核定的最高类别汇总。

- 外部 `fullAttempts` 包含失败或缺件的全检，核唯一尝试编号与事件逐一对应。草稿和局部检查单列。
- 可玩状态需 `inputProof` 与最近一次成功草稿摘要相符。人工介入要记录人、动作、理由和影响。人工代改须登记救场。
- 有凭据的模型或素材支出按币种分开，令牌计数需为非负安全整数。缺失项为未知。程序检查记录的结构和引用，原件真实性由集成者核对。
