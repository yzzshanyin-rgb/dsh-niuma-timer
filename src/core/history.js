import { validSalary } from './config.js'
import { addDays, dateKey, parseLocalDate } from './date.js'
import { checkedDay, monthPlan, timelineAt } from './roster.js'

export function allocatedMinor(salaryMinor, workdays, elapsed) {
  return Math.floor(salaryMinor / workdays) + (elapsed < salaryMinor % workdays ? 1 : 0)
}

export function planDraft(cfg,revision,state,date,createdAtMs,zoneId) {
  const plan = checkedDay(cfg.schedule,date)
  const boundary = plan.kind==='rest' ? parseLocalDate(addDays(date,1))?.setHours(0,0,0,0) : plan.end
  if (!Number.isFinite(boundary) || plan.scheduleIssue) return null
  const month = monthPlan(cfg.schedule,date)
  if (month.invalid || (plan.kind !== 'rest' && !month.total)) return null
  return {
    schemaVersion:1,date,state:'draft',dayType:plan.kind,zoneId,
    intervals:plan.segments.map(segment=>({startAtMs:segment.start,endAtMs:segment.end})),
    plannedSeconds:plan.planned,
    estimatedIncomeMinor:plan.kind==='rest'?0:allocatedMinor(Math.round(Number(cfg.salary)*100),month.total,month.elapsed),
    configRevision:revision,calculationVersion:1,createdAtMs,pendingAtMs:boundary,revision:1,generation:state.generation,
  }
}

export function observedDrafts(snapshot, state, nowMs, zoneId) {
  const { cfg, revision } = snapshot
  if (!snapshot.authoritative || snapshot.state !== 'valid' || !cfg.historyEnabled || !cfg.schedule ||
      !validSalary(cfg.salary) || state.enabledSinceMs === null || nowMs < state.enabledSinceMs) return []

  const now = new Date(nowMs)
  const today = dateKey(now)
  const active = timelineAt(cfg.schedule, now)
  const dates = active.serviceDate === today ? [today] : [active.serviceDate, today]
  const result = []
  for (const date of dates) {
    if (state.suppressed.includes(date)) continue
    const row = planDraft(cfg,revision,state,date,nowMs,zoneId)
    if (row && row.pendingAtMs>nowMs) result.push(row)
  }
  return result
}

export function finalizeDraft(row, nowMs) {
  if (row.state !== 'draft' || row.pendingAtMs > nowMs) return row
  const { pendingAtMs, ...lastPlan } = row
  return { ...lastPlan, state:'finalized', finalizedAtMs:pendingAtMs, revision:row.revision+1 }
}

export function summarizeMonth(rows,moneyAllowed) {
  const summary={archived:0,drafts:0,manual:0,plannedSeconds:0,overtimeSeconds:0,overtimeCount:0}
  let total=0, complete=moneyAllowed===true
  for (const row of rows) {
    summary.overtimeSeconds+=row.overtimeSeconds??0
    summary.overtimeCount+=row.overtimeCount??0
    if (row.state==='draft') summary.drafts++
    if (row.state!=='finalized') continue
    summary.archived++
    if (row.finalizationReason==='manualKeep') summary.manual++
    if (row.dayType==='rest') continue
    summary.plannedSeconds+=row.plannedSeconds
    if (!Number.isSafeInteger(row.estimatedIncomeMinor)) complete=false
    else total+=row.estimatedIncomeMinor
  }
  if (summary.archived && complete && Number.isSafeInteger(total)) summary.estimatedIncomeMinor=total
  return summary
}
