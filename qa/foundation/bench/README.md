# 恒温器性能测试

从研发根目录运行。先安装依赖并构建观测版，需要经过核对的模型目录和本机 Microsoft Edge。脚本在回环地址启动临时服务，为每个工况创建新的浏览器上下文。每次选择新目录，保留已完成的样本以便独立复核。

本专项比较同一恒温器的机身拖动与旋钮操作，单独记录样本和机器环境。它不进入[基础回归](../README.md)的 413 项，也不代表作者制关难度或手机性能。

## 建立基线

在拟作为基线的版本中执行。以下示例使用默认的 `workshop/dist-test` 构建。运行前将输出目录替换成未使用过的路径。

```powershell
node qa/foundation/benchmark.mjs .cache/bench/base 1 whole
node qa/foundation/bench/review.mjs .cache/bench/base
```

第二个参数指每个工况的采样轮数，允许 1 轮或 3 轮。`smoke` 仅检查浏览器链路，复核工具会拒绝短样本。输出包括计划、汇总、夹具、每个工况的原始数据和开局截图。复核时检查镜头、采样长度、绘制连续性和输入后的首次可见变化。

## 采样口径

- 固定 Cozy 恒温器 `cozy-home/thermostat@1`，GLB 为 320,072 字节，部件绑定为 `actuator → dial`。GLB、部件描述、测试关卡、美术配置和播放器文件摘要见 plan.json。正交相机、平行构图、1280 × 720、DPR 1，逐次核对相同的投影矩阵和开局中心。
- 预热 3 秒后各测 60 秒。静止组保持不动。拖动组按下鼠标，沿屏幕水平方向往返，振幅 75 CSS 像素，周期 4 秒。重开组在每个 3 秒窗口中间点击重开一次，共 20 次。
- 帧时以相邻前台 requestAnimationFrame 时间戳之差计算。重开期间也持续采样。P95 按升序第 ⌈0.95 × 样本数⌉ 个值计算。每帧逻辑步数由 tick 差得到，无法由此推断独立逻辑 CPU 耗时。
- 拖动延迟从 PointerEvent.timeStamp 到第一次已经收到该输入、推进了物理步、物体中心投影发生变化且可见的绘制记录。合帧只保留最后一个输入。结果不包含硬件触摸采集、GPU 出帧或显示器扫描时间。
- Playwright 的 `response` 同时覆盖 HTTP 和内嵌贴图的 blob URL。原始 `requests` 和 `measuredRequests` 包含两种请求。按 Resource Timing 与响应路径交叉核对后，采用 review.mjs 的 `httpStartup` 和 `httpWindow`。缓存禁用，传输量为 Resource Timing 的 transferSize 之和。
- 内存采用浏览器调试接口在采样前后强制回收后的 JS 堆读数，含观测版保留的历史帧、输入和采样数组。监听器为整页计数。音源指已创建且未销毁的 Web Audio 音源节点，默认静音场景无法验证播放中音源的释放。

## 同机复测

在待测版本中单独构建观测目录。以下命令假设同机基线目录为 `.cache/bench/base`。每组运行 3 轮，包含静止、拖动、重开三个工况。

```powershell
Push-Location workshop
node node_modules/vite/bin/vite.js build --mode observe --outDir ../.cache/bench/dist
Pop-Location
node qa/foundation/benchmark.mjs .cache/bench/dial 3 dial .cache/bench/dist
node qa/foundation/benchmark.mjs .cache/bench/whole 3 whole .cache/bench/dist
node qa/foundation/bench/compare.mjs .cache/bench/base .cache/bench/dial .cache/bench/whole
node qa/foundation/bench/steps.mjs .cache/bench/dial .cache/bench/base .cache/bench/steps
```

- 旋钮组应命中 `actuator → dial`、`knob`、`horizontalDrag`。左右水平拖动控制 ±90° 以内的旋钮姿态，驱动局部灯光和进度条。首次可见变化要求锚点偏移至少 0.001 CSS 像素且角度改变。review.mjs 用每帧网格世界矩阵反算角度，用校准锚点和镜头矩阵独立重投影，核对机身静止和两项反馈比例。两向转动必须各超过 50°。
- 整机组使用与基线相同的关卡、布局、导航和 GLB。若中心命中旋钮，改从模型中心上方 24 CSS 像素的外壳抓取，保持振幅、周期和镜头不变。检查输入归属于机身。
- compare.mjs 重新核算全部原始数据，校验机器、浏览器、显卡、投影、文件摘要、观测构建一致性。三轮各自判定拖调帧时 P95 ≤ 33.3 ms、输入可见变化 P95 ≤ 100 ms，每轮重开 20 次后整页监听和未销毁音源数须回到本轮初值。默认静音，播放中的音源释放须单独核验。任一复测预算失败时命令返回非零。
- steps.mjs 读两份关卡，均用当前版本的 Node、Vite SSR 生产模式和 Rapier，分别测静止与持续拖调。每轮先跑 1,200 步，再用高精度单调时钟记录 3,600 次 `sim.step()` 同步调用的耗时。每个工况保留 3 轮原始纳秒数组。模拟按 1/60 秒固定步长连续执行，不等待墙钟。计时排除输入传递与预处理、首次创建、绘制、显示，不能代替浏览器帧时或端到端延迟。两组都使用当前版本的引擎。

此基线只覆盖单模型桌面环境，不能推断手机、收音机或多模型关卡性能。观测构建大小和作者包安装体积单列。
