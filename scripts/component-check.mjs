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
