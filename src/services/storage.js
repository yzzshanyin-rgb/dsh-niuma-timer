import { historyImpact } from './history-impact.js'
import { accessPolicy } from '../core/access.js'
import { blankConfig, isObject } from '../core/config.js'
import { mergeConfigPatch, patchConflicts, persistedConfig, rosterSnapshot, sameConfig } from './roster-config-store.js'
import { database } from './database.js'
import { HISTORY_KEY, createHistoryStores, historyState, reconcileDrafts, settleDrafts, timeZone } from './history-db.js'

var STORE_KEY = 'dsh-niuma-timer.v1'
var DATA_DB = 'dsh-niuma-timer.data'
export var DATA_SIGNAL = DATA_DB + '.revision'

export function createConfigStore(now, environment = globalThis) {
  function readLegacyConfig() {
    var raw
    try { raw = environment.localStorage.getItem(STORE_KEY) }
    catch (e) { return { cfg: blankConfig(), state: 'unavailable', revision: 0 } }
    return parseLegacyConfig(raw)
  }

  function parseLegacyConfig(raw) {
    if (raw === null) { return { cfg: blankConfig(), state: 'empty', revision: 0, raw: null } }
    try {
      var saved = JSON.parse(raw)
      if (saved?.schemaVersion !== undefined && ![1,2,3].includes(saved.schemaVersion)) {
        return { cfg:blankConfig(), state:'unsupported', revision:0, raw }
      }
      if (isObject(saved)) { return rosterSnapshot(saved, 0, raw, new Date(now())) }
    } catch (e) { /* Preserve the original value for recovery. */ }
    return { cfg: blankConfig(), state: 'corrupt', revision: 0, raw: raw }
  }
  var configDB = database(DATA_DB, createHistoryStores, environment, 2)

  // Keep the fault source private and only while repair/export can still use it.
  let fault, sequence = 0
  function snapshotOf(current) {
    const { raw, ...snapshot } = current
    if (!['corrupt','invalid','unsupported'].includes(current.state) || raw == null) {
      fault = null
      return snapshot
    }
    if (!fault || fault.raw !== raw || fault.revision !== current.revision) {
      fault = { raw, revision:current.revision, id:++sequence }
    }
    return { ...snapshot, sourceId:fault.id }
  }
  const blocked = reason => ({ status:'blocked',reason })
  const listeners = new Set()
  function invalidate(reason) {
    for (const listener of listeners) listener({ name:DATA_DB, reason, generation:configDB.generation() })
  }
  configDB.subscribe(event => { fault = null; invalidate(event.reason) })

  function openConfigTransaction(db, mode, operate, history = false) {
    return new Promise(function (resolve, reject) {
      const stores = history ? ['config','meta','dailyRecords','overtimeRecords'] : ['config','meta']
      const tx = db.transaction(stores, mode)
      const store = tx.objectStore('config')
      const meta = tx.objectStore('meta')
      const record = store.get('current')
      const migration = meta.get('migration')
      var result
      var failure
      tx.oncomplete = function () { resolve(result) }
      tx.onabort = function () { reject(failure || tx.error || new Error('Configuration transaction aborted')) }
      migration.onsuccess = function () {
        try {
          var value = record.result
          var previous = migration.result
          var current
          if (value !== undefined) {
            if (Number.isSafeInteger(value?.schemaVersion) && ![2, 3].includes(value.schemaVersion)) {
              current = { cfg: blankConfig(), state: 'unsupported', revision: 0, raw: JSON.stringify(value), authoritative: true }
            } else if (!isObject(value) || ![2, 3].includes(value.schemaVersion) || !Number.isSafeInteger(value.revision) ||
                value.revision < 1 || !isObject(value.payload)) {
              current = { cfg: blankConfig(), state: 'corrupt', revision: 0, raw: JSON.stringify(value), authoritative: true }
            } else {
              current = rosterSnapshot(value.payload, value.revision, undefined, new Date(now()))
              if (!['valid','empty'].includes(current.state)) current.raw = JSON.stringify(value)
              if (current.state !== 'unsupported' && previous !== undefined &&
                  (previous?.state !== 'migrated' || !Number.isSafeInteger(previous.revision) ||
                   previous.revision < 1 || previous.revision > value.revision ||
                   (value.schemaVersion === 3 && previous.revision !== value.revision))) {
                current = { cfg:blankConfig(), revision:value.revision, state:'corrupt', raw:JSON.stringify({ value,previous }) }
              }
              if (value.schemaVersion === 2 && ['valid', 'empty'].includes(current.state)) current.needsUpgrade = true
              current.authoritative = true
            }
          } else if (previous !== undefined && (!Number.isSafeInteger(previous?.revision) || previous.revision < 1 ||
              !['reset','needs-repair'].includes(previous.state) ||
              previous.state === 'needs-repair' && typeof previous.raw !== 'string')) {
            current = { cfg:blankConfig(), state:'corrupt', revision:0, raw:JSON.stringify(previous), authoritative:true }
          } else if (previous && previous.state === 'reset') {
            current = { cfg: blankConfig(), state: 'empty', revision: previous.revision, authoritative: true }
          } else if (previous && previous.state === 'needs-repair') {
            current = parseLegacyConfig(previous.raw)
            if (['valid','empty'].includes(current.state)) current.state = 'corrupt'
            current.revision = previous.revision
            current.authoritative = true
          } else {
            current = readLegacyConfig()
          }
          function save(cfg, state) {
            var revision = Math.max(current.revision, Number.isSafeInteger(previous?.revision) ? previous.revision : 0) + 1
            var marker = { state: state, sourceVersion: value?.schemaVersion || 1, revision: revision }
            if (value?.schemaVersion === 2) {
              meta.put({ record: value, previous: previous ?? null, migratedAt: now() }, 'backup-schema-2')
            }
            if (state === 'needs-repair') {
              // Preserve the original value for export and repair without treating it as valid config.
              marker.raw = current.raw
              meta.put(marker, 'migration')
              return snapshotOf({ ...current, revision, authoritative:true })
            }
            if (state === 'reset') { store.delete('current') }
            else { store.put({ schemaVersion: 3, revision: revision, updatedAt: now(), payload: persistedConfig(cfg) }, 'current') }
            meta.put(marker, 'migration')
            return snapshotOf({ ...rosterSnapshot(persistedConfig(cfg), revision, undefined, new Date(now())), authoritative:true })
          }
          const valueOrPromise = operate(snapshotOf(current), save, tx, current.raw)
          if (valueOrPromise instanceof Promise) {
            valueOrPromise.then(value => { result = value }, error => {
              failure = error
              try { tx.abort() } catch { /* A failed IndexedDB request may already have aborted. */ }
            })
          } else result = valueOrPromise
        } catch (error) { failure = error; tx.abort() }
      }
    })
  }

  async function loadConfig(migrate) {
    try { return await readConfig(migrate) }
    catch (error) {
      invalidate(configDB.state() === 'unsupported' ? 'unsupported' : 'unavailable')
      throw error
    }
  }

  async function exportOriginal(base) {
    const db = await configDB.open()
    return openConfigTransaction(db,'readonly',(current,save,tx,raw) =>
      current.sourceId && current.sourceId === base.sourceId && current.revision === base.revision
        ? { status:'saved',raw } : { status:'conflict' })
  }

  async function readConfig(migrate) {
    var db = await configDB.open()
    return openConfigTransaction(db, migrate ? 'readwrite' : 'readonly', function (current, save) {
      if (!migrate || ['unavailable','unsupported'].includes(current.state)) { return current }
      if (current.needsUpgrade) return save(current.cfg, 'migrated')
      if (current.authoritative) return current
      var state = current.state === 'invalid' || current.state === 'corrupt' ? 'needs-repair' : 'migrated'
      return save(current.cfg, state)
    })
  }

  const previewConfigChange = (patch,revision,base,recovery) => changeConfig(patch,revision,base,recovery,null,true)

  async function commitPatch(patch,baseRev,baseValues,recovery,decision) {
    const result=await changeConfig(patch,baseRev,baseValues,recovery,decision,false)
    if (result.status!=='expired') return result
    // Due rows must finish against their original plan, independently of the proposed patch.
    const settled=await withHistory(async (current,save,tx)=>{
      await settleDrafts(tx,now(),environment.IDBKeyRange)
      return {status:'impactChanged'}
    })
    if (decision || settled.status==='blocked') return settled
    return changeConfig(patch,baseRev,baseValues,recovery,null,false)
  }

  async function changeConfig(patch, baseRev, baseValues, recovery, decision, preview) {
    let db
    try { db = await configDB.open() } catch { return blocked(configDB.state()) }
    return openConfigTransaction(db, preview?'readonly':'readwrite', async function (current, save, tx) {
      const access = accessPolicy(current,configDB.state())
      if (!access.business && !(access.repair && ['reset','repair'].includes(recovery))) {
        return { ...blocked(access.reason),current }
      }
      const conflicts = patchConflicts(current.cfg, baseValues.cfg, patch)
      if ((current.sourceId || baseValues.sourceId) && current.sourceId !== baseValues.sourceId) conflicts.push('config')
      if (recovery && current.revision !== baseRev && !conflicts.includes('config')) { conflicts.push('config') }
      if (conflicts.length) { return { status: 'conflict', current: current, fields: conflicts } }
      if (Object.prototype.hasOwnProperty.call(patch, 'historyEnabled')) return { status:'blocked', current }
      const at = new Date(now())
      if (recovery === 'reset') {
        if (preview) return {status:'blocked'}
        const state = await historyState(tx)
        const settled = await settleDrafts(tx, at.getTime(), environment.IDBKeyRange, true)
        if (current.cfg.historyEnabled || state.enabledSinceMs !== null || settled) {
          tx.objectStore('meta').put({ ...state, generation:state.generation+1, enabledSinceMs:null }, HISTORY_KEY)
        }
        return { status:'saved', current:save(blankConfig(), 'reset') }
      }
      const merged = mergeConfigPatch(current.cfg, patch, at)
      if (merged.issue) return { status: 'invalid', current, issue: merged.issue, field: merged.field, conflict: merged.conflict }
      const next = merged.cfg
      const checked = rosterSnapshot(persistedConfig(next), 1, undefined, at)
      if (checked.state === 'invalid' || checked.state === 'unsupported') {
        return { status: 'invalid', current: current }
      }
      if (current.authoritative && !current.needsUpgrade && sameConfig(next, current.cfg) && !recovery) {
        return { status: preview?'unchanged':'saved', current }
      }
      const mark = at.getTime()
      const affectsPlan = ['salary','schedule','overrides','start','end','breakStart','breakMin','onboard']
        .some(key=>Object.hasOwn(patch,key))
      if (affectsPlan || preview || decision) {
        const change=await historyImpact(tx,current,next,mark,timeZone(environment))
        if (change.expired) return {status:'expired'}
        if (change.issue) return {status:'invalid',issue:change.issue,current}
        const { impact,needsDecision } = change
        if (preview) return {status:needsDecision?'needsDecision':'ready',impact}
        if (decision && JSON.stringify(impact)!==JSON.stringify(decision.impact)) return {status:'impactChanged'}
        if (needsDecision && impact.items.some(item=>item.allowedChoices.length &&
          !item.allowedChoices.includes(decision?.choices?.[item.date]))) return {status:'needsDecision',impact}
        change.apply(decision?.choices)
      }
      const saved = save(next, 'migrated')
      if (affectsPlan && saved.cfg.historyEnabled) {
        await reconcileDrafts(tx, saved, await historyState(tx), mark, timeZone(environment), environment.IDBKeyRange)
      }
      return { status:'saved', current:saved }
    }, true)
  }

  async function withHistory(operate, mode = 'readwrite') {
    let db
    try { db = await configDB.open() } catch { return blocked(configDB.state()) }
    const result = await openConfigTransaction(db,mode,(current,save,tx) => {
      const access = accessPolicy(current,configDB.state())
      return access.business ? operate(current, save, tx, access) : blocked(access.reason)
    },true)
    if (result?.status === 'blocked' && result.reason) invalidate(result.reason)
    return result
  }

  return { readLegacyConfig:()=>snapshotOf(readLegacyConfig()), loadConfig, previewConfigChange, commitPatch, withHistory, exportOriginal, mainIO:configDB.state,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    close() { fault=null; configDB.close() } }
}
