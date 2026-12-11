import { civilDaysBetween, isoWeekday, validDateKey } from './date.js'

export const weekdays = [1, 2, 3, 4, 5]
const hhmm = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const simpleFields = ['start', 'end', 'breakStart', 'breakMin']
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)

export function wallMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

const clockFromMinutes = time => [Math.floor(time / 60), time % 60].map(n => String(n).padStart(2, '0')).join(':')

export function normalizeIntervals(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 8) return null
  const intervals = []
  for (const interval of value) {
    if (!record(interval) || !hhmm.test(interval.start) || !hhmm.test(interval.end)) return null
    const { start, end, startDayOffset = 0, endDayOffset = 0 } = interval
    if (![0, 1].includes(startDayOffset) || ![0, 1].includes(endDayOffset)) return null
    const from = 1440 * startDayOffset + wallMinutes(start)
    const to = 1440 * endDayOffset + wallMinutes(end)
    if (to <= from) return null
    intervals.push({ start, end, startDayOffset, endDayOffset, from, to })
  }
  intervals.sort((a, b) => a.from - b.from)
  if (intervals[0].startDayOffset || intervals.at(-1).to - intervals[0].from > 1440) return null
  if (intervals.some((item, i) => i && item.from < intervals[i - 1].to)) return null
  return intervals.map(({ start, end, startDayOffset, endDayOffset }) => ({ start, end, startDayOffset, endDayOffset }))
}

export function simpleIntervals({ start, end, breakStart, breakMin }) {
  if (!hhmm.test(start) || !hhmm.test(end) || !['string','number'].includes(typeof breakMin) ||
      String(breakMin).trim() === '' || !Number.isInteger(Number(breakMin)) || Number(breakMin) < 0) return null
  const a = wallMinutes(start)
  const b = wallMinutes(end)
  if (b <= a) return null
  const duration = Number(breakMin)
  if (!duration) return normalizeIntervals([{ start, end }])
  if (!hhmm.test(breakStart)) return null
  const pause = wallMinutes(breakStart)
  const resume = pause + duration
  if (pause < a || pause >= b || resume > b || duration >= b - a) return null
  return normalizeIntervals([
    ...(pause > a ? [{ start, end: breakStart }] : []),
    ...(resume < b ? [{ start: clockFromMinutes(resume), end }] : []),
  ])
}

export function rosterFromLegacy(cfg) {
  const defaultIntervals = simpleIntervals(cfg)
  if (!defaultIntervals) return null
  const simple = Object.fromEntries(simpleFields.map(key => [key, key === 'breakMin' ? Number(cfg[key]) : cfg[key]]))
  return {
    version: 1, pattern: 'weekly', weekA: [...weekdays], weekB: [...weekdays], anchorMonday: '',
    defaultIntervals, simple, weekdayIntervals: {}, holiday: { enabled: false, region: 'CN' },
    dateOverrides: Object.fromEntries(Object.entries(cfg.overrides || {}).map(([key, kind]) => [key, { kind }])),
  }
}

function normalizeWeek(value) {
  if (!Array.isArray(value) || value.some(n => !Number.isInteger(n) || n < 1 || n > 7) || new Set(value).size !== value.length) return null
  return [...value].sort((a,b) => a - b)
}

export function normalizeOverride(value) {
  if (value === 'work' || value === 'rest') return { kind: value }
  if (value?.kind === 'work' || value?.kind === 'rest') return { kind: value.kind }
  if (value?.kind === 'custom') {
    const intervals = normalizeIntervals(value.intervals)
    if (intervals) return { kind: 'custom', intervals }
  }
  return null
}

export function normalizeRoster(value) {
  if (!record(value) || value.version !== 1 || !['weekly','alternating'].includes(value.pattern)) return { issue: 'scheduleInvalid' }
  const weekA = normalizeWeek(value.weekA)
  const weekB = normalizeWeek(value.weekB)
  if (!weekA || !weekB) return { issue: 'scheduleInvalid' }
  const anchorMonday = value.pattern === 'alternating' ? value.anchorMonday : ''
  if (value.pattern === 'alternating' &&
      (typeof anchorMonday !== 'string' || !validDateKey(anchorMonday) || isoWeekday(anchorMonday) !== 1)) return { issue: 'scheduleAnchor' }

  const simple = value.simple === null || value.simple === undefined ? null :
    Object.fromEntries(simpleFields.map(key => [key, value.simple[key]]))
  const defaultIntervals = simple ? simpleIntervals(simple) : normalizeIntervals(value.defaultIntervals)
  if (!defaultIntervals) return { issue: 'scheduleIntervals', field: 'default' }
  if (simple) {
    simple.breakMin = Number(simple.breakMin)
    if (simple.breakMin === 0 && (typeof simple.breakStart !== 'string' || !hhmm.test(simple.breakStart))) {
      simple.breakStart = ''
    }
  }
  if (!record(value.weekdayIntervals) || !record(value.dateOverrides) ||
      value.holiday?.region !== 'CN' || typeof value.holiday.enabled !== 'boolean') return { issue: 'scheduleInvalid' }

  const weekdayIntervals = {}
  for (const [key, intervals] of Object.entries(value.weekdayIntervals)) {
    const normalized = normalizeIntervals(intervals)
    if (!/^[1-7]$/.test(key) || !normalized) return { issue: 'scheduleIntervals', field: key }
    weekdayIntervals[key] = normalized
  }
  const dateOverrides = {}
  for (const [key, override] of Object.entries(value.dateOverrides).sort()) {
    const normalized = normalizeOverride(override)
    if (!validDateKey(key) || !normalized) return { issue: 'scheduleIntervals', field: key }
    dateOverrides[key] = normalized
  }
  return { schedule: { version: 1, pattern: value.pattern, weekA, weekB, anchorMonday, defaultIntervals,
    simple, weekdayIntervals, holiday: { enabled: value.holiday.enabled, region: 'CN' }, dateOverrides } }
}

export function weekFor(schedule, date) {
  if (schedule.pattern !== 'alternating') return schedule.weekA
  const phase = Math.floor(civilDaysBetween(schedule.anchorMonday, date) / 7)
  return phase % 2 === 0 ? schedule.weekA : schedule.weekB
}
