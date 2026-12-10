export function toSec(hhmm) {
  var parts = String(hhmm || '0:0').split(':')
  var hh = parseInt(parts[0], 10) || 0
  var mm = parseInt(parts[1], 10) || 0
  return hh * 3600 + mm * 60
}
export function validTime(v) {
  return typeof v === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)
}
export function validBreakDuration(value) {
  return (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') &&
    Number.isSafeInteger(Number(value)) && Number(value) >= 0
}

export function timelineOf(cfg, now) {
  var hasStart = validTime(cfg.start)
  var hasEnd = validTime(cfg.end)
  var startSec = hasStart ? toSec(cfg.start) : null
  var endSec = hasEnd ? toSec(cfg.end) : null
  var ordered = hasStart && hasEnd && endSec > startSec

  var breakMin = Number(cfg.breakMin)
  var breakStart = validTime(cfg.breakStart) ? toSec(cfg.breakStart) : null
  var scheduleIssue = ''
  if (!hasStart || !hasEnd) { scheduleIssue = 'time' }
  else if (!ordered) { scheduleIssue = 'order' }
  else if (!validBreakDuration(cfg.breakMin)) { scheduleIssue = 'breakMin' }
  else if (breakMin > 0 && (breakStart === null || breakStart < startSec || breakStart >= endSec)) {
    scheduleIssue = 'break'
  } else if (breakMin > 0 && breakStart + breakMin * 60 > endSec) {
    scheduleIssue = 'breakEnd'
  }

  var hasBreak = !scheduleIssue && breakMin > 0
  var bsSec = hasBreak ? breakStart : null
  var beSec = hasBreak ? bsSec + breakMin * 60 : null

  var nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds() + now.getMilliseconds() / 1000
  var nowPct = null
  var phase = 'unknown'
  if (ordered) {
    nowPct = clamp((nowSec - startSec) / (endSec - startSec), 0, 1)
    phase = nowSec < startSec ? 'before' : (nowSec >= endSec ? 'after' : 'during')
  }

  // 进度只在排班完整、且扣掉午休后仍有计划工时的情况下才算；
  // 午休不计入计划工作时长。
  var planned = null
  var worked = null
  var ratio = null
  if (!scheduleIssue) {
    var p = (endSec - startSec) - (hasBreak ? (beSec - bsSec) : 0)
    if (p <= 0) {
      scheduleIssue = 'net'
    } else {
      var t = Math.min(Math.max(nowSec, startSec), endSec)
      var w = t - startSec
      if (hasBreak) { w -= Math.max(0, Math.min(t, beSec) - bsSec) }
      planned = p
      worked = Math.max(0, Math.min(w, p))
      ratio = worked / p
    }
  }

  return {
    hasStart: hasStart,
    hasEnd: hasEnd,
    scheduleIssue: scheduleIssue,
    startSec: startSec,
    endSec: endSec,
    hasBreak: hasBreak,
    bsSec: bsSec,
    beSec: beSec,
    nowPct: nowPct,
    nowSec: nowSec,
    phase: phase,
    planned: planned,
    worked: worked,
    ratio: ratio
  }
}
export function clamp(n, lo, hi) { return n < lo ? lo : (n > hi ? hi : n) }
