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
      if (isObject(saved)) { return rosterSnapshot(saved, 0, raw, new Date(now())) }
    } catch (e) { /* Preserve the original value for recovery. */ }
    return { cfg: blankConfig(), state: 'corrupt', revision: 0, raw: raw }
  }
  var configDB = database(DATA_DB, createHistoryStores, environment, 2)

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
              current = rosterSnapshot(value.payload, value.revision, JSON.stringify(value.payload), new Date(now()))
              if (value.schemaVersion === 2 && ['valid', 'empty'].includes(current.state)) current.needsUpgrade = true
              current.authoritative = true
            }
          } else if (previous && previous.state === 'reset') {
            current = { cfg: blankConfig(), state: 'empty', revision: previous.revision, authoritative: true }
          } else if (previous && previous.state === 'needs-repair') {
            current = parseLegacyConfig(previous.raw)
            current.revision = previous.revision
            current.authoritative = true
          } else {
            current = readLegacyConfig()
          }
          function save(cfg, state) {
            var revision = current.revision + 1
            var marker = { state: state, sourceVersion: value?.schemaVersion || 1, revision: revision }
            if (value?.schemaVersion === 2) {
              meta.put({ record: value, previous: previous ?? null, migratedAt: now() }, 'backup-schema-2')
            }
            if (state === 'needs-repair') {
              // Preserve the original value for export and repair without treating it as valid config.
              marker.raw = current.raw
              meta.put(marker, 'migration')
              return Object.assign({}, current, { revision: revision, authoritative: true })
            }
            if (state === 'reset') { store.delete('current') }
            else { store.put({ schemaVersion: 3, revision: revision, updatedAt: now(), payload: persistedConfig(cfg) }, 'current') }
            meta.put(marker, 'migration')
            return Object.assign(rosterSnapshot(persistedConfig(cfg), revision,
              state === 'reset' ? null : JSON.stringify(persistedConfig(cfg)), new Date(now())), { authoritative: true })
          }
          const valueOrPromise = operate(current, save, tx)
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
    var db = await configDB.open()
    return openConfigTransaction(db, migrate ? 'readwrite' : 'readonly', function (current, save) {
      if (!migrate || current.state === 'unavailable') { return current }
      if (current.needsUpgrade) return save(current.cfg, 'migrated')
      if (current.authoritative) return current
      var state = current.state === 'invalid' || current.state === 'corrupt' ? 'needs-repair' : 'migrated'
      return save(current.cfg, state)
    })
  }

  async function commitPatch(patch, baseRev, baseValues, recovery) {
    var db = await configDB.open()
    return openConfigTransaction(db, 'readwrite', async function (current, save, tx) {
      if (current.state === 'unsupported') { return { status: 'blocked', current: current } }
      var changedSource = current.state === 'corrupt' || baseValues.state === 'corrupt' ||
        current.revision === 0 && baseRev === 0
      var conflicts = patchConflicts(current.cfg, baseValues.cfg, patch)
      if (changedSource && current.raw !== baseValues.raw && (recovery || current.state === 'corrupt' || baseValues.state === 'invalid')) {
        conflicts.push('config')
      }
      if (recovery && current.revision !== baseRev && !conflicts.includes('config')) { conflicts.push('config') }
      if (conflicts.length) { return { status: 'conflict', current: current, fields: conflicts } }
      if (current.state === 'unavailable' || current.state === 'corrupt' && !recovery ||
          current.state === 'invalid' && !recovery) { return { status: 'blocked', current: current } }
      if (Object.prototype.hasOwnProperty.call(patch, 'historyEnabled')) return { status:'blocked', current }
      const at = new Date(now())
      if (recovery === 'reset') {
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
        return { status: 'saved', current }
      }
      const mark = at.getTime()
      if (current.cfg.historyEnabled) await settleDrafts(tx, mark, environment.IDBKeyRange)
      const saved = save(next, 'migrated')
      if (saved.cfg.historyEnabled) {
        await reconcileDrafts(tx, saved, await historyState(tx), mark, timeZone(environment), environment.IDBKeyRange)
      }
      return { status:'saved', current:saved }
    }, true)
  }

  async function withHistory(operate, mode = 'readwrite') {
    const db = await configDB.open()
    return openConfigTransaction(db, mode, operate, true)
  }

  return { readLegacyConfig, loadConfig, commitPatch, withHistory, close:configDB.close }
}
