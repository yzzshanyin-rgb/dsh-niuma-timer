# TOP1 性能记录

环境、版本和基线 SHA 见[宿主兼容性](compatibility.md)。Web 采样在 macOS arm64 的 AC 供电状态、DSH 0.2.2-rc.5 和 Chrome 158.0.8127.108 下，用隔离配置、全模式胶囊和合成薪资。启动参数不继承 Playwright 禁用后台节流的默认开关。

`scripts/top1-perf.mjs` 在同一设备依序采样插件关闭、基线包开启、候选包开启，每种三次。核心计算和插件工厂同步调用用 Node VM 计时。原生宿主交互从点击起计到下一绘制帧，每轮开关详情 50 次。CDP 的 TaskDuration 和 GC 后 heap 是整个会话 renderer 的统计，不能精确归因于插件。浏览器只统计可识别的插件共享时钟回调。

## 三轮短时探测

| 指标 | 关闭插件 | 1.9.1 | 1.9.2 候选 |
| --- | --- | --- | --- |
| 核心计算 P95 | — | 0.053 ms | 0.061 ms |
| 同步工厂初始化 P95 | — | 0.080 ms | 0.060 ms |
| 详情开关 3 轮 P95 | — | 34.1 / 34.1 / 34.2 ms | 34.0 / 34.2 / 34.1 ms |
| 前台 renderer CPU 中位数 | 0.164% | 0.498% | 0.367% |
| 前台 3 秒内共享时钟回调 | 0 | 每轮 3 次 | 每轮 3 次 |
| 前台大于 50 ms 的长任务 | 0 | 0 | 0 |

原始计数和 GC 后堆采样见 [top1-performance-smoke.jsonl](top1-performance-smoke.jsonl)。工厂数据不包含宿主启动、挂载或数据读取。短时 CPU 差异的噪声无法用于正式门槛判断。

## 阶段状态

正式性能门槛为 **BLOCKED**。已归档的首次探测在无头 Chromium 中保持页面可见，前台只有 3 秒，堆观测只有 5 秒。正式验收需要每种情景分别做 3 轮，每轮包含 10 分钟前台、10 分钟实际后台和 30 分钟堆观察，共约 7.5 小时采样。长期内存、CPU 预算、设置交互、生命周期保留堆和长任务归因仍需核对。

后续通过 Chrome 独立用户配置启动有窗口浏览器，再用 Playwright 1.62.1 的 CDP 默认上下文连接，关闭 Playwright 的默认覆盖项。关闭插件的三轮准备检查均观察到同窗标签切换的 `visible → hidden → visible`，也记录到了实际后台样本。一次前台采样中途变为 `hidden`，被标记为 BLOCKED。该次尝试在 1.9.1 第一轮未恢复到可见状态。独立运行最终版 `preflight` 时，关闭插件的第一轮进入真实后台，但未恢复到可见状态，因此提前退出。记录见 [top1-performance-headed-probe.jsonl](top1-performance-headed-probe.jsonl)。

## 复测命令

准备两个经过校验的 tarball、支持 `connectOverCDP(..., { noDefaults: true })` 的 Playwright，以及可以固定供电和窗口状态的独立桌面机器。向脚本传入实际 DSH CLI 和 Chromium 可执行路径。先运行 `preflight`，核对三种配置均出现同窗标签的真实可见性变化。

```sh
DSH_CLI=/path/to/dsh CHROMIUM_EXECUTABLE=/path/to/chromium NIUMA_PERF_HEADED=1 \
  node scripts/top1-perf.mjs /path/to/1.9.1.tgz /path/to/1.9.2.tgz preflight

DSH_CLI=/path/to/dsh CHROMIUM_EXECUTABLE=/path/to/chromium NIUMA_PERF_HEADED=1 \
  node scripts/top1-perf.mjs /path/to/1.9.1.tgz /path/to/1.9.2.tgz full > top1-full.jsonl
```

正式模式使用有窗口的独立浏览器。运行期间保持机器唤醒，避免切换应用、锁屏或覆盖测试窗口，并固定供电和其他负载。若页面未转换到所需状态或采样中途改变可见性，脚本保留诊断并以非零状态退出。最终验收还需要结合真实宿主的设置交互、30 次原生挂载/卸载后的保留堆及长任务归因逐项核对。
