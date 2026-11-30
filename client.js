/**
 * dsh-niuma-timer — Client half (browser)
 *
 * 牛马费用计时器 · 手帐风格：输入月薪与上下班时间，实时显示今天已挣多少、
 * 本周/本月累计多少，贴在输入框下方（`conversation.composer.dock`）。
 *
 * Contract: `{ inject: ['slots'], apply(ctx) }`. The factory is side-effect
 * free; styles are installed inside `apply` through `ctx.effect` so unloading
 * the plugin removes them. React comes from the shell's module table, no other
 * Harness client package is imported. State lives in the page's localStorage.
 */
window.__ModuleLoader__.load({
  id: 'dsh-niuma-timer',
  factory(require) {
    var React = require('react')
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
    var STORE_KEY = 'dsh-niuma-timer.v1'
    var OVERTIME_KEY = 'dsh-niuma-timer.overtime.v1'
    var DEFAULTS = {
      salary: 12000,
      start: '09:00',
      end: '18:00',
      breakStart: '12:00',
      breakMin: 60,
      // 已废弃：工作日总数改为由日期规则推导，保留字段仅为兼容旧配置读取。
      workdays: 0,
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
    var FIELD_IDS = ['amount', 'progress', 'month', 'status', 'remain', 'rate']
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
    var hostCtx = null

    var STR = {
      zh: {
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
        otClearFailed: "加班已在当前会话停止，但浏览器未能清除保存的状态。",
        estimateNote: "按当前月薪和计划工作日、工时折算，非实际到账工资。",
        recalcNote: "更改配置会重新计算当月预估值，过去日期不会保留旧估值。",
        otStart: "我还在工作 · 开启加班计时",
        otStop: "结束加班",
        otConfirmed: "已确认持续 {n} 分钟",
        otStarted: "加班计时已开启",
        otStopped: "加班计时已结束",
        otSession: "加班计时仅在当前会话生效。",
        chipLabel: "今日预估",
        chipToday: '今日 {p}%',
        chipMonth: "本月预估累计 {v}",
        title: "今日预估已赚",
        stWorking: '打工中',
        stBreak: '午休中',
        stOff: "已到计划下班时间",
        stOvertime: "加班计时中",
        stIdle: "尚未上班",
        stRest: '休息日',
        perSec: "每秒预估 +{v} 元",
        capped: "今日预估已封顶",
        workedLine: '已上 {a} · 还剩 {b}',
        idleLine: '还没开工 · {t} 开始计费',
        restLine: '今天休息，牛马费暂停累计',
        progress: '完成 {p}%',
        remain: '距下班 {t}',
        finished: "计划工时已完成",
        dayPay: "预估日薪",
        hourPay: "预估时薪",
        secPay: "预估秒薪",
        monthTotal: "本月预估累计",
        monthDone: '已完成 {n}/{m} 个工作日',
        monthLeft: '还剩 {n} 个工作日',
        monthRatio: "本月预估为月薪的 {p}%",
        dots: '工作日打卡',
        setup: '记一下我的情况',
        edit: '基础设置',
        close: '收起来',
        salaryLabel: '月薪（元，到手）',
        startLabel: '上班时间',
        endLabel: '下班时间',
        breakStartLabel: '午休开始',
        breakMinLabel: '午休时长（分钟）',
        workdaysLabel: '当月工作日（自动统计）',
        workdaysHint: '由下方日历推导，默认周一至周五上班（本月 {n} 天）',
        save: '存下来',
        saved: '存好了',
        errSalary: '月薪得大于 0',
        errTime: '上下班时间要填完整（例如 09:00）',
        errOrder: '下班时间要晚于上班时间',
        errBreak: '午休开始要在上下班之间',
        errNet: '扣掉午休后没有工作时间了',
        errBreakMin: '午休时长须为非负分钟数',
        errDays: '应出勤天数填 0–31',
        unitH: '小时',
        unitM: '分',
        foot: '按到手月薪折算，法定节假日请手动改应出勤天数',

        // ---- 迷你仪表盘 ----
        mode: '显示方案',
        modeMini: '极简',
        modeFull: '完整',
        modeFun: '趣味',
        modeMiniHint: '一行数字 + 进度',
        modeFullHint: '金额、进度条、本月与状态',
        modeFunHint: '大金额 + 状态章 + 文案',
        miniToday: "今日预估",
        miniProgress: '今日进度',
        funLabel: "今日预估",
        funToday: '今日打工收益',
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
        fbDayWork: '已设为工作日',
        fbDayRest: '已设为休息日',
        fbDayReset: '已恢复默认规则',
        fbNotifyOn: '提醒已开启',
        fbNotifyOff: '提醒已关闭',
        fbChipHidden: '胶囊已隐藏，可在显示设置中恢复',
        fbChipShown: '胶囊已恢复',
        densityLabel: '显示密度',
        densityCompact: '紧凑',
        densityCozy: '舒适',
        placeLabel: '胶囊位置',
        placeLeft: '靠左',
        placeCenter: '居中',
        placeRight: '靠右',
        fieldsLabel: '显示哪些数字',
        fieldAmount: '今日金额',
        fieldProgress: '今日进度',
        fieldMonth: '本月累计',
        fieldStatus: '状态章',
        fieldRemain: '下班倒计时',
        fieldRate: '每秒进账',
        hideMoneyLabel: '隐藏金额（只显示进度）',
        hideChipLabel: '隐藏胶囊',
        hideChipHint: '隐藏后右下角会出现一个小圆点，点它回来',
        showChip: '显示牛马费胶囊',
        displayTitle: '显示偏好',
        moneyHidden: '金额已隐藏',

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

        calTitle: '当月工作日',
        calTotal: '当月工作日 {n} 天',
        calNote: '默认周一至周五为工作日；节假日及调休日可手动调整，不联网、不自动同步官方日历。',
        calWork: '工作日',
        calRest: '休息日',
        calCustom: '已手动调整',
        calPick: '先点一个日期，再选设为工作日或休息日',
        calPicked: '已选 {d} 日：当前为{kind}',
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
        obSampleNote: '还没填自己的数据，这里显示的是示例配置。',
        sampleTip: '示例数据 · 去「基础设置」填你真实的月薪',
        moneyHiddenNote: '金额已隐藏（可在「显示偏好」里恢复）',
        offLineHid: "今日计划工时已完成",
        dotWork: '工作日',
        dotRest: '休息日',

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
        notifyLead: '只提醒工作边界，不是考勤',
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
        otClearFailed: "Stopped in this session. The browser could not clear the saved timer.",
        estimateNote: "Estimates use current monthly pay, planned workdays and hours. They do not represent actual payments.",
        recalcNote: "Changes recalculate this month’s estimates, including past dates.",
        otStart: "Still working · Start overtime timer",
        otStop: "Stop overtime timer",
        otConfirmed: "Confirmed for {n} min",
        otStarted: "Overtime timer started",
        otStopped: "Overtime timer stopped",
        otSession: "Overtime timer is available for this session only.",
        chipLabel: "Est. today",
        chipToday: 'today {p}%',
        chipMonth: "Est. this month {v}",
        title: "Estimated earnings today",
        stWorking: 'on the clock',
        stBreak: 'lunch break',
        stOff: "Past planned end",
        stOvertime: "Overtime timer active",
        stIdle: "Before work",
        stRest: 'day off',
        perSec: "Est. +¥{v}/s",
        capped: "Today’s estimate is capped",
        workedLine: '{a} in · {b} left',
        idleLine: 'Not started · billing begins at {t}',
        restLine: 'Day off — nothing is accruing',
        progress: '{p}% done',
        remain: '{t} to go',
        finished: "Planned hours complete",
        dayPay: "Est. day pay",
        hourPay: "Est. hourly pay",
        secPay: "Est. pay per second",
        monthTotal: "Estimated month total",
        monthDone: '{n}/{m} workdays done',
        monthLeft: '{n} workdays left',
        monthRatio: "Estimated {p}% of monthly pay",
        dots: 'Workday check-in',
        setup: 'My settings',
        edit: 'Edit',
        close: 'Close',
        salaryLabel: 'Monthly pay (net, CNY)',
        startLabel: 'Start',
        endLabel: 'End',
        breakStartLabel: 'Break starts',
        breakMinLabel: 'Break length (min)',
        workdaysLabel: 'Workdays (auto)',
        workdaysHint: 'Derived from the calendar below, Mon–Fri by default ({n} this month)',
        save: 'Save',
        saved: 'Saved',
        errSalary: 'Monthly pay must be above 0',
        errTime: 'Fill in both start and end times (for example 09:00)',
        errOrder: 'End time must be after start time',
        errBreak: 'Break must start between start and end',
        errNet: 'No working time left after the break',
        errBreakMin: 'Break duration must be a non-negative number of minutes',
        errDays: 'Workdays must be 0–31',
        unitH: 'h',
        unitM: 'm',
        foot: 'Based on net pay; adjust workdays for holidays',

        // ---- mini dashboard ----
        mode: 'Layout',
        modeMini: 'Minimal',
        modeFull: 'Full',
        modeFun: 'Playful',
        modeMiniHint: 'one figure plus progress',
        modeFullHint: 'amount, bar, month and status',
        modeFunHint: 'big amount, badge, caption',
        miniToday: "Est. today",
        miniProgress: 'progress',
        funLabel: "Est. today",
        funToday: "Today's work yield",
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
        fbDayWork: 'Marked as a workday',
        fbDayRest: 'Marked as a rest day',
        fbDayReset: 'Back to the default rule',
        fbNotifyOn: 'Reminder on',
        fbNotifyOff: 'Reminder off',
        fbChipHidden: 'Chip hidden. You can restore it in Display.',
        fbChipShown: 'Chip restored',
        densityLabel: 'Density',
        densityCompact: 'Compact',
        densityCozy: 'Cozy',
        placeLabel: 'Chip position',
        placeLeft: 'Left',
        placeCenter: 'Center',
        placeRight: 'Right',
        fieldsLabel: 'Which figures to show',
        fieldAmount: "Today's amount",
        fieldProgress: "Today's progress",
        fieldMonth: 'This month',
        fieldStatus: 'Status badge',
        fieldRemain: 'Time left',
        fieldRate: 'Per second',
        hideMoneyLabel: 'Hide amounts (progress only)',
        hideChipLabel: 'Hide the chip',
        hideChipHint: 'A small dot stays in the bottom-right corner — click it to bring the chip back',
        showChip: 'Show the work-yield chip',
        displayTitle: 'Display',
        moneyHidden: 'Amounts hidden',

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

        calTitle: 'Workdays this month',
        calTotal: '{n} workdays this month',
        calNote: 'Mon–Fri count as workdays by default; mark holidays and make-up days yourself. No network, no official calendar sync.',
        calWork: 'Workday',
        calRest: 'Rest day',
        calCustom: 'manually set',
        calPick: 'Pick a date, then choose workday or rest day',
        calPicked: 'Day {d} selected: {kind}',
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
        obSampleNote: "You haven't entered your own numbers yet — these are sample defaults.",
        sampleTip: 'Sample data · open Basic to enter your real salary',
        moneyHiddenNote: 'Amounts hidden (restore them under Display)',
        offLineHid: "Today’s planned hours are complete",
        dotWork: 'Workday',
        dotRest: 'Rest day',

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
        notifyLead: 'Boundary reminders only — not time tracking',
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
      try {
        var svc = hostCtx && hostCtx.locale
        var active = svc && typeof svc.getLocale === 'function' ? svc.getLocale().active : ''
        if (active === 'zh' || active === 'en') { return active }
      } catch (e) { /* locale service absent */ }
      var lang = (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang) || ''
      return lang.indexOf('en') === 0 ? 'en' : 'zh'
    }

    // ---------- storage ----------
    function oneOf(value, allowed, fallback) {
      return allowed.indexOf(value) >= 0 ? value : fallback
    }

    function readCfg() {
      var out = cloneDefaults()
      try {
        var raw = localStorage.getItem(STORE_KEY)
        if (raw) {
          var saved = JSON.parse(raw)
          if (!saved || typeof saved !== 'object' || Array.isArray(saved)) { return out }
          // Required fields missing from a saved configuration need user input.
          out.salary = saved.salary == null ? '' : saved.salary
          out.start = saved.start == null ? '' : saved.start
          out.end = saved.end == null ? '' : saved.end
          for (var key in out) {
            if (out[key] && typeof out[key] === 'object') { continue }
            if (saved[key] !== undefined && saved[key] !== null && saved[key] !== '') { out[key] = saved[key] }
          }
          if (saved.fields && typeof saved.fields === 'object') {
            for (var f in out.fields) {
              if (typeof saved.fields[f] === 'boolean') { out.fields[f] = saved.fields[f] }
            }
          }
          if (saved.notify && typeof saved.notify === 'object') {
            out.notify.preEnd = saved.notify.preEnd === true
            out.notify.atEnd = saved.notify.atEnd === true
            out.notify.overtime = saved.notify.overtime === true
            out.notify.lead = oneOf(Number(saved.notify.lead), LEADS, 10)
          }
          out.overrides = readOverrides(saved.overrides)
        }
      } catch (e) { /* keep defaults */ }
      // 枚举值做一次白名单校正：旧版本存下的或手改坏的值不该让界面崩掉。
      out.mode = oneOf(out.mode, MODES, 'full')
      out.place = oneOf(out.place, PLACES, 'center')
      out.density = oneOf(out.density, DENSITIES, 'cozy')
      out.theme = oneOf(out.theme, THEMES, 'auto')
      out.hideMoney = out.hideMoney === true
      out.hidden = out.hidden === true
      out.onboard = oneOf(out.onboard, ONBOARD, 'none')
      return out
    }

    /**
     * 工作日覆盖表：只接受 'YYYY-MM-DD' 键与 'work' / 'rest' 值。
     * 坏数据一律丢掉 —— 「没有覆盖记录」必须回落到星期默认规则，
     * 绝不能因为读不懂就把整天误判成休息。
     */
    var OV_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

    function readOverrides(raw) {
      var out = {}
      if (!raw || typeof raw !== 'object') { return out }
      for (var k in raw) {
        if (!OV_KEY_RE.test(k)) { continue }
        if (OV_KINDS.indexOf(raw[k]) >= 0) { out[k] = raw[k] }
      }
      return out
    }

    /** 写盘并返回是否真的写成功：写不进去时界面必须说「没保存」，不能假装成功。 */
    function writeCfg(cfg) {
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(cfg))
        return true
      } catch (e) { return false }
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

    // 提醒的「今天已经响过」账本：与配置分开存，按自然日滚动。
    // 只记 preEnd / atEnd 两类弹窗，超时状态是持续显示、不需要去重。
    var FIRE_KEY = 'dsh-niuma-timer.fired.v1'

    function dayKey(d) {
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
    }

    function readFired() {
      var empty = { day: '', preEnd: false, atEnd: false }
      try {
        var raw = localStorage.getItem(FIRE_KEY)
        if (!raw) { return empty }
        var saved = JSON.parse(raw)
        return {
          day: typeof saved.day === 'string' ? saved.day : '',
          preEnd: saved.preEnd === true,
          atEnd: saved.atEnd === true
        }
      } catch (e) { return empty }
    }

    function writeFired(v) {
      try { localStorage.setItem(FIRE_KEY, JSON.stringify(v)) } catch (e) { /* ignore */ }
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
        if (!(key in next)) { continue }
        var pv = patch[key]
        if (pv && typeof pv === 'object' && next[key] && typeof next[key] === 'object') {
          for (var nk in pv) {
            if (!(nk in next[key])) { continue }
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
          if (!OV_KEY_RE.test(ok)) { continue }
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

    function clockTxt(sec) {
      var d = splitDur(sec)
      return pad2(d.h) + ':' + pad2(d.m) + ':' + pad2(d.s)
    }

    function money(n) {
      if (!Number.isFinite(n)) { return '—' }
      var s = n.toFixed(2)
      var parts = s.split('.')
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
      return parts.join('.')
    }

    /** 默认规则：周一至周五上班，周六周日休息。只在没有用户覆盖时使用。 */
    function currency(n, digits) {
      if (!Number.isFinite(n)) { return '—' }
      return '¥' + (digits === undefined ? money(n) : n.toFixed(digits))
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
    function autoWorkdays(d) {
      return monthWorkdays(d, {})
    }

    // ---------- 今日时间轴（只读） ----------
    // 所有节点都从现有设置推导：没有午休配置就不画午休区间；上下班缺一个就没有
    // 可用量程——此时不画刻度、不给百分比、不给倒计时，只把已知节点列出来。
    function validTime(v) {
      return typeof v === 'string' && /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(v.trim())
    }

    function hmTxt(sec) {
      var d = splitDur(sec)
      return pad2(d.h) + ':' + pad2(d.m)
    }

    function timelineOf(cfg, now) {
      var hasStart = validTime(cfg.start)
      var hasEnd = validTime(cfg.end)
      var startSec = hasStart ? toSec(cfg.start) : null
      var endSec = hasEnd ? toSec(cfg.end) : null
      var ordered = hasStart && hasEnd && endSec > startSec

      var breakMin = Number(cfg.breakMin)
      var breakStart = validTime(cfg.breakStart) ? toSec(cfg.breakStart) : null
      var validBreakMin = (typeof cfg.breakMin === 'number' || typeof cfg.breakMin === 'string') &&
        Number.isFinite(breakMin) && breakMin >= 0
      var scheduleIssue = ''
      if (!hasStart || !hasEnd) { scheduleIssue = 'time' }
      else if (!ordered) { scheduleIssue = 'order' }
      else if (!validBreakMin) { scheduleIssue = 'breakMin' }
      else if (breakMin > 0 && (breakStart === null || breakStart < startSec || breakStart > endSec)) {
        scheduleIssue = 'break'
      }

      var hasBreak = !scheduleIssue && breakMin > 0 && breakStart < endSec
      var bsSec = hasBreak ? breakStart : null
      var beSec = hasBreak ? Math.min(bsSec + breakMin * 60, endSec) : null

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
    function compute(cfg, now, tl) {
      tl = tl || timelineOf(cfg, now)
      var ov = cfg.overrides || {}
      var totalWorkdays = monthWorkdays(now, ov)
      var doneDays = workdaysBeforeToday(now, ov)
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
        remain: scheduleValid && !restDay ? tl.planned - worked : 0,
        pastEnd: status === 'off' ? tl.nowSec - tl.endSec : 0,
        progress: progress,
        totalWorkdays: totalWorkdays,
        doneDays: doneDays,
        salary: salary,
        netSec: tl.planned
      }
    }

    function scheduleSignature(cfg, now) {
      return JSON.stringify([toSec(cfg.start), toSec(cfg.end), getDayType(cfg.overrides, now)])
    }

    function readOvertime() {
      try { return JSON.parse(localStorage.getItem(OVERTIME_KEY)) } catch (e) { return null }
    }

    function writeOvertime(entry, expired) {
      try {
        if (entry) { localStorage.setItem(OVERTIME_KEY, JSON.stringify(entry)) }
        else if (!expired || JSON.stringify(readOvertime()) === JSON.stringify(expired)) {
          localStorage.removeItem(OVERTIME_KEY)
        }
        return true
      } catch (e) { return false }
    }

    function overtimeIsValid(entry, cfg, now, result) {
      return !!entry && entry.active === true && entry.date === dateKey(now) &&
        result.status === 'off' && entry.scheduleSignature === scheduleSignature(cfg, now) &&
        typeof entry.confirmedAt === 'string' && Date.parse(entry.confirmedAt) <= now.getTime()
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
        Number.isFinite(Number(value)) && Number(value) > 0
    }

    /** 返回错误码（对应 i18n 键与需要聚焦的输入框），空串表示通过。 */
    function validateDraft(d) {
      if (!validSalary(d.salary)) { return 'salary' }
      return timelineOf(d, new Date()).scheduleIssue
    }

    var ERR_KEY = { salary: 'errSalary', time: 'errTime', order: 'errOrder', break: 'errBreak', breakMin: 'errBreakMin', net: 'errNet' }
    var ERR_FOCUS = { salary: 'salary', time: 'start', order: 'start', break: 'breakStart', breakMin: 'breakMin', net: 'breakMin' }

    function draftErrorField(code, timeline) {
      if (code === 'time') { return timeline.hasStart ? 'end' : 'start' }
      return ERR_FOCUS[code]
    }

    // 已有本地配置时直接进入主界面，配置异常可以在基础设置中修正。
    function hasSavedConfig() {
      try {
        var raw = window.localStorage.getItem(STORE_KEY)
        if (!raw) { return false }
        var o = JSON.parse(raw)
        if (!o || typeof o !== 'object' || Array.isArray(o)) { return false }
        return true
      } catch (e) { return false }
    }

    // ---------- styles ----------
    // The dock row only ever holds the *collapsed* chip. Everything the chip
    // expands into is a floating layer (`position:fixed`, portalled to <body>),
    // so opening the panel never adds height to the dock, the composer seat or
    // the conversation column.
    var CSS = [
      "@font-face{font-family:\"NT WenKai\";font-style:normal;font-weight:400;font-display:swap;src:url(data:font/woff2;base64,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) format(\"woff2\")}",
      /* ---------- 主题令牌 ----------
         浅色是默认值，深色由 [data-nt="dark"] 覆盖。组件规则里只引用变量，
         不再散落硬编码颜色 —— 换主题只是换一套令牌。深色色值取自 V1.5 需求表 8，
         正文对卡片底色均 >= 4.5:1（WCAG 2.1 AA），控件边界 >= 3:1。 */
      '.nt-wrap,.nt-layer,.nt-mask,.nt-toast,.nt-reminder,.nt-dot-restore{--nt-anchor:92px;color-scheme:light;--nt-ink:#332F2A;--nt-ink-rgb:51,47,42;--nt-ink-2:#4A443B;--nt-ink-3:#6D6558;--nt-ink-4:#8A8275;--nt-ink-4-rgb:138,130,117;--nt-ink-5:#9A9285;--nt-ink-6:#A79E91;--nt-ink-7:#5D564B;--nt-ink-8:#B3A899;--nt-paper:#FFFDF6;--nt-paper-rgb:255,253,246;--nt-paper-2:#FBF5E8;--nt-paper-2-rgb:251,245,232;--nt-paper-3:#FBF3E0;--nt-card:#FFFDF6;--nt-card-rgb:255,253,246;--nt-hover:#FFF6DF;--nt-track:#D9D2BE;--nt-sep:#C9BFAA;--nt-line:#332F2A;--nt-line-rgb:51,47,42;--nt-gold:#EABF5C;--nt-gold-rgb:234,191,92;--nt-gold-2:#F2D180;--nt-green:#7FA36B;--nt-green-rgb:127,163,107;--nt-green-2:#96B884;--nt-green-ink:#4F6B3E;--nt-green-ink-2:#6E8F5B;--nt-red:#D2605A;--nt-red-rgb:210,96,90;--nt-red-ink:#9C3F3A;--nt-blue:#4C7B8C;--nt-blue-rgb:76,123,140;--nt-blue-ink:#3E6473;--nt-orange:#C4674F;--nt-orange-rgb:196,103,79;--nt-orange-ink:#8A5A2B;--nt-brown:#7A6A3C;--nt-rule-rgb:120,170,195;--nt-shadow-rgb:51,47,42;--nt-scrim:rgba(38,34,29,.3);--nt-panel-bg:rgba(255,253,246,.84);--nt-pointer-bg:rgba(255,253,246,.9);--nt-reminder-bg:rgba(255,253,246,.96);--nt-input-bg:rgba(255,253,246,.9);--nt-focus:#2563eb}',
      '[data-nt="dark"]{color-scheme:dark;--nt-ink:#F1EADF;--nt-ink-rgb:241,234,223;--nt-ink-2:#DCD3C5;--nt-ink-3:#BDB4A7;--nt-ink-4:#A69C8D;--nt-ink-4-rgb:166,156,141;--nt-ink-5:#9A9183;--nt-ink-6:#8E8678;--nt-ink-7:#C9C0B1;--nt-ink-8:#9A9384;--nt-paper:#242321;--nt-paper-rgb:36,35,33;--nt-paper-2:#2C2A26;--nt-paper-2-rgb:44,42,38;--nt-paper-3:#2F2C27;--nt-card:#393630;--nt-card-rgb:57,54,48;--nt-hover:#393630;--nt-track:#4A453C;--nt-sep:#5F584D;--nt-line:#7A7164;--nt-line-rgb:122,113,100;--nt-gold:#D6AD70;--nt-gold-rgb:214,173,112;--nt-gold-2:#E2C089;--nt-green:#7FA36B;--nt-green-rgb:127,163,107;--nt-green-2:#9CBF86;--nt-green-ink:#AFCB97;--nt-green-ink-2:#9DBD86;--nt-red:#E0776F;--nt-red-rgb:224,119,111;--nt-red-ink:#F0A29A;--nt-blue:#7FB3C6;--nt-blue-rgb:127,179,198;--nt-blue-ink:#93C7D8;--nt-orange:#DB8268;--nt-orange-rgb:219,130,104;--nt-orange-ink:#DDA57C;--nt-brown:#C9B878;--nt-rule-rgb:150,160,170;--nt-shadow-rgb:0,0,0;--nt-scrim:rgba(8,8,7,.62);--nt-panel-bg:rgba(36,35,33,.92);--nt-pointer-bg:rgba(36,35,33,.94);--nt-reminder-bg:rgba(44,42,38,.97);--nt-input-bg:rgba(48,46,42,.9);--nt-focus:#7FB3C6}',
      /* 深色里硬投影几乎看不见，换成柔和环境阴影保住层次 */
      '[data-nt="dark"] .nt-chip,[data-nt="dark"] .nt-btn,[data-nt="dark"] .nt-modal,[data-nt="dark"] .nt-panel,[data-nt="dark"] .nt-reminder,[data-nt="dark"] .nt-toast{box-shadow:0 8px 22px -10px rgba(0,0,0,.8)}',
      /* 焦点环走令牌：浅色蓝、深色浅青，两者对各自底色都过 3:1 */
      /* 宿主 dock（[data-composer-dock]）是 display:flex + gap:12px 的一行，原生 activity/usage
         按钮也是它的直接子节点。这里只让 slot 锚点（display:contents，不参与布局）透出胶囊，
         胶囊作为 dock 的同级 flex 项：各自按内容占宽、不许互相挤压（flex:0 1 auto + min-width:0），
         超出余量时整行换行 —— 任一方都不会被裁掉。不改宿主容器的任何属性。 */
      '.nt-wrap{display:flex;flex-direction:column;align-items:center;gap:8px;font-family:"NT WenKai","Kaiti SC","Songti SC",system-ui,sans-serif;box-sizing:border-box;flex:0 1 auto;min-width:0;max-width:100%;align-self:center}',
      '.nt-wrap *,.nt-wrap *::before,.nt-wrap *::after{box-sizing:border-box}',

      /* collapsed chip */
      '.nt-chip{display:flex;align-items:center;gap:9px;max-width:100%;min-width:0;overflow:hidden;padding:4px 13px 5px;background:var(--nt-paper-2);background-image:repeating-linear-gradient(to bottom,transparent 0 14px,rgba(var(--nt-rule-rgb),.16) 14px 15px);border:1.5px solid var(--nt-line);border-radius:13px 17px 12px 18px/16px 12px 18px 13px;box-shadow:2px 2px 0 rgba(var(--nt-shadow-rgb),.14);cursor:pointer;color:var(--nt-ink);font-size:12.5px;line-height:1.6;letter-spacing:.4px;transition:transform .12s ease,box-shadow .12s ease}',
      '.nt-chip:hover{transform:translate(-1px,-1px);box-shadow:3px 3px 0 rgba(var(--nt-shadow-rgb),.16)}',
      '.nt-chip:focus-visible{outline:2px solid var(--nt-focus);outline-offset:2px}',
      '.nt-chip[aria-expanded="true"]{transform:translate(0,-2px);box-shadow:2px 4px 0 rgba(var(--nt-shadow-rgb),.16);background-color:var(--nt-panel-bg);-webkit-backdrop-filter:blur(14px) saturate(1.3);backdrop-filter:blur(14px) saturate(1.3)}',
      '.nt-dot{width:6px;height:6px;border-radius:50%;background:var(--nt-red);flex:0 0 auto}',
      '.nt-dot.idle{background:var(--nt-ink-5)}',
      '.nt-dot.live{animation:nt-pulse 1.8s infinite}',
      '@keyframes nt-pulse{0%{box-shadow:0 0 0 0 rgba(var(--nt-red-rgb),.45)}70%{box-shadow:0 0 0 6px rgba(var(--nt-red-rgb),0)}100%{box-shadow:0 0 0 0 rgba(var(--nt-red-rgb),0)}}',
      '.nt-chip-main{display:inline-flex;align-items:center;gap:7px;min-width:0;flex:0 1 auto}',
      '.nt-chip-line{display:inline-flex;align-items:center;gap:5px;min-width:0;flex:0 1 auto;overflow:hidden}',
      /* 与原生统计胶囊同一行时（dock 的 gap 已给 12px），胶囊只按内容占宽，
         不抢 flex 增长份额，也不允许原生的 activity/usage 被它挤出可视区。 */
      '@media (max-width:640px){.nt-chip{font-size:12px;gap:7px;padding:3px 10px 4px}.nt-chip-val{font-size:13px}.nt-chip-sub:not(.nt-chip-estimate):not(.nt-end-status){display:none}}',
      /* 窄视口：胶囊必须能在 dock 里收缩。所有子项允许收缩 + 文本省略，
         先丢最不关键的信息（本月 → 倒计时徽章 → 进度小段），保证永不溢出。 */
      '.nt-chip{flex-wrap:nowrap}',
      /* 兜底：任何模式下所有子项都不许把胶囊撑出容器 */
      '.nt-chip>*{min-width:0}',
      '.nt-money.nt-chip-sub{overflow:hidden;text-overflow:ellipsis}',
      // 窄屏下金额本身也允许收缩并截断：它是 flex 子项，不放开 min-width 时
      // 内容比容器宽就会被整段裁掉（比省略号更糟）。
      '.nt-money.nt-chip-val{min-width:0;overflow:hidden;text-overflow:ellipsis}',
      '.nt-chip-val{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-weight:700;font-size:14px;font-variant-numeric:tabular-nums;color:var(--nt-ink)}',
      '.nt-chip-sep{color:var(--nt-sep)}',
      '.nt-chip-sub{color:var(--nt-ink-3);white-space:nowrap}',
      '.nt-caret{flex:0 0 auto;color:var(--nt-ink-4);font-size:10px;line-height:1;transform:translateY(1px)}',

      /* ---------- 三种显示方案 ----------
         A 极简：一行 `● 今日已赚 ¥398.55 —— 70%`，金额与进度分列两端。
         B 完整：两行 —— 主行「牛马费 ¥398.55 · 状态章」，次行进度条 + 本月。
         C 趣味：主行「🐮 今日打工收益 · 距解放倒计时」，金额换行放大，底部一句状态文案。
         三种都遵守同一个横向预算：flex:0 1 auto + min-width:0，不抢原生胶囊的位置。 */
      '.nt-chip--mini{gap:10px;padding:5px 14px 6px}',
      '.nt-chip--mini .nt-mini-main{display:inline-flex;align-items:center;gap:7px;min-width:0;flex:0 1 auto;overflow:hidden}',
      '.nt-chip--mini .nt-mini-amount{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-weight:700;font-size:14px;font-variant-numeric:tabular-nums;letter-spacing:-.2px}',
      '.nt-chip--mini .nt-mini-track{display:block;flex:0 0 auto;width:52px;height:5px;border-radius:3px;overflow:hidden;background:var(--nt-track)}',
      '.nt-chip--mini .nt-mini-fill{display:block;height:100%;border-radius:3px;background:var(--nt-green);transition:width .3s ease}',
      '.nt-chip--mini .nt-mini-pct{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:11.5px;font-variant-numeric:tabular-nums;color:var(--nt-ink-3);min-width:30px;text-align:right}',

      /* 完整：单行横排 —— 状态点 + 标签 + 金额 + 状态章 + 小进度条 + 百分比 + 本月 + 角标 */
      '.nt-chip--full{gap:8px;padding:5px 13px 6px}',
      '.nt-chip--full .nt-full-main{display:inline-flex;align-items:baseline;gap:7px;min-width:0;flex:0 1 auto;overflow:hidden}',
      '.nt-chip--full .nt-full-badge{flex:0 0 auto;padding:1px 8px;font-size:10.5px;letter-spacing:.6px;border-radius:999px;background:rgba(var(--nt-green-rgb),.18);color:var(--nt-green-ink);border:1px solid rgba(var(--nt-green-rgb),.4);white-space:nowrap}',
      '.nt-chip--full .nt-full-badge.grey{background:rgba(var(--nt-ink-4-rgb),.14);color:var(--nt-ink-3);border-color:rgba(var(--nt-ink-4-rgb),.34)}',
      '.nt-chip--full .nt-full-badge.red{background:rgba(var(--nt-red-rgb),.14);color:var(--nt-red-ink);border-color:rgba(var(--nt-red-rgb),.36)}',
      '.nt-chip--full .nt-full-prog{display:inline-flex;align-items:center;gap:5px;flex:0 1 auto;min-width:0}',
      '.nt-chip--full .nt-full-track{display:block;flex:0 0 auto;width:44px;height:5px;border-radius:3px;overflow:hidden;background:var(--nt-track)}',
      '.nt-chip--full .nt-full-fill{display:block;height:100%;border-radius:3px;background-color:var(--nt-green);background-image:repeating-linear-gradient(45deg,var(--nt-green) 0 4px,var(--nt-green-2) 4px 8px);transition:width .3s ease}',
      '.nt-chip--full .nt-full-note{flex:0 0 auto;font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;font-size:11px;font-variant-numeric:tabular-nums;color:var(--nt-ink-3);white-space:nowrap}',

      /* 趣味：单行横排 —— 🐮 标签 + 金额（加重）+ 倒计时红章 + 角标 */
      '.nt-chip--fun{gap:9px;padding:5px 14px 6px;background-color:var(--nt-paper-3);background-image:none}',
      '.nt-chip--fun .nt-fun-label{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--nt-ink-3);letter-spacing:.5px;white-space:nowrap;flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}',
      '.nt-chip--fun .nt-chip-val,.nt-chip--fun .nt-progress-lead{font-size:16px;font-weight:800}',
      '.nt-chip--fun .nt-fun-badge{flex:0 1 auto;min-width:0;padding:1px 9px;font-size:10.5px;letter-spacing:.4px;border-radius:999px;background:rgba(var(--nt-red-rgb),.15);color:var(--nt-red-ink);border:1px solid rgba(var(--nt-red-rgb),.32);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.nt-chip--fun .nt-fun-badge.grey{background:rgba(var(--nt-ink-4-rgb),.13);color:var(--nt-ink-3);border-color:rgba(var(--nt-ink-4-rgb),.3)}',

      /* 隐藏金额时（hideMoney）：所有金额节点整体收起，进度/时间接管主位 */
      '.nt-chip[data-hide-money="true"] .nt-money{display:none}',
      '.nt-progress-lead{font-variant-numeric:tabular-nums}',

      /* 密度：紧凑只留一行、字号降一档；舒适是默认值 */
      '.nt-chip[data-density="compact"]{padding:2px 10px 3px;gap:7px;font-size:11.5px}',
      /* 极窄视口（分栏/手机竖屏）不能让固定最小宽度撑破 dock */
      '@media (max-width:380px){.nt-chip--full{min-width:0}}',
      '.nt-chip[data-density="compact"] .nt-chip-val,.nt-chip[data-density="compact"] .nt-mini-amount{font-size:12.5px}',
      '.nt-chip[data-density="compact"] .nt-chip-line{display:none}',

      /* 位置：只改 nt-wrap 在 dock 里的 align-self，不动宿主容器 */
      '.nt-wrap[data-place="left"]{align-self:flex-start}',
      '.nt-wrap[data-place="center"]{align-self:center}',
      '.nt-wrap[data-place="right"]{align-self:flex-end}',

      /* 一键隐藏后留下的恢复圆点：极小、半透明，悬停浮现 */
      '.nt-dot-restore{position:fixed;right:14px;bottom:12px;width:22px;height:22px;padding:0;display:flex;align-items:center;justify-content:center;font-size:11px;line-height:1;color:var(--nt-ink-3);background:rgba(var(--nt-paper-2-rgb),.72);border:1.4px dashed rgba(var(--nt-line-rgb),.4);border-radius:50%;cursor:pointer;z-index:29;opacity:.5;transition:opacity .15s ease,transform .15s ease;font-family:"NT WenKai","Kaiti SC",system-ui,sans-serif}',
      '.nt-dot-restore:hover,.nt-dot-restore:focus-visible{opacity:1;transform:scale(1.08);outline:none;border-style:solid}',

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
      '.nt-layer{position:fixed;inset:0;z-index:30;pointer-events:none;display:flex;justify-content:center;padding:12px 12px 12px;font-family:"NT WenKai","Kaiti SC","Songti SC",system-ui,sans-serif;color:var(--nt-ink)}',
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
      '.nt-close{flex:0 0 auto;margin-left:8px;padding:0 4px;font-family:inherit;font-size:13px;line-height:1;color:var(--nt-ink-4);background:none;border:0;cursor:pointer}',
      '.nt-close:hover{color:var(--nt-ink)}',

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
      '.nt-reminder{position:fixed;right:16px;bottom:calc(var(--nt-anchor) + env(safe-area-inset-bottom,0px));z-index:32;display:flex;align-items:center;gap:8px;max-width:320px;padding:7px 9px 8px 11px;font-family:"NT WenKai","Kaiti SC","Songti SC",system-ui,sans-serif;font-size:12.5px;line-height:1.45;color:var(--nt-ink);background-color:var(--nt-reminder-bg);background-image:repeating-linear-gradient(to bottom,transparent 0 14px,rgba(var(--nt-rule-rgb),.16) 14px 15px);border:1.6px solid var(--nt-line);border-radius:12px 15px 11px 16px/14px 11px 16px 12px;box-shadow:3px 4px 0 rgba(var(--nt-shadow-rgb),.14),0 14px 30px -14px rgba(var(--nt-shadow-rgb),.4);animation:nt-rem .18s ease-out}',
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
      '.nt-err{min-height:15px;font-size:11.5px;color:var(--nt-red);letter-spacing:.5px;margin-bottom:4px}',
      '.nt-actions{display:flex;gap:8px;justify-content:flex-end}',

      /* ---- 设置分区（基础设置 / 显示偏好 / 下班保护） ---- */
      '.nt-sect{margin-top:12px;padding-top:11px;border-top:1.5px dashed rgba(var(--nt-line-rgb),.2)}',
      '.nt-sect:first-child{margin-top:2px;padding-top:0;border-top:0}',
      '.nt-sect-head{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap}',
      '.nt-sect-title{font-size:13px;letter-spacing:1.4px;color:var(--nt-ink)}',
      '.nt-sect-flag{font-size:9px;letter-spacing:.4px;padding:1px 5px;border-radius:2px;white-space:nowrap;color:var(--nt-brown);background:rgba(var(--nt-gold-rgb),.28);border:1px solid rgba(var(--nt-gold-rgb),.55)}',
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
      '.nt-pv-badge{font-size:9px;letter-spacing:.3px;color:var(--nt-brown);background:rgba(var(--nt-gold-rgb),.32);border-radius:2px;padding:1px 4px;white-space:nowrap}',
      '.nt-pv-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px}',
      '.nt-pv-item{display:flex;justify-content:space-between;align-items:baseline;gap:6px;min-width:0;font-size:11px;color:var(--nt-ink-7)}',
      '.nt-pv-k{color:var(--nt-ink-5);white-space:nowrap}',
      '.nt-pv-v{font-family:"DIN Alternate",ui-monospace,"SF Mono",Menlo,monospace;color:var(--nt-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.nt-pv-warn{margin:0;font-size:10.5px;line-height:1.55;color:var(--nt-orange)}',

      /* ---- 遮罩弹窗（首次引导 / 未保存确认） ---- */
      '.nt-mask{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:18px;color:var(--nt-ink);background:var(--nt-scrim)}',
      '.nt-modal{width:100%;max-width:330px;max-height:86vh;overflow:auto;padding:15px 15px 12px;border-radius:3px;background:var(--nt-paper);border:1.5px solid var(--nt-line);box-shadow:5px 5px 0 rgba(var(--nt-shadow-rgb),.2);font-family:"NT WenKai","Kaiti SC","Songti SC",system-ui,sans-serif}',
      '.nt-modal-title{display:block;font-size:14px;letter-spacing:1.4px;color:var(--nt-ink);margin-bottom:4px}',
      '.nt-modal-lead{margin:0 0 10px;font-size:11.5px;line-height:1.65;color:var(--nt-ink-3)}',
      '.nt-modal-foot{display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap}',
      '.nt-modal-body{display:flex;flex-direction:column;gap:8px}',

      /* ---- 首次引导 ---- */

      /* ---- 「示例数据」标记 ---- */
      '.nt-sample{font-size:9px;letter-spacing:.4px;padding:1px 5px;border-radius:2px;white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--nt-orange-ink);background:rgba(var(--nt-orange-rgb),.14);border:1px solid rgba(var(--nt-orange-rgb),.38)}',
      /* ---- 轻提示 Toast ---- */
      /* 固定视口底部居中并 portal 到 body：胶囊隐藏、面板关闭时也照常可见。
         pointer-events:none 保证它永远不挡住输入框与主按钮。 */
      /* bottom 由两段变量相加：基础锚点 + 避让位移，两者都叠加 safe-area，
         保证在带手势条的设备上不贴住系统区域。 */
      '.nt-toast{position:fixed;left:50%;bottom:calc(var(--nt-anchor) + var(--nt-toast-extra,0px) + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;gap:7px;max-width:min(92vw,420px);padding:8px 13px 9px;border-radius:9px;background:var(--nt-paper);color:var(--nt-ink);border:1.5px solid var(--nt-line);box-shadow:4px 4px 0 rgba(var(--nt-shadow-rgb),.16),0 16px 32px -18px rgba(var(--nt-shadow-rgb),.5);font-family:"NT WenKai","Kaiti SC","Songti SC",system-ui,sans-serif;font-size:12.5px;line-height:1.45;pointer-events:none;animation:nt-toast-in .16s ease-out}',
      '.nt-toast-text{min-width:0;overflow-wrap:break-word}',
      '.nt-toast-dot{width:6px;height:6px;border-radius:50%;flex:0 0 auto;background:var(--nt-green)}',
      '.nt-toast{transition:bottom .18s ease}',
      '.nt-toast.err{border-color:var(--nt-red)}',
      '.nt-toast.err .nt-toast-dot{background:var(--nt-red)}',
      '@keyframes nt-toast-in{from{opacity:0}to{opacity:1}}',

      /* 窄屏：浮层铺满可用宽度，跟着视口走，不再对齐胶囊 */
      '@media (max-width:620px){.nt-panel{left:12px;right:12px;width:auto;max-width:none}.nt-layer{padding:12px}.nt-pointer{display:none}}',
      '@media (max-width:520px){.nt-panel{padding:13px 12px 11px}.nt-amount .val{font-size:28px}.nt-row2{grid-template-columns:1fr 1fr}}',
      /* 窄屏只在真的放不下时才降级，按重要性从低到高丢：
         ① ≤560px 收紧间距与进度条宽度；② ≤430px 收起本月累计；
         ③ ≤340px 收起完整模式的进度小段；④ ≤260px 只剩金额与标签。 */
      '@media (max-width:560px){.nt-chip{gap:6px}.nt-chip--full,.nt-chip--fun,.nt-chip--mini{min-width:0;max-width:100%}.nt-chip--fun .nt-chip-val,.nt-chip--fun .nt-progress-lead{font-size:14px}.nt-chip--full .nt-full-note{display:none}.nt-chip--full .nt-full-track{width:32px}}',
      '@media (max-width:430px){.nt-money.nt-chip-sub{display:none}}',
      '@media (max-width:340px){.nt-chip--full .nt-full-prog{display:none}.nt-chip--fun .nt-fun-badge{font-size:10px;padding:0 6px;max-width:9em;overflow:hidden;text-overflow:ellipsis}}',
      /* 趣味模式的倒计时徽章文字最长，窄屏让它先缩，不要把整条胶囊撑爆 */
      '@media (max-width:420px){.nt-chip--fun .nt-fun-badge{max-width:7.5em;overflow:hidden;text-overflow:ellipsis;min-width:0}.nt-chip--fun .nt-chip-val,.nt-chip--fun .nt-progress-lead{font-size:13px}}',
      '@media (max-width:420px){.nt-chip[data-past-end] .nt-end-status{display:inline;order:0;flex:0 1 auto;min-width:0;max-width:10em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.nt-chip[data-past-end] .nt-mini-track,.nt-chip[data-past-end] .nt-full-prog{display:none}.nt-chip[data-past-end] .nt-fun-label{flex:0 1 auto;min-width:0;overflow:hidden}}',
      '@media (max-width:260px){.nt-chip--full .nt-full-badge{display:none}.nt-chip--fun .nt-fun-badge{display:none}.nt-chip--mini .nt-mini-track{display:none}}',

      /* 时间轴与提醒条的窄屏降级（必须排在所有基础规则之后，否则会被覆盖）：
         ≤520px 提醒条铺满宽度；≤440px 先压掉「上班 / 午休 / 下班」这类说明字，
         节点时间与当前状态仍然保留 —— 这两样是可辨识性的下限，不参与降级。 */
      '@media (max-width:520px){.nt-reminder{left:12px;right:12px;max-width:none}}',
      '@media (max-width:440px){.nt-tl-lbl i{display:none}.nt-tl-lbl b{font-size:11px}.nt-tl-prog{font-size:10.5px}}',
      '@media (max-width:300px){.nt-tl-prog>span:first-child{white-space:normal}.nt-tl-known{gap:8px}}',
      '@media (max-width:420px){.nt-pv-grid{grid-template-columns:1fr}.nt-cal{gap:2px}.nt-cal-d{font-size:10px;padding:4px 0 5px}}',
      '@media (max-width:480px){.nt-toast{max-width:min(94vw,340px);font-size:12px}}',
      '@media (prefers-reduced-motion:reduce){.nt-reminder{animation:none}.nt-cal-d{transition:none}.nt-toast{animation:none;transition:none}}',
      /* 极窄：胶囊只剩金额与标签，展开箭头让位给内容（chip 本身是 button，
         aria-expanded 仍然表达开合状态，键盘与读屏不受影响）。 */
      '@media (max-width:340px){.nt-caret{display:none}}',
      /* ≤460px 时极简/完整模式的进度条先让位：百分比仍在，但「已到计划下班时间」
         这类状态文案是纯文字、无法再缩，优先保住它。 */
      '@media (max-width:460px){.nt-chip--mini .nt-mini-track,.nt-chip--full .nt-full-track{display:none}}',
      /* 到点后进度必然是 100%，百分比与进度条都是重复信息；把它们让给「已到计划下班时间」。 */
      '@media (max-width:460px){.nt-chip[data-past-end] .nt-mini-track,.nt-chip[data-past-end] .nt-mini-pct,.nt-chip[data-past-end] .nt-full-prog{display:none}}',
      /* 到点 + 窄屏时的取舍顺序：金额是核心，必须完整；状态文案次之，可省略号；
         「今日预估」这类前缀标签信息量最低，先让位。 */
      '@media (max-width:460px){.nt-chip[data-past-end] .nt-chip-estimate{display:none}.nt-chip[data-past-end] .nt-fun-label{display:none}.nt-chip[data-past-end] .nt-mini-main,.nt-chip[data-past-end] .nt-full-main{flex:0 0 auto}.nt-chip[data-past-end] .nt-money.nt-chip-val{flex:0 0 auto}.nt-chip[data-past-end] .nt-end-status{flex:0 1 auto;min-width:0;max-width:none}}'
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
        return h('div', { className: 'nt-field' },
          h('label', { htmlFor: id }, T(label)),
          h('input', {
            id: id,
            type: key === 'salary' && props.hideMoney ? 'password' : type,
            inputMode: key === 'salary' && props.hideMoney ? 'decimal' : undefined,
            autoComplete: key === 'salary' ? 'off' : undefined,
            value: props.draft[key],
            step: step,
            min: min,
            'aria-invalid': invalid || undefined,
            'aria-describedby': invalid ? id + '-error' : undefined,
            onChange: function (e) { props.onChange(key, e.target.value) }
          }),
          invalid ? h('span', { id: id + '-error', className: 'nt-err' }, props.errorText) : null)
      }

      return h(React.Fragment, null,
        h('div', { className: 'nt-row' }, field('salary', 'salaryLabel', 'number', 100, 1)),
        h('div', { className: 'nt-row2' }, field('start', 'startLabel', 'time'), field('end', 'endLabel', 'time')),
        h('div', { className: 'nt-row2' }, field('breakStart', 'breakStartLabel', 'time'),
          field('breakMin', 'breakMinLabel', 'number', 5, 0)))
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
          h(ScheduleFields, { T: T, draft: draft, hideMoney: cfg.hideMoney, prefix: 'nt-in-', onChange: patch }),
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

    function DisplaySettings(props) {
      var T = props.T
      var cfg = props.cfg
      var onChange = props.onChange

      var modes = [['mini', 'modeMini'], ['full', 'modeFull'], ['fun', 'modeFun']]
      var modeHints = { mini: 'modeMiniHint', full: 'modeFullHint', fun: 'modeFunHint' }
      var fields = [['amount', 'fieldAmount'], ['progress', 'fieldProgress'], ['month', 'fieldMonth'],
        ['status', 'fieldStatus'], ['remain', 'fieldRemain'], ['rate', 'fieldRate']]

      function toggleField(id) {
        var patch = { fields: {} }
        patch.fields[id] = !cfg.fields[id]
        onChange(patch)
      }

      function fieldOn(id) { return cfg.fields[id] === true }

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
          fields.map(function (pair) {
            var id = pair[0]
            return h('label', { key: id, className: 'nt-check' },
              h('input', {
                type: 'checkbox',
                checked: fieldOn(id),
                onChange: function () { toggleField(id) }
              }),
              h('span', null, T(pair[1]))
            )
          })
        ),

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
        if (current !== 'Granted') {
          setTest({ key: 'testUnavailable', permission: current })
          return
        }
        var result = { key: 'testRequested' }
        setTest(result)
        var sent = systemNotify(T('notifyTitle'), T('testMessage'), true, function () {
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
          }), ' · ', T('systemReminder', { state: T('permission' + permission) })),
          h('div', { className: 'nt-actions', style: { justifyContent: 'flex-start', marginTop: '2px' } },
            h('button', { className: 'nt-btn', type: 'button', onClick: testReminder }, T('testReminder')))),
        h('p', { className: 'nt-note', style: { marginBottom: '0' } }, T('notifyNote'), ' ', T('reminderAvailability')),
        h('div', { role: 'status', 'aria-atomic': 'true' }, test ? h('div', { className: 'nt-pv' },
          h('strong', null, T('testMessage')),
          h('p', { className: 'nt-note' }, T(test.key, { state: T('permission' + test.permission) }))) : null)
      )
    }

    // ---------- 轻提示 ----------
    // 成功与即时变更的统一反馈：2.4 秒自动消失，不阻塞、不抢焦点、同文案不堆叠。
    // portal 到 body，所以胶囊被隐藏时也看得见（「胶囊已隐藏」必须说给用户听）。
    function Toast(props) {
      var ref = React.useRef(null)
      // REQ-02：提醒条可见时把 Toast 抬到它上方。位移由父组件算，
      // 这里只把「量到的自身高度」回报上去，避免两处各猜一个数字。
      React.useLayoutEffect(function () {
        var el = ref.current
        if (el && props.onMeasure) { props.onMeasure(el.offsetHeight || 0) }
      })
      var node = h('div', {
        ref: ref,
        className: 'nt-toast' + (props.kind === 'err' ? ' err' : ''),
        'data-nt': props.nt,
        'data-raised': props.raised === true ? 'true' : 'false',
        style: props.extraBottom ? { '--nt-toast-extra': props.extraBottom + 'px' } : undefined,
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
      var ref = React.useRef(null)
      React.useLayoutEffect(function () {
        var el = ref.current
        if (el && props.onMeasure) { props.onMeasure(el.offsetHeight || 0) }
      })
      var node = h('div', { ref: ref, className: 'nt-reminder', 'data-nt': props.nt, role: 'status', 'aria-live': 'polite' },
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
          return { granted: 'Granted', default: 'Default', denied: 'Denied' }[Notification.permission] || 'Unavailable'
        }
      } catch (e) { /* 当前宿主没有可用的通知接口 */ }
      return 'Unavailable'
    }

    function systemNotify(title, body, test, onError) {
      if (notificationPermission() !== 'Granted') { return false }
      try {
        var n = new Notification(title, { body: body, tag: test ? 'dsh-niuma-timer-test' : 'dsh-niuma-timer' })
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

      function apply(keys, kind) {
        if (!props.onSet(keys, kind)) {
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
      var controls = e.currentTarget.querySelectorAll('input, button')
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
    // 只在「本地没有有效配置」且没走过引导时出现。完成写 done，稍后写 skipped；
    // skipped 之后界面会一直带着「示例数据」标记，直到用户真的保存过一次。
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

      function save(e) {
        e.preventDefault()
        if (code) {
          document.getElementById('nt-setup-' + field).focus()
          return
        }
        setFailed(!props.onFinish({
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
              onClick: function () { setFailed(!props.onSkip()) } }, T('obLater')),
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
      var top = Math.max(box.top - 8, 40)
      out.left = Math.round(left) + 'px'
      out.width = Math.round(width) + 'px'
      out.top = Math.round(top) + 'px'
      out['max-h'] = Math.max(160, Math.round(top - TOP_GAP)) + 'px'
      out.pointer = Math.round(clamp(box.left + box.width / 2 - left, 22, width - 22)) + 'px'
      return out
    }

    function FloatingPanel(props) {
      var anchor = props.anchor
      var onClose = props.onClose
      var card = React.useRef(null)
      var pos = React.useState(function () { return measure(anchor) })
      var setPos = pos[1]

      React.useLayoutEffect(function () {
        function remeasure() { setPos(measure(anchor)) }
        remeasure()
        window.addEventListener('resize', remeasure)
        window.addEventListener('scroll', remeasure, true)
        return function () {
          window.removeEventListener('resize', remeasure)
          window.removeEventListener('scroll', remeasure, true)
        }
      }, [])

      React.useEffect(function () {
        if (props.modalOpen) { return }
        function onKey(e) { if (e.key === 'Escape') { onClose() } }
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
          'aria-label': props.label
        }, props.children, h('div', { className: 'nt-pointer' }))
      )

      if (ReactDOM) { return ReactDOM.createPortal(layer, document.body) }
      return layer
    }

    function NiumaTimer() {
      var cfgState = React.useState(readCfg)
      var cfg = cfgState[0]
      var setCfg = cfgState[1]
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
      var firedState = React.useState(readFired)
      var fired = firedState[0]
      var setFired = firedState[1]
      var bannerState = React.useState(null)
      var banner = bannerState[0]
      var setBanner = bannerState[1]
      var tickState = React.useState(function () { return Date.now() })
      var tick = tickState[0]
      var setTick = tickState[1]
      var overtimeState = React.useState(readOvertime)
      var overtime = overtimeState[0]
      var setOvertime = overtimeState[1]
      var sessionState = React.useState(false)
      var sessionOnly = sessionState[0]
      var setSessionOnly = sessionState[1]
      // 草稿放在这里而不是 Settings 里面：切分区、关面板都不会丢，
      // 「继续编辑」才能真的回到原处；「放弃修改」只要重设草稿即可。
      var draftState = React.useState(function () { return draftOf(readCfg()) })
      var draft = draftState[0]
      var setDraft = draftState[1]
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
      // 首次引导只在挂载时判一次：之后保存/跳过都会把它关掉，不会反复弹。
      var guideState = React.useState(function () {
        var c = readCfg()
        return c.onboard === 'none' && !hasSavedConfig()
      })
      var showGuide = guideState[0]
      var setShowGuide = guideState[1]
      var chipRef = React.useRef(null)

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

      React.useEffect(function () {
        var timer = setInterval(function () {
          setTick(Date.now())
          // 某些浏览器不会为 prefers-color-scheme 派发 change 事件（WebKit 旧版、
          // 部分嵌入式内核），所以顺手在心跳里复核一次：值没变时 React 不会重渲染。
          setSysDark(systemPrefersDark())
        }, 500)
        return function () { clearInterval(timer) }
      }, [])

      var locale = readLocale()
      var T = function (key, vars) { return tr(locale, key, vars) }

      var now = new Date(tick)
      var tl = timelineOf(cfg, now)
      var r = compute(cfg, now, tl)
      var active = overtimeIsValid(overtime, cfg, now, r)
      var statusKey = active ? 'stOvertime' : {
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
              : T('workedLine', { a: durTxt(r.worked, T), b: durTxt(r.remain, T) })
      var capped = r.status === 'off' || r.status === 'rest'
      var monthRatio = r.incomeIssue ? null : r.monthEarn / r.salary
      var pastEndMins = Math.floor(r.pastEnd / 60)
      var otLine = cfg.notify.overtime && r.status === 'off' && r.pastEnd > 0
        ? h('div', { className: 'nt-ot' }, pastEndMins < 1
          ? T('otJustNow') : T('otOvertime', { n: pastEndMins }))
        : null

      React.useEffect(function () {
        if (overtime != null && !active) {
          writeOvertime(null, overtime)
          setOvertime(null)
          setSessionOnly(false)
        }
      }, [overtime, active])

      React.useEffect(function () {
        function onStorage(e) {
          if (e.key === OVERTIME_KEY || e.key === null) {
            setOvertime(readOvertime())
            setSessionOnly(false)
          }
          if (e.key === STORE_KEY || e.key === null) {
            var saved = readCfg()
            setDraft(function (previous) {
              return sameDraft(previous, draftOf(cfg)) ? draftOf(saved) : previous
            })
            setCfg(saved)
          }
        }
        window.addEventListener('storage', onStorage)
        return function () { window.removeEventListener('storage', onStorage) }
      }, [cfg])

      function toggleOvertime() {
        var clicked = new Date()
        var result = compute(cfg, clicked)
        setTick(clicked.getTime())
        if (overtimeIsValid(overtime, cfg, clicked, result)) {
          var cleared = writeOvertime(null)
          setOvertime(null)
          setSessionOnly(false)
          showToast(T('otStopped') + (cleared ? '' : ' ' + T('otClearFailed')), cleared ? undefined : 'err')
        } else if (result.status === 'off') {
          var entry = {
            active: true,
            date: dateKey(clicked),
            scheduleSignature: scheduleSignature(cfg, clicked),
            confirmedAt: clicked.toISOString()
          }
          var saved = writeOvertime(entry)
          setOvertime(entry)
          setSessionOnly(!saved)
          showToast(T(saved ? 'otStarted' : 'otSession'))
        }
      }

      var overtimeControls = r.status === 'off' ? h('div', { className: 'nt-actions' },
        active ? h('span', { className: 'nt-note' }, T('otConfirmed', {
          n: Math.floor((tick - Date.parse(overtime.confirmedAt)) / 60000)
        }), sessionOnly ? ' ' + T('otSession') : '') : null,
        h('button', { className: 'nt-btn', type: 'button', onClick: toggleOvertime },
          T(active ? 'otStop' : 'otStart'))
      ) : null

      // 下班保护：跟着 500ms 的 tick 判断一次。命中就写进「今天已响」账本，
      // 同一类型同一自然日只响一次；休息日、时间不全、开关关着都不触发。
      React.useEffect(function () {
        if (r.status === 'rest' || r.status === 'invalid') { return }
        if (!validTime(cfg.start) || !validTime(cfg.end)) { return }
        var endSec = toSec(cfg.end)
        if (!(endSec > toSec(cfg.start))) { return }
        var n = cfg.notify
        if (n.preEnd !== true && n.atEnd !== true) { return }

        var nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()
        var today = dayKey(now)
        var base = fired.day === today ? fired : { day: today, preEnd: false, atEnd: false }
        var hit = null

        if (n.preEnd === true && base.preEnd !== true) {
          var lead = oneOf(Number(n.lead), LEADS, 10) * 60
          if (nowSec >= endSec - lead && nowSec < endSec) {
            hit = { kind: 'preEnd', text: T('remPreEnd', { t: durTxt(endSec - nowSec, T) }) }
          }
        }
        if (!hit && n.atEnd === true && base.atEnd !== true) {
          // 到点后 1 小时内补发一次；再晚就不补，免得半夜弹出一条陈年提醒。
          if (nowSec >= endSec && nowSec - endSec <= 3600) {
            hit = { kind: 'atEnd', text: T('remAtEnd', { t: cfg.end }) }
          }
        }
        if (!hit) { return }

        var nextFired = {
          day: today,
          preEnd: base.preEnd === true || hit.kind === 'preEnd',
          atEnd: base.atEnd === true || hit.kind === 'atEnd'
        }
        writeFired(nextFired)
        setFired(nextFired)
        setBanner(hit)
        systemNotify(T('notifyTitle'), hit.text)
      }, [tick, fired, cfg, r.status])

      // 点阵同样只问 getDayType：改成工作日的周末会亮，改成休息日的工作日会空。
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

      var dirty = !sameDraft(draft, draftOf(cfg))
      var isSample = showGuide || cfg.onboard === 'skipped'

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

      function saveDraft() {
        var code = validateDraft(draft)
        if (code) {
          setErr(T(ERR_KEY[code]))
          setSavedFlag(false)
          focusField(draftErrorField(code, timelineOf(draft, now)))
          return false
        }
        var merged = mergeCfg(cfg, {
          salary: Number(draft.salary),
          start: draft.start,
          end: draft.end,
          breakStart: draft.breakStart,
          breakMin: Math.max(0, Number(draft.breakMin) || 0),
          onboard: 'done'
        })
        // 写入失败：保留草稿与输入，就地报错，绝不显示「已保存」。
        if (!writeCfg(merged)) {
          setErr(T('errSave'))
          setSavedFlag(false)
          return false
        }
        setCfg(merged)
        setDraft(draftOf(merged))
        setErr('')
        setSavedFlag(true)
        setShowGuide(false)
        showToast(T('fbSaved'))
        return true
      }

      function discardDraft() {
        setDraft(draftOf(cfg))
        setErr('')
        setSavedFlag(false)
      }

      function onEdit() {
        setErr('')
        setSavedFlag(false)
      }

      // 日历改动一次保存，基础设置草稿仍独立。
      function setDayTypes(keys, kind) {
        var overrides = {}
        keys.forEach(function (key) { overrides[key] = kind })
        var merged = mergeCfg(cfg, { overrides: overrides })
        if (!writeCfg(merged)) { return false }
        setCfg(merged)
        showToast(T('calendarSaved', { n: keys.length }))
        return true
      }

      // 显示偏好：即时落盘 + 对应反馈（可逆操作不弹确认）。
      function applyDisplay(patch) {
        var merged = mergeCfg(cfg, patch)
        if (!writeCfg(merged)) { showToast(T('errSave'), 'err'); return }
        setCfg(merged)
        if (patch.hidden === true) {
          setOpen(false)
          showToast(T('fbChipHidden'))
          return
        }
        if (Object.prototype.hasOwnProperty.call(patch, 'theme')) {
          showToast(T(patch.theme === 'dark' ? 'fbThemeDark' : patch.theme === 'light' ? 'fbThemeLight' : 'fbThemeAuto'))
        } else if (Object.prototype.hasOwnProperty.call(patch, 'mode')) {
          showToast(T(patch.mode === 'mini' ? 'fbModeMini' : patch.mode === 'fun' ? 'fbModeFun' : 'fbModeFull'))
        } else if (Object.prototype.hasOwnProperty.call(patch, 'hideMoney')) {
          showToast(T(patch.hideMoney === true ? 'fbMoneyHidden' : 'fbMoneyShown'))
        }
      }

      // 下班保护：只改提醒策略，同样即时落盘；开关有反馈，提前量靠选中态自证。
      function applyNotify(patch) {
        var merged = mergeCfg(cfg, patch)
        if (!writeCfg(merged)) { showToast(T('errSave'), 'err'); return }
        setCfg(merged)
        var n = patch.notify || {}
        var hit = null
        if (Object.prototype.hasOwnProperty.call(n, 'preEnd')) { hit = 'preEnd' }
        else if (Object.prototype.hasOwnProperty.call(n, 'atEnd')) { hit = 'atEnd' }
        else if (Object.prototype.hasOwnProperty.call(n, 'overtime')) { hit = 'overtime' }
        if (hit) { showToast(T(n[hit] === true ? 'fbNotifyOn' : 'fbNotifyOff')) }
      }

      // REQ-01：正式配置与引导完成标记都以「写盘成功」为提交前提。
      // 失败时不动 cfg、不关引导、草稿原样保留，用户可直接重试。
      function finishGuide(values) {
        var merged = mergeCfg(cfg, values)
        merged.onboard = 'done'
        if (!writeCfg(merged)) { return false }
        setCfg(merged)
        setDraft(draftOf(merged))
        setShowGuide(false)
        return true
      }

      // 「稍后设置」：写 skipped，界面持续挂「示例数据」标记，直到真的保存过一次。
      // 「稍后设置」同理：写不进去就不能记成已跳过，引导保持打开。
      function skipGuide() {
        var merged = mergeCfg(cfg, {})
        merged.onboard = 'skipped'
        if (!writeCfg(merged)) { return false }
        setCfg(merged)
        setShowGuide(false)
        return true
      }

      function toggle() { if (open) { close() } else { setOpen(true) } }
      function close() { goto('close') }

      function onKeyDown(e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          toggle()
        }
      }

      // 三种显示方案各自渲染，共用同一个 chip 外壳（点击/键盘/aria 一致）。
      var pct = Math.round(clamp(r.progress, 0, 1) * 100)
      var pctText = pct + '%'
      var show = cfg.fields
      var badgeClass = r.status === 'working' ? '' : (r.status === 'break' ? 'red' : 'grey')
      var remainTxt = durTxt(r.remain, T)
      var showEndStatus = r.status === 'off'

      // 隐藏金额时，金额原本的位置交给进度百分比——「只显示工作进度」要真的看得见进度，
      // 而不是留一块空白；aria-label 同样不该再把金额念出来。
      var amountNode = show.amount && !moneyHidden
        ? h('span', { key: 'amount', className: 'nt-money nt-chip-val' }, currency(r.todayEarn))
        : null
      var monthNode = show.month && !moneyHidden
        ? h('span', { key: 'month', className: 'nt-chip-sub nt-money' }, T('chipMonth', { v: currency(r.monthEarn) }))
        : null
      var progressNode = show.progress
        ? h('span', { key: 'progress', className: 'nt-chip-sub' }, T('chipToday', { p: pct }))
        : null
      var primaryNode = amountNode || h('span', { key: 'lead', className: 'nt-chip-val nt-progress-lead' }, pctText)

      var chipInner

      if (cfg.mode === 'mini') {
        // A · 极简：`● 今日已赚 ¥398.55 ▬▬▬ 70%`
        chipInner = [
          h('span', { key: 'main', className: 'nt-mini-main' },
            h('span', { className: 'nt-dot' + (r.status === 'working' ? ' live' : ' idle') }),
            amountNode ? h('span', { className: 'nt-chip-sub nt-chip-estimate' }, T('miniToday')) : null,
            amountNode
          ),
          showEndStatus ? h('span', { key: 'status', className: 'nt-chip-sub nt-end-status' }, T(statusKey)) : null,
          h('span', { key: 'track', className: 'nt-mini-track' },
            h('span', { className: 'nt-mini-fill', style: { width: pct + '%' } })),
          h('span', { key: 'pct', className: 'nt-mini-pct' }, pctText),
          h('span', { key: 'caret', className: 'nt-caret' }, open ? '▲' : '▼')
        ]
      } else if (cfg.mode === 'fun') {
        // C · 趣味（单行）：`🐮 今日打工收益 ¥398.55 [距离解放还有 2 小时] ▼`
        chipInner = [
          h('span', { key: 'label', className: 'nt-fun-label' }, '🐮', amountNode ? ' ' + T('funLabel') : ''),
          primaryNode,
          (show.remain || showEndStatus)
            ? h('span', {
              key: 'badge',
              className: 'nt-fun-badge' + (showEndStatus || r.status === 'rest' ? ' grey' : '') +
                (showEndStatus ? ' nt-end-status' : '')
            }, showEndStatus || r.status === 'rest' || r.status === 'invalid'
              ? T(statusKey) : T('remainBadge', { t: remainTxt }))
            : null,
          h('span', { key: 'caret', className: 'nt-caret' }, open ? '▲' : '▼')
        ]
      } else {
        // B · 完整（单行）：`● 牛马费 ¥398.55 [打工中] ▬▬ 82% · 本月 ¥6,174 ▼`
        // 进度用一小段进度条 + 百分比表达，不再单独占一行。
        chipInner = [
          h('span', { key: 'main', className: 'nt-full-main' },
            h('span', { className: 'nt-dot' + (r.status === 'working' ? ' live' : ' idle') }),
            amountNode ? h('span', { className: 'nt-chip-sub nt-chip-estimate' }, T('chipLabel')) : null,
            primaryNode
          ),
          (show.status || showEndStatus)
            ? h('span', { key: 'badge', className: 'nt-full-badge ' + badgeClass +
              (showEndStatus ? ' nt-end-status' : '') }, T(statusKey))
            : null,
          (show.progress && !moneyHidden && amountNode)
            ? h('span', { key: 'prog', className: 'nt-full-prog' },
              h('span', { className: 'nt-full-track' },
                h('span', { className: 'nt-full-fill', style: { width: pct + '%' } })),
              h('span', { className: 'nt-full-note' }, pctText))
            : null,
          monthNode,
          h('span', { key: 'caret', className: 'nt-caret' }, open ? '▲' : '▼')
        ]
      }

      if (isSample) {
        chipInner.unshift(h('span', { key: 'sample', className: 'nt-sample' }, T('obSampleBadge')))
      }
      var chipTitle = T('title') + (moneyHidden ? ' · ' + T('moneyHidden') : '')
      if (isSample) { chipTitle = chipTitle + ' · ' + T('sampleTip') }

      var chip = h('div', {
        className: 'nt-chip nt-chip--' + cfg.mode,
        ref: chipRef,
        role: 'button',
        tabIndex: 0,
        'aria-expanded': open,
        'aria-label': [isSample ? T('obSampleBadge') : '', T('title'),
          amountNode ? currency(r.todayEarn) : '', pctText, T(statusKey),
          r.incomeIssue ? T(r.incomeIssue) : ''].filter(Boolean).join(' · '),
        'data-hide-money': moneyHidden ? 'true' : 'false',
        'data-density': cfg.density,
        'data-past-end': showEndStatus ? 'true' : undefined,
        title: chipTitle,
        onClick: toggle,
        onKeyDown: onKeyDown
      }, chipInner)

      function secBtn(label, name, on) {
        return h('button', {
          className: 'nt-btn' + (on ? ' primary' : ''),
          type: 'button',
          'aria-pressed': on === true,
          onClick: function () { goto(on ? 'none' : name) }
        }, label)
      }

      var body = !open ? null : h(FloatingPanel, { anchor: chipRef.current, onClose: close, label: T('title'), nt: nt, modalOpen: askLeave },
        h('div', { className: 'nt-tape' }),
        h('div', { className: 'nt-body' },
          h('div', { className: 'nt-head' },
            h('span', { className: 'nt-title' }, T('title')),
            isSample ? h('span', { className: 'nt-sample' }, T('obSampleBadge')) : null,
            h('span', { className: stampClass }, T(statusKey))
          ),

          // 金额区：隐藏时只留统一占位符，不给任何真实数字，也不在提示里复述。
          moneyHidden
            ? h('div', { className: 'nt-amount nt-amount-hid' }, h('span', { className: 'val' }, '•••'))
            : h('div', { className: 'nt-amount' },
              Number.isFinite(r.todayEarn) ? h('span', { className: 'cur' }, '¥') : null,
              h('span', { className: 'val' }, money(r.todayEarn))),

          (!moneyHidden && !r.incomeIssue)
            ? h('div', { className: 'nt-rate' }, capped ? T('capped') : T('perSec', { v: r.secPay.toFixed(4) }))
            : null,
          h('div', { className: 'nt-sub' }, subLine),
          h(EstimateBasis, { T: T, result: r, salary: cfg.salary, hideMoney: moneyHidden, onRepair: repairEstimate }),
          h('p', { className: 'nt-note nt-estimate-note' }, T('estimateNote'), ' ', T('recalcNote')),

          r.netSec ? h('div', { className: 'nt-bar' },
            h('div', { className: 'nt-fill', style: { width: Math.round(Math.min(1, r.progress) * 100) + '%' } })) : null,
          r.netSec ? h('div', { className: 'nt-barnote' },
            h('span', null, T('progress', { p: (r.progress * 100).toFixed(1) })),
            h('span', null, r.status === 'rest' ? T('stRest') : r.status === 'off' ? T('finished') : T('remain', { t: clockTxt(r.remain) }))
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
          onMeasure: setReminderH,
          onClose: function () { setBanner(null); setReminderH(0) }
        })
        : null

      // 避让：提醒可见时 Toast 抬到「提醒高度 + 间距」之上；提醒消失后自动回原位。
      var GAP = 12
      var raised = !!banner
      var toastExtra = raised ? reminderH + GAP : 0
      var toastNode = toast
        ? h(Toast, {
          text: toast.text,
          kind: toast.kind,
          nt: nt,
          raised: raised,
          extraBottom: toastExtra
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
          onSave: function () {
            if (saveDraft()) { applySection(pending) }
            else { setAskLeave(false); setPending('none') }
          }
        })
        : null

      // 一键隐藏：胶囊整体不渲染，只在右下角留一个极小圆点把它们叫回来。
      if (cfg.hidden) {
        return h(React.Fragment, null,
          h('button', {
            className: 'nt-dot-restore',
            'data-nt': nt,
            type: 'button',
            title: T('showChip'),
            'aria-label': T('showChip'),
            onClick: function () {
              var merged = mergeCfg(cfg, { hidden: false })
              if (!writeCfg(merged)) { showToast(T('errSave'), 'err'); return }
              setCfg(merged)
              showToast(T('fbChipShown'))
            }
          }, '🐮'),
          reminder,
          toastNode,
          guide,
          leave
        )
      }

      return h('div', { className: 'nt-wrap', 'data-place': cfg.place, 'data-nt': nt }, chip, body, reminder, toastNode, guide, leave)
    }

    // ---------- plugin ----------
    return {
      inject: ['slots'],
      apply(ctx) {
        hostCtx = ctx

        var install = function () {
          if (typeof document === 'undefined') { return function () {} }
          var el = document.createElement('style')
          el.setAttribute('data-dsh-niuma-timer', '')
          el.textContent = CSS
          document.head.appendChild(el)
          return function () { el.remove() }
        }
        if (typeof ctx.effect === 'function') { ctx.effect(install) } else { install() }

        ctx.slots.inject('conversation.composer.dock', function () {
          return ctx.slots.register({
            name: 'conversation.composer.dock',
            id: 'niuma-timer',
            order: 60
          }, NiumaTimer)
        })
      }
    }
  }
})
