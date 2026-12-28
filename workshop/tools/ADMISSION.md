# 任务材料核验

这是 [H10](HANDOFF.md) 的集成侧工具。先核对签发后的包绑定结果。`kit_hash` 是签发包 `public.tsv` 的 SHA-256，`qa_pin` 是独立计划封存原件的 SHA-256。两者分别与各自的发放记录核对。在 `workshop` 使用完成绑定的登记库、同版工具和独立私有计划。作者不读取私有输入、封存、批准或核验脚本。

1. 签发侧核对会话、任务、有效期和只读材料。新任务无父版。返修只提供经确认属于同一链条的直接父版和脱敏意见。中性反例按 `n001`、`n002` 顺序编号。禁止泄露答案。
2. 独立 QA 从可信渠道核对任务摘要和包清单摘要。预期 JSON 仅含 `taskHash` 及 `success`、`forbidden`、`observations`、`tolerances`、`additional`、`stop` 六个非空字符串数组。每个数组至少一项。保存原文，封存的摘要绑定确切字节。
3. 签发后、作者开始前封存。以下为 Bash，全部路径由各自保管人提供。输出使用新文件。QA 独立传递封存原件和 SHA-256。

```bash
set -eC
node --import tsx tools/author-admission.ts seal "$task" "$kit_hash" < "$private_plan" > "$seal"
sha256sum "$seal"
node --import tsx tools/author-admission.ts check "$registry" "$task" "$kit" "$kit_hash" "$seal" "$qa_pin" > "$report"
```

[核验程序](author-admission.ts) 复查时间、主体关联、登记状态、清单、双包、预算和独立封存。已经尝试交件时不能追认预封。退出成功仅表明 `scope=materials-only`、`release=false`。另核 [宿主与会话](CHANNEL.md) 的隔离范围和外部授权。收件后重新绑定实际交付、批准及运行矩阵，再独立复算。材料检查不启动作者，不签发产品。

可先在独立写区用 [中性探针](../experiments/admission-probe.mjs) 的 `prepare`、`check`、`finish` 配合 [通道探针](../experiments/channel-probe.sh) 验证承接流程。使用新演练批准号，不能接入正在使用的库。
