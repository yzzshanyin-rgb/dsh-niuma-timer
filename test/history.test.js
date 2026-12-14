import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cloneDefaults } from '../src/core/config.js'
import { rosterFromLegacy } from '../src/core/roster-config.js'
import { allocatedMinor, observedDrafts, finalizeDraft } from '../src/core/history.js'
import { assessActivity, eligibleOvertime, recordDuration } from '../src/core/overtime-history.js'
import { wallTime, zonedInput } from '../src/ui/history-time.js'

const at = (day, hour = 0, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
function formal(extra = {}) {
  const cfg = { ...cloneDefaults(), onboard:'done', historyEnabled:true, ...extra }
  cfg.schedule = rosterFromLegacy(cfg)
  return { cfg, revision:7, state:'valid', authoritative:true }
}
const state = { generation:1, enabledSinceMs:at(7, 12), suppressed:[] }

test('HIS-T01/02/04/17 observes only current valid plans and distinguishes rest from missing', () => {
  assert.equal(observedDrafts(formal({historyEnabled:false}), state, at(7, 14), 'test').length, 0)
  const [draft] = observedDrafts(formal(), state, at(7, 14), 'test')
  assert.equal(draft.state,'draft')
  assert.equal(draft.plannedSeconds, 28800)
  assert.equal(draft.pendingAtMs, at(7, 18))
  assert.equal(draft.configRevision, 7)
  assert.equal(draft.zoneId, 'test')
  assert(!Object.hasOwn(draft, 'salary'))
  assert.equal(observedDrafts(formal(), state, at(7, 19), 'test').length, 0)
  const [rest] = observedDrafts(formal(), state, at(12, 12), 'test')
  assert.equal(rest.dayType, 'rest')
  assert.equal(rest.estimatedIncomeMinor, 0)
  assert.deepEqual(rest.intervals, [])
  assert.equal(observedDrafts(formal({salary:''}), state, at(7, 14), 'test').length, 0)
  assert.equal(observedDrafts(formal(), state, at(7, 11), 'test').length, 0)
  assert.equal(observedDrafts(formal(), { ...state, suppressed:['2026-12-07'] }, at(7,14), 'test').length, 0)
})

test('HIS-T03/04/06/18 finalization freezes the input and integer cents sum to the exact salary', () => {
  const [sample] = observedDrafts(formal(), state, at(7, 14), 'Asia/Shanghai')
  const later = finalizeDraft(sample, at(10, 10))
  assert.equal(later.state,'finalized')
  assert.equal(later.pendingAtMs,undefined)
  assert.equal(later.finalizedAtMs,at(7,18))
  assert.equal(later.zoneId, 'Asia/Shanghai')
  assert.equal(finalizeDraft(later,at(20,17)),later)
  const portions = Array.from({length:22},(_,i)=>allocatedMinor(1200000,22,i))
  assert.deepEqual(portions.slice(0,2),[54546,54546])
  assert.equal(portions.at(-1),54545)
  assert.equal(portions.reduce((a,b)=>a+b,0),1200000)
})

test('HIS-T13 corrections use the original zone and preserve an unchanged repeated-hour instant', () => {
  const zone = 'America/New_York'
  const earlier = Date.parse('2026-11-01T05:30:00Z')
  const later = Date.parse('2026-11-01T06:30:00Z')
  assert.equal(zonedInput(later,zone), '2026-11-01T01:30:00')
  assert.equal(wallTime('2026-11-01T01:30',zone), earlier)
  assert.equal(wallTime('2026-11-01T01:30',zone,later), later)
  assert.equal(wallTime('2026-03-08T02:30',zone), null)
  assert.equal(wallTime('2026-02-31T01:30',zone), null)
})

test('HIS-T08/09/11 only finished plans allow a start and wall shifts need manual confirmation', () => {
  const { cfg } = formal()
  assert.equal(eligibleOvertime(cfg, at(7, 17)),null)
  assert.equal(eligibleOvertime(cfg, at(7, 23,30)).serviceDate,'2026-12-07')
  const activity={serviceDate:'2026-12-07',state:'active',startedAtMs:at(7,23,30)}
  assert.equal(assessActivity(activity,cfg,at(8,1)), 'active')
  assert.equal(assessActivity(activity,cfg,at(8,9)), 'needsConfirmation')
  assert.equal(assessActivity(activity,cfg,at(7,20)), 'needsConfirmation')
  assert.equal(assessActivity(activity,cfg,at(8,1),true), 'needsConfirmation')
  assert.equal(recordDuration(at(7,23,30),at(8,1),at(8,1)),5400)
  assert.equal(recordDuration(at(7,23,30),at(7,23,30),at(8,1)),null)
  assert.equal(recordDuration(at(7,23,30),at(8,2),at(8,1)),null)
})

test('subsecond overtime cannot be confirmed and old unknown zones use UTC', () => {
  assert.equal(recordDuration(1000, 1999, 2000), null)
  assert.equal(recordDuration(1000, 2000, 2000), 1)
  const midnight = Date.parse('2026-12-11T00:00:00Z')
  assert.equal(zonedInput(midnight, 'Invalid/Old_Zone'), '2026-12-11T00:00:00')
  assert.equal(wallTime('2026-12-11T00:00', 'Invalid/Old_Zone'), midnight)
})

test('NT-06a archived plans, drafts and confirmed overtime have independent totals', async()=>{
  const {summarizeMonth}=await import('../src/core/history.js')
  const work={dayType:'work',state:'finalized',plannedSeconds:28800,estimatedIncomeMinor:52174}
  const rest={dayType:'rest',state:'finalized',plannedSeconds:0,finalizationReason:'manualKeep'}
  const rows=[work,rest,{...work,state:'draft'},{overtimeSeconds:59,overtimeCount:1},{overtimeSeconds:61,overtimeCount:1},{}]
  assert.deepEqual(summarizeMonth(rows,true),{archived:2,manual:1,drafts:1,plannedSeconds:28800,
    estimatedIncomeMinor:52174,overtimeSeconds:120,overtimeCount:2})
  assert.equal(summarizeMonth([rest],true).estimatedIncomeMinor,0)
  for(const amount of [undefined,NaN,1.5,Number.MAX_SAFE_INTEGER+1]) {
    assert(!('estimatedIncomeMinor' in summarizeMonth([...rows,{...work,estimatedIncomeMinor:amount}],true)))
  }
  assert(!('estimatedIncomeMinor' in summarizeMonth(rows,false)))
  assert(!('estimatedIncomeMinor' in summarizeMonth([],true)))
})
