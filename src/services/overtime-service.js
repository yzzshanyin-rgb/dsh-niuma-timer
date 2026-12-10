import { isObject } from '../core/config.js'
import { dateKey } from '../core/date.js'
import { compute } from '../core/income.js'
import { isOvertimeEntry, overtimeIsValid, scheduleSignature } from '../core/overtime.js'

var OVERTIME_KEY = 'dsh-niuma-timer.overtime.v1'
export var OVERTIME_SIGNAL = OVERTIME_KEY + '.revision'

export function createOvertimeService(store, nowAt, environment = globalThis) {
  function readLegacyOvertime() {
    var raw = environment.localStorage.getItem(OVERTIME_KEY)
    try { return JSON.parse(raw) } catch (e) { return null }
  }

  async function changeOvertime(action, expected, startedAt) {
    return store.withOvertime(function (config, record, write) {
      if (record !== undefined && (!isObject(record) || record.schemaVersion !== 1 ||
          !Number.isSafeInteger(record.revision) || record.revision < 1 ||
          record.entry !== null && !isOvertimeEntry(record.entry))) {
        throw new Error('Overtime record unsupported')
      }
      var current = record || { revision: 0, entry: null }
      if (config.state !== 'valid' || !config.authoritative) {
        return { status: 'blocked', record: current }
      }
      var now = new Date(nowAt())
      var result = compute(config.cfg, now)
      var valid = function (entry) { return overtimeIsValid(entry, config.cfg, now, result) }
      var entry = current.entry
      function save(next) {
        var value = { schemaVersion: 1, revision: current.revision + 1, entry: next }
        write(value)
        return { status: 'saved', record: value }
      }
      if (action === 'recover') {
        if (!record) {
          var legacy = readLegacyOvertime()
          return save(valid(legacy) ? {
            active: true, date: legacy.date, scheduleSignature: legacy.scheduleSignature, confirmedAt: legacy.confirmedAt
          } : null)
        }
        return entry && !valid(entry) ? save(null) : { status: 'unchanged', record: current }
      }
      if (!record) { return { status: 'blocked', record: current } }
      if (action === 'stop' && !entry) { return { status: 'unchanged', record: current } }
      if (expected !== current.revision) { return { status: 'conflict', record: current } }
      if (action === 'stop') { return save(null) }
      if (action !== 'start' || entry || result.status !== 'off' || result.incomeIssue ||
          !Number.isFinite(startedAt) || startedAt > now.getTime()) {
        return { status: 'blocked', record: current }
      }
      var started = new Date(startedAt)
      if (dateKey(started) !== dateKey(now) || compute(config.cfg, started).status !== 'off') {
        return { status: 'blocked', record: current }
      }
      return save({
        active: true, date: dateKey(now), scheduleSignature: scheduleSignature(config.cfg, now), confirmedAt: started.toISOString()
      })
    })
  }

  return { changeOvertime }
}
