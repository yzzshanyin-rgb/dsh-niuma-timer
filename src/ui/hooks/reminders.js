import { dueReminders } from '../../core/roster.js'
import { getDayType } from '../../core/calendar.js'
import { dateKey } from '../../core/date.js'
import { reminderKind, sameReminder } from '../../core/reminder.js'
import { timelineOf } from '../../core/schedule.js'
import { countdownTxt } from '../format.js'

export function useReminders({ React, services, mounted, mountVersion, configRequest, ledgerRequest, ready, access,
    ledgerHealthy, snapshotRef, setBanner, systemNotify, T, reminderTick, boundary }) {
  const { clock, store:{loadConfig}, clock:{planClock},
    reminders:{deliverReminder,localReminders,pendingLedgerSync,syncPendingLedger} } = services
  function reminderCandidates(saved, at) {
    if (!mounted.current || saved.state !== 'valid' || !saved.authoritative ||
        !saved.cfg.notify.preEnd && !saved.cfg.notify.atEnd) return []
    const date = new Date(at)
    if (saved.cfg.schedule) {
      return dueReminders(saved.cfg.schedule, saved.cfg.notify, date).map(due => ({
        day: due.day, kind: due.kind, revision: saved.revision, cfg: saved.cfg,
        endAtMs: due.plan.end, lead: saved.cfg.notify.lead,
        untilEnd: due.left, end: boundary(due.plan.end, due.day),
      }))
    }
    if (getDayType(saved.cfg.overrides, date) === 'rest') return []
    const timeline = timelineOf(saved.cfg, date)
    if (timeline.scheduleIssue) return []
    const untilEnd = Math.max(0, timeline.endSec - timeline.nowSec)
    const kind = reminderKind(saved.cfg.notify, { untilEnd, pastEnd: timeline.nowSec - timeline.endSec })
    if (!kind) return []
    const day = dateKey(date)
    const endAtMs = date.setHours(0, 0, timeline.endSec, 0)
    return [{ day, kind, revision: saved.revision, cfg: saved.cfg, endAtMs, lead: saved.cfg.notify.lead,
      untilEnd, end: saved.cfg.end }]
  }

  const lastReminderCheck = React.useRef(new Map())
  const lastLedgerSync = React.useRef(0)
  reminderTick.current = function () {
    const at = clock.now()
    if (!ready || !access.remind) return
    const check = configRequest.current
    const ledger = ledgerRequest.current
    const candidates = ready ? reminderCandidates(snapshotRef.current, at) : []
    const version = mountVersion.current
    const live = () => mounted.current && version === mountVersion.current &&
      check === configRequest.current && ledger === ledgerRequest.current
    const storageStatus = healthy => { if (live()) ledgerHealthy[1](healthy) }
    const valid = candidates.filter(candidate => !localReminders.has(candidate.day + ':' + candidate.kind))
    const recent = lastReminderCheck.current
    for (const [key, previous] of recent) {
      if (at < previous.at || at - previous.at >= 15000) recent.delete(key)
    }
    if (!valid.length && pendingLedgerSync.size && at - lastLedgerSync.current >= 15000) {
      lastLedgerSync.current = at
      syncPendingLedger(dateKey(new Date(at)), storageStatus)
    }
    for (const candidate of valid) {
      const key = candidate.day + ':' + candidate.kind
      if (sameReminder(recent.get(key)?.candidate, candidate)) continue
      recent.set(key, { at, candidate })
      deliverReminder(candidate, async function () {
        if (!live()) return null
        const latest = await loadConfig(false)
        return live() ? reminderCandidates(latest, clock.now()).find(item => sameReminder(item, candidate)) : null
      }, function (latest) {
        if (!live()) return false
        const current = snapshotRef.current
        const checked = current.revision > latest.revision ? current
          : { state:'valid', authoritative:true, cfg:latest.cfg, revision:latest.revision }
        const actual = reminderCandidates(checked, clock.now()).find(item => sameReminder(item, latest))
        if (!actual) return false
        const text = actual.kind === 'preEnd' ? T('remPreEnd', { t: countdownTxt(actual.untilEnd, T) })
          : T('remAtEnd', { t: actual.end })
        setBanner({ kind: actual.kind, text })
        systemNotify(T('notifyTitle'), text, actual.kind)
        return true
      }, storageStatus).then(function () {
        if (live() && localReminders.has(key)) planClock(clock.now())
      })
    }
  }

  return { reminderCandidates }
}
