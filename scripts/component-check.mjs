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
