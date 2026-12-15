import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cloneDefaults, configSnapshot } from '../src/core/config.js'
import { mergeConfigPatch, patchConflicts, persistedConfig, rosterSnapshot } from '../src/services/roster-config-store.js'
import { compute } from '../src/core/income.js'

const now = new Date(2026, 11, 7, 14)
const legacy = () => ({ ...cloneDefaults(), salary: 12345.67, onboard: 'done', hideMoney: true,
  notify: { ...cloneDefaults().notify, preEnd: true }, overrides: { '2026-12-05':'work','2027-01-01':'rest' } })

test('SCH-T09 canonical storage keeps the legacy calculation, preferences and original overrides', () => {
  const old = legacy()
  const snapshot = rosterSnapshot(old, 3, JSON.stringify(old), now)
  const stored = persistedConfig(snapshot.cfg)
  assert.equal(stored.start, undefined)
  assert.equal(stored.overrides, undefined)
  assert.equal(stored.salary, old.salary)
  assert.equal(stored.hideMoney, true)
  assert.equal(stored.notify.preEnd, true)
  assert.deepEqual(stored.schedule.dateOverrides, { '2026-12-05': { kind:'work' }, '2027-01-01': { kind:'rest' } })
  const reread = rosterSnapshot(stored, 4, JSON.stringify(stored), now)
  assert.equal(reread.state, 'valid')
  const before = compute(old, now)
  const after = compute(reread.cfg, now)
  for (const key of ['worked','netSec','todayEarn','monthEarn','totalWorkdays','status']) assert.equal(after[key], before[key], key)
  assert.equal(rosterSnapshot({ ...old, end: 'bad' }, 3, 'original', now).state, 'invalid')
  assert.equal(rosterSnapshot({ ...stored, schedule: { ...stored.schedule, version: 2 } }, 3, 'original', now).state, 'unsupported')
  assert.equal(configSnapshot({ ...old, salary: 'bad' }, 3, 'original', now).state, 'invalid')
})

test('SCH-T10–13 patch conflicts are atomic by roster and independent by date', () => {
  const base = rosterSnapshot(legacy(), 3, null, now).cfg
  const first = mergeConfigPatch(base, { overrides: { '2026-12-15': 'rest' } }, now).cfg
  const different = { overrides: { '2026-12-16': { kind:'work' } } }
  assert.deepEqual(patchConflicts(first, base, different), [])
  const after = mergeConfigPatch(first, different, now).cfg
  assert.deepEqual(patchConflicts(after, base, { overrides: { '2026-12-15': 'work' } }), ['overrides.2026-12-15'])
  assert.deepEqual(patchConflicts(after, base, { overrides: { '2026-12-15': { kind:'rest' } } }), [])
  const removed = mergeConfigPatch(after, { overrides: { '2026-12-05': null, '2026-12-15': null, '2026-12-16': null } }, now).cfg
  assert.deepEqual(removed.schedule.dateOverrides, { '2027-01-01': { kind:'rest' } })
  const changed = mergeConfigPatch(base, { schedule: { ...base.schedule, weekA: [1,2,3] } }, now).cfg
  assert.deepEqual(patchConflicts(changed, base, { schedule: { ...base.schedule, weekA: [1,2] } }), ['schedule'])
})

test('weekly rosters ignore an old alternating anchor and accept an omitted zero-break start', () => {
  const { cfg } = rosterSnapshot(legacy(), 3, null, now)
  for (const breakStart of [undefined, 'bad', '12:30']) {
    const schedule = { ...cfg.schedule, anchorMonday:'2026-12-08',
      simple:{ start:'09:00', end:'18:00', breakMin:0, breakStart } }
    const merged = mergeConfigPatch(cfg, { schedule }, now)
    assert.equal(merged.issue, undefined)
    assert.equal(merged.cfg.schedule.anchorMonday, '')
    assert.equal(merged.cfg.schedule.simple.breakStart, breakStart === '12:30' ? breakStart : '')
    assert.equal(rosterSnapshot(persistedConfig(merged.cfg), 4, null, now).state, 'valid')
    const alternating = { ...schedule, pattern:'alternating' }
    assert.equal(mergeConfigPatch(cfg, { schedule:alternating }, now).issue, 'scheduleAnchor')
  }
})

test('NT-05 normalized net patches keep unrelated rules and dates out of a save',async()=>{
  const { scheduleDraft }=await import('../src/core/schedule-draft.js')
  const { draftOf,cloneDefaults }=await import('../src/core/config.js')
  const { rosterFromLegacy }=await import('../src/core/roster-config.js')
  const cfg={...cloneDefaults(),onboard:'done'}
  cfg.schedule=rosterFromLegacy(cfg)
  const base={cfg,state:'valid'}
  const draft=draftOf(cfg)
  const project=changes=>scheduleDraft(base,{...draft,...changes},new Date(2026,11,11))
  assert(!project({salary:'12000.00'}).dirty)
  assert.deepEqual(project({salary:'20000'}).patch,{salary:20000})
  assert.deepEqual(project({dates:{'2026-12-17':{kind:'rest'}}}).patch,{overrides:{'2026-12-17':{kind:'rest'}}})
  assert(!project({dates:{'2026-12-17':null}}).dirty)
  assert.deepEqual(Object.keys(project({end:'17:00'}).patch),['schedule'])
  const invalid=project({dates:{'2026-12-17':{kind:'custom',intervals:[{start:'09:00',end:'12:00'},{start:'11:00',end:'16:00'}]}}})
  assert(invalid.dirty)
  assert.equal(invalid.error.date,'2026-12-17')
  assert.equal(invalid.error.row,2)
})

test('simple schedule errors identify the field and bad pay preserves calendar edits',async()=>{
  const {scheduleDraft}=await import('../src/core/schedule-draft.js')
  const {draftOf,cloneDefaults}=await import('../src/core/config.js')
  const {rosterFromLegacy}=await import('../src/core/roster-config.js')
  const cfg=cloneDefaults()
  cfg.schedule=rosterFromLegacy(cfg)
  const project=values=>scheduleDraft({cfg},{...draftOf(cfg),...values})
  assert.equal(project({end:'08:00'}).error.issue,'errOrder')
  assert.equal(project({breakMin:''}).error.issue,'errBreakMin')
  const model=project({salary:'',end:'17:00'})
  assert.equal(model.error.issue,'errSalary')
  assert.equal(model.patch.schedule.simple.end,'17:00')
})
