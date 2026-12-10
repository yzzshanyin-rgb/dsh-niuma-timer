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

正式性能门槛为 **BLOCKED**。当前记录是前台 3 秒、堆观测 5 秒的探测，不能代替 10 分钟前台、10 分钟实际后台及 30 分钟堆观察。无头 Chromium 把切至另一标签页后的原测试页继续标为可见，按后台场景记录为 BLOCKED。原生长任务阈值、长期泄漏与 CPU 预算仍需用正式采样验证。

## 复测命令

准备两个独立 tarball，使用项目已有的 Playwright 开发环境。向脚本传入实际 DSH CLI 和 Chromium 可执行路径。建议在能验证标签页真实转入后台的隔离机器运行。

```sh
DSH_CLI=/path/to/dsh CHROMIUM_EXECUTABLE=/path/to/chromium NIUMA_PERF_HEADED=1 \
  node scripts/top1-perf.mjs /path/to/1.9.1.tgz /path/to/1.9.2.tgz full > top1-full.jsonl
```

正式模式每轮依序等待 600 秒前台、600 秒后台、1800 秒 GC 后堆观察。若页面未真正转后台，脚本记录 BLOCKED。运行期间固定供电和其他负载。长期运行、原生挂载循环以及探测中无法归因的长任务须结合结果核对，不能用零采样或探测结果判 PASS。
