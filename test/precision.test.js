import test from 'node:test'
import assert from 'node:assert/strict'
import { durTxt, progressText } from '../src/ui/format.js'
import { activityView, recordDuration } from '../src/core/overtime-history.js'
import { tr } from '../src/locale/strings.js'
import { compute } from '../src/core/income.js'
import { rosterFromLegacy } from '../src/core/roster-config.js'
import { cloneDefaults } from '../src/core/config.js'
import { nextClockTime } from '../src/core/reminder.js'

test('NT-02 seconds, capped progress and a fully paid trailing break',()=>{
  const T=key=>tr('zh',key)
  assert.equal(recordDuration(0,999,1000),null)
  assert.deepEqual([undefined,0,1,59,60,61,3661].map(n=>durTxt(n,T)),['—','0 秒','1 秒','59 秒','1 分','1 分','1 小时 1 分'])
  for(const breakStart of ['12:00','17:00']) {
    const cfg={...cloneDefaults(),breakStart}
    cfg.schedule=rosterFromLegacy(cfg)
    const at=(h,m,s=0)=>compute(cfg,new Date(2026,11,11,h,m,s))
    if (breakStart==='17:00') {
      assert.equal(at(17,30).status,'break')
      assert.equal(at(17,30).progress,1)
    }
    assert.equal(progressText(at(17,58)), '99')
    assert.equal(progressText(at(17,59,59),1),'99.9')
    assert.equal(progressText(at(18,0),1),'100.0')
  }
  const startedAtMs=new Date(2026,11,11,18,30,12).getTime()
  const cfg=cloneDefaults()
  cfg.schedule=rosterFromLegacy(cfg)
  assert.equal(activityView({startedAtMs},cfg,startedAtMs+6*3600000).key,'otActive')
  assert.equal(activityView({startedAtMs},cfg,startedAtMs+86400000).key,'otReview')
})

test('NT-04 no background banner retry, only an outstanding granted system lease',()=>{
  const now=new Date(2026,11,11,18,5).getTime()
  const cfg=cloneDefaults()
  cfg.notify.atEnd=true
  for (const schedule of [null,rosterFromLegacy(cfg)]) {
    const next=(options,presented=new Set())=>nextClockTime(now,{...cfg,schedule},false,false,true,presented,
      {foreground:false,enabled:true,...options})-now
    assert.equal(next({}),60000)
    const competing=new Set(['2026-12-11:system:atEnd'])
    assert.equal(next({granted:true}),60000)
    assert.equal(next({granted:true,competing}),15000)
    assert.equal(next({granted:true,competing},competing),60000)
    assert.equal(next({granted:true,competing,enabled:false}),60000)
  }
})
