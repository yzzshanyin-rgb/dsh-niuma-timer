import { isObject } from './config.js'
import { dateKey, validDateKey } from './date.js'
import { getDayType } from './calendar.js'
import { toSec } from './schedule.js'
import { resolveDay } from './roster.js'

export function scheduleSignature(cfg, now) {
  if (cfg.schedule) {
    const day = resolveDay(cfg.schedule, dateKey(now))
    if (!day.simple) return JSON.stringify([day.kind, day.intervals])
    return JSON.stringify([toSec(day.simple.start), toSec(day.simple.end), day.kind])
  }
  return JSON.stringify([toSec(cfg.start), toSec(cfg.end), getDayType(cfg.overrides, now)])
}
export function isOvertimeEntry(entry) {
  return isObject(entry) && entry.active === true && typeof entry.date === 'string' && validDateKey(entry.date) &&
    typeof entry.scheduleSignature === 'string' &&
    typeof entry.confirmedAt === 'string' && Number.isFinite(Date.parse(entry.confirmedAt))
}

export function overtimeIsValid(entry, cfg, now, result) {
  return isOvertimeEntry(entry) && entry.date === dateKey(now) && result.status === 'off' &&
    entry.scheduleSignature === scheduleSignature(cfg, now) && Date.parse(entry.confirmedAt) <= now.getTime()
}
