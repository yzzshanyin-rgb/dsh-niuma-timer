import { blankConfig, configSnapshot, mergeCfg } from '../core/config.js'
import { dateKey, validDateKey } from '../core/date.js'
import { findRosterConflict } from '../core/roster.js'
import { normalizeOverride, normalizeRoster, rosterFromLegacy } from '../core/roster-config.js'

const simpleKeys = ['start', 'end', 'breakStart', 'breakMin']
const comparable = value => JSON.stringify(value ?? null)
const equal = (a, b) => comparable(a) === comparable(b)

function projection(schedule) {
  const overrides = Object.fromEntries(Object.entries(schedule.dateOverrides).map(([day, value]) =>
    [day, value.kind === 'custom' ? 'work' : value.kind]))
  return { ...schedule.simple, overrides }
}

export function rosterSnapshot(payload, revision, raw, now) {
  if (payload.schedule?.version !== undefined && payload.schedule.version !== 1) {
    return { cfg: blankConfig(), state: 'unsupported', revision, raw, issues: ['schedule'] }
  }
  if (payload.schedule === undefined || payload.schedule === null) {
    const snapshot = configSnapshot(payload, revision, raw, now)
    if (snapshot.state === 'valid') snapshot.cfg.schedule = rosterFromLegacy(snapshot.cfg)
    return snapshot
  }
  const { schedule, issue } = normalizeRoster(payload.schedule)
  if (!schedule) return { cfg: blankConfig(), state: 'invalid', revision, raw, issues: [issue] }
  const legacy = configSnapshot({ ...payload, ...projection(schedule) }, revision, raw, now)
  legacy.cfg.schedule = schedule
  return legacy
}

export function persistedConfig(cfg) {
  if (!cfg.schedule) return cfg
  const { start, end, breakStart, breakMin, overrides, ...persisted } = cfg
  return persisted
}

function rules(schedule) {
  if (!schedule) return null
  const { dateOverrides, ...result } = schedule
  return result
}

function rulesFromPatch(schedule, patch) {
  if (patch.schedule) {
    return normalizeRoster({ ...patch.schedule, dateOverrides: {} })
  }
  if (!schedule || !simpleKeys.some(key => key in patch)) return { schedule }
  const simple = { ...schedule.simple }
  for (const key of simpleKeys) if (key in patch) simple[key] = patch[key]
  return normalizeRoster({ ...schedule, simple, dateOverrides: {} })
}

function savedOverride(cfg, day) {
  return cfg.schedule?.dateOverrides[day] ?? normalizeOverride(cfg.overrides?.[day])
}

export function patchConflicts(current, base, patch) {
  const conflicts = []
  if (patch.schedule || simpleKeys.some(key => key in patch)) {
    const currentRules = rules(current.schedule)
    const baseRules = rules(base.schedule)
    const wanted = rules(rulesFromPatch(base.schedule, patch).schedule)
    if (!equal(currentRules, baseRules) && !equal(currentRules, wanted)) conflicts.push('schedule')
  }
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'schedule' || simpleKeys.includes(key)) continue
    if (key === 'overrides' || key === 'fields' || key === 'notify') {
      for (const [field, wanted] of Object.entries(value)) {
        const latest = key === 'overrides' ? savedOverride(current, field) : current[key][field]
        const original = key === 'overrides' ? savedOverride(base, field) : base[key][field]
        const next = key === 'overrides' ? normalizeOverride(wanted) : wanted
        if (!equal(latest, original) && !equal(latest, next)) conflicts.push(key + '.' + field)
      }
    } else if (!equal(current[key], base[key]) && !equal(current[key], value)) {
      conflicts.push(key)
    }
  }
  return conflicts
}

export function mergeConfigPatch(base, patch, now) {
  const { schedule: requested, overrides, ...fields } = patch
  const merged = mergeCfg(base, fields)
  const prior = base.schedule || rosterFromLegacy(merged)
  const normalizedRules = rulesFromPatch(prior, patch)
  if (normalizedRules.issue) return normalizedRules
  if (!normalizedRules.schedule) return { cfg: merged }
  const dateOverrides = { ...prior?.dateOverrides }
  for (const [date, value] of Object.entries(overrides || {})) {
    if (!validDateKey(date)) return { issue: 'scheduleInvalid', field: date }
    if (value === null) delete dateOverrides[date]
    else {
      const override = normalizeOverride(value)
      if (!override) return { issue: 'scheduleIntervals', field: date }
      dateOverrides[date] = override
    }
  }
  const result = normalizeRoster({ ...normalizedRules.schedule, dateOverrides })
  if (result.issue) return result
  if (requested || overrides || simpleKeys.some(key => key in patch)) {
    const conflict = findRosterConflict(result.schedule, dateKey(now))
    if (conflict) return { issue: conflict.issue || 'scheduleConflict', conflict }
  }
  return { cfg: { ...merged, ...projection(result.schedule), schedule: result.schedule } }
}

export function sameConfig(a, b) {
  return equal(persistedConfig(a), persistedConfig(b))
}
