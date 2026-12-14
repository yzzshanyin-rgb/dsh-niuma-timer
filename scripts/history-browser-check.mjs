import assert from 'node:assert/strict'

const at = (m,d,h=0,minute=0) => new Date(2026,m-1,d,h,minute).getTime()
const legacy = { salary:12000, start:'09:00', end:'18:00', breakStart:'12:00', breakMin:60, onboard:'done' }

function clock(page, time) {
  return page.evaluate(at => { timer.clock.now = () => at },time)
}

function history(page, method, ...args) {
  return page.evaluate(([method,args]) => timer.history[method](...args),[method,args])
}

function overtime(page, action, revision, options = {}) {
  return page.evaluate(([action,revision,options]) => timer.changeOvertime(action,revision,undefined,options),[action,revision,options])
}

async function switchHistory(page, enabled) {
  const current=await history(page,'status')
  return history(page,'setEnabled',enabled,current.configRevision,current.generation)
}

async function config(page, patch) {
  return page.evaluate(async patch => {
    const base=await timer.loadConfig(false)
    return timer.commitPatch(patch,base.revision,base)
  },patch)
}

export async function checkHistory(browser,url) {
  const context=await browser.newContext()
  try {
    const a=await context.newPage()
    const b=await context.newPage()
    await Promise.all([a.goto(url),b.goto(url)])
    await clock(a,at(12,7,14))
    await clock(b,at(12,7,14))
    await a.evaluate(value=>localStorage.setItem('dsh-niuma-timer.v1',JSON.stringify(value)),legacy)
    await a.evaluate(()=>timer.loadConfig(true))
    assert.equal((await history(a,'status')).enabled,false)
    assert.equal((await history(a,'reconcile')).changed,false)
    assert((await history(a,'listMonth','2026-12')).rows.every(row=>!row.state&&!row.overtimeCount))

    const enabled=await switchHistory(a,true)
    assert.equal(enabled.status,'saved')
    const day='2026-12-07'
    const initial=(await history(a,'getDay',day)).daily
    assert.equal(initial.state,'draft')
    assert.equal(initial.plannedSeconds,28800)
    await clock(a,at(12,7,17))
    assert.equal((await config(a,{salary:16800})).status,'saved')
    const updated=(await history(a,'getDay',day)).daily
    assert(updated.estimatedIncomeMinor>initial.estimatedIncomeMinor)
    assert.equal(updated.revision,initial.revision+1)

    await clock(a,at(12,10,10))
    await clock(b,at(12,10,10))
    const same=await Promise.all([history(a,'reconcile',enabled.generation),history(b,'reconcile',enabled.generation)])
    assert.equal(same.filter(item=>item.changed).length,1)
    const finalized=(await history(b,'getDay',day)).daily
    assert.equal(finalized.state,'finalized')
    assert.equal(finalized.revision,updated.revision+1)
    assert.equal((await config(a,{salary:21500})).status,'saved')
    assert.deepEqual((await history(b,'getDay',day)).daily,finalized)
    await clock(a,at(12,7,15))
    await history(a,'reconcile',enabled.generation)
    assert.deepEqual((await history(a,'getDay',day)).daily,finalized)
    const listings=await history(b,'listMonth','2026-12')
    assert.equal(listings.rows[7].state,undefined)
    assert.equal(listings.rows[8].state,undefined)
    assert.equal(listings.rows[9].state,'draft')
    await clock(a,at(12,12,12))
    await history(a,'reconcile',enabled.generation)
    const rest=(await history(a,'getDay','2026-12-12')).daily
    assert.deepEqual([rest.dayType,rest.estimatedIncomeMinor],['rest',0])

    await clock(a,at(12,31,23,30))
    await clock(b,at(12,31,23,30))
    assert.equal((await history(a,'getDay','2026-12-31')).daily,null)
    const current=(await overtime(a,'recover')).record
    const started=await Promise.all([overtime(a,'start',current.revision,{operationId:'start-a'}),
      overtime(b,'start',current.revision,{operationId:'start-b'})])
    assert.equal(started.filter(item=>item.status==='saved').length,1)
    const active=started.find(item=>item.status==='saved').record
    await clock(a,at(13,1,1))
    await clock(b,at(13,1,1))
    assert.equal((await overtime(b,'recover')).record.entry.state,'active')
    const endAtMs=at(13,1,1)
    const stoppedArgs={ generation:enabled.generation,expectedOutcome:'recorded',operationId:'stop-midnight',endAtMs,id:active.entry.id }
    const failed=await a.evaluate(([rev,args])=>{
      const put=IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put=function (...values) {
        if (this.name==='meta' && values[1]==='overtime-active') throw new DOMException('fixture','QuotaExceededError')
        return put.apply(this,values)
      }
      return timer.changeOvertime('stop',rev,undefined,args).then(()=>false,()=>true)
        .finally(()=>{IDBObjectStore.prototype.put=put})
    },[active.revision,stoppedArgs])
    assert(failed)
    assert.equal((await history(b,'getDay','2026-12-31')).overtime.length,0)
    assert((await overtime(b,'recover')).record.entry)
    const stops=await Promise.all([overtime(a,'stop',active.revision,stoppedArgs),overtime(b,'stop',active.revision,stoppedArgs)])
    assert.equal(stops.filter(item=>item.status==='saved').length,1)
    assert(stops.every(item=>item.outcome==='recorded'))
    assert.equal((await overtime(b,'stop',active.revision,stoppedArgs)).status,'unchanged')
    const overtimeDay=await history(a,'getDay','2026-12-31')
    assert.equal(overtimeDay.daily,null)
    assert.equal(overtimeDay.overtime.length,1)
    const segment=overtimeDay.overtime[0]
    assert.equal(segment.durationSeconds,5400)
    assert((await history(a,'listMonth','2027-01')).rows.every(row=>!row.overtimeCount))

    const edit={ id:segment.id, expectedRevision:segment.revision,generation:enabled.generation,
      startedAtMs:segment.startedAtMs-1800000,endedAtMs:segment.endedAtMs }
    assert.equal((await a.evaluate(input=>timer.updateRecord(input),{ ...edit,endedAtMs:edit.startedAtMs })).status,'invalid')
    assert.equal((await a.evaluate(input=>timer.updateRecord(input),{ ...edit,endedAtMs:endAtMs+1000 })).status,'invalid')
    assert.equal((await a.evaluate(input=>timer.updateRecord(input),edit)).status,'saved')
    assert.equal((await b.evaluate(input=>timer.updateRecord(input),edit)).status,'conflict')

    await clock(a,at(13,4,18,20))
    await clock(b,at(13,4,18,20))
    const revision=(await overtime(a,'recover')).record.revision
    const next=await overtime(a,'start',revision,{operationId:'no-backfill'})
    assert.equal(next.status,'saved')
    const off=await switchHistory(b,false)
    assert.equal(off.status,'saved')
    const back=await switchHistory(b,true)
    assert.equal(back.status,'saved')
    await clock(a,at(13,4,18,21))
    const stale={id:next.record.entry.id,generation:enabled.generation,expectedOutcome:'recorded',endAtMs:at(13,4,18,21),operationId:'stop-unrecorded'}
    assert.equal((await overtime(b,'stop',active.revision,stoppedArgs)).reason,'review')
    assert.equal((await overtime(a,'stop',next.record.revision,stale)).status,'conflict')
    const only={...stale,generation:back.generation,expectedOutcome:'stoppedOnly'}
    assert.equal((await overtime(a,'stop',next.record.revision,only)).status,'saved')
    assert.equal((await overtime(b,'stop',next.record.revision,only)).outcome,'stoppedOnly')
    assert.equal((await history(a,'getDay','2027-01-04')).overtime.length,0)

    assert.equal((await config(a,{hideMoney:true})).status,'saved')
    assert.equal((await history(a,'getDay',day)).daily.estimatedIncomeMinor,undefined)
    assert((await history(a,'listMonth','2026-12')).rows.every(row=>row.estimatedIncomeMinor===undefined))
    const deleteOne=await history(a,'deleteDay',day,finalized.revision,back.generation)
    assert.equal(deleteOne.status,'saved')
    assert.equal((await history(a,'getDay',day)).daily,null)
    assert.equal((await history(a,'getDay','2026-12-31')).overtime.length,1)

    const testActive=(await overtime(a,'recover')).record
    const second=await overtime(a,'start',testActive.revision,{ operationId:'second-range' })
    assert.equal(second.status,'saved')
    await clock(a,at(13,4,18,22))
    assert.equal((await overtime(a,'stop',second.record.revision,{ operationId:'second-range-stop',id:second.record.entry.id,generation:back.generation,expectedOutcome:'recorded',endAtMs:at(13,4,18,22) })).status,'saved')
    const newRange=(await history(a,'getDay','2027-01-04')).overtime[0]
    assert.equal((await a.evaluate(input=>timer.updateRecord(input),{
      id:newRange.id,expectedRevision:newRange.revision,generation:back.generation,
      startedAtMs:at(12,31,23,45),endedAtMs:at(13,1,2),
    })).status,'invalid')
    const more=(await overtime(a,'recover')).record
    const begun=await overtime(a,'start',more.revision,{operationId:'running-at-clear'})
    assert.equal(begun.status,'saved')
    await clock(b,at(13,1,21))
    const cleared=await history(b,'clear',back.generation)
    assert.equal(cleared.status,'saved')
    assert.equal((await history(a,'reconcile',back.generation)).status,'conflict')
    const remaining=(await overtime(a,'recover')).record
    assert.equal(remaining.entry.id,begun.record.entry.id)
    assert.equal(remaining.entry.recordHistory,false)
    await clock(a,at(13,4,18,23))
    assert.equal((await overtime(a,'stop',remaining.revision,{operationId:'cleared-stop',id:remaining.entry.id,generation:cleared.generation,expectedOutcome:'stoppedOnly',endAtMs:at(13,4,18,23)})).status,'saved')
    assert.equal((await overtime(a,'recover')).record.entry,null)
    assert.equal((await history(a,'getDay','2027-01-04')).overtime.length,0)
    assert.equal((await history(a,'getDay','2027-01-01')).overtime.length,0)
    assert((await history(a,'listMonth','2026-12')).rows.every(row=>!row.state&&!row.overtimeCount))
    assert.equal((await history(a,'reconcile',cleared.generation)).changed,false)
  } finally {
    await context.close()
  }
  await checkLegacyUpgrade(browser,url)
  await checkIndexedPage(browser,url)
  await checkResetAfterCorruption(browser,url)
}

async function checkLegacyUpgrade(browser,url) {
  for (const kind of ['active','expired','automatic']) {
    const context=await browser.newContext()
    try {
      const page=await context.newPage()
      await page.goto(url)
      const evidence=await page.evaluate(async ([kind,now,legacy])=>{
        timer.clock.now=()=>now
        const started=new Date(now-60000)
        if (kind==='expired') started.setDate(started.getDate()-1)
        const activity={ schemaVersion:1,revision:5,entry:{
          date:timer.dateKey(started),confirmedAt:started.toISOString(),
          active:kind!=='automatic',scheduleSignature:JSON.stringify([32400,64800,'work']),
        }}
        const payload={ schemaVersion:3,revision:5,payload:legacy }
        function open(version) {
          return new Promise((resolve,reject)=>{
            const request=indexedDB.open('dsh-niuma-timer.data',version)
            request.onupgradeneeded=()=>{
              request.result.createObjectStore('config')
              request.result.createObjectStore('meta')
            }
            request.onsuccess=()=>resolve(request.result)
            request.onerror=()=>reject(request.error)
          })
        }
        const db=await open(1)
        await new Promise((resolve,reject)=>{
          const tx=db.transaction(['config','meta'],'readwrite')
          tx.objectStore('config').put(payload,'current')
          tx.objectStore('meta').put(activity,'overtime-active')
          tx.oncomplete=resolve
          tx.onabort=()=>reject(tx.error)
        })
        db.close()
        const create=IDBObjectStore.prototype.createIndex
        if (kind==='active') IDBObjectStore.prototype.createIndex=function(...args) {
          if (args[0]==='startedAtMs') throw new DOMException('fixture','QuotaExceededError')
          return create.apply(this,args)
        }
        let aborted=false
        try { if (kind==='active') await timer.loadConfig(true) }
        catch (error) { aborted=error.name==='QuotaExceededError' }
        finally { IDBObjectStore.prototype.createIndex=create }
        const old=await open(1)
        const stores=Array.from(old.objectStoreNames)
        old.close()
        const after=await timer.loadConfig(true)
        const recovered=await timer.changeOvertime('recover')
        const recoveredAgain=await timer.changeOvertime('recover')
        const newDb=await new Promise((resolve,reject)=>{
          const request=indexedDB.open('dsh-niuma-timer.data')
          request.onsuccess=()=>resolve(request.result)
          request.onerror=()=>reject(request.error)
        })
        const backup=await new Promise((resolve,reject)=>{
          const read=newDb.transaction('meta').objectStore('meta').get('backup-overtime-v1')
          read.onsuccess=()=>resolve(read.result?.record)
          read.onerror=()=>reject(read.error)
        })
        newDb.close()
        return {aborted,stores,after,recovered,recoveredAgain,backup,activity}
      },[kind,at(12,7,19),legacy])
      assert.equal(evidence.aborted,kind==='active')
      assert.deepEqual(evidence.stores,['config','meta'])
      assert.equal(evidence.after.cfg.salary,12000)
      assert.deepEqual(evidence.backup,evidence.activity)
      assert.deepEqual(evidence.recoveredAgain.record,evidence.recovered.record)
      assert.equal(evidence.recovered.record.entry?.state,kind==='active'?'needsConfirmation':undefined)
      assert.equal((await history(page,'getDay','2026-12-07')).overtime.length,0)
    } finally { await context.close() }
  }
}

async function checkIndexedPage(browser,url) {
  const context=await browser.newContext()
  try {
    const page=await context.newPage()
    await page.goto(url)
    await page.evaluate(async ()=>{
      await timer.loadConfig(true)
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('dsh-niuma-timer.data')
        request.onsuccess=()=>resolve(request.result)
        request.onerror=()=>reject(request.error)
      })
      await new Promise((resolve,reject)=>{
        const tx=db.transaction(['dailyRecords','overtimeRecords'],'readwrite')
        const days=tx.objectStore('dailyRecords'), records=tx.objectStore('overtimeRecords')
        for (let month=0; month<30; month++){
          const date=timer.dateKey(new Date(2024,month,15))
          days.put({ date,state:'finalized',dayType:'work',plannedSeconds:28800,estimatedIncomeMinor:52342 })
        }
        const date='2026-01-15'
        const first=new Date(2026,0,15,19).getTime()
        for (let index=0;index<55;index++) records.put({
          id:'fixture-'+index,serviceDate:date,startedAtMs:first+index*60000,endedAtMs:first+index*60000+30000,durationSeconds:30,
        })
        tx.oncomplete=()=>{db.close();resolve()}
        tx.onabort=()=>{db.close();reject(tx.error)}
      })
      const daily=IDBObjectStore.prototype.getAll
      const overtime=IDBIndex.prototype.getAll
      IDBObjectStore.prototype.getAll=function (range,...args) {
        if (this.name==='dailyRecords'&&!range) throw Error('Daily list must use a key range')
        if (this.name==='overtimeRecords') throw Error('Overtime list must use the date index')
        return daily.call(this,range,...args)
      }
      IDBIndex.prototype.getAll=function (range,...args) {
        if (this.objectStore.name==='overtimeRecords'&&(!range||this.name!=='serviceDate')) throw Error('Expected bounded date index')
        return overtime.call(this,range,...args)
      }
    })
    const month=await history(page,'listMonth','2026-01')
    assert.equal(month.rows.length,31)
    assert.equal(month.rows.filter(day=>day.state).length,1)
    assert.equal(month.rows[14].overtimeCount,55)
    const first=await history(page,'getDay','2026-01-15')
    const second=await history(page,'getDay','2026-01-15',first.next)
    assert.equal(first.overtime.length,50)
    assert.equal(second.overtime.length,5)
    assert.equal(second.next,null)
    assert.equal(new Set([...first.overtime,...second.overtime].map(item=>item.id)).size,55)
  } finally { await context.close() }
}

async function checkResetAfterCorruption(browser,url) {
  const context=await browser.newContext()
  try {
    const page=await context.newPage()
    await page.goto(url)
    await clock(page,at(12,7,14))
    await page.evaluate(value=>localStorage.setItem('dsh-niuma-timer.v1',JSON.stringify(value)),legacy)
    await page.evaluate(()=>timer.loadConfig(true))
    const enabled=await switchHistory(page,true)
    await clock(page,at(12,8,14))
    await history(page,'reconcile',enabled.generation)
    const settled=(await history(page,'getDay','2026-12-07')).daily
    assert.equal(settled.state,'finalized')
    assert.equal((await history(page,'getDay','2026-12-08')).daily.state,'draft')
    await page.evaluate(()=>new Promise((resolve,reject)=>{
      const request=indexedDB.open('dsh-niuma-timer.data')
      request.onerror=()=>reject(request.error)
      request.onsuccess=()=>{
        const db=request.result
        const tx=db.transaction('config','readwrite')
        tx.objectStore('config').put({ schemaVersion:3,revision:4,payload:null },'current')
        tx.oncomplete=()=>{ db.close(); resolve() }
        tx.onabort=()=>{ db.close(); reject(tx.error) }
      }
    }))
    const result=await page.evaluate(async()=>{
      const base=await timer.loadConfig(false)
      const saved=await timer.commitPatch({},base.revision,base,'reset')
      return [base.state,saved.status]
    })
    assert.deepEqual(result,['corrupt','saved'])
    assert.equal((await history(page,'status')).generation,enabled.generation+1)
    await clock(page,at(12,9,10))
    assert.equal((await history(page,'reconcile')).changed,false)
    assert.equal((await history(page,'getDay','2026-12-08')).daily,null)
    const {estimatedIncomeMinor,...redacted}=settled
    assert.deepEqual((await history(page,'getDay','2026-12-07')).daily,redacted)
    assert.equal((await config(page,legacy)).status,'saved')
    assert.deepEqual((await history(page,'getDay','2026-12-07')).daily,settled)
  } finally { await context.close() }
}
