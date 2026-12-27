# 研发回放

从工程根安装并构建，在 `workshop` 目录运行。以一次新的运行目录为一次尝试。

```powershell
node --import tsx tools/replay.ts --id lab --revision 1 --mode both --viewport 390x844
node --import tsx tools/replay.ts --id lab --revision 1 --mode touch
node --import tsx tools/replay.ts --id lab --revision 2 --seed 43 --mode touch --case solution
node node_modules/vitest/vitest.mjs run --exclude '**/.cache/**' tools/replay.test.ts tools/replay-browser.test.ts tools/input-proof.test.ts
```

- 常规入口按 [目录解析](../../scripts/paths.mjs) 组合正式关卡与夹具。`--levels` 或 `LEVELS` 指向显式关卡目录。使用显式目录时，先核对模型相对位置及全部输入。`--all` 只覆盖所选目录。输入缺项或身份对不上时停止。种子覆盖只写运行副本，范围为 0 至 4294967295，不改变原文和预期。
- `--case all` 先跑作者反例再跑解法。`author` 或 `solution` 分开执行。每局新开页面。通常触摸为 390×844，鼠标为 1280×720。固定像素夹具另按 [操作员说明](OPERATOR.md) 指定视口。
- 输入可用目标 ID、显式屏幕坐标或世界点。目标命名按下要命中该对象，背景和遮挡反例用屏幕坐标。世界点使用实际绘制的相机矩阵和 CSS 视口。移动目标过期时不能直接派发。按下后不允许重采样改成另一局。
- 作者反例检查结算、`expected.raw` 标量和容差。对象以 ID 定位，如 `objects/button.1/on`。观察至少覆盖要求时段和最后输入处理。正向解法应恰好一次正确结算。一个正确截图不能证明全局时序正确。
- 复核每局的 `summary.json`、报告、帧、图、输入实收与 `timeline`。核对动作预算、采样及过期时间、真实派发、接收次序和分段终点。出错先查第一条异常，保留原始退出状态。完整受控与实时判定见 [独立验证](../../qa/dual/README.md)。
