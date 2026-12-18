import assert from 'node:assert/strict'
import { test } from 'node:test'
import { currency } from '../src/ui/format.js'
import { splitAmount } from '../src/ui/components/chip.js'
import { cloneDefaults } from '../src/core/config.js'
import { compute } from '../src/core/income.js'
import { timelineOf } from '../src/core/schedule.js'
import { timelineAt } from '../src/core/roster.js'
import { rosterFromLegacy, normalizeIntervals } from '../src/core/roster-config.js'
import { chipPhase, phaseBadge } from '../src/ui/chip-phase.js'
import { tr } from '../src/locale/strings.js'

test('A01 amounts use the displayed rounding, grouping and arbitrary-length integer', () => {
  for (const [raw,whole] of [[0,0n],[9.99,9n],[9.999,10n],[999.99,999n],[1000,1000n],[1e21,10n**21n]]) {
    const text=currency(raw)
    const parts=splitAmount(text)
    assert.equal(parts.integer+parts.decimal,text)
    assert.equal(parts.whole,whole)
    assert.match(parts.decimal,/^\.\d\d$/)
  }
  assert.equal(splitAmount(currency(null)),null)
})

function phaseAt(cfg, time, day=11) {
  const now=new Date('2026-12-'+day+'T'+time)
  const tl=cfg.schedule ? timelineAt(cfg.schedule,now) : timelineOf(cfg,now)
  return chipPhase(tl,compute(cfg,now,tl).status,now.getTime())
}

function expectPhase(cfg,time,kind,minutes,day) {
  const result=phaseAt(cfg,time,day)
  if(!kind) return assert.equal(result,null,time)
  assert.deepEqual([result.kind,result.minutes],[kind,minutes],time)
}

test('B01 simple and migrated schedules share break edges, including pauses at either end',()=>{
  for(const migrated of [false,true]){
    function plan(patch={}) {
      const cfg={...cloneDefaults(),...patch}
      return migrated ? {...cfg,schedule:rosterFromLegacy(cfg)} : cfg
    }
    const cfg=plan()
    for(const args of [
      ['08:59'],['09:00','lunch',180],['11:30','lunch',30],['11:59','lunch',1],
      ['11:59:01','lunch',0],['12:00','resume',60],['12:59:01','resume',0],
      ['13:00','end',300],['17:59:01','end',0],['18:00']
    ]) expectPhase(cfg,...args)
    expectPhase(plan({salary:''}),'11:30','lunch',30)
    expectPhase(plan({breakMin:0}),'11:30','end',390)
    expectPhase(plan({breakStart:'09:00'}),'09:15','resume',45)
    expectPhase(plan({breakStart:'17:00'}),'16:30','lunch',30)
    expectPhase(plan({breakStart:'17:00'}),'17:30')
    expectPhase(cfg,'10:00',null,null,12)
  }
})

function custom(entries) {
  const cfg=cloneDefaults()
  cfg.schedule={...rosterFromLegacy(cfg),simple:null,defaultIntervals:normalizeIntervals(
    entries.map(([start,end,startDayOffset=0,endDayOffset=0])=>({start,end,startDayOffset,endDayOffset})))}
  return cfg
}

test('B02 adjacent segments share their run, gaps alternate with resumption',()=>{
  const cfg=custom([['09:00','10:00'],['10:00','11:00'],['11:30','14:00'],['15:00','18:00']])
  assert.equal(phaseAt(cfg,'09:59').run,phaseAt(cfg,'10:00').run)
  for(const args of [
    ['09:59','break',61],['10:30','break',30],['11:15','resume',15],
    ['13:30','break',30],['14:30','resume',30],['16:00','end',120]
  ]) expectPhase(cfg,...args)
})

test('B03 overnight gaps remain anchored to the service date',()=>{
  const cfg=custom([['22:00','01:00',0,1],['01:30','06:00',1,1]])
  expectPhase(cfg,'00:30','break',30,12)
  expectPhase(cfg,'01:10','resume',20,12)
  expectPhase(cfg,'05:30','end',30,12)
  expectPhase(cfg,'06:00',null,null,12)
})

test('B04 phase labels preserve the target below one minute in both languages',()=>{
  for(const lang of ['zh','en']){
    const T=(key,vars)=>tr(lang,key,vars)
    for(const kind of ['lunch','break','resume','end']){
      const {label,content}=phaseBadge(kind,0,T)
      assert(content.includes(lang==='zh'?'<1分':'<1m'))
      assert(label.includes(T('underMinute')))
      assert(!label.includes('undefined'))
    }
    assert.equal(phaseBadge('end',300,T).content,lang==='zh'?'距下班 5小时':'End in 5h')
  }
})
