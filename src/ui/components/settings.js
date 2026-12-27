import { getDayType } from '../../core/calendar.js'
import { CHIP_FIELDS, DENSITIES, FIELD_HINTS, FIELD_LABELS, LEADS, MODES, MONEY_FIELDS, PLACES, THEMES } from '../../core/config.js'
import { dateKey, parseLocalDate } from '../../core/date.js'
import { monthPlan, checkedDay } from '../../core/roster.js'
import { normalizeIntervals } from '../../core/roster-config.js'
import { combineTheme, themeStyle, themeTone } from '../../host/theme.js'
import { describeOverride } from './impact.js'
import { durTxt } from '../format.js'
import { createRosterEditor } from './roster-editor.js'

export function createSettings({ React, h, notificationPermission, systemNotify }, Chip, Preview) {
  const { RosterEditor, IntervalEditor } = createRosterEditor({ React, h })
  const memo = typeof React.memo === 'function' ? React.memo : component => component

  function Day(props) {
    return h('span', { className:'nt-day '+props.kind, role:'img', 'aria-label':props.label, title:props.label })
  }

  const ScheduleFields = memo(function ScheduleFields(props) {
    var T = props.T
    const salary=React.useRef(null)
    const privateInput=props.hideMoney
    const visibleValue=privateInput ? null : props.draft.salary
    // A password field may restore an unsaved edit, never the persisted salary.
    React.useLayoutEffect(()=>{
      const input=salary.current
      if (!input) return
      const value=String(props.draft.salary??'')
      const saved=String(props.savedSalary??'')
      const next=privateInput && value===saved ? '' : value
      if (input.value!==next) input.value=next
    },[visibleValue,privateInput,props.savedSalary,props.maskResetKey])
    function field(key, label, type, step, min) {
      var id = props.prefix + key
      var invalid = key === props.errorField
      var masked = key === 'salary' && props.hideMoney
      return h('div', { className: 'nt-field' },
        h('label', { htmlFor: id }, T(label)),
        h('input', {
          id: id,
          disabled: key !== 'salary' && props.lockSchedule,
          type: masked ? 'password' : type,
          inputMode: masked ? 'decimal' : undefined,
          autoComplete: key === 'salary' ? 'off' : undefined,
          ref: key==='salary' ? salary : undefined,
          value: key==='salary' ? undefined : props.draft[key],
          key: masked && !props.checking ? 'masked-' + props.maskResetKey : 'visible',
          placeholder: masked ? T('diagMaskedPay') : undefined,
          step: step,
          min: min,
          'aria-invalid': invalid || undefined,
          'aria-describedby': invalid ? id + '-error' : undefined,
          onChange: function (e) {
            var value = e.target.value
            props.onChange(key, masked && !props.checking && !value ? String(props.savedSalary ?? '') : value)
          }
        }),
        invalid ? h('span', { id: id + '-error', className: 'nt-err' }, props.errorText) : null)
    }

    return h(React.Fragment, null,
      h('div', { className: 'nt-row' }, field('salary', 'salaryLabel', 'number', 0.01, 0.01)),
      props.lockSchedule ? h('p', { className:'nt-note' }, T('scheduleComplexSummary')) : null,
      h('div', { className: 'nt-row2', hidden:props.lockSchedule || undefined }, field('start', 'startLabel', 'time'), field('end', 'endLabel', 'time')),
      h('div', { className: 'nt-row2', hidden:props.lockSchedule || undefined }, field('breakStart', 'breakStartLabel', 'time'),
        field('breakMin', 'breakMinLabel', 'number', 1, 0)))
  })

  function Settings(props) {
    var T = props.T
    var cfg = props.cfg
    var draft = props.draft
    var setDraft = props.setDraft
    const { projected,base,patch:changes,error }=props.model

    const patch = React.useCallback(function (key, value) {
      setDraft(function (prev) {
        var next = {}
        for (var k in prev) { next[k] = prev[k] }
        next[key] = value
        return next
      })
      props.onEdit()
    }, [setDraft, props.onEdit])

    React.useLayoutEffect(function () {
      if (!props.focusRequest || props.focusRequest.date) { return }
      var el = document.getElementById('nt-in-' + props.focusRequest.field)
      if (!el) return
      // The error in the fixed footer can wrap and shrink the body. Measure
      // after commit even when the input was already partially visible.
      el.focus({ preventScroll:true })
      const body=el.closest('.nt-body')
      if (!body) return
      const bounds=body.getBoundingClientRect()
      const rect=el.getBoundingClientRect()
      if (rect.top<bounds.top+4 || rect.height>bounds.height-8) {
        body.scrollTop+=rect.top-bounds.top-4
      } else if (rect.bottom>bounds.bottom-4) {
        body.scrollTop+=rect.bottom-bounds.bottom+4
      }
    }, [props.focusRequest])

    return h('div', { className: 'nt-form', tabIndex:-1, 'aria-label':T('edit') },
      h(Sect, {
        title: T('sectBasic'),
        flag: props.dirty ? T('unsaved') : T('needsSave'),
        note: T('sectBasicNote')
      },
        h(ScheduleFields, { T: T, draft: draft, hideMoney: props.hideMoney, savedSalary: base.salary, checking:props.checking, prefix: 'nt-in-',
          maskResetKey: props.maskResetKey,
          onChange: patch, lockSchedule: Boolean(draft.schedule && !draft.schedule.simple) })),
      h('div', { className:'nt-sect' },
        h(RosterEditor, { T, draft, now:props.calendarDay, onChange:props.onSchedule })),
      h('div', { className:'nt-sect' },
        h('span', { id: 'nt-in-calendar', tabIndex: -1, className: 'nt-dot-title nt-cal-heading',
          style: { margin: '0 0 4px' } }, T('workdaysLabel')),
        h(MonthCalendar, {
          T: T,
          overrides: projected.cfg?.overrides || Object.fromEntries(Object.entries({...base.schedule?.dateOverrides,...draft.dates})
            .filter(([,v])=>v).map(([k,v])=>[k,v.kind==='rest'?'rest':'work'])),
          schedule: projected.cfg?.schedule || draft.schedule,
          base:base.schedule,
          changes:changes.overrides,
          dates:draft.dates,
          invalid:!projected.cfg,
          focus:props.focusRequest,
          now: props.calendarDay,
          resetView: props.focusRequest && props.focusRequest.field === 'calendar' ? props.focusRequest : null,
          onSet: props.onSetDays
        }),

        error?.date ? h('div',{className:'nt-err',role:'alert'},T(error.issue,error),
          h('button',{type:'button',className:'nt-cal-btn',onClick:props.onSubmit},T('editDay'))) : null),
      h(Preview, {
        projection:projected,
        T: T,
        cfg: cfg,
        draft: draft,
        hideMoney: props.hideMoney,
        isSample: props.isSample,
        now: props.now
      }),

      props.review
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
          disabled: props.disabled || undefined,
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
    var fields = CHIP_FIELDS[cfg.mode]
    var curStyle = themeStyle(cfg.theme)
    var curTone = themeTone(cfg.theme)
    var isMecha = curStyle === 'mecha'

    function toggleField(id) {
      var patch = { fields: {} }
      patch.fields[id] = !cfg.fields[id]
      onChange(patch)
    }


    return h('div', { className: 'nt-display', tabIndex:-1, 'aria-label':T('displayTitle') },
      h(Sect, {
        title: T('sectDisplay'),
        flag: T('instantSave'),
        note: T('sectDisplayNote')
      },
        h('div', { className:'nt-preview-stage' },
          h('p', { className:'nt-note' }, T('chipPreview')),
          h(Chip, { preview:true, cfg, model:props.chipModel, T })),
        h('div', { className: 'nt-rowseg' },
          h('label', null, T('styleLabel')),
          h(Seg, {
            T: T,
            label: T('styleLabel'),
            value: curStyle,
            options: [['stationery', 'styleStationery'], ['glass', 'styleGlass'], ['mecha', 'styleMecha']],
            onChange: function (style) {
              var nextTone = curStyle === 'mecha' ? 'auto' : curTone
              onChange({ theme: combineTheme(style, nextTone) })
            }
          })
        ),
        h('div', { className: 'nt-rowseg', 'data-muted': isMecha ? 'true' : undefined },
          h('label', null, T('appearanceLabel')),
          h(Seg, {
            T: T,
            label: T('appearanceLabel'),
            value: curTone,
            disabled: isMecha,
            options: [['auto', 'themeAuto'], ['light', 'themeLight'], ['dark', 'themeDark']],
            onChange: function (tone) {
              if (!isMecha) { onChange({ theme: combineTheme(curStyle, tone) }) }
            }
          })
        ),
        isMecha ? h('p', { className: 'nt-hint', style: { margin: '-4px 0 8px' } }, T('mechaFixedDarkHint')) : null,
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
        )),
      h('div', { className:'nt-sect' },
        h('span', { className: 'nt-dot-title', style: { marginBottom:'6px' } }, T('fieldsLabel')),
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
        h('label', { className: 'nt-switch' },
          h('input', {
            type: 'checkbox',
            checked: cfg.hideMoney === true,
            disabled: props.privacyDisabled,
            onChange: e=>{ if (!cfg.hideMoney || !(e.nativeEvent.detail>1)) onChange({ hideMoney: !cfg.hideMoney }) }
          }),
          h('span', null, T('hideMoneyLabel'))
        ),
        h('p', { className: 'nt-hint', style: { margin: '-2px 0 4px' } }, T('hideMoneyShortcutHint')),
        h('label', { className: 'nt-switch' },
          h('input', {
            type: 'checkbox',
            checked: false,
            onChange: function () { onChange({ hidden: true }) }
          }),
          h('span', null, T('hideChipLabel'))
        ),
        h('p', { className: 'nt-hint', style: { margin: '-2px 0 0' } }, T('hideChipHint')))
    )
  }
  // ---------- 下班保护设置 ----------
  // 三项独立开关，默认全关；这里只改提醒策略，不碰排班与收入。
  const NotifySettings = memo(function NotifySettings(props) {
    var T = props.T
    var notify = props.cfg.notify
    var state = React.useState(null)
    var test = state[0]
    var setTest = state[1]
    var permission = notificationPermission()

    function testReminder() {
      props.onTestBanner?.(T('testMessage'))
      var current = notificationPermission()
      if (current !== 'permissionGranted') {
        setTest({ title: 'testTitlePanelOnly', key: 'testUnavailable', permission: current })
        return
      }
      var result = { title: 'testTitleRequested', key: 'testRequested' }
      setTest(result)
      var sent = systemNotify(T('notifyTitle'), T('testMessage'), 'test', function () {
        setTest(function (previous) { return previous === result ? { title: 'testTitleFailed', key: 'testFailed' } : previous })
      })
      if (!sent) { setTest({ title: 'testTitleFailed', key: 'testFailed' }) }
    }

    function patch(part) { props.onChange({ notify: part }) }
    function toggle(key) {
      var p = {}
      p[key] = !(notify[key] === true)
      patch(p)
    }

    return h('div', { className: 'nt-display', tabIndex:-1, 'aria-label':T('notifyTitle') },
      h(Sect, {
        title: T('sectNotify'),
        flag: T('instantSave'),
        note: T('sectNotifyNote')
      },

        h('label', { className: 'nt-switch' },
          h('input', {
            type: 'checkbox',
            checked: notify.preEnd === true,
            onChange: function () { toggle('preEnd') }
          }),
          h('span', null, T('preEndLabel'))
        ),
        h('div', { className:'nt-rowseg', 'data-muted':!notify.preEnd },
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
        h('p', { className: 'nt-note' }, T('overtimeHint'))),
      /* 状态 + 测试合成一个紧凑块：三段独立说明曾把「发送测试提醒」挤出可视区。 */
      h('div', { className: 'nt-notify-state' },
        h('p', { className: 'nt-note' }, T('panelReminder', {
          state: T(notify.preEnd || notify.atEnd ? 'reminderOn' : 'reminderOff')
        }), ' · ', T('systemReminder', { state: T(permission) })),
        h('div', { className: 'nt-actions', style: { justifyContent: 'flex-start', marginTop: '2px' } },
          h('button', { className: 'nt-btn', type: 'button', onClick: testReminder }, T('testReminder'))),
        h('p', { className: 'nt-note', style: { marginBottom: '0' } }, T('notifyNote'), ' ', T('reminderAvailability')),
        h('div', { role: 'status', 'aria-atomic': 'true' }, test ? h('div', { className: 'nt-pv' },
          h('strong', null, T(test.title)),
          h('p', { className: 'nt-note' }, T(test.key, { state: test.permission ? T(test.permission) : '' }))) : null))
    )
  })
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

  const MonthCalendar = memo(function MonthCalendar(props) {
    var T = props.T
    var overrides = props.overrides
    const schedule = props.schedule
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
    const [editing,setEditing] = React.useState('')
    const dayEditor=React.useRef(null)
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
      setEditing('')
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
        return false
      }
      resetSelection()
      return true
    }

    function pick(key) {
      setFailed(false)
      setEditing('')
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
      const daily = schedule && checkedDay(schedule, key)
      var kind = daily ? daily.kind : getDayType(overrides, date)
      var custom = !!overrides[key]
      const sourceKey = daily && ['manual','holiday','makeupWorkday'].includes(daily.source) ? 'schedule_' + daily.source : null
      var today = key === dateKey(now)
      cells.push(h('button', {
        key: key, type: 'button',
        className: 'nt-cal-d ' + kind + (custom ? ' custom' : '') + (today ? ' today' : ''),
        'aria-pressed': picked.indexOf(key) >= 0,
        'aria-current': today ? 'date' : undefined,
        'aria-label': key + ' · ' + T(kind === 'work' ? 'calWork' : 'calRest') + (custom ? ' · ' + T('calCustom') : '') +
          (sourceKey ? ' · ' + T(sourceKey) : ''),
        onClick: function () { pick(key) }
      }, String(d), sourceKey && daily.source !== 'manual' ? h('small', { 'aria-hidden':'true', className:'nt-roster-day-mark' },
        T(daily.source === 'holiday' ? 'scheduleHolidayMark' : 'scheduleMakeupMark')) : null))
    }

    function action(label, kind) {
      return h('button', {
        className: 'nt-cal-btn', type: 'button', disabled: !picked.length,
        onClick: function () { apply(picked, kind) }
      }, T(label))
    }

    const detail = !multi && picked.length === 1 && schedule ? checkedDay(schedule, picked[0]) : null
    const summary = !props.invalid && schedule && monthPlan(schedule, prefix + '-01')
    const original = props.base && monthPlan(props.base,prefix+'-01')
    const customIntervals = detail && editing===detail.serviceDate && (props.dates?.[editing]?.intervals ||
      (detail.intervals.length ? detail.intervals : schedule.defaultIntervals))
    React.useLayoutEffect(()=>{
      if (!props.focus?.date) return
      const date=props.focus.date
      setView(parseLocalDate(date))
      setMulti(false)
      setSelected([date])
      setEditing(date)
    },[props.focus])
    React.useLayoutEffect(()=>{
      if (editing && editing===props.focus?.date) {
        dayEditor.current?.querySelectorAll('.nt-roster-segment')[props.focus.row-1]?.querySelector('input')?.focus()
      }
    },[editing,props.focus])
    return h('div', null,
      h('div', { className: 'nt-cal-bar' },
        h('button', { className: 'nt-cal-btn', type: 'button', 'aria-label': T('calendarPrev'),
          onClick: function () { changeMonth(new Date(y, m - 1, 1)) } }, '‹'),
        h('strong', { 'aria-live': 'polite' }, monthLabel),
        h('button', { className: 'nt-cal-btn', type: 'button', 'aria-label': T('calendarNext'),
          onClick: function () { changeMonth(new Date(y, m + 1, 1)) } }, '›'),
        !isCurrentMonth ? h('button', { className: 'nt-cal-btn', type: 'button',
          onClick: function () { changeMonth(null) } }, T('calendarCurrent')) : null),
      summary && !summary.invalid ? h('p',{className:'nt-note','aria-live':'polite'},
        original ? T('monthDiff',{before:original.total,after:summary.total,old:durTxt(original.seconds,T),
          next:durTxt(summary.seconds,T),count:Object.keys(props.changes||{}).filter(date=>date.startsWith(prefix)).length})
          : T('calTotal',{n:summary.total})) : null,
      h('p', { className: 'nt-note' }, T('draftPending'),' · ',
        T('calendarOverrides', { n: customDays.length })),
      summary?.missingHolidayYear ? h('p', { className:'nt-note' }, T('scheduleMissingYear', { year:y })) : null,
      h('div', { className: 'nt-cal' }, cells),
      detail ? h('div', { className:'nt-pv',ref:dayEditor },
        h('p',null,describeOverride({kind:'custom',intervals:detail.intervals},T)),
        h('p', { className:'nt-note' }, detail.serviceDate, ' · ', T('schedule_' + detail.source),
          detail.holidayName ? ' · ' + detail.holidayName : '',
          ' · ', detail.scheduleIssue ? T(detail.scheduleIssue) : detail.kind==='rest' ? T('calRest') : durTxt(detail.planned, T)),
        h('button', { type:'button', className:'nt-cal-btn', 'aria-expanded':Boolean(customIntervals),
          onClick:() => setEditing(customIntervals?'':detail.serviceDate) }, T('scheduleCustomDay')),
        customIntervals ? h(React.Fragment, null,
          h(IntervalEditor, { T, intervals:customIntervals, onChange:intervals=>props.onSet([editing],{kind:'custom',intervals},true), id:'nt-custom-day', label:detail.serviceDate }),
          h('button', { type:'button', className:'nt-btn primary', disabled:!normalizeIntervals(customIntervals),
            onClick:() => { props.onSet([editing],{kind:'custom',intervals:customIntervals},true); setEditing('') } }, T('applyDraft'))) : null) : null,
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
  })

  return { Settings, ScheduleFields, DisplaySettings, NotifySettings, Day }
}
