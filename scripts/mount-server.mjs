import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright'

export async function harness(run) {
  const { outputFiles:[bundle] } = await build({ entryPoints:['scripts/fixtures/mounted.js'],
    platform:'browser',format:'iife',bundle:true,write:false })
  const source = await readFile('client.js')
  const baseline = process.env.BASELINE_CLIENT && await readFile(process.env.BASELINE_CLIENT)
  const server = createServer((req,res)=>{
    if (req.url.endsWith('.js')) {
      res.setHeader('Content-Type','application/javascript')
      res.end(req.url==='/mount.js'?bundle.contents:req.url==='/base.js'?baseline:source)
    } else {
      res.setHeader('Content-Type','text/html; charset=utf-8')
      res.end('<!doctype html><html lang="zh"><body><div style="margin-top:65vh" id="dock"></div><script src="/mount.js"></script><script type="module" src="/'+(req.url==='/baseline'?'base':'client')+'.js"></script></body></html>')
    }
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  let browser
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE})
    await run(browser,'http://127.0.0.1:'+server.address().port)
  } finally { await browser?.close(); server.close() }
}

export async function scenario(browser,url,run,config={},route='') {
  const ctx=await browser.newContext({timezoneId:'Asia/Shanghai',viewport:{width:360,height:780}})
  const errors=[]
  try {
    const page=await ctx.newPage()
    page.setDefaultTimeout(4000)
    page.on('pageerror',error=>errors.push(error))
    await page.goto(url+route)
    await page.evaluate(config=>{
      window.at = Date.parse('2026-12-11T10:00:00+08:00')
      timer.clock.now = Date.now = () => window.at
      if (config) localStorage.setItem('dsh-niuma-timer.v1',JSON.stringify({
        salary:12000,start:'09:00',end:'18:00',breakStart:'12:00',breakMin:60,...config
      }))
    },config)
    await run(page,ctx)
    if (errors.length) throw errors[0]
  } finally { await ctx.close() }
}
