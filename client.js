/**
 * dsh-niuma-timer — Client half (browser)
 *
 * 牛马费用计时器 · 手帐风格：输入月薪与上下班时间，实时显示今天已挣多少、
 * 本月累计预估显示在输入框上方（`conversation.input.dock`）。
 *
 * Contract: `{ inject: ['slots'], apply(ctx) }`. The factory is side-effect
 * free; styles are installed inside `apply` through `ctx.effect` so unloading
 * the plugin removes them. React comes from the shell's module table, no other
 * Harness client package is imported. Settings live in IndexedDB with the legacy localStorage value retained for recovery.
 */
window.__ModuleLoader__.load({
  id: 'dsh-niuma-timer',
  factory(require) {
    var React
    try { React = require('react') } catch (e) { /* Host does not expose React. */ }
    React = React || {}
    var h = React.createElement
    // `react-dom` is a public seed module of the web client. The expanded panel is
    // portalled to <body> so it can float above the composer without taking any
    // space in the dock; when the module is absent we fall back to rendering it
    // in place (still position:fixed, still measured from the chip).
    var ReactDOM = null
    try {
      var domCandidate = require('react-dom')
      if (domCandidate && typeof domCandidate.createPortal === 'function') { ReactDOM = domCandidate }
    } catch (e) { ReactDOM = null }

    // ---------- constants ----------
    var CLIENT_VERSION = '1.9.2'
    var STORE_KEY = 'dsh-niuma-timer.v1'
    var OVERTIME_KEY = 'dsh-niuma-timer.overtime.v1'
    var OVERTIME_RECORD = 'overtime-active'
    var OVERTIME_SIGNAL = OVERTIME_KEY + '.revision'
    var DEFAULTS = {
      salary: 12000,
      start: '09:00',
      end: '18:00',
      breakStart: '12:00',
      breakMin: 60,
      // ---- 工作日覆盖：'YYYY-MM-DD' -> 'work' | 'rest'，未记录的日子按星期默认规则 ----
      overrides: {},
      // ---- 首次使用引导：'none'（还没走过）| 'done'（已完成）| 'skipped'（稍后设置） ----
      onboard: 'none',
      // ---- 迷你仪表盘显示设置 ----
      mode: 'full',        // 'mini' | 'full' | 'fun'
      hideMoney: false,    // 隐藏所有金额，只留工作进度
      hidden: false,       // 一键隐藏胶囊（留一个极小的恢复点）
      place: 'center',     // 'left' | 'center' | 'right'
      density: 'cozy',     // 'compact' | 'cozy'
      // ---- 外观主题：'auto'（跟随系统）| 'light' | 'dark' ----
      theme: 'auto',
      fields: {
        amount: true,
        progress: true,
        month: true,
        status: true,
        remain: true,
        rate: false
      },
      // ---- 下班保护（默认全关，三项独立） ----
      notify: {
        preEnd: false,     // 计划下班前提醒一次
        lead: 10,          // 提前几分钟：5 | 10 | 15 | 30
        atEnd: false,      // 到点提醒一次
        overtime: false    // 面板显示距计划下班已过去多久
      }
    }

    /** 显示模式与字段：顺序即渲染顺序。 */
    var MODES = ['mini', 'full', 'fun']
    var CHIP_FIELDS = {
      mini: ['amount', 'progress'],
      full: ['amount', 'progress', 'month', 'status', 'rate'],
      fun: ['amount', 'remain']
    }
    var FIELD_LABELS = {
      amount: 'fieldAmount', progress: 'fieldProgress', month: 'fieldMonth',
      status: 'fieldStatus', remain: 'fieldRemain', rate: 'fieldRate'
    }
    var FIELD_HINTS = { status: 'statusHint', remain: 'remainHint', rate: 'rateHint' }
    var MONEY_FIELDS = ['amount', 'month', 'rate']
    var PLACES = ['left', 'center', 'right']
    var DENSITIES = ['compact', 'cozy']
    var THEMES = ['auto', 'light', 'dark']
    var LEADS = [5, 10, 15, 30]
    var ONBOARD = ['none', 'done', 'skipped']
    var OV_KINDS = ['work', 'rest']

    /** 合并保存的配置：深拷贝 DEFAULTS（fields / notify 是嵌套对象，不能共享引用）。 */
    function cloneDefaults() {
      var out = {}
      for (var k in DEFAULTS) {
        var v = DEFAULTS[k]
        if (v && typeof v === 'object') {
          out[k] = {}
          for (var f in v) { out[k][f] = v[f] }
        } else {
          out[k] = v
        }
      }
      return out
    }

    /** Host context captured in `apply`, read by the components for locale. */
    var LOCALE_NS = 'dsh-niuma-timer'
    var localeService = null
    var translate = null

    var STR = {
      zh: {
        chipName: "牛马费",
        chipPreview: "胶囊预览",
        fieldPrivacyHint: "关闭隐藏金额后可调整金额字段。",
        statusHint: "到点和加班状态始终显示。",
        remainHint: "仅计划下班前显示。",
        rateHint: "仅在工作时段且可计算时显示。",
        panelReminder: "面板提醒：{state}",
        reminderOn: "已开启",
        reminderOff: "已关闭",
        systemReminder: "系统通知：{state}",
        permissionGranted: "已允许",
        permissionDefault: "未授权",
        permissionDenied: "已阻止",
        permissionUnavailable: "当前环境不支持",
        reminderAvailability: "插件页面运行时才能检查提醒。后台标签页可能延迟。系统通知还取决于浏览器和操作系统设置。",
        testReminder: "发送测试提醒",
        testMessage: "测试提醒 · 下班提醒显示正常",
        testRequested: "已请求系统通知，请查看系统通知中心。",
        testUnavailable: "本次仅显示面板提醒。系统通知：{state}。",
        testFailed: "系统通知发送失败，面板提醒已显示。",
        estimateBasis: "计算依据",
        basisSalary: "当前月薪",
        basisDaysElapsed: "已过去的工作日",
        basisTimeToday: "今日已计入的计划工时",
        fixSettings: "完善基础设置",
        fixWorkdays: "调整工作日",
        calendarMonth: "{y} 年 {m} 月",
        calendarPrev: "上个月",
        calendarNext: "下个月",
        calendarCurrent: "回到本月",
        calendarMulti: "多选日期",
        calendarPicked: "已选 {n} 天",
        calendarOverrides: "本月已手动调整 {n} 天",
        calendarClear: "清除本月调整",
        calendarConfirm: "将清除 {month} 的全部手动调整，恢复默认星期规则。",
        calendarConfirmAction: "确认清除",
        calendarCancel: "退出多选",
        calendarAbort: "取消",
        calendarSaved: "已更新 {n} 天",
        otSaveFailed: "加班状态未保存。请重试。",
        otConflict: "另一窗口已更新加班状态，请查看最新状态。",
        estimateNote: "按当前月薪和计划工作日、工时折算，非实际到账工资。",
        recalcNote: "更改配置会重新计算当月预估值，过去日期不会保留旧估值。",
        otStart: "我还在工作 · 开启加班计时",
        otStop: "结束加班",
        otConfirmed: "已确认持续 {n} 分钟",
        otStarted: "加班计时已开启",
        otStopped: "加班计时已结束",
        chipLabel: "今日预估",
        chipToday: '今日 {p}%',
        chipMonth: "本月累计预估 {v}",
        title: "今日收入预估",
        stWorking: '打工中',
        stBreak: '午休中',
        stOff: "已到计划下班时间",
        stOvertime: "加班计时中",
        stIdle: "尚未上班",
        stRest: '休息日',
        perSec: "每秒预估 +{v} 元",
        capped: "今日预估已封顶",
        workedLine: '已工作 {a} · 剩余净工时 {b}',
        idleLine: '还没开工 · {t} 开始计费',
        restLine: '今天休息，牛马费暂停累计',
        progress: '完成 {p}%',
        remain: '距计划下班 {t}',
        underMinute: '不到 1 分钟',
        finished: "计划工时已完成",
        dayPay: "预估日薪",
        hourPay: "预估时薪",
        secPay: "预估秒薪",
        monthTotal: "本月累计预估",
        monthRatio: "本月预估为月薪的 {p}%",
        dots: '工作日打卡',
        edit: '基础设置',
        close: '收起来',
        salaryLabel: '月薪（元，到手）',
        startLabel: '上班时间',
        endLabel: '下班时间',
        breakStartLabel: '午休开始',
        breakMinLabel: '午休时长（分钟）',
        workdaysLabel: '当月工作日（自动统计）',
        save: '存下来',
        saved: '存好了',
        cfgSetup: '未设置 · 设置工资',
        cfgSample: '查看示例预览',
        cfgSession: '仅本次会话预览，示例金额与排班不会保存。',
        cfgInvalid: '部分配置需要修复。有效字段已保留，正式预估和提醒暂不可用。',
        diagUnavailable: '插件暂时不可用',
        diagCopy: '复制诊断',
        diagCopied: '诊断已复制',
        diagMaskedPay: '留空保留，填写仅用于修改',
        cfgUnsupported: '配置来自较新的版本。请使用支持该配置的插件版本。',
        cfgCorrupt: '无法读取配置，原始数据已保留。',
        storageUnavailable: '本地存储不可用。当前内容仅供查看，设置暂无法保存。',
        cfgRetry: '重试读取',
        cfgRetrySave: '重试保存',
        cfgRetryConfirm: '确认重试上一次未保存的修改？',
        cfgBackup: '导出原始备份',
        cfgBackupConfirm: '原始备份可能包含明文薪资。确认下载到本机？',
        cfgReset: '重置设置',
        cfgReplace: '确认放弃当前配置？如需保留，请先导出原始备份。',
        cfgNewer: '另一个窗口保存了新版本。你的草稿仍保留。',
        cfgConflict: '以下设置已在另一个窗口更改：',
        cfgLoadLatest: '加载最新',
        cfgKeepMine: '保留我的修改',
        cfgConfirmOverwrite: '确认将你的修改应用到刚看到的版本？',
        remLocalOnly: '共享提醒账本暂不可用，当前仅本窗口去重。',
        errSalary: '月薪须大于 0、不超过 10,000,000 元，最多两位小数',
        errTime: '上下班时间要填完整（例如 09:00）',
        errOrder: '下班时间要晚于上班时间',
        errBreak: '午休开始要在上下班之间',
        errBreakEnd: '午休结束不能晚于下班，请缩短时长',
        errNet: '扣掉午休后没有工作时间了',
        errBreakMin: '午休时长须为非负分钟数',
        unitH: '小时',
        unitM: '分',

        // ---- 迷你仪表盘 ----
        mode: '显示方案',
        modeMini: '极简',
        modeFull: '完整',
        modeFun: '趣味',
        modeMiniHint: '一行数字 + 进度',
        modeFullHint: '金额、进度条、本月与状态',
        modeFunHint: '大金额 + 状态章 + 文案',
        remainBadge: '距离解放还有 {t}',
        themeLabel: '外观主题',
        themeAuto: '跟随系统',
        themeLight: '浅色',
        themeDark: '深色',
        fbSaved: '设置已保存',
        errSave: '保存失败，修改尚未保存。请重试。',
        fbThemeAuto: '已切换为跟随系统',
        fbThemeLight: '已切换为浅色模式',
        fbThemeDark: '已切换为深色模式',
        fbModeMini: '已切换为极简模式',
        fbModeFull: '已切换为完整模式',
        fbModeFun: '已切换为趣味模式',
        fbMoneyHidden: '金额已隐藏',
        fbMoneyShown: '金额显示已恢复',
        fbNotifyOn: '提醒已开启',
        fbNotifyOff: '提醒已关闭',
        fbChipHidden: '胶囊已隐藏，点击右下角的小圆点恢复',
        fbChipShown: '胶囊已恢复',
        densityLabel: '显示密度',
        densityCompact: '紧凑',
        densityCozy: '舒适',
        placeLabel: '胶囊位置',
        placeLeft: '靠左',
        placeCenter: '居中',
        placeRight: '靠右',
        fieldsLabel: '显示哪些数字',
        fieldAmount: '今日预估',
        fieldProgress: '今日进度',
        fieldMonth: '本月累计预估',
        fieldStatus: '日常状态章',
        fieldRemain: '距计划下班',
        fieldRate: '每秒预估',
        hideMoneyLabel: '隐藏金额',
        hideChipLabel: '隐藏胶囊',
        hideChipHint: '隐藏后右下角会出现一个小圆点，点它回来',
        showChip: '恢复牛马费胶囊',
        displayTitle: '显示偏好',

        // ---- V1.4 设置分区 / 月历 / 预览 / 引导 / 未保存保护 ----
        sectBasic: '基础设置',
        sectDisplay: '显示偏好',
        sectNotify: '下班保护',
        sectBasicNote: '影响收入与工作时长的数据。改完必须点「保存」才会生效。',
        sectDisplayNote: '只控制界面怎么显示，修改后立即生效，不影响底层薪资数据。',
        sectNotifyNote: '沿用现有提醒能力，修改后立即生效。',
        needsSave: '需要保存',
        instantSave: '修改后立即生效',
        unsaved: '未保存',
        leaveTitle: '有未保存的修改',
        leaveBody: '现在离开会丢掉这些改动。',
        leaveStay: '继续编辑',
        leaveDiscard: '放弃修改',
        leaveSave: '保存并离开',

        calTotal: '当月工作日 {n} 天',
        calNote: '默认周一至周五为工作日；节假日及调休日可手动调整，不联网、不自动同步官方日历。',
        calWork: '工作日',
        calRest: '休息日',
        calCustom: '已手动调整',
        calSetWork: '设为工作日',
        calSetRest: '设为休息日',
        calReset: '恢复默认',
        calWd: '一|二|三|四|五|六|日',

        pvTitle: '实时预览',
        pvBadge: '预估 · 未保存',
        pvWorkdays: '当月工作日',
        pvNet: '每日净工时',
        pvDayPay: "预估日薪",
        pvHourPay: "预估时薪",
        pvSecPay: "预估秒薪",
        pvNeedValid: "请完善薪资与排班设置。",
        pvZeroDays: "当前月份无工作日，无法估算收入。",
        pvHidden: '金额已隐藏',

        obTitle: '先把你的情况填一下',
        obLead: '默认值仅供示例。填入月薪和排班即可预览，保存后配置留在当前浏览器。',
        obFinish: '完成设置',
        obLater: '稍后设置',
        obCalHint: '当月默认按周一至周五识别工作日；节假日和调休可以在「基础设置」里逐日调整。',
        obSampleBadge: '示例数据',
        moneyHiddenNote: '金额已隐藏（可在「显示偏好」里恢复）',
        offLineHid: "今日计划工时已完成",

        // ---- 今日时间轴（只读） ----
        tlTitle: '今日时间轴',
        tlStart: '上班',
        tlEnd: '下班',
        tlBreak: '午休',
        tlBefore: '尚未上班',
        tlAfter: "已到计划下班时间",
        tlNoSchedule: '时间还没配全',
        tlNeedTimes: '在「改数据」里填上上下班时间，这里才会画出今天的时间轴。',
        tlProgress: '已工作 {a} / 计划 {b}',

        // ---- 下班保护 ----
        notifyTitle: '下班保护',
        preEndLabel: '下班前提醒',
        leadLabel: '提前',
        lead5: '5 分',
        lead10: '10 分',
        lead15: '15 分',
        lead30: '30 分',
        atEndLabel: '到点提醒',
        overtimeLabel: "计划时间超时显示",
        overtimeHint: "显示当前时间与计划下班时间的差值，仅供参考。",
        notifyNote: '三项默认关闭、可单独开关；同一提醒每天最多一次。不记录你的实际下班时间，也不算加班收入。',
        otJustNow: "距计划下班时间已过去不到 1 分钟",
        otOvertime: "距计划下班时间已过去 {n} 分钟",
        remPreEnd: '还有 {t} 就到计划下班时间',
        remAtEnd: '到计划下班时间了（{t}）'
      },
      en: {
        chipName: "Niuma Timer",
        chipPreview: "Capsule preview",
        fieldPrivacyHint: "Turn off Hide amounts to edit amount fields.",
        statusHint: "Planned end and overtime status always appear.",
        remainHint: "Shown before the planned end time.",
        rateHint: "Shown during work hours when an estimate is available.",
        panelReminder: "In-app reminders: {state}",
        reminderOn: "On",
        reminderOff: "Off",
        systemReminder: "System notifications: {state}",
        permissionGranted: "Allowed",
        permissionDefault: "Not authorized",
        permissionDenied: "Blocked",
        permissionUnavailable: "Unsupported here",
        reminderAvailability: "Reminders are checked while the plugin page is running. Background tabs may delay them. System notifications also depend on browser and OS settings.",
        testReminder: "Send test reminder",
        testMessage: "Test reminder · In-app reminder displayed",
        testRequested: "System notification requested. Check your notification center.",
        testUnavailable: "Only the in-app reminder was shown. System notifications: {state}.",
        testFailed: "System notification failed. The in-app reminder was shown.",
        estimateBasis: "How it’s calculated",
        basisSalary: "Current monthly pay",
        basisDaysElapsed: "Elapsed workdays",
        basisTimeToday: "Planned time counted today",
        fixSettings: "Complete basic settings",
        fixWorkdays: "Adjust workdays",
        calendarMonth: "{y}/{m}",
        calendarPrev: "Previous month",
        calendarNext: "Next month",
        calendarCurrent: "Back to current month",
        calendarMulti: "Select multiple dates",
        calendarPicked: "{n} days selected",
        calendarOverrides: "Manual overrides this month: {n}",
        calendarClear: "Clear this month’s overrides",
        calendarConfirm: "Clear all overrides for {month} and restore the default weekday schedule.",
        calendarConfirmAction: "Confirm clear",
        calendarCancel: "Exit multi-select",
        calendarAbort: "Cancel",
        calendarSaved: "Updated {n} dates",
        otSaveFailed: "The overtime status was not saved. Try again.",
        otConflict: "Another window changed overtime. Review the latest status.",
        estimateNote: "Estimates use current monthly pay, planned workdays and hours. They do not represent actual payments.",
        recalcNote: "Changes recalculate this month’s estimates, including past dates.",
        otStart: "Still working · Start overtime timer",
        otStop: "Stop overtime timer",
        otConfirmed: "Confirmed for {n} min",
        otStarted: "Overtime timer started",
        otStopped: "Overtime timer stopped",
        chipLabel: "Est. today",
        chipToday: 'today {p}%',
        chipMonth: "Month-to-date est. {v}",
        title: "Estimated income today",
        stWorking: 'on the clock',
        stBreak: 'lunch break',
        stOff: "Past planned end",
        stOvertime: "Overtime timer active",
        stIdle: "Before work",
        stRest: 'day off',
        perSec: "Est. +¥{v}/s",
        capped: "Today’s estimate is capped",
        workedLine: 'Worked {a} · {b} of work time left',
        idleLine: 'Not started · billing begins at {t}',
        restLine: 'Day off — nothing is accruing',
        progress: '{p}% done',
        remain: '{t} until planned end',
        underMinute: 'less than 1 minute',
        finished: "Planned hours complete",
        dayPay: "Est. day pay",
        hourPay: "Est. hourly pay",
        secPay: "Est. pay per second",
        monthTotal: "Month-to-date estimate",
        monthRatio: "Estimated {p}% of monthly pay",
        dots: 'Workday check-in',
        edit: 'Edit',
        close: 'Close',
        salaryLabel: 'Monthly pay (net, CNY)',
        startLabel: 'Start',
        endLabel: 'End',
        breakStartLabel: 'Break starts',
        breakMinLabel: 'Break length (min)',
        workdaysLabel: 'Workdays (auto)',
        save: 'Save',
        saved: 'Saved',
        cfgSetup: 'Not set up · Set pay',
        cfgSample: 'Open sample preview',
        cfgSession: 'This preview is for this session only. Sample pay and hours will not be saved.',
        cfgInvalid: 'Some settings need repair. Valid fields are retained. Estimates and scheduled reminders are paused.',
        diagUnavailable: 'Plugin temporarily unavailable',
        diagCopy: 'Copy diagnostics',
        diagCopied: 'Diagnostics copied',
        diagMaskedPay: 'Leave blank to keep the saved amount',
        cfgUnsupported: 'These settings require a newer plugin version.',
        cfgCorrupt: 'Settings could not be read. The original data has been retained.',
        storageUnavailable: 'Local storage is unavailable. You can view settings but cannot save them right now.',
        cfgRetry: 'Retry reading settings',
        cfgRetrySave: 'Retry save',
        cfgRetryConfirm: 'Retry the previous unsaved changes?',
        cfgBackup: 'Export original backup',
        cfgBackupConfirm: 'The backup may contain pay in plain text. Download it to this device?',
        cfgReset: 'Reset settings',
        cfgReplace: 'Discard the current settings? Export the original backup first if you need a copy.',
        cfgNewer: 'Another window saved newer settings. Your draft has been kept.',
        cfgConflict: 'Another window changed these settings:',
        cfgLoadLatest: 'Load latest',
        cfgKeepMine: 'Keep my changes',
        cfgConfirmOverwrite: 'Apply your changes to the version you just reviewed?',
        remLocalOnly: 'Shared reminder storage is unavailable. Reminders are deduplicated only in this window.',
        errSalary: 'Enter monthly pay above zero and up to CNY 10,000,000, with up to two decimal places',
        errTime: 'Fill in both start and end times (for example 09:00)',
        errOrder: 'End time must be after start time',
        errBreak: 'Break must start between start and end',
        errBreakEnd: 'Shorten the break so it ends by the planned end time',
        errNet: 'No working time left after the break',
        errBreakMin: 'Break duration must be a non-negative number of minutes',
        unitH: 'h',
        unitM: 'm',

        // ---- mini dashboard ----
        mode: 'Layout',
        modeMini: 'Minimal',
        modeFull: 'Full',
        modeFun: 'Playful',
        modeMiniHint: 'one figure plus progress',
        modeFullHint: 'amount, bar, month and status',
        modeFunHint: 'big amount, badge, caption',
        remainBadge: '{t} until freedom',
        themeLabel: 'Theme',
        themeAuto: 'System',
        themeLight: 'Light',
        themeDark: 'Dark',
        fbSaved: 'Settings saved',
        errSave: "Couldn't save. Your changes aren't saved yet. Please try again.",
        fbThemeAuto: 'Switched to system theme',
        fbThemeLight: 'Switched to light mode',
        fbThemeDark: 'Switched to dark mode',
        fbModeMini: 'Switched to Minimal mode',
        fbModeFull: 'Switched to Full mode',
        fbModeFun: 'Switched to Playful mode',
        fbMoneyHidden: 'Amounts hidden',
        fbMoneyShown: 'Amounts shown again',
        fbNotifyOn: 'Reminder on',
        fbNotifyOff: 'Reminder off',
        fbChipHidden: 'Chip hidden. Use the dot in the bottom-right corner to restore it.',
        fbChipShown: 'Chip restored',
        densityLabel: 'Density',
        densityCompact: 'Compact',
        densityCozy: 'Cozy',
        placeLabel: 'Chip position',
        placeLeft: 'Left',
        placeCenter: 'Center',
        placeRight: 'Right',
        fieldsLabel: 'Which figures to show',
        fieldAmount: "Today's estimate",
        fieldProgress: "Today's progress",
        fieldMonth: 'Month-to-date estimate',
        fieldStatus: 'Work status badge',
        fieldRemain: 'Time until planned end',
        fieldRate: 'Estimate per second',
        hideMoneyLabel: 'Hide amounts',
        hideChipLabel: 'Hide the chip',
        hideChipHint: 'A small dot stays in the bottom-right corner — click it to bring the chip back',
        showChip: 'Restore work-yield chip',
        displayTitle: 'Display',

        // ---- V1.4 sections / calendar / preview / onboarding / unsaved guard ----
        sectBasic: 'Basic',
        sectDisplay: 'Display',
        sectNotify: 'End of day',
        sectBasicNote: 'Data that drives earnings and working hours. Changes apply only after you press Save.',
        sectDisplayNote: 'Interface only — takes effect immediately and never touches your salary data.',
        sectNotifyNote: 'Same reminder features as before; changes apply immediately.',
        needsSave: 'needs saving',
        instantSave: 'applies immediately',
        unsaved: 'Unsaved',
        leaveTitle: 'Unsaved changes',
        leaveBody: 'Leaving now will discard them.',
        leaveStay: 'Keep editing',
        leaveDiscard: 'Discard',
        leaveSave: 'Save and leave',

        calTotal: '{n} workdays this month',
        calNote: 'Mon–Fri count as workdays by default; mark holidays and make-up days yourself. No network, no official calendar sync.',
        calWork: 'Workday',
        calRest: 'Rest day',
        calCustom: 'manually set',
        calSetWork: 'Set workday',
        calSetRest: 'Set rest day',
        calReset: 'Reset to default',
        calWd: 'M|T|W|T|F|S|S',

        pvTitle: 'Live preview',
        pvBadge: 'estimated · unsaved',
        pvWorkdays: 'Workdays',
        pvNet: 'Net hours',
        pvDayPay: "Est. day pay",
        pvHourPay: "Est. hourly pay",
        pvSecPay: "Est. per second",
        pvNeedValid: "Complete your pay and schedule settings.",
        pvZeroDays: "No workdays this month. Earnings cannot be estimated.",
        pvHidden: 'Amounts hidden',

        obTitle: 'Set up your own numbers first',
        obLead: "The defaults are examples. Enter your pay and schedule to preview estimates. Saved settings stay in this browser.",
        obFinish: 'Finish setup',
        obLater: 'Later',
        obCalHint: 'Mon–Fri count as workdays this month; adjust holidays and make-up days day by day under Basic.',
        obSampleBadge: 'Sample data',
        moneyHiddenNote: 'Amounts hidden (restore them under Display)',
        offLineHid: "Today’s planned hours are complete",

        // ---- today's timeline (read-only) ----
        tlTitle: "Today's hours",
        tlStart: 'Start',
        tlEnd: 'End',
        tlBreak: 'Break',
        tlBefore: 'Not started yet',
        tlAfter: "Past planned end",
        tlNoSchedule: 'Times incomplete',
        tlNeedTimes: "Fill in your start and end times under Edit to draw today's timeline.",
        tlProgress: '{a} worked / {b} planned',

        // ---- end-of-day guard ----
        notifyTitle: 'End of day',
        preEndLabel: 'Warn before the end time',
        leadLabel: 'Lead',
        lead5: '5m',
        lead10: '10m',
        lead15: '15m',
        lead30: '30m',
        atEndLabel: 'Remind at the end time',
        overtimeLabel: "Show time past planned end",
        overtimeHint: "Shows the time elapsed since the planned end, for reference.",
        notifyNote: 'All three are off by default and toggle independently; each reminder fires at most once a day. Your actual clock-out time is never recorded, and overtime never counts as earnings.',
        otJustNow: "Less than 1 min past planned end",
        otOvertime: "{n} min past planned end",
        remPreEnd: '{t} until your planned end time',
        remAtEnd: 'Planned end time reached ({t})'
      }
    }

    function tr(locale, key, vars) {
      var dict = STR[locale] || STR.zh
      var s = dict[key] !== undefined ? dict[key] : (STR.zh[key] !== undefined ? STR.zh[key] : key)
      if (vars) {
        s = s.replace(/\{(\w+)\}/g, function (m, k) {
          return vars[k] !== undefined ? vars[k] : m
        })
      }
      return s
    }

    function readLocale() {
      var lang = localeService ? localeService.getLocale().active
        : typeof document !== 'undefined' ? document.documentElement.lang : ''
      return /^zh(?:-|$)/i.test(lang || '') ? 'zh' : 'en'
    }

    // ---------- storage ----------
    function oneOf(value, allowed, fallback) {
      return allowed.indexOf(value) >= 0 ? value : fallback
    }

    var DATA_DB = 'dsh-niuma-timer.data'
    var DATA_SIGNAL = DATA_DB + '.revision'
    var clock = { now: function () { return Date.now() } }

    function blankConfig() {
      return Object.assign(cloneDefaults(), { salary: '' })
    }

    function isObject(value) {
      return !!value && typeof value === 'object' && !Array.isArray(value)
    }

    var configEnums = { mode: MODES, place: PLACES, density: DENSITIES, theme: THEMES, onboard: ONBOARD }

    function configSnapshot(saved, revision, raw) {
      var cfg = blankConfig()
      var issues = []
      Object.keys(cfg).forEach(function (key) {
        if (!Object.prototype.hasOwnProperty.call(saved, key)) { return }
        var value = saved[key]
        if (key === 'salary') {
          cfg.salary = validSalary(value) ? Number(value) : ''
          if (!validSalary(value) && !(value === '' && saved.onboard !== 'done')) { issues.push(key) }
        } else if (key === 'breakMin') {
          cfg[key] = validBreakDuration(value) ? Number(value) : ''
          if (cfg[key] === '') { issues.push(key) }
        } else if (key === 'start' || key === 'end' || key === 'breakStart') {
          cfg[key] = validTime(value) || key === 'breakStart' && value === '' ? value : ''
          if (cfg[key] !== value) { issues.push(key) }
        } else if (key === 'overrides') {
          cfg.overrides = readOverrides(value)
          if (!isObject(value) || Object.keys(cfg.overrides).length !== Object.keys(value).length) { issues.push(key) }
        } else if (key === 'fields' || key === 'notify') {
          if (!isObject(value)) { issues.push(key); return }
          Object.keys(cfg[key]).forEach(function (field) {
            if (!Object.prototype.hasOwnProperty.call(value, field)) { return }
            var item = value[field]
            if (field === 'lead' ? LEADS.includes(Number(item)) : typeof item === 'boolean') {
              cfg[key][field] = field === 'lead' ? Number(item) : item
            } else { issues.push(key + '.' + field) }
          })
        } else if (configEnums[key] ? configEnums[key].includes(value) : typeof value === 'boolean') {
          cfg[key] = value
        } else { issues.push(key) }
      })

      if (revision === 0 && saved.onboard !== 'skipped') {
        // Legacy users with valid saved schedules predate the onboarding marker.
        if (!Object.prototype.hasOwnProperty.call(saved, 'start')) { cfg.start = '' }
        if (!Object.prototype.hasOwnProperty.call(saved, 'end')) { cfg.end = '' }
        cfg.onboard = 'done'
      }
      if (cfg.onboard === 'skipped') { cfg.salary = '' }
      var scheduleIssue = cfg.onboard === 'done' ? validateDraft(cfg) : ''
      if (scheduleIssue) {
        var field = draftErrorField(scheduleIssue, timelineOf(cfg, new Date(clock.now())))
        if (!issues.includes(field)) { issues.push(field) }
      }
      var state = issues.length ? 'invalid' : cfg.onboard === 'done' ? 'valid' : 'empty'
      return { cfg: cfg, state: state, revision: revision, issues: issues, raw: raw }
    }

    function readLegacyConfig() {
      var raw
      try { raw = localStorage.getItem(STORE_KEY) }
      catch (e) { return { cfg: blankConfig(), state: 'unavailable', revision: 0 } }
      return parseLegacyConfig(raw)
    }

    function parseLegacyConfig(raw) {
      if (raw === null) { return { cfg: blankConfig(), state: 'empty', revision: 0, raw: null } }
      try {
        var saved = JSON.parse(raw)
        if (isObject(saved)) { return configSnapshot(saved, 0, raw) }
      } catch (e) { /* Preserve the original value for recovery. */ }
      return { cfg: blankConfig(), state: 'corrupt', revision: 0, raw: raw }
    }

    function validDateKey(key) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key.slice(0, 4) === '0000') { return false }
      var date = new Date(key + 'T00:00:00.000Z')
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key
    }

    function readOverrides(raw) {
      var out = {}
      if (!isObject(raw)) { return out }
      Object.keys(raw).forEach(function (key) {
        if (validDateKey(key) && OV_KINDS.includes(raw[key])) { out[key] = raw[key] }
      })
      return out
    }

    function database(name, createStores) {
      var opening
      return {
        open: function () {
          if (opening) { return opening }
          var requestPromise = new Promise(function (resolve, reject) {
            var request = indexedDB.open(name, 1)
            var blocked = false
            request.onupgradeneeded = function () { createStores(request.result) }
            request.onerror = function () { reject(request.error) }
            request.onblocked = function () { blocked = true; reject(new Error('IndexedDB upgrade blocked')) }
            request.onsuccess = function () {
              var db = request.result
              if (blocked) { db.close(); return }
              function clear() { if (opening === requestPromise) { opening = null } }
              db.onclose = clear
              db.onversionchange = function () { db.close(); clear() }
              resolve(db)
            }
          })
          opening = requestPromise
          requestPromise.catch(function () { if (opening === requestPromise) { opening = null } })
          return requestPromise
        },
        close: function () {
          if (opening) { opening.then(function (db) { db.close() }, function () {}) }
          opening = null
        }
      }
    }

    var configDB = database(DATA_DB, function (db) {
      db.createObjectStore('config')
      db.createObjectStore('meta')
    })

    function openConfigTransaction(db, mode, operate, includeOvertime) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(['config', 'meta'], mode)
        var store = tx.objectStore('config')
        var meta = tx.objectStore('meta')
        var record = store.get('current')
        var migration = meta.get('migration')
        var overtimeRequest = includeOvertime ? meta.get(OVERTIME_RECORD) : null
        var result
        var failure
        tx.oncomplete = function () { resolve(result) }
        tx.onabort = function () { reject(failure || tx.error || new Error('Configuration transaction aborted')) }
        var lastRead = overtimeRequest || migration
        lastRead.onsuccess = function () {
          try {
            var value = record.result
            var previous = migration.result
            var current
            if (value !== undefined) {
              if (Number.isSafeInteger(value?.schemaVersion) && value.schemaVersion !== 2) {
                current = { cfg: blankConfig(), state: 'unsupported', revision: 0, raw: JSON.stringify(value), authoritative: true }
              } else if (!isObject(value) || value.schemaVersion !== 2 || !Number.isSafeInteger(value.revision) ||
                  value.revision < 1 || !isObject(value.payload)) {
                current = { cfg: blankConfig(), state: 'corrupt', revision: 0, raw: JSON.stringify(value), authoritative: true }
              } else {
                current = configSnapshot(value.payload, value.revision, JSON.stringify(value.payload))
                current.authoritative = true
              }
            } else if (previous && previous.state === 'reset') {
              current = { cfg: blankConfig(), state: 'empty', revision: previous.revision, authoritative: true }
            } else if (previous && previous.state === 'needs-repair') {
              current = parseLegacyConfig(previous.raw)
              current.revision = previous.revision
              current.authoritative = true
            } else {
              current = readLegacyConfig()
            }
            function save(cfg, state) {
              var revision = current.revision + 1
              var marker = { state: state, sourceVersion: 1, revision: revision }
              if (state === 'needs-repair') {
                // Preserve the original value for export and repair without treating it as valid config.
                marker.raw = current.raw
                meta.put(marker, 'migration')
                return Object.assign({}, current, { revision: revision, authoritative: true })
              }
              if (state === 'reset') { store.delete('current') }
              else { store.put({ schemaVersion: 2, revision: revision, updatedAt: clock.now(), payload: cfg }, 'current') }
              meta.put(marker, 'migration')
              return Object.assign(configSnapshot(cfg, revision, state === 'reset' ? null : JSON.stringify(cfg)), { authoritative: true })
            }
            result = includeOvertime ? operate(current, overtimeRequest.result, function (activity) {
              meta.put(activity, OVERTIME_RECORD)
            }) : operate(current, save)
          } catch (error) { failure = error; tx.abort() }
        }
      })
    }

    async function loadConfig(migrate) {
      var db = await configDB.open()
      return openConfigTransaction(db, migrate ? 'readwrite' : 'readonly', function (current, save) {
        if (!migrate || current.authoritative || current.state === 'unavailable') { return current }
        var state = current.state === 'invalid' || current.state === 'corrupt' ? 'needs-repair' : 'migrated'
        return save(current.cfg, state)
      })
    }

    function patchEntries(patch) {
      return Object.keys(patch).flatMap(function (key) {
        if (key === 'overrides' || key === 'fields' || key === 'notify') {
          return Object.keys(patch[key]).map(function (field) { return [key, field, patch[key][field]] })
        }
        return [[key, null, patch[key]]]
      })
    }

    function patchValue(cfg, key, field) {
      return field === null ? cfg[key] : (cfg[key][field] ?? null)
    }

    async function commitPatch(patch, baseRev, baseValues, recovery) {
      var db = await configDB.open()
      return openConfigTransaction(db, 'readwrite', function (current, save) {
        if (current.state === 'unsupported') { return { status: 'blocked', current: current } }
        var entries = patchEntries(patch)
        var changedSource = current.state === 'corrupt' || baseValues.state === 'corrupt' ||
          current.revision === 0 && baseRev === 0
        var conflicts = entries.filter(function ([key, field, wanted]) {
          var latest = patchValue(current.cfg, key, field)
          return latest !== patchValue(baseValues.cfg, key, field) && latest !== wanted
        }).map(function ([key, field]) { return field === null ? key : key + '.' + field })
        if (changedSource && current.raw !== baseValues.raw && (recovery || current.state === 'corrupt' || baseValues.state === 'invalid')) {
          conflicts.push('config')
        }
        if (recovery && current.revision !== baseRev && !conflicts.includes('config')) { conflicts.push('config') }
        if (conflicts.length) { return { status: 'conflict', current: current, fields: conflicts } }
        if (current.state === 'unavailable' || current.state === 'corrupt' && !recovery ||
            current.state === 'invalid' && !recovery) { return { status: 'blocked', current: current } }
        if (recovery === 'reset') { return { status: 'saved', current: save(blankConfig(), 'reset') } }
        var next = mergeCfg(current.cfg, patch)
        var checked = configSnapshot(next, 1)
        if (checked.state === 'invalid' || next.onboard === 'done' && validateDraft(next)) {
          return { status: 'invalid', current: current }
        }
        var changed = entries.some(function ([key, field]) {
          return patchValue(next, key, field) !== patchValue(current.cfg, key, field)
        })
        if (current.authoritative && !changed && !recovery) { return { status: 'saved', current: current } }
        return { status: 'saved', current: save(next, 'migrated') }
      })
    }

    // ---------- 外观主题 ----------
    // 这里只把偏好解析成 'light' / 'dark'，具体颜色全交给 CSS 令牌；
    // 组件自己不判断主题，只把结果写到根节点的 data-nt 上。
    function systemPrefersDark() {
      try {
        if (typeof window === 'undefined' || !window.matchMedia) { return false }
        return window.matchMedia('(prefers-color-scheme: dark)').matches === true
      } catch (e) { return false }
    }

    function resolveTheme(theme, sysDark) {
      var t = oneOf(theme, THEMES, 'auto')
      if (t === 'auto') { return sysDark === true ? 'dark' : 'light' }
      return t
    }

    // The old daily record is still read when upgrading a running profile.
    var FIRE_KEY = 'dsh-niuma-timer.fired.v1'
    var FIRE_STORE = 'fired'
    var reminderDatabase = database('dsh-niuma-timer.reminders', function (db) {
      db.createObjectStore(FIRE_STORE)
    })
    var openReminderDB = reminderDatabase.open
    var ongoingReminders = new Set()
    var localReminders = new Set()
    var pendingLedgerSync = new Set()
    var ledgerSyncInProgress = false
    var reminderSequence = 0
    var lastReminderPruneDay

    function reminderCutoff(day) {
      var parts = day.split('-').map(Number)
      return dateKey(new Date(parts[0], parts[1] - 1, parts[2] - 30))
    }

    function pruneReminderMemory(day) {
      if (day === lastReminderPruneDay) { return }
      lastReminderPruneDay = day
      var cutoff = reminderCutoff(day)
      var ledgers = [localReminders, pendingLedgerSync]
      ledgers.forEach(function (ledger) {
        ledger.forEach(function (key) {
          if (key < cutoff) { ledger.delete(key) }
        })
      })
    }

    function readLegacyFired(day) {
      try {
        var record = JSON.parse(localStorage.getItem(FIRE_KEY))
        if (record && record.day === day) { return record }
      } catch (e) { /* Ignore damaged or unavailable legacy data. */ }
      return {}
    }

    async function updateLedger(day, kind, token, operation, revision) {
      var db = await openReminderDB()
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(FIRE_STORE, 'readwrite')
        var store = tx.objectStore(FIRE_STORE)
        var key = [day, kind]
        var accepted = false
        tx.oncomplete = function () { resolve(accepted) }
        tx.onabort = function () { reject(tx.error || new Error('Reminder transaction aborted')) }

        var cutoff = reminderCutoff(day)
        store.delete(IDBKeyRange.upperBound([cutoff], true))
        var legacy = readLegacyFired(day)
        if (legacy.preEnd === true) { store.put(true, [day, 'preEnd']) }
        if (legacy.atEnd === true) { store.put(true, [day, 'atEnd']) }
        pendingLedgerSync.forEach(function (entry) {
          if (entry.slice(0, 10) >= cutoff) { store.put(true, entry.split(':')) }
        })
        var request = store.get(key)
        request.onsuccess = function () {
          var value = request.result
          var now = clock.now()
          var held = value && value.state === 'claimed' && value.token === token
          if (operation === 'claim' && (value === true || value?.state === 'presented')) {
            accepted = 'presented'
          } else if (operation === 'claim' && !(value?.state === 'claimed' && value.leaseUntil > now)) {
            store.put({ state: 'claimed', token: token, claimedAt: now, leaseUntil: now + 15000, revision: revision }, key)
            accepted = true
          } else if (operation === 'release' && held) {
            store.delete(key)
            accepted = true
          } else if (operation === 'present' && held && value.leaseUntil > now) {
            store.put(Object.assign({}, value, { state: 'presented', presentedAt: now }), key)
            accepted = true
          }
        }
      })
    }

    async function syncPendingLedger(day, storageStatus) {
      if (!pendingLedgerSync.size || ledgerSyncInProgress) { return }
      ledgerSyncInProgress = true
      var pending = Array.from(pendingLedgerSync)
      try {
        await updateLedger(day, 'atEnd', null, 'sync')
        pending.forEach(function (key) { pendingLedgerSync.delete(key) })
        storageStatus(true)
      } catch (e) {
        storageStatus(false)
      } finally {
        ledgerSyncInProgress = false
      }
    }

    async function deliverReminder(candidate, readCandidate, present, storageStatus) {
      var day = candidate.day
      var kind = candidate.kind
      var key = day + ':' + kind
      if (ongoingReminders.has(key) || localReminders.has(key) && !pendingLedgerSync.size) { return }
      ongoingReminders.add(key)
      var token = globalThis.crypto?.randomUUID?.() || Math.random().toString(36) + ':' + (++reminderSequence)
      var shared = true
      var claimed = false
      var synced = Array.from(pendingLedgerSync)
      function matches(latest) {
        return latest && latest.day === day && latest.kind === kind && latest.revision === candidate.revision
      }
      try {
        try {
          claimed = await updateLedger(day, kind, token, 'claim', candidate.revision)
          synced.forEach(function (entry) { pendingLedgerSync.delete(entry) })
          storageStatus(true)
          if (claimed === 'presented') { localReminders.add(key); return }
        } catch (e) {
          shared = false
          storageStatus(false)
          if (readLegacyFired(day)[kind] === true) { localReminders.add(key); return }
          claimed = !localReminders.has(key)
        }
        if (!claimed) { return }
        var latest = await readCandidate()
        if (!matches(latest)) {
          if (shared) { await updateLedger(day, kind, token, 'release') }
          return
        }
        if (shared && !await updateLedger(day, kind, token, 'present')) { return }
        if (shared) { localReminders.add(key) }
        latest = await readCandidate()
        if (matches(latest) && present(latest)) {
          localReminders.add(key)
          if (!shared) { pendingLedgerSync.add(key) }
        }
      } catch (error) {
        if (shared && claimed) {
          await updateLedger(day, kind, token, 'release').catch(function () {})
        }
        storageStatus(false)
      } finally {
        ongoingReminders.delete(key)
      }
    }

    /** 合并更新：浅合并顶层，嵌套对象逐键合并，避免调用方漏字段时丢设置。 */
    function mergeCfg(base, patch) {
      var next = {}
      var k, f
      for (k in base) {
        var bv = base[k]
        if (bv && typeof bv === 'object') {
          next[k] = {}
          for (f in bv) { next[k][f] = bv[f] }
        } else {
          next[k] = bv
        }
      }
      for (var key in patch) {
        if (!Object.prototype.hasOwnProperty.call(next, key)) { continue }
        var pv = patch[key]
        if (pv && typeof pv === 'object' && next[key] && typeof next[key] === 'object') {
          for (var nk in pv) {
            if (!Object.prototype.hasOwnProperty.call(next[key], nk)) { continue }
            var cur = next[key][nk]
            if (typeof cur === 'boolean') { next[key][nk] = pv[nk] === true }
            else if (typeof cur === 'number') { next[key][nk] = Number(pv[nk]) || 0 }
            else { next[key][nk] = pv[nk] }
          }
        } else {
          next[key] = pv
        }
      }
      if (patch && Object.prototype.hasOwnProperty.call(patch, 'overrides')) {
        // 覆盖表按日期逐键合并：值为 null / 其他非法值等于「恢复默认」。
        var ovSrc = base.overrides && typeof base.overrides === 'object' ? base.overrides : {}
        var ovNext = {}
        var ok
        for (ok in ovSrc) { ovNext[ok] = ovSrc[ok] }
        var ovPatch = patch.overrides && typeof patch.overrides === 'object' ? patch.overrides : {}
        for (ok in ovPatch) {
          if (!validDateKey(ok)) { continue }
          if (OV_KINDS.indexOf(ovPatch[ok]) >= 0) { ovNext[ok] = ovPatch[ok] }
          else { delete ovNext[ok] }
        }
        next.overrides = ovNext
      }
      next.overrides = readOverrides(next.overrides)
      next.onboard = oneOf(next.onboard, ONBOARD, 'none')
      next.mode = oneOf(next.mode, MODES, 'full')
      next.place = oneOf(next.place, PLACES, 'center')
      next.density = oneOf(next.density, DENSITIES, 'cozy')
      next.theme = oneOf(next.theme, THEMES, 'auto')
      next.notify.lead = oneOf(Number(next.notify.lead), LEADS, 10)
      next.notify.preEnd = next.notify.preEnd === true
      next.notify.atEnd = next.notify.atEnd === true
      next.notify.overtime = next.notify.overtime === true
      return next
    }

    // ---------- time helpers ----------
    function toSec(hhmm) {
      var parts = String(hhmm || '0:0').split(':')
      var hh = parseInt(parts[0], 10) || 0
      var mm = parseInt(parts[1], 10) || 0
      return hh * 3600 + mm * 60
    }

    function pad2(n) { return n < 10 ? '0' + n : '' + n }

    function splitDur(sec) {
      sec = Math.max(0, Math.floor(sec))
      return { h: Math.floor(sec / 3600), m: Math.floor((sec % 3600) / 60), s: sec % 60 }
    }

    function durTxt(sec, T) {
      var d = splitDur(sec)
      if (d.h > 0) { return d.h + ' ' + T('unitH') + ' ' + d.m + ' ' + T('unitM') }
      return d.m + ' ' + T('unitM')
    }

    function countdownTxt(sec, T) {
      return sec < 60 ? T('underMinute') : durTxt(sec, T)
    }

    function clockTxt(sec) {
      var d = splitDur(sec)
      return pad2(d.h) + ':' + pad2(d.m) + ':' + pad2(d.s)
    }

    function money(n, digits) {
      if (!Number.isFinite(n)) { return '—' }
      var precision = digits === undefined ? 2 : digits
      if (Math.abs(n) < 1e21 && digits !== undefined) { return n.toFixed(precision) }
      return n.toLocaleString('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision })
    }

    function currency(n, digits) {
      return Number.isFinite(n) ? '¥' + money(n, digits) : '—'
    }

    function isWeekend(d) {
      var w = d.getDay()
      return w === 0 || w === 6
    }

    function dateKey(d) {
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
    }

    /**
     * 唯一的日期判定入口 —— 今日状态、当月工作日总数、已过工作日、点阵，
     * 全部只问这一个函数，不允许任何地方再自己写一套 isWeekend 判断。
     * 优先读用户覆盖；没有覆盖才回落到星期默认规则。
     */
    function getDayType(overrides, date) {
      var ov = overrides && overrides[dateKey(date)]
      if (ov === 'work' || ov === 'rest') { return ov }
      return isWeekend(date) ? 'rest' : 'work'
    }

    /** 当月工作日总数：由 getDayType 逐日推导，不存在第二个可编辑的总数来源。 */
    function monthWorkdays(d, overrides) {
      var y = d.getFullYear()
      var m = d.getMonth()
      var days = new Date(y, m + 1, 0).getDate()
      var count = 0
      for (var i = 1; i <= days; i++) {
        if (getDayType(overrides, new Date(y, m, i)) === 'work') { count++ }
      }
      return count
    }

    /** 只看「今天之前」的已过工作日，口径与 monthWorkdays 完全一致。 */
    function workdaysBeforeToday(d, overrides) {
      var count = 0
      for (var i = 1; i < d.getDate(); i++) {
        if (getDayType(overrides, new Date(d.getFullYear(), d.getMonth(), i)) === 'work') { count++ }
      }
      return count
    }

    /** 未做任何覆盖时的默认工作日数，仅用于设置页的说明文案。 */
    function validTime(v) {
      return typeof v === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)
    }

    function hmTxt(sec) {
      var d = splitDur(sec)
      return pad2(d.h) + ':' + pad2(d.m)
    }

    function validBreakDuration(value) {
      return (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') &&
        Number.isSafeInteger(Number(value)) && Number(value) >= 0
    }

    function timelineOf(cfg, now) {
      var hasStart = validTime(cfg.start)
      var hasEnd = validTime(cfg.end)
      var startSec = hasStart ? toSec(cfg.start) : null
      var endSec = hasEnd ? toSec(cfg.end) : null
      var ordered = hasStart && hasEnd && endSec > startSec

      var breakMin = Number(cfg.breakMin)
      var breakStart = validTime(cfg.breakStart) ? toSec(cfg.breakStart) : null
      var scheduleIssue = ''
      if (!hasStart || !hasEnd) { scheduleIssue = 'time' }
      else if (!ordered) { scheduleIssue = 'order' }
      else if (!validBreakDuration(cfg.breakMin)) { scheduleIssue = 'breakMin' }
      else if (breakMin > 0 && (breakStart === null || breakStart < startSec || breakStart >= endSec)) {
        scheduleIssue = 'break'
      } else if (breakMin > 0 && breakStart + breakMin * 60 > endSec) {
        scheduleIssue = 'breakEnd'
      }

      var hasBreak = !scheduleIssue && breakMin > 0
      var bsSec = hasBreak ? breakStart : null
      var beSec = hasBreak ? bsSec + breakMin * 60 : null

      var nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds() + now.getMilliseconds() / 1000
      var nowPct = null
      var phase = 'unknown'
      if (ordered) {
        nowPct = clamp((nowSec - startSec) / (endSec - startSec), 0, 1)
        phase = nowSec < startSec ? 'before' : (nowSec >= endSec ? 'after' : 'during')
      }

      // 进度只在排班完整、且扣掉午休后仍有计划工时的情况下才算；
      // 午休不计入计划工作时长。
      var planned = null
      var worked = null
      var ratio = null
      if (!scheduleIssue) {
        var p = (endSec - startSec) - (hasBreak ? (beSec - bsSec) : 0)
        if (p <= 0) {
          scheduleIssue = 'net'
        } else {
          var t = Math.min(Math.max(nowSec, startSec), endSec)
          var w = t - startSec
          if (hasBreak) { w -= Math.max(0, Math.min(t, beSec) - bsSec) }
          planned = p
          worked = Math.max(0, Math.min(w, p))
          ratio = worked / p
        }
      }

      return {
        hasStart: hasStart,
        hasEnd: hasEnd,
        scheduleIssue: scheduleIssue,
        startSec: startSec,
        endSec: endSec,
        hasBreak: hasBreak,
        bsSec: bsSec,
        beSec: beSec,
        nowPct: nowPct,
        nowSec: nowSec,
        phase: phase,
        planned: planned,
        worked: worked,
        ratio: ratio
      }
    }

    // ---------- core ----------
    function compute(cfg, now, tl, calendar) {
      tl = tl || timelineOf(cfg, now)
      var ov = cfg.overrides || {}
      var totalWorkdays = calendar ? calendar.total : monthWorkdays(now, ov)
      var doneDays = calendar ? calendar.elapsed : workdaysBeforeToday(now, ov)
      var restDay = getDayType(ov, now) === 'rest'
      var scheduleValid = tl.planned > 0
      var salary = Number(cfg.salary)
      var incomeIssue = !scheduleValid || !validSalary(cfg.salary) ? 'pvNeedValid'
        : totalWorkdays === 0 ? 'pvZeroDays' : ''
      var dayPay = incomeIssue ? null : salary / totalWorkdays
      var hourPay = incomeIssue ? null : dayPay / (tl.planned / 3600)
      if (!incomeIssue && !Number.isFinite(hourPay)) {
        incomeIssue = 'pvNeedValid'
        dayPay = null
        hourPay = null
      }
      var status = restDay ? 'rest' : 'working'
      if (!restDay) {
        if (!scheduleValid) { status = 'invalid' }
        else if (tl.phase === 'before') { status = 'idle' }
        else if (tl.phase === 'after') { status = 'off' }
        else if (tl.hasBreak && tl.nowSec >= tl.bsSec && tl.nowSec < tl.beSec) { status = 'break' }
      }
      var worked = scheduleValid && !restDay ? tl.worked : 0
      var progress = scheduleValid && !restDay ? tl.ratio : 0
      var todayEarn = incomeIssue ? null : dayPay * progress
      var monthEarn = incomeIssue ? null : Math.min(salary, Math.max(0, dayPay * doneDays + todayEarn))
      return {
        status: status,
        incomeIssue: incomeIssue,
        dayPay: dayPay,
        hourPay: hourPay,
        secPay: incomeIssue ? null : dayPay / tl.planned,
        todayEarn: todayEarn,
        monthEarn: monthEarn,
        worked: worked,
        remainingWork: scheduleValid && !restDay ? tl.planned - worked : 0,
        untilEnd: scheduleValid && !restDay ? Math.max(0, tl.endSec - tl.nowSec) : null,
        pastEnd: status === 'off' ? tl.nowSec - tl.endSec : 0,
        progress: progress,
        totalWorkdays: totalWorkdays,
        doneDays: doneDays,
        salary: salary,
        netSec: tl.planned
      }
    }

    function reminderKind(notify, result) {
      if (result.untilEnd === null) { return null }
      if (result.untilEnd > 0) {
        var lead = oneOf(Number(notify.lead), LEADS, 10) * 60
        return notify.preEnd === true && result.untilEnd <= lead ? 'preEnd' : null
      }
      return notify.atEnd === true && result.pastEnd <= 3600 ? 'atEnd' : null
    }

    function scheduleSignature(cfg, now) {
      return JSON.stringify([toSec(cfg.start), toSec(cfg.end), getDayType(cfg.overrides, now)])
    }

    function readLegacyOvertime() {
      var raw = localStorage.getItem(OVERTIME_KEY)
      try { return JSON.parse(raw) } catch (e) { return null }
    }

    async function changeOvertime(action, expected, startedAt) {
      var db = await configDB.open()
      return openConfigTransaction(db, 'readwrite', function (config, record, write) {
        if (record !== undefined && (!isObject(record) || record.schemaVersion !== 1 ||
            !Number.isSafeInteger(record.revision) || record.revision < 1 ||
            record.entry !== null && !isOvertimeEntry(record.entry))) {
          throw new Error('Overtime record unsupported')
        }
        var current = record || { revision: 0, entry: null }
        if (config.state !== 'valid' || !config.authoritative) {
          return { status: 'blocked', record: current }
        }
        var now = new Date(clock.now())
        var result = compute(config.cfg, now)
        var valid = function (entry) { return overtimeIsValid(entry, config.cfg, now, result) }
        var entry = current.entry
        function save(next) {
          var value = { schemaVersion: 1, revision: current.revision + 1, entry: next }
          write(value)
          return { status: 'saved', record: value }
        }
        if (action === 'recover') {
          if (!record) {
            var legacy = readLegacyOvertime()
            return save(valid(legacy) ? {
              active: true, date: legacy.date, scheduleSignature: legacy.scheduleSignature, confirmedAt: legacy.confirmedAt
            } : null)
          }
          return entry && !valid(entry) ? save(null) : { status: 'unchanged', record: current }
        }
        if (!record) { return { status: 'blocked', record: current } }
        if (action === 'stop' && !entry) { return { status: 'unchanged', record: current } }
        if (expected !== current.revision) { return { status: 'conflict', record: current } }
        if (action === 'stop') { return save(null) }
        if (action !== 'start' || entry || result.status !== 'off' || result.incomeIssue ||
            !Number.isFinite(startedAt) || startedAt > now.getTime()) {
          return { status: 'blocked', record: current }
        }
        var started = new Date(startedAt)
        if (dateKey(started) !== dateKey(now) || compute(config.cfg, started).status !== 'off') {
          return { status: 'blocked', record: current }
        }
        return save({
          active: true, date: dateKey(now), scheduleSignature: scheduleSignature(config.cfg, now), confirmedAt: started.toISOString()
        })
      }, true)
    }

    function isOvertimeEntry(entry) {
      return isObject(entry) && entry.active === true && typeof entry.date === 'string' && validDateKey(entry.date) &&
        typeof entry.scheduleSignature === 'string' &&
        typeof entry.confirmedAt === 'string' && Number.isFinite(Date.parse(entry.confirmedAt))
    }

    function overtimeIsValid(entry, cfg, now, result) {
      return isOvertimeEntry(entry) && entry.date === dateKey(now) && result.status === 'off' &&
        entry.scheduleSignature === scheduleSignature(cfg, now) && Date.parse(entry.confirmedAt) <= now.getTime()
    }

    // ---------- 基础设置的草稿模型 ----------
    // 基础设置改的是「草稿」，点保存才写盘；显示偏好与下班保护是即时保存。
    // 草稿比较只比这五个字段 —— 单位统一成字符串，避免 12000 与 '12000' 打架。
    function draftOf(c) {
      return {
        salary: String(c.salary),
        start: c.start,
        end: c.end,
        breakStart: c.breakStart,
        breakMin: String(c.breakMin)
      }
    }

    function sameDraft(a, b) {
      return a.salary === b.salary && a.start === b.start && a.end === b.end &&
        a.breakStart === b.breakStart && a.breakMin === b.breakMin
    }

    function validSalary(value) {
      return (typeof value === 'number' || typeof value === 'string') &&
        /^\d+(?:\.\d{1,2})?$/.test(String(value)) && Number(value) > 0 && Number(value) <= 10000000
    }

    /** 返回错误码（对应 i18n 键与需要聚焦的输入框），空串表示通过。 */
    function validateDraft(d) {
      if (!validSalary(d.salary)) { return 'salary' }
      return timelineOf(d, new Date(clock.now())).scheduleIssue
    }

    var ERR_KEY = { salary: 'errSalary', time: 'errTime', order: 'errOrder', break: 'errBreak', breakEnd: 'errBreakEnd', breakMin: 'errBreakMin', net: 'errNet' }
    var ERR_FOCUS = { salary: 'salary', time: 'start', order: 'start', break: 'breakStart', breakEnd: 'breakMin', breakMin: 'breakMin', net: 'breakMin' }

    function draftErrorField(code, timeline) {
      if (code === 'time') { return timeline.hasStart ? 'end' : 'start' }
      return ERR_FOCUS[code]
    }

    // ---------- styles ----------
    // The dock row only ever holds the *collapsed* chip. Everything the chip
    // expands into is a floating layer (`position:fixed`, portalled to <body>),
    // so opening the panel never adds height to the dock, the composer seat or
    // the conversation column.
    var CSS = [
      /* ---------- 主题令牌 ----------
         浅色是默认值，深色由 [data-nt="dark"] 覆盖。组件规则里只引用变量，
         不再散落硬编码颜色 —— 换主题只是换一套令牌。深色色值取自 V1.5 需求表 8，
         正文对卡片底色均 >= 4.5:1（WCAG 2.1 AA），控件边界 >= 3:1。 */
      '.nt-wrap,.nt-layer,.nt-mask,.nt-toast,.nt-reminder,.nt-dot-restore{color-scheme:light;--nt-ink:#332F2A;--nt-ink-2:#4A443B;--nt-ink-3:#6D6558;--nt-ink-4:#716557;--nt-ink-4-rgb:138,130,117;--nt-ink-5:#716557;--nt-ink-6:#716557;--nt-ink-7:#5D564B;--nt-ink-8:#716557;--nt-paper:#FFFDF6;--nt-paper-rgb:255,253,246;--nt-paper-2:#FBF5E8;--nt-paper-2-rgb:251,245,232;--nt-paper-3:#FBF3E0;--nt-card-rgb:255,253,246;--nt-hover:#FFF6DF;--nt-track:#94846E;--nt-line:#332F2A;--nt-line-rgb:51,47,42;--nt-gold:#EABF5C;--nt-gold-rgb:234,191,92;--nt-gold-2:#F2D180;--nt-green:#7FA36B;--nt-green-rgb:127,163,107;--nt-green-2:#96B884;--nt-green-ink:#4F6B3E;--nt-green-ink-2:#6E8F5B;--nt-red:#D2605A;--nt-red-rgb:210,96,90;--nt-red-ink:#9C3F3A;--nt-blue:#4C7B8C;--nt-blue-rgb:76,123,140;--nt-blue-ink:#3E6473;--nt-orange:#C4674F;--nt-orange-rgb:196,103,79;--nt-orange-ink:#8A5A2B;--nt-brown:#7A6A3C;--nt-rule-rgb:120,170,195;--nt-shadow-rgb:51,47,42;--nt-scrim:rgba(38,34,29,.3);--nt-panel-bg:rgba(255,253,246,.84);--nt-reminder-bg:rgba(255,253,246,.96);--nt-input-bg:rgba(255,253,246,.9);--nt-focus:#2563eb}',
      '[data-nt="dark"]{color-scheme:dark;--nt-ink:#F1EADF;--nt-ink-2:#DCD3C5;--nt-ink-3:#BDB4A7;--nt-ink-4:#A69C8D;--nt-ink-4-rgb:166,156,141;--nt-ink-5:#AAA091;--nt-ink-6:#AAA091;--nt-ink-7:#C9C0B1;--nt-ink-8:#A0998B;--nt-paper:#242321;--nt-paper-rgb:36,35,33;--nt-paper-2:#2C2A26;--nt-paper-2-rgb:44,42,38;--nt-paper-3:#2F2C27;--nt-card-rgb:57,54,48;--nt-hover:#393630;--nt-track:#9D9080;--nt-line:#9D9080;--nt-line-rgb:157,144,128;--nt-gold:#D6AD70;--nt-gold-rgb:214,173,112;--nt-gold-2:#E2C089;--nt-green:#7FA36B;--nt-green-rgb:127,163,107;--nt-green-2:#9CBF86;--nt-green-ink:#AFCB97;--nt-green-ink-2:#9DBD86;--nt-red:#E0776F;--nt-red-rgb:224,119,111;--nt-red-ink:#F0A29A;--nt-blue:#7FB3C6;--nt-blue-rgb:127,179,198;--nt-blue-ink:#93C7D8;--nt-orange:#DB8268;--nt-orange-rgb:219,130,104;--nt-orange-ink:#DDA57C;--nt-brown:#C9B878;--nt-rule-rgb:150,160,170;--nt-shadow-rgb:0,0,0;--nt-scrim:rgba(8,8,7,.62);--nt-panel-bg:rgba(36,35,33,.92);--nt-reminder-bg:rgba(44,42,38,.97);--nt-input-bg:rgba(48,46,42,.9);--nt-focus:#7FB3C6}',
      /* 深色里硬投影几乎看不见，换成柔和环境阴影保住层次 */
      '[data-nt="dark"] .nt-chip,[data-nt="dark"] .nt-btn,[data-nt="dark"] .nt-modal,[data-nt="dark"] .nt-panel,[data-nt="dark"] .nt-reminder,[data-nt="dark"] .nt-toast{box-shadow:0 8px 22px -10px rgba(0,0,0,.8)}',
      /* 焦点环走令牌：浅色蓝、深色浅青，两者对各自底色都过 3:1 */
      /* conversation.input.dock places the chip on its own row above the editor. */
      '.nt-wrap{display:flex;flex-direction:column;align-items:center;gap:8px;font-family:"Kaiti SC","Songti SC",system-ui,sans-serif;box-sizing:border-box;flex:0 1 auto;min-width:0;max-width:100%;align-self:center}',
      '.nt-diagnostic{flex-direction:row;flex-wrap:wrap;padding:4px;color:var(--nt-ink)}',
      '.nt-diagnostic textarea,.nt-config-status textarea{max-width:100%;box-sizing:border-box}',
      '.nt-wrap *,.nt-wrap *::before,.nt-wrap *::after{box-sizing:border-box}',

      /* collapsed chip */
      '.nt-chip{position:relative;display:grid;grid-template-columns:minmax(0,max-content);align-items:center;gap:9px;max-width:100%;min-width:0;overflow:hidden;padding:4px 13px 5px;background:var(--nt-paper-2);background-image:repeating-linear-gradient(to bottom,transparent 0 14px,rgba(var(--nt-rule-rgb),.16) 14px 15px);border:1.5px solid var(--nt-line);border-radius:13px 17px 12px 18px/16px 12px 18px 13px;box-shadow:2px 2px 0 rgba(var(--nt-shadow-rgb),.14);cursor:pointer;color:var(--nt-ink);font-size:12.5px;line-height:1.6;letter-spacing:.4px;transition:transform .12s ease,box-shadow .12s ease}',
      '.nt-chip:hover{transform:translate(-1px,-1px);box-shadow:3px 3px 0 rgba(var(--nt-shadow-rgb),.16)}',
      '.nt-chip:focus-visible{outline:2px solid var(--nt-focus);outline-offset:2px}',
      '.nt-chip[aria-expanded="true"]{transform:translate(0,-2px);box-shadow:2px 4px 0 rgba(var(--nt-shadow-rgb),.16);background-color:var(--nt-panel-bg);-webkit-backdrop-filter:blur(14px) saturate(1.3);backdrop-filter:blur(14px) saturate(1.3)}',
      '.nt-chip-row{grid-area:1 / 1;display:flex;align-items:center;gap:inherit;min-width:0}',
      '.nt-chip-measure{position:absolute;visibility:hidden;pointer-events:none;width:max-content}',
      '.nt-chip-measure>*{flex:none}',
      '.nt-chip-visible{overflow:hidden}',
      '.nt-chip-item{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.nt-chip-value{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-weight:700;font-size:14px;font-variant-numeric:tabular-nums;color:var(--nt-ink)}',
      '.nt-chip--fun{background-color:var(--nt-paper-3);background-image:none}',
      '.nt-chip--fun .nt-chip-value{font-size:16px;font-weight:800}',
      '.nt-chip[data-density="compact"]{padding:2px 10px 3px;gap:7px;font-size:11.5px}',
      '.nt-chip[data-density="compact"] .nt-chip-value{font-size:12.5px}',
      '.nt-chip-badge{padding:1px 8px;border-radius:999px;font-size:10.5px;letter-spacing:.4px;background:rgba(var(--nt-green-rgb),.18);color:var(--nt-green-ink);border:1px solid rgba(var(--nt-green-rgb),.4)}',
      '.nt-chip-badge.grey{background:rgba(var(--nt-ink-4-rgb),.14);color:var(--nt-ink-3);border-color:rgba(var(--nt-ink-4-rgb),.34)}',
      '.nt-chip-badge.red{background:rgba(var(--nt-red-rgb),.15);color:var(--nt-red-ink);border-color:rgba(var(--nt-red-rgb),.36)}',
      '.nt-chip-progress{display:flex;align-items:center;gap:5px;font-variant-numeric:tabular-nums}',
      '.nt-chip-track{display:block;flex:0 1 40px;width:40px;min-width:0;height:5px;border-radius:3px;overflow:hidden;background:var(--nt-track)}',
      '.nt-chip-fill{display:block;height:100%;border-radius:3px;background:var(--nt-green)}',
      '.nt-caret{flex:none;color:var(--nt-ink-4);font-size:10px;line-height:1}',
      '.nt-preview-chip{width:max-content;max-width:100%;cursor:default}',
      '.nt-preview-chip:hover{transform:none;box-shadow:2px 2px 0 rgba(var(--nt-shadow-rgb),.12)}',
      '.nt-field-hint{display:block;font-size:10.5px;color:var(--nt-ink-3);line-height:1.35}',
      '@media (max-width:640px){.nt-chip{font-size:12px;gap:6px;padding:3px 10px 4px}.nt-chip-value,.nt-chip--fun .nt-chip-value{font-size:13px}.nt-chip-track{width:28px;flex-basis:28px}}',

      /* 用自动边距在同一行分配水平剩余空间。 */
      '.nt-wrap[data-place="left"]{margin-inline-end:auto}',
      '.nt-wrap[data-place="center"]{align-self:center}',
      '.nt-wrap[data-place="right"]{margin-inline-start:auto}',

      /* The visible dot is smaller than its touch target. */
      '.nt-dot-restore{position:fixed;right:max(8px,env(safe-area-inset-right,0px));bottom:max(8px,env(safe-area-inset-bottom,0px));width:44px;height:44px;box-sizing:border-box;appearance:none;padding:0;display:grid;place-items:center;background:transparent;border:0;cursor:pointer;touch-action:manipulation;z-index:29}',
      '.nt-dot-icon{display:grid;place-items:center;box-sizing:border-box;width:22px;height:22px;font:11px/1 system-ui,sans-serif;color:var(--nt-ink-3);background:rgba(var(--nt-paper-2-rgb),.82);border:1.4px dashed rgba(var(--nt-line-rgb),.6);border-radius:50%;opacity:.78}',
      '.nt-dot-restore:hover .nt-dot-icon,.nt-dot-restore:focus-visible .nt-dot-icon{opacity:1;border-style:solid}',
      '.nt-dot-restore:focus-visible{outline:2px solid var(--nt-focus);outline-offset:2px}',

      /* 显示设置里的分段控件与开关 */
      '.nt-seg{display:inline-flex;flex:1 1 auto;min-width:0;gap:3px;padding:2px;border:1.4px solid rgba(var(--nt-line-rgb),.4);border-radius:9px;background:rgba(var(--nt-card-rgb),.6)}',
      '.nt-seg button{flex:1 1 0;min-width:0;padding:3px 6px;font-family:inherit;font-size:11.5px;color:var(--nt-ink-3);background:none;border:0;border-radius:6px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background-color .12s ease,color .12s ease}',
      '.nt-seg button:hover{color:var(--nt-ink)}',
      '.nt-seg button[aria-pressed="true"]{background:var(--nt-gold);color:var(--nt-ink);font-weight:700}',
      '.nt-seg button:focus-visible{outline:2px solid var(--nt-focus);outline-offset:1px}',
      '.nt-rowseg{display:flex;align-items:center;gap:8px;margin-bottom:8px;min-width:0}',
      '.nt-rowseg>label{flex:0 0 auto;font-size:11px;color:var(--nt-ink-3);letter-spacing:1.1px}',
      '.nt-checks{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;margin:2px 0 10px}',
      '.nt-check{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--nt-ink-2);cursor:pointer;min-width:0}',
      '.nt-check input{flex:0 0 auto;margin:0;accent-color:var(--nt-green)}',
      '.nt-check span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.nt-switch{display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--nt-ink-2);cursor:pointer;margin:0 0 7px}',
      '.nt-switch input{flex:0 0 auto;margin:0;accent-color:var(--nt-green)}',
      '.nt-modes{display:flex;gap:6px;margin:0 0 4px}',
      '.nt-modes>button{flex:1 1 0;min-width:0;padding:6px 4px;font-family:inherit;font-size:11.5px;line-height:1.3;color:var(--nt-ink-3);background:rgba(var(--nt-card-rgb),.6);border:1.4px solid rgba(var(--nt-line-rgb),.4);border-radius:9px 11px 9px 12px/11px 9px 12px 9px;cursor:pointer;transition:border-color .12s ease,background-color .12s ease}',
      '.nt-modes>button:hover{border-color:rgba(var(--nt-line-rgb),.7)}',
      '.nt-modes>button[aria-pressed="true"]{border-color:var(--nt-line);background:rgba(var(--nt-gold-rgb),.5);color:var(--nt-ink);font-weight:700}',
      '.nt-modes>button:focus-visible{outline:2px solid var(--nt-focus);outline-offset:1px}',
      '.nt-modehint{font-size:10.5px;color:var(--nt-ink-5);margin:0 0 10px;min-height:13px}',

      /* floating layer: 展开后的整块内容都活在这里。它是 body 的直系子节点
         （ReactDOM.createPortal），position:fixed + inset:0 盖住视口，pointer-events:none
         让它对文档零侵入；只有卡片本身接收指针事件。层级低于宿主自己的 popover/dialog。 */
      '.nt-layer{position:fixed;inset:0;z-index:30;pointer-events:none;display:flex;justify-content:center;padding:12px 12px 12px;font-family:"Kaiti SC","Songti SC",system-ui,sans-serif;color:var(--nt-ink)}',
      '.nt-layer *,.nt-layer *::before,.nt-layer *::after{box-sizing:border-box}',

      /* panel：半透明手帐纸。铺在聊天记录/输入框前方，透过它能看见下面的对话。
         宽度按底部胶囊量出来的位置对齐（--nt-left / --nt-width），高度以胶囊上沿为下限往上长。 */
      '.nt-panel{position:absolute;left:var(--nt-left,0px);width:var(--nt-width,560px);max-width:560px;bottom:calc(100% - var(--nt-top,0px));max-height:var(--nt-max-h,72vh);pointer-events:auto;display:flex;flex-direction:column;isolation:isolate;overflow:hidden;padding:14px 16px 12px;color:var(--nt-ink);background-color:var(--nt-panel-bg);background-image:repeating-linear-gradient(to bottom,transparent 0 25px,rgba(var(--nt-rule-rgb),.16) 25px 26px);border:2px solid rgba(var(--nt-line-rgb),.9);border-radius:15px 21px 16px 23px/21px 15px 23px 16px;box-shadow:5px 6px 0 rgba(var(--nt-shadow-rgb),.10),0 22px 48px -20px rgba(var(--nt-shadow-rgb),.45);-webkit-backdrop-filter:blur(14px) saturate(1.3);backdrop-filter:blur(14px) saturate(1.3);animation:nt-pop .16s ease-out}',
      '@keyframes nt-pop{from{opacity:0;transform:translateY(6px) scale(.985)}to{opacity:1;transform:none}}',
      '@media (prefers-reduced-motion:reduce){.nt-panel{animation:none}}',
      /* 卡片内的内容区：超出可视高度时只在卡片内部滚动，页面其余部分完全不动 */
      '.nt-body{min-height:0;overflow:auto;overscroll-behavior:contain;padding-right:2px;scrollbar-width:thin;'
        + 'background:linear-gradient(to bottom,transparent calc(100% - 18px),rgba(var(--nt-shadow-rgb),.06)) local}',
      /* 面板内容可滚动时的渐隐边：不靠 JS 判断是否到底，只在底部叠一层很淡的阴影提示。 */
      '.nt-body::after{content:"";position:sticky;bottom:0;display:block;height:16px;margin-top:-16px;pointer-events:none;background:linear-gradient(to bottom,rgba(var(--nt-paper-rgb),0),rgba(var(--nt-paper-rgb),.9))}',
      '.nt-body::-webkit-scrollbar{width:6px}',
      '.nt-body::-webkit-scrollbar-thumb{background:rgba(var(--nt-line-rgb),.18);border-radius:3px}',
      /* 指向胶囊的纸片小尾巴：视觉上把浮层和底部胶囊连起来 */
      '.nt-pointer{position:absolute;left:var(--nt-pointer,50%);bottom:-9px;width:16px;height:16px;transform:translateX(-50%) rotate(45deg);background:var(--nt-input-bg);border-right:2px solid rgba(var(--nt-line-rgb),.9);border-bottom:2px solid rgba(var(--nt-line-rgb),.9);border-bottom-right-radius:4px;pointer-events:none}',
      '.nt-tape{position:absolute;z-index:2;top:-11px;left:22px;width:76px;height:20px;background:repeating-linear-gradient(45deg,rgba(var(--nt-gold-rgb),.62) 0 7px,rgba(var(--nt-gold-rgb),.34) 7px 14px);border-left:2px dotted rgba(255,255,255,.55);border-right:2px dotted rgba(255,255,255,.55);transform:rotate(-5deg);pointer-events:none}',
      '.nt-head{display:flex;align-items:center;justify-content:space-between;gap:10px}',
      '.nt-title{font-size:15px;letter-spacing:1.6px}',
      '.nt-stamp{flex:0 0 auto;padding:3px 11px;font-size:11.5px;letter-spacing:1.4px;color:var(--nt-red);border:1.8px solid var(--nt-red);border-radius:46%/52%;box-shadow:inset 0 0 0 1.6px rgba(var(--nt-red-rgb),.18);transform:rotate(-6deg)}',
      '.nt-stamp.blue{color:var(--nt-blue);border-color:var(--nt-blue);box-shadow:inset 0 0 0 1.6px rgba(var(--nt-blue-rgb),.16)}',
      '.nt-stamp.green{color:var(--nt-green-ink-2);border-color:var(--nt-green-ink-2);box-shadow:inset 0 0 0 1.6px rgba(var(--nt-green-rgb),.2)}',
      '.nt-stamp.grey{color:var(--nt-ink-4);border-color:var(--nt-ink-4);box-shadow:inset 0 0 0 1.6px rgba(var(--nt-ink-4-rgb),.16)}',
      '.nt-amount{display:flex;align-items:baseline;gap:3px;margin-top:4px;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-variant-numeric:tabular-nums}',
      '.nt-amount .cur{font-size:18px;color:var(--nt-ink-3);transform:translateY(-6px)}',
      '.nt-amount .val{font-size:34px;font-weight:800;line-height:1.15;letter-spacing:-.5px}',
      '.nt-rate{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:11.5px;color:var(--nt-ink-4);letter-spacing:.3px}',
      '.nt-sub{margin-top:8px;font-size:13px;color:var(--nt-ink-2);letter-spacing:.4px}',
      '.nt-sub b{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:13.5px}',
      '.nt-bar{height:13px;margin-top:9px;border:1.8px solid var(--nt-line);border-radius:9px 11px 9px 12px/11px 9px 12px 9px;background:repeating-linear-gradient(45deg,rgba(var(--nt-line-rgb),.05) 0 5px,transparent 5px 10px);overflow:hidden}',
      '.nt-fill{height:100%;background-color:var(--nt-gold);background-image:repeating-linear-gradient(45deg,var(--nt-gold) 0 5px,var(--nt-gold-2) 5px 10px);transition:width .3s ease}',
      '.nt-barnote{display:flex;justify-content:space-between;margin-top:4px;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:11px;color:var(--nt-ink-4)}',
      '.nt-meta{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:12px;padding-top:11px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.22);text-align:center}',
      '.nt-meta .k{display:block;font-size:11px;color:var(--nt-ink-4);letter-spacing:1.2px}',
      '.nt-meta .v{display:block;margin-top:2px;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:13.5px;font-weight:700;font-variant-numeric:tabular-nums}',
      '.nt-meta .cell+.cell{border-left:1px dashed rgba(var(--nt-line-rgb),.14)}',
      '.nt-dot-title{display:block;margin:12px 0 6px;font-size:11px;color:var(--nt-ink-4);letter-spacing:1.6px}',
      '.nt-dots{display:flex;flex-wrap:wrap;gap:4px}',
      '.nt-day{width:14px;height:14px;border:1.4px solid rgba(var(--nt-line-rgb),.42);border-radius:4px 5px 4px 6px/5px 4px 6px 4px;background:var(--nt-paper)}',
      '.nt-day.done{background-color:var(--nt-green);background-image:repeating-linear-gradient(45deg,var(--nt-green) 0 3px,var(--nt-green-2) 3px 6px);border-color:rgba(var(--nt-line-rgb),.5)}',
      '.nt-day.today{background-color:var(--nt-gold);border-color:var(--nt-line);box-shadow:0 0 0 2px rgba(var(--nt-gold-rgb),.35)}',
      '.nt-day.pending{background:repeating-linear-gradient(45deg,rgba(var(--nt-line-rgb),.05) 0 3px,transparent 3px 6px);border-style:dashed}',
      /* 休息日：空心虚线，一眼能和工作日分开（不做成「没渲染」） */
      '.nt-day.rest{background:transparent;border-style:dashed;border-color:rgba(var(--nt-line-rgb),.26);opacity:.72}',
      /* 金额隐藏时的统一占位符：不显示任何真实数字 */
      '.nt-amount-hid .val{letter-spacing:3px;color:var(--nt-ink-8)}',
      '.nt-foot{margin-top:12px;padding-top:10px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.22);display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:var(--nt-ink-4);letter-spacing:.3px;flex-wrap:wrap}',
      '.nt-foot-actions{display:inline-flex;gap:6px;flex:0 0 auto}',
      '.nt-display{margin-top:12px;padding-top:12px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.22)}',

      /* ---------- 今日时间轴（只读） ----------
         一条带刻度感的横条：实心斜纹＝工作区间，淡蓝斜纹＝午休区间，
         红针＝当前时间。节点标签只放决定阅读的三处（上班 / 午休 / 下班），
         窄屏先压掉「上班·下班」这类说明字，时间数字永远保留。 */
      '.nt-tl{margin-top:12px;padding-top:11px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.22)}',
      '.nt-tl-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:8px}',
      '.nt-tl-title{flex:0 0 auto;font-size:11px;color:var(--nt-ink-4);letter-spacing:1.6px}',
      '.nt-tl-state{flex:0 1 auto;min-width:0;font-size:11px;color:var(--nt-ink-3);text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.nt-tl-track{position:relative;height:12px;border:1.6px solid rgba(var(--nt-line-rgb),.6);border-radius:7px 9px 7px 10px/9px 7px 10px 7px;background:var(--nt-paper);overflow:hidden}',
      '.nt-tl-seg{position:absolute;top:0;bottom:0}',
      '.nt-tl-seg.work{background-color:var(--nt-green);background-image:repeating-linear-gradient(45deg,var(--nt-green) 0 5px,var(--nt-green-2) 5px 10px)}',
      '.nt-tl-seg.rest{background-color:rgba(var(--nt-blue-rgb),.26);background-image:repeating-linear-gradient(45deg,rgba(var(--nt-blue-rgb),.36) 0 4px,rgba(var(--nt-blue-rgb),.14) 4px 8px)}',
      '.nt-tl-now{position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:var(--nt-red);border-radius:1px;box-shadow:0 0 0 1.5px rgba(var(--nt-red-rgb),.2)}',
      '.nt-tl-labels{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-top:5px}',
      '.nt-tl-lbl{display:flex;flex-direction:column;min-width:0;font-size:10.5px;color:var(--nt-ink-4)}',
      '.nt-tl-lbl b{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:11.5px;font-weight:700;color:var(--nt-ink-2);letter-spacing:0}',
      '.nt-tl-lbl i{font-style:normal;font-size:10px;color:var(--nt-ink-5);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.nt-tl-lbl.mid{align-items:center;text-align:center}',
      '.nt-tl-lbl.end{align-items:flex-end;text-align:right}',
      '.nt-tl-prog{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-top:6px;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:11px;color:var(--nt-ink-3)}',
      '.nt-tl-prog>span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.nt-tl-pct{flex:0 0 auto;font-weight:700;color:var(--nt-ink-2)}',
      '.nt-tl-known{display:flex;flex-wrap:wrap;gap:12px;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:11.5px;color:var(--nt-ink-2)}',

      /* 超时状态：持续显示，不弹窗 —— 只说「现在比计划下班时间晚了多久」 */
      '.nt-ot{display:flex;align-items:center;gap:6px;margin-top:10px;padding:5px 9px;font-size:11.5px;line-height:1.45;color:var(--nt-red-ink);background:rgba(var(--nt-red-rgb),.1);border:1.3px dashed rgba(var(--nt-red-rgb),.45);border-radius:9px 11px 9px 12px/11px 9px 12px 9px}',
      '.nt-ot b{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-weight:700}',

      /* 下班保护设置区 */
      '.nt-note{margin:2px 0 8px;font-size:10.5px;line-height:1.55;color:var(--nt-ink-5)}',

      /* 提醒条：浮在胶囊上方，自带关闭按钮；三层 z-index 低于宿主自己的 dialog */
      '.nt-reminder{position:fixed;right:16px;bottom:max(var(--nt-overlay-bottom,12px),env(safe-area-inset-bottom,0px));z-index:32;display:flex;align-items:center;gap:8px;box-sizing:border-box;max-width:320px;max-height:calc(100vh - 24px - env(safe-area-inset-bottom,0px));overflow:auto;padding:7px 9px 8px 11px;font-family:"Kaiti SC","Songti SC",system-ui,sans-serif;font-size:12.5px;line-height:1.45;color:var(--nt-ink);background-color:var(--nt-reminder-bg);background-image:repeating-linear-gradient(to bottom,transparent 0 14px,rgba(var(--nt-rule-rgb),.16) 14px 15px);border:1.6px solid var(--nt-line);border-radius:12px 15px 11px 16px/14px 11px 16px 12px;box-shadow:3px 4px 0 rgba(var(--nt-shadow-rgb),.14),0 14px 30px -14px rgba(var(--nt-shadow-rgb),.4);animation:nt-rem .18s ease-out}',
      '@keyframes nt-rem{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
      '.nt-reminder-dot{flex:0 0 auto;width:7px;height:7px;border-radius:50%;background:var(--nt-red)}',
      '.nt-reminder-text{flex:1 1 auto;min-width:0}',
      '.nt-reminder-x{flex:0 0 auto;padding:0 3px;font-family:inherit;font-size:15px;line-height:1;color:var(--nt-ink-4);background:none;border:0;cursor:pointer}',
      '.nt-reminder-x:hover{color:var(--nt-ink)}',
      '.nt-reminder-x:focus-visible{outline:2px solid var(--nt-focus);outline-offset:1px}',

      /* buttons */
      '.nt-btn{font-family:inherit;font-size:12.5px;letter-spacing:1.2px;padding:3px 13px;cursor:pointer;color:var(--nt-ink);background:rgba(var(--nt-card-rgb),.7);border:1.6px solid var(--nt-line);border-radius:10px 13px 9px 14px/13px 9px 14px 10px;box-shadow:2px 2px 0 rgba(var(--nt-shadow-rgb),.14);transition:transform .12s ease,box-shadow .12s ease;white-space:nowrap}',
      '.nt-btn:hover{transform:translate(-1px,-1px);box-shadow:3px 3px 0 rgba(var(--nt-shadow-rgb),.16)}',
      '.nt-btn:active{transform:translate(1px,1px);box-shadow:1px 1px 0 rgba(var(--nt-shadow-rgb),.18)}',
      '.nt-btn.primary{background:var(--nt-gold)}',

      /* form */
      '.nt-form{margin-top:12px;padding-top:12px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.22)}',
      '.nt-field{display:flex;flex-direction:column;gap:3px;min-width:0}',
      '.nt-field label{font-size:11px;color:var(--nt-ink-3);letter-spacing:1.1px}',
      '.nt-field input{width:100%;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:13px;color:var(--nt-ink);background:var(--nt-input-bg);border:1.4px solid rgba(var(--nt-line-rgb),.5);border-radius:7px 9px 7px 10px/9px 7px 10px 7px;padding:4px 8px;outline:none}',
      '.nt-field input:focus{border-color:var(--nt-blue);box-shadow:0 0 0 2.5px rgba(var(--nt-blue-rgb),.14)}',
      /* 原生控件的小图标（时间选择器、数字步进）由浏览器按 color-scheme 自己绘制：
         容器声明 dark 后它们就已经是浅色，不需要也不要再叠 filter ——
         实测 invert(1) 会把浅色箭头反转成「白底黑箭头」的方块。
         这里只调透明度让图标不抢戏，不改变颜色本身。 */
      '.nt-field input::-webkit-calendar-picker-indicator{filter:none;opacity:.6;cursor:pointer}',
      '.nt-field input:hover::-webkit-calendar-picker-indicator{opacity:.9}',
      '.nt-field input::-webkit-inner-spin-button{filter:none;opacity:.6}',
      /* 勾选框与单选：accent-color 已跟随令牌，这里只保证禁用态可辨。 */
      '.nt-check input:disabled,.nt-switch input:disabled,.nt-cal-btn[disabled]{cursor:not-allowed}',
      '.nt-row{display:grid;grid-template-columns:1fr;gap:8px;margin-bottom:8px}',
      '.nt-row2{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px}',
      '.nt-hint{font-size:10.5px;color:var(--nt-ink-5)}',
      '.nt-err{min-height:15px;font-size:11.5px;color:var(--nt-red-ink);letter-spacing:.5px;margin-bottom:4px}',
      '.nt-actions{display:flex;gap:8px;justify-content:flex-end}',

      /* ---- 设置分区（基础设置 / 显示偏好 / 下班保护） ---- */
      '.nt-sect{margin-top:12px;padding-top:11px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.2)}',
      '.nt-sect:first-child{margin-top:2px;padding-top:0;border-top:0}',
      '.nt-sect-head{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap}',
      '.nt-sect-title{font-size:13px;letter-spacing:1.4px;color:var(--nt-ink)}',
      '.nt-sect-flag{font-size:9px;letter-spacing:.4px;padding:1px 5px;border-radius:2px;white-space:nowrap;color:var(--nt-brown);background:rgba(var(--nt-gold-rgb),.22);border:1px solid rgba(var(--nt-gold-rgb),.55)}',
      '.nt-sect-note{margin:3px 0 8px;font-size:10.5px;line-height:1.55;color:var(--nt-ink-5)}',

      /* ---- 当月月历 ---- */
      '.nt-cal{display:grid;grid-template-columns:repeat(7,1fr);gap:3px;margin-top:7px}',
      '.nt-cal-wd{text-align:center;font-size:9px;color:var(--nt-ink-6);padding-bottom:1px}',
      '.nt-cal-d{position:relative;font-family:inherit;font-size:11px;line-height:1;padding:5px 0 6px;border-radius:2px;border:1px solid transparent;color:var(--nt-ink-3);background:rgba(var(--nt-card-rgb),.55);cursor:pointer;transition:transform .08s}',
      '.nt-cal-d:hover{transform:translateY(-1px)}',
      '.nt-cal-d.rest{color:var(--nt-ink-8);background:transparent;border-style:dashed;border-color:rgba(var(--nt-line-rgb),.18)}',
      '.nt-cal-d.work{color:var(--nt-ink);background:rgba(var(--nt-gold-rgb),.22);border-color:rgba(var(--nt-gold-rgb),.5)}',
      '.nt-cal-d.custom::after{content:"";position:absolute;left:50%;bottom:1.5px;width:3px;height:3px;margin-left:-1.5px;border-radius:50%;background:var(--nt-orange)}',
      '.nt-cal-d.today{box-shadow:inset 0 0 0 1.5px var(--nt-blue)}',
      '.nt-cal-d[aria-pressed="true"]{outline:2px solid var(--nt-blue);outline-offset:-1px}',
      '.nt-cal-d:focus-visible{outline:2px solid var(--nt-focus);outline-offset:-1px}',
      '.nt-config-conflict{padding:6px;border-radius:4px}',
      '.nt-config-conflict:focus{outline:2px solid var(--nt-focus);outline-offset:-2px}',
      '.nt-cal-d:focus-visible,.nt-btn:focus-visible,.nt-cal-btn:focus-visible,.nt-cal-heading:focus-visible{outline:2px solid var(--nt-blue);outline-offset:2px}',
      '.nt-modal.nt-setup{max-width:460px}',
      '.nt-basis[open]+.nt-estimate-note{display:none}',
      '.nt-basis .nt-pv-grid{margin-top:6px}',
      '.nt-basis .nt-pv-k,.nt-basis .nt-pv-v{white-space:normal}',
      '.nt-basis .nt-pv-v{flex-shrink:0;max-width:60%;overflow-wrap:anywhere;text-align:right}',
      '.nt-cal-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:7px}',
      '.nt-cal-sel{font-size:10.5px;color:var(--nt-ink-3);margin-right:auto}',
      '.nt-cal-btn{font-family:inherit;font-size:10.5px;letter-spacing:.3px;padding:2px 7px;border-radius:2px;border:1px solid rgba(var(--nt-line-rgb),.26);background:rgba(var(--nt-card-rgb),.8);color:var(--nt-ink-2);cursor:pointer}',
      '.nt-cal-btn:hover{background:var(--nt-hover)}',
      '.nt-cal-btn[disabled]{opacity:.45;cursor:default}',
      '.nt-cal-legend{display:flex;gap:9px;flex-wrap:wrap;margin-top:6px;font-size:9.5px;color:var(--nt-ink-5)}',
      '.nt-cal-legend i{display:inline-block;width:8px;height:8px;margin-right:3px;border-radius:1px;vertical-align:-1px;border:1px solid rgba(var(--nt-line-rgb),.24)}',
      '.nt-cal-legend i.work{background:rgba(var(--nt-gold-rgb),.75);border-color:rgba(var(--nt-gold-rgb),.9)}',
      '.nt-cal-legend i.rest{background:transparent;border-style:dashed}',
      '.nt-cal-legend i.custom{background:var(--nt-orange);border-color:var(--nt-orange);border-radius:50%;width:5px;height:5px}',

      /* ---- 实时预览 ---- */
      '.nt-pv{margin-top:11px;padding:8px 9px 7px;border:1px dashed rgba(var(--nt-blue-rgb),.45);border-radius:3px;background:rgba(var(--nt-blue-rgb),.055)}',
      '.nt-pv-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px}',
      '.nt-pv-title{font-size:11.5px;letter-spacing:1.2px;color:var(--nt-blue-ink)}',
      '.nt-pv-badge{font-size:9px;letter-spacing:.3px;color:var(--nt-brown);background:rgba(var(--nt-gold-rgb),.22);border-radius:2px;padding:1px 4px;white-space:nowrap}',
      '.nt-pv-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px}',
      '.nt-pv-item{display:flex;justify-content:space-between;align-items:baseline;gap:6px;min-width:0;font-size:11px;color:var(--nt-ink-7)}',
      '.nt-pv-k{color:var(--nt-ink-5);white-space:nowrap}',
      '.nt-pv-v{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;color:var(--nt-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.nt-pv-warn{margin:0;font-size:10.5px;line-height:1.55;color:var(--nt-red-ink)}',

      /* ---- 遮罩弹窗（首次引导 / 未保存确认） ---- */
      '.nt-mask{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:18px;color:var(--nt-ink);background:var(--nt-scrim)}',
      '.nt-modal{width:100%;max-width:330px;max-height:86vh;overflow:auto;padding:15px 15px 12px;border-radius:3px;background:var(--nt-paper);border:1.5px solid var(--nt-line);box-shadow:5px 5px 0 rgba(var(--nt-shadow-rgb),.2);font-family:"Kaiti SC","Songti SC",system-ui,sans-serif}',
      '.nt-modal-title{display:block;font-size:14px;letter-spacing:1.4px;color:var(--nt-ink);margin-bottom:4px}',
      '.nt-modal-lead{margin:0 0 10px;font-size:11.5px;line-height:1.65;color:var(--nt-ink-3)}',
      '.nt-modal-foot{display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap}',

      /* ---- 首次引导 ---- */

      /* ---- 「示例数据」标记 ---- */
      '.nt-sample{font-size:9px;letter-spacing:.4px;padding:1px 5px;border-radius:2px;white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--nt-orange-ink);background:rgba(var(--nt-orange-rgb),.14);border:1px solid rgba(var(--nt-orange-rgb),.38)}',
      /* ---- 轻提示 Toast ---- */
      /* 固定视口底部居中并 portal 到 body：胶囊隐藏、面板关闭时也照常可见。
         pointer-events:none 保证它永远不挡住输入框与主按钮。 */
      /* bottom 由两段变量相加：基础锚点 + 避让位移，两者都叠加 safe-area，
         保证在带手势条的设备上不贴住系统区域。 */
      '.nt-toast{position:fixed;left:50%;bottom:calc(max(var(--nt-overlay-bottom,12px),env(safe-area-inset-bottom,0px)) + var(--nt-toast-extra,0px));transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;gap:7px;max-width:min(92vw,420px);padding:8px 13px 9px;border-radius:9px;background:var(--nt-paper);color:var(--nt-ink);border:1.5px solid var(--nt-line);box-shadow:4px 4px 0 rgba(var(--nt-shadow-rgb),.16),0 16px 32px -18px rgba(var(--nt-shadow-rgb),.5);font-family:"Kaiti SC","Songti SC",system-ui,sans-serif;font-size:12.5px;line-height:1.45;pointer-events:none;animation:nt-toast-in .16s ease-out}',
      '.nt-toast-text{min-width:0;overflow-wrap:break-word}',
      '.nt-toast-dot{width:6px;height:6px;border-radius:50%;flex:0 0 auto;background:var(--nt-green)}',
      '.nt-toast.err{border-color:var(--nt-red)}',
      '.nt-toast.err .nt-toast-dot{background:var(--nt-red)}',
      '@keyframes nt-toast-in{from{opacity:0}to{opacity:1}}',

      /* 窄屏：浮层铺满可用宽度，跟着视口走，不再对齐胶囊 */
      '@media (max-width:620px){.nt-panel{left:12px;right:12px;width:auto;max-width:none}.nt-layer{padding:12px}.nt-pointer{display:none}}',
      '@media (max-width:520px){.nt-panel{padding:13px 12px 11px}.nt-amount .val{font-size:28px}.nt-row2{grid-template-columns:1fr 1fr}}',
      /* 时间轴与提醒条的窄屏降级（必须排在所有基础规则之后，否则会被覆盖）：
         ≤520px 提醒条铺满宽度；≤440px 先压掉「上班 / 午休 / 下班」这类说明字，
         节点时间与当前状态仍然保留 —— 这两样是可辨识性的下限，不参与降级。 */
      '@media (max-width:520px){.nt-reminder{left:12px;right:12px;max-width:none}}',
      '@media (max-width:440px){.nt-tl-lbl i{display:none}.nt-tl-lbl b{font-size:11px}.nt-tl-prog{font-size:10.5px}}',
      '@media (max-width:300px){.nt-tl-prog>span:first-child{white-space:normal}.nt-tl-known{gap:8px}}',
      '@media (max-width:420px){.nt-pv-grid{grid-template-columns:1fr}.nt-cal{gap:2px}.nt-cal-d{font-size:10px;padding:4px 0 5px}}',
      '@media (max-width:480px){.nt-toast{max-width:min(94vw,340px);font-size:12px}}',
      '@media (prefers-reduced-motion:reduce){.nt-reminder{animation:none}.nt-cal-d{transition:none}.nt-toast{animation:none;transition:none}}',
    ].join('\n')
    // ---------- components ----------
    function Day(props) {
      return h('span', { className: 'nt-day ' + props.kind })
    }

    function ScheduleFields(props) {
      var T = props.T
      function field(key, label, type, step, min) {
        var id = props.prefix + key
        var invalid = key === props.errorField
        var masked = key === 'salary' && props.hideMoney
        return h('div', { className: 'nt-field' },
          h('label', { htmlFor: id }, T(label)),
          h('input', {
            id: id,
            type: masked ? 'password' : type,
            inputMode: masked ? 'decimal' : undefined,
            autoComplete: key === 'salary' ? 'off' : undefined,
            value: masked ? undefined : props.draft[key],
            key: masked ? 'masked' : 'visible',
            placeholder: masked ? T('diagMaskedPay') : undefined,
            step: step,
            min: min,
            'aria-invalid': invalid || undefined,
            'aria-describedby': invalid ? id + '-error' : undefined,
            onChange: function (e) {
              var value = e.target.value
              props.onChange(key, masked && !value ? String(props.savedSalary ?? '') : value)
            }
          }),
          invalid ? h('span', { id: id + '-error', className: 'nt-err' }, props.errorText) : null)
      }

      return h(React.Fragment, null,
        h('div', { className: 'nt-row' }, field('salary', 'salaryLabel', 'number', 0.01, 0.01)),
        h('div', { className: 'nt-row2' }, field('start', 'startLabel', 'time'), field('end', 'endLabel', 'time')),
        h('div', { className: 'nt-row2' }, field('breakStart', 'breakStartLabel', 'time'),
          field('breakMin', 'breakMinLabel', 'number', 1, 0)))
    }

    function Settings(props) {
      var T = props.T
      var cfg = props.cfg
      var draft = props.draft
      var setDraft = props.setDraft

      function patch(key, value) {
        setDraft(function (prev) {
          var next = {}
          for (var k in prev) { next[k] = prev[k] }
          next[key] = value
          return next
        })
        props.onEdit()
      }

      React.useLayoutEffect(function () {
        if (!props.focusRequest) { return }
        var el = document.getElementById('nt-in-' + props.focusRequest.field)
        if (el) { el.focus() }
      }, [props.focusRequest])

      return h('div', { className: 'nt-form' },
        h(Sect, {
          title: T('sectBasic'),
          flag: props.dirty ? T('unsaved') : T('needsSave'),
          note: T('sectBasicNote')
        },
          h(ScheduleFields, { T: T, draft: draft, hideMoney: cfg.hideMoney, savedSalary: cfg.salary, prefix: 'nt-in-', onChange: patch }),
          h('span', { id: 'nt-in-calendar', tabIndex: -1, className: 'nt-dot-title nt-cal-heading',
            style: { margin: '11px 0 2px' } }, T('workdaysLabel')),
          h(MonthCalendar, {
            T: T,
            overrides: cfg.overrides || {},
            now: props.now,
            resetView: props.focusRequest && props.focusRequest.field === 'calendar' ? props.focusRequest : null,
            onSet: props.onSetDays
          }),

          h(Preview, {
            T: T,
            cfg: cfg,
            draft: draft,
            hideMoney: props.hideMoney,
            isSample: props.isSample,
            now: props.now
          }),

          h('div', { className: 'nt-err' }, props.errMsg),
          h('div', { className: 'nt-actions' },
            props.saved ? h('span', { className: 'nt-hint', style: { alignSelf: 'center', marginRight: 'auto' } }, T('saved')) : null,
            h('button', { className: 'nt-btn primary', type: 'button', onClick: props.onSubmit }, T('save')))
        )
      )
    }

    // ---------- display settings ----------
    // 「显示方案 / 字段 / 密度 / 位置 / 隐藏」都在这一块里改，改完立即生效并落盘。
    function Seg(props) {
      var T = props.T
      var options = props.options   // [[value, labelKey], ...]
      var value = props.value
      return h('div', { className: 'nt-seg', role: 'group', 'aria-label': props.label },
        options.map(function (pair) {
          var v = pair[0]
          var on = v === value
          return h('button', {
            key: v,
            type: 'button',
            'aria-pressed': on,
            onClick: function () { props.onChange(v) }
          }, T(pair[1]))
        })
      )
    }

    function chipFields(cfg, result, statusKey, isSample, T) {
      var items = []
      function add(id, label, className, content) {
        items.push({ id: id, label: label, className: className, content: content || label })
      }
      if (cfg.mode === 'fun') { add('icon', '', '', '🐮') }
      if (isSample) {
        add('setup', T('cfgSetup'))
        add('placeholder', '—', 'nt-chip-progress')
        return { items: items, fixedCount: items.length }
      }
      if (result.status === 'off') { add('end', T(statusKey), 'nt-chip-badge grey') }
      var fixedCount = items.length

      var enabled = CHIP_FIELDS[cfg.mode].filter(function (id) {
        return cfg.fields[id] && !(cfg.hideMoney && MONEY_FIELDS.indexOf(id) >= 0)
      })
      // Keep settings order independent from the layout priority.
      var priority = ['amount', 'status', 'progress', 'month', 'remain', 'rate']
      priority.forEach(function (id) {
        if (enabled.indexOf(id) < 0) { return }
        if (id === 'amount') {
          add(id, T('chipLabel') + ' ' + currency(result.todayEarn), '',
            [T('chipLabel') + ' ', h('b', { key: 'value', className: 'nt-chip-value' }, currency(result.todayEarn))])
        } else if (id === 'status' && result.status !== 'off') {
          add(id, T(statusKey), 'nt-chip-badge' + (result.status === 'break' ? ' red' : result.status === 'working' ? '' : ' grey'))
        } else if (id === 'progress' && result.netSec && result.status !== 'rest') {
          var pct = Math.round(clamp(result.progress, 0, 1) * 100)
          add(id, T('chipToday', { p: pct }), 'nt-chip-progress',
            [h('span', { key: 'track', className: 'nt-chip-track' },
              h('span', { className: 'nt-chip-fill', style: { width: pct + '%' } })), pct + '%'])
        } else if (id === 'month') {
          add(id, T('chipMonth', { v: currency(result.monthEarn) }))
        } else if (id === 'remain' && result.untilEnd > 0) {
          add(id, T('remainBadge', { t: countdownTxt(result.untilEnd, T) }), 'nt-chip-badge red')
        } else if (id === 'rate' && result.status === 'working' && !result.incomeIssue) {
          add(id, T('perSec', { v: money(result.secPay, 4) }))
        }
      })
      if (items.length === fixedCount && result.status !== 'off') {
        add('entry', T('chipName'))
      }
      return { items: items, fixedCount: fixedCount }
    }

    // The DSH slot may wrap its contents in display:contents elements.
    function layoutContainer(element) {
      var parent = element.parentElement
      while (parent && window.getComputedStyle(parent).display === 'contents') {
        parent = parent.parentElement
      }
      return parent
    }

    function layoutItems(element) {
      return Array.from(element.children).flatMap(function (child) {
        var display = window.getComputedStyle(child).display
        if (display === 'contents') { return layoutItems(child) }
        return display === 'none' || child.getClientRects().length === 0 ? [] : [child]
      })
    }

    var DiagnosticContext = React.createContext ? React.createContext(null) : null

    function diagnosticData(code, storage, retries) {
      var errorCodes = ['RENDER_FAILED', 'LAYOUT_OBSERVER', 'CONFIG_UNAVAILABLE', 'CONFIG_UNSUPPORTED', 'OVERTIME_WRITE', 'REMINDER_LOCAL']
      return {
        pluginVersion: CLIENT_VERSION,
        hostVersion: null,
        platform: typeof navigator === 'object' && /\bElectron\//.test(navigator.userAgent) ? 'desktop' : 'web',
        capabilities: { portal: !!ReactDOM, resizeObserver: typeof ResizeObserver === 'function',
          indexedDB: typeof indexedDB !== 'undefined', broadcastChannel: typeof BroadcastChannel === 'function' },
        storage: ['unknown', 'available', 'unavailable', 'unsupported'].includes(storage) ? storage : 'unknown',
        errorCode: errorCodes.includes(code) ? code : 'UNKNOWN',
        retryCount: Number.isSafeInteger(retries) && retries >= 0 ? retries : 0
      }
    }

    function DiagnosticCopy(props) {
      var state = React.useState('')
      var status = state[0], setStatus = state[1]
      var field = React.useRef(null)
      React.useLayoutEffect(function () {
        if (status === 'select' && field.current) { field.current.focus(); field.current.select() }
      }, [status])
      var text = JSON.stringify(diagnosticData(props.code, props.storage, props.retries), null, 2)
      async function copy() {
        try { await navigator.clipboard.writeText(text); setStatus('copied') }
        catch (e) { setStatus('select') }
      }
      return h(React.Fragment, null,
        h('button', { className: 'nt-btn', type: 'button', onClick: copy }, props.T('diagCopy')),
        status === 'copied' ? h('span', { role: 'status' }, props.T('diagCopied')) : null,
        status === 'select' ? h('textarea', { value: text, readOnly: true, 'aria-label': props.T('diagCopy'),
          rows: 4, ref: field }) : null)
    }

    function layoutDiagnostics() {
      return DiagnosticContext ? React.useContext(DiagnosticContext) : null
    }

    function guardLayout(callback, report) {
      return function () {
        try { return callback.apply(null, arguments) }
        catch (e) { report?.('LAYOUT_OBSERVER') }
      }
    }

    function observeLayout(targets, callback, report) {
      if (typeof ResizeObserver !== 'function') { return null }
      var observer
      try {
        observer = new ResizeObserver(guardLayout(callback, report))
        targets.forEach(function (target) { observer.observe(target) })
        return observer
      } catch (e) {
        observer?.disconnect()
        report?.('LAYOUT_OBSERVER')
        return null
      }
    }

    function Chip(props) {
      var report = layoutDiagnostics()
      var items = props.model.items
      var fixedCount = props.model.fixedCount
      var visibleRef = React.useRef(null)
      var measureRef = React.useRef(null)
      var widthState = React.useState(Infinity)
      var count = widthState[0]
      var setCount = widthState[1]
      var keys = items.map(function (item) { return item.id }).join(',')

      React.useLayoutEffect(function () {
        var row = visibleRef.current
        var chip = row.parentElement
        var wrap = props.preview ? chip : chip.parentElement
        var container = layoutContainer(wrap)
        var children = measureRef.current.children
        if (!container) { return }
        function width(element) { return element.getBoundingClientRect().width }
        function px(value) { return parseFloat(value) || 0 }

        function fit() {
          var css = window.getComputedStyle(chip)
          var host = window.getComputedStyle(container)
          var usable = container.clientWidth - px(host.paddingLeft) - px(host.paddingRight)
          var gap = px(css.columnGap)
          if (!props.preview && host.display.includes('flex') && host.flexDirection.startsWith('row')) {
            var siblings = layoutItems(container).filter(function (item) {
              if (item === wrap || item.contains(wrap)) { return false }
              var style = window.getComputedStyle(item)
              return style.position !== 'absolute' && style.position !== 'fixed'
            })
            var occupied = siblings.reduce(function (total, item) { return total + width(item) + px(host.columnGap) }, 0)
            var minChip = Math.min(160, usable)
            // A wrapping dock can give the chip its own row when there is no usable shared row.
            if (host.flexWrap === 'nowrap' || usable - occupied >= minChip) { usable -= occupied }
          }
          var border = px(css.paddingLeft) + px(css.paddingRight) + px(css.borderLeftWidth) + px(css.borderRightWidth)
          var budget = usable - border - width(children[children.length - 1])
          var shown = 0
          for (var i = 0; i < children.length - 1; i++) {
            budget -= children[i].getBoundingClientRect().width + gap
            // Required status and the first configured field may be shortened.
            if (i > fixedCount && budget < -0.5) { break }
            shown++
          }
          setCount(shown)
        }

        fit()
        var observer = observeLayout([container].concat(Array.from(children)), fit, report)
        if (observer) {
          function observeItems() {
            layoutItems(container).forEach(function (item) {
              if (item !== wrap && !item.contains(wrap)) { observer.observe(item) }
            })
          }
          var mutations
          function observeMutations() {
            observeItems()
            if (!props.preview && typeof MutationObserver === 'function') {
              mutations = new MutationObserver(guardLayout(function (records) {
                if (records.some(function (record) { return !wrap.contains(record.target) })) {
                  observeItems()
                  fit()
                }
              }, report))
              mutations.observe(container, { childList: true, subtree: true })
            }
          }
          guardLayout(observeMutations, report)()
          return function () {
            if (mutations) { mutations.disconnect() }
            observer.disconnect()
          }
        }
        var onResize = guardLayout(fit, report)
        window.addEventListener('resize', onResize)
        return function () { window.removeEventListener('resize', onResize) }
      }, [keys, fixedCount, props.preview, report])

      var visible = items.slice(0, count)
      var labels = [props.T('chipName')].concat(visible.map(function (item) { return item.label })
        .filter(function (label) { return label && label !== props.T('chipName') }))
      var label = labels.join(' · ')
      function renderRow(list, sizing) {
        return h('span', {
          ref: sizing ? measureRef : visibleRef,
          className: 'nt-chip-row ' + (sizing ? 'nt-chip-measure' : 'nt-chip-visible'),
          'aria-hidden': 'true'
        }, list.map(function (item) {
          return h('span', { key: item.id, className: 'nt-chip-item ' + (item.className || ''),
            'data-field': sizing ? undefined : item.id }, item.content)
        }), h('span', { className: 'nt-caret' }, props.open ? '▲' : '▼'))
      }

      return h('div', {
        className: 'nt-chip nt-chip--' + props.cfg.mode + (props.preview ? ' nt-preview-chip' : ''),
        'data-density': props.cfg.density,
        ref: props.anchorRef,
        role: props.preview ? 'img' : 'button',
        tabIndex: props.preview ? undefined : 0,
        'aria-expanded': props.preview ? undefined : props.open,
        'aria-label': props.preview ? props.T('chipPreview') + ' · ' + label : label,
        title: props.preview ? undefined : label,
        onClick: props.onClick,
        onKeyDown: props.onKeyDown
      }, renderRow(items, true), renderRow(visible, false))
    }

    function DisplaySettings(props) {
      var T = props.T
      var cfg = props.cfg
      var onChange = props.onChange

      var modes = [['mini', 'modeMini'], ['full', 'modeFull'], ['fun', 'modeFun']]
      var modeHints = { mini: 'modeMiniHint', full: 'modeFullHint', fun: 'modeFunHint' }
      var fields = CHIP_FIELDS[cfg.mode]

      function toggleField(id) {
        var patch = { fields: {} }
        patch.fields[id] = !cfg.fields[id]
        onChange(patch)
      }


      return h('div', { className: 'nt-display' },
        h(Sect, {
          title: T('sectDisplay'),
          flag: T('instantSave'),
          note: T('sectDisplayNote')
        }),
        h('div', { className: 'nt-rowseg' },
          h('label', null, T('themeLabel')),
          h(Seg, {
            T: T,
            label: T('themeLabel'),
            value: cfg.theme,
            options: [['auto', 'themeAuto'], ['light', 'themeLight'], ['dark', 'themeDark']],
            onChange: function (v) { onChange({ theme: v }) }
          })
        ),
        h('span', { className: 'nt-dot-title', style: { margin: '8px 0 6px' } }, T('mode')),
        h('div', { className: 'nt-modes' },
          modes.map(function (pair) {
            var on = cfg.mode === pair[0]
            return h('button', {
              key: pair[0],
              type: 'button',
              'aria-pressed': on,
              onClick: function () { onChange({ mode: pair[0] }) }
            }, T(pair[1]))
          })
        ),
        h('p', { className: 'nt-modehint' }, T(modeHints[cfg.mode] || 'modeFullHint')),

        h('div', { className: 'nt-rowseg' },
          h('label', null, T('densityLabel')),
          h(Seg, {
            T: T,
            label: T('densityLabel'),
            value: cfg.density,
            options: [['compact', 'densityCompact'], ['cozy', 'densityCozy']],
            onChange: function (v) { onChange({ density: v }) }
          })
        ),
        h('div', { className: 'nt-rowseg' },
          h('label', null, T('placeLabel')),
          h(Seg, {
            T: T,
            label: T('placeLabel'),
            value: cfg.place,
            options: [['left', 'placeLeft'], ['center', 'placeCenter'], ['right', 'placeRight']],
            onChange: function (v) { onChange({ place: v }) }
          })
        ),

        h('span', { className: 'nt-dot-title', style: { margin: '10px 0 6px' } }, T('fieldsLabel')),
        h('div', { className: 'nt-checks' },
          fields.map(function (id) {
            var hint = FIELD_HINTS[id]
            var labelId = 'nt-chip-field-' + id
            var hintId = labelId + '-hint'
            return h('label', { key: id, className: 'nt-check' },
              h('input', {
                type: 'checkbox',
                checked: cfg.fields[id] === true,
                disabled: cfg.hideMoney && MONEY_FIELDS.indexOf(id) >= 0,
                'aria-labelledby': labelId,
                'aria-describedby': hint ? hintId : undefined,
                onChange: function () { toggleField(id) }
              }),
              h('span', null, h('span', { id: labelId }, T(FIELD_LABELS[id])),
                hint ? h('small', { id: hintId, className: 'nt-field-hint' }, T(hint)) : null))
          })
        ),
        cfg.hideMoney ? h('p', { className: 'nt-note' }, T('fieldPrivacyHint')) : null,
        h('p', { className: 'nt-note' }, T('chipPreview')),
        h(Chip, { preview: true, cfg: cfg, model: props.chipModel, T: T }),

        h('label', { className: 'nt-switch' },
          h('input', {
            type: 'checkbox',
            checked: cfg.hideMoney === true,
            onChange: function () { onChange({ hideMoney: !cfg.hideMoney }) }
          }),
          h('span', null, T('hideMoneyLabel'))
        ),
        h('label', { className: 'nt-switch' },
          h('input', {
            type: 'checkbox',
            checked: false,
            onChange: function () { onChange({ hidden: true }) }
          }),
          h('span', null, T('hideChipLabel'))
        ),
        h('p', { className: 'nt-hint', style: { margin: '-2px 0 0' } }, T('hideChipHint'))
      )
    }

    // ---------- 今日时间轴（只读视图，没有任何可点元素） ----------
    function Timeline(props) {
      var T = props.T
      var cfg = props.cfg
      var tl = props.tl

      var stateTxt = ''
      if (!tl.scheduleIssue) {
        if (props.rest) { stateTxt = T('stRest') }
        else if (tl.phase === 'before') { stateTxt = T('tlBefore') }
        else if (tl.phase === 'after') { stateTxt = T('tlAfter') }
        else if (props.status === 'break') { stateTxt = T('stBreak') }
        else { stateTxt = T('stWorking') }
      }

      var head = h('div', { className: 'nt-tl-head' },
        h('span', { className: 'nt-tl-title' }, T('tlTitle')),
        h('span', { className: 'nt-tl-state' }, tl.scheduleIssue ? T('tlNoSchedule') : stateTxt)
      )

      // 排班不可用时保留已知节点，隐藏时间轴进度。
      if (tl.scheduleIssue) {
        var known = []
        if (tl.hasStart) { known.push(h('span', { key: 's' }, T('tlStart') + ' ' + cfg.start)) }
        if (tl.hasEnd) { known.push(h('span', { key: 'e' }, T('tlEnd') + ' ' + cfg.end)) }
        return h('div', { className: 'nt-tl' }, head,
          known.length
            ? h('div', { className: 'nt-tl-known' }, known)
            : h('p', { className: 'nt-note', style: { margin: '0' } }, T('tlNeedTimes'))
        )
      }

      var span = tl.endSec - tl.startSec
      var segs = []
      if (tl.hasBreak) {
        var b0 = (tl.bsSec - tl.startSec) / span
        var b1 = (tl.beSec - tl.startSec) / span
        if (b0 > 0) {
          segs.push(h('span', { key: 'w1', className: 'nt-tl-seg work', style: { left: '0%', width: (b0 * 100).toFixed(2) + '%' } }))
        }
        segs.push(h('span', { key: 'br', className: 'nt-tl-seg rest', style: { left: (b0 * 100).toFixed(2) + '%', width: ((b1 - b0) * 100).toFixed(2) + '%' } }))
        if (b1 < 1) {
          segs.push(h('span', { key: 'w2', className: 'nt-tl-seg work', style: { left: (b1 * 100).toFixed(2) + '%', width: ((1 - b1) * 100).toFixed(2) + '%' } }))
        }
      } else {
        segs.push(h('span', { key: 'w', className: 'nt-tl-seg work', style: { left: '0%', width: '100%' } }))
      }
      segs.push(h('span', { key: 'now', className: 'nt-tl-now', style: { left: (tl.nowPct * 100).toFixed(2) + '%' } }))

      var breakTxt = cfg.breakStart + '–' + hmTxt(tl.beSec)
      var labels = [
        h('span', { key: 's', className: 'nt-tl-lbl' },
          h('b', null, cfg.start), h('i', null, T('tlStart'))),
        tl.hasBreak
          ? h('span', { key: 'b', className: 'nt-tl-lbl mid' },
            h('b', null, breakTxt), h('i', null, T('tlBreak')))
          : null,
        h('span', { key: 'e', className: 'nt-tl-lbl end' },
          h('b', null, cfg.end), h('i', null, T('tlEnd')))
      ]

      var prog = (tl.planned && tl.planned > 0)
        ? h('div', { className: 'nt-tl-prog' },
          h('span', null, T('tlProgress', { a: durTxt(tl.worked, T), b: durTxt(tl.planned, T) })),
          h('span', { className: 'nt-tl-pct' }, Math.round(tl.ratio * 100) + '%'))
        : null

      var ariaParts = [T('tlStart') + ' ' + cfg.start]
      if (tl.hasBreak) { ariaParts.push(T('tlBreak') + ' ' + breakTxt) }
      ariaParts.push(T('tlEnd') + ' ' + cfg.end)

      return h('div', { className: 'nt-tl' },
        head,
        h('div', {
          className: 'nt-tl-track',
          role: 'img',
          'aria-label': ariaParts.join(' · ')
        }, segs),
        h('div', { className: 'nt-tl-labels' }, labels),
        prog
      )
    }

    // ---------- 下班保护设置 ----------
    // 三项独立开关，默认全关；这里只改提醒策略，不碰排班与收入。
    function NotifySettings(props) {
      var T = props.T
      var notify = props.cfg.notify
      var state = React.useState(null)
      var test = state[0]
      var setTest = state[1]
      var permission = notificationPermission()

      function testReminder() {
        var current = notificationPermission()
        if (current !== 'permissionGranted') {
          setTest({ key: 'testUnavailable', permission: current })
          return
        }
        var result = { key: 'testRequested' }
        setTest(result)
        var sent = systemNotify(T('notifyTitle'), T('testMessage'), 'test', function () {
          setTest(function (previous) { return previous === result ? { key: 'testFailed' } : previous })
        })
        if (!sent) { setTest({ key: 'testFailed' }) }
      }

      function patch(part) { props.onChange({ notify: part }) }
      function toggle(key) {
        var p = {}
        p[key] = !(notify[key] === true)
        patch(p)
      }

      return h('div', { className: 'nt-display' },
        h(Sect, {
          title: T('sectNotify'),
          flag: T('instantSave'),
          note: T('sectNotifyNote')
        }),

        h('label', { className: 'nt-switch' },
          h('input', {
            type: 'checkbox',
            checked: notify.preEnd === true,
            onChange: function () { toggle('preEnd') }
          }),
          h('span', null, T('preEndLabel'))
        ),
        h('div', { className: 'nt-rowseg' },
          h('label', null, T('leadLabel')),
          h(Seg, {
            T: T,
            label: T('leadLabel'),
            value: String(notify.lead),
            options: [['5', 'lead5'], ['10', 'lead10'], ['15', 'lead15'], ['30', 'lead30']],
            onChange: function (v) { patch({ lead: Number(v) }) }
          })
        ),
        h('label', { className: 'nt-switch' },
          h('input', {
            type: 'checkbox',
            checked: notify.atEnd === true,
            onChange: function () { toggle('atEnd') }
          }),
          h('span', null, T('atEndLabel'))
        ),
        h('label', { className: 'nt-switch' },
          h('input', {
            type: 'checkbox',
            checked: notify.overtime === true,
            onChange: function () { toggle('overtime') }
          }),
          h('span', null, T('overtimeLabel'))
        ),
        h('p', { className: 'nt-note' }, T('overtimeHint')),
        /* 状态 + 测试合成一个紧凑块：三段独立说明曾把「发送测试提醒」挤出可视区。 */
        h('div', { className: 'nt-notify-state' },
          h('p', { className: 'nt-note' }, T('panelReminder', {
            state: T(notify.preEnd || notify.atEnd ? 'reminderOn' : 'reminderOff')
          }), ' · ', T('systemReminder', { state: T(permission) })),
          h('div', { className: 'nt-actions', style: { justifyContent: 'flex-start', marginTop: '2px' } },
            h('button', { className: 'nt-btn', type: 'button', onClick: testReminder }, T('testReminder')))),
        h('p', { className: 'nt-note', style: { marginBottom: '0' } }, T('notifyNote'), ' ', T('reminderAvailability')),
        h('div', { role: 'status', 'aria-atomic': 'true' }, test ? h('div', { className: 'nt-pv' },
          h('strong', null, T('testMessage')),
          h('p', { className: 'nt-note' }, T(test.key, { state: test.permission ? T(test.permission) : '' }))) : null)
      )
    }

    // ---------- 轻提示 ----------
    // 成功与即时变更的统一反馈：2.4 秒自动消失，不阻塞、不抢焦点、同文案不堆叠。
    // portal 到 body，所以胶囊被隐藏时也看得见（「胶囊已隐藏」必须说给用户听）。
    function useOverlayHeight(text, onMeasure) {
      var report = layoutDiagnostics()
      var ref = React.useRef(null)
      React.useLayoutEffect(function () {
        var el = ref.current
        function remeasure() { onMeasure(el.offsetHeight) }
        remeasure()
        var observer = observeLayout([el], remeasure, report)
        return function () { observer?.disconnect() }
      }, [text, onMeasure, report])
      return ref
    }

    function Toast(props) {
      var ref = useOverlayHeight(props.text, props.onMeasure)
      var node = h('div', {
        ref: ref,
        className: 'nt-toast' + (props.kind === 'err' ? ' err' : ''),
        'data-nt': props.nt,
        style: {
          '--nt-overlay-bottom': props.bottom + 'px',
          '--nt-toast-extra': props.extraBottom + 'px'
        },
        role: props.kind === 'err' ? 'alert' : 'status',
        'aria-live': props.kind === 'err' ? 'assertive' : 'polite',
        'aria-atomic': 'true'
      },
        h('span', { className: 'nt-toast-dot' }),
        h('span', { className: 'nt-toast-text' }, props.text)
      )
      if (ReactDOM) { return ReactDOM.createPortal(node, document.body) }
      return node
    }

    // ---------- 提醒条 ----------
    // 内嵌提示是主路径：不申请任何权限，也不会因为权限被拒而消失。
    // 若浏览器**已经**授予通知权限，则额外发一条系统通知（本插件从不主动申请）。
    function Reminder(props) {
      var ref = useOverlayHeight(props.text, props.onMeasure)
      var node = h('div', {
        ref: ref, className: 'nt-reminder', 'data-nt': props.nt, role: 'status', 'aria-live': 'polite',
        style: { '--nt-overlay-bottom': props.bottom + 'px' }
      },
        h('span', { className: 'nt-reminder-dot' }),
        h('span', { className: 'nt-reminder-text' }, props.text),
        h('button', {
          className: 'nt-reminder-x',
          type: 'button',
          title: props.T('close'),
          'aria-label': props.T('close'),
          onClick: props.onClose
        }, '×')
      )
      if (ReactDOM) { return ReactDOM.createPortal(node, document.body) }
      return node
    }

    function notificationPermission() {
      try {
        if (typeof Notification === 'function') {
          var keys = {
            granted: 'permissionGranted',
            default: 'permissionDefault',
            denied: 'permissionDenied'
          }
          return keys[Notification.permission] || 'permissionUnavailable'
        }
      } catch (e) { /* 当前宿主没有可用的通知接口 */ }
      return 'permissionUnavailable'
    }

    function systemNotify(title, body, kind, onError) {
      if (notificationPermission() !== 'permissionGranted') { return false }
      try {
        var n = new Notification(title, { body: body, tag: 'dsh-niuma-timer-' + kind })
        if (onError) { n.onerror = onError }
        if (typeof n.close === 'function') {
          setTimeout(function () { try { n.close() } catch (e) { /* 已关闭 */ } }, 8000)
        }
        return true
      } catch (e) { return false }
    }

    // ---------- floating panel plumbing ----------
    // 浮层的位置全部由「底部胶囊」的实时测量结果推导：
    //   --nt-left   卡片左边（等于胶囊左沿，clamp 进视口）
    //   --nt-width  卡片宽度（跟随胶囊，上限 560px / 视口宽）
    //   --nt-top    胶囊上沿在视口中的 y，卡片 bottom 就贴到这里
    //   --nt-max-h  卡片最多能长多高（到视口顶部留 10px 为止）
    //   --nt-pointer 小尾巴相对卡片左沿的位置（对准胶囊中线）
    // 只写 CSS 变量，不写任何布局属性，所以 dock / 输入框 / 对话列都不会被撑开。
    var PANEL_MAX_W = 560
    var LAYER_PAD = 12
    var TOP_GAP = 10

    // ---------- 设置分区 ----------
    // 三个分区共用同一套标题 + 一句说明 + 保存方式标记。分区只做组织，不新增能力：
    // 「基础设置」影响收入与工时（要点保存），「显示偏好」「下班保护」改完立即生效。
    function Sect(props) {
      return h('div', { className: 'nt-sect' },
        h('div', { className: 'nt-sect-head' },
          h('span', { className: 'nt-sect-title' }, props.title),
          props.flag ? h('span', { className: 'nt-sect-flag' }, props.flag) : null
        ),
        props.note ? h('p', { className: 'nt-sect-note' }, props.note) : null,
        props.children
      )
    }

    function MonthCalendar(props) {
      var T = props.T
      var overrides = props.overrides
      var now = props.now
      var viewState = React.useState(null)
      var view = viewState[0] || now
      var setView = viewState[1]
      var multiState = React.useState(false)
      var multi = multiState[0]
      var setMulti = multiState[1]
      var selection = React.useState([])
      var selected = selection[0]
      var setSelected = selection[1]
      var confirmState = React.useState(false)
      var confirming = confirmState[0]
      var setConfirming = confirmState[1]
      var errorState = React.useState(false)
      var failed = errorState[0]
      var setFailed = errorState[1]
      var clearRef = React.useRef(null)
      var confirmRef = React.useRef(null)
      var y = view.getFullYear()
      var m = view.getMonth()
      var prefix = dateKey(new Date(y, m, 1)).slice(0, 7)
      var monthLabel = T('calendarMonth', { y: y, m: m + 1 })
      var isCurrentMonth = y === now.getFullYear() && m === now.getMonth()
      var customDays = Object.keys(overrides).filter(function (key) { return key.slice(0, 7) === prefix })
      var picked = selected.filter(function (key) { return key.slice(0, 7) === prefix })
      var days = new Date(y, m + 1, 0).getDate()
      var lead = (new Date(y, m, 1).getDay() + 6) % 7
      var week = T('calWd').split('|')
      var currentMonth = dateKey(now).slice(0, 7)

      function resetSelection() {
        setSelected([])
        setConfirming(false)
        setFailed(false)
      }

      React.useEffect(function () {
        if (props.resetView) {
          setView(null)
          resetSelection()
        }
      }, [props.resetView])
      React.useEffect(function () {
        if (!viewState[0]) { resetSelection() }
      }, [currentMonth])
      React.useLayoutEffect(function () {
        if (confirming && confirmRef.current) { confirmRef.current.focus() }
      }, [confirming])

      function changeMonth(value) {
        setView(value)
        resetSelection()
      }

      async function apply(keys, kind) {
        if (!await props.onSet(keys, kind)) {
          setFailed(true)
          return false
        }
        resetSelection()
        return true
      }

      function pick(key) {
        setFailed(false)
        setSelected(function (previous) {
          var hasKey = previous.indexOf(key) >= 0
          if (!multi) { return hasKey ? [] : [key] }
          return hasKey ? previous.filter(function (value) { return value !== key }) : previous.concat(key)
        })
      }

      var cells = week.map(function (label, i) { return h('span', { key: 'w' + i, className: 'nt-cal-wd' }, label) })
      for (var i = 0; i < lead; i++) { cells.push(h('span', { key: 'b' + i })) }
      for (var d = 1; d <= days; d++) {
        let date = new Date(y, m, d)
        let key = dateKey(date)
        var kind = getDayType(overrides, date)
        var custom = !!overrides[key]
        var today = key === dateKey(now)
        cells.push(h('button', {
          key: key, type: 'button',
          className: 'nt-cal-d ' + kind + (custom ? ' custom' : '') + (today ? ' today' : ''),
          'aria-pressed': picked.indexOf(key) >= 0,
          'aria-current': today ? 'date' : undefined,
          'aria-label': key + ' · ' + T(kind === 'work' ? 'calWork' : 'calRest') + (custom ? ' · ' + T('calCustom') : ''),
          onClick: function () { pick(key) }
        }, String(d)))
      }

      function action(label, kind) {
        return h('button', {
          className: 'nt-cal-btn', type: 'button', disabled: !picked.length,
          onClick: function () { apply(picked, kind) }
        }, T(label))
      }

      return h('div', null,
        h('div', { className: 'nt-cal-bar' },
          h('button', { className: 'nt-cal-btn', type: 'button', 'aria-label': T('calendarPrev'),
            onClick: function () { changeMonth(new Date(y, m - 1, 1)) } }, '‹'),
          h('strong', { 'aria-live': 'polite' }, monthLabel),
          h('button', { className: 'nt-cal-btn', type: 'button', 'aria-label': T('calendarNext'),
            onClick: function () { changeMonth(new Date(y, m + 1, 1)) } }, '›'),
          !isCurrentMonth ? h('button', { className: 'nt-cal-btn', type: 'button',
            onClick: function () { changeMonth(null) } }, T('calendarCurrent')) : null),
        h('p', { className: 'nt-note' }, T('calTotal', { n: monthWorkdays(view, overrides) }), ' · ',
          T('calendarOverrides', { n: customDays.length })),
        h('div', { className: 'nt-cal' }, cells),
        h('div', { className: 'nt-cal-bar' },
          h('button', { className: 'nt-cal-btn', type: 'button', 'aria-pressed': multi,
            onClick: function () { setMulti(!multi); resetSelection() } }, T('calendarMulti')),
          multi ? h('button', { className: 'nt-cal-btn', type: 'button',
            onClick: function () { setMulti(false); resetSelection() } }, T('calendarCancel')) : null,
          h('span', { className: 'nt-cal-sel', 'aria-live': 'polite' }, T('calendarPicked', { n: picked.length }))),
        h('div', { className: 'nt-cal-bar' },
          action('calSetWork', 'work'), action('calSetRest', 'rest'), action('calReset', null)),
        h('div', { className: 'nt-cal-legend' },
          h('span', null, h('i', { className: 'work' }), T('calWork')),
          h('span', null, h('i', { className: 'rest' }), T('calRest')),
          h('span', null, h('i', { className: 'custom' }), T('calCustom'))),
        h('p', { className: 'nt-sect-note' }, T('calNote')),
        h('button', { className: 'nt-cal-btn', type: 'button', ref: clearRef, disabled: !customDays.length,
          'aria-expanded': confirming && customDays.length > 0,
          onClick: function () { setFailed(false); setConfirming(true) } }, T('calendarClear')),
        confirming && customDays.length ? h('div', { className: 'nt-pv', role: 'group', 'aria-label': T('calendarClear') },
          h('p', { className: 'nt-note' }, T('calendarConfirm', { month: monthLabel })),
          h('div', { className: 'nt-cal-bar' },
            h('button', { className: 'nt-cal-btn', type: 'button', ref: confirmRef,
              onClick: function () { setConfirming(false); setFailed(false); clearRef.current.focus() } }, T('calendarAbort')),
            h('button', { className: 'nt-btn primary', type: 'button',
              onClick: function () { apply(customDays, null) } }, T('calendarConfirmAction')))) : null,
        failed ? h('p', { className: 'nt-err', role: 'alert' }, T('errSave')) : null)
    }

    // ---------- 实时计算预览 ----------
    // 预览与正式仪表盘共用计算结果，草稿在保存前仅用于预览。
    function Preview(props) {
      var T = props.T
      var draft = props.draft
      var hideMoney = props.hideMoney
      var now = props.now

      var draftCfg = mergeCfg(props.cfg, {
        salary: draft.salary,
        start: draft.start,
        end: draft.end,
        breakStart: draft.breakStart,
        breakMin: draft.breakMin
      })
      var pr = compute(draftCfg, now)

      function item(key, label, value) {
        return h('div', { key: key, className: 'nt-pv-item' },
          h('span', { className: 'nt-pv-k' }, label),
          h('span', { className: 'nt-pv-v' }, value))
      }
      var body = h('div', null,
        pr.incomeIssue ? h('p', { className: 'nt-pv-warn' }, T(pr.incomeIssue)) : null,
        h('div', { className: 'nt-pv-grid' },
          item('wd', T('pvWorkdays'), String(pr.totalWorkdays)),
          item('net', T('pvNet'), pr.netSec ? durTxt(pr.netSec, T) : '—'),
          !hideMoney ? item('today', T('title'), currency(pr.todayEarn)) : null,
          !hideMoney ? item('month', T('monthTotal'), currency(pr.monthEarn)) : null,
          !hideMoney ? item('day', T('pvDayPay'), currency(pr.dayPay)) : null,
          !hideMoney ? item('hour', T('pvHourPay'), currency(pr.hourPay, 1)) : null,
          !hideMoney ? item('sec', T('pvSecPay'), currency(pr.secPay, 4)) : null
        ),
        /* 隐藏金额时金额行整行不渲染，这里说明一句，免得只剩两行让人以为预览坏了。
           与面板里“金额已隐藏”的既有处理方式一致。 */
        hideMoney ? h('p', { className: 'nt-note' }, T('pvHidden')) : null)

      return h('div', { className: 'nt-pv' },
        h('div', { className: 'nt-pv-head' },
          h('span', { className: 'nt-pv-title' }, T('pvTitle')),
          h('span', { className: 'nt-pv-badge' }, T('pvBadge'))),
        props.isSample ? h('span', { className: 'nt-sample' }, T('obSampleBadge')) : null,
        body,
        h('p', { className: 'nt-note' }, T('estimateNote'), ' ', T('recalcNote'))
      )
    }

    function EstimateBasis(props) {
      var T = props.T
      var r = props.result
      function line(label, value) {
        return h('div', { className: 'nt-pv-item' },
          h('span', { className: 'nt-pv-k' }, T(label)),
          h('span', { className: 'nt-pv-v' }, value))
      }
      // 预估异常时默认展开：修复按钮若藏在收起的 details 里，用户根本看不到入口。
      return h('details', { className: 'nt-pv nt-basis', open: r.incomeIssue ? true : undefined },
        h('summary', null, T('estimateBasis')),
        h('div', { className: 'nt-pv-grid' },
          line('pvWorkdays', r.totalWorkdays), line('basisDaysElapsed', r.doneDays),
          line('pvNet', r.netSec ? durTxt(r.netSec, T) : '—'),
          line('basisTimeToday', r.netSec ? durTxt(r.worked, T) : '—'),
          line('fieldProgress', r.netSec ? (r.progress * 100).toFixed(1) + '%' : '—'),
          !props.hideMoney ? h(React.Fragment, null,
            line('basisSalary', currency(validSalary(props.salary) ? Number(props.salary) : null)),
            line('dayPay', currency(r.dayPay)), line('title', currency(r.todayEarn)),
            line('monthTotal', currency(r.monthEarn))) : null),
        h('p', { className: 'nt-note' }, T('estimateNote'), ' ', T('recalcNote')),
        r.incomeIssue ? h('div', null,
          h('p', { className: 'nt-pv-warn' }, T(r.incomeIssue)),
          h('button', { className: 'nt-btn', type: 'button', onClick: props.onRepair },
            T(r.incomeIssue === 'pvZeroDays' ? 'fixWorkdays' : 'fixSettings'))) : null)
    }

    function keepDialogFocus(e) {
      if (e.key !== 'Tab') { return }
      var controls = Array.from(e.currentTarget.querySelectorAll('button, input, summary, a[href], [tabindex]'))
        .filter(function (el) { return el.tabIndex >= 0 && !el.disabled && el.getClientRects().length > 0 })
      if (!controls.length) { e.preventDefault(); return }
      var first = controls[0]
      var last = controls[controls.length - 1]
      if (e.shiftKey ? e.target === first : e.target === last) {
        e.preventDefault()
        var target = e.shiftKey ? last : first
        target.focus()
      }
    }

    // ---------- 未保存修改确认 ----------
    function LeaveConfirm(props) {
      var T = props.T
      var stayRef = React.useRef(null)
      var maskRef = React.useRef(null)
      React.useLayoutEffect(function () { stayRef.current.focus() }, [])
      // Esc 用文档级监听：弹层是 portal 到 body 的，事件不一定冒泡到 mask 本身
      // （实测焦点在按钮内时 React 的 mask onKeyDown 收不到），而 Esc 必须等于「继续编辑」。
      React.useEffect(function () {
        function onKey(e) {
          if (e.key !== 'Escape') { return }
          e.preventDefault()
          e.stopPropagation()
          props.onStay()
        }
        document.addEventListener('keydown', onKey, true)
        return function () { document.removeEventListener('keydown', onKey, true) }
      }, [props.onStay])
      var node = h('div', { className: 'nt-mask', 'data-nt': props.nt, role: 'dialog', 'aria-modal': 'true', ref: maskRef,
        'aria-label': T('leaveTitle'), onKeyDown: function (e) {
          if (e.key !== 'Escape') { keepDialogFocus(e) }
        } },
        h('div', { className: 'nt-modal' },
          h('span', { className: 'nt-modal-title' }, T('leaveTitle')),
          h('p', { className: 'nt-modal-lead' }, T('leaveBody')),
          h('div', { className: 'nt-modal-foot' },
            h('button', { className: 'nt-btn', type: 'button', ref: stayRef, onClick: props.onStay }, T('leaveStay')),
            h('button', { className: 'nt-btn', type: 'button', onClick: props.onDiscard }, T('leaveDiscard')),
            h('button', { className: 'nt-btn primary', type: 'button', onClick: props.onSave }, T('leaveSave'))
          )
        )
      )
      return ReactDOM ? ReactDOM.createPortal(node, document.body) : node
    }

    // ---------- 首次使用引导 ----------
    // 完成设置后才启用正式预估；稍后设置会保留未设置状态。
    function Onboard(props) {
      var T = props.T
      var cfg = props.cfg
      var state = React.useState(function () { return draftOf(cfg) })
      var draft = state[0]
      var setDraft = state[1]
      var failedState = React.useState(false)
      var failed = failedState[0]
      var setFailed = failedState[1]
      var schedule = timelineOf(draft, props.now)
      var code = validSalary(draft.salary) ? schedule.scheduleIssue : 'salary'
      var field = draftErrorField(code, schedule)
      var formRef = React.useRef(null)

      React.useLayoutEffect(function () {
        formRef.current.querySelector('input').focus()
      }, [])

      function patch(key, value) {
        setDraft(function (previous) { return Object.assign({}, previous, { [key]: value }) })
        setFailed(false)
      }

      async function save(e) {
        e.preventDefault()
        if (code) {
          document.getElementById('nt-setup-' + field).focus()
          return
        }
        setFailed(!await props.onFinish({
          salary: Number(draft.salary), start: draft.start, end: draft.end,
          breakStart: draft.breakStart, breakMin: Number(draft.breakMin)
        }))
      }

      var node = h('div', { className: 'nt-mask', 'data-nt': props.nt, role: 'dialog', 'aria-modal': 'true', 'aria-label': T('obTitle') },
        h('form', { className: 'nt-modal nt-setup', ref: formRef, onSubmit: save, onKeyDown: keepDialogFocus, noValidate: true },
          h('span', { className: 'nt-modal-title' }, T('obTitle')),
          h('p', { className: 'nt-modal-lead' }, T('obLead')),
          h(ScheduleFields, { T: T, draft: draft, hideMoney: cfg.hideMoney, prefix: 'nt-setup-',
            onChange: patch, errorField: field, errorText: code ? T(ERR_KEY[code]) : '' }),
          h(Preview, { T: T, cfg: cfg, draft: draft, now: props.now, hideMoney: cfg.hideMoney, isSample: sameDraft(draft, draftOf(cfg)) }),
          h('p', { className: 'nt-note' }, T('obCalHint')),
          failed ? h('p', { className: 'nt-err', role: 'alert' }, T('errSave')) : null,
          h('div', { className: 'nt-modal-foot' },
            h('button', { className: 'nt-btn', type: 'button',
              onClick: async function () { setFailed(!await props.onSkip()) } }, T('obLater')),
            h('button', { className: 'nt-btn primary', type: 'submit' }, T('obFinish')))))
      return ReactDOM ? ReactDOM.createPortal(node, document.body) : node
    }

    function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n) }

    function measure(anchor) {
      var out = { left: '0px', width: PANEL_MAX_W + 'px', top: '0px', 'max-h': '72vh', pointer: '50%' }
      if (!anchor || typeof window === 'undefined') { return out }
      var box = anchor.getBoundingClientRect()
      var vw = window.innerWidth || document.documentElement.clientWidth || 0
      if (!vw) { return out }
      var narrow = vw <= 620
      var width = narrow ? (vw - LAYER_PAD * 2) : clamp(Math.min(Math.max(box.width, 400), PANEL_MAX_W, vw - LAYER_PAD * 2), 280, PANEL_MAX_W)
      var left = narrow ? LAYER_PAD : clamp(box.left + (box.width - width) / 2, LAYER_PAD, Math.max(LAYER_PAD, vw - width - LAYER_PAD))
      var height = Math.min(window.innerHeight, window.visualViewport?.height || Infinity)
      var top = clamp(Math.max(box.top - 8, Math.min(220, height - 12)), 12, height - 12)
      out.left = Math.round(left) + 'px'
      out.width = Math.round(width) + 'px'
      out.top = Math.round(top) + 'px'
      out['max-h'] = Math.max(24, Math.round(top - TOP_GAP)) + 'px'
      out.pointer = Math.round(clamp(box.left + box.width / 2 - left, 22, width - 22)) + 'px'
      return out
    }

    function watchAnchor(anchor, remeasure, report) {
      remeasure()
      var frame = null
      function enqueue() {
        if (frame !== null) { return }
        frame = window.requestAnimationFrame(guardLayout(function () { frame = null; remeasure() }, report))
      }
      var observer = null
      if (anchor) {
        var composer = anchor.closest('[data-slot="conversation.composer"]')
        var targets = [anchor, layoutContainer(anchor), composer,
          composer?.querySelector('[contenteditable="true"], textarea')]
        observer = observeLayout(targets.filter(Boolean), enqueue, report)
      }
      window.addEventListener('resize', enqueue)
      window.addEventListener('scroll', enqueue, true)
      window.visualViewport?.addEventListener('resize', enqueue)
      return function () {
        if (observer) { observer.disconnect() }
        if (frame !== null) { window.cancelAnimationFrame(frame) }
        window.removeEventListener('resize', enqueue)
        window.removeEventListener('scroll', enqueue, true)
        window.visualViewport?.removeEventListener('resize', enqueue)
      }
    }

    function overlayBottom(anchor, viewportHeight, overlayHeight) {
      if (!anchor) { return 12 }
      var preferred = Math.ceil(viewportHeight - anchor.getBoundingClientRect().top + 8)
      var highest = Math.max(12, viewportHeight - overlayHeight - 12)
      return clamp(preferred, 12, highest)
    }

    function FloatingPanel(props) {
      var report = layoutDiagnostics()
      var anchor = props.anchor
      var onClose = props.onClose
      var card = React.useRef(null)
      var pos = React.useState(function () { return measure(anchor) })
      var setPos = pos[1]

      React.useLayoutEffect(function () {
        var first = card.current.querySelector('summary, button, input')
        var start = first || card.current
        start.focus({ preventScroll: true })
        return function () { if (anchor && anchor.isConnected) { anchor.focus({ preventScroll: true }) } }
      }, [anchor])

      React.useLayoutEffect(function () {
        function remeasure() {
          var next = measure(anchor)
          setPos(function (previous) {
            return Object.keys(next).every(function (key) { return previous[key] === next[key] }) ? previous : next
          })
        }
        return watchAnchor(anchor, remeasure, report)
      }, [anchor, props.place, report])

      React.useEffect(function () {
        if (props.modalOpen) { return }
        function onKey(e) { if (e.key === 'Escape' && card.current?.contains(e.target)) { onClose() } }
        function onDown(e) {
          var node = card.current
          if (node && e.target instanceof Node && node.contains(e.target)) { return }
          if (anchor && e.target instanceof Node && anchor.contains(e.target)) { return }
          if (e.target instanceof Element && e.target.closest('.nt-reminder')) { return }
          onClose()
        }
        document.addEventListener('keydown', onKey)
        document.addEventListener('mousedown', onDown, true)
        return function () {
          document.removeEventListener('keydown', onKey)
          document.removeEventListener('mousedown', onDown, true)
        }
      }, [anchor, onClose, props.modalOpen])

      var style = {
        '--nt-left': pos[0].left,
        '--nt-width': pos[0].width,
        '--nt-top': pos[0].top,
        '--nt-max-h': pos[0]['max-h'],
        '--nt-pointer': pos[0].pointer
      }

      var layer = h('div', { className: 'nt-layer', 'data-nt': props.nt },
        h('div', {
          className: 'nt-panel',
          'data-nt': props.nt,
          ref: card,
          style: style,
          role: 'dialog',
          tabIndex: -1,
          'aria-modal': 'true',
          'aria-label': props.label,
          onKeyDown: keepDialogFocus
        }, props.children, h('div', { className: 'nt-pointer' }))
      )

      if (ReactDOM) { return ReactDOM.createPortal(layer, document.body) }
      return layer
    }

    var clockSubscribers = new Set()
    var clockTimer = null

    function planClock(now) {
      clearTimeout(clockTimer)
      clockTimer = null
      if (!clockSubscribers.size) { return }
      pruneReminderMemory(dateKey(new Date(now)))
      var next = Infinity
      clockSubscribers.forEach(function (entry) { next = Math.min(next, entry.next(now)) })
      clockTimer = setTimeout(refreshClock, Math.max(1, next - now))
    }

    function refreshClock() {
      var now = clock.now()
      clockSubscribers.forEach(function (entry) { entry.refresh(now) })
      planClock(now)
    }

    function subscribeClock(entry) {
      if (!clockSubscribers.size) {
        document.addEventListener('visibilitychange', refreshClock)
        window.addEventListener('focus', refreshClock)
        window.addEventListener('pageshow', refreshClock)
      }
      clockSubscribers.add(entry)
      planClock(clock.now())
      return function () {
        clockSubscribers.delete(entry)
        if (!clockSubscribers.size) {
          document.removeEventListener('visibilitychange', refreshClock)
          window.removeEventListener('focus', refreshClock)
          window.removeEventListener('pageshow', refreshClock)
        }
        planClock(clock.now())
      }
    }

    function nextClockTime(now, cfg, visible, live, trusted, presented) {
      var date = new Date(now)
      var midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime()
      // An absolute minute-boundary wake also detects device clock and timezone changes.
      var next = Math.min(midnight, Math.floor(now / 60000) * 60000 + 60000)
      if (!trusted || getDayType(cfg.overrides, date) === 'rest') { return next }
      var timeline = timelineOf(cfg, date)
      if (timeline.scheduleIssue) { return next }
      var today = new Date(date.getFullYear(), date.getMonth(), date.getDate())
      var boundaries = [timeline.startSec, timeline.bsSec, timeline.beSec, timeline.endSec]
      if (cfg.notify.preEnd) { boundaries.push(timeline.endSec - cfg.notify.lead * 60) }
      if (cfg.notify.atEnd) { boundaries.push(timeline.endSec + 3600) }
      boundaries.forEach(function (seconds) {
        if (seconds == null || seconds < 0 || seconds >= 86400) { return }
        var at = new Date(today)
        at.setHours(0, 0, seconds, 0)
        if (at.getTime() > now) { next = Math.min(next, at.getTime()) }
      })
      if (visible && live && timeline.nowSec >= timeline.startSec && timeline.nowSec < timeline.endSec) {
        next = Math.min(next, Math.floor(now / 1000) * 1000 + 1000)
      }
      // A competing tab may have released its claim or the short lease may have expired.
      var kind = reminderKind(cfg.notify, {
        untilEnd: Math.max(0, timeline.endSec - timeline.nowSec),
        pastEnd: timeline.nowSec - timeline.endSec
      })
      if (kind && !presented.has(dateKey(date) + ':' + kind)) {
        next = Math.min(next, now + 15000)
      }
      return next
    }

    function NiumaTimer() {
      var report = layoutDiagnostics()
      var cfgState = React.useState(function () {
        return { cfg: blankConfig(), state: 'empty', revision: 0 }
      })
      var snapshot = cfgState[0], setSnapshot = cfgState[1]
      var cfg = snapshot.cfg
      var trusted = snapshot.state === 'valid'
      var openState = React.useState(false)
      var open = openState[0]
      var setOpen = openState[1]
      var formState = React.useState(false)
      var showForm = formState[0]
      var setShowForm = formState[1]
      var displayState = React.useState(false)
      var showDisplay = displayState[0]
      var setShowDisplay = displayState[1]
      var notifyState = React.useState(false)
      var showNotify = notifyState[0]
      var setShowNotify = notifyState[1]
      var bannerState = React.useState(null)
      var banner = bannerState[0]
      var setBanner = bannerState[1]
      var tickState = React.useState(function () { return clock.now() })
      var tick = tickState[0]
      var setTick = tickState[1]
      var overtimeState = React.useState(null)
      var overtimeRecord = overtimeState[0]
      var overtime = overtimeRecord?.entry
      var overtimePending = React.useRef(false)
      var overtimeError = React.useState('')
      // 草稿放在这里而不是 Settings 里面：切分区、关面板都不会丢，
      // 「继续编辑」才能真的回到原处；「放弃修改」只要重设草稿即可。
      var draftState = React.useState(function () { return draftOf(cfg) })
      var draft = draftState[0]
      var draftRef = React.useRef(draft)
      function setDraft(update) {
        var next = typeof update === 'function' ? update(draftRef.current) : update
        draftRef.current = next
        draftState[1](next)
      }
      var errState = React.useState('')
      var errMsg = errState[0]
      var setErr = errState[1]
      var savedState = React.useState(false)
      var savedFlag = savedState[0]
      var setSavedFlag = savedState[1]
      var leaveState = React.useState(false)
      var askLeave = leaveState[0]
      var setAskLeave = leaveState[1]
      var pendState = React.useState('none')
      var pending = pendState[0]
      var setPending = pendState[1]
      var guideState = React.useState(false)
      var showGuide = guideState[0]
      var setShowGuide = guideState[1]
      var chipRef = React.useRef(null)
      var visibilityFocus = React.useRef(null)
      React.useLayoutEffect(function () {
        // Only a local, successfully saved visibility change moves focus.
        if (visibilityFocus.current !== cfg.hidden) { return }
        visibilityFocus.current = null
        if (chipRef.current) { chipRef.current.focus({ preventScroll: true }) }
      }, [cfg.hidden])

      // 外观：跟随系统时监听 prefers-color-scheme 的 change，系统切换无需刷新。
      var sysState = React.useState(systemPrefersDark)
      var sysDark = sysState[0]
      var setSysDark = sysState[1]
      // 轻提示：同一时刻只有一条，新的替换旧的（不堆叠）。
      var toastState = React.useState(null)
      var toast = toastState[0]
      var setToast = toastState[1]
      var toastTimer = React.useRef(null)
      var toastSeq = React.useRef(0)
      // REQ-02：提醒条可见时，Toast 抬到提醒上方；高度用实测值，不写死。
      var remHState = React.useState(0)
      var reminderH = remHState[0]
      var setReminderH = remHState[1]
      var toastHeight = React.useState(0)
      var overlayGap = banner && toast ? 12 : 0
      var toastExtra = banner ? reminderH + overlayGap : 0
      var overlayHeight = (banner ? reminderH : 0) + (toast ? toastHeight[0] : 0) + overlayGap
      var overlayOffset = React.useState(12)
      var overlayVisible = Boolean(banner || toast)
      React.useLayoutEffect(function () {
        if (!overlayVisible) { return }
        var anchor = chipRef.current
        return watchAnchor(anchor, function () {
          overlayOffset[1](overlayBottom(anchor, window.innerHeight, overlayHeight))
        }, report)
      }, [overlayVisible, overlayHeight, cfg.hidden, cfg.place, open, report])

      function showToast(text, kind) {
        if (!text) { return }
        if (toastTimer.current) { clearTimeout(toastTimer.current) }
        toastSeq.current = toastSeq.current + 1
        setToast({ text: text, kind: kind === 'err' ? 'err' : 'ok', seq: toastSeq.current })
        toastTimer.current = setTimeout(function () {
          setToast(null)
          toastTimer.current = null
        }, 2400)
      }

      React.useEffect(function () {
        try {
          if (typeof window === 'undefined' || !window.matchMedia) { return undefined }
          var mq = window.matchMedia('(prefers-color-scheme: dark)')
          var onChange = function (e) { setSysDark(e && e.matches === true) }
          setSysDark(mq.matches === true)
          if (mq.addEventListener) { mq.addEventListener('change', onChange) }
          else if (mq.addListener) { mq.addListener(onChange) }
          return function () {
            if (mq.removeEventListener) { mq.removeEventListener('change', onChange) }
            else if (mq.removeListener) { mq.removeListener(onChange) }
          }
        } catch (e) { return undefined }
      }, [])

      React.useEffect(function () {
        return function () { if (toastTimer.current) { clearTimeout(toastTimer.current) } }
      }, [])

      var mounted = React.useRef(false)
      var mountVersion = React.useRef(0)
      var channel = React.useRef(null)
      var snapshotRef = React.useRef(snapshot)
      var draftBase = React.useRef(snapshot)
      var readyState = React.useState(false)
      var ready = readyState[0], setReady = readyState[1]
      var problemState = React.useState('')
      var problem = problemState[0], setProblem = problemState[1]
      var newerState = React.useState(false)
      var newer = newerState[0], setNewer = newerState[1]
      var conflictState = React.useState(null)
      var conflict = conflictState[0], setConflict = conflictState[1]
      var conflictRef = React.useRef(null)
      React.useLayoutEffect(function () {
        if (conflict && open && conflictRef.current) { conflictRef.current.focus() }
      }, [conflict, open])
      var retryWrite = React.useRef(null)
      var busy = React.useRef(false)
      var openedRef = React.useRef(false)

      var reminderTick = React.useRef(function () {})
      var clockPolicy = React.useRef(null)
      var visibleFields = CHIP_FIELDS[cfg.mode]
      var liveClock = open || !cfg.hidden && (
        !cfg.hideMoney && (cfg.fields.amount || visibleFields.includes('month') && cfg.fields.month) ||
        visibleFields.includes('progress') && cfg.fields.progress
      )
      clockPolicy.current = {
        cfg: cfg, live: liveClock, trusted: trusted && ready,
        visible: !cfg.hidden || open
      }

      React.useEffect(function () {
        return subscribeClock({
          next: function (at) {
            var policy = clockPolicy.current
            var visible = document.visibilityState === 'visible' && policy.visible
            return nextClockTime(at, policy.cfg, visible, policy.live, policy.trusted, localReminders)
          },
          refresh: function (at) {
            if (document.visibilityState === 'visible') { setTick(at) }
            reminderTick.current()
          }
        })
      }, [])

      React.useEffect(function () {
        planClock(clock.now())
        if (document.visibilityState === 'visible') { setTick(clock.now()) }
        reminderTick.current()
      }, [cfg, ready, open])

      var localeState = React.useState(readLocale)
      var locale = localeState[0]
      var setLocale = localeState[1]
      React.useEffect(function () {
        if (localeService) {
          var unsubscribe = localeService.subscribe(function () { setLocale(readLocale()) })
          // The service may have changed between render and effect subscription.
          setLocale(readLocale())
          return unsubscribe
        }
        if (typeof MutationObserver === 'function') {
          var observer = new MutationObserver(function () { setLocale(readLocale()) })
          observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
          return function () { observer.disconnect() }
        }
      }, [])
      var T = React.useCallback(function (key, vars) {
        return translate ? translate(key, vars) : tr(locale, key, vars)
      }, [locale])

      var now = new Date(tick)
      var estimateConfig = trusted ? cfg : Object.assign({}, cfg, { salary: '', start: '', end: '' })
      var tl = timelineOf(estimateConfig, now)
      var todayKey = dateKey(now)
      var calendar = React.useMemo(function () {
        return { total: monthWorkdays(now, cfg.overrides), elapsed: workdaysBeforeToday(now, cfg.overrides) }
      }, [todayKey, cfg.overrides])
      var r = compute(estimateConfig, now, tl, calendar)
      var active = trusted && overtimeIsValid(overtime, cfg, now, r)
      var statusKey = !trusted ? 'tlNoSchedule' : active ? 'stOvertime' : {
        working: 'stWorking', break: 'stBreak', off: 'stOff', idle: 'stIdle',
        rest: 'stRest', invalid: 'tlNoSchedule'
      }[r.status]
      var stampClass = 'nt-stamp' + (r.status === 'break' ? ' blue' : r.status === 'off' ? ' green'
        : r.status === 'working' ? '' : ' grey')
      var moneyHidden = cfg.hideMoney === true
      var nt = resolveTheme(cfg.theme, sysDark)
      var subLine = r.incomeIssue ? T(r.incomeIssue)
        : r.status === 'rest' ? T('restLine')
          : r.status === 'idle' ? T('idleLine', { t: cfg.start })
            : r.status === 'off' ? T('offLineHid')
              : T('workedLine', { a: durTxt(r.worked, T), b: durTxt(r.remainingWork, T) })
      var capped = r.status === 'off' || r.status === 'rest'
      var monthRatio = r.incomeIssue ? null : r.monthEarn / r.salary
      var pastEndMins = Math.floor(r.pastEnd / 60)
      var otLine = cfg.notify.overtime && r.status === 'off' && r.pastEnd > 0
        ? h('div', { className: 'nt-ot' }, pastEndMins < 1
          ? T('otJustNow') : T('otOvertime', { n: pastEndMins }))
        : null

      React.useEffect(function () {
        if (ready && trusted) { refreshOvertime() }
      }, [todayKey, snapshot.revision, ready, trusted, active])

      function acceptConfig(saved, keepDraft) {
        var previous = snapshotRef.current
        if (saved.revision < previous.revision && saved.state !== 'corrupt' && saved.state !== 'unsupported') { return }
        var edited = !sameDraft(draftRef.current, draftOf(draftBase.current.cfg))
        if (!edited && !keepDraft) {
          draftBase.current = saved
          setDraft(draftOf(saved.cfg))
        } else if (saved.revision !== draftBase.current.revision) {
          setNewer(true)
        }
        snapshotRef.current = saved
        setSnapshot(saved)
        setProblem(saved.state === 'unavailable' ? 'storageUnavailable' : '')
        if (saved.state !== 'empty' || saved.cfg.onboard === 'skipped') { setShowGuide(false) }
      }

      async function refreshConfig() {
        var version = mountVersion.current
        function live() { return mounted.current && version === mountVersion.current }
        try {
          var saved = await loadConfig(true)
          if (!live()) { return }
          if (saved.state === 'unavailable') {
            setProblem('storageUnavailable')
            setShowGuide(false)
          } else {
            acceptConfig(saved)
            setShowGuide(saved.state === 'empty' && saved.cfg.onboard === 'none' && !openedRef.current)
          }
        } catch (e) {
          if (live()) {
            if (snapshotRef.current.revision === 0 && snapshotRef.current.raw === undefined) {
              var legacy = readLegacyConfig()
              if (legacy.state !== 'unavailable') { acceptConfig(legacy) }
            }
            setProblem('storageUnavailable')
            setShowGuide(false)
          }
        } finally {
          if (live()) { setReady(true) }
        }
      }

      React.useEffect(function () {
        mounted.current = true
        mountVersion.current++
        try {
          if (typeof BroadcastChannel === 'function') {
            channel.current = new BroadcastChannel(DATA_SIGNAL)
            channel.current.onmessage = function (event) {
              if (event.data === OVERTIME_SIGNAL) { refreshOvertime() }
              else { refreshConfig() }
            }
          }
        } catch (e) { /* Focus and storage events also refresh the authoritative record. */ }
        function onStorage(event) {
          if (event.key === OVERTIME_SIGNAL || event.key === null) { refreshOvertime() }
          if (event.key === DATA_SIGNAL || event.key === null) { refreshConfig() }
        }
        function onResume() { refreshConfig(); refreshOvertime() }
        window.addEventListener('storage', onStorage)
        window.addEventListener('focus', onResume)
        window.addEventListener('pageshow', onResume)
        refreshConfig()
        return function () {
          mounted.current = false
          window.removeEventListener('storage', onStorage)
          window.removeEventListener('focus', onResume)
          window.removeEventListener('pageshow', onResume)
          if (channel.current) { channel.current.close(); channel.current = null }
        }
      }, [])

      function announceRevision(revision) {
        if (channel.current) {
          try { channel.current.postMessage(revision) } catch (e) { /* storage event fallback */ }
        }
        try { localStorage.setItem(DATA_SIGNAL, JSON.stringify([revision, clock.now()])) }
        catch (e) { /* Focus and pageshow still reload the record. */ }
      }

      function acceptOvertime(result) {
        overtimeState[1](function (previous) {
          return !previous || result.record.revision > previous.revision ? result.record : previous
        })
        if (result.status !== 'saved') { return }
        try { channel.current?.postMessage(OVERTIME_SIGNAL) } catch (e) { /* Storage event fallback. */ }
        try { localStorage.setItem(OVERTIME_SIGNAL, String(result.record.revision)) }
        catch (e) { /* Resume reads the authoritative record. */ }
      }

      async function refreshOvertime() {
        if (!mounted.current || snapshotRef.current.state !== 'valid') { return }
        var version = mountVersion.current
        try {
          var result = await changeOvertime('recover')
          if (mounted.current && version === mountVersion.current) { acceptOvertime(result) }
        } catch (e) {
          if (mounted.current && version === mountVersion.current) { overtimeError[1]('otSaveFailed') }
        }
      }

      async function toggleOvertime() {
        if (overtimePending.current) { return }
        var action = active ? 'stop' : 'start'
        var clicked = clock.now()
        var version = mountVersion.current
        function live() { return mounted.current && version === mountVersion.current }
        overtimePending.current = true
        try {
          var known = overtimeRecord?.revision ? overtimeRecord : (await changeOvertime('recover')).record
          var result = await changeOvertime(action, known.revision, clicked)
          if (!live()) { return }
          acceptOvertime(result)
          setTick(clock.now())
          var error = result.status === 'conflict' ? 'otConflict' : result.status === 'blocked' ? 'otSaveFailed' : ''
          overtimeError[1](error)
          if (result.status === 'saved') { showToast(T(action === 'stop' ? 'otStopped' : 'otStarted')) }
        } catch (e) {
          if (live()) { overtimeError[1]('otSaveFailed') }
        } finally { overtimePending.current = false }
      }

      var overtimeControls = trusted && ready && !problem && r.status === 'off' && !r.incomeIssue ? h('div', { className: 'nt-actions' },
        active ? h('span', { className: 'nt-note' }, T('otConfirmed', {
          n: Math.floor((tick - Date.parse(overtime.confirmedAt)) / 60000)
        })) : null,
        overtimeError[0] ? h('span', { className: 'nt-err', role: 'alert' }, T(overtimeError[0])) : null,
        overtimeError[0] === 'otSaveFailed' ? h(DiagnosticCopy, { T: T, code: 'OVERTIME_WRITE', storage: 'unavailable' }) : null,
        h('button', { key: active ? 'stop' : 'start', className: 'nt-btn', type: 'button', onClick: toggleOvertime },
          T(active ? 'otStop' : 'otStart'))
      ) : null

      var ledgerHealthy = React.useState(true)
      function reminderCandidate(saved, at) {
        if (!mounted.current || saved.state !== 'valid' || !saved.authoritative ||
            !saved.cfg.notify.preEnd && !saved.cfg.notify.atEnd) { return null }
        var date = new Date(at)
        if (getDayType(saved.cfg.overrides, date) === 'rest') { return null }
        var timeline = timelineOf(saved.cfg, date)
        if (timeline.scheduleIssue) { return null }
        var result = { untilEnd: Math.max(0, timeline.endSec - timeline.nowSec), pastEnd: timeline.nowSec - timeline.endSec }
        var kind = reminderKind(saved.cfg.notify, result)
        return kind ? { day: dateKey(date), kind: kind, revision: saved.revision, cfg: saved.cfg, result: result } : null
      }

      var lastReminderCheck = React.useRef(null)
      reminderTick.current = function () {
        var at = clock.now()
        var candidate = ready && reminderCandidate(snapshotRef.current, at)
        var version = mountVersion.current
        function live() { return mounted.current && version === mountVersion.current }
        function storageStatus(healthy) { if (live()) { ledgerHealthy[1](healthy) } }
        if (!candidate || localReminders.has(candidate.day + ':' + candidate.kind)) {
          if (pendingLedgerSync.size && (lastReminderCheck.current?.at ?? 0) + 15000 <= at) {
            lastReminderCheck.current = { at: at }
            syncPendingLedger(dateKey(new Date(at)), storageStatus)
          }
          return
        }
        var previous = lastReminderCheck.current
        if (previous && previous.day === candidate.day && previous.kind === candidate.kind &&
            previous.revision === candidate.revision && at >= previous.at && at - previous.at < 15000) { return }
        candidate.at = at
        lastReminderCheck.current = candidate
        deliverReminder(candidate, async function () {
          if (!live()) { return null }
          var latest = await loadConfig(false)
          return live() ? reminderCandidate(latest, clock.now()) : null
        }, function (latest) {
          if (!live() || snapshotRef.current.revision > latest.revision) { return false }
          var actual = reminderCandidate({ state: 'valid', authoritative: true, cfg: latest.cfg, revision: latest.revision }, clock.now())
          if (!actual || actual.day !== latest.day || actual.kind !== latest.kind) { return false }
          var text = actual.kind === 'preEnd'
            ? T('remPreEnd', { t: countdownTxt(actual.result.untilEnd, T) })
            : T('remAtEnd', { t: actual.cfg.end })
          setBanner({ kind: actual.kind, text: text })
          systemNotify(T('notifyTitle'), text, actual.kind)
          return true
        }, storageStatus).then(function () {
          if (live() && localReminders.has(candidate.day + ':' + candidate.kind)) { planClock(clock.now()) }
        })
      }

      // Rebuild the calendar cells only when the panel is visible and the day or overrides change.
      var dots = React.useMemo(function () {
        if (!open) { return [] }
        var ovMap = cfg.overrides || {}
        var dots = []
        var dayCount = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
        for (var d = 1; d <= dayCount; d++) {
          var date = new Date(now.getFullYear(), now.getMonth(), d)
          var dayType = getDayType(ovMap, date)
          var kind = dayType === 'rest' ? 'rest'
            : (d < now.getDate() ? 'done' : (d === now.getDate() ? 'today' : 'pending'))
          dots.push(h(Day, { key: d, kind: kind }))
        }
        return dots
      }, [open, todayKey, cfg.overrides])

      // ---------- 分区切换与未保存保护 ----------
      var focusState = React.useState(null)
      var focusRequest = focusState[0]
      var setFocusRequest = focusState[1]

      function repairEstimate() {
        var code = !validSalary(cfg.salary) ? 'salary' : tl.scheduleIssue
        var field = r.incomeIssue === 'pvZeroDays' ? 'calendar' : draftErrorField(code, tl) || 'salary'
        goto('form')
        setFocusRequest({ field: field })
      }

      var dirty = !sameDraft(draft, draftOf(draftBase.current.cfg))
      var isSample = !trusted

      function applySection(section) {
        setAskLeave(false)
        setPending('none')
        setShowForm(section === 'form')
        setFocusRequest(null)
        setShowDisplay(section === 'display')
        setShowNotify(section === 'notify')
        if (section === 'close') { setOpen(false) }
      }

      // 只要草稿有未保存修改，任何「离开基础设置」的动作都先确认一次。
      function goto(section) {
        if (showForm && dirty && section !== 'form') {
          setPending(section)
          setAskLeave(true)
          return
        }
        applySection(section)
      }

      function focusField(id) {
        try {
          var el = document.getElementById('nt-in-' + id)
          if (el && el.focus) { el.focus() }
        } catch (e) { /* 聚焦只是锦上添花 */ }
      }

      async function saveChange(patch, base, recovery, onSaved) {
        if (!ready || busy.current) { return false }
        retryWrite.current = null
        busy.current = true
        try {
          var result = await commitPatch(patch, base.revision, base, recovery)
          if (!mounted.current) { return false }
          if (result.status === 'conflict') {
            acceptConfig(result.current, true)
            setShowGuide(false)
            openedRef.current = true
            setOpen(true)
            setConflict({ fields: result.fields, current: result.current, patch: patch, recovery: recovery, onSaved: onSaved })
            return false
          }
          if (result.status !== 'saved') {
            acceptConfig(result.current, true)
            setProblem(result.status === 'invalid' ? 'cfgInvalid' : 'errSave')
            return false
          }
          acceptConfig(result.current)
          announceRevision(result.current.revision)
          setConflict(null)
          if (onSaved) { onSaved(result.current) }
          return true
        } catch (e) {
          if (mounted.current) {
            retryWrite.current = { patch: patch, base: base, recovery: recovery, onSaved: onSaved }
            setProblem('errSave')
          }
          return false
        } finally {
          busy.current = false
        }
      }

      function saveDraft() {
        var code = validateDraft(draft)
        if (code) {
          setErr(T(ERR_KEY[code]))
          setSavedFlag(false)
          focusField(draftErrorField(code, timelineOf(draft, now)))
          return Promise.resolve(false)
        }
        var base = draftBase.current
        var patch = setupValues(draft)
        if (base.state === 'valid') {
          Object.keys(patch).forEach(function (key) { if (patch[key] === base.cfg[key]) { delete patch[key] } })
        }
        if ((snapshot.state === 'corrupt' || snapshot.state === 'invalid') && !window.confirm(T('cfgReplace'))) { return Promise.resolve(false) }
        return saveChange(patch, base, snapshot.state === 'invalid' || snapshot.state === 'corrupt' ? 'repair' : null,
          function (saved) {
            draftBase.current = saved
            setDraft(function (latest) { return sameDraft(latest, draft) ? draftOf(saved.cfg) : latest })
            setNewer(false)
            setErr('')
            setSavedFlag(true)
            showToast(T('fbSaved'))
          })
      }

      function discardDraft() {
        draftBase.current = snapshotRef.current
        setDraft(draftOf(snapshotRef.current.cfg))
        setNewer(false)
        setErr('')
        setSavedFlag(false)
      }

      function onEdit() {
        setErr('')
        setSavedFlag(false)
      }

      function setDayTypes(keys, kind) {
        var overrides = Object.fromEntries(keys.map(function (key) { return [key, kind] }))
        return saveChange({ overrides: overrides }, snapshot, null,
          function () { showToast(T('calendarSaved', { n: keys.length })) })
      }

      function changeChipVisibility(hidden) {
        return saveChange({ hidden: hidden }, snapshot, null, function () {
          visibilityFocus.current = hidden
          setOpen(false)
          showToast(T(hidden ? 'fbChipHidden' : 'fbChipShown'))
        })
      }

      function applyDisplay(patch) {
        if (patch.hidden === true) { return changeChipVisibility(true) }
        return saveChange(patch, snapshot, null, function () {
          if ('theme' in patch) {
            showToast(T(patch.theme === 'dark' ? 'fbThemeDark' : patch.theme === 'light' ? 'fbThemeLight' : 'fbThemeAuto'))
          } else if ('mode' in patch) {
            showToast(T(patch.mode === 'mini' ? 'fbModeMini' : patch.mode === 'fun' ? 'fbModeFun' : 'fbModeFull'))
          } else if ('hideMoney' in patch) {
            showToast(T(patch.hideMoney ? 'fbMoneyHidden' : 'fbMoneyShown'))
          }
        })
      }

      function applyNotify(patch) {
        return saveChange(patch, snapshot, null, function () {
          var notify = patch.notify || {}
          var flag = ['preEnd', 'atEnd', 'overtime'].find(function (key) { return key in notify })
          if (flag) { showToast(T(notify[flag] ? 'fbNotifyOn' : 'fbNotifyOff')) }
        })
      }

      function setupValues(values) {
        return { salary: Number(values.salary), start: values.start, end: values.end,
          breakStart: values.breakStart, breakMin: Number(values.breakMin), onboard: 'done' }
      }

      function finishGuide(values) {
        return saveChange(setupValues(values), snapshot, null, function () { setShowGuide(false) })
      }

      function skipGuide() {
        return saveChange({ onboard: 'skipped' }, snapshot, null, function () { setShowGuide(false) })
      }

      function downloadRaw() {
        if (snapshot.raw == null || !window.confirm(T('cfgBackupConfirm'))) { return }
        var url = URL.createObjectURL(new Blob([snapshot.raw], { type: 'application/json' }))
        var link = document.createElement('a')
        link.href = url
        link.download = 'niuma-timer-config-backup.json'
        document.body.appendChild(link)
        link.click()
        link.remove()
        URL.revokeObjectURL(url)
      }

      async function resetConfiguration() {
        if (!window.confirm(T('cfgReplace'))) { return }
        await saveChange({}, snapshot, 'reset', function () {
          discardDraft()
          setShowGuide(false)
        })
      }

      var configFieldNames = {
        salary: 'salaryLabel', start: 'startLabel', end: 'endLabel', breakStart: 'breakStartLabel',
        breakMin: 'breakMinLabel', overrides: 'workdaysLabel', mode: 'displayTitle',
        notify: 'notifyTitle', fields: 'displayTitle', theme: 'displayTitle',
        hidden: 'displayTitle', place: 'displayTitle', density: 'displayTitle', hideMoney: 'displayTitle'
      }
      function fieldNames(fields) {
        return Array.from(new Set(fields.map(function (field) {
          if (field.startsWith('overrides.')) { return field.slice('overrides.'.length) }
          return T(configFieldNames[field.split('.')[0]] || 'sectBasic')
        }))).join(', ')
      }

      var recoveryControls = (problem || snapshot.state === 'corrupt' || snapshot.state === 'invalid' || snapshot.state === 'unsupported' || newer || conflict)
        ? h('div', { className: 'nt-pv nt-config-status' },
          problem ? h('p', { className: 'nt-err', role: 'alert' }, T(problem)) : null,
          snapshot.state === 'corrupt' || snapshot.state === 'invalid'
            ? h('p', { className: 'nt-pv-warn', role: 'status' }, T(snapshot.state === 'corrupt' ? 'cfgCorrupt' : 'cfgInvalid'),
              snapshot.issues?.length ? ' ' + fieldNames(snapshot.issues) : '') : null,
          snapshot.state === 'unsupported' ? h('p', { className: 'nt-pv-warn', role: 'status' }, T('cfgUnsupported')) : null,
          problem || snapshot.state === 'unsupported' ? h(DiagnosticCopy, { T: T,
            code: snapshot.state === 'unsupported' ? 'CONFIG_UNSUPPORTED' : 'CONFIG_UNAVAILABLE',
            storage: snapshot.state === 'unsupported' ? 'unsupported' : 'unavailable' }) : null,
          newer ? h('p', { role: 'status' }, T('cfgNewer')) : null,
          h('div', { className: 'nt-actions' },
            h('button', { className: 'nt-btn', type: 'button', onClick: refreshConfig }, T('cfgRetry')),
            problem && retryWrite.current ? h('button', { className: 'nt-btn', type: 'button', onClick: async function () {
              var intent = retryWrite.current
              if (!intent || !window.confirm(T('cfgRetryConfirm'))) { return }
              await saveChange(intent.patch, intent.base, intent.recovery, intent.onSaved)
            } }, T('cfgRetrySave')) : null,
            snapshot.state !== 'unsupported'
              ? h('button', { className: 'nt-btn', type: 'button', onClick: repairEstimate }, T('fixSettings')) : null,
            snapshot.raw != null ? h('button', { className: 'nt-btn', type: 'button', onClick: downloadRaw }, T('cfgBackup')) : null,
            snapshot.state === 'invalid' || snapshot.state === 'corrupt'
              ? h('button', { className: 'nt-btn', type: 'button', onClick: resetConfiguration }, T('cfgReset')) : null),
          conflict ? h('div', { role: 'alert', className: 'nt-config-conflict', tabIndex: -1,
            ref: conflictRef },
            h('p', null, T('cfgConflict'), ' ', fieldNames(conflict.fields)),
            h('div', { className: 'nt-actions' },
              h('button', { className: 'nt-btn', type: 'button', onClick: function () {
                discardDraft(); setConflict(null)
              } }, T('cfgLoadLatest')),
              h('button', { className: 'nt-btn primary', type: 'button', onClick: function () {
                if (window.confirm(T('cfgConfirmOverwrite'))) {
                  saveChange(conflict.patch, conflict.current, conflict.recovery, conflict.onSaved)
                }
              } }, T('cfgKeepMine')),
              h('button', { className: 'nt-btn', type: 'button', onClick: function () { setConflict(null) } }, T('calendarAbort')))) : null)
        : null

      function toggle() { if (open) { close() } else { openedRef.current = true; setOpen(true) } }
      function close() { goto('close') }

      function onKeyDown(e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          toggle()
        }
      }

      var chipModel = React.useMemo(function () {
        return chipFields(cfg, r, statusKey, isSample, T)
      }, [cfg, T, statusKey, isSample, r.status, r.netSec, r.incomeIssue,
        Math.round(r.progress * 100), Math.floor(r.untilEnd / 60),
        money(r.todayEarn), money(r.monthEarn), r.secPay])
      var chip = h(Chip, {
        cfg: cfg, model: chipModel, T: T, anchorRef: chipRef, open: open,
        onClick: toggle, onKeyDown: onKeyDown
      })

      function secBtn(label, name, on) {
        return h('button', {
          className: 'nt-btn' + (on ? ' primary' : ''),
          type: 'button',
          'aria-pressed': on === true,
          onClick: function () { goto(on ? 'none' : name) }
        }, label)
      }

      var body = !open ? null : h(FloatingPanel, { anchor: chipRef.current, onClose: close, label: T('title'), nt: nt, modalOpen: askLeave, place: cfg.place },
        h('div', { className: 'nt-tape' }),
        h('div', { className: 'nt-body' },
          h('div', { className: 'nt-head' },
            h('span', { className: 'nt-title' }, T('title')),
            isSample ? h('span', { className: 'nt-sample' }, T('cfgSetup')) : null,
            h('span', { className: stampClass }, T(statusKey)),
            h('button', { className: 'nt-btn', type: 'button', onClick: close, 'aria-label': T('close') }, '×')
          ),

          recoveryControls,
          !ledgerHealthy[0] ? h('div', null,
            h('p', { className: 'nt-err', role: 'status' }, T('remLocalOnly')),
            h(DiagnosticCopy, { T: T, code: 'REMINDER_LOCAL', storage: 'unavailable' })) : null,
          isSample ? h('details', { className: 'nt-pv' },
            h('summary', null, T('cfgSample')),
            h('p', { className: 'nt-note' }, T('cfgSession')),
            h(Preview, { T: T, cfg: cloneDefaults(), draft: draftOf(cloneDefaults()), now: now, hideMoney: moneyHidden, isSample: true }))
            : null,
          // 金额区：隐藏时只留统一占位符，不给任何真实数字，也不在提示里复述。
          moneyHidden
            ? h('div', { className: 'nt-amount nt-amount-hid' }, h('span', { className: 'val' }, '•••'))
            : h('div', { className: 'nt-amount' },
              Number.isFinite(r.todayEarn) ? h('span', { className: 'cur' }, '¥') : null,
              h('span', { className: 'val' }, money(r.todayEarn))),

          (!moneyHidden && !r.incomeIssue)
            ? h('div', { className: 'nt-rate' }, capped ? T('capped') : T('perSec', { v: money(r.secPay, 4) }))
            : null,
          h('div', { className: 'nt-sub' }, subLine),
          h(EstimateBasis, { T: T, result: r, salary: trusted ? cfg.salary : '', hideMoney: moneyHidden, onRepair: repairEstimate }),
          h('p', { className: 'nt-note nt-estimate-note' }, T('estimateNote'), ' ', T('recalcNote')),

          r.netSec ? h('div', { className: 'nt-bar' },
            h('div', { className: 'nt-fill', style: { width: Math.round(Math.min(1, r.progress) * 100) + '%' } })) : null,
          r.netSec ? h('div', { className: 'nt-barnote' },
            h('span', null, T('progress', { p: (r.progress * 100).toFixed(1) })),
            h('span', null, r.status === 'rest' ? T('stRest') : r.status === 'off' ? T('finished') : T('remain', { t: clockTxt(Math.ceil(r.untilEnd)) }))
          ) : null,

          h(Timeline, { T: T, cfg: cfg, tl: tl, rest: r.status === 'rest', status: r.status }),
          otLine,
          overtimeControls,

          moneyHidden
            ? h('p', { className: 'nt-hint', style: { margin: '2px 0 0' } }, T('moneyHiddenNote'))
            : h('div', { className: 'nt-meta' },
              h('div', { className: 'cell' },
                h('span', { className: 'k' }, T('dayPay')),
                h('span', { className: 'v' }, currency(r.dayPay))),
              h('div', { className: 'cell' },
                h('span', { className: 'k' }, T('hourPay')),
                h('span', { className: 'v' }, currency(r.hourPay, 1))),
              h('div', { className: 'cell' },
                h('span', { className: 'k' }, T('secPay')),
                h('span', { className: 'v' }, currency(r.secPay, 4)))
            ),

          h('span', { className: 'nt-dot-title' }, T('dots')),
          h('div', { className: 'nt-dots' }, dots),

          h('div', { className: 'nt-foot' },
            !moneyHidden ? h('span', null, T('monthTotal'), ' ', currency(r.monthEarn),
              monthRatio === null ? '' : ' · ' + T('monthRatio', { p: (monthRatio * 100).toFixed(1) })) : null,
            h('span', { className: 'nt-foot-actions' },
              secBtn(T('edit'), 'form', showForm),
              secBtn(T('displayTitle'), 'display', showDisplay),
              secBtn(T('notifyTitle'), 'notify', showNotify))
          ),

          showForm ? h(Settings, {
            cfg: cfg,
            T: T,
            now: now,
            draft: draft,
            setDraft: setDraft,
            errMsg: errMsg,
            saved: savedFlag,
            dirty: dirty,
            hideMoney: moneyHidden,
            isSample: isSample,
            onEdit: onEdit,
            onSubmit: saveDraft,
            onSetDays: setDayTypes,
            focusRequest: focusRequest
          }) : null,

          (showDisplay && !showForm) ? h(DisplaySettings, {
            cfg: cfg,
            T: T,
            chipModel: chipModel,
            onChange: applyDisplay
          }) : null,

          (showNotify && !showForm) ? h(NotifySettings, {
            cfg: cfg,
            T: T,
            onChange: applyNotify
          }) : null
        )
      )

      // 提醒条：独立浮层，胶囊隐藏时也照常出现（否则「下班保护」会被胶囊一起关掉）。
      var reminder = banner
        ? h(Reminder, {
          T: T,
          text: banner.text,
          nt: nt,
          bottom: overlayOffset[0],
          onMeasure: setReminderH,
          onClose: function () { setBanner(null); setReminderH(0) }
        })
        : null

      var toastNode = toast
        ? h(Toast, {
          text: toast.text,
          kind: toast.kind,
          nt: nt,
          bottom: overlayOffset[0],
          extraBottom: toastExtra,
          onMeasure: toastHeight[1]
        })
        : null

      // 首次引导与未保存确认都是浮层，和胶囊是否隐藏无关，必须一直挂在最外层。
      var guide = showGuide
        ? h(Onboard, {
          T: T,
          nt: nt,
          cfg: cfg,
          now: now,
          onFinish: finishGuide,
          onSkip: skipGuide
        })
        : null

      var leave = askLeave
        ? h(LeaveConfirm, {
          T: T,
          nt: nt,
          onStay: function () { setAskLeave(false); setPending('none') },
          onDiscard: function () { discardDraft(); applySection(pending) },
          onSave: async function () {
            if (await saveDraft()) { applySection(pending) }
            else { setAskLeave(false); setPending('none') }
          }
        })
        : null

      // 一键隐藏：胶囊整体不渲染，只在右下角留一个极小圆点把它们叫回来。
      if (cfg.hidden) {
        return h(React.Fragment, null,
          h('button', {
            className: 'nt-dot-restore',
            ref: chipRef,
            'data-nt': nt,
            type: 'button',
            title: T('showChip'),
            'aria-label': T('showChip'),
            onClick: function () { changeChipVisibility(false) }
          }, h('span', { className: 'nt-dot-icon', 'aria-hidden': 'true' }, '🐮')),
          reminder,
          toastNode,
          guide,
          leave
        )
      }

      return h('div', { className: 'nt-wrap', 'data-place': cfg.place, 'data-nt': nt }, chip, body, reminder, toastNode, guide, leave)
    }

    var PluginBoundary = React.Component ? class extends React.Component {
      constructor(props) {
        super(props)
        this.state = { errorCode: '', retryCount: 0 }
        this.lastRetry = -Infinity
        this.report = code => this.setState({ errorCode: code })
        this.retry = () => {
          var now = performance.now()
          if (now - this.lastRetry < 1000) { return }
          this.lastRetry = now
          this.setState(previous => ({ errorCode: '', retryCount: previous.retryCount + 1 }))
        }
      }
      static getDerivedStateFromError() { return { errorCode: 'RENDER_FAILED' } }
      render() {
        var state = this.state
        if (!state.errorCode) {
          return h(DiagnosticContext.Provider, { value: this.report }, this.props.children)
        }
        // The fallback avoids reading any user settings or invoking the host locale service.
        var locale = /^zh(?:-|$)/i.test(document.documentElement.lang) ? 'zh' : 'en'
        var T = function (key) { return tr(locale, key) }
        return h('div', { className: 'nt-wrap nt-diagnostic', 'data-nt': 'light' },
          h('span', { role: 'alert' }, T('diagUnavailable')),
          h('button', { className: 'nt-btn', type: 'button', onClick: this.retry }, T('cfgRetry')),
          h(DiagnosticCopy, { T: T, code: state.errorCode, storage: 'unknown', retries: state.retryCount }))
      }
    } : null

    // ---------- plugin ----------
    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        localeService = ctx.locale || null
        if (typeof React.createElement !== 'function' || !ctx.slots?.inject || !ctx.slots?.register || !ctx.effect) {
          console.warn('[dsh-niuma-timer] HOST_UNAVAILABLE')
          return
        }
        configDB.close()
        reminderDatabase.close()
        ctx.effect(function () {
          return function () { configDB.close(); reminderDatabase.close() }
        })
        if (localeService?.register && localeService?.bind && localeService?.subscribe && localeService?.getLocale) {
          var dictionaries = { zh: STR.zh, en: STR.en, ja: STR.en, es: STR.en,
            fr: STR.en, de: STR.en, ru: STR.en, pt: STR.en }
          ctx.effect(function () { return localeService.register(LOCALE_NS, dictionaries) })
          translate = localeService.bind(LOCALE_NS)
        } else { localeService = null; translate = null }

        var install = function () {
          if (typeof document === 'undefined') { return function () {} }
          var el = document.createElement('style')
          el.setAttribute('data-dsh-niuma-timer', '')
          el.textContent = CSS
          document.head.appendChild(el)
          return function () { el.remove() }
        }
        ctx.effect(install)

        ctx.slots.inject('conversation.input.dock', function () {
          return ctx.slots.register({
            name: 'conversation.input.dock',
            id: 'niuma-timer',
            locale: LOCALE_NS,
            order: 60
          }, function TimerSlot() {
            return PluginBoundary && DiagnosticContext ? h(PluginBoundary, null, h(NiumaTimer)) : h(NiumaTimer)
          })
        })
      }
    }
  }
})
