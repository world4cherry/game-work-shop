# 小小物境 · 会动的部件

三关都可以从选关页进入。想研究关节和信号配置，先从[参考库](../README.md)选择原生关卡。想试试下拖泵头、点亮壶底红灯、收听节目或录下自己的留言，运行本页的独立应用。

## 本机试玩

使用根工程约定的 Node.js 24、npm 11 和已安装的工坊依赖。在研发工程根目录启动。

```powershell
node reference-library/c-series/play.mjs
```

打开 [选关页](http://127.0.0.1:4286/)。启动器只监听本机，使用其他端口时可加 `--port 4287` 并同步调整链接。服务在启动时装配，改完源码要重启。退出服务用 Ctrl+C。首次进入每关需加载对应模型。推荐支持 WebGL 2 与 Web Audio 的桌面浏览器，直接用文件协议打开 HTML 不能运行。

| 试玩 | 玩法 | AI 作者先看 | 应用层补充 |
|---|---|---|---|
| [C1 双泵配方](http://127.0.0.1:4286/#c1) | 按高粉瓶两次、矮青瓶一次，松手后等回弹。两瓶顺序任意 | [C1 教材](../c1-pumps/README.md)讲分实例计数、按放取消、限额和回位 | [下拖手势](../c1-pumps/app/press.ts)允许按住泵头向下拖过行程再松手，横向拖离可取消 |
| [C2 合盖再通电](http://127.0.0.1:4286/#c2) | 在壶盖外缘起手，沿弧线合严并松手。点手柄开关，再看底座的红窗 | [C2 教材](../c2-kettle/README.md)讲铰链、端点吸合、开关、互锁和连续 36 步 | [lamp.ts](../c2-kettle/app/lamp.ts)只读取 `powerOn`，给当前壶身红窗的材质副本和局部光源调亮度 |
| [C3 给电台的声音来信](http://127.0.0.1:4286/#c3) | 开仓装橙带，播放预告。拨到 RADIO 松手，调台并抬天线。回到 TAPE 换绿带，录音、停止、倒带、回听 | [C3 机械练习](../c3-radio/README.md)讲六键联动、滑动门、分档旋转、调谐和程序噪声 | [应用教材](../c3-radio/app/README.md)讲实际换带、四个模拟电台、本局录音、字幕和媒体结算 |

- 拖空白处转镜，滚轮、双指或加减按钮缩放。用“全景”还原视角，进度保留。切关或点圆箭头会重开，本局录音随之清除。说明和署名可以在试玩中打开。
- 在「音源」近景按住 FUNCTION 拨片，经过中间档时只显示预览，松手才换音源。离开 TAPE 会停止走带并记住带位。切回后按播放继续，若暂停键还按着，先解除暂停。录音时请先停止录音再切档。
- C3 可直接操作实物，或用辅助面板微调。橙色预告带只读，绿色带可改录。正式留言要点“允许麦克风并录音”才会请求设备。最多录 20 秒，留言只在本局内存中，不上传。录制中切到后台或打开说明会取消本次录音，已存留言不受影响。可以选“用示例留言练习”，通关卡会明确标注。音轨随本地站点提供，无需联网。
- [直接试录麦克风](http://127.0.0.1:4286/?mic=1#c3)，也可以在 C3 的帮助里点“试录麦克风”。点“开始试录”后再说话，确认计时和电平变化，停止后回听。试录独立于关卡和磁带，关闭即清空。如果已授权仍没有音频，等页面返回重试状态，按需切换输入设备。
- 使用键盘时，Tab 或 Shift+Tab 移动焦点，空格或回车操作按钮。C1、C2 聚焦画面中的部件控制区会出现键盘辅助。C2 左右键微调壶盖，End 合盖，Home 开盖。C3 调谐、天线和电平均可用方向键调节。

## 从案例到应用

每个目录下的 `example/level.json`、`example/layout.json`、`verification/solution.json`、`verification/acceptance.json` 是一套原生教材，三关均为修订 1。标准作者包可分别复建和验证。启动器没有向作者包增加扩展接口，应用脚本和媒体不能作为普通关卡字段导入。C3 的标准导出目标是“录放键试机”，标准导出不请求麦克风。

1. [play.mjs](play.mjs) 只取三个指定 ID、修订和种子，校验原生规则、布局、部件绑定及目录模型摘要。它用本工程的依赖生成玩家端脚本和样式，静态文件逐项列入白名单。
2. [scene.ts](scene.ts) 根据同一份绑定还原模型、关节和命中面，复用工坊模拟、透视镜头、射线拾取和手势控制。透视投影上的圆环仅标记能拾取的部件，不扩大命中区域。真实接触、转镜或缩放后要按当下画面重新取点。
3. [app.ts](app.ts) 每个固定步推进模拟。C1、C2 的计数和判胜只看工坊信号和结算事件。C1 还在指针释放时检查下压方向。C3 只在内存副本中隔开原生试机终局，按音频播放位置判断任务。辅助交互也走同一组控件，禁止从 UI 直接改写计数、就绪或机械保持位。
4. C1、C2 的 [keyboard.ts](keyboard.ts) 把键盘操作转换为控件的按下、移动、松手或取消。C3 的[应用面板](../c3-radio/app/panel.ts)用 HTML 按钮与滑条操作同一套机械控件。若更换模型，重新核查绑定、关节端点、灯窗材质、天线起手点、仓内位置及每个镜头的遮挡。
5. 作者包的解法、验收用例及本页下的浏览器检查都不装进玩家站点。模型作者、原始链接、许可和运行库声明可在“作品与素材”查看。三维磁带是本关生成的几何与标签。六段离线中文音轨使用同一位虚构主持人的 Sound 配音。

## 改编时要同步哪些参数

原生配置决定动作、信号与原生判胜。应用直接读模拟状态，另画状态栏、提示和成功卡。更改原生 `outputs` 或 `onWin` 的文字时，应用界面不会自动跟着变。

| 改动 | 原生作品先核对 | 独立应用再核对 |
|---|---|---|
| C1 配额 | 计数上限、可用区间、目标值、色点、正解和差一步预期 | [app.ts](app.ts) 的 `c12Panel`、`drawC12` 仍按 2＋1 展示。同步[文案](ui.ts)、完成提示和验证步骤 |
| C2 角度或时间 | 初始姿态、吸合区、使能条件和 `hold.seconds` | [键盘滑条](keyboard.ts) 的 −70° 到 0°、开盖提示、0.6 秒的进度换算和说明。若换壶，还要重查[红窗材质](../c2-kettle/app/lamp.ts) |
| C3 音源或节目 | `stops`、旋钮映射、噪声目标和机械试停 | [应用改编清单](../c3-radio/app/README.md#改编前先确定改哪一层)列出节目表、字幕、收听时间段、面板及音频资源清单 |
| 机身尺寸或取景 | 布局倍率、关节原始单位、`framing` 范围及 `orbit.views` | [scene.ts](scene.ts) 给应用增加全景，C3 还增加桌上磁带视角。`resizeShots` 按可用画布和 `spans` 重算特写倍率。桌面和窄屏都要重新核对起手点 |

## 判断一次验证能证明什么

- **作者包回放**　从[原生复建步骤](../README.md#在空白作者包中复现原例)运行 `check` 和 `verified`。C1、C2 的四个部件都有回放。C3 覆盖六个按键、音源和仓门，另按 `verification.manual` 实操调频、音量、麦克风旋钮和天线。
- **额外边界复核**　单步检查 [C1 回程](../c1-pumps/README.md#验证与复用)的第 11、12 步。[C2 开关取消](../c2-kettle/README.md#怎样验证)分两种起点。原验收设计中的“取消都不亮”指起初断电。通电后再次按住并滑出，红窗仍亮，计时从头开始。这两项应单独记录。
- **应用回归**　下面的浏览器脚本在独立站点检查手势、灯窗像素、音源切换、换带、录放和键盘操作。录音使用可控输入或虚拟设备。验证特定麦克风、真实听感和手机操作还需在相应设备上试录、回听和触控。

## 复查与独立站点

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
node reference-library/c-series/checks/pumps-kettle.mjs $site .cache/c12-01
node reference-library/c-series/checks/pump-gesture.mjs $site .cache/c1-drag-01
node reference-library/c-series/checks/source-switch.mjs $site .cache/c3-source-01
node reference-library/c-series/checks/physical.mjs $site .cache/c3-parts-01
node reference-library/c-series/checks/radio.mjs $site .cache/c3-session-01
node reference-library/c-series/checks/microphone.mjs $site .cache/c3-microphone-01
node reference-library/c-series/checks/keyboard.mjs $site .cache/c-keys-01
```

- [泵头和水壶](checks/pumps-kettle.mjs) 核对受控步数、真实时间操作、红窗像素和转镜。
- [泵头下拖](checks/pump-gesture.mjs) 检查两瓶、三类视角、不同拖动距离下的按放、取消、回弹和计数。
- [音源切换](checks/source-switch.mjs) 检查双向跨档、预览与取消、录放状态和小屏底部按钮位置。
- [机身操作](checks/physical.mjs) 拖动实物部件，核查关节、频道和输出。
- [完整录放](checks/radio.mjs) 用虚拟音源检查节目播放、录音、倒带、回听和设备释放。
- [浏览器采集](checks/microphone.mjs) 让无头 Edge 使用合成 WAV 和临时权限，直接走浏览器的 `getUserMedia`。比对录入与回放的声音，并另测权限拒绝、静音、无数据时切换采集路径、释放和重试。
- [键盘流程](checks/keyboard.mjs) 只用 Tab、方向键等浏览器输入走完三关。

验收记录和临时站点都留在测试写区。浏览器模拟触摸与虚拟音源无法证明实体手机手感或真人录音质量。
