import { getDayType, monthWorkdays, workdaysBeforeToday } from './calendar.js'
import { validSalary } from './config.js'
import { timelineOf } from './schedule.js'

export function compute(cfg, now, tl, calendar) {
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
