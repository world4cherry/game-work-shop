# 小小物境 · 声音工作室

从[参考库](../README.md)查 C3 的原生按键、仓门和调谐配置。想试听广播、录下自己的回答，按下面的步骤启动收录机应用。原编号与 `#c3` 直达链接保留。

## 本机试玩

<!-- site -->

使用根工程约定的 Node.js 24、npm 11 和已安装的工坊依赖。在研发工程根目录启动。

```powershell
node reference-library/c-series/play.mjs
```

打开 [选关页](http://127.0.0.1:4286/)。启动器只监听本机，使用其他端口时可加 `--port 4287` 并同步调整链接。服务在启动时装配，改完源码要重启。退出服务用 Ctrl+C。首次进入每关需加载对应模型。推荐支持 WebGL 2 与 Web Audio 的桌面浏览器，直接用文件协议打开 HTML 不能运行。

<!-- /site -->

| 试玩 | 玩法 | AI 作者先看 | 应用层补充 |
|---|---|---|---|
| [C3 给电台的声音来信](http://127.0.0.1:4286/#c3) | 开仓装橙带，播放预告。拨到 RADIO 松手，调台并抬天线。回到 TAPE 换绿带，录音、停止、倒带、回听 | [C3 机械练习](../c3-radio/README.md)讲六键联动、滑动门、分档旋转、调谐和程序噪声 | [应用教材](../c3-radio/app/README.md)讲实际换带、四个模拟电台、本局录音、字幕和媒体结算 |

- 拖空白处转镜，滚轮、双指或加减按钮缩放。用“全景”还原视角，进度保留。回到选关再进入或点圆箭头会重开，本局录音随之清除。说明和署名可以在试玩中打开。
- 在「音源」近景按住 FUNCTION 拨片，经过中间档时只显示预览，松手才换音源。离开 TAPE 会停止走带并记住带位。切回后按播放继续，若暂停键还按着，先解除暂停。录音时请先停止录音再切档。
- C3 可直接操作实物，或用辅助面板微调。橙色预告带只读，绿色带可改录。正式留言要点“允许麦克风并录音”才会请求设备。最多录 20 秒，留言只在本局内存中，不上传。录制中切到后台或打开说明会取消本次录音，已存留言不受影响。可以选“用示例留言练习”，通关卡会明确标注。音轨随本地站点提供，无需联网。
- [直接试录麦克风](http://127.0.0.1:4286/?mic=1#c3)，也可以在 C3 的帮助里点“试录麦克风”。点“开始试录”后再说话，确认计时和电平变化，停止后回听。试录独立于关卡和磁带，关闭即清空。如果已授权仍没有音频，等页面返回重试状态，按需切换输入设备。
- 使用键盘时，Tab 或 Shift+Tab 移动焦点，空格或回车操作按钮。调谐、天线和电平均可用方向键调节。

## 从案例到应用

C3 目录下的 `example/level.json`、`example/layout.json`、`verification/solution.json`、`verification/acceptance.json` 是一套原生教材，当前为修订 1。标准作者包可复建和验证。启动器没有向作者包增加扩展接口，应用脚本和媒体不能作为普通关卡字段导入。C3 的标准导出目标是“录放键试机”，标准导出不请求麦克风。

1. 发行时从[统一清单](../case-index.json)读取 C 系列登记的 ID、修订和种子，校验原生规则、布局、部件绑定及目录模型摘要。构建时生成玩家端脚本和样式，静态文件逐项列入白名单。
2. [scene.ts](scene.ts) 根据同一份绑定还原模型、关节和命中面，复用工坊模拟、透视镜头、射线拾取和手势控制。透视投影上的圆环仅标记能拾取的部件，不扩大命中区域。真实接触、转镜或缩放后要按当下画面重新取点。
3. [app.ts](app.ts) 每个固定步推进模拟。C3 只在内存副本中隔开原生试机终局，按音频播放位置判断任务。辅助交互也走同一组控件，禁止从 UI 直接改写计数、就绪或机械保持位。
4. C3 的[应用面板](../c3-radio/app/panel.ts)用 HTML 按钮与滑条操作同一套机械控件。若更换模型，重新核查绑定、关节端点、天线起手点、仓内位置及镜头遮挡。
5. 作者包的解法、验收用例及本页下的浏览器检查都不装进玩家站点。模型作者、原始链接、许可和运行库声明可在“作品与素材”查看。三维磁带是本关生成的几何与标签。六段离线中文音轨使用同一位虚构主持人的 Sound 配音。

## 改编时要同步哪些参数

原生配置决定动作、信号与原生判胜。应用直接读模拟状态，另画状态栏、提示和成功卡。更改原生 `outputs` 或 `onWin` 的文字时，应用界面不会自动跟着变。

| 改动 | 原生作品先核对 | 独立应用再核对 |
|---|---|---|
| C3 音源或节目 | `stops`、旋钮映射、噪声目标和机械试停 | [应用改编清单](../c3-radio/app/README.md#改编前先确定改哪一层)列出节目表、字幕、收听时间段、面板及音频资源清单 |
| 机身尺寸或取景 | 布局倍率、关节原始单位、`framing` 范围及 `orbit.views` | [scene.ts](scene.ts) 给应用增加全景，C3 还增加桌上磁带视角。`resizeShots` 按可用画布和 `spans` 重算特写倍率。桌面和窄屏都要重新核对起手点 |

## 判断一次验证能证明什么

- **作者包回放**　从[原生复建步骤](../README.md#在空白作者包中复现原例)运行 `check` 和 `verified`。C3 覆盖六个按键、音源和仓门，另按 `verification.manual` 实操调频、音量、麦克风旋钮和天线。
- **离开与重进**　录音时点击左上角返回选关，再进入收录机。确认媒体轨道全部结束，仓内未装带，留言带恢复空白。与同页重开的结果分别记录。
- **应用回归**　按[验收设计](TESTING.md)在本站复查手势、音源切换、换带、录放和键盘操作。研发侧的浏览器检查使用可控输入或虚拟设备，检查脚本不随教学包提供。验证特定麦克风、真实听感和手机操作还需在相应设备上试录、回听和触控。

## 复查与独立站点

先在换带、调台、倒带时核对面板与实物位置，再选“用示例留言练习”走完流程。需要验证本人录音时，另开一局，经授权后录一句不同的话，确认计时前进、停止、倒带和回听都有效。记录使用的输入方式。示例留言不能证明麦克风可用。

<!-- source -->

在工程根目录运行。选择未使用的输出目录。检查应用 TypeScript 时使用当前工坊依赖，根工程的 `npm run check` 另行运行。

```powershell
node workshop/node_modules/typescript/bin/tsc -p reference-library/c-series/tsconfig.json --pretty false
node reference-library/c-series/play.mjs --check
node reference-library/c-series/play.mjs --out .cache/c-player-01
node --test reference-library/c3-radio/app/audio.test.mjs
```

`--check` 只在内存中装配。使用 `--out` 时仅生成供玩家访问的静态文件，需由本机 HTTP 服务提供。麦克风需要浏览器允许的安全来源。测试脚本使用本机 Edge 无头运行，麦克风测试只用虚拟输入。先按[验收设计](TESTING.md)理解观察项，然后保持上面的试玩服务运行，在另一个终端执行。

```powershell
$site = 'http://127.0.0.1:4286/'
node reference-library/c-series/checks/source-switch.mjs $site .cache/c3-source-01
node reference-library/c-series/checks/physical.mjs $site .cache/c3-parts-01
node reference-library/c-series/checks/radio.mjs $site .cache/c3-session-01
node reference-library/c-series/checks/microphone.mjs $site .cache/c3-microphone-01
node reference-library/c-series/checks/keyboard.mjs $site .cache/c-keys-01
```

<!-- /source -->

- [音源切换](checks/source-switch.mjs) 检查双向跨档、预览与取消、录放状态和小屏底部按钮位置。
- [机身操作](checks/physical.mjs) 拖动实物部件，核查关节、频道和输出。
- [完整录放](checks/radio.mjs) 用虚拟音源检查节目播放、录音、倒带、回听和设备释放。
- [浏览器采集](checks/microphone.mjs) 让无头 Edge 使用合成 WAV 和临时权限，直接走浏览器的 `getUserMedia`。比对录入与回放的声音，并另测权限拒绝、静音、无数据时切换采集路径、释放和重试。
- [键盘流程](checks/keyboard.mjs) 检查无效入口回到选关、键盘选中 C3、操作收录机并完成声音来信。

验收记录和临时站点都留在测试写区。浏览器模拟触摸与虚拟音源无法证明实体手机手感或真人录音质量。
