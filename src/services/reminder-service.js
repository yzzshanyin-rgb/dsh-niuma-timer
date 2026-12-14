import { reminderCutoff, sameReminder } from '../core/reminder.js'
import { database } from './database.js'

export function createReminderService(nowAt, environment = globalThis) {
  // The old daily record is still read when upgrading a running profile.
  var FIRE_KEY = 'dsh-niuma-timer.fired.v1'
  var FIRE_STORE = 'fired'
  var reminderDatabase = database('dsh-niuma-timer.reminders', function (db) {
    db.createObjectStore(FIRE_STORE)
  }, environment)
  var openReminderDB = reminderDatabase.open
  var ongoingReminders = new Set()
  var localReminders = new Set()
  var pendingLedgerSync = new Set()
  var ledgerSyncInProgress = false
  var reminderSequence = 0
  var lastReminderPruneDay
  function pruneReminderMemory(day) {
    if (day === lastReminderPruneDay) { return }
    lastReminderPruneDay = day
    var cutoff = reminderCutoff(day)
    var ledgers = [localReminders, pendingLedgerSync]
    ledgers.forEach(function (ledger) {
      ledger.forEach(function (key) {
        if (key < cutoff) { ledger.delete(key) }
      })
    })
  }

  function readLegacyFired(day) {
    try {
      var record = JSON.parse(environment.localStorage.getItem(FIRE_KEY))
      if (record && record.day === day) { return record }
    } catch (e) { /* Ignore damaged or unavailable legacy data. */ }
    return {}
  }

  async function updateLedger(day, kind, token, operation, present) {
    var db = await openReminderDB()
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(FIRE_STORE, 'readwrite')
      var store = tx.objectStore(FIRE_STORE)
      var key = [day, kind]
      var accepted = false
      tx.oncomplete = function () { resolve(accepted) }
      tx.onabort = function () { reject(tx.error || new Error('Reminder transaction aborted')) }

      var cutoff = reminderCutoff(day)
      store.delete(environment.IDBKeyRange.upperBound([cutoff], true))
      var legacy = readLegacyFired(day)
      if (legacy.preEnd === true) { store.put(true, [day, 'preEnd']) }
      if (legacy.atEnd === true) { store.put(true, [day, 'atEnd']) }
      pendingLedgerSync.forEach(function (entry) {
        if (entry.slice(0, 10) >= cutoff) { store.put(true, entry.split(':')) }
      })
      var request = store.get(key)
      request.onsuccess = function () {
        var value = request.result
        var now = nowAt()
        var held = value && value.state === 'claimed' && value.token === token
        if (operation === 'claim' && (value === true || value?.state === 'presented')) {
          accepted = 'presented'
        } else if (operation === 'claim' && !(value?.state === 'claimed' && value.leaseUntil > now)) {
          store.put({ state: 'claimed', token: token, claimedAt: now, leaseUntil: now + 15000 }, key)
          accepted = true
        } else if (operation === 'release' && held) {
          store.delete(key)
          accepted = true
        } else if (operation === 'present' && held && value.leaseUntil > now) {
          // Recheck and show while holding the lease. A stale or rejected display leaves no receipt.
          try {
            accepted = present()
            if (accepted) store.put({ ...value, state:'presented', presentedAt:now }, key)
            else store.delete(key)
          } catch (error) {
            tx.abort()
          }
        }
      }
    })
  }

  async function syncPendingLedger(day, storageStatus) {
    if (!pendingLedgerSync.size || ledgerSyncInProgress) { return }
    ledgerSyncInProgress = true
    var pending = Array.from(pendingLedgerSync)
    try {
      await updateLedger(day, 'atEnd', null, 'sync')
      pending.forEach(function (key) { pendingLedgerSync.delete(key) })
      storageStatus(true)
    } catch (e) {
      storageStatus(false)
    } finally {
      ledgerSyncInProgress = false
    }
  }

  async function deliverReminder(candidate, readCandidate, present, storageStatus) {
    var day = candidate.day
    var kind = candidate.kind
    var key = day + ':' + kind
    if (ongoingReminders.has(key) || localReminders.has(key) && !pendingLedgerSync.size) { return }
    ongoingReminders.add(key)
    var token = environment.crypto?.randomUUID?.() || Math.random().toString(36) + ':' + (++reminderSequence)
    var shared = true
    var claimed = false
    var synced = Array.from(pendingLedgerSync)
    var shown = false
    function show(latest) {
      if (!present(latest)) return false
      shown = true
      localReminders.add(key)
      return true
    }
    try {
      try {
        claimed = await updateLedger(day, kind, token, 'claim')
        synced.forEach(function (entry) { pendingLedgerSync.delete(entry) })
        storageStatus(true)
        if (claimed === 'presented') { localReminders.add(key); return }
      } catch (e) {
        if (reminderDatabase.state() === 'unsupported') { storageStatus(false); return }
        shared = false
        storageStatus(false)
        if (readLegacyFired(day)[kind] === true) { localReminders.add(key); return }
        claimed = !localReminders.has(key)
      }
      if (!claimed) { return }
      const latest = await readCandidate()
      if (!sameReminder(candidate, latest)) {
        if (shared) { await updateLedger(day, kind, token, 'release') }
        return
      }
      if (shared) await updateLedger(day, kind, token, 'present', () => show(latest))
      else if (show(latest)) pendingLedgerSync.add(key)
    } catch (error) {
      if (shown) pendingLedgerSync.add(key)
      if (shared && claimed) {
        await updateLedger(day, kind, token, 'release').catch(function () {})
      }
      storageStatus(false)
    } finally {
      ongoingReminders.delete(key)
    }
  }

  return { subscribe:reminderDatabase.subscribe, state:reminderDatabase.state, close: reminderDatabase.close, openReminderDB, deliverReminder, updateLedger, pruneReminderMemory, syncPendingLedger, localReminders, pendingLedgerSync }
}
