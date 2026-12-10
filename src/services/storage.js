import { blankConfig, isObject } from '../core/config.js'
import { mergeConfigPatch, patchConflicts, persistedConfig, rosterSnapshot, sameConfig } from './roster-config-store.js'
import { database } from './database.js'

var STORE_KEY = 'dsh-niuma-timer.v1'
var OVERTIME_RECORD = 'overtime-active'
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
  var configDB = database(DATA_DB, function (db) {
    db.createObjectStore('config')
    db.createObjectStore('meta')
  }, environment)

  function openConfigTransaction(db, mode, operate, includeOvertime) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(['config', 'meta'], mode)
      var store = tx.objectStore('config')
      var meta = tx.objectStore('meta')
      var record = store.get('current')
      var migration = meta.get('migration')
      var overtimeRequest = includeOvertime ? meta.get(OVERTIME_RECORD) : null
      var result
      var failure
      tx.oncomplete = function () { resolve(result) }
      tx.onabort = function () { reject(failure || tx.error || new Error('Configuration transaction aborted')) }
      var lastRead = overtimeRequest || migration
      lastRead.onsuccess = function () {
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
          result = includeOvertime ? operate(current, overtimeRequest.result, function (activity) {
            meta.put(activity, OVERTIME_RECORD)
          }) : operate(current, save)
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
    return openConfigTransaction(db, 'readwrite', function (current, save) {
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
      if (recovery === 'reset') { return { status: 'saved', current: save(blankConfig(), 'reset') } }
      const at = new Date(now())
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
      return { status: 'saved', current: save(next, 'migrated') }
    })
  }

  async function withOvertime(operate) {
    const db = await configDB.open()
    return openConfigTransaction(db, 'readwrite', operate, true)
  }

  return { readLegacyConfig, loadConfig, commitPatch, withOvertime, close: configDB.close }
}
