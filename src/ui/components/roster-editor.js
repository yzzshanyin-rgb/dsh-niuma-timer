import { cloneDefaults } from '../../core/config.js'
import { addDays, dateKey, isoWeekday } from '../../core/date.js'
import { cnCalendar } from '../../data/holidays.js'
import { normalizeIntervals, rosterFromLegacy, weekdays } from '../../core/roster-config.js'

const allDays = [1,2,3,4,5,6,7]
const sixDays = [1,2,3,4,5,6]
const supported = Object.values(cnCalendar)

export function createRosterEditor({ React, h }) {
  function IntervalEditor({ T, intervals, onChange, label, id }) {
    const valid = Boolean(normalizeIntervals(intervals))
    const nextDay = (value, change, title) => h('label', null,
      h('input', { type:'checkbox', checked:value === 1, onChange:event => change(event.target.checked ? 1 : 0) }), ' ', title)
    const intervalRows = intervals.map((interval, index) => {
      function patch(key, value) {
        onChange(intervals.map((item, i) => i === index ? { ...item, [key]: value } : item))
      }
      return h('fieldset', { className:'nt-roster-segment', key:index },
        h('legend', null, T('scheduleSegment', { n:index + 1 })),
        h('div', { className:'nt-roster-row' },
          h('label', null, T('tlStart'), ' ', h('input', { type:'time', value:interval.start, onChange:event => patch('start', event.target.value) })),
          nextDay(interval.startDayOffset, value => patch('startDayOffset', value), T('scheduleStartNext')),
          h('label', null, T('tlEnd'), ' ', h('input', { type:'time', value:interval.end, onChange:event => patch('end', event.target.value) })),
          nextDay(interval.endDayOffset, value => patch('endDayOffset', value), T('scheduleEndNext'))),
        h('button', { type:'button', className:'nt-cal-btn', disabled:intervals.length <= 1,
          onClick:() => onChange(intervals.filter((_, i) => i !== index)) }, T('scheduleRemove')))
    })
    const errorId = id + '-error'
    return h('fieldset', { className:'nt-roster-intervals', 'aria-invalid': !valid, 'aria-describedby': valid ? undefined : errorId },
      h('legend', null, label),
      intervalRows,
      h('button', { type:'button', className:'nt-cal-btn', disabled:intervals.length >= 8,
        onClick:() => onChange([...intervals, { start:'18:00', end:'19:00', startDayOffset:0, endDayOffset:0 }]) }, T('scheduleAdd')),
      !valid ? h('p', { id:errorId, className:'nt-err', role:'status' }, T('scheduleIntervals')) : null)
  }

  function RosterEditor({ T, draft, now, onChange }) {
    const selectedPreset = React.useState(null)
    const weekdayState = React.useState(1)
    const weekday = weekdayState[0]
    const draftDefault = rosterFromLegacy(draft) || rosterFromLegacy(cloneDefaults())
    const schedule = draft.schedule || draftDefault
    const names = T('calWd').split('|')
    const alternating = schedule.pattern === 'alternating'
    const calculatedPreset = alternating ? 'alternating' : schedule.weekA.length === 6 ? 'single'
      : weekdays.every((item, index) => schedule.weekA[index] === item) && schedule.weekA.length === 5 ? 'double' : 'custom'
    const preset = selectedPreset[0] === 'custom' && !alternating ? 'custom' : calculatedPreset
    const workdays = key => h('fieldset', { className:'nt-roster-week' },
      h('legend', null, T(key === 'weekA' ? alternating ? 'scheduleWeekA' : 'scheduleWeek' : 'scheduleWeekB')),
      allDays.map(day => h('label', { key:day }, h('input', {
        type:'checkbox', checked:schedule[key].includes(day),
        onChange:event => patch({ [key]: event.target.checked ? [...schedule[key], day].sort() : schedule[key].filter(item => item !== day) }),
      }), ' ', names[day - 1])))
    const patch = change => onChange({ ...schedule, ...change })
    function choose(value) {
      selectedPreset[1](value)
      if (value === 'alternating') patch({ pattern:'alternating', weekA:sixDays, weekB:weekdays,
        anchorMonday:alternating ? schedule.anchorMonday : '' })
      else if (value === 'double' || value === 'single') patch({
        pattern:'weekly', weekA:value === 'double' ? weekdays : sixDays, anchorMonday:'',
      })
      else patch({ pattern:'weekly', anchorMonday:'' })
    }
    const policyDisabled = !schedule.simple
    const reference = dateKey(now)
    const monday = addDays(reference, 1 - isoWeekday(reference))
    const selectedTemplate = schedule.weekdayIntervals[weekday]
    const availableIntervals = schedule.simple ? draftDefault.defaultIntervals : schedule.defaultIntervals
    function editDefault() {
      if (policyDisabled && !window.confirm(T('scheduleReplaceComplex'))) return
      patch({ simple:policyDisabled ? draftDefault.simple : null, defaultIntervals:availableIntervals })
    }
    return h('div', { className:'nt-roster', id:'nt-in-schedule', tabIndex:-1 },
      h('label', null, T('schedulePattern'), ' ', h('select', { 'aria-label':T('schedulePattern'), value:preset, onChange:event => choose(event.target.value) },
        ['double','single','alternating','custom'].map(key => h('option', { key, value:key }, T('schedulePreset_' + key))))),
      preset === 'single' ? h('label', null, T('scheduleSingleRest'), ' ', h('select', {
        'aria-label':T('scheduleSingleRest'), value:allDays.find(item => !schedule.weekA.includes(item)), onChange:event => {
          const rest = Number(event.target.value)
          patch({ weekA:allDays.filter(item => item !== rest) })
        },
      }, allDays.map(day => h('option', { key:day, value:day }, names[day - 1])))) : null,
      preset === 'custom' ? workdays('weekA') : null,
      alternating ? h('div', { className:'nt-roster-row' },
        h('label', null, T('scheduleAnchor'), ' ', h('input', {
          type:'date', value:schedule.anchorMonday, onChange:event => patch({ anchorMonday:event.target.value }),
        })),
        h('button', { type:'button', className:'nt-cal-btn', onClick:() => patch({ anchorMonday:monday }) }, T('scheduleUseMonday', { date:monday })),
        h('button', { type:'button', className:'nt-cal-btn', onClick:() => patch({ weekA:schedule.weekB, weekB:schedule.weekA }) }, T('scheduleSwapWeeks'))) : null,
      h('label', null, h('input', { type:'checkbox', checked:schedule.holiday.enabled,
        onChange:event => patch({ holiday:{ enabled:event.target.checked, region:'CN' } }) }), ' ', T('scheduleOfficial')),
      h('details', { className:'nt-roster-advanced' },
        h('summary', null, T('scheduleAdvanced')),
        alternating ? h(React.Fragment, null, workdays('weekA'), workdays('weekB')) : null,
        h('p', { className:'nt-note' }, T('scheduleZone')),
        h('button', { type:'button', className:'nt-cal-btn', onClick:editDefault },
          T(policyDisabled ? 'scheduleSimple' : 'scheduleEditDefault')),
        policyDisabled ? h(IntervalEditor, { T, intervals:schedule.defaultIntervals,
          onChange:value => patch({ defaultIntervals:value }), label:T('scheduleDefault'), id:'nt-default' }) : null,
        h('label', null, T('scheduleTemplate'), ' ', h('select', {
          'aria-label':T('scheduleTemplate'), value:weekday, onChange:event => weekdayState[1](Number(event.target.value)),
        }, allDays.map(day => h('option', { key:day, value:day }, names[day - 1])))),
        h('button', { type:'button', className:'nt-cal-btn', onClick:() => {
          const next = { ...schedule.weekdayIntervals }
          if (selectedTemplate) delete next[weekday]
          else next[weekday] = availableIntervals
          patch({ weekdayIntervals:next })
        } }, T(selectedTemplate ? 'scheduleClearTemplate' : 'scheduleAddTemplate')),
        selectedTemplate ? h(IntervalEditor, { T, intervals:selectedTemplate, onChange:value =>
          patch({ weekdayIntervals:{ ...schedule.weekdayIntervals, [weekday]:value } }), label:names[weekday - 1], id:'nt-template' }) : null),
      schedule.holiday.enabled ? h('details', null, h('summary', null, T('scheduleSources')),
        h('ul', null, supported.map(entry => h('li', { key:entry.year },
          h('a', { href:entry.sourceUrl, target:'_blank', rel:'noopener noreferrer' }, String(entry.year) + ' · ' + entry.publishedAt))))) : null)
  }

  return { RosterEditor, IntervalEditor }
}
