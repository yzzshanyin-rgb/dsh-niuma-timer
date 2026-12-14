import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseLocalDate, addDays } from '../src/core/date.js'
import { rosterFromLegacy, normalizeIntervals, normalizeRoster, weekFor } from '../src/core/roster-config.js'
import { resolveDay, timelineAt, monthPlan, findRosterConflict, dueReminders } from '../src/core/roster.js'
import { compute } from '../src/core/income.js'
import { cloneDefaults } from '../src/core/config.js'

const day = (key, hour = 12, minute = 0) => {
  const date = parseLocalDate(key)
  date.setHours(hour, minute, 0, 0)
  return date
}
const segment = (start, end, endDayOffset = 0, startDayOffset = 0) => ({ start, end, endDayOffset, startDayOffset })
const base = () => rosterFromLegacy(cloneDefaults())

test('SCH-T01–02 weekly sets and alternating direction use local calendar dates', () => {
  const policy = base()
  assert.deepEqual(Array.from({ length: 7 }, (_, i) => resolveDay(policy, addDays('2026-12-07', i)).kind),
    ['work', 'work', 'work', 'work', 'work', 'rest', 'rest'])
  const single = { ...policy, weekA: [1, 2, 3, 4, 5, 7] }
  assert.equal(resolveDay(single, '2026-12-12').kind, 'rest')
  assert.equal(resolveDay(single, '2026-12-13').kind, 'work')
  const alternate = { ...policy, pattern: 'alternating', anchorMonday: '2026-12-07', weekA: [1, 2, 3, 4, 5, 6], weekB: [1, 2, 3, 4, 5] }
  assert.deepEqual(['2026-12-05', '2026-12-12', '2026-12-19', '2026-12-26'].map(key => resolveDay(alternate, key).kind),
    ['rest', 'work', 'rest', 'work'])
  assert.equal(weekFor(alternate, '2026-12-07'), alternate.weekA)
  assert.equal(normalizeRoster({ ...alternate, anchorMonday: '2026-12-08' }).issue, 'scheduleAnchor')
})

test('SCH-T03–04 official CN calendars fall back outside coverage and manual overrides win', () => {
  const policy = { ...base(), holiday: { enabled: true, region: 'CN' } }
  assert.equal(resolveDay(policy, '2026-01-02').source, 'holiday')
  assert.equal(resolveDay(policy, '2026-01-04').source, 'makeupWorkday')
  assert.equal(resolveDay({ ...policy, dateOverrides: { '2026-01-02': { kind: 'work' } } }, '2026-01-02').source, 'manual')
  assert.equal(resolveDay({ ...policy, holiday: { enabled: false } }, '2026-01-02').kind, 'work')
  assert.equal(resolveDay(policy, '2027-02-05').source, 'holiday')
  assert.equal(resolveDay(policy, '2028-01-03').missingHolidayYear, true)
})

test('SCH-T05–07 splits intervals, owns overnight pay by start date and keeps reminder key after midnight', () => {
  const cfg = cloneDefaults()
  const lunch = timelineAt(base(), day('2026-12-07', 12, 30))
  assert.equal(lunch.worked, 10800)
  assert.equal(lunch.ratio, .375)
  const overnight = { ...base(), dateOverrides: { '2026-12-31': { kind: 'custom',
    intervals: [segment('22:00', '02:00', 1), segment('03:00', '06:00', 1, 1)] } } }
  const now = day('2027-01-01', 2, 30)
  assert.equal(timelineAt(overnight, now).worked, 14400)
  assert.equal(timelineAt(overnight, now).serviceDate, '2026-12-31')
  assert.equal(timelineAt(overnight, day('2027-01-01', 5, 59)).planned, 25200)
  const atEnd = day('2027-01-01', 6)
  assert.equal(timelineAt(overnight, atEnd).serviceDate, '2027-01-01')
  assert.equal(timelineAt(overnight, atEnd).previous.serviceDate, '2026-12-31')
  assert.equal(compute({ ...cfg, schedule: overnight }, now).serviceDate, '2026-12-31')
  assert.equal(compute({ ...cfg, schedule: overnight }, atEnd).monthEarn, 0)
  assert.deepEqual(dueReminders(overnight, { atEnd: true }, atEnd).map(({ day, kind }) => [day, kind]), [['2026-12-31','atEnd']])
  assert.equal(dueReminders(overnight, { atEnd: true }, day('2027-01-01', 7, 1)).length, 0)
})

test('SCH-T08 rejects invalid, zero, overlapping, and adjacent overnight shifts', () => {
  for (const intervals of [[segment('24:00','03:00',1)], [segment('03:00','03:00')], [segment('03:00','04:00',1,1)],
    [segment('11:00','12:00'),segment('11:30','12:30')], [segment('22:00','23:00',1)]]) {
    assert.equal(normalizeIntervals(intervals), null)
  }
  assert(normalizeIntervals([segment('13:00','18:00'),segment('09:00','13:00')]))
  const policy = { ...base(), dateOverrides: {
    '2026-12-07': { kind: 'custom', intervals: [segment('22:00','06:00',1)] },
    '2026-12-08': { kind: 'custom', intervals: [segment('05:00','15:00')] },
  }}
  const conflict = findRosterConflict(policy, '2026-12-01')
  assert.deepEqual(conflict.days, ['2026-12-07','2026-12-08'])
  assert(timelineAt(policy, day('2026-12-08',5,30)).scheduleIssue)
})

test('SCH-T11 pays equally at completion for four and eight scheduled hours', () => {
  const cfg = cloneDefaults()
  const schedule = { ...base(), weekdayIntervals: { 1: [segment('09:00', '13:00')] } }
  const a = compute({ ...cfg, schedule }, day('2026-12-07',18))
  const b = compute({ ...cfg, schedule }, day('2026-12-08',18))
  assert.equal(a.todayEarn, b.todayEarn)
  assert.equal(a.hourPay, 2 * b.hourPay)
  assert(a.monthEarn <= cfg.salary)
  assert.equal(monthPlan(schedule, '2026-12-07').total, a.totalWorkdays)
})

test('SCH-T12 DST converts gaps forward, chooses earlier repeated wall time and measures actual seconds', () => {
  const prior = process.env.TZ
  process.env.TZ = 'America/New_York'
  try {
    const policy = { ...base(), dateOverrides: {
      '2026-03-08': { kind: 'custom', intervals: [segment('02:00','04:00')] },
      '2026-11-01': { kind: 'custom', intervals: [segment('01:00','03:00')] },
    }}
    assert.equal(resolveDay(policy, '2026-03-08').planned, 3600)
    assert.equal(resolveDay(policy, '2026-11-01').planned, 10800)
    const zero = { ...policy, dateOverrides: { '2026-03-08': { kind: 'custom', intervals: [segment('02:00','03:00')] } } }
    assert.equal(resolveDay(zero, '2026-03-08').scheduleIssue, 'scheduleDst')
  } finally {
    if (prior) process.env.TZ = prior
    else delete process.env.TZ
  }
})

test('NT-04 Jan 31 makeup shift owns income and both reminder windows across February',async()=>{
  const { observedDrafts,finalizeDraft }=await import('../src/core/history.js')
  const schedule=base()
  schedule.holiday.enabled=true
  schedule.weekdayIntervals[7]=[segment('22:00','06:00',1)]
  const cfg={...cloneDefaults(),historyEnabled:true,schedule}
  const at=day('2027-02-01',5,55)
  const end=day('2027-02-01',6).getTime()
  const date='2027-01-31'
  assert.equal(resolveDay(schedule,date).source,'makeupWorkday')
  assert.equal(compute(cfg,at).serviceDate,date)
  for (const [offset,expected] of [[-300001,null],[-300000,'preEnd'],[0,'atEnd'],[3600000,'atEnd'],[3600001,null]]) {
    const due=dueReminders(schedule,{preEnd:true,atEnd:true,lead:5},new Date(end+offset))
    assert.deepEqual(due.map(item=>[item.day,item.kind]),expected?[[date,expected]]:[])
  }
  const [row]=observedDrafts({cfg,revision:1,state:'valid',authoritative:true},
    {generation:1,enabledSinceMs:at.getTime(),suppressed:[]},at.getTime(),'Asia/Shanghai')
  assert.equal(row.date,date)
  assert.equal(finalizeDraft(row,end-1).state,'draft')
  const done=finalizeDraft(row,end)
  assert.equal(done.state,'finalized')
  assert.equal(finalizeDraft(done,end+1),done)
})
