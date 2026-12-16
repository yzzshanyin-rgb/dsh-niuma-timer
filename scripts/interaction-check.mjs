import assert from 'node:assert/strict'
import { harness, scenario } from './mount-server.mjs'

if (!process.env.BASELINE_CLIENT) throw Error('Set BASELINE_CLIENT to the fixed client.js')
const median = values => [...values].sort((a,b)=>a-b)[1]
await harness(async(browser,url)=>{
  const results=[]
  for (const route of ['/baseline','/']) {
    const rounds=[]
    let wakeups
    for(let i=0;i<3;i++) await scenario(browser,url,async page=>{
      await page.evaluate(()=>{
        const timeout=window.setTimeout, cancel=window.clearTimeout
        window.clockTasks=new Map()
        window.setTimeout=(fn,ms,...args)=>{
          if(fn?.name!=='refreshClock') return timeout(fn,ms,...args)
          const id=Symbol()
          clockTasks.set(id,{fn,at:at+ms})
          return id
        }
        window.clearTimeout=id=>{ if(typeof id==='symbol') clockTasks.delete(id); else cancel(id) }
        mountTimer()
      })
      await page.waitForSelector('.nt-chip')
      const stats=await page.evaluate(async()=>{
        const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)))
        const click=()=>document.querySelector('.nt-chip').click()
        const samples=[]
        for(let n=0;n<50;n++){
          const start=performance.now()
          click()
          await frame()
          if(!document.querySelector('.nt-panel')) throw Error('Panel missing')
          samples.push(performance.now()-start)
          click()
          await frame()
          if(document.querySelector('.nt-panel')) throw Error('Panel still open')
        }
        const end=at+60000
        let count=0
        while(clockTasks.size){
          if(clockTasks.size!==1 || count>60) throw Error('Duplicate clock')
          const [id,task]=[...clockTasks][0]
          if(task.at>end) break
          at=task.at
          clockTasks.delete(id)
          task.fn()
          count++
        }
        unmountTimer()
        if(clockTasks.size) throw Error('Leaked clock')
        return {p95:samples.sort((a,b)=>a-b)[47],count}
      })
      assert.equal(stats.count,1)
      rounds.push(stats.p95)
      wakeups=stats.count
    },{fields:{amount:false,progress:false,month:false}},route)
    results.push({route,rounds,median:median(rounds),wakeups})
  }
  console.log(browser.version(),JSON.stringify(results))
  assert(results[1].median<=20, 'Median of panel opening P95 must stay within 20 ms')
  assert(results[1].median<=Math.max(results[0].median*1.2,results[0].median+10))
})
