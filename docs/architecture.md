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
| `services/storage.js`、`database.js` | 管理 IndexedDB 连接、迁移和按字段冲突，成功读取和保存等到事务完成。 |
| `services/clock.js`、`reminder-service.js`、`overtime-service.js` | 每个启用的插件实例只有一套调度资源。加班沿用配置事务，提醒沿用独立共享账本。 |
| `host/adapter.js`、`notifications.js`、`theme.js` | 宿主依赖和注册、语言订阅、通知能力以及主题探测。 |
| `ui/` | 应用用户操作、渲染预估、设置、日历与诊断。共享时钟继续驱动预估，输入字段和日历只读相关状态，保留草稿和聚焦逻辑。 |
| `locale/` | `src/locale/strings.js` 管理 UI 双语字典。公开的 `locale/*.json` 保持 DSH 包元数据格式。 |

配置数据库在 TOP4 升至 IndexedDB 结构版本 2，`config/current` 仍使用 schema 3。排班由 `core/roster-config.js` 规范化，由 `core/roster.js` 统一求值。旧字段为简单表单及兼容调用派生，持久化以 `schedule` 为准。升级保留原配置、`meta/backup-schema-2` 和提醒账本。[TOP3 验收记录](qa/top3-checklist.md)

`dailyRecords` 按计划日查询，待归档记录使用 `pendingAtMs` 索引。`overtimeRecords` 按归属日和开始时间查询。`meta/overtime-active` 保留唯一活动或最小停止标记，`meta/history-state` 保存采集代次及清空后的当前日期抑制信息。配置提交会先归档到期草稿。结束加班会在同一事务中写确认记录和停止标记。应用只在打开、恢复、配置提交和边界时核对快照。历史界面按月读取，每次按需加载 50 条加班段。[TOP4 验收记录](qa/top4-checklist.md)

## 构建和验证

使用 `npm ci` 安装锁定的开发依赖。更新源码后运行 `npm run build`，并把生成文件与源码一起提交。`npm run check:build` 重新生成并逐字节比较。`npm run test:unit` 覆盖源码和包清单，`npm run test:all` 还在 Chromium 检查实际存储、生命周期及发布入口。`npm pack --dry-run` 同时执行版本和产物检查。

本地打包只包含 `package.json` 白名单文件。测试服务在独立构建入口中注入依赖，正式产物仅包含项目源码和 DSH 的加载调用。从 schema 3 回退时需先备份当前 profile，再使用支持 schema 3 的兼容版本，或从旧格式备份恢复后启动旧版。[TOP2 验收记录](qa/top2-checklist.md)
