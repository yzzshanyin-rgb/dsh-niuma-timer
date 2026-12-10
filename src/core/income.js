import { getDayType, monthWorkdays, workdaysBeforeToday } from './calendar.js'
import { validSalary } from './config.js'
import { timelineOf } from './schedule.js'
import { monthPlan, timelineAt } from './roster.js'

export function compute(cfg, now, tl, calendar) {
  if (cfg.schedule) return scheduledIncome(cfg, now, tl, calendar)
  tl = tl || timelineOf(cfg, now)
  var ov = cfg.overrides || {}
  var totalWorkdays = calendar ? calendar.total : monthWorkdays(now, ov)
  var doneDays = calendar ? calendar.elapsed : workdaysBeforeToday(now, ov)
  var restDay = getDayType(ov, now) === 'rest'
  var scheduleValid = tl.planned > 0
  var salary = Number(cfg.salary)
  var incomeIssue = !scheduleValid || !validSalary(cfg.salary) ? 'pvNeedValid'
    : totalWorkdays === 0 ? 'pvZeroDays' : ''
  var dayPay = incomeIssue ? null : salary / totalWorkdays
  var hourPay = incomeIssue ? null : dayPay / (tl.planned / 3600)
  if (!incomeIssue && !Number.isFinite(hourPay)) {
    incomeIssue = 'pvNeedValid'
    dayPay = null
    hourPay = null
  }
  var status = restDay ? 'rest' : 'working'
  if (!restDay) {
    if (!scheduleValid) { status = 'invalid' }
    else if (tl.phase === 'before') { status = 'idle' }
    else if (tl.phase === 'after') { status = 'off' }
    else if (tl.hasBreak && tl.nowSec >= tl.bsSec && tl.nowSec < tl.beSec) { status = 'break' }
  }
  var worked = scheduleValid && !restDay ? tl.worked : 0
  var progress = scheduleValid && !restDay ? tl.ratio : 0
  var todayEarn = incomeIssue ? null : dayPay * progress
  var monthEarn = incomeIssue ? null : Math.min(salary, Math.max(0, dayPay * doneDays + todayEarn))
  return {
    status: status,
    incomeIssue: incomeIssue,
    dayPay: dayPay,
    hourPay: hourPay,
    secPay: incomeIssue ? null : dayPay / tl.planned,
    todayEarn: todayEarn,
    monthEarn: monthEarn,
    worked: worked,
    remainingWork: scheduleValid && !restDay ? tl.planned - worked : 0,
    untilEnd: scheduleValid && !restDay ? Math.max(0, tl.endSec - tl.nowSec) : null,
    pastEnd: status === 'off' ? tl.nowSec - tl.endSec : 0,
    progress: progress,
    totalWorkdays: totalWorkdays,
    doneDays: doneDays,
    salary: salary,
    netSec: tl.planned
  }
}


function scheduledIncome(cfg, now, timeline, month) {
  const plan = timeline?.serviceDate ? timeline : timelineAt(cfg.schedule, now)
  const calendar = month?.seconds === undefined ? monthPlan(cfg.schedule, plan.serviceDate) : month
  const salary = Number(cfg.salary)
  const incomeIssue = plan.scheduleIssue || calendar.invalid ? 'scheduleUnavailable'
    : !validSalary(cfg.salary) ? 'pvNeedValid' : !calendar.total ? 'pvZeroDays' : ''
  const dayPay = incomeIssue ? null : salary / calendar.total
  const progress = plan.ratio
  const status = plan.kind === 'rest' ? 'rest' : plan.scheduleIssue ? 'invalid' :
    plan.phase === 'before' ? 'idle' : plan.phase === 'after' ? 'off' : plan.working ? 'working' : 'break'
  const todayEarn = incomeIssue ? null : dayPay * progress
  const secPay = incomeIssue || !plan.planned ? null : dayPay / plan.planned
  return { status, incomeIssue, dayPay, secPay, hourPay: secPay === null ? null : secPay * 3600, todayEarn,
    monthEarn: incomeIssue ? null : Math.min(salary, dayPay * calendar.elapsed + todayEarn),
    worked: plan.worked, remainingWork: Math.max(0, plan.planned - plan.worked), untilEnd: plan.untilEnd, pastEnd: plan.pastEnd,
    progress, netSec: plan.planned, salary, totalWorkdays: calendar.total, doneDays: calendar.elapsed,
    serviceDate: plan.serviceDate, calendarDate: plan.calendarDate, missingHolidayYear: calendar.missingHolidayYear }
}
