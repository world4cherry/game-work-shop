# M1 操作员手册 · 关卡生产与回归

适用 Node 24、Windows PowerShell 及已安装的 Microsoft Edge。所有步骤都从本文指定的工作目录执行。A07 独立操作包只用 `lab@1` 做试玩、回放与恢复演练。另附的协议编辑示例不参加回放。

- **独立操作包** 以含 README.md 的 author 为工作目录。已带锁定的工具、依赖、公开样例和双构建，直接运行。只把输出写到 data、selfcheck 和 evidence 内，禁止修改 public、tools、依赖或双构建。
- **研发源码**　在仓库根目录依次运行 `npm run setup`、`npm run check`、`npm run build`，再运行 `npm --prefix workshop run operator-kit`。切换到打印的 `author` 路径执行下节。其他交接流程见源码中的 `workshop/tools/AUTHOR.md`，独立操作包不附这些集成手册。
- 命令成功退出码 0。遇到错误检查非零退出码、字段路径及消息。测试即使失败也保留本次运行目录，复测新开目录。不得删除失败证据。示例输出已存在时改用新操作包。

## 独立演练

先查询能力，基于 `public/levels/lab/1` 初始化完整工作副本，再做校验。`public/examples/level.json` 是最小协议示例 `receiving-pad@1`。把方块 `parcel` 拖到接收区 `dock` 中央，松手后保持稳定 0.5 秒。`edit` 只生成临时 Level，不覆盖原件。通用作者空包不附这两份练习材料。

```powershell
npm run workshop -- --help
npm run workshop -- list object 书本
npm run workshop -- init --from public/levels/lab/1 --out data/levels/lab/1
npm run workshop -- validate --dir data/levels/lab/1
npm run workshop -- edit public/examples/level.json public/examples/edits.json selfcheck/edit.json
```

预览使用随机本机端口。打开打印的链接，确认出现画布，按 Ctrl+C 关闭。无人值守时可由进程管理工具启动该命令、实际请求 URL 并仅关闭自己启动的预览进程。截图命令会自行启动临时服务和 Edge，等待正式播放器就绪后保存 PNG，退出即关闭。

```powershell
npm run workshop -- preview --id lab --revision 1
npm run workshop -- screenshot --id lab --revision 1 --width 390 --height 844
npm run workshop -- test --id lab --revision 1 --mode touch --case solution --seed 42
npm run workshop -- test --all --scope sample
```

`test --all --scope sample` 只回放 `lab@1` 的鼠标和触摸正反例，不能计作生产验收。每次测试首行打印 `evidence/suite-…` 路径，包含计划 `plan.json`、逐组 `index.json`、日志、`report.json` 与 `report.md`。用其相对路径复核，报告会另存 `audit` 子目录。每局子报告包含设备、输入、期望和实际、原始轨迹、截图、构建及内容摘要的引用。测试只能通过浏览器操作。

```powershell
$run = (Get-ChildItem evidence -Directory -Filter 'suite-*' | Where-Object { Test-Path "$($_.FullName)/plan.json" } | Sort-Object CreationTime -Descending | Select-Object -First 1).Name
npm run workshop -- report --run "evidence/$run"
npm run workshop -- build --scope sample
npm run workshop -- restore --from public/levels/lab/1 --out selfcheck/restored/levels/lab/1
npm run workshop -- diff --from data/levels/lab/1 --to selfcheck/restored/levels/lab/1
```

此处的 `build --scope sample` 用已编译的播放器和校验过的演练内容生成静态目录 `site/` 及目录外的 `site.tsv`。这是操作员演练站点。面向玩家的交付物须按作者包内的导出说明另行生成并核验。以 site 为站点根目录访问打印的 entry，不能直接双击 HTML。diff 成功表示完成比较，核对 equal 与 changes。恢复结果应为 equal=true。需验证恢复版时在 test 后追加 `--levels selfcheck/restored/levels`。

故意制造无效输入仅在 selfcheck 中操作。以下命令最后一步应返回非零并指出错误字段。再次 init 到已有目标也应被拒绝。

```powershell
npm run workshop -- init --from public/levels/lab/1 --out selfcheck/bad
$level = Get-Content selfcheck/bad/level.json -Raw | ConvertFrom-Json
$level.objects[0].position[0] = 'bad'
$level | ConvertTo-Json -Depth 100 | Set-Content selfcheck/bad/level.json -Encoding utf8
npm run workshop -- validate --dir selfcheck/bad
```

## 集成目录示例

仅在源码的 workshop 目录运行。回归清单在 tools/suites.json，按版本列出，禁止根据文件是否齐全推断范围。新增正式修订须同步维护清单。单关使用 --id 和 --revision，默认 touch，明确 --mode both 可运行双输入。回放允许显式种子和 --timeout-ms。--all 默认双输入，--mode mouse 或 touch 是诊断子集，不抵扣正式验收。

```powershell
npm run workshop -- list
npm run workshop -- preview --id lab --revision 1
npm run workshop -- screenshot --id lab --revision 1 --width 390 --height 844
npm run workshop -- test --id lab --revision 1 --mode both --viewport 390x844
npm run workshop -- test --all --scope lab
npm run workshop -- test --all --scope gallery
```

源码目录下的 `test --all` 默认运行 `current`。基础研发阶段 `current` 和 `history` 均为空。默认范围或显式 `--scope current` 报 `E_NO_PRODUCTION`。显式选空的 `history` 或不支持的 `interaction` 范围会报 `E_SCOPE`。请显式选用上面的夹具范围。正式回归与正式发行须等生产内容和独立计划就绪，基础工程构建可正常运行。

`lab`、`gallery` 和 `sample` 的回放输入使用固定手机像素。分组全量回放时两种输入都使用 390×844 视口，单独鼠标回放这些夹具也要加 `--viewport 390x844`。独立操作包只附 `lab@1` 供回放，使用 `--scope sample`。实验场没有作者解法，在源码中用 `node tools/interaction.mjs`、`node tools/view-review.mjs`、`node tools/oblique.mjs` 独立断言。基座使用 `npm run test:browser`，正式包与观测版对照使用 `node tools/observe-check.mjs`。底层回放工具的 `--all` 遍历所选关卡目录，详见研发仓的 `workshop/tools/REPLAY.md`。

**候选升级**　先退出旧预览、工作台和分享服务，备份原档案与证据，再按新候选重新构建、测试并登记运行目录。保留旧报告与意见，其结论仅对应原版本和构建。新服务启动后核对清单中的关卡和修订号，重新生成试玩链接。生产清单为空时只做本机演练。工作台和分享参数见研发仓的 `workshop/workbench/README.md`。

制关数据按 levels/标识/修订 存放。init 与 restore 要求完整源目录及全新输出目录，外部模型需并列 models。edit 接受已有 Level 和操作数组，按顺序处理 add、clone、update、remove，返回新修订的单个 Level。正式交付需同步解法、作者反例、版本与资源清单，再执行 validate。静态构建必须包含导航所引用的全部目标。任何自检结果均不产生独立 QA 或负责人签收。
