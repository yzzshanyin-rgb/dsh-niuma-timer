import { addDays, dateKey } from './date.js'
import { checkedDay, monthPlan } from './roster.js'
import { validSalary } from './config.js'

export const overtimeLimit = 86400000

export function eligibleOvertime(cfg, at) {
  if (!cfg.schedule || !validSalary(cfg.salary)) return null
  const date = dateKey(new Date(at))
  const today = checkedDay(cfg.schedule, date)
  const before = checkedDay(cfg.schedule, addDays(date,-1))
  let candidate = today
  if (today.kind !== 'work' || at < today.start) {
    const previousCrossedMidnight = Number.isFinite(before.end) && dateKey(new Date(before.end)) === date
    if (!previousCrossedMidnight) return null
    candidate = before
  }
  if (candidate.kind !== 'work' || candidate.scheduleIssue || candidate.end > at) return null
  const month = monthPlan(cfg.schedule, candidate.serviceDate)
  return !month.invalid && month.total ? candidate : null
}

export function assessActivity(activity, cfg, now, clockDrift = false) {
  if (activity.state === 'needsConfirmation' || clockDrift || now < activity.startedAtMs || now - activity.startedAtMs >= overtimeLimit) {
    return 'needsConfirmation'
  }
  if (cfg.schedule) {
    const date = dateKey(new Date(activity.startedAtMs))
    const planDays = [date, addDays(date, 1)]
    if (planDays.some(key => {
      const plan = checkedDay(cfg.schedule,key)
      return plan.start > activity.startedAtMs && plan.start <= now
    })) return 'needsConfirmation'
  }
  return 'active'
}

export function activityView(entry,cfg,at) {
  if (!entry) return { key:null, boundary:Infinity }
  const state = assessActivity(entry,cfg,at)
  const review = state === 'needsConfirmation'
  let boundary = review ? Infinity : entry.startedAtMs + overtimeLimit
  if (!review && cfg.schedule) {
    const start = dateKey(new Date(entry.startedAtMs))
    for (const day of [start,addDays(start,1)]) {
      const plan = checkedDay(cfg.schedule,day)
      if (plan.start > at) boundary = Math.min(boundary,plan.start)
    }
  }
  return { state, key:review ? 'otReview' : 'otActive', boundary }
}

export function stopOutcome(entry,cfg,state) {
  return entry?.recordHistory && cfg.historyEnabled && state.enabledSinceMs != null &&
    entry.generation === state.generation ? 'recorded' : 'stoppedOnly'
}

export function recordDuration(start, end, now) {
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && end - start >= 1000 && end <= now
    ? Math.floor((end-start)/1000) : null
}
