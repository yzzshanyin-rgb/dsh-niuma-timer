import { getDayType } from './calendar.js'
import { oneOf, LEADS } from './config.js'
import { dateKey } from './date.js'
import { timelineOf } from './schedule.js'

export function reminderCutoff(day) {
  var parts = day.split('-').map(Number)
  return dateKey(new Date(parts[0], parts[1] - 1, parts[2] - 30))
}
export function reminderKind(notify, result) {
  if (result.untilEnd === null) { return null }
  if (result.untilEnd > 0) {
    var lead = oneOf(Number(notify.lead), LEADS, 10) * 60
    return notify.preEnd === true && result.untilEnd <= lead ? 'preEnd' : null
  }
  return notify.atEnd === true && result.pastEnd <= 3600 ? 'atEnd' : null
}
export function nextClockTime(now, cfg, visible, live, trusted, presented) {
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
