import { countdownTxt } from './format.js'

// Use the same plan as income. Roster edges are absolute milliseconds, legacy edges local seconds.
export function chipPhase(tl, status, tick) {
  if (tl.scheduleIssue || (status !== 'working' && status !== 'break')) return null
  const roster = Boolean(tl.serviceDate)
  const now = roster ? tick : tl.nowSec
  const end = roster ? tl.end : tl.endSec
  let target
  if (status === 'break') {
    target = roster ? tl.segments.find(s => s.start > now)?.start : tl.beSec
    if (!(target < end)) return null // No resumption for a pause lasting until closing.
  } else if (roster) {
    let i = tl.segments.findIndex(s => s.start <= now && now < s.end)
    if (i < 0) return null
    // Adjacent entries form one run, including for the amount feedback baseline.
    while (tl.segments[i+1]?.start === tl.segments[i].end) i++
    target = tl.segments[i].end
  } else {
    target = tl.hasBreak && now < tl.bsSec ? tl.bsSec : end
  }
  const seconds = (target - now) / (roster ? 1000 : 1)
  if (!Number.isFinite(seconds) || seconds <= 0 || !(target <= end)) return null
  const kind = status === 'break' ? 'resume' : target === end ? 'end' :
    !roster || tl.simple ? 'lunch' : 'break'
  return { kind, minutes:Math.floor(seconds / 60), run:status === 'working' ? target : null }
}

const keys = { lunch:'phaseLunch', break:'phaseBreak', resume:'phaseResume', end:'phaseEnd' }

export function phaseBadge(kind, minutes, T) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const compact = minutes === 0 ? '<1'+T('unitM') : [
    hours && hours+T('unitH'), rest && rest+T('unitM')
  ].filter(Boolean).join(' ')
  const content = T(keys[kind], { t:compact })
  const label = T(kind === 'resume' ? 'phaseResumeLabel' : kind === 'end' ? 'remain' : keys[kind],
    { t:countdownTxt(minutes * 60,T) })
  return { content, label }
}
