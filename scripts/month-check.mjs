import assert from 'node:assert/strict'
import { harness,scenario } from './mount-server.mjs'

await harness(async(browser,url)=>scenario(browser,url,async page=>{
  console.log('Chromium',browser.version())
  await page.evaluate(async()=>{
    await timer.loadConfig(true)
    const getAll=IDBIndex.prototype.getAll
    window.batch=0
    IDBIndex.prototype.getAll=function(range,n) {
      if(this.name==='serviceDate') {
        if (!n || n>256) throw Error('Unbounded detail read')
        batch=Math.max(batch,n)
      }
      return getAll.call(this,range,n)
    }
  })
  for (const [n,budget] of [[0,Infinity],[100,30],[1000,60],[10000,250]]) {
    const stats=await page.evaluate(async n=>{
      await transact(store=>{
        const records=store('overtimeRecords')
        records.clear()
        for(let i=0;i<n;i++){
          const startedAtMs=at+i*1000
          records.put({id:'fixture-'+i,serviceDate:'2026-12-11',startedAtMs,endedAtMs:startedAtMs+1000,
            durationSeconds:1,state:'confirmed',revision:1,generation:1,zoneId:'Asia/Shanghai'})
        }
      })
      const times=[]
      for(let i=0;i<33;i++) {
        const start=performance.now()
        const {rows}=await timer.history.listMonth('2026-12')
        if (i>=3) times.push(performance.now()-start)
        if ((rows[10].overtimeSeconds??0)!==n || (rows[10].overtimeCount??0)!==n) throw Error('Bad total')
      }
      return {n,p95:times.sort((a,b)=>a-b)[28],batch}
    },n)
    console.log(JSON.stringify(stats))
    assert(stats.p95<=budget)
  }
  await page.evaluate(()=>mountTimer())
  await page.locator('.nt-chip').click()
  await page.getByRole('button',{name:'历史记录',exact:true}).click()
  await page.waitForSelector('.nt-month-summary')
  const p95=await page.evaluate(async()=>{
    const samples=[]
    for(let i=0;i<20;i++) {
      const start=performance.now()
      document.querySelectorAll('.nt-his .nt-cal-bar button')[1-i%2].click()
      await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)))
      const month=i%2?'2026-12':'2027-01'
      if (document.querySelector('.nt-his .nt-cal-bar strong').textContent!==month) throw Error('Stale month')
      const first=document.querySelector('.nt-his-table button')
      if (first && !first.ariaLabel.startsWith(month)) throw Error('Stale rows')
      samples.push(performance.now()-start)
    }
    return samples.sort((a,b)=>a-b)[18]
  })
  console.log('20 month changes, feedback P95 ms',p95)
  assert(p95<=100)
  await page.locator('.nt-month-summary').getByText(/10000/).waitFor()
}))
