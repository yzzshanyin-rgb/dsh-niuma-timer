# TOP1 稳定性验收清单

基线 `875055a05f590d28d493c59762d648a9c927aa26`，版本 1.9.1，工作区干净。源码即发布产物。DSH 通过 `client.js` 注册原生输入区插槽，`index.js` 是服务端入口。配置使用 IndexedDB `dsh-niuma-timer.data` 的 schema 2（config、meta），通知使用独立 `dsh-niuma-timer.reminders/fired`，主动加班使用本地旧键 `dsh-niuma-timer.overtime.v1`。

| 需求 | 状态 | 证据 |
| --- | --- | --- |
| STB-01 | PASS | 基线 SHA、环境、25 项单测和两条检查原始输出，Web 与 Desktop 使用隔离配置。 |
| STB-02 | PASS | STB-T01–04 覆盖上班、午休、下班、月末、年末、闰日、异常薪资、无工作日、回拨重算及补发窗口。 |
| STB-03 | PASS | STB-T05、T08 覆盖原样备份、未来 schema、并发冲突、事务回滚、配额和读盘拒绝后重试、IndexedDB 版本切换。 |
| STB-04 | PASS | STB-T06 覆盖单活动、双窗开始与停止、冲突、配额失败、刷新恢复及跨日失效。原生 Web 复测停止失败并重试。 |
| STB-05 | PASS（自动流程） | 三窗竞争、有效时间、共享账本失败降级、配置复核及拒绝权限的面板提示。系统实际送达列在宿主矩阵。 |
| STB-06 | PASS（已验证生命周期） | 30 轮共享时钟订阅清理、30 轮原生重载、50 轮详情开关，核对胶囊、样式和 portal。macOS Desktop 在启用、停用、重新启用后分别验证原生新会话和本机流式发送，实际语言切换通过。既有会话来回切换和 Web 本机发送仍待验证。 |
| STB-07 | PASS | 注入布局与渲染故障，故障局部隔离，复制诊断仅含白名单，重试后原生胶囊恢复。 |
| STB-08 | BLOCKED | 见[真实宿主矩阵](compatibility.md)。 |
| STB-09 | BLOCKED | 已采到真实 Chromium 后台数据，并验证脚本拒收可见性变化的采样。见[性能记录](performance-baseline.md)，长时门槛未验收。 |
| STB-10 | PASS（所测表面） | 原生 Web 隐藏金额时检查输入、详情和可访问性树，诊断白名单与插件外网请求观察。 |

维护者于 2026-12-10 允许跳过 STB-08、STB-09 已知阻塞并继续开发。两项仍保留 BLOCKED，已有测量和宿主证据的口径不变。

## 验证入口

基线原始输出见 [baseline-1.9.1.txt](baseline-1.9.1.txt)。候选包含 15 个打包文件，sha512 为 `1f8fd727771eb9dec8cd78b7fb33ee412835fee0bd3f566a9700e16bce494a7ccb7ea157887620f92d34e7d3fc45ce516069263624e1e4b149d23f601317097c`。29 项单测、1 条包检查和 1 组 Chromium 集成回归通过。原始输出见 [top1-candidate-tests.txt](top1-candidate-tests.txt)。完整测试使用 `npm run test:all`，构建入口以现有零构建交付为准，执行 `node --check client.js`、`npm run check:version`、`npm pack --dry-run`。当前项目没有构建产物生成步骤。

## 数据回退

配置 schema 2 和现有 store 原样保留。加班继续采用同一天的单活动语义，数据库 `meta/overtime-active` 记录活动或空活动和版本。旧键不再是候选版的权威数据。回到 1.9.1 前关闭全部新版窗口并备份数据，另行核对旧加班键，避免它在同一天恢复已停止的活动。较新的配置或数据库版本进入保护及错误状态，出错时先保留数据。
