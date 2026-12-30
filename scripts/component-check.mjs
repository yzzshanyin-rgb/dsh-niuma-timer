import { test } from 'node:test'
import assert from 'node:assert/strict'
import { harness, scenario } from './mount-server.mjs'

test('NT-01 real slot: cold read, newer databases, privacy and independent retry',()=>harness(async (browser,url)=>{
  for (const reason of ['blocked','abort','throw','delay']) {
    await scenario(browser,url,async page=>{
      const legacy = await page.evaluate(async reason=>{
        const base=await timer.loadConfig(true)
        if ('raw' in base) throw Error('Unexpected raw')
        await timer.commitPatch({hideMoney:true,hidden:true},base.revision,base)
        const proto=IDBFactory.prototype
        const open=proto.open, transaction=IDBDatabase.prototype.transaction
        window.restore=()=>{ proto.open=open; IDBDatabase.prototype.transaction=transaction }
        if (reason==='abort') IDBDatabase.prototype.transaction=function(...args){
          const tx=transaction.apply(this,args)
          if (this.name.endsWith('.data')) queueMicrotask(()=>tx.abort())
          return tx
        }
        else proto.open=function(name,...args) {
          if (!name.endsWith('.data')) return open.call(this,name,...args)
          if (reason==='throw') throw new DOMException('fixture','SecurityError')
          const req={}
          if (reason==='blocked') queueMicrotask(()=>req.onblocked())
          else setTimeout(()=>{
            const db=open.call(this,name,...args)
            db.onsuccess=()=>{ req.result=db.result; req.onsuccess() }
          },500)
          return req
        }
        window.leaks=[]
        new MutationObserver(()=>{
          if (document.querySelector('.nt-chip,.nt-setup,.nt-panel,.nt-chip-measure') || document.body.innerText.includes('¥')) leaks.push(true)
        }).observe(document.body,{childList:true,subtree:true,attributes:true})
        mountTimer()
        return localStorage.getItem('dsh-niuma-timer.v1')
      },reason)
      if (reason==='delay') {
        await page.waitForSelector('.nt-placeholder')
        await page.waitForTimeout(250)
        assert.equal(await page.locator('.nt-dot-restore').count(),0)
      } else {
        await page.waitForSelector('.nt-diagnostic')
        await page.evaluate(()=>restore())
        await page.getByRole('button',{name:'重试',exact:true}).click()
      }
      await page.waitForSelector('.nt-dot-restore')
      assert.deepEqual(await page.evaluate(()=>[leaks,localStorage.getItem('dsh-niuma-timer.v1')]),[[],legacy])
    })
  }
  await scenario(browser,url,async (page,ctx)=>{
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').click()
    await page.waitForSelector('.nt-amount .cur')
    const other=await ctx.newPage()
    await other.goto(url)
    await other.evaluate(async()=>{
      const base=await timer.loadConfig(true)
      await timer.commitPatch({hideMoney:true},base.revision,base)
      localStorage.setItem('dsh-niuma-timer.data.revision','2')
    })
    await page.waitForSelector('.nt-amount-hid')
    const leak=async()=>page.evaluate(()=>[...document.querySelectorAll('[data-nt]')].some(el=>/¥|12000|12,000/.test(el.outerHTML)))
    assert.equal(await leak(),false)
    await other.evaluate(()=>transact(()=>{},'dsh-niuma-timer.reminders',2))
    await page.getByText(/提醒数据版本较新/).waitFor()
    assert.equal(await page.locator('.nt-chip').count(),1)
    await other.evaluate(()=>transact(()=>{},'dsh-niuma-timer.data',3))
    await page.getByText(/本机数据版本较新/).waitFor()
    assert.equal(await page.locator('.nt-panel,.nt-chip').count(),0)
    assert.equal(await page.getByText(/备份/).count(),0)
    assert.equal(await leak(),false)
  })
}))

test('NT-01 future records block every history and activity operation without changing a store',()=>harness(async(browser,url)=>{
  for (const kind of ['config','roster']) await scenario(browser,url,async page=>{
    const result=await page.evaluate(async kind=>{
      const base=await timer.loadConfig(true)
      const enabled=await timer.history.setEnabled(true,base.revision,0)
      at+=9*3600000
      await timer.history.reconcile()
      const active=await timer.changeOvertime('start',(await timer.changeOvertime('recover')).record.revision)
      await transact(store=>{
        const read=store('config').get('current')
        read.onsuccess=()=>{
          const value=read.result
          if (kind==='config') value.schemaVersion=9
          else value.payload.schedule.version=9
          store('config').put(value,'current')
        }
      })
      const dump=()=>transact(store=>{
        const reads=['config','meta','dailyRecords','overtimeRecords'].map(k=>store(k).getAll())
        return ()=>JSON.stringify(reads.map(r=>r.result))
      })
      const before=await dump()
      const cfg=await timer.loadConfig(true)
      const h=timer.history
      const results=await Promise.all([h.listMonth('2026-12'),h.getDay('2026-12-11'),h.clear(1),h.deleteDay('2026-12-11',2,1),
        h.setEnabled(false,2,1),h.reconcile(),timer.changeOvertime('recover'),timer.changeOvertime('stop',active.record.revision),
        timer.deleteRecord({}),timer.updateRecord({}),timer.commitPatch({},2,cfg,'reset'),timer.commitPatch({},2,cfg,'repair')])
      return {stable:before===await dump(),blocked:results.every(r=>r.status==='blocked'&&!r.rows&&!r.daily),
        fixture:enabled.status==='saved'&&Boolean(active.record.entry)&&before.includes('52174') }
    },kind)
    assert.deepEqual(result,{stable:true,blocked:true,fixture:true})
  })
}))

test('NT-02 active and review states remain visible overnight in all modes at 360px',()=>harness(async(browser,url)=>{
  for (const mode of ['mini','full','fun']) for (const hideMoney of [true,false]) {
    await scenario(browser,url,async page=>{
      await page.evaluate(async hidden=>{
        document.documentElement.lang=hidden?'en':'zh'
        await timer.loadConfig(true)
        at=Date.parse('2026-12-11T18:30:00+08:00')
        await timer.changeOvertime('start',(await timer.changeOvertime('recover')).record.revision)
        at=Date.parse('2026-12-12T00:15:00+08:00')
        mountTimer()
      },hideMoney)
      const chip=page.locator('.nt-chip-visible .nt-activity')
      await chip.waitFor()
      assert.equal(await chip.textContent(),hideMoney?'Overtime':'加班中')
      await page.locator('.nt-chip').press('Enter')
      await page.locator('.nt-his-activity').getByText(/2026-12-11/).waitFor()
      await page.evaluate(()=>{at+=18.25*3600000; window.dispatchEvent(new Event('focus'))})
      await page.waitForFunction(()=>/Review OT|待核对/.test(document.querySelector('.nt-chip-visible')?.textContent))
    },{mode,hideMoney,theme:hideMoney?'dark':'light',fields:{status:false}})
  }
}))

test('NT-04 channel receipts, old markers, throwing notifications and real concurrent claims',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async (page,ctx)=>{
    const other=await ctx.newPage()
    await other.goto(url)
    const fire=(tab,day,visible,granted,fail=false)=>tab.evaluate(async args=>{
      const [day,visible,granted,fail]=args
      const candidate={day,kind:'atEnd',endAtMs:10}
      const counts=[0,0]
      await timer.deliverReminder(candidate,()=>candidate,()=>{counts[0]++;return true},()=>{},
        {visible:()=>visible,granted:()=>granted,notify:()=>{ counts[1]++; if(fail) throw Error('fixture');return true }})
      return counts
    },[day,visible,granted,fail])
    const day='2026-12-11'
    assert.deepEqual(await fire(page,day,false,false),[0,0])
    assert.deepEqual(await fire(page,day,false,true),[0,1])
    assert.deepEqual(await fire(other,day,true,true),[1,0])
    assert.deepEqual(await fire(page,'2026-12-12',true,true,true),[1,1])
    assert.deepEqual(await fire(other,'2026-12-12',true,true),[0,0])
    assert.deepEqual(await fire(other,'2026-12-13',true,false),[1,0])
    assert.deepEqual(await fire(page,'2026-12-13',false,true),[0,0])
    const result=await Promise.all([fire(page,'2026-12-14',false,true),fire(other,'2026-12-14',true,true)])
    assert.deepEqual(result[0].map((n,i)=>n+result[1][i]),[1,1])
    const values=await page.evaluate(()=>transact(s=>{
      const store=s('fired')
      const all=store.getAll()
      store.put(true,['2026-12-15','atEnd'])
      store.put({state:'presented'},['2026-12-16','atEnd'])
      return ()=>all.result
    },'dsh-niuma-timer.reminders'))
    assert(values.every(v=>v.channelVersion===2 && v.state==='presented'))
    assert.deepEqual(values.slice(0,6).map(v=>v.result),['queued','attempted','queued','failed','queued','notRequested'])
    for(const old of ['2026-12-15','2026-12-16']) assert.deepEqual(await fire(other,old,false,true),[0,0])
  })
}))

test('NT-03 preview never writes, revalidates each decision and seals only existing observed drafts',()=>harness(async(browser,url)=>{
  for(const choice of ['replanned','manualKeep','cancel','stale','late','equal','abort']) await scenario(browser,url,async page=>{
    const result=await page.evaluate(async choice=>{
      const cfg=await timer.loadConfig(true)
      if (choice==='late') at=Date.parse('2026-12-12T19:00:00+08:00')
      if (choice==='equal') at+=6*3600000
      const {current:base}=await timer.history.setEnabled(true,cfg.revision,0)
      const late=choice==='late'
      const date=late?'2026-12-12':'2026-12-11'
      const patch=late?{overrides:{[date]:'work'}}:{end:'16:00'}
      const initial=(await timer.history.getDay(date)).daily
      if(!late) at=Date.parse('2026-12-11T17:00:00+08:00')
      const preview=await timer.previewConfigChange(patch,base.revision,base)
      const item=preview.impact.items[0]
      const confirm={impact:preview.impact,choices:{[date]:choice==='manualKeep'?'manualKeep':'replanned'}}
      const commit=decision=>timer.commitPatch(patch,base.revision,base,null,decision)
      const missing=await commit()
      if (choice==='stale') at+=3600000
      const put=IDBObjectStore.prototype.put
      if (choice==='abort') IDBObjectStore.prototype.put=function(...args){
        const req=put.apply(this,args)
        if (this.name==='config') this.transaction.abort()
        return req
      }
      let saved
      try { if (choice!=='cancel') saved=await commit(confirm) }
      catch {saved={status:'abort'}}
      finally {IDBObjectStore.prototype.put=put}
      const row=(await timer.history.getDay(date)).daily
      const latest=await timer.loadConfig(false)
      if (saved?.status==='saved') await timer.commitPatch({end:'19:00'},latest.revision,latest)
      const after=(await timer.history.getDay(date)).daily
      return { row,initial,after,latest:latest.revision,base:base.revision,missing:missing.status,status:saved?.status,item,at }
    },choice)
    assert.equal(result.missing,'needsDecision')
    assert(!JSON.stringify(result.item).includes('estimatedIncome'))
    if (['late','stale','cancel','abort'].includes(choice)) {
      assert.equal(result.latest,result.base)
      if(choice==='stale') {
        assert.equal(result.status,'impactChanged')
        assert.equal(result.row.state,'finalized')
      } else assert.deepEqual(result.initial,result.row)
      if(choice==='late') assert.deepEqual(result.item.allowedChoices,['manualKeep'])
      if(choice==='abort') assert.equal(result.status,'abort')
      return
    }
    assert.equal(result.status,'saved')
    const keep=choice==='manualKeep'
    assert.equal(result.row.finalizationReason,keep?'manualKeep':'replanned')
    assert.equal(result.row.plannedSeconds,keep?28800:21600)
    assert.equal(result.row.revision,result.initial.revision+1)
    assert.equal(result.row.finalizedAtMs,keep?result.at:result.at-3600000)
    if(keep) assert.equal(result.row.plannedEndAtMs,result.at+3600000)
    assert.deepEqual(result.row,result.after)
  })
}))

test('NT-05 real calendar retains invalid interval rows, focuses errors, saves all changes once',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    const button=name=>page.getByRole('button',{name,exact:true})
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').click()
    await button('基础设置').click()
    await page.locator('[aria-label^="2026-12-17"]').click()
    await button('编辑当日专属班次').click()
    const start=page.locator('.nt-cal + .nt-pv .nt-roster-segment').nth(1).locator('input[type=time]').first()
    await start.fill('11:00')
    await button('下个月').click()
    await button('保存全部').click()
    await start.waitFor()
    assert.equal(await start.inputValue(),'11:00')
    assert(await start.evaluate(el=>el===document.activeElement))
    await start.press('Escape')
    await button('继续编辑').click()
    assert(await start.evaluate(el=>el===document.activeElement))
    await start.fill('14:00')
    await button('应用到草稿').click()
    await button('下个月').click()
    await page.locator('[aria-label^="2027-01-04"]').click()
    await button('设为休息日').click()
    await page.locator('#nt-in-salary').fill('12345')
    assert.equal(await page.evaluate(async()=> (await timer.loadConfig(false)).revision),1)
    await button('保存全部').click()
    await page.waitForFunction(async()=> (await timer.loadConfig(false)).revision===2)
    const base=await page.evaluate(()=>timer.loadConfig(false))
    assert.equal(base.cfg.schedule.dateOverrides['2026-12-17'].intervals[1].start,'14:00')
    assert.equal(base.cfg.overrides['2027-01-04'],'rest')
    assert.equal(base.cfg.salary,12345)
    assert(await button('保存全部').isDisabled())
  })
}))

test('NT-03 real workbench requires deliberate archiving and cancellation leaves edits intact',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    const button=name=>page.getByRole('button',{name,exact:true})
    await page.evaluate(async()=>{
      const cfg=await timer.loadConfig(true)
      await timer.history.setEnabled(true,cfg.revision,0)
      at+=7*3600000
      mountTimer()
    })
    await page.locator('.nt-chip').click()
    await button('基础设置').click()
    await page.locator('#nt-in-end').fill('16:00')
    await button('保存全部').click()
    await page.locator('.nt-impact').waitFor()
    assert(await button('保存全部').isDisabled())
    await page.locator('.nt-impact').getByText('取消').click()
    assert.equal(await page.locator('#nt-in-end').inputValue(),'16:00')
    await button('保存全部').click()
    await page.getByLabel('立即封存原计划').check()
    await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
    await page.waitForTimeout(120)
    assert(await page.getByLabel('立即封存原计划').isChecked())
    await button('保存全部').dblclick()
    await page.waitForFunction(async()=> (await timer.loadConfig(false)).revision===3)
    assert.equal(await page.evaluate(async()=> (await timer.history.getDay('2026-12-11')).daily.finalizationReason),'manualKeep')
  })
}))

test('NT-06 atomic month loading, aborted last batch, stale detail and hidden amounts',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async(page,ctx)=>{
    await page.evaluate(async()=>{
      await timer.loadConfig(true)
      await transact(s=>{
        const day='2026-12-11'
        s('dailyRecords').put({date:day,state:'finalized',dayType:'work',plannedSeconds:28800,
          estimatedIncomeMinor:52174,finalizationReason:'manualKeep',revision:2,zoneId:'Asia/Shanghai'})
        for(let i=0;i<257;i++) s('overtimeRecords').put({id:String(i),serviceDate:day,startedAtMs:at+i*1000,
          endedAtMs:at+(i+1)*1000,durationSeconds:1,state:'confirmed',zoneId:'Asia/Shanghai'})
      })
      const get=IDBIndex.prototype.getAll
      window.delay=80
      window.failLast=false
      window.count=0
      IDBIndex.prototype.getAll=function(range,n) {
        const request=get.call(this,range,n)
        if (this.name!=='serviceDate') return request
        const tx=this.objectStore.transaction
        if (n===256 && !range.lowerOpen) count++
        if (!range.lowerOpen) {
          const done=tx.oncomplete
          const wait=delay
          tx.oncomplete=()=>setTimeout(done,wait)
        }
        if (failLast && range.lowerOpen) request.addEventListener('success',()=>tx.abort())
        return request
      }
      window.loadingSeen=false
      new MutationObserver(()=>{if(document.body.innerText.includes('正在加载')) loadingSeen=true})
        .observe(document.body,{subtree:true,childList:true})
      mountTimer()
    })
    const button=name=>page.getByRole('button',{name,exact:true})
    await page.locator('.nt-chip').click()
    await button('历史记录').click()
    const summary=page.locator('.nt-month-summary')
    await summary.waitFor()
    assert.match(await summary.innerText(),/521\.74/)
    assert.equal(await page.evaluate(()=>loadingSeen),false)
    assert.equal(await page.locator('.nt-his-table th').count(),4)
    await page.evaluate(()=>{delay=180})
    await button('下个月').click()
    await page.waitForFunction(()=>loadingSeen)
    await page.evaluate(()=>{failLast=true})
    await button('上个月').click()
    await page.getByText(/读取失败/).waitFor()
    assert.equal(await summary.count(),0)
    await page.evaluate(()=>{failLast=false;delay=0})
    await button('重试').click()
    await summary.waitFor()
    await page.evaluate(()=>{delay=350})
    await button('2026-12-11').click()
    const other=await ctx.newPage()
    await other.goto(url)
    await other.evaluate(async()=>{
      const cfg=await timer.loadConfig(true)
      await timer.commitPatch({hideMoney:true},cfg.revision,cfg)
      localStorage.setItem('dsh-niuma-timer.data.revision','privacy')
    })
    await page.waitForSelector('.nt-amount-hid')
    await page.waitForTimeout(850)
    assert.equal(await page.locator('.nt-his-day').count(),1)
    assert(!/521\.74|¥|12000/.test(await page.evaluate(()=>document.body.innerHTML)))
    const count=await page.evaluate(()=>window.count)
    await page.waitForTimeout(1100)
    assert.equal(await page.evaluate(()=>window.count),count)
  })
}))

test('NT-01 migration rejects a future legacy schedule and detects a changed damaged source at equal revision',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    const result=await page.evaluate(async()=>{
      const old=await timer.loadConfig(true)
      const saved=await transact(s=>{
        const config=s('config').get('current'),marker=s('meta').get('migration')
        return ()=>[config.result,marker.result]
      })
      return [old.state,...saved]
    })
    assert.deepEqual(result,['unsupported',undefined,undefined])
  },{schedule:{version:9}})
  await scenario(browser,url,async page=>{
    assert.deepEqual(await page.evaluate(async()=>{
      localStorage.setItem('dsh-niuma-timer.v1','{one')
      const first=await timer.loadConfig(true)
      await transact(s=>{s('meta').put({state:'needs-repair',revision:1,raw:'{two'},'migration')})
      const backup=await timer.exportOriginal(first)
      const reset=await timer.commitPatch({},first.revision,first,'reset')
      return [backup.status,reset.status,(await timer.loadConfig(true)).state]
    }),['conflict','conflict','corrupt'])
  })
}))

test('NT-04 degraded receipts restore exact compound keys without overwriting another lease',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    const result=await page.evaluate(async()=>{
      const day='2026-12-11'
      const due={day,kind:'atEnd'}
      const open=IDBFactory.prototype.open
      const tries=[]
      IDBFactory.prototype.open=()=>{throw new DOMException('fixture','SecurityError')}
      try {
        await timer.deliverReminder(due,()=>due,()=>{tries.push('banner');return true},()=>{},
          {visible:()=>true,granted:()=>true,notify:()=>tries.push('system')})
      } finally { IDBFactory.prototype.open=open }
      await timer.openReminderDB()
      await transact(s=>{s('fired').put({state:'claimed',leaseUntil:at+15000,token:'other'},[day,'system:atEnd'])},'dsh-niuma-timer.reminders')
      await timer.syncPendingLedger(day,()=>{})
      const pending=timer.pendingLedgerSync.size
      at+=16000
      await timer.syncPendingLedger(day,()=>{})
      const keys=await transact(s=>{ const read=s('fired').getAllKeys();return ()=>read.result },'dsh-niuma-timer.reminders')
      return {tries,pending,keys,remaining:timer.pendingLedgerSync.size}
    })
    assert.deepEqual(result,{tries:['banner'],pending:1,keys:[['2026-12-11','atEnd'],['2026-12-11','system:atEnd']],remaining:0})
  })
}))

test('NT-05 separate dates merge, concurrent same-date choices stay visible and require review',()=>harness(async(browser,url)=>{
  for(const language of ['zh','en']) await scenario(browser,url,async(page,ctx)=>{
    await page.evaluate(lang=>{document.documentElement.lang=lang;mountTimer()},language)
    const en=language==='en'
    const button=name=>page.getByRole('button',{name,exact:true})
    await page.locator('.nt-chip').click()
    await button(en?'Basic settings':'基础设置').click()
    await page.locator('[aria-label^="2026-12-17"]').click()
    await button(en?'Set rest day':'设为休息日').click()
    const other=await ctx.newPage()
    await other.goto(url)
    await other.evaluate(async()=>{
      const base=await timer.loadConfig(true)
      await timer.commitPatch({overrides:{'2026-12-17':'work','2026-12-18':'rest'}},base.revision,base)
    })
    await button(en?'Save all':'保存全部').click()
    const conflict=page.locator('.nt-config-conflict')
    await conflict.waitFor()
    assert.match(await conflict.innerText(),en?/Other window: Workday/:/另一窗口 工作日/)
    assert.match(await conflict.innerText(),en?/My draft: Rest/:/当前草稿 休息日/)
    assert(!/12000|12,000/.test(await conflict.innerText()))
    assert(await page.locator('.nt-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    const latest=await other.evaluate(()=>timer.loadConfig(true))
    assert.equal(latest.cfg.overrides['2026-12-17'],'work')
  },{theme:language==='en'?'dark':'light'})
}))

test('NT-04 foreground resume immediately queues a banner for an opt-in event with a hidden capsule',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>{
      window.background=true
      Object.defineProperty(document,'visibilityState',{get:()=>background?'hidden':'visible'})
      Object.defineProperty(document,'hidden',{get:()=>background})
      at=Date.parse('2026-12-11T18:01:00+08:00')
      mountTimer()
    })
    await page.waitForSelector('.nt-dot-restore')
    assert.equal(await page.locator('.nt-reminder').count(),0)
    await page.evaluate(()=>{
      background=false
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
    })
    await page.locator('.nt-reminder').waitFor({timeout:2000})
    const ledger=await page.evaluate(()=>transact(s=>{
      const req=s('fired').getAll()
      return ()=>req.result.map(item=>item.result)
    },'dsh-niuma-timer.reminders'))
    assert.deepEqual(ledger,['queued','notRequested'])
  },{hidden:true,notify:{atEnd:true}})
}))

test('NT-03 two impacted dates, a changed zone and an intervening deletion never partially commit',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    const checks=await page.evaluate(async()=>{
      const base=await timer.loadConfig(true)
      const h=timer.history
      const {current,generation}=await h.setEnabled(true,base.revision,0)
      const first='2026-12-11',second='2026-12-12'
      const row=(await h.getDay(first)).daily
      await transact(store=>{store('dailyRecords').put({...row,date:second,zoneId:'Europe/London',pendingAtMs:row.pendingAtMs+86400000})})
      at+=7*3600000
      const themed=await timer.commitPatch({theme:'dark'},current.revision,current)
      const same=(await h.getDay(first)).daily
      const cfg=themed.current
      const patch={salary:18000,end:'16:00',overrides:{[first]:'work',[second]:'work'}}
      const preview=await timer.previewConfigChange(patch,cfg.revision,cfg)
      const choices={[first]:'replanned'}
      const commit=()=>timer.commitPatch(patch,cfg.revision,cfg,null,{impact:preview.impact,choices})
      const partial=await commit()
      const stable=JSON.stringify(same)===JSON.stringify((await h.getDay(first)).daily)
      choices[second]='manualKeep'
      await h.deleteDay(second,1,generation)
      const stale=await commit()
      return {theme:JSON.stringify(row)===JSON.stringify(same),partial:partial.status,stable,stale:stale.status,
        rules:preview.impact.items.map(item=>item.allowedChoices),unchanged:cfg.revision===(await timer.loadConfig(false)).revision,
        deleted:(await h.getDay(second)).daily===null}
    })
    assert.deepEqual(checks,{theme:true,partial:'needsDecision',stable:true,stale:'impactChanged',
      rules:[['replanned','manualKeep'],['manualKeep']],unchanged:true,deleted:true})
  })
}))

test('audit: real fallback banner validates the due event and backs off while storage is down',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>{
      const open=IDBFactory.prototype.open
      window.attempts=0
      IDBFactory.prototype.open=function(name,...args){
        if (name.endsWith('.reminders')) { attempts++; throw new DOMException('fixture','SecurityError') }
        return open.call(this,name,...args)
      }
      at+=8*3600000
      mountTimer()
    })
    await page.locator('.nt-reminder').waitFor()
    await page.locator('.nt-chip').click()
    await page.waitForTimeout(100)
    const start=await page.evaluate(()=>attempts)
    for(let i=0;i<3;i++){
      await page.evaluate(()=>{at+=1000; window.dispatchEvent(new Event('focus'))})
      await page.waitForTimeout(60)
    }
    assert.equal(await page.evaluate(()=>attempts),start)
    assert.equal(await page.locator('.nt-reminder').count(),1)
    await page.evaluate(()=>{at+=15000; window.dispatchEvent(new Event('focus'))})
    await page.waitForFunction(n=>attempts>n,start)
  },{notify:{atEnd:true}})
}))

test('audit: an abort after presentation keeps the lease against foreground and background peers',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async(page,ctx)=>{
    const other=await ctx.newPage()
    await other.goto(url)
    const fire=(tab,visible,abort)=>tab.evaluate(async ([visible,abort])=>{
      const put=IDBObjectStore.prototype.put
      if(abort) IDBObjectStore.prototype.put=function(value,...args){
        const result=put.call(this,value,...args)
        if(value.channel==='system') this.transaction.abort()
        return result
      }
      const due={day:'2026-12-11',kind:'atEnd'}
      const shown=[]
      try{
        await timer.deliverReminder(due,()=>due,()=>{shown.push('banner');return true},()=>{},
          {visible:()=>visible,granted:()=>true,notify:()=>shown.push('system')})
        return shown
      }finally{ IDBObjectStore.prototype.put=put }
    },[visible,abort])
    await other.evaluate(()=>{timer.clock.now=()=>Date.parse('2026-12-11T10:00:01+08:00')})
    assert.deepEqual(await fire(page,true,true),['banner','system'])
    assert.deepEqual(await fire(other,false,false),[])
    assert.deepEqual(await fire(other,true,false),[])
    await page.evaluate(async()=>{ at+=16000; await timer.syncPendingLedger('2026-12-11',()=>{}) })
    assert.deepEqual(await fire(other,true,false),[])
  })
}))

test('audit: resume preserves the masked editor, month, focus and the salary being saved',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').click()
    await page.getByText('基础设置',{exact:true}).click()
    await page.locator('.nt-cal-bar button').nth(1).click()
    const salary=page.locator('#nt-in-salary')
    await salary.fill('185')
    const month=await page.locator('.nt-cal-bar strong').innerText()
    await page.evaluate(()=>{window.editor=document.activeElement; window.dispatchEvent(new Event('focus'))})
    await page.waitForTimeout(160)
    assert.equal(await salary.inputValue(),'185')
    assert(await page.evaluate(()=>editor===document.activeElement))
    assert.equal(await page.locator('.nt-cal-bar strong').innerText(),month)
    await salary.fill('18500')
    await page.evaluate(()=>{
      const transaction=IDBDatabase.prototype.transaction
      IDBDatabase.prototype.transaction=function(...args){
        const tx=transaction.apply(this,args)
        if(args[1]==='readonly' && tx.objectStoreNames.contains('dailyRecords')){
          IDBDatabase.prototype.transaction=transaction
          queueMicrotask(()=>window.dispatchEvent(new Event('focus')))
        }
        return tx
      }
    })
    await page.getByText('保存全部',{exact:true}).click()
    await page.waitForFunction(async()=> (await timer.loadConfig(false)).cfg.salary===18500)
    await page.waitForFunction(()=>document.getElementById('nt-in-save')?.disabled)
    assert.equal(await salary.inputValue(),'')
  },{hideMoney:true})
}))

test('audit: zero-work month requires manual keep, unrelated month preserves a travelling draft',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    const result=await page.evaluate(async()=>{
      const base=await timer.loadConfig(true)
      const {current}=await timer.history.setEnabled(true,base.revision,0)
      const day='2026-12-11'
      const row=(await timer.history.getDay(day)).daily
      const patch={schedule:{...current.cfg.schedule,weekA:[]}}
      const preview=await timer.previewConfigChange(patch,current.revision,current)
      const refused=await timer.commitPatch(patch,current.revision,current,null,{impact:preview.impact,choices:{[day]:'replanned'}})
      await transact(s=>{s('dailyRecords').put({...row,zoneId:'Europe/London'})})
      const remote=await timer.previewConfigChange({overrides:{'2027-01-05':'rest'}},current.revision,current)
      const next=await timer.previewConfigChange(patch,current.revision,current)
      const saved=await timer.commitPatch(patch,current.revision,current,null,{impact:next.impact,choices:{[day]:'manualKeep'}})
      const record=(await timer.history.getDay(day)).daily
      return [preview.status,preview.impact?.items[0]?.allowedChoices,refused.status,remote.impact?.items.length,
        saved.status,record.finalizationReason,record.plannedSeconds]
    })
    assert.deepEqual(result,['needsDecision',['manualKeep'],'needsDecision',0,'saved','manualKeep',28800])
  })
}))

test('audit: stopping across 24 hours persists the review revision before retry',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    const result=await page.evaluate(async()=>{
      await timer.loadConfig(true)
      at+=9*3600000
      const first=await timer.changeOvertime('recover')
      const start=await timer.changeOvertime('start',first.record.revision,at,{operationId:'start'})
      at+=86400000
      const stop={operationId:'stop',id:start.record.entry.id,expectedOutcome:start.expectedOutcome,generation:start.generation,endAtMs:at}
      const conflict=await timer.changeOvertime('stop',start.record.revision,at,stop)
      const next=await timer.changeOvertime('recover')
      const saved=await timer.changeOvertime('stop',conflict.record.revision,at,stop)
      return [conflict.status,conflict.record.entry?.state,conflict.record.revision-start.record.revision,next.status,saved.outcome]
    })
    assert.deepEqual(result,['conflict','needsConfirmation',1,'unchanged','stoppedOnly'])
  })
}))

test('audit: salary validation preserves month totals and repair mode restricts unrelated actions',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').click()
    await page.getByText('基础设置',{exact:true}).click()
    const pay=page.locator('#nt-in-salary')
    await pay.fill('')
    await page.getByText(/本月工作日 .*已修改/).waitFor()
    await pay.fill('18000')
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
    await page.waitForTimeout(150)
    assert(await page.evaluate(()=>document.activeElement.id==='nt-in-salary'))
    assert.equal(await pay.inputValue(),'18000')
  })
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>{localStorage.setItem('dsh-niuma-timer.v1','{bad');mountTimer()})
    await page.locator('.nt-chip').click()
    const buttons=page.locator('.nt-foot-actions button')
    assert.equal(await buttons.count(),5)
    assert(await buttons.nth(0).isEnabled())
    assert(await buttons.nth(1).isEnabled())
    for(let i=2;i<5;i++) assert(await buttons.nth(i).isDisabled())
  },null)
}))

test('audit: history toggles wait for the authoritative revision without a false error',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').click()
    await page.getByRole('button',{name:'历史记录',exact:true}).click()
    await page.locator('.nt-month-summary').waitFor()
    await page.evaluate(()=>{
      window.failures=[]
      new MutationObserver(()=>{
        for(const node of document.querySelectorAll('.nt-his [role=alert]')) failures.push(node.innerText)
      }).observe(document.body,{childList:true,subtree:true})
      const get=IDBObjectStore.prototype.get
      IDBObjectStore.prototype.get=function(...args) {
        const req=get.apply(this,args)
        const tx=this.transaction
        if(this.name==='config' && tx.objectStoreNames.length===2) {
          req.addEventListener('success',()=>{ const done=tx.oncomplete; tx.oncomplete=()=>setTimeout(done,180) })
        }
        return req
      }
    })
    const toggle=page.getByRole('switch',{name:'采集历史记录'})
    for(const enabled of [true,false]){
      await toggle.click()
      await page.waitForFunction(enabled=>document.querySelector('.nt-his [role=switch]:enabled')?.getAttribute('aria-checked')===String(enabled),enabled)
    }
    assert.deepEqual(await page.evaluate(()=>failures),[])
    assert.match(await page.locator('.nt-month-summary').innerText(),/暂无已确认加班/)
  })
}))

test('audit: second overnight interval shows both offsets and overlap stays a local draft error',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    const button=name=>page.getByRole('button',{name,exact:true})
    await page.evaluate(async()=>{
      const base=await timer.loadConfig(true)
      const day={kind:'custom',intervals:[{start:'22:00',end:'23:00'},
        {start:'01:00',end:'05:00',startDayOffset:1,endDayOffset:1}]}
      await timer.commitPatch({overrides:{'2026-12-17':day}},base.revision,base)
      mountTimer()
    })
    await page.locator('.nt-chip').click()
    await button('基础设置').click()
    await page.locator('[aria-label^="2026-12-17"]').click()
    await page.getByText(/次日 01:00–次日 05:00/).first().waitFor()
    await button('编辑当日专属班次').click()
    await page.locator('.nt-cal + .nt-pv .nt-roster-segment').nth(1).locator('input[type=time]').last().fill('10:00')
    await button('保存全部').click()
    await page.locator('.nt-form .nt-err').filter({hasText:'相邻计划日的班次重叠'}).waitFor()
    assert.equal(await page.locator('.nt-config-status').count(),0)
    assert.equal(await page.evaluate(async()=> (await timer.loadConfig(false)).revision),2)
  })
}))

async function checkPaperBacking(locator) {
  assert(await locator.evaluate(el=>{
    const style=getComputedStyle(el)
    const paper=style.getPropertyValue('--nt-paper').trim()
    return CSS.supports('color',paper) && style.backgroundColor ===
      'rgb('+paper.slice(1).match(/../g).map(v=>parseInt(v,16)).join(', ')+')'
  }),String(locator)+' must mask dots with opaque paper')
}

async function fullyVisible(locator,container='.nt-body') {
  assert(await locator.evaluate((el,selector)=>{
    const box=el.closest(selector).getBoundingClientRect()
    const r=el.getBoundingClientRect()
    return r.height>0 && r.top>=box.top-1 && r.bottom<=box.bottom+1 && r.left>=box.left-1 && r.right<=box.right+1
  },container),String(locator)+' must be visible without scrolling')
}

test('UX-03 mask before paint, keep local protection on abort, retry without saving the salary draft',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').click()
    const privacy=page.locator('.nt-privacy')
    await fullyVisible(privacy,'.nt-panel')
    await page.locator('[data-section=form]').click()
    const pay=page.locator('#nt-in-salary')
    await pay.fill('18765')
    const leaked=await page.evaluate(async()=>{
      const put=IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put=function(obj,...args){
        const result=put.call(this,obj,...args)
        if(this.name==='config' && obj.payload?.hideMoney){
          IDBObjectStore.prototype.put=put
          this.transaction.abort()
        }
        return result
      }
      const button=document.querySelector('.nt-privacy')
      button.click()
      button.click()
      await new Promise(requestAnimationFrame)
      return /¥|18,?765|12,?000/.test(document.body.innerHTML) || document.querySelector('#nt-in-salary').type!=='password'
    })
    assert.equal(leaked,false)
    await fullyVisible(page.locator('.nt-privacy-error'),'.nt-panel')
    await checkPaperBacking(page.locator('.nt-privacy-error'))
    assert.equal(await page.evaluate(async()=>(await timer.loadConfig(false)).cfg.hideMoney),false)
    await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
    await page.waitForTimeout(120)
    assert.equal(await privacy.getAttribute('aria-pressed'),'true')
    assert.equal(await pay.inputValue(),'18765')
    await page.locator('.nt-privacy-error button').click()
    await page.waitForFunction(async()=>(await timer.loadConfig(false)).cfg.hideMoney && !document.querySelector('.nt-privacy-error'))
    assert.equal(await page.evaluate(async()=>(await timer.loadConfig(false)).cfg.salary),12000)
    assert.equal(await pay.inputValue(),'18765')
    await privacy.dispatchEvent('click',{detail:2})
    assert.equal(await privacy.getAttribute('aria-pressed'),'true')
    await privacy.click()
    await page.waitForSelector('#nt-in-salary[type=number]')
    assert.equal(await pay.inputValue(),'18765')
  },{mode:'full'})
}))

test('UX-03 preserve archive choices and require exactly one deliberate submit',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(async()=>{
      const cfg=await timer.loadConfig(true)
      await timer.history.setEnabled(true,cfg.revision,0)
      at+=7*3600000
      mountTimer()
    })
    await page.locator('.nt-chip').click()
    await page.locator('[data-section=form]').click()
    await page.locator('#nt-in-end').fill('16:00')
    await page.locator('#nt-in-save').click()
    const submit=page.getByRole('button',{name:'保存全部',exact:true})
    await page.locator('.nt-impact').waitFor()
    assert(await submit.isDisabled())
    await page.locator('[data-section=overview]').click()
    await page.locator('.nt-modal').waitFor()
    assert.equal(await submit.count(),1)
    await page.getByRole('button',{name:'继续编辑'}).click()
    await page.getByLabel('立即封存原计划').check()
    await page.locator('.nt-privacy').click()
    await page.waitForFunction(async()=>(await timer.loadConfig(false)).cfg.hideMoney)
    assert.equal(await page.locator('#nt-in-salary').inputValue(),'')
    assert(await page.getByLabel('立即封存原计划').isChecked())
    assert.equal(await submit.count(),1)
    await page.evaluate(()=>{
      const put=IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put=function(obj,...args){
        const result=put.call(this,obj,...args)
        if(this.name==='config'){
          const done=this.transaction.oncomplete
          this.transaction.oncomplete=()=>{window.finishReview=done}
          IDBObjectStore.prototype.put=put
        }
        return result
      }
    })
    await submit.click()
    await page.waitForFunction(()=>window.finishReview)
    assert.equal(await page.locator('.nt-impact button:disabled').count(),2)
    assert(await page.getByLabel('立即封存原计划').isDisabled())
    await page.evaluate(()=>finishReview())
    await page.locator('.nt-impact').waitFor({state:'detached'})
    await page.waitForFunction(async()=>(await timer.history.getDay('2026-12-11')).daily.finalizationReason==='manualKeep')
  })
}))

test('UX-05 selected date, first detail and return focus stay inside the panel',()=>harness(async(browser,url)=>{
  for(const width of [360,1366]) await scenario(browser,url,async page=>{
    await page.setViewportSize({width,height:768})
    await page.evaluate(async()=>{
      await timer.loadConfig(true)
      await transact(s=>{
        s('dailyRecords').put({date:'2026-12-02',state:'finalized',dayType:'work',plannedSeconds:28800,
          estimatedIncomeMinor:52174,revision:1,zoneId:'Asia/Shanghai'})
        s('overtimeRecords').put({id:'ot',serviceDate:'2026-12-15',startedAtMs:at,endedAtMs:at+60000,
          durationSeconds:60,state:'confirmed',zoneId:'Asia/Shanghai'})
      })
      mountTimer()
    })
    await page.locator('.nt-chip').click()
    await page.locator('.nt-foot-actions button').last().click()
    const host=await page.evaluate(()=>scrollY)
    for(const day of ['02','15','31']){
      const date=page.getByRole('button',{name:'2026-12-'+day,exact:true})
      await date.click()
      const detail=page.locator('.nt-his-day')
      await detail.waitFor()
      await fullyVisible(detail.locator('h3'))
      await fullyVisible(detail.locator('p').first())
      assert.equal(await date.getAttribute('aria-expanded'),'true')
      assert.equal(await date.getAttribute('aria-controls'),await detail.getAttribute('id'))
      assert.equal(await detail.evaluate(el=>el.closest('td').colSpan),4)
      if(day==='15') {
        await detail.locator('.nt-his-record').waitFor()
        assert.equal(await detail.locator('p').first().innerText(),'已确认加班')
      }
      await detail.locator('.nt-day-collapse').click()
      assert(await date.evaluate(el=>el===document.activeElement))
      await fullyVisible(date)
      assert.equal(await page.evaluate(()=>scrollY),host)
    }
    assert.equal(await page.locator('.nt-his-table tbody tr').count(),31)
  })
}))

test('UX-01 UX-02 section entry, return, dirty guard and save stay reachable',()=>harness(async(browser,url)=>{
  for(const [width,height,lang] of [[360,780,'zh'],[1366,768,'en'],[1440,900,'zh'],[1920,1080,'zh'],[1366,768,'zh']]){
    await scenario(browser,url,async page=>{
      await page.setViewportSize({width,height})
      await page.evaluate(lang=>{document.documentElement.lang=lang;mountTimer()},lang)
      await page.locator('.nt-chip').click()
      const nav=page.locator('.nt-foot-actions button')
      const host=await page.evaluate(()=>scrollY)
      for(const [section,control] of [['form','#nt-in-salary'],['display','.nt-seg button'],['notify','.nt-switch input'],['history','.nt-his [role=switch]']]){
        const btn=page.locator('[data-section='+section+']')
        await fullyVisible(btn,'.nt-panel')
        await btn.click()
        await fullyVisible(page.locator(control).first())
        await page.locator('[data-section=overview]').click()
        assert(await page.locator('[data-section=overview]').evaluate(el=>document.activeElement===el))
        assert.equal(await page.evaluate(()=>scrollY),host)
      }
      await page.locator('[data-section=form]').click()
      await page.locator('#nt-in-salary').fill('18765')
      const save=page.locator('#nt-in-save')
      await fullyVisible(save,'.nt-panel')
      await page.locator('.nt-body').evaluate(el=>{el.scrollTop=el.scrollHeight})
      for(const selector of ['.nt-head button','.nt-privacy','#nt-in-save']) await fullyVisible(page.locator(selector).first(),'.nt-panel')
      await page.locator('[data-section=overview]').click()
      await page.locator('.nt-modal').waitFor()
      await page.keyboard.press('Escape')
      assert.equal(await page.locator('#nt-in-salary').inputValue(),'18765')
      await save.click()
      await page.waitForFunction(async()=>(await timer.loadConfig(false)).cfg.salary===18765)
    },{mode:lang==='en'?'mini':'full',theme:lang==='en'?'dark':'light'})
  }
}))

test('UX-03 the display switch and header share a mask across delayed writes and failed restores',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').click()
    await page.locator('[data-section=display]').click()
    const toggle=page.getByRole('checkbox',{name:'隐藏金额',exact:true})
    const privacy=page.locator('.nt-privacy')
    await page.evaluate(()=>{
      const put=IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put=function(obj,...args){
        const req=put.call(this,obj,...args)
        if(this.name==='config'){
          const tx=this.transaction
          if(obj.payload.hideMoney){
            const done=tx.oncomplete
            tx.oncomplete=()=>{window.releaseHide=done}
          } else {
            IDBObjectStore.prototype.put=put
            tx.abort()
          }
        }
        return req
      }
    })
    await toggle.check()
    await page.waitForFunction(()=>window.releaseHide!==undefined)
    assert(await privacy.isDisabled())
    assert(await toggle.isDisabled())
    assert.equal(await toggle.evaluate(el=>getComputedStyle(el).borderStyle),'dashed')
    assert(!/¥|12,?000/.test(await page.locator('body').innerHTML()))
    await page.evaluate(()=>releaseHide())
    await privacy.click()
    await fullyVisible(page.locator('.nt-privacy-error'),'.nt-panel')
    assert(await toggle.isChecked())
    assert(!/¥|12,?000/.test(await page.locator('body').innerHTML()))
    await page.locator('.nt-privacy-error button').click()
    await page.waitForFunction(()=>document.querySelector('.nt-privacy').ariaPressed==='false')
    assert(!await toggle.isChecked())
  },{mode:'full'})
}))

test('UX-03 busy save, reopen and another window cannot undo a failed local hide',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async(page,ctx)=>{
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').click()
    await page.locator('[data-section=form]').click()
    await page.locator('#nt-in-salary').fill('15321')
    await page.evaluate(()=>{
      const put=IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put=function(obj,...args){
        const req=put.call(this,obj,...args)
        if(this.name==='config' && obj.payload.salary===15321){
          const done=this.transaction.oncomplete
          this.transaction.oncomplete=()=>{window.finishSalary=done}
          IDBObjectStore.prototype.put=put
        }
        return req
      }
    })
    await page.locator('#nt-in-save').click()
    await page.waitForFunction(()=>window.finishSalary!==undefined)
    assert.equal(await page.locator('.nt-save-bar button:disabled').count(),2)
    assert(await page.locator('.nt-privacy').isEnabled())
    await page.locator('.nt-privacy').click()
    await fullyVisible(page.locator('.nt-privacy-error'),'.nt-panel')
    await page.evaluate(()=>finishSalary())
    await page.waitForFunction(()=>document.querySelector('#nt-in-save').disabled && !document.querySelector('.nt-save-bar button:not(#nt-in-save)'))
    assert.equal(await page.locator('#nt-in-salary').inputValue(),'')
    await page.locator('.nt-close').click()
    const other=await ctx.newPage()
    await other.goto(url)
    await other.evaluate(async()=>{
      const base=await timer.loadConfig(true)
      await timer.commitPatch({theme:'dark'},base.revision,base)
      localStorage.setItem('dsh-niuma-timer.data.revision','theme')
    })
    await page.waitForSelector('.nt-wrap[data-nt=dark]')
    await page.locator('.nt-chip').click()
    await page.locator('.nt-amount-hid').waitFor()
    await page.locator('.nt-body summary').first().click()
    assert(!/¥|15,?321/.test(await page.locator('body').innerHTML()))
    assert.equal(await page.evaluate(async()=>(await timer.loadConfig(false)).cfg.hideMoney),false)
    await page.locator('.nt-privacy-error').waitFor()
    await other.evaluate(async()=>{
      const base=await timer.loadConfig(true)
      await timer.commitPatch({hideMoney:true},base.revision,base)
      localStorage.setItem('dsh-niuma-timer.data.revision','hide')
    })
    await page.locator('.nt-privacy-error').waitFor({state:'detached'})
    assert.equal(await page.locator('.nt-privacy').getAttribute('aria-pressed'),'true')
    assert(!/¥|15,?321/.test(await page.locator('body').innerHTML()))
  },{mode:'full',theme:'light'})
}))

test('UX-05 late details never displace a newer selection, a different month or a closed panel',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>{
      const read=IDBIndex.prototype.getAll
      IDBIndex.prototype.getAll=function(range,n){
        const result=read.call(this,range,n)
        if(this.name==='serviceDate' && n===51 && range.lower[0]==='2026-12-01'){
          const tx=this.objectStore.transaction
          const done=tx.oncomplete
          tx.oncomplete=()=>{window.releaseDay=done}
        }
        return result
      }
      mountTimer()
    })
    await page.locator('.nt-chip').click()
    await page.locator('.nt-foot-actions button').last().click()
    const day=d=>page.getByRole('button',{name:'2026-12-'+d,exact:true})
    const delay=async()=>{
      await day('01').click()
      await page.waitForFunction(()=>window.releaseDay)
    }
    const finish=async()=>page.evaluate(async()=>{
      const focus=document.activeElement
      releaseDay()
      window.releaseDay=null
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      return document.activeElement===focus
    })
    await delay()
    await day('17').click()
    await page.locator('.nt-his-day').waitFor()
    assert(await finish())
    assert.equal(await page.locator('.nt-his-day h3').textContent(),'2026-12-17')
    await delay()
    await page.getByRole('button',{name:'下个月'}).click()
    assert(await finish())
    assert.equal(await page.locator('.nt-his-day').count(),0)
    await page.getByRole('button',{name:'上个月'}).click()
    await delay()
    await page.locator('.nt-close').click()
    assert(await finish())
    assert.equal(await page.locator('.nt-panel').count(),0)
  })
}))

test('UX-02 outside click keeps the draft and an invalid salary stays visible with its error',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.setViewportSize({width:320,height:410})
    await page.evaluate(()=>{document.documentElement.lang='en';mountTimer()})
    await page.locator('.nt-chip').click()
    await page.locator('[data-section=form]').click()
    const pay=page.locator('#nt-in-salary')
    await fullyVisible(pay)
    await pay.fill('0')
    await page.mouse.click(2,2)
    await page.getByRole('button',{name:'Keep editing'}).click()
    await page.locator('#nt-in-save').click()
    await fullyVisible(page.locator('.nt-save-bar .nt-err'),'.nt-panel')
    await fullyVisible(pay)
    assert.equal(await pay.inputValue(),'0')
    assert.equal(await page.evaluate(async()=>(await timer.loadConfig(false)).cfg.salary),12000)
  },{theme:'dark'})
}))

test('NEON-1 a delivered reminder repairs its own aborted lease during cooldown and concurrent backfill',()=>harness(async(browser,url)=>{
  for(const concurrent of [false,true]) await scenario(browser,url,async(page,ctx)=>{
    const state=await page.evaluate(async concurrent=>{
      const day='2026-12-11'
      const send=async(kind,present)=>timer.deliverReminder({day,kind},()=>({day,kind}),present,()=>{})
      // Queue a real local receipt while the ledger is unavailable.
      const open=IDBFactory.prototype.open
      IDBFactory.prototype.open=()=>{throw new DOMException('offline','SecurityError')}
      try { await send('preEnd',()=>true) } finally { IDBFactory.prototype.open=open }
      await timer.openReminderDB()
      const put=IDBObjectStore.prototype.put
      let release,started
      const ready=new Promise(resolve=>{started=resolve})
      IDBObjectStore.prototype.put=function(value,key){
        const req=put.call(this,value,key)
        if(key[1]==='preEnd' && concurrent){
          const done=this.transaction.oncomplete
          this.transaction.oncomplete=()=>{ release=done; started() }
        }
        if(key[1]==='system:atEnd' && value.state==='presented'){
          IDBObjectStore.prototype.put=put
          this.transaction.abort()
        }
        return req
      }
      const backfill=timer.syncPendingLedger(day,()=>{})
      await (concurrent ? ready : backfill)
      at+=1000
      let shown=0
      const delivery=send('atEnd',()=>{shown++;return true})
      if(concurrent) setTimeout(release,100)
      await Promise.all([delivery,backfill])
      const rows=await transact(s=>{const read=s('fired').getAll();return ()=>read.result},'dsh-niuma-timer.reminders')
      return [shown,timer.pendingLedgerSync.size,rows.map(row=>row.state)]
    },concurrent)
    const peer=await ctx.newPage()
    await peer.goto(url)
    const repeated=await peer.evaluate(async()=>{
      timer.clock.now=()=>Date.parse('2026-12-11T10:00:17+08:00')
      const due={day:'2026-12-11',kind:'atEnd'}
      let shown=0
      await timer.deliverReminder(due,()=>due,()=>{shown++;return true},()=>{})
      return shown
    })
    assert.deepEqual([state,repeated],[[1,0,Array(4).fill('presented')],0])
  })
}))

test('NEON-2/6 failed day reads retry inline, collapse safely without a scroll parent and never reload the month',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').click()
    await page.locator('[data-section=history]').click()
    const date=page.getByRole('button',{name:'2026-12-31'})
    await date.waitFor()
    await page.evaluate(()=>{
      window.monthTable=document.querySelector('.nt-his-table')
      const get=IDBIndex.prototype.getAll
      IDBIndex.prototype.getAll=function(range,n){
        const result=get.call(this,range,n)
        if(this.name==='serviceDate' && n===51){
          IDBIndex.prototype.getAll=get
          result.addEventListener('success',()=>this.objectStore.transaction.abort())
        }
        return result
      }
    })
    await date.click()
    const day=page.locator('.nt-his-day')
    await fullyVisible(day.locator('[role=alert]'))
    assert.equal(await page.locator('.nt-his [role=alert]').count(),1)
    await fullyVisible(day.locator('.nt-day-collapse'))
    await day.getByRole('button',{name:'重试'}).click()
    await day.getByText('未记录',{exact:true}).waitFor()
    assert(await page.evaluate(()=>monthTable.isConnected))
    await date.click()
    await page.locator('.nt-body').evaluate(el=>el.classList.remove('nt-body'))
    await date.click()
    await day.locator('.nt-day-collapse').click()
    assert.equal(await date.getAttribute('aria-expanded'),'false')
  })
}))

test('NEON-3 keyboard entry focuses navigation and the header follows reading order',()=>harness(async(browser,url)=>{
  for(const width of [360,1366]) for(const empty of [false,true]) await scenario(browser,url,async page=>{
    await page.setViewportSize({width,height:768})
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').press('Enter')
    await page.locator('.nt-panel').waitFor()
    assert(await page.evaluate(()=>document.activeElement.matches('.nt-foot-actions button')))
    await page.locator('[data-section=form]').click()
    for(const button of await page.locator('.nt-head button').all()) await fullyVisible(button,'.nt-panel')
    assert(await page.locator('.nt-head button').evaluateAll(nodes=>
      nodes.every((node,i)=>!i || nodes[i-1].getBoundingClientRect().right<=node.getBoundingClientRect().left)))
    if(!empty){
      await page.locator('.nt-privacy').focus()
      await page.keyboard.press('Tab')
      assert(await page.evaluate(()=>document.activeElement.matches('.nt-close')))
    }
  },empty?{onboard:'skipped',salary:''}:{})
}))

test('NEON-7 future overtime fails before confirmation or a write',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(async()=>{
      await timer.loadConfig(true)
      await transact(s=>{s('overtimeRecords').put({id:'ot',serviceDate:'2026-12-11',startedAtMs:at-60000,
        endedAtMs:at,durationSeconds:60,state:'confirmed',zoneId:'Asia/Shanghai',revision:1,generation:1})})
      mountTimer()
    })
    await page.locator('.nt-chip').click()
    await page.locator('[data-section=history]').click()
    await page.getByRole('button',{name:'2026-12-11'}).click()
    await page.locator('.nt-his-record button').first().click()
    await page.locator('.nt-his-fields input').last().fill('2026-12-13T10:00')
    await page.evaluate(()=>{
      window.confirmations=window.writes=0
      window.confirm=()=>{confirmations++;return true}
      const tx=IDBDatabase.prototype.transaction
      IDBDatabase.prototype.transaction=function(stores,mode,...args){
        if(mode==='readwrite' && stores.includes('overtimeRecords')) writes++
        return tx.call(this,stores,mode,...args)
      }
    })
    await page.locator('.nt-his-fields button.primary').click()
    await page.locator('.nt-his-record [role=alert]').waitFor()
    assert.deepEqual(await page.evaluate(()=>[confirmations,writes]),[0,0])
  })
}))

test('NEON-8 visual revisions keep the month mounted without extra reconciliation writes',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async(page,ctx)=>{
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').click()
    await page.locator('[data-section=history]').click()
    await page.getByRole('button',{name:'2026-12-21'}).click()
    await page.locator('.nt-his-day').getByText('未记录').waitFor()
    const other=await ctx.newPage()
    await other.goto(url)
    await page.evaluate(()=>{
      window.table=document.querySelector('.nt-his-table')
      window.scrollBefore=document.querySelector('.nt-body').scrollTop
      window.writes=0
      const tx=IDBDatabase.prototype.transaction
      IDBDatabase.prototype.transaction=function(stores,mode,...args){
        if(mode==='readwrite' && stores.includes('overtimeRecords')) writes++
        return tx.call(this,stores,mode,...args)
      }
    })
    await other.evaluate(async()=>{
      const cfg=await timer.loadConfig(true)
      await timer.commitPatch({theme:'dark'},cfg.revision,cfg)
      localStorage.setItem('dsh-niuma-timer.data.revision','theme')
    })
    await page.waitForSelector('.nt-wrap[data-nt=dark]')
    await page.waitForTimeout(150)
    assert.deepEqual(await page.evaluate(()=>[writes,table.isConnected,document.querySelector('.nt-body').scrollTop===scrollBefore]),[0,true,true])
    await page.locator('.nt-privacy').click()
    await page.waitForFunction(()=>document.querySelector('.nt-privacy[aria-pressed=true]:enabled'))
    await page.waitForTimeout(120)
    assert.deepEqual(await page.evaluate(()=>[writes,table.isConnected,/¥|12,?000/.test(document.body.innerHTML)]),[1,true,false])
    await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
    await page.waitForFunction(()=>writes>=3)
  },{theme:'light'})
}))

test('UI-T04–06 isolated palette, chip measurement, restore target and reduced motion',()=>harness(async(browser,url)=>{
  for (const theme of ['light','dark']) await scenario(browser,url,async page=>{
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.evaluate(()=>{document.body.dataset.nt='dark'; mountTimer()})
    const chip=page.locator('.nt-chip')
    await page.setViewportSize({width:1366,height:768})
    await chip.waitFor()
    assert.equal(await chip.evaluate(el=>getComputedStyle(el).fontSize),'12px')
    assert.deepEqual(await chip.evaluate(el=>{
      const css=getComputedStyle(el)
      return [getComputedStyle(document.body).getPropertyValue('--nt-paper'),css.borderRadius,css.transitionDuration,
        ...Array.from(el.querySelectorAll('.nt-chip-row'),row=>row.lastElementChild.className)]
    }),['','999px','0s','nt-caret','nt-caret'])
    await chip.press('Enter')
    assert.equal(await page.locator('.nt-panel').evaluate(el=>getComputedStyle(el).animationName),'none')
    await page.locator('[data-section=form]').click()
    assert.equal(await page.locator('#nt-in-save').evaluate(el=>getComputedStyle(el).color),'rgb(31, 29, 26)')
  },{theme,mode:'mini'})
  await scenario(browser,url,async page=>{
    for(const [selector,size] of [['.nt-dot-restore',44],['.nt-dot-icon',28]]){
      if(size===44) await page.evaluate(()=>mountTimer())
      const box=await page.locator(selector).boundingBox()
      assert.deepEqual([box.width,box.height],[size,size])
    }
  },{hidden:true})
}))

test('UI-T07–12 dashboard geometry, time labels, scoped portal, masking and host stability',()=>harness(async(browser,url)=>{
  for (const lang of ['zh','en']) for (const theme of ['light','dark']) await scenario(browser,url,async page=>{
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.evaluate(lang=>{document.documentElement.lang=lang;mountTimer()},lang)
    await page.locator('.nt-chip').waitFor()
    const host=()=>page.evaluate(()=>[scrollY,document.querySelector('#dock').offsetHeight])
    const before=await host()
    await page.locator('.nt-chip').press('Enter')
    await page.locator('body > .nt-layer .nt-hero').waitFor()
    assert.deepEqual(await host(),before)
    assert.equal(await page.locator('.nt-dots .nt-day').count(),31)
    assert.equal(await page.locator('.nt-hero .nt-bar').count(),1)
    assert.equal(await page.locator('.nt-tl-prog').count(),1)
    assert(!/%/.test(await page.locator('.nt-tl-prog').textContent()))
    assert.equal(await page.locator('.nt-estimate-note').isVisible(),true)
    await page.locator('.nt-basis summary').click()
    assert.equal(await page.locator('.nt-estimate-note').isVisible(),false)
    await page.locator('.nt-basis summary').click()
    for(const [width,height] of [[310,390],[320,410],[360,780],[399,700],[400,700],[420,720],[421,720],[520,760],[620,800],[621,800],[1366,768],[1440,900],[1920,1080]]){
      await page.setViewportSize({width,height})
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
      const metrics=await page.evaluate(()=>{
        const panel=document.querySelector('.nt-panel')
        const nav=document.querySelector('.nt-foot-actions')
        return [getComputedStyle(nav).gridTemplateColumns.split(' ').length,
          getComputedStyle(panel.querySelector('.nt-amount .val')).fontSize,
          panel.getBoundingClientRect().left>=11 && panel.getBoundingClientRect().right<=innerWidth-11,
          ...[panel,panel.querySelector('.nt-body'),nav].map(el=>el.scrollWidth<=el.clientWidth+1)]
      })
      assert.deepEqual(metrics,[width<=399?3:5,width<=520?'26px':'34px',true,true,true,true],lang+' '+theme+' '+width)
    }
    await page.locator('.nt-privacy').click()
    await page.locator('.nt-amount-hid').waitFor()
    await page.locator('.nt-basis summary').click()
    assert.equal(await page.locator('.nt-rate,.nt-meta,.nt-foot').count(),0)
    assert(!/¥|12000/.test(await page.locator('.nt-panel,.nt-wrap').evaluateAll(nodes=>nodes.map(n=>n.outerHTML).join(''))))
  },{theme})
}))

test('UI-T13–20 all sections fit, masked preview, calendar, native toggles and history',()=>harness(async(browser,url)=>{
  for (const lang of ['zh','en']) for (const theme of ['light','dark']) {
    for(const [width,height] of [[310,390],[320,410],[360,780],[1366,768],[1440,900]]) await scenario(browser,url,async page=>{
      await page.setViewportSize({width,height})
      await page.emulateMedia({reducedMotion:'reduce'})
      await page.evaluate(lang=>{document.documentElement.lang=lang;mountTimer()},lang)
      await page.locator('.nt-chip').press('Enter')
      const gold=async selector=>assert.deepEqual(await page.locator(selector).first().evaluate(el=>{
        const style=getComputedStyle(el)
        return [style.color,style.backgroundColor]
      }),['rgb(31, 29, 26)',theme==='light'?'rgb(227, 179, 76)':'rgb(214, 173, 102)'])
      const fit=async section=>{
        assert.deepEqual(await page.locator('.nt-panel,.nt-body,.nt-save-bar,.nt-his-table,.nt-preview-stage').evaluateAll(nodes=>
          nodes.filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>[n.className,n.scrollWidth,n.clientWidth])),[],[lang,theme,width,section].join(' '))
        assert.equal(await page.evaluate(()=>scrollY),0)
        assert(!/¥|12000/.test(await page.locator('.nt-panel,.nt-wrap').evaluateAll(nodes=>nodes.map(n=>n.outerHTML).join(''))))
      }
      for(const [section,first] of Object.entries({form:'#nt-in-salary',display:'.nt-seg button',notify:'.nt-switch input',history:'.nt-his [role=switch]'})){
        await page.locator('[data-section='+section+']').click()
        await fullyVisible(page.locator(first).first())
        assert.equal(await page.locator('.nt-foot-actions [aria-pressed=true]').getAttribute('data-section'),section)
        if(section==='form'){
          assert.equal(await page.locator(first).inputValue(),'')
          assert.equal(await page.locator(first).getAttribute('type'),'password')
          assert((await page.locator('.nt-cal-d').first().boundingBox()).height>=32)
          assert.equal(await page.locator('.nt-form > .nt-sect').count(),3)
          await page.locator('.nt-cal-d').first().click()
          await gold('#nt-in-save')
        } else if(section==='display'){
          await page.locator('.nt-preview-stage .nt-preview-chip[role=img]').waitFor()
          assert(await page.evaluate(()=>Boolean(document.querySelector('.nt-preview-stage').compareDocumentPosition(document.querySelector('.nt-seg')) & Node.DOCUMENT_POSITION_FOLLOWING)))
          const preview=await page.locator('.nt-preview-stage').boundingBox()
          for (const control of await page.locator('.nt-display .nt-rowseg,.nt-display .nt-switch,.nt-display .nt-checks').all()) {
            const rect=await control.boundingBox()
            assert(Math.abs(rect.x-preview.x)<=1 && Math.abs(rect.width-preview.width)<=1, 'Align '+control+' with preview')
          }
          await gold('.nt-seg [aria-pressed=true]')
        } else if(section==='notify'){
          assert.equal(await page.locator('.nt-notify-state button').count(),1)
          assert.equal(await page.locator('.nt-seg button').count(),4)
          assert.equal(await page.locator('.nt-switch input[type=checkbox]').count(),3)
        } else {
          await page.locator('.nt-his-table button').first().click()
          await page.locator('.nt-day-head h3').waitFor()
          assert.equal(await page.locator('.nt-his-table th').count(),4)
          await gold('.nt-his-table [aria-expanded=true]')
          await fullyVisible(page.locator('.nt-day-collapse'))
        }
        await fit(section)
        await page.locator('[data-section=overview]').click()
      }
    },{theme,hideMoney:true})
  }
}))

test('UI privacy revalidation blanks the saved salary before paint and restores it only when allowed',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').click()
    await page.locator('[data-section=form]').click()
    const pay=page.locator('#nt-in-salary')
    assert.equal(await pay.inputValue(),'12000')
    async function delayRead(){
      await page.evaluate(()=>{
        window.resumeRead=null
        const original=IDBObjectStore.prototype.get
        IDBObjectStore.prototype.get=function(...args){
          const req=original.apply(this,args)
          if(this.name==='config' && this.transaction.mode==='readwrite'){
            IDBObjectStore.prototype.get=original
            req.addEventListener('success',()=>{
              const done=this.transaction.oncomplete
              this.transaction.oncomplete=()=>{window.resumeRead=done}
            })
          }
          return req
        }
        window.dispatchEvent(new Event('focus'))
      })
      await page.waitForFunction(()=>window.resumeRead && document.querySelector('#nt-in-salary').type==='password')
    }
    await delayRead()
    assert.equal(await pay.inputValue(),'')
    await page.evaluate(()=>resumeRead())
    await page.waitForFunction(()=>document.querySelector('#nt-in-salary').value==='12000')
    await pay.fill('18000')
    await delayRead()
    assert.equal(await pay.inputValue(),'18000')
    await pay.fill('')
    await page.evaluate(()=>resumeRead())
    await page.locator('#nt-in-salary[type=number]').waitFor()
    assert.equal(await pay.inputValue(),'')
    assert(await page.locator('#nt-in-save').isEnabled())
    await page.locator('#nt-in-save').click()
    await page.locator('.nt-save-bar .nt-err').waitFor()
    assert.equal(await page.evaluate(async()=>(await timer.loadConfig(false)).cfg.salary),12000)
  })
}))

test('UI audit: keyboard section entry keeps rings local to controls',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>mountTimer())
    await page.locator('.nt-chip').press('Enter')
    for (const [section,selector] of [['form','.nt-form'],['display','.nt-display'],['notify','.nt-display'],['history','.nt-his']]){
      await page.locator('[data-section='+section+']').press('Enter')
      const view=page.locator(selector)
      assert.deepEqual(await view.evaluate(el=>[document.activeElement===el,getComputedStyle(el).outlineStyle,getComputedStyle(el).boxShadow]),[true,'none','none'])
      await page.keyboard.press('Tab')
      assert(await view.evaluate(el=>el.contains(document.activeElement) && getComputedStyle(document.activeElement).outlineStyle==='solid'))
      if(section==='form'){
        await page.locator('.nt-cal-d').first().press('Space')
        assert.equal(await page.evaluate(()=>getComputedStyle(document.activeElement).outlineOffset),'-1px')
      }
      await page.locator('[data-section=overview]').press('Enter')
    }
  },{theme:'dark'})
}))

test('UI audit: timeline needle stays intact at both rounded ends',()=>harness(async(browser,url)=>{
  for(const hour of [8,19]) await scenario(browser,url,async page=>{
    await page.evaluate(hour=>{at=new Date(2026,11,11,hour).getTime();mountTimer()},hour)
    await page.locator('.nt-chip').click()
    const [left,right]=await page.locator('.nt-tl-now').evaluate(el=>{
      const rect=el.getBoundingClientRect(), track=el.closest('.nt-tl-track').getBoundingClientRect()
      return [rect.left-track.left,track.right-rect.right]
    })
    const margin=hour===8 ? left : right
    assert(margin>=4.5 && margin<=6,'needle margin '+margin)
  },{theme:'dark'})
}))

test('UX-02 remeasure the invalid field after a multiline save error shrinks the body',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.setViewportSize({width:310,height:390})
    await page.addStyleTag({content:'.nt-form .nt-sect-note{max-width:185px}.nt-save-bar .nt-err{line-height:1.65}'})
    await page.evaluate(()=>{document.documentElement.lang='en';mountTimer()})
    await page.locator('.nt-chip').click()
    await page.locator('[data-section=form]').click()
    const salary=page.locator('#nt-in-salary')
    await salary.fill('0')
    await page.locator('#nt-in-save').click()
    await fullyVisible(page.locator('.nt-save-bar .nt-err'),'.nt-panel')
    await fullyVisible(salary)
    assert(await salary.evaluate(el=>el===document.activeElement))
    assert.equal(await page.evaluate(()=>scrollY),0)
  },{theme:'dark'})
}))

test('stationery: stamp, headings, tracker and fun chip at the 420px breakpoint',()=>harness(async(browser,url)=>{
  for(const lang of ['zh','en']) for(const theme of ['light','dark']) await scenario(browser,url,async page=>{
    await page.setViewportSize({width:1366,height:768})
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.evaluate(lang=>{document.documentElement.lang=lang;mountTimer()},lang)
    const chip=page.locator('.nt-chip--fun')
    const style=(selector,key)=>page.locator(selector).first().evaluate((el,k)=>getComputedStyle(el)[k],key)
    assert.equal(await style('.nt-chip-visible .nt-chip-badge','borderStyle'),'none')
    const dockHeight=await page.locator('#dock').evaluate(el=>el.offsetHeight)
    await chip.press('Enter')
    await page.locator('.nt-hero').waitFor()
    assert.equal(await page.locator('#dock').evaluate(el=>el.offsetHeight),dockHeight)
    for(const heading of ['.nt-title','.nt-tl-title','.nt-dot-title']) assert.match(await style(heading,'fontFamily'),/Songti SC/)
    assert.match(await style('.nt-amount .val','fontFamily'),/monospace/)
    assert.match(await style('.nt-dots .done','backgroundImage'),/repeating-linear-gradient/)
    assert.deepEqual(await page.locator('.nt-day-key .done').evaluate(el=>[el.offsetWidth,el.offsetHeight]),[10,10])
    assert.equal(await style('.nt-tl-now','borderRadius'),'999px')
    assert.equal(await style('.nt-basis-footer','borderTopStyle'),'dashed')
    for(const [width,height] of [[1366,768],[421,720],[420,720],[360,780],[320,410],[310,390]]) {
      await page.setViewportSize({width,height})
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
      const result=await page.evaluate(()=>{
        const stamp=document.querySelector('.nt-stamp')
        const head=stamp.parentElement.getBoundingClientRect()
        const box=stamp.getBoundingClientRect()
        const matrix=new DOMMatrixReadOnly(getComputedStyle(stamp).transform)
        const chip=document.querySelector('.nt-chip--fun')
        const rect=chip.getBoundingClientRect()
        return [Math.round(Math.atan2(matrix.b,matrix.a)*180/Math.PI) || 0,
          box.top>=head.top && box.bottom<=head.bottom,rect.left>=0 && rect.right<=innerWidth,
          chip.querySelector('.nt-chip-visible').scrollWidth<=chip.querySelector('.nt-chip-visible').clientWidth+1,scrollY]
      })
      assert.deepEqual(result,[width>420?-2:0,true,true,true,0],[lang,theme,width].join(' '))
    }
    await page.setViewportSize({width:1366,height:768})
    await page.emulateMedia({reducedMotion:'reduce'})
    assert.equal(await style('.nt-stamp','transform'),'none')
    await page.locator('[data-section=form]').click()
    assert.equal(await style('.nt-form > .nt-pv','borderStyle'),'dashed')
    await checkPaperBacking(page.locator('.nt-form > .nt-pv').first())
    await checkPaperBacking(page.locator('.nt-save-bar'))
    assert.match(await style('.nt-form > .nt-pv','backgroundImage'),/linear-gradient/)
    assert.match(await style('.nt-sect-title','fontFamily'),/Songti SC/)
    await page.locator('[data-section=history]').click()
    assert.equal(await style('.nt-month-summary','borderStyle'),'solid')
    assert.equal(await style('.nt-month-summary','backgroundImage'),'none')
    await page.locator('.nt-his-table button').first().click()
    await checkPaperBacking(page.locator('.nt-his-day'))
  },{theme,mode:'fun'})
}))

test('stationery: due reminder fits a short viewport and preserves its close target',()=>harness(async(browser,url)=>{
  for(const lang of ['zh','en']) for(const theme of ['light','dark']) await scenario(browser,url,async page=>{
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.setViewportSize({width:310,height:390})
    await page.evaluate(lang=>{document.documentElement.lang=lang;at+=8*3600000;mountTimer()},lang)
    const reminder=page.locator('.nt-reminder')
    assert.match(await reminder.evaluate(el=>getComputedStyle(el).backgroundImage),/radial-gradient/)
    assert.equal(await reminder.evaluate(el=>getComputedStyle(el).borderRadius),'6px')
    assert.deepEqual(await reminder.evaluate(el=>{
      const box=el.getBoundingClientRect()
      const close=el.querySelector('.nt-reminder-x').getBoundingClientRect()
      return [getComputedStyle(el).borderLeftWidth,box.left>=0 && box.right<=innerWidth && box.top>=0 && box.bottom<=innerHeight,
        el.scrollWidth<=el.clientWidth,close.width>=24 && close.height>=24 && close.right<=box.right,scrollY]
    }),['3px',true,true,true,0])
    await page.locator('.nt-reminder-x').click()
    await reminder.waitFor({state:'hidden'})
  },{theme,notify:{atEnd:true}})
}))

test('medium stationery: layered paper, labels, private amounts and pressed controls',()=>harness(async(browser,url)=>{
  for (const theme of ['light','dark']) await scenario(browser,url,async page=>{
    await page.setViewportSize({width:1366,height:768})
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.evaluate(()=>mountTimer())
    const style=(selector,key)=>page.locator(selector).first().evaluate((el,k)=>getComputedStyle(el)[k],key)
    const paper=async selector=>{
      assert.match(await style(selector,'backgroundImage'),/linear-gradient.*6px.*radial-gradient/)
      assert.equal(await style(selector,'backgroundSize'),'100% 100%, 14px 14px')
    }
    await page.locator('.nt-chip').press('Enter')
    await paper('.nt-panel')
    assert.equal(await style('.nt-wrap .nt-chip','height'),'32px')
    assert.equal(await style('.nt-chip','borderRadius'),'999px')
    assert.match(await style('.nt-chip','backgroundImage'),/radial-gradient/)
    assert.equal(await style('.nt-chip-badge','borderRadius'),'0px')
    assert.equal(await style('.nt-hero','borderTopWidth'),'3px')
    assert.equal(await style('.nt-hero','borderRadius'),'6px')
    assert.match(await style('.nt-hero','boxShadow'),/2px 2px 0px/)
    assert.equal(await style('.nt-stamp','borderRadius'),'3px')
    assert.equal((await style('.nt-stamp','boxShadow')).match(/inset/g)?.length,2)
    assert.equal(await style('.nt-foot-actions','borderBottomStyle'),'solid')
    assert.equal(await style('.nt-close','boxShadow'),'none')
    assert.equal(await style('.nt-tl-track','borderLeftWidth'),'0px')
    assert.match(await style('.nt-tl-track','boxShadow'),/inset/)
    assert.match(await style('.nt-fill','backgroundImage'),/repeating-linear-gradient/)
    assert.match(await style('.nt-amount .val','backgroundImage'),/linear-gradient/)
    await page.locator('.nt-privacy').click()
    assert.equal(await style('.nt-amount-hid .val','backgroundImage'),'none')
    assert.equal(await page.locator('.nt-amount:not(.nt-amount-hid)').count(),0)
    const press=async(selector,reduced)=>{
      await page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'})
      await page.locator(selector).hover()
      await page.mouse.down()
      try { assert.equal(await style(selector,'transform'),reduced?'none':'matrix(1, 0, 0, 1, 1, 1)') }
      finally { await page.mouse.up() }
    }
    await press('[data-section=display]',false)
    assert.equal(await style('.nt-preview-stage','borderStyle'),'dashed')
    assert.match(await style('.nt-preview-stage','backgroundImage'),/radial-gradient/)
    await page.locator('.nt-rowseg').nth(3).locator('.nt-seg button').first().click()
    await page.locator('.nt-wrap .nt-chip[data-density=compact]').waitFor()
    assert.equal(await style('.nt-wrap .nt-chip','height'),'26px')
    await press('[data-section=form]',true)
    await page.locator('#nt-in-salary').fill('4567')
    await page.locator('.nt-close').click()
    await paper('.nt-modal')
  },{theme,mode:'fun'})
}))

test('medium stationery: long status stamps stay inside short headers beside the setup badge',()=>harness(async(browser,url)=>{
  for (const lang of ['zh','en']) for (const theme of ['light','dark']) await scenario(browser,url,async page=>{
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.evaluate(lang=>{document.documentElement.lang=lang;mountTimer()},lang)
    await page.locator('.nt-chip').press('Enter')
    await page.locator('.nt-head .nt-sample').waitFor()
    await checkPaperBacking(page.locator('.nt-head .nt-sample'))
    for(const [width,height] of [[421,720],[421,450],[420,720],[320,410],[310,390]]) {
      await page.setViewportSize({width,height})
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
      const issues=await page.locator('.nt-head').evaluate((head,labels)=>{
        const stamp=head.querySelector('.nt-stamp')
        const original=stamp.textContent
        const failures=[]
        for(const label of labels){
          stamp.textContent=label
          const rect=node=>node.getBoundingClientRect()
          const bounds=rect(head), box=rect(stamp)
          if(box.top<bounds.top || box.bottom>bounds.bottom || head.scrollWidth>head.clientWidth+1 ||
             box.left<rect(stamp.previousElementSibling).right || box.right>rect(stamp.nextElementSibling).left ||
             box.bottom>rect(document.querySelector('.nt-foot-actions')).top || scrollY!==0) failures.push(label)
        }
        stamp.textContent=original
        return failures
      },lang==='en'?['Past planned end','Times incomplete']:['已到计划下班时间','时间还没配全'])
      assert.deepEqual(issues,[],[lang,theme,width,height].join(' '))
    }
  },{theme,onboard:'skipped',salary:''})
}))

// Drive the existing scheduler without a focus event (which deliberately invalidates feedback).
async function mountGlance(page, lang='zh', time='09:00:00') {
  await page.evaluate(([lang,time])=>{
    document.documentElement.lang=lang
    window.at=Date.parse('2026-12-11T'+time+'+08:00')
    const timeout=window.setTimeout
    window.setTimeout=(fn,ms,...args)=>{
      if(fn?.name!=='refreshClock') return timeout(fn,ms,...args)
      window.pulse=fn
      return 0
    }
    window.flashes=[]
    const animate=Element.prototype.animate
    Element.prototype.animate=function(...args){
      if(this.matches('.nt-chip-int')) flashes.push([!!this.closest('.nt-preview-chip,.nt-chip-measure'),args[1].duration])
      return animate.apply(this,args)
    }
    mountTimer()
  },[lang,time])
  await page.locator('.nt-wrap .nt-chip').waitFor()
}

async function advanceChip(page,ms,event){
  await page.evaluate(async ([ms,event])=>{
    at+=ms
    if(event) window.dispatchEvent(new Event(event))
    else pulse()
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
  },[ms,event])
}

test('A02 chip only highlights a visible, continuous whole-unit crossing',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await mountGlance(page)
    const value=page.locator('.nt-wrap .nt-chip-visible .nt-chip-value')
    const width=()=>value.evaluate(el=>el.getBoundingClientRect().width)
    const first=await width()
    assert.equal(await value.textContent(),'¥0.00')
    await page.locator('.nt-chip').press('Enter')
    await page.locator('[data-section=display]').click()
    await page.locator('.nt-preview-chip').waitFor()
    for(let i=0;i<4;i++) await advanceChip(page,1000)
    assert.deepEqual(await page.evaluate(()=>flashes),[])
    await advanceChip(page,1000)
    assert.equal(await value.textContent(),'¥1.00')
    assert(Math.abs(await width()-first)<=1)
    assert.deepEqual(await page.evaluate(()=>flashes),[[false,180]])
    await advanceChip(page,-1000)
    await advanceChip(page,1000,'focus')
    await page.locator('.nt-wrap .nt-chip-int').first().waitFor({state:'attached'})
    await advanceChip(page,5000)
    await page.emulateMedia({reducedMotion:'reduce'})
    for(let i=0;i<5;i++) await advanceChip(page,1000)
    assert.equal(await value.textContent(),'¥3.00')
    assert.equal(await page.evaluate(()=>flashes.length),1)
    await page.locator('.nt-privacy').click()
    await page.locator('.nt-privacy[aria-pressed=true]:enabled').waitFor()
    assert.equal(await page.locator('.nt-chip-int,.nt-chip-dec').count(),0)
    assert(!await page.locator('.nt-chip').evaluateAll(nodes=>nodes.some(el=>/¥|3\.00/.test(el.outerHTML))))
  },{salary:132480}) // December has 23 working days, 0.20 per second
}))

test('A03 low pay still crosses after eight identical readings and masking cancels playback',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await mountGlance(page,'zh','09:20:35')
    const amount=page.locator('.nt-wrap .nt-chip-visible .nt-chip-value')
    await page.locator('.nt-chip').click()
    await page.locator('.nt-privacy:enabled').waitFor()
    await page.evaluate(()=>{
      const start=Element.prototype.animate
      Element.prototype.animate=function(...args){
        const anim=start.apply(this,args)
        if(this.matches('.nt-chip-int')){
          window.feedback=anim
          anim.pause()
        }
        return anim
      }
    })
    for(let i=0;i<8;i++){
      await advanceChip(page,1000)
      assert.equal(await amount.textContent(),'¥0.99')
    }
    await advanceChip(page,1000)
    assert.equal(await amount.textContent(),'¥1.00')
    assert.deepEqual(await page.evaluate(()=>flashes),[[false,180]])
    assert.equal(await page.evaluate(()=>feedback.effect.getKeyframes().length),2)
    await page.locator('.nt-privacy').click()
    await page.locator('.nt-privacy[aria-pressed=true]:enabled').waitFor()
    assert.equal(await page.evaluate(()=>feedback.playState),'idle')
    assert(!await page.locator('.nt-wrap').evaluate(el=>/¥|1\.00/.test(el.outerHTML)))
    await page.locator('.nt-privacy').click()
    await amount.waitFor()
    assert.equal(await page.evaluate(()=>flashes.length),1)
  },{salary:530,mode:'mini'})
}))

test('A04 a short foreground recheck masks the chip before the next frame and skips the crossing',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await mountGlance(page,'zh','09:00:04')
    await page.evaluate(()=>{
      const get=IDBObjectStore.prototype.get
      IDBObjectStore.prototype.get=function(...args){
        const req=get.apply(this,args)
        if(this.name==='config' && this.transaction.mode==='readwrite'){
          IDBObjectStore.prototype.get=get
          req.addEventListener('success',()=>{
            const done=this.transaction.oncomplete
            this.transaction.oncomplete=()=>{window.resumeRead=done}
          })
        }
        return req
      }
      Object.defineProperty(document,'hidden',{configurable:true,value:true})
      document.dispatchEvent(new Event('visibilitychange'))
      at+=1000
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.waitForFunction(()=>window.resumeRead)
    assert(!await page.locator('.nt-wrap').evaluate(el=>/¥|0\.80|1\.00/.test(el.outerHTML)))
    await page.evaluate(()=>resumeRead())
    await page.locator('.nt-chip-visible .nt-chip-int').waitFor()
    assert.deepEqual(await page.evaluate(()=>flashes),[])
  },{salary:132480,mode:'fun'})
}))

test('B05 full status moves to the next boundary without revealing pay or changing the other modes',()=>harness(async(browser,url)=>{
  for(const lang of ['zh','en']) for(const theme of ['light','dark']) await scenario(browser,url,async page=>{
    await mountGlance(page,lang,'11:59:01')
    const chip=page.locator('.nt-wrap .nt-chip')
    const badge=chip.locator('[data-field=status]')
    const zh=lang==='zh'
    assert.equal(await badge.textContent(),zh?'距午休 <1分':'Lunch in <1m')
    assert((await chip.getAttribute('title')).includes(zh?'不到 1 分钟':'less than 1 minute'))
    await advanceChip(page,59000)
    assert.equal(await badge.textContent(),zh?'休息中 · 1小时后复工':'Back in 1h')
    await advanceChip(page,3541000)
    await chip.press('Enter')
    await page.locator('[data-section=display]').click()
    await page.locator('.nt-preview-chip').waitFor()
    await page.emulateMedia({reducedMotion:'reduce'})
    for(const [width,height] of [[310,390],[320,410],[360,780],[1366,768],[1920,1080]]) {
      await page.setViewportSize({width,height})
      await advanceChip(page,0)
      const badges=page.locator('.nt-chip [data-field=status]')
      assert.deepEqual(await badges.allTextContents(),Array(2).fill(zh?'休息中 · <1分后复工':'Back in <1m'))
      assert(await badges.evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1)))
      assert(await page.locator('.nt-chip').evaluateAll(nodes=>nodes.every(el=>
        !el.outerHTML.includes('¥') && el.getBoundingClientRect().right<=innerWidth+1 && scrollY===0)))
    }
    await advanceChip(page,59000)
    assert.equal(await badge.textContent(),zh?'距下班 5小时':'End in 5h')
    await advanceChip(page,18000000)
    assert.equal(await badge.count(),0)
    await chip.locator('[data-field=end]').waitFor()
  },{hideMoney:true,theme})
  for(const config of [{mode:'mini'},{mode:'fun'},{fields:{status:false}},{salary:'',onboard:'skipped'}]){
    await scenario(browser,url,async page=>{
      await mountGlance(page,'zh','12:30:00')
      const chip=page.locator('.nt-wrap .nt-chip')
      assert.equal(await chip.locator('[data-field=status]').count(),0)
      assert(!/复工|距午休/.test(await chip.evaluate(el=>el.outerHTML)))
      if(config.mode==='fun') assert.match(await chip.textContent(),/距离解放还有 5 小时 30 分/)
      if(config.salary==='') {
        assert.equal(await chip.locator('[data-field=setup]').count(),1)
        assert(!/¥/.test(await chip.evaluate(el=>el.outerHTML)))
      }
    },config)
  }
}))

test('B03 a narrow overnight badge keeps the service date and break time together',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.setViewportSize({width:310,height:390})
    await page.evaluate(async()=>{
      document.documentElement.lang='en'
      const base=await timer.loadConfig(true)
      const day={kind:'custom',intervals:[{start:'22:00',end:'01:00',endDayOffset:1},
        {start:'01:30',end:'06:00',startDayOffset:1,endDayOffset:1}]}
      await timer.commitPatch({overrides:{'2026-12-11':day}},base.revision,base)
      at=Date.parse('2026-12-12T00:30:00+08:00')
      mountTimer()
    })
    await page.locator('[data-field=serviceDate]').waitFor()
    const badge=page.locator('[data-field=status]')
    assert.equal(await badge.textContent(),'Break in 30m')
    assert(await badge.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  },{hideMoney:true})
}))

test('mecha theme: selection, persistence, 320x410 bilingual layout, privacy and chip height',()=>harness(async(browser,url)=>{
  for(const lang of ['zh','en']) await scenario(browser,url,async page=>{
    await page.setViewportSize({width:320,height:410})
    await mountGlance(page,lang,'15:24:00')
    const chip=page.locator('.nt-wrap .nt-chip')
    await chip.click()
    await page.locator('[data-section=display]').click()
    const group=page.locator('.nt-seg').first()
    const buttons=group.locator('button')
    assert.equal(await buttons.count(),3)
    const mechaBtn=buttons.nth(2)
    assert.equal(await mechaBtn.textContent(),lang==='zh'?'机甲':'Mecha')
    assert(await buttons.evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1)))
    await mechaBtn.click()
    await page.locator('.nt-wrap[data-nt=mecha]').waitFor()
    await page.locator('.nt-layer[data-nt=mecha]').waitFor()
    await page.locator('.nt-toast[data-nt=mecha]').waitFor()
    assert.equal(await mechaBtn.getAttribute('aria-pressed'),'true')
    // Appearance row becomes muted and disabled under mecha style
    assert.equal(await page.locator('.nt-rowseg').nth(1).getAttribute('data-muted'),'true')
    assert(await page.locator('.nt-rowseg').nth(1).locator('button').evaluateAll(nodes=>nodes.every(el=>el.disabled)))
    const chipHeight=await chip.evaluate(el=>el.getBoundingClientRect().height)
    assert(chipHeight>=31.5 && chipHeight<=36,'mecha cozy chip height '+chipHeight)
    const heroBg=await page.locator('.nt-layer .nt-panel').evaluate(el=>getComputedStyle(el).backgroundColor)
    assert.notEqual(heroBg,'rgba(0, 0, 0, 0)')
    await page.locator('.nt-privacy').click()
    await page.locator('.nt-privacy[aria-pressed=true]:enabled').waitFor()
    assert(!await page.locator('.nt-wrap').evaluate(el=>/¥|\d+\.\d\d/.test(el.outerHTML)))
    await page.reload()
    await mountGlance(page,lang,'15:24:00')
    await page.locator('.nt-wrap[data-nt=mecha]').waitFor()
    assert(!await page.locator('.nt-wrap').evaluate(el=>/¥|\d+\.\d\d/.test(el.outerHTML)))
  },{salary:12000})
  await scenario(browser,url,async page=>{
    await mountGlance(page,'zh','09:00:00')
    await page.locator('.nt-wrap[data-nt=mecha]').waitFor()
    const chip=page.locator('.nt-wrap .nt-chip')
    assert(await chip.evaluate(el=>el.getBoundingClientRect().height)<=28,'mecha compact chip height')
    for(let i=0;i<4;i++) await advanceChip(page,1000)
    await advanceChip(page,1000)
    assert.deepEqual(await page.evaluate(()=>flashes),[[false,180]])
    await page.emulateMedia({reducedMotion:'reduce'})
    for(let i=0;i<5;i++) await advanceChip(page,1000)
    assert.equal(await page.evaluate(()=>flashes.length),1)
  },{salary:132480,theme:'mecha',density:'compact'})
}))

test('P1-1 switching to and from mecha theme re-fits visible chip fields without clipping',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    await page.setViewportSize({width:1000,height:780})
    await mountGlance(page,'zh','10:00:00')
    const measure=()=>page.evaluate(()=>{
      const chip=document.querySelector('.nt-wrap .nt-chip')
      const dock=document.querySelector('#dock')
      const visible=[...document.querySelectorAll('.nt-wrap .nt-chip-visible > *')]
      return {
        nt:document.querySelector('.nt-wrap').dataset.nt,
        shown:visible.length,
        chipW:chip.getBoundingClientRect().width,
        dockExtra:window.innerWidth-dock.clientWidth,
        clipped:visible.filter(el=>el.scrollWidth>el.clientWidth+0.5).map(el=>[el.className,el.clientWidth,el.scrollWidth])
      }
    })
    // Compute a font-agnostic threshold viewport where dark fits all 6 items with 2px headroom,
    // while mecha's wider horizontal padding forces an immediate re-fit down to 5 items.
    const wide=await measure()
    assert.equal(wide.shown,6)
    let threshold=Math.ceil(wide.chipW+wide.dockExtra+2)
    if (threshold<=640) {
      await page.setViewportSize({width:636,height:780})
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
      const narrow=await measure()
      threshold=Math.min(640,Math.ceil(narrow.chipW+narrow.dockExtra+2))
    }
    await page.setViewportSize({width:threshold,height:780})
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    const before=await measure()
    assert.equal(before.nt,'dark')
    assert.equal(before.shown,6)
    assert.deepEqual(before.clipped,[])
    await page.locator('.nt-wrap .nt-chip').click()
    await page.locator('[data-section=display]').click()
    const styleSeg=page.locator('.nt-seg').first()
    const toneSeg=page.locator('.nt-seg').nth(1)
    await styleSeg.locator('button').nth(2).click()
    await page.locator('.nt-wrap[data-nt=mecha]').waitFor()
    await page.waitForFunction(()=>document.querySelectorAll('.nt-wrap .nt-chip-visible > *').length===5)
    const mecha=await measure()
    assert.equal(mecha.nt,'mecha')
    assert.equal(mecha.shown,5)
    assert(mecha.chipW<before.chipW,`expected shrunk chip width (${mecha.chipW} < ${before.chipW})`)
    assert.deepEqual(mecha.clipped,[])
    await styleSeg.locator('button').nth(0).click()
    await toneSeg.locator('button').nth(2).click()
    await page.locator('.nt-wrap[data-nt=dark]').waitFor()
    await page.waitForFunction(()=>document.querySelectorAll('.nt-wrap .nt-chip-visible > *').length===6)
    const restored=await measure()
    assert.equal(restored.nt,'dark')
    assert.equal(restored.shown,6)
    assert.deepEqual(restored.clipped,[])
    assert.deepEqual(errors,[])
  },{salary:12000,theme:'dark',fields:{amount:true,month:true,rate:true,status:true,progress:true}})
}))

test('P1-2 test reminder renders an isolated in-app test banner and accurate failure feedback',()=>harness(async(browser,url)=>{
  // Denied permission: displays real test .nt-reminder without overwriting a formal due reminder or writing ledger.
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>{
      window.Notification=class MockNotification{ static permission='denied' }
      document.documentElement.lang='zh'
      at=Date.parse('2026-12-11T18:01:00+08:00')
      mountTimer()
    })
    const reminder=page.locator('.nt-reminder')
    await reminder.waitFor({timeout:2000})
    assert.match(await reminder.innerText(),/到计划下班时间了/)
    await page.locator('.nt-wrap .nt-chip').click()
    await page.locator('[data-section=notify]').click()
    await page.locator('.nt-notify-state button').click()
    await page.waitForFunction(()=>document.querySelector('.nt-reminder')?.textContent?.includes('测试提醒'))
    assert.match(await reminder.innerText(),/测试提醒 · 面板测试横幅/)
    const statusText=await page.locator('.nt-notify-state [role=status]').innerText()
    assert.match(statusText,/测试结果 · 已显示面板测试横幅/)
    assert.match(statusText,/本次仅显示面板测试横幅。系统通知：已阻止。/)
    assert(!statusText.includes('下班提醒显示正常'))
    const ledgerKeys=await page.evaluate(()=>transact(s=>{
      const req=s('fired').getAllKeys()
      return ()=>req.result
    },'dsh-niuma-timer.reminders'))
    assert(!ledgerKeys.some(key=>String(key).includes('test')))
    await page.locator('.nt-reminder-x').click()
    await page.waitForFunction(()=>document.querySelector('.nt-reminder')?.textContent?.includes('到计划下班时间了'))
    assert.match(await reminder.innerText(),/到计划下班时间了/)
  },{salary:12000,notify:{atEnd:true}})

  // Granted permission + onerror: displays real test banner and updates heading to failure without contradiction.
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>{
      window.Notification=class MockNotification{
        static permission='granted'
        constructor(){ setTimeout(()=>{ if(this.onerror) this.onerror(new Event('error')) },20) }
      }
      document.documentElement.lang='zh'
      at=Date.parse('2026-12-11T10:00:00+08:00')
      mountTimer()
    })
    await page.locator('.nt-wrap .nt-chip').waitFor()
    await page.locator('.nt-wrap .nt-chip').click()
    await page.locator('[data-section=notify]').click()
    await page.locator('.nt-notify-state button').click()
    const reminder=page.locator('.nt-reminder')
    await reminder.waitFor({timeout:2000})
    assert.match(await reminder.innerText(),/测试提醒 · 面板测试横幅/)
    await page.waitForFunction(()=>document.querySelector('.nt-notify-state [role=status] strong')?.textContent?.includes('系统通知发送失败'))
    const statusText=await page.locator('.nt-notify-state [role=status]').innerText()
    assert.match(statusText,/测试结果 · 系统通知发送失败/)
    assert.match(statusText,/系统通知发送失败，面板测试横幅已显示。/)
    assert(!statusText.includes('下班提醒显示正常'))
    const ledgerCount=await page.evaluate(()=>transact(s=>{
      const req=s('fired').count()
      return ()=>req.result
    },'dsh-niuma-timer.reminders'))
    assert.equal(ledgerCount,0)
    await page.locator('.nt-reminder-x').click()
    assert.equal(await reminder.count(),0)
  },{salary:12000})
}))

test('U01 capsule quick privacy toggle via Shift+click and H key without opening panel',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>{
      document.documentElement.lang='zh'
      at=Date.parse('2026-12-11T10:30:00+08:00')
      mountTimer()
    })
    const chip=page.locator('.nt-wrap .nt-chip')
    await chip.waitFor()
    assert.equal(await chip.getAttribute('aria-keyshortcuts'),'H')
    assert.equal(await chip.evaluate(el=>getComputedStyle(el).userSelect),'none')
    assert.match(await chip.innerText(),/¥/)

    // Shift+click hides amounts without opening the panel and leaves zero money leak
    await chip.click({modifiers:['Shift']})
    await page.waitForFunction(()=>!document.querySelector('.nt-wrap').outerHTML.includes('¥'))
    assert.equal(await page.locator('.nt-panel').count(),0)
    assert.equal(await chip.getAttribute('aria-expanded'),'false')
    assert(!/¥|12000|\d+\.\d\d/.test(await page.locator('.nt-wrap').evaluate(el=>el.outerHTML)))

    // Double Shift+click (detail>=2) does not accidentally restore amounts
    await chip.evaluate(el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,shiftKey:true,detail:2})))
    await page.waitForTimeout(80)
    assert(!/¥/.test(await page.locator('.nt-wrap').evaluate(el=>el.outerHTML)))

    // Single Shift+click restores amounts without opening the panel
    await chip.click({modifiers:['Shift']})
    await page.waitForFunction(()=>document.querySelector('.nt-wrap').outerHTML.includes('¥'))
    assert.equal(await page.locator('.nt-panel').count(),0)

    // Keyboard H toggles privacy without opening panel; repeat is ignored; Enter still opens
    await chip.focus()
    await page.keyboard.press('h')
    await page.waitForFunction(()=>!document.querySelector('.nt-wrap').outerHTML.includes('¥'))
    assert.equal(await page.locator('.nt-panel').count(),0)
    await chip.evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'h',repeat:true,bubbles:true,cancelable:true})))
    await page.waitForTimeout(80)
    assert(!/¥/.test(await page.locator('.nt-wrap').evaluate(el=>el.outerHTML)))
    await page.keyboard.press('H')
    await page.waitForFunction(()=>document.querySelector('.nt-wrap').outerHTML.includes('¥'))
    await page.keyboard.press('Enter')
    await page.locator('.nt-panel').waitFor()
    await page.locator('[data-section=display]').click()
    assert.match(await page.locator('.nt-display').innerText(),/按住 Shift 点击胶囊/)
    await page.locator('.nt-close').click()

    // Closed-panel write failure keeps local mask, shows error toast, and shows header retry on open
    await page.evaluate(()=>{
      const original=IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put=function(...args){
        if(this.name==='config'){
          IDBObjectStore.prototype.put=original
          throw new Error('simulated write failure')
        }
        return original.apply(this,args)
      }
    })
    await chip.click({modifiers:['Shift']})
    await page.locator('.nt-toast.err').waitFor()
    assert.match(await page.locator('.nt-toast.err').innerText(),/本窗口已隐藏，偏好未保存/)
    assert(!/¥/.test(await page.locator('.nt-wrap').evaluate(el=>el.outerHTML)))
    await chip.click()
    await page.locator('.nt-privacy-error').waitFor()
  },{salary:12000})

  // Empty/unconfigured state safely ignores Shift+click and H key
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>{ document.documentElement.lang='zh'; mountTimer() })
    await page.locator('.nt-mask').waitFor()
    await page.getByRole('button',{name:'稍后设置'}).click()
    const chip=page.locator('.nt-wrap .nt-chip')
    await chip.waitFor()
    await chip.click({modifiers:['Shift']})
    await chip.focus()
    await page.keyboard.press('h')
    await page.waitForTimeout(80)
    assert.equal(await page.locator('.nt-panel').count(),0)
    assert.equal(await page.locator('.nt-toast.err').count(),0)
  },null)
}))

test('U02 & U03 monthly workday progress and next planned shift across themes and privacy',()=>harness(async(browser,url)=>{
  // Working day: shows .nt-month-meta, does not show .nt-next-shift
  await scenario(browser,url,async page=>{
    await page.evaluate(()=>{
      document.documentElement.lang='zh'
      at=Date.parse('2026-12-11T10:30:00+08:00')
      mountTimer()
    })
    await page.locator('.nt-wrap .nt-chip').click()
    await page.locator('.nt-month-meta').waitFor()
    assert.match(await page.locator('.nt-month-meta').innerText(),/本月已过 8 \/ 共 23 个计划工作日 · 剩余 15 天/)
    assert.equal(await page.locator('.nt-next-shift').count(),0)
  },{salary:12000})

  // Off day + rest day with official makeup workday + hidden amounts across all 3 themes at 320x410
  for (const theme of ['light','dark','mecha']) await scenario(browser,url,async page=>{
    await page.setViewportSize({width:320,height:410})
    await page.evaluate(async()=>{
      document.documentElement.lang='zh'
      at=Date.parse('2026-09-18T19:00:00+08:00')
      const snap=await timer.loadConfig(true)
      await timer.commitPatch({ schedule:{ ...snap.cfg.schedule, holiday:{ region:'CN', enabled:true } } }, snap.revision, snap)
      mountTimer()
    })
    await page.locator('.nt-wrap .nt-chip').click()
    await page.locator('.nt-month-meta').waitFor()
    await page.locator('.nt-next-shift').waitFor()
    assert.match(await page.locator('.nt-next-shift').innerText(),/下次计划上班：09-20（周日）09:00（调休补班）/)
    assert.equal(await page.locator('.nt-rate,.nt-meta,.nt-foot').count(),0)
    assert(!/¥|12000/.test(await page.locator('.nt-panel,.nt-wrap').evaluateAll(nodes=>nodes.map(n=>n.outerHTML).join(''))))
    const overflow=await page.locator('.nt-panel,.nt-body').evaluateAll(nodes=>nodes.filter(n=>n.scrollWidth>n.clientWidth+1).length)
    assert.equal(overflow,0,'overflow in '+theme)
  },{salary:12000,theme,hideMoney:true})
}))

test('U04 history back-to-current-month and privacy-safe local CSV export',()=>harness(async(browser,url)=>{
  await scenario(browser,url,async page=>{
    await page.evaluate(async()=>{
      document.documentElement.lang='zh'
      at=Date.parse('2026-12-11T10:30:00+08:00')
      window.downloads=[]
      const origCreate=URL.createObjectURL
      const origClick=HTMLAnchorElement.prototype.click
      URL.createObjectURL=blob=>{
        const id='blob:test-'+window.downloads.length
        window.downloads.push({id,blob,filename:''})
        return id
      }
      HTMLAnchorElement.prototype.click=function(){
        const hit=window.downloads.find(item=>item.id===this.href)
        if(hit) hit.filename=this.download
        else origClick.call(this)
      }
      window._origCreate=origCreate
      mountTimer()
    })
    await page.locator('.nt-wrap .nt-chip').click()
    await page.locator('[data-section=history]').click()
    await page.locator('.nt-month-summary').waitFor()
    // Empty month: export disabled, no "back to current month" button on current month
    assert.equal(await page.locator('.nt-his-export').isDisabled(),true)
    assert.equal(await page.locator('.nt-his-current').count(),0)

    // Enable history recording so current day draft exists
    await page.locator('.nt-his [role=switch]').click()
    await page.waitForFunction(()=>!document.querySelector('.nt-his-export')?.disabled)

    // Navigate to previous month -> "back to current month" appears AFTER prev/next (index 2)
    await page.locator('.nt-his .nt-cal-bar button').nth(0).click()
    await page.waitForFunction(()=>document.querySelector('.nt-his .nt-cal-bar strong')?.textContent==='2026-11')
    assert.equal(await page.locator('.nt-his .nt-cal-bar button').count(),3)
    assert.equal(await page.locator('.nt-his .nt-cal-bar button').nth(2).textContent(),'回到本月')
    await page.locator('.nt-his-current').click()
    await page.waitForFunction(()=>document.querySelector('.nt-his .nt-cal-bar strong')?.textContent==='2026-12')
    assert.equal(await page.locator('.nt-his-current').count(),0)

    // Visible export contains BOM, 7 columns, and numeric estimate
    await page.waitForFunction(()=>!document.querySelector('.nt-his-export')?.disabled)
    await page.locator('.nt-his-export').click()
    const visibleExport=await page.evaluate(async()=>{
      const item=window.downloads.at(-1)
      const bytes=[...new Uint8Array(await item.blob.arrayBuffer()).slice(0,3)]
      return { filename:item.filename, bom:bytes, text:await item.blob.text() }
    })
    assert.equal(visibleExport.filename,'niuma-history-2026-12.csv')
    assert.deepEqual(visibleExport.bom,[0xef,0xbb,0xbf])
    assert(visibleExport.text.startsWith('日期,状态,类型,计划工时(分钟),估算收入(元),确认加班次数,确认加班(分钟)\r\n'))
    assert.match(visibleExport.text,/2026-12-11,暂存,工作日,480,\d+\.\d\d,0,0/)

    // Privacy check during active local mask (simulated write failure keeps checking/localMask)
    await page.evaluate(()=>{
      const original=IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put=function(...args){
        if(this.name==='config'){
          IDBObjectStore.prototype.put=original
          throw new Error('mask-window')
        }
        return original.apply(this,args)
      }
    })
    await page.locator('.nt-privacy').click()
    await page.locator('.nt-privacy-error').waitFor()
    await page.locator('.nt-his-export').click()
    const maskedExport=await page.evaluate(async()=>{
      const item=window.downloads.at(-1)
      return { filename:item.filename, text:await item.blob.text() }
    })
    assert.equal(maskedExport.filename,'niuma-history-2026-12.csv')
    assert(maskedExport.text.includes('2026-12-11,暂存,工作日,480,已隐藏,0,0'))
    assert(!/\d+\.\d\d/.test(maskedExport.text))
  },{salary:12000})
}))

test('G01-05 liquid glass theme: orthogonal entry, adaptive dark/light, SVG lens lifecycle, reduced motion, privacy and 310px layout',()=>harness(async(browser,url)=>{
  for (const lang of ['zh','en']) await scenario(browser,url,async page=>{
    await page.setViewportSize({width:310,height:390})
    await page.emulateMedia({colorScheme:'light',reducedMotion:'no-preference'})
    await mountGlance(page,lang,'10:30:00')
    const chip=page.locator('.nt-wrap .nt-chip')
    await chip.click()
    await page.locator('[data-section=display]').click()
    const styleSeg=page.locator('.nt-seg').nth(0)
    const toneSeg=page.locator('.nt-seg').nth(1)
    assert.equal(await styleSeg.locator('button').count(),3)
    assert.equal(await toneSeg.locator('button').count(),3)
    assert(await styleSeg.locator('button').evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1)))
    assert(await toneSeg.locator('button').evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth+1)))

    // Switch to Liquid Glass (inherits 'auto' -> resolves to glass-light on light system)
    await styleSeg.locator('button').nth(1).click()
    await page.locator('.nt-wrap[data-nt=glass-light]').waitFor()
    await page.locator('.nt-layer[data-nt=glass-light]').waitFor()
    await page.locator('svg[data-dsh-niuma-glass]').waitFor({state:'attached'})
    assert.equal(await styleSeg.locator('button').nth(1).getAttribute('aria-pressed'),'true')
    assert.equal(await toneSeg.locator('button').nth(0).getAttribute('aria-pressed'),'true')
    const cozyH=await chip.evaluate(el=>el.getBoundingClientRect().height)
    assert(cozyH>=31.5 && cozyH<=36,'glass cozy chip height '+cozyH)

    // System dark switch updates adaptive glass to glass-dark live without reload
    await page.emulateMedia({colorScheme:'dark'})
    await page.locator('.nt-wrap[data-nt=glass-dark]').waitFor()
    await page.locator('.nt-layer[data-nt=glass-dark]').waitFor()

    // Explicit Light override ignores dark system scheme
    await toneSeg.locator('button').nth(1).click()
    await page.locator('.nt-wrap[data-nt=glass-light]').waitFor()

    // Reduced motion removes SVG lens filter cleanly without error
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.waitForFunction(()=>document.querySelectorAll('svg[data-dsh-niuma-glass]').length===0)
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.locator('svg[data-dsh-niuma-glass]').waitFor({state:'attached'})

    // No horizontal overflow at 310x390 and zero privacy leakage when hidden
    await page.locator('[data-section=overview]').click()
    await page.locator('.nt-hero').waitFor()
    assert.equal(await page.locator('.nt-panel,.nt-body').evaluateAll(nodes=>nodes.filter(n=>n.scrollWidth>n.clientWidth+1).length),0)
    await page.locator('.nt-privacy').click()
    await page.locator('.nt-amount-hid').waitFor()
    assert(!/¥|12000/.test(await page.locator('.nt-panel,.nt-wrap').evaluateAll(nodes=>nodes.map(n=>n.outerHTML).join(''))))

    // Switching back to stationery removes SVG lens completely
    await page.locator('[data-section=display]').click()
    await styleSeg.locator('button').nth(0).click()
    await page.locator('.nt-wrap[data-nt=light]').waitFor()
    assert.equal(await page.locator('svg[data-dsh-niuma-glass]').count(),0)
  },{salary:12000})

  // Compact density + persistence on glass-dark
  await scenario(browser,url,async page=>{
    await mountGlance(page,'zh','10:30:00')
    await page.locator('.nt-wrap[data-nt=glass-dark]').waitFor()
    await page.locator('svg[data-dsh-niuma-glass]').waitFor({state:'attached'})
    const compactH=await page.locator('.nt-wrap .nt-chip').evaluate(el=>el.getBoundingClientRect().height)
    assert(compactH<=28,'glass compact chip height '+compactH)
  },{salary:12000,theme:'glass-dark',density:'compact'})
}))

test('R01-03 5-tab navigation, footer basis placement, decimal typography and de-boxed chip across preserved themes',()=>harness(async(browser,url)=>{
  for (const theme of ['light','glass-light','glass-dark','mecha']) await scenario(browser,url,async page=>{
    await page.setViewportSize({width:1366,height:768})
    await mountGlance(page,'zh','10:30:00')
    await page.locator('.nt-chip').click()
    // 5 unified tabs with overview active by default and stable header title
    const tabs=page.locator('.nt-foot-actions button')
    assert.equal(await tabs.count(),5)
    assert.equal(await page.locator('[data-section=overview]').getAttribute('aria-pressed'),'true')
    assert.equal(await page.locator('.nt-head .nt-title').count(),1)
    // Hero amount splits integer/decimal cleanly and basis sits inside month footer
    assert.equal(await page.locator('.nt-hero .nt-val-dec').count(),1)
    assert.equal(await page.locator('.nt-hero .nt-basis').count(),0)
    assert.equal(await page.locator('.nt-month .nt-basis-footer .nt-basis').count(),1)
    // Chip status badge is de-boxed (borderless) while preserving 32px height
    const chipMetrics=await page.locator('.nt-wrap .nt-chip').evaluate(el=>{
      const badge=el.querySelector('.nt-chip-visible .nt-chip-badge')
      const bs=getComputedStyle(badge)
      return [Math.round(el.getBoundingClientRect().height), bs.borderTopWidth, bs.backgroundColor]
    })
    assert.deepEqual(chipMetrics,[32,'0px','rgba(0, 0, 0, 0)'])
    // Display section uses unified segmented control for mode selection (no .nt-modes button wall)
    await page.locator('[data-section=display]').click()
    assert.equal(await page.locator('.nt-modes').count(),0)
    assert.equal(await page.locator('.nt-head .nt-title').count(),1)
    assert.equal(await page.locator('[data-section=display]').getAttribute('aria-pressed'),'true')
    // Returning to overview via tab restores dashboard and hides display settings
    await page.locator('[data-section=overview]').click()
    await page.locator('.nt-hero').waitFor()
    assert.equal(await page.locator('[data-section=overview]').getAttribute('aria-pressed'),'true')
  },{salary:12000,theme})
}))
