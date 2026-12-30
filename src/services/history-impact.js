import { planDraft } from '../core/history.js'
import { monthPlan } from '../core/roster.js'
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
      // Compare both configurations in the same zone. Travel alone is not a plan edit.
      const zeroWorkMonth = row.dayType === 'work' && !monthPlan(cfg.schedule, row.date).total
      const next = zeroWorkMonth ? null : planDraft(cfg,current.revision+1,state,row.date,row.createdAtMs,zoneId)
      if (row.zoneId!==zoneId && current.cfg.schedule) {
        const before=planDraft(current.cfg,current.revision,state,row.date,row.createdAtMs,zoneId)
        if (before && next && sameDraft(before,next)) continue
        if (!before && !next && current.cfg.salary===cfg.salary) {
          const monthRules=({dateOverrides,...rules})=>({...rules,dateOverrides:Object.entries(dateOverrides)
            .filter(([key])=>key.slice(0,7)===row.date.slice(0,7)).sort()})
          if (JSON.stringify(monthRules(current.cfg.schedule))===JSON.stringify(monthRules(cfg.schedule))) continue
        }
      }
      if (next && sameDraft(row,next)) continue
      const impactKind = !next ? 'unavailable' : row.zoneId!==zoneId ? 'zoneChanged' : next.pendingAtMs<row.createdAtMs ? 'late' :
        next.pendingAtMs<=now ? 'ended' : 'future'
      const item = { date:row.date,rowRevision:row.revision,createdAtMs:row.createdAtMs,
        oldSeconds:row.plannedSeconds,newSeconds:next?.plannedSeconds??null,oldEnd:row.pendingAtMs,newEnd:next?.pendingAtMs??null,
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
