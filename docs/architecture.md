# 客户端架构

`src/client-entry.js` 装配插件实例。`npm run build` 使用锁定的 esbuild 生成 `client.js`。生成文件保留 `window.__ModuleLoader__.load({ id, factory(require) })` 入口。DSH 通过传入的 resolver 提供 React 和可选的 ReactDOM，槽位仍是 `conversation.input.dock`。服务端入口为 `index.js`，包清单和宿主 manifest 仍由 `package.json` 定义。

```mermaid
flowchart TD
  Entry["client-entry.js"] --> Host["host · DSH、语言、通知和主题"]
  Entry --> UI["ui · 胶囊、设置、详情和浮层"]
  Entry --> Services["services · 共享时钟、事务、提醒和加班"]
  UI --> Core["core · 日期、配置、计算与判定"]
  Services --> Core
  Host --> Locale["locale · 中文与英文 UI 字典"]
  Host --> Core
```

| 模块 | 职责 |
| --- | --- |
| `core/date.js`、`calendar.js` | 本地日期键、日期验证、工作日覆盖、当月工作日和已过工作日。 |
| `core/schedule.js`、`income.js` | 旧版单班次及午休的时间轴和进度，由 `timelineOf(config, date)` 计算。 `compute(config, date, timeline?, calendar?)` 返回现有收入指标和不可用原因。 |
| `core/config.js`、`overtime.js`、`reminder.js` | 配置缺省和规范化、主动加班的当日有效性、提醒时间窗口及下一次唤醒。计算显式接收数据和时间。 |
| `core/access.js`、`ui/hooks/config-sync.js` | 主库与提醒库各自重验。首读及重验时隐藏金额。常规重验保留编辑器和写入流程，数据库失信、版本变化及卸载会使旧写入回调失效。事务开始时重新判断访问能力。 |
| `core/schedule-draft.js`、`services/history-impact.js` | 从不可变基线生成净差异，预演和提交共用校验。确认只引用日期和选择，事务内重新计算全部快照。 |
| `services/storage.js`、`database.js` | 管理 IndexedDB 连接、迁移和按字段冲突，成功读取和保存等到事务完成。 |
| `services/clock.js`、`reminder-service.js`、`overtime-service.js` | 每个启用的插件实例只有一套调度资源。加班沿用配置事务，提醒沿用独立共享账本。 |
| `host/adapter.js`、`notifications.js`、`theme.js` | 宿主依赖和注册、语言订阅、通知能力以及主题探测。 |
| `ui/` | 应用用户操作、渲染预估、设置、日历与诊断。共享时钟继续驱动预估，输入字段和日历只读相关状态，保留草稿和聚焦逻辑。 |
| `locale/` | `src/locale/strings.js` 管理 UI 双语字典。公开的 `locale/*.json` 保持 DSH 包元数据格式。 |

配置数据库在 TOP4 升至 IndexedDB 结构版本 2，`config/current` 仍使用 schema 3。排班由 `core/roster-config.js` 规范化，由 `core/roster.js` 统一求值。旧字段为简单表单及兼容调用派生，持久化以 `schedule` 为准。升级保留原配置、`meta/backup-schema-2` 和提醒账本。[TOP3 验收记录](qa/top3-checklist.md)

`dailyRecords` 按计划日查询，待归档记录使用 `pendingAtMs` 索引。`overtimeRecords` 按归属日和开始时间查询。`meta/overtime-active` 保留唯一活动或最小停止标记，`meta/history-state` 保存采集代次及清空后的当前日期抑制信息。配置提交会先归档到期草稿。结束加班会在同一事务中写确认记录和停止标记。应用只在打开、恢复、配置提交和边界时核对快照。历史界面按月读取，每次按需加载 50 条加班段。[TOP4 验收记录](qa/top4-checklist.md)

## 构建和验证

使用 `npm ci` 安装锁定的开发依赖。更新源码后运行 `npm run build`，并把生成文件与源码一起提交。`npm run check:build` 重新生成并逐字节比较。`npm run test:unit` 覆盖源码和包清单，`npm run test:all` 还在 Chromium 检查实际存储、生命周期及发布入口。`npm pack --dry-run` 同时执行版本和产物检查。

本地打包只包含 `package.json` 白名单文件。测试服务在独立构建入口中注入依赖，正式产物仅包含项目源码和 DSH 的加载调用。升级前关闭同一 profile 下的旧窗口。回退前另行备份最新数据，并在隔离副本核对旧版是否理解分渠道回执、停止结果和手动封存。禁止用旧快照覆盖新增记录。[TOP2 验收记录](qa/top2-checklist.md)

## 1.12.4 的数据约束

- 主库版本 2、提醒库版本 1、配置 schema 3 和活动 schema 2 保持不变。数据库版本变更会关闭旧连接并通知订阅者。正常配置快照不携带原件，显式导出时核对修订号和故障源。
- 停止加班时核对活动标识、修订号、采集代次和预计处理方式。同一事务保存停止回执和可选加班记录。后续活动及清空操作使旧回执失效。
- 提醒库使用 `[day, kind]` 与 `[day, 'system:'+kind]`。版本 2 横幅回执只说明已入队。系统回执仅说明调用结果。旧布尔值和无渠道版本的已展示回执按两渠道消费。系统调用、主库读取和提醒库提交不具有跨库原子性。展示后提交失败保留租约，仅可用回执替换自己的有效租约。补写限频 15 秒，其他窗口的有效租约不覆盖。共享账本不可用时只在前台校验后显示本地横幅。
- 工作台冻结原配置，日期覆盖只按发生变化的键提交。封存旧计划使用 `manualKeep`，按新计划归档使用 `replanned`。确认前到期的原计划先独立结算。归档计划不随再次编辑发生变化。
- 历史月表按归属日、开始时刻和记录 ID 组成的完整键分批，每批最多 256 条。只读事务内累计日合计。切月取消过时请求，明细仍按 50 条分页。
- 测试专用的 React 与 React DOM 版本相同，组件测试通过测试入口向发布产物注入依赖。上线前的验证范围及未验项见 [开发记录](qa/1.12.4-nt.md)。
