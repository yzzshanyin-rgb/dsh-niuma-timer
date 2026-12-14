import { finalizeDraft, observedDrafts } from '../core/history.js'

export const HISTORY_KEY = 'history-state'
export const OVERTIME_RECORD = 'overtime-active'
export const HISTORY_SIGNAL = 'dsh-niuma-timer.history.revision'

export function createHistoryStores(db, previousVersion) {
  if (previousVersion < 1) {
    db.createObjectStore('config')
    db.createObjectStore('meta')
  }
  if (previousVersion < 2) {
    db.createObjectStore('dailyRecords', { keyPath:'date' }).createIndex('pendingAtMs','pendingAtMs')
    const overtime = db.createObjectStore('overtimeRecords', { keyPath:'id' })
    overtime.createIndex('serviceDate', ['serviceDate','startedAtMs','id'])
    overtime.createIndex('startedAtMs','startedAtMs')
  }
}

export function readRequest(request) {
  return new Promise((resolve,reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function historyState(tx) {
  const saved = await readRequest(tx.objectStore('meta').get(HISTORY_KEY))
  return saved ?? { generation:0, enabledSinceMs:null, suppressed:[] }
}

export async function settleDrafts(tx, now, ranges, clearPending = false) {
  const store = tx.objectStore('dailyRecords')
  const pending = store.index('pendingAtMs')
  const due = await readRequest(pending.getAll(ranges.upperBound(now)))
  for (const draft of due) store.put(finalizeDraft(draft, now))
  if (clearPending) {
    const remaining = await readRequest(pending.getAllKeys())
    for (const key of remaining) store.delete(key)
    return due.length + remaining.length
  }
  return due.length
}

export function sameDraft(a,b) {
  return a.dayType === b.dayType && a.zoneId === b.zoneId && a.pendingAtMs === b.pendingAtMs &&
    a.plannedSeconds === b.plannedSeconds && a.estimatedIncomeMinor === b.estimatedIncomeMinor &&
    JSON.stringify(a.intervals) === JSON.stringify(b.intervals)
}

export async function reconcileDrafts(tx, snapshot, state, now, zone, ranges) {
  let changed = await settleDrafts(tx, now, ranges)
  const store = tx.objectStore('dailyRecords')
  for (const next of observedDrafts(snapshot,state,now,zone)) {
    const old = await readRequest(store.get(next.date))
    if (old && (old.state !== 'draft' || old.generation !== state.generation || old.zoneId !== zone || sameDraft(old,next))) continue
    store.put(old ? { ...next, createdAtMs:old.createdAtMs, revision:old.revision + 1 } : next)
    changed++
  }
  const earliest = await readRequest(store.index('pendingAtMs').openKeyCursor())
  return { status:'saved', changed:changed > 0, nextAtMs:earliest?.key ?? null, generation:state.generation }
}

export function timeZone(environment) {
  return (environment.Intl ?? Intl).DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}
