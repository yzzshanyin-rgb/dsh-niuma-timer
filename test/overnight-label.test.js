import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cloneDefaults } from '../src/core/config.js'
import { compute } from '../src/core/income.js'
import { timelineAt } from '../src/core/roster.js'
import { rosterFromLegacy } from '../src/core/roster-config.js'
import { tr } from '../src/locale/strings.js'
import { chipFields } from '../src/ui/components/chip.js'
import { estimateLabelKey } from '../src/ui/format.js'

test('overnight capsule labels identify the shift before and after its end without changing earnings', () => {
  const cfg = cloneDefaults()
  const schedule = { ...rosterFromLegacy(cfg), simple:null,
    defaultIntervals:[{ start:'22:00',end:'06:00',startDayOffset:0,endDayOffset:1 }] }
  const labels = []
  for (const date of [new Date(2026,11,7,23),new Date(2026,11,8,5,59),new Date(2026,11,8,6)]) {
    const tl = timelineAt(schedule,date)
    const result = compute({ ...cfg,schedule },date,tl)
    const text = (language,hidden) => chipFields({ ...cfg,hideMoney:hidden },result,'stIdle',false,
      (key,vars)=>tr(language,key,vars),()=>null,estimateLabelKey(tl)).items.find(item=>item.id==='amount')?.label
    assert.match(text('zh',false),/^本班预估 ¥/)
    assert.match(text('en',false),/^Shift est\. ¥/)
    assert.equal(text('zh',true),undefined)
    labels.push(result)
  }
  assert.equal(labels[1].serviceDate,'2026-12-07')
  assert.equal(labels[2].serviceDate,'2026-12-08')
  assert.equal(labels[2].todayEarn,0)
  assert(labels[2].monthEarn >= labels[1].monthEarn)
  assert.equal(estimateLabelKey(timelineAt(rosterFromLegacy(cfg),new Date(2026,11,7,14))),'chipLabel')
})

test('holiday coverage warns about missing years without requiring unpublished dates', async () => {
  const { missingCalendarYears } = await import('../scripts/check-holidays.mjs')
  const dates = { 2025:{}, 2026:{}, 2027:{} }
  assert.deepEqual(missingCalendarYears(dates,2026),[])
  assert.deepEqual(missingCalendarYears(dates,2027),[2028])
  assert.deepEqual(missingCalendarYears(dates,2028),[2028,2029])
})
