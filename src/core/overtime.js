import { isObject } from './config.js'
import { dateKey, validDateKey } from './date.js'
import { getDayType } from './calendar.js'
import { toSec } from './schedule.js'

export function scheduleSignature(cfg, now) {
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
