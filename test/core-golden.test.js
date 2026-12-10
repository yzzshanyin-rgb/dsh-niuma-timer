import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { cloneDefaults, configSnapshot, mergeCfg, sameDraft, validateDraft } from '../src/core/config.js'
import { dateKey, validDateKey } from '../src/core/date.js'
import { compute } from '../src/core/income.js'
import { overtimeIsValid, scheduleSignature } from '../src/core/overtime.js'
import { nextClockTime, reminderKind } from '../src/core/reminder.js'
import { timelineOf } from '../src/core/schedule.js'

test('ARC-01 matches the TOP1 golden earnings, schedule, reminder and overtime results', () => {
  const defaults = cloneDefaults()
  const schedules = [
    defaults, { ...defaults, salary: '' }, { ...defaults, salary: '10000000.01' },
    { ...defaults, salary: '5200.51', start: '06:15', end: '20:43', breakMin: 0 },
    ...[{ start: '8:00' }, { end: '09:00' }, { breakMin: ' ' }, { breakMin: 1.5 },
      { breakStart: '07:00' }, { breakStart: '17:59', breakMin: 2 }, { breakStart: '09:00', breakMin: 540 },
      { overrides: { '2028-02-26': 'work', '2028-02-29': 'rest' } },
      { overrides: Object.fromEntries(Array.from({ length: 29 }, (_, i) => [dateKey(new Date(2028, 1, i + 1)), 'rest'])) }
    ].map(patch => ({ ...defaults, ...patch })),
  ]
  const dates = [
    [2026, 11, 31], [2027, 0, 1], [2028, 1, 26], [2028, 1, 29], [2028, 2, 1],
  ]
  const times = [[0, 0, 0], [8, 59, 59], [9, 0, 0], [11, 59, 59], [12, 0, 0],
    [13, 0, 0], [17, 49, 59], [17, 50, 0], [18, 0, 0], [19, 0, 0], [19, 0, 1]]
  const rows = []
  for (const cfg of schedules) {
    for (const day of dates) {
      for (const time of times) {
        const now = new Date(...day, ...time)
        const result = compute(cfg, now)
        const notify = { ...cfg.notify, preEnd: true, atEnd: true }
        const signature = scheduleSignature(cfg, now)
        const entry = { active: true, date: dateKey(now), scheduleSignature: signature, confirmedAt: now.toISOString() }
        const kind = reminderKind(notify, result)
        const wakes = [false, true].flatMap(visible => [false, true].flatMap(trusted =>
          [new Set(), new Set([dateKey(now) + ':' + kind])].map(presented =>
            nextClockTime(now.getTime(), { ...cfg, notify }, visible, true, trusted, presented) - now.getTime())))
        rows.push([dateKey(now), timelineOf(cfg, now), result, validateDraft(cfg, now), signature,
          overtimeIsValid(entry, cfg, now, result), overtimeIsValid({ ...entry, date: '2020-01-01' }, cfg, now, result),
          kind, wakes])
      }
    }
  }
  const digest = createHash('sha256').update(JSON.stringify(rows)).digest('hex')
  assert.equal(digest, '70331befb372525272dee6f721d15e4d5ae9343c3d275c058ff726148350c2a5')
  assert.deepEqual(['0000-01-01', '2026-02-29', '2028-02-29', '2028-02-30', '2028-2-01'].map(validDateKey),
    [false, false, true, false, false])
})

test('ARC-01 normalizes legacy and repaired envelopes without losing unrelated settings', () => {
  const now = new Date(2028, 1, 29, 13)
  const valid = { ...cloneDefaults(), onboard: 'done', notify: { atEnd: true, lead: '30' } }
  assert.equal(configSnapshot(valid, 2, 'raw', now).state, 'valid')
  const malformed = { salary: 'oops', start: 'bad', end: '18:00', breakStart: '', breakMin: '',
    mode: 'future', hideMoney: 'true', fields: { rate: 'true' }, notify: null,
    overrides: { '2028-02-29': 'rest', '2028-02-30': 'work' } }
  const result = configSnapshot(malformed, 0, 'original', now)
  assert.deepEqual(result.issues, ['salary', 'start', 'breakMin', 'overrides', 'mode', 'hideMoney', 'fields.rate', 'notify'])
  assert.deepEqual(result.cfg.overrides, { '2028-02-29': 'rest' })
  assert.equal(result.raw, 'original')
  assert.equal(configSnapshot({ onboard: 'skipped', salary: '' }, 0, null, now).state, 'empty')
  assert.equal(configSnapshot({ overrides: [] }, 0, null, now).state, 'invalid')
  assert.equal(configSnapshot({ salary: 6000, end: '18:00' }, 0, null, now).cfg.start, '')
  assert.equal(configSnapshot({ salary: 6000, start: '09:00' }, 0, null, now).cfg.end, '')
  assert.deepEqual(configSnapshot({ ...valid, end: '18:01', breakStart: '18:00' }, 4, null, now).issues, ['breakMin'])
  assert.deepEqual(configSnapshot({ ...valid, notify: { lead: 7, atEnd: 'yes' } }, 4, null, now).issues,
    ['notify.lead', 'notify.atEnd'])

  const base = { ...valid, overrides: { '2028-02-26': 'work' } }
  const patched = mergeCfg(base, { mode: 'future', place: 'future', density: 'future', theme: 'future', onboard: 'future',
    other: true, fields: { amount: false, missing: true }, notify: { lead: 'invalid', preEnd: true, atEnd: false },
    overrides: { 'bad': 'work', '2028-02-26': null, '2028-02-29': 'rest' } })
  assert.deepEqual(patched.overrides, { '2028-02-29': 'rest' })
  assert.equal(base.overrides['2028-02-26'], 'work')
  assert.equal(patched.fields.amount, false)
  assert.equal(patched.fields.progress, true)
  assert.equal(patched.notify.lead, 10)
  assert.equal(patched.notify.atEnd, false)
  assert.equal(patched.mode, 'full')
  assert.equal(patched.other, undefined)
  assert.deepEqual(mergeCfg({ ...base, overrides: null }, { overrides: null }).overrides, {})

  const draft = { salary: '12000', start: '09:00', end: '18:00', breakStart: '12:00', breakMin: '60' }
  assert(sameDraft(draft, { ...draft }))
  for (const key of Object.keys(draft)) assert(!sameDraft(draft, { ...draft, [key]: '' }))
})

test('ARC-01 income rejects a nonfinite hourly rate and respects a precomputed month plan', () => {
  const cfg = cloneDefaults()
  const now = new Date(2028, 1, 29, 17)
  const timeline = timelineOf(cfg, now)
  const regular = compute(cfg, now)
  assert.deepEqual(compute(cfg, now, timeline, { total: regular.totalWorkdays, elapsed: regular.doneDays }), regular)
  const overflow = compute(cfg, now, timeline, { total: Number.MIN_VALUE, elapsed: 0 })
  assert.equal(overflow.incomeIssue, 'pvNeedValid')
  assert.equal(overflow.hourPay, null)
  assert.equal(overflow.monthEarn, null)
})
