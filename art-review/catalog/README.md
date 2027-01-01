# 美术资源库

[研发基线目录](assets.json) 登记 515 份不同的 GLB，共 371,155,016 字节。Grab3D 的 17 个来源有 481 条收录关系，其中玩具熊由两个来源共用，得到 480 份不同的原模型，另有 19 件拆分模型。NVIDIA SimReady 收录 16 件，其中 15 件按[本轮转换流程](../simready/README.md)入库。部署副本按当前修订引用重算。运行时只使用本仓文件。

## 浏览与校验

从工程根运行 `npm run setup`，随后执行以下命令。浏览器查看器按终端地址访问，默认在回环端口 4196。查看后按 Ctrl+C 停止服务，再执行后续命令。`viewer.test.mjs` 会启动本机 Microsoft Edge（`msedge`）。可选套装、名称、标签或 ID，点开单件旋转缩放。缩略图分别取景，实际物理比例看米制尺寸与场景中的对照。

```powershell
npm --prefix art-review/catalog run view
node art-review/catalog/choose.mjs art-review/catalog/plan.json
npm --prefix art-review/catalog run check
npm --prefix art-review/catalog test
node --test art-review/catalog/viewer.test.mjs
node production/gallery.mjs
```

- [计划](plan.json) 和 [预期](selected.json) 可复验槽位选择、预算及去重。无匹配时检查 `E_NO_MATCH`，预算不足时检查 `E_BUDGET`。模型摘要和轴向需与布局一致。
- Grab3D [来源登记](grab3d.json)和[批准范围](approved.json)仅适用于 CC0-1.0。NVIDIA 使用[独立登记](simready.json)和[原始许可](CC-BY-4.0.txt)。两种证明与模型均由[装配锁](../../workshop/tools/intake-pins.json)绑定。保留[随包许可说明](../../workshop/author/licenses/ASSETS.md)。[来源索引](sources.json)不授予自动收录权限。
- `check` 校验来源、收录关系、转换、拆分及模型实物。浏览器测试逐件加载并核尺寸和中心。另需抽查接地、正向、尺度、结构、遮挡和操作空间，参照 [视觉质量](../../workshop/author/docs/VISUAL-QUALITY.md)。
- `convert.mjs`、`parts.py` 用于已有授权输入的重新加工。若缺少原始制作输入，仍可使用和验证全部已收录成品。加工仅在独立目录进行。修改目录需同步审查许可、哈希、预算、锁、部署副本、引用修订和美术复验。

## 怎么判断能否操作

先看外观、尺寸与方向，再按版本查询部件。作者包中可执行 `node tools/level.mjs author parts nvidia-simready/appliance-radio-old-a01@1`。当前[部件表](../../workshop/contracts/parts/records.ts)覆盖 5 件 Cozy 和 6 件 NVIDIA 模型。37 个部件中 32 个已验证且可驱动。研发基线的 515 件与作者版的预装范围分开核验。[作者版](../author/README.md)复用 45 件，补充 20 件。另 470 件保留原始证明和成品。标定件数与实际部署数量分别统计。

绑定前核对 `partId`、局部轴、枢轴和端点。只有 `verified`、`drive` 且动作版本受支持并已装配时才能驱动。整物可用的模型未必支持单独操作内部零件。真实方向和刻度还须看面板与实测。见[部件指南](../../workshop/author/docs/PARTS.md)。

## SimReady 样本

[原始资产](https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/appliance_radio_old_a01)的打包声明与主 USDA 均标明 NVIDIA 和 CC BY 4.0。登记时对照打包声明逐项校验了三份元数据摘要及物料表中 43 个文件的长度和摘要。完整来源清单列出 54 个文件，合计 171,497,505 字节。主文件摘要标记为 inputHash。版本 1 沿用已有转换产物，附转换工具及中间文件摘要，未把转换工具或原始档案放进作者包。

成品保留 22 个节点，关节映射记录源路径、父刚体和成品节点。静态 GLB 有 149,402 个三角形，占 11,164,148 字节。按 6 张纹理尺寸和每像素 4 字节计算，RGBA8 展开为 103,809,024 字节，不含 mipmap 和副本。设备峰值与帧耗时需另测。导出逐件显示来源、版本、修改说明和许可。静态展示及部件绑定通过不代表运行时交互已经就绪。
