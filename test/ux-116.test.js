import assert from 'node:assert/strict'
import test from 'node:test'
import { compute } from '../src/core/income.js'
import { addDays, parseLocalDate } from '../src/core/date.js'
import { monthPlan, timelineAt } from '../src/core/roster.js'
import { rosterFromLegacy } from '../src/core/roster-config.js'
import { tr } from '../src/locale/strings.js'
import { monthWorkdayProgress } from '../src/ui/format.js'
import { buildHistoryCsv, csvCell } from '../src/ui/history-export.js'
import { findNextWorkday, NEXT_WORKDAY_MAX_DAYS } from '../src/ui/next-workday.js'

const Tzh = (key, vars) => tr('zh', key, vars)
const Ten = (key, vars) => tr('en', key, vars)

function rosterCfg(overrides = {}) {
  const legacy = { salary: 12000, start: '09:00', end: '18:00', breakStart: '12:00', breakMin: 60, overrides: {} }
  const base = rosterFromLegacy(legacy)
  return {
    ...legacy,
    schedule: { ...base, ...overrides },
  }
}

test('U02 monthWorkdayProgress counts working, off, rest, completion and guards issues', () => {
  assert.deepEqual(
    monthWorkdayProgress({ status: 'working', doneDays: 8, totalWorkdays: 23, incomeIssue: '' }, { scheduleIssue: '' }),
    { done: 8, total: 23, left: 15 }
  )
  assert.deepEqual(
    monthWorkdayProgress({ status: 'off', doneDays: 8, totalWorkdays: 23, incomeIssue: '' }, { scheduleIssue: '' }),
    { done: 9, total: 23, left: 14 }
  )
  assert.deepEqual(
    monthWorkdayProgress({ status: 'off', doneDays: 22, totalWorkdays: 23, incomeIssue: '' }, { scheduleIssue: '' }),
    { done: 23, total: 23, left: 0 }
  )
  assert.deepEqual(
    monthWorkdayProgress({ status: 'rest', doneDays: 10, totalWorkdays: 23, incomeIssue: '' }, { scheduleIssue: '' }),
    { done: 10, total: 23, left: 13 }
  )
  assert.equal(monthWorkdayProgress({ status: 'working', doneDays: 0, totalWorkdays: 0, incomeIssue: 'pvZeroDays' }, { scheduleIssue: '' }), null)
  assert.equal(monthWorkdayProgress({ status: 'invalid', doneDays: 0, totalWorkdays: 20, incomeIssue: '' }, { scheduleIssue: 'scheduleConflict' }), null)
  // P1-5: month-level conflict/DST marks incomeIssue='scheduleUnavailable' even when today's tl.scheduleIssue is ''
  assert.equal(monthWorkdayProgress({ status: 'working', doneDays: 5, totalWorkdays: 20, incomeIssue: 'scheduleUnavailable' }, { scheduleIssue: '' }), null)
})

test('U02 monthWorkdayProgress aligns with compute() across regular and overnight service months', () => {
  const cfg = rosterCfg({
    simple: null,
    defaultIntervals: [{ start: '22:00', startDayOffset: 0, end: '06:00', endDayOffset: 1 }],
  })
  // 2026-12-01 02:00 belongs to overnight shift starting 2026-11-30 (November's last workday)
  const at = new Date(2026, 11, 1, 2, 0, 0)
  const tl = timelineAt(cfg.schedule, at)
  assert.equal(tl.serviceDate, '2026-11-30')
  const cal = monthPlan(cfg.schedule, tl.serviceDate)
  const r = compute(cfg, at, tl, cal)
  const progress = monthWorkdayProgress(r, tl)
  assert.equal(r.status, 'working')
  assert.deepEqual(progress, { done: cal.elapsed, total: cal.total, left: cal.total - cal.elapsed })
  assert.equal(progress.left, 1)
})

test('U03 findNextWorkday handles roster weekends, tomorrow, CN makeup workdays, boundaries and guards', () => {
  const cfg = rosterCfg()
  // Friday 2026-12-11 -> Monday 2026-12-14
  assert.deepEqual(findNextWorkday(cfg, '2026-12-11', '2026-12-11'), {
    date: '2026-12-14',
    offset: 3,
    daysFromToday: 3,
    weekday: 1,
    startTime: '09:00',
    nextDay: false,
    makeup: false,
  })
  // Thursday 2026-12-10 -> Tomorrow Friday 2026-12-11
  assert.equal(findNextWorkday(cfg, '2026-12-10', '2026-12-10').daysFromToday, 1)

  // Official CN holiday + makeup workday: 2026-09-18 (Fri) -> 2026-09-20 (Sun makeupWorkday)
  const holidayCfg = rosterCfg({ holiday: { region: 'CN', enabled: true } })
  assert.deepEqual(findNextWorkday(holidayCfg, '2026-09-18', '2026-09-18'), {
    date: '2026-09-20',
    offset: 2,
    daysFromToday: 2,
    weekday: 7,
    startTime: '09:00',
    nextDay: false,
    makeup: true,
  })
  // Official holiday skip: 2026-01-01..03 holiday -> 2026-01-04 (Sun makeupWorkday)
  assert.equal(findNextWorkday(holidayCfg, '2026-01-01', '2026-01-01').date, '2026-01-04')
  assert.equal(findNextWorkday(holidayCfg, '2026-01-01', '2026-01-01').makeup, true)

  // Scanning into uncovered holiday year (2028) returns null instead of guessing by weekday
  assert.equal(findNextWorkday(holidayCfg, '2027-12-31', '2027-12-31'), null)

  // 31-day window boundary: 31st day hits, 32nd day returns null
  const customRest = rosterCfg({ weekA: [], weekB: [], dateOverrides: {} })
  const day31 = addDays('2026-05-01', NEXT_WORKDAY_MAX_DAYS)
  const day32 = addDays('2026-05-01', NEXT_WORKDAY_MAX_DAYS + 1)
  assert.equal(findNextWorkday({ ...customRest, schedule: { ...customRest.schedule, dateOverrides: { [day31]: { kind: 'work' } } } }, '2026-05-01').date, day31)
  assert.equal(findNextWorkday({ ...customRest, schedule: { ...customRest.schedule, dateOverrides: { [day32]: { kind: 'work' } } } }, '2026-05-01'), null)

  // Candidate workday with scheduleConflict stops and returns null (never silently skips broken day)
  const conflictCfg = rosterCfg({
    simple: null,
    defaultIntervals: [{ start: '22:00', startDayOffset: 0, end: '10:00', endDayOffset: 1 }],
    dateOverrides: {
      '2026-12-14': { kind: 'custom', intervals: [{ start: '09:00', startDayOffset: 0, end: '18:00', endDayOffset: 0 }] },
      '2026-12-13': { kind: 'custom', intervals: [{ start: '22:00', startDayOffset: 0, end: '10:00', endDayOffset: 1 }] },
    },
  })
  assert.equal(findNextWorkday(conflictCfg, '2026-12-12', '2026-12-12'), null)
})

test('U03 findNextWorkday legacy config uses Date for getDayType and truthy scheduleIssue', () => {
  const legacy = {
    salary: 12000,
    start: '08:30',
    end: '17:30',
    breakStart: '12:00',
    breakMin: 60,
    overrides: { '2026-12-12': 'work', '2026-12-14': 'rest' },
  }
  assert.deepEqual(findNextWorkday(legacy, '2026-12-11', '2026-12-11'), {
    date: '2026-12-12',
    offset: 1,
    daysFromToday: 1,
    weekday: 6,
    startTime: '08:30',
    nextDay: false,
    makeup: false,
  })
  // Invalid legacy config returns null (scheduleIssue is non-empty string, not null)
  assert.equal(findNextWorkday({ ...legacy, start: '' }, '2026-12-11', '2026-12-11'), null)
  assert.equal(findNextWorkday({ ...legacy, start: '18:00', end: '09:00' }, '2026-12-11', '2026-12-11'), null)
  assert(parseLocalDate('2026-12-11') instanceof Date)
})

test('U04 buildHistoryCsv exports BOM+CRLF, 7 day-aggregated columns, filters empty rows and redacts privacy', () => {
  const monthData = {
    month: '2026-12',
    moneyAllowed: true,
    rows: [
      { date: '2026-12-01', dayType: 'work', state: 'finalized', plannedSeconds: 28800, finalizationReason: 'shiftEnded', estimatedIncomeMinor: 52174, overtimeSeconds: 90, overtimeCount: 1 },
      { date: '2026-12-02', dayType: 'rest', state: 'finalized', plannedSeconds: 0, finalizationReason: 'midnight', estimatedIncomeMinor: 0, overtimeSeconds: 0, overtimeCount: 0 },
      { date: '2026-12-03', dayType: 'work', state: null, plannedSeconds: 0, finalizationReason: null, overtimeSeconds: 1800, overtimeCount: 2 },
      { date: '2026-12-04', dayType: 'work', state: null, plannedSeconds: 0, finalizationReason: null, overtimeSeconds: 0, overtimeCount: 0 },
    ],
  }
  const csvZh = buildHistoryCsv(monthData, { hideMoney: false, T: Tzh })
  assert(csvZh.startsWith('\uFEFF'))
  const lines = csvZh.slice(1).trimEnd().split('\r\n')
  assert.equal(lines.length, 4) // header + 3 non-empty rows (2026-12-04 filtered)
  assert.equal(lines[0], '日期,状态,类型,计划工时(分钟),估算收入(元),确认加班次数,确认加班(分钟)')
  assert.equal(lines[1], '2026-12-01,已归档,工作日,480,521.74,1,1.50')
  assert.equal(lines[2], '2026-12-02,已归档,休息日,0,0.00,0,0')
  assert.equal(lines[3], '2026-12-03,未记录,,, ,2,30'.replace(' ', ''))

  // Privacy guard: when hideMoney=true (e.g. localMask/checking), NEVER read estimatedIncomeMinor
  let accessed = false
  const guardedRow = {
    date: '2026-12-01', dayType: 'work', state: 'finalized', plannedSeconds: 28800,
    finalizationReason: 'manualKeep', overtimeSeconds: 0, overtimeCount: 0,
    get estimatedIncomeMinor() { accessed = true; return 99999 },
  }
  const hiddenCsv = buildHistoryCsv({ month: '2026-12', moneyAllowed: true, rows: [guardedRow] }, { hideMoney: true, T: Ten })
  assert.equal(accessed, false)
  assert(!hiddenCsv.includes('999.99'))
  assert(hiddenCsv.includes('2026-12-01,Archived manually,Workday,480,Hidden,0,0'))

  // Also redacts when moneyAllowed is false even if hideMoney=false
  const disallowedCsv = buildHistoryCsv({ month: '2026-12', moneyAllowed: false, rows: [guardedRow] }, { hideMoney: false, T: Tzh })
  assert.equal(accessed, false)
  assert(disallowedCsv.includes('2026-12-01,手动封存,工作日,480,已隐藏,0,0'))

  // P2-2: 1-second confirmed overtime never rounds down to 0.00
  const shortOtCsv = buildHistoryCsv({
    month: '2026-12', moneyAllowed: true,
    rows: [{ date: '2026-12-05', dayType: 'work', state: null, plannedSeconds: 0, overtimeSeconds: 1, overtimeCount: 1 }],
  }, { hideMoney: false, checking: false, T: Tzh })
  assert(shortOtCsv.includes('2026-12-05,未记录,,, ,1,0.02'.replace(' ', '')))

  // P2-3: checking=true redacts even when hideMoney=false and moneyAllowed=true
  const checkingCsv = buildHistoryCsv({ month: '2026-12', moneyAllowed: true, rows: [guardedRow] }, { hideMoney: false, checking: true, T: Ten })
  assert.equal(accessed, false)
  assert(checkingCsv.includes('2026-12-01,Archived manually,Workday,480,Hidden,0,0'))

  // Formula injection protection only on string cells, not numeric/date literals
  assert.equal(csvCell('=HYPERLINK("http://x")', false), '"\'=HYPERLINK(""http://x"")"')
  assert.equal(csvCell('+cmd', false), "'+cmd")
  assert.equal(csvCell('-1+1', false), "'-1+1")
  assert.equal(csvCell('@SUM(A1)', false), "'@SUM(A1)")
  assert.equal(csvCell('2026-12-01', true), '2026-12-01')
  assert.equal(csvCell('521.74', true), '521.74')
})
