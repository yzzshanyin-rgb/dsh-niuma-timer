import { dateKey, pad2 } from '../core/date.js'

export function estimateLabelKey(timeline) {
  if (!timeline?.serviceDate) return 'chipLabel'
  const crossesMidnight = Number.isFinite(timeline.end) &&
    dateKey(new Date(timeline.end)) !== timeline.serviceDate
  return crossesMidnight || (timeline.previous && timeline.phase === 'before') ? 'chipShiftLabel' : 'chipLabel'
}

function splitDur(sec) {
  sec = Math.max(0, Math.floor(sec))
  return { h: Math.floor(sec / 3600), m: Math.floor((sec % 3600) / 60), s: sec % 60 }
}

export function progressText(result, digits = 0) {
  if (!result.netSec || ['rest','invalid'].includes(result.status)) return null
  const cap = result.status === 'off' ? 100 : digits ? 99.9 : 99
  return Math.min(cap, Math.max(0,result.progress*100)).toFixed(digits)
}

export function durTxt(sec, T) {
  if (!Number.isFinite(sec)) return '—'
  if (sec < 60) return Math.max(0,Math.floor(sec)) + ' ' + T('unitS')
  var d = splitDur(sec)
  if (d.h > 0) { return d.h + ' ' + T('unitH') + ' ' + d.m + ' ' + T('unitM') }
  return d.m + ' ' + T('unitM')
}

export function countdownTxt(sec, T) {
  return sec < 60 ? T('underMinute') : durTxt(sec, T)
}

export function clockTxt(sec) {
  var d = splitDur(sec)
  return pad2(d.h) + ':' + pad2(d.m) + ':' + pad2(d.s)
}

export function money(n, digits) {
  if (!Number.isFinite(n)) { return '—' }
  var precision = digits === undefined ? 2 : digits
  if (Math.abs(n) < 1e21 && digits !== undefined) { return n.toFixed(precision) }
  return n.toLocaleString('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision })
}

export function currency(n, digits) {
  return Number.isFinite(n) ? '¥' + money(n, digits) : '—'
}
export function hmTxt(sec) {
  var d = splitDur(sec)
  return pad2(d.h) + ':' + pad2(d.m)
}


export function describeConflict(details, T) {
  if (!details) return ''
  const stamp = (time, offset) => offset ? T('scheduleNextTime', { time }) : time
  return details.days.map((day, i) => day + ': ' +
    details.intervals[i].map(item => stamp(item.start, item.startDayOffset) + '–' + stamp(item.end, item.endDayOffset)).join(' / ')).join(' · ')
}

export function monthWorkdayProgress(result, timeline) {
  if (!result || !timeline || timeline.scheduleIssue || result.incomeIssue === 'scheduleUnavailable') return null
  if (!Number.isFinite(result.totalWorkdays) || result.totalWorkdays <= 0) return null
  const elapsed = Number.isFinite(result.doneDays) ? result.doneDays : 0
  const todayDone = result.status === 'off' ? 1 : 0
  const done = Math.min(result.totalWorkdays, Math.max(0, elapsed + todayDone))
  return { done, total: result.totalWorkdays, left: Math.max(0, result.totalWorkdays - done) }
}
