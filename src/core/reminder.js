import { getDayType } from './calendar.js'
import { oneOf, LEADS } from './config.js'
import { dateKey } from './date.js'
import { timelineOf } from './schedule.js'
import { checkedDay, dueReminders, reminderWindowDates, timelineAt } from './roster.js'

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
export function sameReminder(a, b) {
  return Boolean(a && b && a.day === b.day && a.kind === b.kind && a.endAtMs === b.endAtMs &&
    (a.kind !== 'preEnd' || a.lead === b.lead))
}

export function reminderChannel(day,kind,presented,policy={foreground:true,enabled:true}) {
  if (!policy.enabled) return null
  const key=day+':'+kind
  const system=day+':system:'+kind
  if (presented.has(key)) return null
  if (policy.foreground) return key
  return policy.granted && !policy.localOnly && !presented.has(system) ? system : null
}

export function nextClockTime(now, cfg, visible, live, trusted, presented, policy) {
  const retry=(day,kind)=>{
    const key=reminderChannel(day,kind,presented,policy)
    return key && (!policy || policy.foreground || policy.competing?.has(key))
  }
  var date = new Date(now)
  var midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime()
  // An absolute minute-boundary wake also detects device clock and timezone changes.
  var next = Math.min(midnight, Math.floor(now / 60000) * 60000 + 60000)
  if (trusted && cfg.schedule) {
    const timeline = timelineAt(cfg.schedule, date)
    const leadMs = oneOf(Number(cfg.notify.lead), LEADS, 10) * 60000
    const seen = new Set()
    const plans = timeline.previous ? [timeline, timeline.previous] : [timeline]
    for (const plan of plans) {
      seen.add(plan.serviceDate)
      if (plan.scheduleIssue || plan.kind !== 'work') continue
      const edges = [plan.start,plan.end,...plan.segments.flatMap(segment => [segment.start, segment.end])]
      if (cfg.notify.preEnd) edges.push(plan.end - leadMs)
      if (cfg.notify.atEnd) edges.push(plan.end + 3600000)
      for (const edge of edges) if (edge > now) next = Math.min(next, edge)
    }
    for (const key of reminderWindowDates(dateKey(date))) {
      if (seen.has(key)) continue
      const plan = checkedDay(cfg.schedule, key)
      if (plan.scheduleIssue || plan.kind !== 'work') continue
      const edges = []
      if (cfg.notify.preEnd) edges.push(plan.end - leadMs)
      if (cfg.notify.atEnd) edges.push(plan.end, plan.end + 3600000)
      for (const edge of edges) if (edge > now) next = Math.min(next, edge)
    }
    if (visible && live && !timeline.scheduleIssue && timeline.start <= now && timeline.end > now) {
      next = Math.min(next, Math.floor(now / 1000) * 1000 + 1000)
    }
    if (dueReminders(cfg.schedule, cfg.notify, date).some(item => retry(item.day,item.kind))) {
      next = Math.min(next, now + 15000)
    }
    return next
  }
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
  if (kind && retry(dateKey(date),kind)) {
    next = Math.min(next, now + 15000)
  }
  return next
}
