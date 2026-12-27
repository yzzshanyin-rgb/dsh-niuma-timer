import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import vm from 'node:vm'

import { cloneDefaults, configSnapshot, mergeCfg, THEMES, validateDraft as validate } from '../src/core/config.js'
import { resolveTheme } from '../src/host/theme.js'
import { dateKey, validDateKey } from '../src/core/date.js'
import { compute } from '../src/core/income.js'
import { overtimeIsValid, scheduleSignature } from '../src/core/overtime.js'
import { nextClockTime, reminderCutoff, reminderKind } from '../src/core/reminder.js'
import { timelineOf } from '../src/core/schedule.js'
import { createHost } from '../src/host/adapter.js'
import { tr } from '../src/locale/strings.js'
import { createServices } from '../src/services/index.js'
import { chipFields as createChipFields } from '../src/ui/components/chip.js'
import { createDiagnostics } from '../src/ui/components/diagnostics.js'
import { countdownTxt, money } from '../src/ui/format.js'
import { overlayBottom } from '../src/ui/layout.js'
import { CSS } from '../src/ui/styles.js'
import { CLIENT_VERSION } from '../src/version.js'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const validateDraft = draft => validate(draft, new Date(2026, 11, 2))
let stored = null
const mockRequire = name => name === 'react' ? { createElement() {} } : null
const chipFields = (cfg, result, status, sample, T) => createChipFields(cfg, result, status, sample, T, mockRequire('react').createElement)
const readLegacyConfig = () => loadTimer().readLegacyConfig()

function loadTimer(globals = {}) {
  const environment = {
    localStorage: { getItem() { return stored } },
    ...globals,
  }
  const services = createServices(environment)
  const host = createHost(mockRequire, environment)
  return { ...services.store, ...services.reminders,
    ...createDiagnostics(host, CLIENT_VERSION, environment),
    notificationPermission: host.notificationPermission, systemNotify: host.systemNotify }
}

const monday = (hour, minute = 0) => new Date(2026, 10, 30, hour, minute)

test('STB-T10 diagnostics serialize only the NT-01 diagnostic allowlist', () => {
  const { diagnosticData } = loadTimer()
  const sensitive = 'salary=98765.43, path=/secret, message=private'
  const safe = diagnosticData(sensitive, sensitive, 2)
  assert.deepEqual(Object.keys(safe).sort(), ['database', 'errorCode', 'pluginVersion', 'retryable'])
  assert.equal(safe.database,'main')
  assert.equal(safe.errorCode, 'UNKNOWN')
  assert.equal(safe.retryable,true)
  assert.equal(diagnosticData('REMINDER_LOCAL','unsupported').retryable,false)
  assert(!JSON.stringify(safe).includes(sensitive))
})

test('STB-T01 fixed schedule matches the baseline at each phase boundary', () => {
  const cfg = { ...cloneDefaults(), salary: 12000, start: '09:00', end: '18:00', breakStart: '12:00', breakMin: 60 }
  const cases = [
    [8, 59, 59, 'idle', 0], [9, 0, 0, 'working', 0],
    [11, 59, 59, 'working', 10799], [12, 0, 0, 'break', 10800],
    [13, 0, 0, 'working', 10800], [18, 0, 0, 'off', 28800]
  ]
  for (const [hour, minute, second, status, worked] of cases) {
    const value = compute(cfg, new Date(2028, 1, 29, hour, minute, second))
    assert.equal(value.status, status)
    assert.equal(value.worked, worked)
    assert.equal(value.netSec, 28800)
    assert.equal(value.progress, worked / 28800)
    assert.equal(value.todayEarn, value.dayPay * value.progress)
  }
})

test('STB-T02 invalid pay or a month without work never produces nonfinite earnings', () => {
  const cfg = cloneDefaults()
  const now = new Date(2028, 1, 29, 18)
  const noWorkdays = Object.fromEntries(Array.from({ length: 29 }, (_, i) => [dateKey(new Date(2028, 1, i + 1)), 'rest']))
  for (const patch of [{ salary: 0 }, { salary: -1 }, { salary: 10000001 }, { salary: 'x' },
    { end: cfg.start }, { breakStart: '17:45', breakMin: 60 }, { overrides: noWorkdays }]) {
    const value = compute({ ...cfg, ...patch }, now)
    assert(value.incomeIssue)
    assert.equal(value.todayEarn, null)
    assert.equal(value.monthEarn, null)
    assert(value.worked >= 0)
  }
})

test('STB-T03 and T04 local month and year rollover and a clock rollback recompute from scratch', () => {
  const cfg = cloneDefaults()
  for (const [last, first] of [
    [new Date(2028, 1, 29, 23, 59), new Date(2028, 2, 1)],
    [new Date(2026, 11, 31, 23, 59), new Date(2027, 0, 1)]
  ]) {
    const final = compute(cfg, last)
    assert(Math.abs(final.monthEarn - cfg.salary) < 1e-8)
    const start = compute(cfg, first)
    assert.equal(start.monthEarn, 0)
    assert.equal(start.worked, 0)
    assert.notEqual(dateKey(last), dateKey(first))
    assert.equal(compute(cfg, last).monthEarn, final.monthEarn)
  }
})

test('lunch boundaries reject a blank duration and lunch starting at closing', () => {
  const cfg = cloneDefaults()
  for (const [patch, issue] of [[{breakMin:''},'breakMin'],[{breakMin:' '},'breakMin'],[{breakStart:cfg.end},'break']]) {
    assert.equal(timelineOf({...cfg,...patch}, monday(14)).scheduleIssue, issue)
    assert.equal(compute({...cfg,...patch}, monday(14)).todayEarn, null)
  }
  assert.equal(timelineOf({...cfg,breakMin:0,breakStart:''}, monday(14)).planned, 9 * 3600)
  assert.equal(timelineOf(cfg, monday(14)).planned, 8 * 3600)
})

test('breaks extending beyond the workday report an error without clipping', () => {
  const cfg = cloneDefaults()
  const now = monday(17, 55)
  for (const [breakStart, breakMin] of [['17:30', 120], ['17:30', 300], ['16:00', 180], ['17:00', 61]]) {
    const draft = { ...cfg, breakStart, breakMin }
    assert.equal(timelineOf(draft, now).scheduleIssue, 'breakEnd')
    assert.equal(compute(draft, now).todayEarn, null)
  }
  const exact = timelineOf({ ...cfg, breakStart: '17:30', breakMin: 30 }, now)
  assert.equal(exact.scheduleIssue, '')
  assert.equal(exact.beSec, exact.endSec)
  assert.equal(exact.planned, 8.5 * 3600)
  assert.equal(timelineOf({ ...cfg, breakStart: cfg.start, breakMin: 540 }, now).scheduleIssue, 'net')
})

test('reminders and toasts follow the capsule above both compact and tall composers', () => {
  for (const [height, top] of [[780, 648], [780, 498], [600, 408], [800, 766]]) {
    const anchor = { getBoundingClientRect() { return { top } } }
    assert.equal(height - overlayBottom(anchor, height, 32), top - 8)
  }
  assert.equal(overlayBottom(null, 800, 32), 12)
})

test('short viewports keep the measured reminder and toast stack on screen', () => {
  const anchor = { getBoundingClientRect() { return { top: 28 } } }
  for (const height of [240, 400, 500]) {
    const reminderHeight = 46
    const stackHeight = reminderHeight + 12 + 38
    assert.equal(height - overlayBottom(anchor, height, reminderHeight) - reminderHeight, 12)
    assert.equal(height - overlayBottom(anchor, height, stackHeight) - stackHeight, 12)
  }
})

test('IndexedDB opens again after rejection and closes a late blocked connection', async () => {
  const requests = []
  const { openReminderDB } = loadTimer({
    indexedDB: { open() { const request = {}; requests.push(request); return request } },
  })
  const blocked = openReminderDB()
  assert.equal(openReminderDB(), blocked)
  requests[0].onblocked()
  await assert.rejects(blocked, /blocked/)

  const failed = openReminderDB()
  requests[1].error = new Error('unavailable')
  requests[1].onerror()
  await assert.rejects(failed, /unavailable/)

  const retried = openReminderDB()
  let lateClosed = false
  requests[0].result = { close() { lateClosed = true } }
  requests[0].onsuccess()
  assert.equal(lateClosed, true)
  let closed = false
  const connection = { close() { closed = true } }
  requests[2].result = connection
  requests[2].onsuccess()
  assert.equal(await retried, connection)
  assert.equal(openReminderDB(), retried)

  connection.onversionchange()
  assert.equal(closed, true)
  const reopened = openReminderDB()
  requests[3].result = { close() {} }
  requests[3].onsuccess()
  assert.equal(await reopened, requests[3].result)
})

test('reminder cleanup uses a thirty-day cutoff across month and year boundaries', () => {
  assert.equal(reminderCutoff('2026-12-02'), '2026-11-02')
  assert.equal(reminderCutoff('2027-01-10'), '2026-12-11')
  assert.equal(reminderCutoff('2028-03-01'), '2028-01-31')
})

test('lunch freezes earnings and a completed day caps at daily pay', () => {
  const cfg = cloneDefaults()
  const pre = compute(cfg, monday(12))
  assert(pre.todayEarn > 0)
  assert.equal(compute(cfg, monday(12,30)).todayEarn, pre.todayEarn)
  assert.equal(compute(cfg, monday(18)).todayEarn, pre.dayPay)
  assert.equal(compute(cfg, monday(20)).todayEarn, pre.dayPay)
})

test('corrupt saved fields are explicit, with valid legacy settings retained', () => {
  stored = JSON.stringify({ salary:-1, start:12, end:'18:00', breakMin:'', theme:'dark' })
  const { cfg, state } = readLegacyConfig()
  assert.equal(state, 'invalid')
  assert.equal(cfg.salary, '')
  assert.equal(cfg.start, '')
  assert.equal(cfg.breakMin, '')
  assert.equal(cfg.end, '18:00')
  assert.equal(cfg.theme, 'dark')
  stored = JSON.stringify({ salary:'12000', start:'09:00', end:'18:00' })
  const legacy = readLegacyConfig().cfg
  assert.equal(legacy.onboard, 'done')
  assert.equal(legacy.salary, 12000)
  assert.equal(legacy.breakMin, 60)
  assert.equal(compute(legacy, monday(14)).progress, 0.5)
})

test('overtime expires on rollover, schedule shortening or clock rollback', () => {
  const cfg = cloneDefaults()
  const confirmed = monday(18,10)
  const entry = { active:true, date:dateKey(confirmed), scheduleSignature:scheduleSignature(cfg,confirmed), confirmedAt:confirmed.toISOString() }
  assert(overtimeIsValid(entry,cfg,confirmed,compute(cfg,confirmed)))
  for (const [schedule, at] of [[cfg,monday(18)], [cfg,new Date(2026,11,1,18)], [{...cfg,end:'17:00'},confirmed]]) {
    assert.equal(overtimeIsValid(entry,schedule,at,compute(schedule,at)), false)
  }
})

test('host registers the capsule in the native conversation input dock', () => {
  let module
  const context = { window: { __ModuleLoader__: { load(entry) { module = entry } } },
    clearTimeout, setTimeout }
  vm.runInNewContext(source, context)
  assert.equal(module.id, 'dsh-niuma-timer')
  const plugin = module.factory(mockRequire)
  const registrations = []
  plugin.apply({
    effect(install) { install() },
    slots: {
      inject(name, callback) {
        assert.equal(name, 'conversation.input.dock')
        callback()
      },
      register(metadata, component) { registrations.push([metadata, component]) },
    },
  })
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0][0].name, 'conversation.input.dock')
  assert.equal(registrations[0][0].id, 'niuma-timer')
  assert.equal(typeof registrations[0][1], 'function')
  assert(!Object.hasOwn(context, 'timer'))
})

const wednesday = (hour, minute = 0, second = 0, ms = 0) => new Date(2026, 11, 2, hour, minute, second, ms)

test('wall-clock countdown advances through lunch while remaining work pauses', () => {
  const cfg = cloneDefaults()
  for (const [hour, minute, wall, work] of [
    [8, 30, 570, 480], [10, 0, 480, 420], [12, 0, 360, 300],
    [12, 30, 330, 300], [13, 0, 300, 300], [14, 0, 240, 240],
  ]) {
    const result = compute(cfg, wednesday(hour, minute))
    assert.equal(result.untilEnd, wall * 60)
    assert.equal(result.remainingWork, work * 60)
  }
  const noBreak = { ...cfg, breakMin: 0 }
  const nearEnd = compute(noBreak, wednesday(17, 59, 59, 750))
  assert.equal(nearEnd.untilEnd, 0.25)
  assert.equal(nearEnd.remainingWork, nearEnd.untilEnd)
  for (const now of [wednesday(18), wednesday(18, 1)]) {
    assert.equal(compute(noBreak, now).status, 'off')
    assert.equal(compute(noBreak, now).untilEnd, 0)
  }
})

test('workday overrides and valid schedule determine countdown and reminder availability', () => {
  const cfg = cloneDefaults()
  const now = wednesday(17, 55)
  const notify = { preEnd: true, atEnd: true, lead: 10 }
  for (const patch of [{ end: '' }, { breakStart: '18:00' }, { overrides: { [dateKey(now)]: 'rest' } }]) {
    const result = compute({ ...cfg, ...patch }, now)
    assert.equal(result.untilEnd, null)
    assert.equal(reminderKind(notify, result), null)
  }
  const noSalary = compute({ ...cfg, salary: '' }, now)
  assert.equal(noSalary.untilEnd, 300)
  assert.equal(noSalary.todayEarn, null)
  assert.equal(reminderKind(notify, noSalary), 'preEnd')

  const saturday = new Date(2026, 11, 5, 17, 55)
  assert.equal(compute(cfg, saturday).untilEnd, null)
  const swapped = compute({ ...cfg, overrides: { [dateKey(saturday)]: 'work' } }, saturday)
  assert.equal(reminderKind(notify, swapped), 'preEnd')
})

test('reminder windows use exact local time and independently enabled types', () => {
  const cfg = cloneDefaults()
  const notify = { preEnd: true, atEnd: true, lead: 10 }
  for (const [time, hit] of [
    [[17, 49, 59, 999], null], [[17, 50], 'preEnd'], [[17, 59, 59, 999], 'preEnd'],
    [[18], 'atEnd'], [[19], 'atEnd'], [[19, 0, 0, 1], null], [[19, 0, 1], null],
  ]) {
    assert.equal(reminderKind(notify, compute(cfg, wednesday(...time))), hit)
  }
  const before = compute(cfg, wednesday(17, 55))
  const after = compute(cfg, wednesday(18, 2))
  assert.equal(reminderKind({ ...notify, preEnd: false }, before), null)
  assert.equal(reminderKind({ ...notify, atEnd: false }, after), null)
  assert.equal(reminderKind(notify, compute({ ...cfg, end: '17:00' }, wednesday(17, 55))), 'atEnd')
  const tomorrow = new Date(2026, 11, 3, 0, 5)
  assert.equal(reminderKind(notify, compute(cfg, tomorrow)), null)
})

test('playful capsule shows the wall countdown in both languages and with pay hidden', () => {
  const cfg = { ...cloneDefaults(), mode: 'fun', hideMoney: true }
  const atLunch = compute(cfg, wednesday(12, 30))
  for (const [locale, text, short] of [
    ['zh', '距离解放还有 5 小时 30 分', '不到 1 分钟'],
    ['en', '5 h 30 m until freedom', 'less than 1 minute'],
  ]) {
    const T = (key, vars) => tr(locale, key, vars)
    const model = chipFields(cfg, atLunch, 'stBreak', false, T)
    assert.equal(model.items.find(item => item.id === 'remain').label, text)
    assert.equal(model.items.some(item => item.id === 'amount'), false)
    assert.equal(countdownTxt(0.1, T), short)
    assert.equal(chipFields(cfg, compute(cfg, wednesday(18)), 'stOff', false, T)
      .items.some(item => item.id === 'remain'), false)
  }
})

test('income labels use month-to-date wording and respect hidden amounts', () => {
  const cfg = cloneDefaults()
  const result = compute(cfg, wednesday(14))
  for (const [locale, today, month, short] of [
    ['zh', '今日收入预估', '本月累计预估', '本月累计预估'],
    ['en', 'Estimated income today', 'Month-to-date estimate', 'Month-to-date est.'],
  ]) {
    const T = (key, vars) => tr(locale, key, vars)
    assert.equal(T('title'), today)
    assert.equal(T('monthTotal'), month)
    assert.equal(T('fieldMonth'), month)
    const chip = chipFields(cfg, result, 'stWorking', false, T)
    assert(chip.items.find(item => item.id === 'month').label.startsWith(short + ' ¥'))
    const hidden = chipFields({ ...cfg, hideMoney: true }, result, 'stWorking', false, T)
    assert.equal(hidden.items.some(item => ['amount', 'month', 'rate'].includes(item.id)), false)
  }
})

test('unavailable shared ledger honors legacy records and limits repeat alerts in this window', async () => {
  const legacy = { day: '2026-12-02', preEnd: true, atEnd: false }
  const { deliverReminder } = loadTimer({
    localStorage: { getItem() { return JSON.stringify(legacy) } },
    indexedDB: { open() { throw new Error('not available') } },
  })
  const presented = []
  const status = []
  function trigger(kind) {
    const candidate = { day: legacy.day, kind, revision: 1 }
    return deliverReminder(candidate, () => candidate, () => presented.push(kind), healthy => status.push(healthy))
  }
  await trigger('preEnd')
  await Promise.all([trigger('atEnd'), trigger('atEnd')])
  await trigger('atEnd')
  assert.deepEqual(presented, ['atEnd'])
  assert(status.length >= 2 && status.every(healthy => healthy === false))
})

test('configuration health distinguishes absent, corrupted and inaccessible data', () => {
  for (const [raw, state] of [[null, 'empty'], ['', 'corrupt'], ['{', 'corrupt'], ['[]', 'corrupt'],
    [JSON.stringify({ salary: 12000, start: '09:00', end: '18:00', overrides: { '2026-02-29': 'work' } }), 'invalid']]) {
    assert.equal(loadTimer({ localStorage: { getItem: () => raw } }).readLegacyConfig().state, state)
  }
  assert.equal(loadTimer({ localStorage: { getItem() { throw new Error('blocked') } } }).readLegacyConfig().state, 'unavailable')
  assert.equal(validDateKey('2028-02-29'), true)
  assert.equal(validDateKey('2028-04-31'), false)
  for (const salary of [0, 10000000.01, '10.001', Infinity]) {
    assert.equal(validateDraft({ ...cloneDefaults(), salary }), 'salary')
  }
  assert.equal(validateDraft({ ...cloneDefaults(), salary: '0.01' }), '')
  assert.equal(validateDraft({ ...cloneDefaults(), start: '9:00' }), 'time')
  assert.equal(validateDraft({ ...cloneDefaults(), breakMin: 20.5 }), 'breakMin')
})

test('unset chip suppresses every sample amount and shows a setup entry', () => {
  const cfg = cloneDefaults()
  const model = chipFields(cfg, compute(cfg, wednesday(16)), 'stWorking', true, key => tr('en', key))
  assert.equal(model.items[0].label, 'Not set up · Set pay')
  assert(!JSON.stringify(model).includes('¥'))
})

test('clock keeps second ticks in the foreground and wakes for the first reminder boundary', () => {
  const cfg = { ...cloneDefaults(), notify: { preEnd: true, atEnd: true, lead: 10 } }
  const presented = new Set()
  const at = wednesday(17, 49, 59, 400).getTime()
  assert.equal(nextClockTime(at, cfg, false, false, true, presented), wednesday(17, 50).getTime())
  const midday = wednesday(12, 30, 11, 350).getTime()
  assert.equal(nextClockTime(midday, cfg, true, true, true, presented), wednesday(12, 30, 12).getTime())
  assert.equal(nextClockTime(midday, cfg, false, true, true, presented), wednesday(12, 31).getTime())
  assert.equal(nextClockTime(midday, cfg, true, true, false, presented), wednesday(12, 31).getTime())
})

test('clock skips a presented reminder only for the same date and kind', () => {
  const cfg = { ...cloneDefaults(), notify: { preEnd: true, atEnd: true, lead: 10 } }
  const at = wednesday(17, 55).getTime()
  const next = (time, presented) => nextClockTime(time, cfg, false, false, true, presented) - time
  const presented = new Set(['2026-12-01:preEnd'])
  assert.equal(next(at, presented), 15000)
  presented.add('2026-12-02:preEnd')
  assert.equal(next(at, presented), 60000)
  assert.equal(next(wednesday(18, 30).getTime(), presented), 15000)
  assert.equal(next(at, new Set()), 15000)
})

test('system sends only with permission and uses separate tags for formal and test alerts', () => {
  const sends = []
  class Notification {
    static permission = 'default'
    constructor(title, options) { sends.push({ title, ...options }) }
  }
  const { notificationPermission, systemNotify } = loadTimer({ Notification })
  for (const [permission, translation] of [['default', 'permissionDefault'], ['denied', 'permissionDenied']]) {
    Notification.permission = permission
    assert.equal(notificationPermission(), translation)
    assert.equal(systemNotify('title', 'body', 'preEnd'), false)
  }
  Notification.permission = 'granted'
  assert.equal(notificationPermission(), 'permissionGranted')
  assert.equal(loadTimer().notificationPermission(), 'permissionUnavailable')
  for (const kind of ['preEnd', 'atEnd', 'test']) {
    assert.equal(systemNotify('title', 'body', kind), true)
  }
  assert.deepEqual(sends.map(send => send.tag), ['dsh-niuma-timer-preEnd', 'dsh-niuma-timer-atEnd', 'dsh-niuma-timer-test'])
  assert.equal(loadTimer().systemNotify('title', 'body', 'test'), false)
})

test('large estimates use grouped digits rather than scientific notation', () => {
  assert.equal(money(1e21), '1,000,000,000,000,000,000,000.00')
})

function luminance(color) {
  const rgb = typeof color === 'string' ? color.replace(/^#/, '').match(/../g).map(byte => parseInt(byte, 16)) : color
  const parts = rgb.map(channel => channel / 255)
  return parts.map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
    .reduce((total, channel, index) => total + channel * [0.2126,0.7152,0.0722][index], 0)
}

test('text and boundary tokens meet audited contrast thresholds', () => {
  const themes = CSS.split('\n').filter(line => line.includes('--nt-paper:'))
  assert.equal(themes.length, 5)
  for (const theme of themes) {
    const tokens = Object.fromEntries([...theme.matchAll(/--nt-([\w-]+):#([a-f\d]{6})/gi)].map(match => [match[1], match[2]]))
    for (const bg of ['paper','paper-2','paper-3']) {
      for (const fg of ['ink-4','ink-5','ink-6','ink-8','red-ink','track','line']) {
        const colors = [tokens[fg],tokens[bg]].map(luminance).sort((a,b)=>b-a)
        const ratio = (colors[0] + 0.05) / (colors[1] + 0.05)
        assert(ratio >= (fg === 'track' || fg === 'line' ? 3 : 4.5), `${fg} on ${bg}: ${ratio.toFixed(2)}`)
      }
    }
  }
})

test('badges and secondary text meet contrast on composited backgrounds', () => {
  const themes = CSS.split('\n').filter(line => line.includes('--nt-paper:'))
  const mix = (fg, bg, alpha) => fg.map((channel, i) => channel * alpha + bg[i] * (1 - alpha))
  const ratio = (fg, bg) => {
    const [lighter, darker] = [luminance(fg), luminance(bg)].sort((a,b) => b - a)
    return (lighter + 0.05) / (darker + 0.05)
  }
  const opacity = (selector, color) => {
    const declaration = CSS.split('\n').find(line => line.startsWith(selector + '{'))
    return Number(declaration.match(new RegExp('background:rgba\\(var\\(--nt-' + color + '-rgb\\),([.0-9]+)'))[1])
  }
  for (const theme of themes) {
    const color = name => theme.match(new RegExp('--nt-' + name + ':(#[0-9A-F]+)'))[1]
    const rgb = name => theme.match(new RegExp('--nt-' + name + '-rgb:([\\d,]+)'))[1].split(',').map(Number)
    const panel = theme.match(/--nt-panel-bg:rgba\((\d+),(\d+),(\d+),([.0-9]+)\)/).slice(1).map(Number)
    const backdrop = rgb('paper')
    const base = mix(panel.slice(0,3), backdrop, panel[3])
    for (const badge of ['.nt-pv-badge', '.nt-sect-flag']) {
      assert(ratio(color('brown'), mix(rgb('gold'), base, opacity(badge, 'gold'))) >= 4.5, badge)
    }
    assert(ratio(color('ink-8'), mix(rgb('card'), base, 0.55)) >= 4.5)
  }
})

test('UI-T01–03 solid actions, progress and focus contrast in all themes', () => {
  const themes = CSS.split('\n').filter(line => line.includes('--nt-paper:'))
  assert.equal(themes.length, 5)
  for (const theme of themes) {
    const tokens = Object.fromEntries([...theme.matchAll(/--nt-([\w-]+):#([A-F\d]{6})/g)].map(m => [m[1],m[2]]))
    for (const [front,back,minimum] of [['gold-ink','gold',8],['green','progress-bg',3],['focus','paper',3]]) {
      assert(tokens[front] && tokens[back], front+' on '+back)
      const [low,high] = [tokens[front],tokens[back]].map(luminance).sort((a,b)=>a-b)
      assert((high+.05)/(low+.05) >= minimum, front+' on '+back)
    }
  }
  assert(!CSS.includes('\n[data-nt="dark"]{'))
  assert(!CSS.includes('\n[data-nt="mecha"]{'))
  assert.match(CSS,/\.nt-chip-track\{[^}]*background:var\(--nt-progress-bg\)/)
})

test('UI audit: work segments contrast with gaps and explicit breaks',()=>{
  assert.match(CSS,/\.nt-tl-track\{[^}]*background:var\(--nt-timeline-bg\)/)
  assert.match(CSS,/\.nt-tl-seg\.rest\{background:transparent\}/)
  for(const theme of CSS.split('\n').filter(line=>line.includes('--nt-paper:'))){
    const color=key=>theme.match(new RegExp('--nt-'+key+':(#[0-9A-F]{6})'))[1]
    const [low,high]=['timeline-bg','green'].map(key=>luminance(color(key))).sort((a,b)=>a-b)
    assert((high+.05)/(low+.05)>=3)
  }
  for(const line of CSS.split('\n').filter(line=>line.includes('backdrop-filter:'))){
    assert.match(line,/-webkit-backdrop-filter:([^;]+);backdrop-filter:\1[;}]/)
  }
})

test('stationery: highlighted work and striped days keep non-text contrast', () => {
  const alpha = selector => {
    const rule = CSS.split('\n').find(line => line.startsWith(selector + '{'))
    const match = rule?.match(/rgba\(255,255,255,([.0-9]+)\)/)
    assert(match && Number(match[1]) > 0, selector + ' needs a visible white highlight')
    return Number(match[1])
  }
  for (const theme of CSS.split('\n').filter(line => line.includes('--nt-paper:'))) {
    const rgb = name => theme.match(new RegExp('--nt-' + name + ':(#[0-9A-F]{6})'))[1]
      .slice(1).match(/../g).map(byte => parseInt(byte,16))
    const mix = (front,back,a) => front.map((v,i) => v*a + back[i]*(1-a))
    const panel = theme.match(/--nt-panel-bg:rgba\((\d+),(\d+),(\d+),([.0-9]+)\)/).slice(1).map(Number)
    const cardAlpha = Number(CSS.match(/\.nt-card,\.nt-tl,[^}]+background:rgba\(var\(--nt-card-rgb\),([.0-9]+)/)[1])
    for (const host of [[0,0,0],[255,255,255]]) {
      const card = mix(rgb('card'),mix(panel.slice(0,3),host,panel[3]),cardAlpha)
      for (const [selector,bg] of [['.nt-tl-seg.work',rgb('timeline-bg')],['.nt-day.done',card]]) {
        const stripe = mix([255,255,255],rgb('green'),alpha(selector))
        const [low,high] = [stripe,bg].map(luminance).sort((a,b) => a-b)
        assert((high+.05)/(low+.05) >= 3, selector)
      }
    }
  }
})

test('medium stationery: paper texture preserves stamp, highlight, day and progress contrast', () => {
  const mix = (fg, bg, a) => fg.map((v,i) => v*a + bg[i]*(1-a))
  const check = (label, fg, bg, minimum) => {
    const [low,high] = [fg,bg].map(luminance).sort((a,b) => a-b)
    const ratio = (high+.05)/(low+.05)
    assert(ratio >= minimum, label+' contrast '+ratio.toFixed(2))
  }
  const themes = CSS.split('\n').filter(line => line.includes('--nt-paper:'))
  assert.equal(themes.length, 5)
  assert.equal(themes.slice(0,2).flatMap(line => line.match(/#[A-F0-9]{6}/g)).length,65)
  const cardAlpha = Number(CSS.match(/\.nt-card,\.nt-tl,[^}]+background:rgba\(var\(--nt-card-rgb\),([.0-9]+)/)[1])
  const stripe = selector => Number(CSS.split('\n').find(line => line.startsWith(selector+'{'))
    .match(/rgba\(255,255,255,([.0-9]+)\)/)[1])
  for (const theme of themes) {
    const rgb = name => theme.match(new RegExp('--nt-'+name+':#([A-F0-9]{6})'))[1].match(/../g).map(v=>parseInt(v,16))
    function layer(name) {
      const match = theme.match(new RegExp('--nt-'+name+':[^;]*?rgba\\((\\d+),(\\d+),(\\d+),([.0-9]+)\\)'))
      assert(match,'Missing '+name)
      const [,r,g,b,a] = match.map(Number)
      return bg => mix([r,g,b],bg,a)
    }
    const dots = layer('dot-grid'), highlight = layer('hl-bg'), panel = layer('panel-bg')
    assert.match(theme,/--nt-tape-bg:rgba\(/)
    assert.match(CSS,/\.nt-stamp\{[^}]+background:[^;]+var\(--nt-paper\)/)
    const tint = Number(CSS.match(/--nt-stamp-rgb\),([.0-9]+)/)[1])
    for (const color of ['red','blue','green']) {
      check(color+' stamp',rgb(color+'-ink'),mix(rgb(color),rgb('paper'),tint),4.5)
    }
    const white = [255,255,255]
    assert.match(CSS,/\.nt-chip-dec\{[^}]*color:var\(--nt-ink-2\)/)
    for (const bg of [rgb('paper-2'),rgb('paper-3'),rgb('hover'),panel(white),panel([0,0,0])]) {
      for (const surface of [bg,dots(bg)]) {
        check('chip decimals',rgb('ink-2'),surface,4.5)
        check('chip integer',rgb('ink'),surface,4.5)
        check('chip integer feedback',rgb('ink'),highlight(surface),4.5)
      }
    }
    const edgeAlpha = Number(theme.match(/--nt-timeline-edge:rgba\(var\(--nt-line-rgb\),([.0-9]+)/)[1])
    const edge = mix(rgb('line'),rgb('timeline-bg'),edgeAlpha)
    check('timeline edge',rgb('green'),edge,3)
    check('timeline edge at highlight',mix(white,rgb('green'),stripe('.nt-tl-seg.work')),edge,3)
    check('striped progress',mix(white,rgb('green'),stripe('.nt-fill')),rgb('progress-bg'),3)
    for (const host of [white,[0,0,0]]) for (const paper of [panel(host),dots(panel(host))]) {
      const card = mix(rgb('card'),paper,cardAlpha)
      check('highlight',rgb('ink'),highlight(card),7)
      check('striped day',mix(white,rgb('green'),stripe('.nt-day.done')),card,3)
      check('day outline',rgb('line'),card,3)
    }
  }
})

test('stationery audit: preview, sample and feedback text stay legible over dotted paper', () => {
  const rule = selector => CSS.split('\n').find(line => line.startsWith(selector+'{'))
  const tint = (selector, name) => {
    const match = rule(selector).match(new RegExp('(?:--nt-(?:pv|sample)-tint|background):rgba\\(var\\(--nt-'+name+'-rgb\\),([.0-9]+)\\)'))
    assert(match,selector+' needs a '+name+' tint')
    return Number(match[1])
  }
  for (const selector of ['.nt-pv','.nt-sample']) {
    assert.match(rule(selector),/background:linear-gradient\([^;]+,\s*var\(--nt-paper\)/,selector)
  }
  assert.match(rule('.nt-privacy-error,.nt-save-bar'),/background:var\(--nt-paper\)/)
  for (const theme of CSS.split('\n').filter(line => line.includes('--nt-paper:'))) {
    const rgb = name => theme.match(new RegExp('--nt-'+name+':#([A-F0-9]{6})'))[1].match(/../g).map(v=>parseInt(v,16))
    const mix = (color,a,base=rgb('paper')) => rgb(color).map((c,i) => c*a+base[i]*(1-a))
    const check = (selector,bg) => {
      const fg = rule(selector).match(/color:var\(--nt-([\w-]+)\)/)[1]
      const [lo,hi] = [rgb(fg),bg].map(luminance).sort((a,b)=>a-b)
      const ratio = (hi+.05)/(lo+.05)
      assert(ratio>=4.5,selector+' contrast '+ratio.toFixed(2))
    }
    for (const selector of ['.nt-pv','.nt-form>.nt-pv:not(.nt-impact)']) {
      const bg = mix('blue',tint(selector,'blue'))
      for (const text of ['.nt-pv-k','.nt-pv-title','.nt-pv-warn']) check(text,bg)
      check('.nt-pv-badge',mix('gold',tint('.nt-pv-badge','gold'),bg))
    }
    check('.nt-sample',mix('orange',tint('.nt-sample','orange')))
    for (const text of ['.nt-hint','.nt-err']) check(text,rgb('paper'))
  }
})

test('mecha theme: config, theme resolver, locales and scoped cockpit contrast', () => {
  assert.deepEqual(THEMES, ['auto', 'light', 'dark', 'mecha', 'glass', 'glass-light', 'glass-dark'])
  assert.equal(resolveTheme('mecha', false), 'mecha')
  assert.equal(resolveTheme('mecha', true), 'mecha')
  assert.equal(resolveTheme('auto', false), 'light')
  assert.equal(resolveTheme('auto', true), 'dark')
  const merged = mergeCfg(cloneDefaults(), { theme: 'mecha' })
  assert.equal(merged.theme, 'mecha')
  const snap = configSnapshot({ ...cloneDefaults(), onboard: 'done', theme: 'mecha' }, 2, null, new Date(2026, 11, 2))
  assert.equal(snap.state, 'valid')
  assert.equal(snap.cfg.theme, 'mecha')
  for (const lang of ['zh', 'en']) {
    assert(tr(lang, 'themeMecha'))
    assert(tr(lang, 'fbThemeMecha'))
  }
  const mecha = CSS.split('\n').find(line => line.includes('[data-nt="mecha"]{color-scheme:dark;'))
  assert(mecha, 'mecha theme token line missing')
  assert.match(CSS, /\[data-nt="mecha"\] \.nt-hero::before\{/)
  assert.match(CSS, /\[data-nt="mecha"\] \.nt-hero-top\{/)
  assert.match(CSS, /\[data-nt="mecha"\] \.nt-fill\{[^}]*#FF731F/)
  assert.match(CSS, /\[data-nt="mecha"\] :is\(\.nt-card,\.nt-tl,\.nt-meta,\.nt-sect,[^}]*clip-path:polygon\(12px 0/)
  // Active mecha section button text (#FFF4E8) on dark warm-orange glass tint must remain >= 4.5:1.
  const mix = (fg, bg, a) => fg.map((v,i) => v*a + bg[i]*(1-a))
  const tabBg = mix([255,96,20], [28,33,42], 0.32)
  const [lo, hi] = [[255,244,232], tabBg].map(luminance).sort((a,b) => a - b)
  assert((hi + 0.05) / (lo + 0.05) >= 4.5, 'mecha active tab contrast')
})
