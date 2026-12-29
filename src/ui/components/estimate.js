import { dateKey } from '../../core/date.js'
import { formatBoundary, monthPlan, timelineAt } from '../../core/roster.js'
import { mergeConfigPatch } from '../../services/roster-config-store.js'
import { ERR_KEY, mergeCfg, validSalary } from '../../core/config.js'
import { compute } from '../../core/income.js'
import { timelineOf } from '../../core/schedule.js'
import { progressText, clockTxt, currency, describeConflict, durTxt, estimateLabelKey, hmTxt, money, monthWorkdayProgress } from '../format.js'

export function createEstimate({ React, h }) {
  function RosterTimeline({ T, tl }) {
    function label(at) {
      const value = formatBoundary(at, tl.serviceDate)
      return value.nextDay ? T('scheduleNextTime', { time:value.time }) : value.time
    }
    const span = tl.end - tl.start
    const segments = tl.scheduleIssue || tl.kind === 'rest' ? [] : tl.segments
    return h('div', { className:'nt-tl' },
      h('div', { className:'nt-tl-head' }, h('span', { className:'nt-tl-title' }, T('tlTitle'))),
      tl.scheduleIssue ? h('p', { className:'nt-note', role:'status' }, T(tl.scheduleIssue)) : null,
      tl.kind === 'rest' ? h('p', { className:'nt-note' }, T('stRest')) : null,
      segments.length ? h(React.Fragment, null,
        h('div', { className:'nt-tl-track', 'aria-hidden':'true' },
          segments.map(segment => h('span', { key:segment.start, className:'nt-tl-seg work', style:{
            left:(segment.start - tl.start) * 100 / span + '%',
            width:(segment.end - segment.start) * 100 / span + '%',
          } })),
          h('span', { className:'nt-tl-now', style:{ '--nt-now':tl.nowPct * 100 + '%' } })),
        h('div', { className:'nt-tl-known' }, segments.map(segment =>
          h('span', { key:segment.start }, label(segment.start) + '–' + label(segment.end)))),
        h('div', { className:'nt-tl-prog' }, T('tlProgress', { a:durTxt(tl.worked,T), b:durTxt(tl.planned,T) }))) : null)
  }

  // ---------- 今日时间轴（只读视图，没有任何可点元素） ----------
  function Timeline(props) {
    var T = props.T
    var cfg = props.cfg
    var tl = props.tl
    if (tl.serviceDate) return h(RosterTimeline, { T, tl })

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
    segs.push(h('span', { key: 'now', className: 'nt-tl-now', style: { '--nt-now': (tl.nowPct * 100).toFixed(2) + '%' } }))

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

    var prog = !props.rest && (tl.planned && tl.planned > 0)
      ? h('div', { className: 'nt-tl-prog' },
        h('span', null, T('tlProgress', { a: durTxt(tl.worked, T), b: durTxt(tl.planned, T) })))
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
  // ---------- 实时计算预览 ----------
  // 预览与正式仪表盘共用计算结果，草稿在保存前仅用于预览。
  function Preview(props) {
    var T = props.T
    var draft = props.draft
    var hideMoney = props.hideMoney
    var now = props.now

    const currentDay = dateKey(now)
    const { start, end, breakStart, breakMin, schedule } = draft
    const draftResult = React.useMemo(function () {
      if (props.projection) return props.projection
      const fields = { start, end, breakStart, breakMin }
      if (!schedule || schedule.simple) {
        const issue = timelineOf(fields, now).scheduleIssue
        if (issue) return { issue:ERR_KEY[issue] }
      }
      if (!schedule) return { cfg:mergeCfg(props.cfg, fields) }
      return mergeConfigPatch(props.cfg, { schedule:{ ...schedule, simple:schedule.simple ? fields : null } }, now)
    }, [start, end, breakStart, breakMin, schedule, props.cfg, currentDay, props.projection])
    const advanced = draftResult.cfg?.schedule
    const tl = advanced ? timelineAt(advanced, now) : null
    const serviceDay = tl?.serviceDate
    const summary = React.useMemo(() => advanced ? monthPlan(advanced, serviceDay) : null, [advanced, serviceDay])
    function warning() {
      return h('p', { className:'nt-pv-warn nt-err', role:'status' }, T(draftResult.issue,draftResult.error),
        draftResult.conflict ? ' · ' + describeConflict(draftResult.conflict, T) : '')
    }
    const pr = draftResult.cfg && compute({ ...draftResult.cfg, salary:draft.salary }, now, tl, summary)

    function item(key, label, value) {
      return h('div', { key: key, className: 'nt-pv-item' },
        h('span', { className: 'nt-pv-k' }, label),
        h('span', { className: 'nt-pv-v' }, value))
    }
    var body = !pr ? warning() : h('div', null,
      pr.incomeIssue ? h('p', { className: 'nt-pv-warn' }, T(pr.incomeIssue)) : null,
      h('div', { className: 'nt-pv-grid' },
        item('wd', T('pvWorkdays'), String(pr.totalWorkdays)),
        item('net', T('pvNet'), pr.netSec ? durTxt(pr.netSec, T) : '—'),
        summary ? item('scheduleMonthHours', T('scheduleMonthHours'), durTxt(summary.seconds,T)) : null,
        summary ? item('scheduleMonthOverrides', T('scheduleMonthOverrides'), summary.overrides) : null,
        !hideMoney ? item('today', T(estimateLabelKey(tl) === 'chipShiftLabel' ? 'chipShiftLabel' : 'title'), currency(pr.todayEarn)) : null,
        !hideMoney ? item('month', T('monthTotal'), currency(pr.monthEarn)) : null,
        !hideMoney ? item('day', T('pvDayPay'), currency(pr.dayPay)) : null,
        !hideMoney ? item('hour', T('pvHourPay'), currency(pr.hourPay, 1)) : null,
        !hideMoney ? item('sec', T('pvSecPay'), currency(pr.secPay, 4)) : null
      ),
      /* 隐藏金额时金额行整行不渲染，这里说明一句，免得只剩两行让人以为预览坏了。
         与面板里“金额已隐藏”的既有处理方式一致。 */
      summary?.missingHolidayYear ? h('p', { className:'nt-note' }, T('scheduleMissingYear', { year:serviceDay.slice(0,4) })) : null,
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
        line('fieldProgress', progressText(r,1) !== null ? progressText(r,1) + '%' : '—'),
        !props.hideMoney ? h(React.Fragment, null,
          line('basisSalary', currency(validSalary(props.salary) ? Number(props.salary) : null)),
          line('dayPay', currency(r.dayPay)), line(props.estimateTitle || 'title', currency(r.todayEarn)),
          line('monthTotal', currency(r.monthEarn))) : null),
      h('p', { className: 'nt-note' }, T('estimateNote'), ' ', T('recalcNote')),
      r.incomeIssue ? h('div', null,
        h('p', { className: 'nt-pv-warn' }, T(r.incomeIssue)),
        h('button', { className: 'nt-btn', type: 'button', onClick: props.onRepair },
          T(r.incomeIssue === 'pvZeroDays' ? 'fixWorkdays' : 'fixSettings'))) : null)
  }

  function Dashboard({ T, cfg, tl, r, estimateTitle, salary, moneyHidden, onRepair, subLine, carried, serviceDate, otLine, dots, nextShift }) {
    const capped = r.status === 'off' || r.status === 'rest'
    const progress = progressText(r, 1)
    const monthProgress = monthWorkdayProgress(r, tl)
    const kinds = ['done', 'today', 'pending', 'rest']
    let nextShiftText = ''
    if (nextShift) {
      const time = nextShift.nextDay ? T('scheduleNextTime', { time: nextShift.startTime }) : nextShift.startTime
      const wd = T('wdShort').split('|')[nextShift.weekday - 1] || ''
      const dateLabel = nextShift.date.slice(0, 4) === serviceDate.slice(0, 4) ? nextShift.date.slice(5) : nextShift.date
      const base = nextShift.daysFromToday === 1 && !nextShift.nextDay
        ? T('nextWorkTomorrow', { time })
        : T('nextWorkDate', { date: dateLabel, wd, time })
      nextShiftText = nextShift.makeup ? base + T('nextWorkMakeup') : base
    }
    function metric(key, value) {
      return h('div', { className:'cell' },
        h('span', { className:'k' }, T(key)),
        h('span', { className:'v' }, value))
    }

    function renderAmountValue(value) {
      const text = money(value)
      const dot = text.lastIndexOf('.')
      if (dot < 0) return text
      return [text.slice(0, dot), h('span', { key: 'dec', className: 'nt-val-dec' }, text.slice(dot))]
    }

    return h(React.Fragment, null,
      h('div', { className:'nt-card nt-hero' },
        h('div', { className:'nt-hero-top' },
          moneyHidden
            ? h('div', { className:'nt-amount nt-amount-hid', 'aria-hidden':true }, h('span', { className:'val' }, '•••'))
            : h('div', { className:'nt-amount' },
              Number.isFinite(r.todayEarn) ? h('span', { className:'cur' }, '¥') : null,
              h('span', { className:'val' }, renderAmountValue(r.todayEarn))),
          !moneyHidden && !r.incomeIssue
            ? h('div', { className:'nt-rate' }, capped ? T('capped') : T('perSec', { v:money(r.secPay,4) }))
            : null),
        h('div', { className:'nt-sub' }, subLine),
        nextShiftText ? h('p', { className:'nt-note nt-next-shift' }, nextShiftText) : null,
        carried ? h('p', { className:'nt-note' }, T('scheduleServiceDate', { date:tl.serviceDate })) : null,
        tl.previous ? h('p', { className:'nt-note' }, T('schedulePrevious', { date:tl.previous.serviceDate })) : null,
        r.missingHolidayYear ? h('p', { className:'nt-note' }, T('scheduleMissingYear', { year:serviceDate.slice(0,4) })) : null,
        progress !== null ? h(React.Fragment, null,
          h('div', { className:'nt-bar', 'aria-hidden':true },
            h('div', { className:'nt-fill', style:{ width:progress+'%' } })),
          h('div', { className:'nt-barnote' },
            h('span', null, T('progress', { p:progress })),
            h('span', null, r.status === 'off' ? T('finished') : T('remain', { t:clockTxt(Math.ceil(r.untilEnd)) })))) : null),
      h(Timeline, { T, cfg, tl, rest:r.status === 'rest', status:r.status }),
      otLine,
      moneyHidden
        ? h('p', { className:'nt-card nt-hint' }, T('moneyHiddenNote'))
        : h('div', { className:'nt-meta' },
          metric('dayPay', currency(r.dayPay)),
          metric('hourPay', currency(r.hourPay,1)),
          metric('secPay', currency(r.secPay,4))),
      h('div', { className:'nt-card nt-month' },
        h('div', { className:'nt-month-head' },
          h('span', { className:'nt-dot-title' }, T('dots')),
          h('div', { className:'nt-day-key' }, kinds.map(kind =>
            h('span', { key:kind }, h('i', { className:'nt-day '+kind, 'aria-hidden':true }), T('dot_'+kind))))),
        h('div', { className:'nt-dots' }, dots),
        monthProgress ? h('p', { className:'nt-month-meta' },
          monthProgress.left > 0
            ? T('monthWorkProgress', { done: monthProgress.done, total: monthProgress.total, left: monthProgress.left })
            : T('monthWorkComplete', { total: monthProgress.total })) : null,
        !moneyHidden ? h('div', { className:'nt-foot' },
          h('span', null, T('monthTotal'), ' ', h('strong', null, currency(r.monthEarn))),
          r.incomeIssue ? null : T('monthRatio', { p:(r.monthEarn / r.salary * 100).toFixed(1) })) : null,
        h('div', { className:'nt-basis-footer' },
          h(EstimateBasis, { T, result:r, estimateTitle, salary, hideMoney:moneyHidden, onRepair }),
          h('p', { className:'nt-note nt-estimate-note' }, T('estimateNote'), ' ', T('recalcNote')))))
  }

  return { Dashboard, Preview }
}
