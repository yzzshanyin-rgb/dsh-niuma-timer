import { dueReminders } from '../../core/roster.js'
import { getDayType } from '../../core/calendar.js'
import { dateKey } from '../../core/date.js'
import { reminderChannel, reminderKind, sameReminder } from '../../core/reminder.js'
import { timelineOf } from '../../core/schedule.js'
import { countdownTxt } from '../format.js'

export function useReminders({ React, services, mounted, mountVersion, configRequest, ledgerRequest, ready, access,
    ledgerHealthy, snapshotRef, setBanner, systemNotify, T, reminderTick, boundary, channels }) {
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

  const attempts = React.useRef(new Map())
  const sequence = React.useRef(0)
  React.useEffect(()=>()=>{ sequence.current++ },[])
  reminderTick.current = function () {
    const at = clock.now()
    if (!ready || !access.remind) return
    const check = configRequest.current, ledger = ledgerRequest.current, id = sequence.current
    const live = () => mounted.current && check===configRequest.current && ledger===ledgerRequest.current && id===sequence.current
    const storageStatus = healthy => { if (live()) ledgerHealthy[1](healthy) }
    if (pendingLedgerSync.size) syncPendingLedger(dateKey(new Date(at)),storageStatus)
    for (const candidate of reminderCandidates(snapshotRef.current,at)) {
      const key = reminderChannel(candidate.day,candidate.kind,localReminders,channels())
      if (!key) continue
      const last = attempts.current.get(key)
      if (last && last.check===check && last.ledger===ledger && at>=last.at && at-last.at<15000 &&
          sameReminder(candidate,last.candidate)) continue
      for (const [name,item] of attempts.current) if (at<item.at || at-item.at>=15000) attempts.current.delete(name)
      attempts.current.set(key,{ check,ledger,at,candidate })
      const actual = saved => reminderCandidates(saved,clock.now()).find(item=>sameReminder(item,candidate))
      const message = item => item.kind==='preEnd' ? T('remPreEnd',{t:countdownTxt(item.untilEnd,T)}) : T('remAtEnd',{t:item.end})
      let current
      deliverReminder(candidate, async () => {
        if (!live()) return null
        const saved = await loadConfig(false)
        return live() ? actual(saved) : null
      }, latest => {
        const target=current || latest
        setBanner({ kind:target.kind, text:message(target) })
        return true
      },storageStatus,{
        live,visible:()=>!document.hidden,granted:()=>channels().granted,
        validate(latest) {
          current=actual(snapshotRef.current.revision > latest.revision ? snapshotRef.current :
            {state:'valid',authoritative:true,cfg:latest.cfg,revision:latest.revision})
          return Boolean(current)
        },
        notify:()=>systemNotify(T('notifyTitle'),message(current),current.kind)
      }).then(result=>{
        if (result==='busy') attempts.current.delete(key)
        if (live()) planClock(clock.now())
        else if (mounted.current && id===sequence.current && result!=='busy') reminderTick.current()
      })
    }
  }
}
