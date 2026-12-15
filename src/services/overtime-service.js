import { dateKey, validDateKey } from '../core/date.js'
import { isOvertimeEntry, overtimeIsValid } from '../core/overtime.js'
import { stopOutcome, assessActivity, eligibleOvertime, overtimeLimit, recordDuration } from '../core/overtime-history.js'
import { compute } from '../core/income.js'
import { OVERTIME_RECORD, historyState, readRequest, timeZone } from './history-db.js'

const OVERTIME_KEY = 'dsh-niuma-timer.overtime.v1'
export const OVERTIME_SIGNAL = OVERTIME_KEY + '.revision'

function recentOverlap(index, ranges, start, end, excluded) {
  return new Promise((resolve,reject) => {
    const scan = index.openCursor(ranges.upperBound(end,true),'prev')
    scan.onerror = () => reject(scan.error)
    scan.onsuccess = () => {
      const cursor = scan.result
      if (cursor && cursor.value.id === excluded) cursor.continue()
      else resolve(Boolean(cursor && cursor.value.endedAtMs > start))
    }
  })
}

export function createOvertimeService(store, nowAt, environment = globalThis) {
  const zone = () => timeZone(environment)
  function operationId() {
    if (typeof environment.crypto?.randomUUID === 'function') return environment.crypto.randomUUID()
    if (typeof environment.crypto?.getRandomValues !== 'function') return null
    return Array.from(environment.crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2,'0')).join('')
  }

  function readLegacy() {
    try { return JSON.parse(environment.localStorage?.getItem(OVERTIME_KEY) ?? 'null') }
    catch { return null }
  }

  async function activityRecord(meta, snapshot, state, now) {
    const old = await readRequest(meta.get(OVERTIME_RECORD))
    if (old?.schemaVersion === 2) {
      if (!Number.isSafeInteger(old.revision) || old.revision < 1 ||
          old.entry !== null && (!old.entry || !['active','needsConfirmation'].includes(old.entry.state) ||
          typeof old.entry.id !== 'string' || !validDateKey(old.entry.serviceDate) || !Number.isSafeInteger(old.entry.startedAtMs))) {
        throw Error('Unsupported overtime activity')
      }
      return old
    }
    if (old && (old.schemaVersion !== 1 || !Number.isSafeInteger(old.revision) || old.revision < 1)) {
      throw Error('Unsupported overtime activity')
    }
    if (!snapshot.authoritative || snapshot.state !== 'valid') return old ?? null
    const legacy = old ? old.entry : readLegacy()
    let entry = null
    if (isOvertimeEntry(legacy) && overtimeIsValid(legacy,snapshot.cfg,new Date(now),compute(snapshot.cfg,new Date(now)))) {
      const id = operationId()
      if (!id) throw Error('Secure overtime identifier unavailable')
      const startedAtMs = Date.parse(legacy.confirmedAt)
      entry = { id, operationId:id, serviceDate:legacy.date, startedAtMs, zoneId:zone(),
        state:'needsConfirmation', source:'legacy-active', generation:state.generation, recordHistory:false }
    }
    if (old || legacy) meta.put({ ...(old ? { record:old } : { legacy }), migratedAt:now }, 'backup-overtime-v1')
    const value = { schemaVersion:2, revision:(old?.revision ?? 0)+1, entry, lastOperationId:null }
    meta.put(value,OVERTIME_RECORD)
    return value
  }

  function changeOvertime(action, expected, clickedAt, options = {}) {
    return store.withHistory(async (snapshot, saveConfig, tx) => {
      const meta = tx.objectStore('meta')
      const now = nowAt()
      const state = await historyState(tx)
      const current = await activityRecord(meta,snapshot,state,now)
      if (!current || current.schemaVersion !== 2) return { status:'blocked', record:{ revision:0, entry:null } }
      const entry = current.entry
      const info = { generation:state.generation, expectedOutcome:stopOutcome(entry,snapshot.cfg,state) }
      function save(next, lastOperationId = null, outcome) {
        const record = { schemaVersion:2, revision:current.revision+1, entry:next, lastOperationId,
          ...(outcome ? { lastOutcome:outcome,lastEntryId:entry.id } : {}) }
        meta.put(record,OVERTIME_RECORD)
        return { status:'saved', record, ...info, expectedOutcome:stopOutcome(next,snapshot.cfg,state), ...(outcome ? { outcome } : {}) }
      }
      const unchanged = () => ({ status:'unchanged', record:current, ...info })
      const blocked = () => ({ status:'blocked', record:current })
      const invalid = () => ({ status:'invalid', record:current })
      const effective = entry ? assessActivity(entry,snapshot.cfg,now,options.clockDrift === true) : null
      if (action === 'recover') return entry && effective !== entry.state ? save({ ...entry, state:effective }) : unchanged()
      const requested = options.operationId
      if (requested && (!/^[\w-]{1,100}$/.test(requested))) return invalid()
      if (action==='stop') {
        const conflict = () => ({ status:'conflict', record:current, ...info })
        if (!requested || !options.id || requested === entry?.operationId) return invalid()
        if (current.lastOperationId===requested || !entry || options.id!==entry.id) {
          if (current.lastOperationId===requested && current.lastEntryId===options.id &&
              ['recorded','stoppedOnly'].includes(current.lastOutcome)) return { ...unchanged(),outcome:current.lastOutcome }
          return { ...conflict(),reason:'review' }
        }
        if (effective!==entry.state) {
          return { ...save({...entry,state:effective}),status:'conflict',activityChanged:true }
        }
        if (expected!==current.revision || options.generation!==info.generation ||
            options.expectedOutcome!==info.expectedOutcome) return conflict()
        if (!Number.isSafeInteger(options.endAtMs)) return invalid()
      }
      if (requested && (current.lastOperationId === requested || entry?.operationId === requested)) return unchanged()
      if (['stop','discard'].includes(action) && !entry) return unchanged()
      if (expected !== current.revision || options.id && options.id !== entry?.id) return { status:'conflict', record:current }

      const records = tx.objectStore('overtimeRecords')
      const startIndex = records.index('startedAtMs')
      if (action === 'discard') return save(null,requested)
      if (action === 'start') {
        if (!snapshot.authoritative || snapshot.state !== 'valid' || entry) return blocked()
        const target = eligibleOvertime(snapshot.cfg,now)
        if (!target || await recentOverlap(startIndex,environment.IDBKeyRange,now,Number.MAX_SAFE_INTEGER)) return blocked()
        const id = requested || operationId()
        if (!id) return blocked()
        return save({ id, operationId:id, serviceDate:target.serviceDate, startedAtMs:now, zoneId:zone(),
          state:'active', source:'manual', generation:state.generation, recordHistory:snapshot.cfg.historyEnabled && state.enabledSinceMs !== null })
      }
      if (action !== 'stop') return invalid()
      const end = options.endAtMs
      const duration = recordDuration(entry.startedAtMs,end,now)
      if (duration === null || end - entry.startedAtMs > overtimeLimit && !options.allowLong ||
          await recentOverlap(startIndex,environment.IDBKeyRange,entry.startedAtMs,end)) return invalid()
      if (info.expectedOutcome === 'recorded') {
        records.add({ schemaVersion:1, id:entry.id, serviceDate:entry.serviceDate, startedAtMs:entry.startedAtMs,
          endedAtMs:end, durationSeconds:duration, zoneId:entry.zoneId, source:entry.source, state:'confirmed',
          createdAtMs:now, updatedAtMs:now, revision:1, generation:state.generation })
      }
      return save(null,requested,info.expectedOutcome)
    })
  }

  function mutateRecord(action, input) {
    return store.withHistory(async (snapshot, save, tx) => {
      const state = await historyState(tx)
      const records = tx.objectStore('overtimeRecords')
      const old = await readRequest(records.get(input.id))
      if (!old || input.generation !== state.generation || old.revision !== input.expectedRevision) return { status:'conflict' }
      if (action === 'delete') {
        records.delete(input.id)
        return { status:'saved' }
      }
      const now = nowAt()
      const { startedAtMs, endedAtMs } = input
      const durationSeconds = recordDuration(startedAtMs,endedAtMs,now)
      if (durationSeconds === null || endedAtMs-startedAtMs > overtimeLimit && !input.allowLong) return { status:'invalid' }
      const activity = await readRequest(tx.objectStore('meta').get(OVERTIME_RECORD))
      const activeStart = activity?.entry?.startedAtMs
      if (Number.isFinite(activeStart) && endedAtMs > activeStart ||
          await recentOverlap(records.index('startedAtMs'),environment.IDBKeyRange,startedAtMs,endedAtMs,old.id)) {
        return { status:'invalid' }
      }
      const next = { ...old, startedAtMs, endedAtMs, durationSeconds, updatedAtMs:now, revision:old.revision+1 }
      records.put(next)
      return { status:'saved', next }
    })
  }

  return {
    changeOvertime, operationId,
    updateRecord: input => mutateRecord('update',input),
    deleteRecord: input => mutateRecord('delete',input),
  }
}
