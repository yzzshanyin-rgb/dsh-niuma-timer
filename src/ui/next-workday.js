import { getDayType } from '../core/calendar.js'
import { addDays, civilDaysBetween, isoWeekday, parseLocalDate, validDateKey } from '../core/date.js'
import { checkedDay, formatBoundary } from '../core/roster.js'
import { timelineOf } from '../core/schedule.js'

export const NEXT_WORKDAY_MAX_DAYS = 31

export function findNextWorkday(cfg, baseDate, todayKey = baseDate) {
  if (!cfg || !validDateKey(baseDate) || !validDateKey(todayKey)) return null
  if (cfg.schedule) {
    for (let offset = 1; offset <= NEXT_WORKDAY_MAX_DAYS; offset++) {
      const key = addDays(baseDate, offset)
      const day = checkedDay(cfg.schedule, key)
      if (day.missingHolidayYear) return null
      if (day.kind !== 'work') continue
      if (day.scheduleIssue || !day.segments.length || !Number.isFinite(day.start)) return null
      const boundary = formatBoundary(day.start, day.serviceDate)
      return {
        date: key,
        offset,
        daysFromToday: civilDaysBetween(todayKey, key),
        weekday: isoWeekday(key),
        startTime: boundary.time,
        nextDay: boundary.nextDay,
        makeup: day.source === 'makeupWorkday',
      }
    }
    return null
  }
  const base = parseLocalDate(baseDate)
  if (!base || timelineOf(cfg, base).scheduleIssue) return null
  for (let offset = 1; offset <= NEXT_WORKDAY_MAX_DAYS; offset++) {
    const key = addDays(baseDate, offset)
    const date = parseLocalDate(key)
    if (!date) return null
    if (getDayType(cfg.overrides, date) === 'work') {
      return {
        date: key,
        offset,
        daysFromToday: civilDaysBetween(todayKey, key),
        weekday: isoWeekday(key),
        startTime: cfg.start,
        nextDay: false,
        makeup: false,
      }
    }
  }
  return null
}
