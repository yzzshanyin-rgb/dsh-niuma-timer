import { addDays, dateKey, isoWeekday, parseLocalDate, validDateKey } from './date.js'
import { wallMinutes, weekFor } from './roster-config.js'
import { cnCalendar } from '../data/holidays.js'

export function rosterDay(schedule, serviceDate, calendars = cnCalendar) {
  const weekday = isoWeekday(serviceDate)
  const weeklyWork = weekFor(schedule, serviceDate).includes(weekday)
  const manual = schedule.dateOverrides[serviceDate]
  const holidayData = schedule.holiday.enabled ? calendars[serviceDate.slice(0, 4)] : null
  const holiday = holidayData?.days[serviceDate]
  const kind = manual?.kind ?? (holiday ? (holiday.kind === 'holiday' ? 'rest' : 'work') : weeklyWork ? 'work' : 'rest')
  const template = schedule.weekdayIntervals[weekday]
  const intervals = kind === 'rest' ? [] : manual?.kind === 'custom' ? manual.intervals : template || schedule.defaultIntervals
  return {
    serviceDate, kind: kind === 'custom' ? 'work' : kind, intervals,
    source: manual ? 'manual' : holiday?.kind || 'cycle',
    holidayName: holiday?.name,
    missingHolidayYear: schedule.holiday.enabled && !holidayData,
    simple: !template && manual?.kind !== 'custom' && kind === 'work' ? schedule.simple : null,
  }
}

function instant(serviceDate, time, offset) {
  const date = parseLocalDate(addDays(serviceDate, offset))
  if (!date) return NaN
  date.setHours(0, wallMinutes(time), 0, 0)
  return date.getTime()
}

export function resolveDay(schedule, serviceDate, calendars) {
  if (!validDateKey(serviceDate)) return { serviceDate, kind:'rest', intervals:[], segments:[], planned:0, scheduleIssue:'' }
  const day = rosterDay(schedule, serviceDate, calendars)
  if (day.kind === 'rest') return { ...day, segments: [], planned: 0, scheduleIssue: '' }
  const segments = day.intervals.map(item => ({
    start: instant(serviceDate, item.start, item.startDayOffset),
    end: instant(serviceDate, item.end, item.endDayOffset),
  }))
  const start = day.simple ? instant(serviceDate, day.simple.start, 0) : segments[0].start
  const end = day.simple ? instant(serviceDate, day.simple.end, 0) : segments.at(-1).end
  const invalid = !(end > start) || segments.some((item, i) => !(item.end > item.start) ||
    item.start < start || item.end > end || i && item.start < segments[i - 1].end)
  const planned = invalid ? 0 : segments.reduce((total, item) => total + (item.end - item.start) / 1000, 0)
  return { ...day, start, end, segments, planned, scheduleIssue: invalid ? 'scheduleDst' : '' }
}

function clashes(a, b) {
  return a.kind === 'work' && b.kind === 'work' && !a.scheduleIssue && !b.scheduleIssue && a.start < b.end && b.start < a.end
}

export function checkedDay(schedule, key) {
  const day = resolveDay(schedule, key)
  if (day.scheduleIssue || day.kind === 'rest') return day
  const previous = resolveDay(schedule, addDays(key, -1))
  const next = resolveDay(schedule, addDays(key, 1))
  const neighbor = clashes(previous, day) ? previous : clashes(day, next) ? next : null
  return neighbor ? { ...day, scheduleIssue: 'scheduleConflict', conflictDate: neighbor.serviceDate } : day
}

export function findRosterConflict(schedule, referenceDate) {
  // Check a complete normal cycle independently of exceptions, including its seam.
  const first = addDays(referenceDate, 1 - isoWeekday(referenceDate))
  const cyclic = { ...schedule, dateOverrides: {}, holiday: { ...schedule.holiday, enabled: false } }
  function wallSpan(day) {
    if (day.simple) return [wallMinutes(day.simple.start), wallMinutes(day.simple.end)]
    return [wallMinutes(day.intervals[0].start), wallMinutes(day.intervals.at(-1).end) + day.intervals.at(-1).endDayOffset * 1440]
  }
  for (let offset = 0; offset < 14; offset++) {
    const date = addDays(first, offset)
    const next = addDays(date, 1)
    const current = rosterDay(cyclic, date)
    const after = rosterDay(cyclic, next)
    if (current.kind === 'work' && after.kind === 'work' && wallSpan(current)[1] > 1440 + wallSpan(after)[0]) {
      return { days: [date, next], intervals: [current.intervals, after.intervals] }
    }
  }
  const exceptions = new Set(Object.keys(schedule.dateOverrides))
  if (schedule.holiday.enabled) {
    for (const dataset of Object.values(cnCalendar)) {
      for (const key of Object.keys(dataset.days)) exceptions.add(key)
    }
  }
  for (const key of exceptions) {
    const current = checkedDay(schedule, key)
    if (current.scheduleIssue === 'scheduleDst') return {
      days: [key], intervals: [current.intervals], issue: 'scheduleDst',
    }
    if (current.scheduleIssue === 'scheduleConflict') {
      const days = [key, current.conflictDate].sort()
      return { days, intervals: days.map(date => rosterDay(schedule, date).intervals) }
    }
  }
  return null
}

export function timelineAt(schedule, now) {
  const calendarDate = dateKey(now)
  const today = checkedDay(schedule, calendarDate)
  const yesterday = checkedDay(schedule, addDays(calendarDate, -1))
  const at = now.getTime()
  const overnight = yesterday.start <= at && at < yesterday.end
  const plan = overnight ? yesterday : today
  const { start, end, planned } = plan
  const working = plan.segments.some(segment => segment.start <= at && at < segment.end)
  const elapsed = Math.max(0, at - start) / 1000
  const worked = plan.scheduleIssue ? 0 : plan.segments.reduce((sum, item) =>
    sum + Math.max(0, Math.min(at, item.end) - item.start) / 1000, 0)
  const phase = plan.kind === 'rest' ? 'unknown' : at < start ? 'before' : at >= end ? 'after' : 'during'
  const previous = !overnight && yesterday.end >= parseLocalDate(calendarDate).setHours(0, 0, 0, 0) && at >= yesterday.end ? yesterday : null
  return {
    ...plan, calendarDate, previous, worked, phase, working,
    ratio: planned ? worked / planned : 0,
    nowPct: end > start ? Math.min(1, elapsed * 1000 / (end - start)) : null,
    untilEnd: end === undefined ? null : Math.max(0, end - at) / 1000,
    pastEnd: end === undefined ? 0 : Math.max(0, at - end) / 1000,
  }
}

export function monthPlan(schedule, serviceDate) {
  const first = serviceDate.slice(0, 7) + '-01'
  const date = parseLocalDate(first)
  date.setMonth(date.getMonth() + 1, 0)
  const last = date.getDate()
  let total = 0
  let elapsed = 0
  let seconds = 0
  let invalid = false
  let overrides = 0
  for (let offset = 0; offset < last; offset++) {
    const key = addDays(first, offset)
    const plan = checkedDay(schedule, key)
    if (plan.source === 'manual') overrides++
    if (plan.kind !== 'work') continue
    if (plan.scheduleIssue) invalid = true
    total++
    if (key < serviceDate) elapsed++
    seconds += plan.planned
  }
  return { total, elapsed, invalid, seconds, overrides,
    missingHolidayYear: schedule.holiday.enabled && !cnCalendar[serviceDate.slice(0, 4)] }
}

export function reminderWindowDates(calendarDate) {
  return [addDays(calendarDate, -2), addDays(calendarDate, -1), calendarDate, addDays(calendarDate, 1)]
}

export function dueReminders(schedule, notify, now) {
  const today = dateKey(now)
  const lead = [5,10,15,30].includes(Number(notify.lead)) ? Number(notify.lead) : 10
  const due = []
  for (const key of reminderWindowDates(today)) {
    const plan = checkedDay(schedule, key)
    if (plan.kind !== 'work' || plan.scheduleIssue) continue
    const left = (plan.end - now.getTime()) / 1000
    if (left > 0 && notify.preEnd && left <= lead * 60) due.push({ day: key, kind: 'preEnd', plan, left })
    else if (left <= 0 && left >= -3600 && notify.atEnd) due.push({ day: key, kind: 'atEnd', plan, left: 0 })
  }
  return due
}

export function formatBoundary(at, serviceDate) {
  const date = new Date(at)
  return { time: [date.getHours(), date.getMinutes()].map(value => String(value).padStart(2, '0')).join(':'),
    nextDay: dateKey(date) !== serviceDate }
}
