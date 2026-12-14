import { planDraft } from '../core/history.js'
import { historyState, readRequest, sameDraft } from './history-db.js'

// The public projection contains no pay. The write set lives only inside this transaction.
export async function historyImpact(tx,current,cfg,now,zoneId) {
  const state = await historyState(tx)
  const impact = { configRevision:current.revision,generation:state.generation,zoneId,items:[] }
  const changes = []
  if (current.cfg.historyEnabled && state.enabledSinceMs !== null && cfg.schedule) {
    const pending = await readRequest(tx.objectStore('dailyRecords').index('pendingAtMs').getAll())
    for (const row of pending) {
      if (row.state!=='draft' || row.generation!==state.generation || state.suppressed.includes(row.date)) continue
      if (row.pendingAtMs<=now) return {expired:true}
      const next = planDraft(cfg,current.revision+1,state,row.date,row.createdAtMs,zoneId)
      if (!next) return {issue:'scheduleUnavailable'}
      if (sameDraft(row,next)) continue
      const impactKind = row.zoneId!==zoneId ? 'zoneChanged' : next.pendingAtMs<row.createdAtMs ? 'late' :
        next.pendingAtMs<=now ? 'ended' : 'future'
      const item = { date:row.date,rowRevision:row.revision,createdAtMs:row.createdAtMs,
        oldSeconds:row.plannedSeconds,newSeconds:next.plannedSeconds,oldEnd:row.pendingAtMs,newEnd:next.pendingAtMs,
        impactKind,allowedChoices:impactKind==='future'?[]:impactKind==='ended'?['replanned','manualKeep']:['manualKeep'] }
      impact.items.push(item)
      changes.push({row,next,item})
    }
  }
  const needsDecision=impact.items.some(item=>item.allowedChoices.length)
  function apply(choices) {
    const store=tx.objectStore('dailyRecords')
    for(const {row,next,item} of changes) {
      const revision=row.revision+1
      if (item.impactKind==='future') { store.put({...next,revision}); continue }
      const reason=choices[item.date]
      const keep=reason==='manualKeep'
      const {pendingAtMs,...data}=keep ? row : next
      store.put({...data,revision,state:'finalized',finalizationReason:reason,decidedAtMs:now,
        finalizedAtMs:keep?now:pendingAtMs,...(keep?{plannedEndAtMs:pendingAtMs}:{})})
    }
  }
  return { impact,needsDecision,apply }
}
