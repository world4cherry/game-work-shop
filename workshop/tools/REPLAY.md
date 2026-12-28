# 研发回放

从工程根安装并构建，在 `workshop` 目录运行。以一次新的运行目录为一次尝试。

```powershell
node --import tsx tools/replay.ts --id lab --revision 1 --mode both --viewport 390x844
node --import tsx tools/replay.ts --id lab --revision 1 --mode touch
node --import tsx tools/replay.ts --id lab --revision 2 --seed 43 --mode touch --case solution
node node_modules/vitest/vitest.mjs run --exclude '**/.cache/**' tools/replay.test.ts tools/replay-browser.test.ts tools/replay-parts.test.ts tools/replay-controls.test.ts tools/input-proof.test.ts
```

- 常规入口按 [目录解析](../../scripts/paths.mjs) 组合正式关卡与夹具。`--levels` 或 `LEVELS` 指向显式关卡目录。使用显式目录时，先核对模型相对位置及全部输入。`--all` 只覆盖所选目录。输入缺项或身份对不上时停止。种子覆盖只写运行副本，范围为 0 至 4294967295，不改变原文和预期。
- `foundation` 只提供回归修订，生产套件为空。按[回归清单](../../qa/fixtures/manifest.json)选择精确修订，别把工具回放结果记作生产验收。
- `--case all` 按作者文件中的 `cases` 顺序逐例回放，最后跑解法。排序后的成员清单只用于盘点，不改变回放顺序。`author` 或 `solution` 分开执行。每局新开页面。通常触摸为 390×844，鼠标为 1280×720。固定像素夹具另按 [操作员说明](OPERATOR.md) 指定视口。
- 输入可用目标 ID、显式屏幕坐标或世界点。目标命名按下要命中该对象，背景和遮挡反例用屏幕坐标。世界点使用实际绘制的相机矩阵和 CSS 视口。移动目标过期时不能直接派发。按下后不允许重采样改成另一局。
- 作者反例检查结算、`expected.raw` 标量和容差。对象以 ID 定位，如 `objects/button.1/on`。观察至少覆盖要求时段和最后输入处理。正向解法应恰好一次正确结算。一个正确截图不能证明全局时序正确。
- 复核每局的 `summary.json`、报告、帧、图、输入实收与 `timeline`。核对动作预算、采样及过期时间、真实派发、接收次序和分段终点。出错先查第一条异常，保留原始退出状态。完整受控与实时判定见 [独立验证](../../qa/dual/README.md)。

## P1 部件回放

`target` 仍填机身对象 ID，`part` 填该实例在 `partBindings` 中声明的角色。可选的 `anchor` 目前只支持 `center`。按下前核对本次绘制的部件、当前投影和首个可见表面。过期采样只允许在派发前重取。目标被遮挡时拒绝按下。部件手势只证明输入归属，P1 不假设机械行程或状态已改变。

- `move`、`up` 可以继续指定原机身和角色，按该步当前画面重新投影。也可以保留原机身和角色、改用 `deltaView: [dx, dy]`，每步坐标都从浏览器实收的按下点加上偏移乘以按下时画布短边得到。正向分别为右和下，每个分量限于 −2 至 2。不得同时指定锚点、屏幕点或世界点。
- 允许在捕获期间经过其他表面。实收的 `hitPart` 记录当前射线首命中，`capturedPart` 记录手势接收者。按下错中同机身另一部件报 `E_HIT`。错误捕获报 `E_CAPTURE`。遮挡、失效视口或无法取得有效样本报 `E_INPUT`。排查时对照派发步骤、采样绘制序号、实收 `seq` 与下一逻辑帧的 `partInputs`。

## Q03 双门铃专项

先确认已构建最新的 `dist-test`，再在 `workshop` 运行 `npm run ct:build`。使用输出的受控构建路径和全新证据目录。两个参数均可用绝对路径。脚本自行创建隔离夹具。

```powershell
$ctBuild = (Resolve-Path -LiteralPath (Read-Host '本次受控构建目录')).Path
$runId = [guid]::NewGuid().ToString('N')
node --import tsx ../qa/foundation/q03-replay.mjs $ctBuild "evidence/q03-replay-$runId"
```

检查每条轨迹的 `.json.gz`、截图及 `summary.json`。正反例通过鼠标与模拟触摸各跑一次实时和三种受控推进方式，比较受控轨迹。另验同机身误投、遮挡、捕获不匹配和过期样本重取。模拟触摸不能代替真机验收。

## P2 控件回放

从仓根执行 `npm run build` 后进入 `workshop`，使用解压后的空白作者包和一个尚未创建的输出目录。脚本复制作者包，在副本中运行公开命令。记录包括检索、组合冲突、机械限位、实际引用、鼠标和模拟触摸自检以及导出。

```powershell
$authorKit = (Resolve-Path -LiteralPath (Read-Host '已核实的空白作者包目录')).Path
$runId = [guid]::NewGuid().ToString('N')
node --import tsx ../qa/foundation/control-author.mjs $authorKit "evidence/controls-author-$runId"
```

按下与松开的 `controlId` 对应机身对象的控件 ID。诊断记录按下前和释放所在逻辑帧的状态、同一控件在该帧的事件及手势退化、回退情况。若同帧有多次操作，按实收序号和 `partInputs` 逐项核对。反例可以断言末帧标量，例如 `controls/left/ring/activations` 或 `controls/left/latch/value`。

实时与受控回放均核对捕获、消费和提交顺序。正解必须在首个结算步或之前发生有效操作。按键和开关需有有效激活，调节控件需提交位置变化。仅命中表面、取消、空释放或操作只读控件都不计入。此阶段专项用独立开关触发胜利，同时检查只按控件时无结算。
