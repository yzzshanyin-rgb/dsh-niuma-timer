import { addDays, dateKey, validDateKey } from '../core/date.js'
import { timelineAt } from '../core/roster.js'
import { HISTORY_KEY, OVERTIME_RECORD, historyState, readRequest, reconcileDrafts, settleDrafts, timeZone } from './history-db.js'

// Keep only per-day totals and the last composite key, in the original readonly transaction.
async function monthlyOvertime(index,ranges,start,end,signal) {
  const totals=new Map()
  const upper=[end,Number.MAX_SAFE_INTEGER,[]]
  let lower=[start]
  while (!signal?.aborted) {
    const batch=await readRequest(index.getAll(ranges.bound(lower,upper,lower.length===3),256))
    for (const record of batch) {
      if (record.state && record.state!=='confirmed') continue
      const item=totals.get(record.serviceDate) || {durationSeconds:0,count:0}
      item.durationSeconds+=record.durationSeconds
      item.count++
      totals.set(record.serviceDate,item)
    }
    if (batch.length<256) return totals
    const last=batch.at(-1)
    lower=[last.serviceDate,last.startedAtMs,last.id]
  }
  return null
}

export function createHistoryService(store, nowAt, environment = globalThis) {
  const ranges = () => environment.IDBKeyRange
  const zone = () => timeZone(environment)

  function status() {
    return store.withHistory(async (current, save, tx) => ({
      enabled: current.cfg.historyEnabled, configRevision:current.revision,
      generation:(await historyState(tx)).generation,
    }), 'readonly')
  }

  function reconcile(expectedGeneration) {
    return store.withHistory(async (current, save, tx) => {
      const state = await historyState(tx)
      if (expectedGeneration !== undefined && expectedGeneration !== state.generation) return { status:'conflict' }
      if (!current.cfg.historyEnabled && state.enabledSinceMs === null) return {
        status:'saved', changed:false, nextAtMs:null, generation:state.generation,
      }
      return reconcileDrafts(tx,current,state,nowAt(),zone(),ranges())
    })
  }

  function setEnabled(enabled, expectedRevision, expectedGeneration) {
    if (typeof enabled !== 'boolean') return Promise.resolve({ status:'invalid' })
    return store.withHistory(async (current, save, tx) => {
      const prior = await historyState(tx)
      if (expectedRevision !== current.revision || expectedGeneration !== prior.generation) return { status:'conflict' }
      if (!current.authoritative || !['empty','valid'].includes(current.state)) return { status:'blocked' }
      if (current.cfg.historyEnabled === enabled) return { status:'saved', current, generation:prior.generation }
      const now = nowAt()
      await settleDrafts(tx,now,ranges(),!enabled)
      const state = { generation:prior.generation+1, enabledSinceMs:enabled ? now : null, suppressed:prior.suppressed }
      tx.objectStore('meta').put(state,HISTORY_KEY)
      const saved = save({ ...current.cfg, historyEnabled:enabled }, 'migrated')
      const outcome = enabled ? await reconcileDrafts(tx,saved,state,now,zone(),ranges()) : { nextAtMs:null }
      return { status:'saved', current:saved, generation:state.generation, nextAtMs:outcome.nextAtMs }
    })
  }

  async function listMonth(month,signal) {
    if (!validDateKey(month + '-01')) return { status:'invalid' }
    return store.withHistory(async (current, save, tx, access) => {
      const [year, monthNumber] = month.split('-').map(Number)
      const date = new Date(0)
      date.setUTCFullYear(year,monthNumber,0)
      const count = date.getUTCDate()
      const start = month + '-01'
      const end = month + '-' + count
      const [daily, totalMap, state] = await Promise.all([
        readRequest(tx.objectStore('dailyRecords').getAll(ranges().bound(start,end),31)),
        monthlyOvertime(tx.objectStore('overtimeRecords').index('serviceDate'),ranges(),start,end,signal),
        historyState(tx),
      ])
      const dayMap = new Map(daily.filter(row => row.state !== 'deleted').map(row => [row.date,row]))
      if (!totalMap || signal?.aborted) return {status:'cancelled'}
      return { status:'saved', month, moneyAllowed:access.money, generation:state.generation, enabled:current.cfg.historyEnabled, configRevision:current.revision,
        rows:Array.from({ length:count }, (_,i) => {
          const date = addDays(start,i)
          const daily = dayMap.get(date)
          const summary = totalMap.get(date)
          return { date, dayType:daily?.dayType, state:daily?.state, plannedSeconds:daily?.plannedSeconds,finalizationReason:daily?.finalizationReason,
            ...(!access.money || !Number.isSafeInteger(daily?.estimatedIncomeMinor) ? {} : { estimatedIncomeMinor:daily.estimatedIncomeMinor }),
            overtimeSeconds:summary?.durationSeconds, overtimeCount:summary?.count }
        }) }
    }, 'readonly')
  }

  async function getDay(date, cursor) {
    if (!validDateKey(date) || cursor && (!Number.isSafeInteger(cursor.startedAtMs) || typeof cursor.id !== 'string')) {
      return { status:'invalid' }
    }
    return store.withHistory(async (current, save, tx, access) => {
      const lower = cursor ? [date,cursor.startedAtMs,cursor.id] : [date]
      const upper = [date,Number.MAX_SAFE_INTEGER,[]]
      const [daily, overtime, state] = await Promise.all([
        readRequest(tx.objectStore('dailyRecords').get(date)),
        readRequest(tx.objectStore('overtimeRecords').index('serviceDate').getAll(ranges().bound(lower,upper,Boolean(cursor)),51)),
        historyState(tx),
      ])
      const rows = overtime.slice(0,50)
      const next = overtime.length > 50 ? { startedAtMs:rows.at(-1).startedAtMs, id:rows.at(-1).id } : null
      const record = daily?.state === 'deleted' ? null : daily ?? null
      if (record && !access.money) delete record.estimatedIncomeMinor
      return { status:'saved', daily:record, moneyAllowed:access.money,configRevision:current.revision, overtime:rows, next, generation:state.generation }
    }, 'readonly')
  }

  function deleteDay(date, expectedRevision, generation) {
    if (!validDateKey(date)) return Promise.resolve({ status:'invalid' })
    return store.withHistory(async (current, save, tx) => {
      const state = await historyState(tx)
      const days = tx.objectStore('dailyRecords')
      const old = await readRequest(days.get(date))
      if (generation !== state.generation || !old || old.state === 'deleted' || old.revision !== expectedRevision) return { status:'conflict' }
      days.put({ date, state:'deleted', generation, revision:old.revision+1 })
      return { status:'saved' }
    })
  }

  function clear(expectedGeneration) {
    return store.withHistory(async (current, save, tx) => {
      const state = await historyState(tx)
      if (state.generation !== expectedGeneration) return { status:'conflict' }
      const meta = tx.objectStore('meta')
      const activity = await readRequest(meta.get(OVERTIME_RECORD))
      if (activity?.schemaVersion === 2 && (activity.entry || activity.lastOperationId)) {
        const { lastOperationId, lastOutcome, lastEntryId, ...rest } = activity
        meta.put({ ...rest, lastOperationId:null, entry:activity.entry ? { ...activity.entry, recordHistory:false } : null,
          revision:activity.revision+1 }, OVERTIME_RECORD)
      }
      tx.objectStore('dailyRecords').clear()
      tx.objectStore('overtimeRecords').clear()
      const now = nowAt()
      const date = new Date(now)
      const suppressed = new Set([dateKey(date)])
      if (current.cfg.schedule) suppressed.add(timelineAt(current.cfg.schedule,date).serviceDate)
      meta.put({ generation:state.generation+1, enabledSinceMs:current.cfg.historyEnabled ? now : null,
        suppressed:[...suppressed] }, HISTORY_KEY)
      return { status:'saved', generation:state.generation+1 }
    })
  }

  return { status, reconcile, setEnabled, listMonth, getDay, deleteDay, clear }
}
