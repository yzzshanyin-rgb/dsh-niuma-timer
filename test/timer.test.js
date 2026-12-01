import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const marker = '    // ---------- plugin ----------'
assert(source.includes(marker))
let stored = null
const context = {
  window: { __ModuleLoader__: { load(module) { module.factory(() => ({ createElement() {} })) } } },
  localStorage: { getItem() { return stored } }
}
vm.runInNewContext(source.replace(marker,
  '    globalThis.timer = { cloneDefaults, compute, dayKey, money, readCfg, scheduleSignature, timelineOf, overtimeIsValid, CSS };\n' + marker), context)
const { cloneDefaults, compute, dayKey, money, readCfg, scheduleSignature, timelineOf, overtimeIsValid, CSS } = context.timer
const monday = (hour, minute = 0) => new Date(2026, 10, 30, hour, minute)

test('lunch boundaries reject a blank duration and lunch starting at closing', () => {
  const cfg = cloneDefaults()
  for (const [patch, issue] of [[{breakMin:''},'breakMin'],[{breakMin:' '},'breakMin'],[{breakStart:cfg.end},'break']]) {
    assert.equal(timelineOf({...cfg,...patch}, monday(14)).scheduleIssue, issue)
    assert.equal(compute({...cfg,...patch}, monday(14)).todayEarn, null)
  }
  assert.equal(timelineOf({...cfg,breakMin:0,breakStart:''}, monday(14)).planned, 9 * 3600)
  assert.equal(timelineOf(cfg, monday(14)).planned, 8 * 3600)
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
  const cfg = readCfg()
  assert.equal(cfg.salary, '')
  assert.equal(cfg.start, '')
  assert.equal(cfg.breakMin, '')
  assert.equal(cfg.end, '18:00')
  assert.equal(cfg.theme, 'dark')
  stored = JSON.stringify({ salary:'12000', start:'09:00', end:'18:00' })
  const legacy = readCfg()
  assert.equal(legacy.salary, 12000)
  assert.equal(legacy.breakMin, 60)
  assert.equal(compute(legacy, monday(14)).progress, 0.5)
})

test('overtime expires on rollover, schedule shortening or clock rollback', () => {
  const cfg = cloneDefaults()
  const confirmed = monday(18,10)
  const entry = { active:true, date:dayKey(confirmed), scheduleSignature:scheduleSignature(cfg,confirmed), confirmedAt:confirmed.toISOString() }
  assert(overtimeIsValid(entry,cfg,confirmed,compute(cfg,confirmed)))
  for (const [schedule, at] of [[cfg,monday(18)], [cfg,new Date(2026,11,1,18)], [{...cfg,end:'17:00'},confirmed]]) {
    assert.equal(overtimeIsValid(entry,schedule,at,compute(schedule,at)), false)
  }
})

test('large estimates use grouped digits rather than scientific notation', () => {
  assert.equal(money(1e21), '1,000,000,000,000,000,000,000.00')
})

function luminance(hex) {
  const parts = hex.match(/../g).map(byte => parseInt(byte, 16) / 255)
  return parts.map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
    .reduce((total, channel, index) => total + channel * [0.2126,0.7152,0.0722][index], 0)
}

test('text and boundary tokens meet audited contrast thresholds', () => {
  const themes = CSS.split('\n').filter(line => line.includes('--nt-paper:'))
  assert.equal(themes.length, 2)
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
