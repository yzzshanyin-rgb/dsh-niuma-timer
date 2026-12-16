import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import vm from 'node:vm'

const [baseline, candidate, mode = 'full'] = process.argv.slice(2)
assert(baseline && candidate && ['full', 'smoke', 'preflight'].includes(mode), 'Usage: node scripts/top1-perf.mjs BASELINE_TARBALL CANDIDATE_TARBALL [full|smoke|preflight]')
const verifyReminder = mode==='preflight' && process.env.NIUMA_CHECK_REMINDER==='1'
const headed = process.env.NIUMA_PERF_HEADED === '1'
const browserExecutable = process.env.CHROMIUM_EXECUTABLE
assert((mode === 'smoke' && !headed) || (headed && browserExecutable),
  'Headed sampling requires NIUMA_PERF_HEADED=1 and an explicit CHROMIUM_EXECUTABLE')
const chip = '.nt-chip:not(.nt-preview-chip)'
const schedule = { salary: 12000, start: '00:00', end: '23:59', breakStart: '', breakMin: 0, onboard: 'done' }
const percentile = (data, quantile) => [...data].sort((a,b) => a-b)[Math.max(0, Math.ceil(data.length*quantile)-1)]
const statistics = data => ({ count: data.length, median: percentile(data, .5), p95: percentile(data, .95) })
const out = (kind, value) => console.log(JSON.stringify({ mode, kind, ...value }))
function recordPhase(kind, result) {
  out(kind, result)
  if (mode === 'full' && result.status === 'BLOCKED') {
    throw Error('Visibility requirements failed during ' + result.phase)
  }
}

async function core(source, root) {
  const sample = { window: { __ModuleLoader__: { load(module) { sample.factory = module.factory } } } }
  const marker = '    // ---------- plugin ----------'
  if (source.includes(marker)) {
    vm.runInNewContext(source.replace(marker, '    globalThis.bench = { cloneDefaults, compute };\n' + marker), sample)
  } else {
    assert.equal(source, await readFile(new URL('client.js', root), 'utf8'),
      'Benchmark source must match the modular client in the tested tarball')
    const { build } = await import('esbuild')
    const { outputFiles: [fixture] } = await build({
      stdin: { contents: "export { cloneDefaults } from './src/core/config.js'; export { compute } from './src/core/income.js'",
        resolveDir: fileURLToPath(root) },
      globalName:'bench', bundle:true, format:'iife', write:false
    })
    vm.runInNewContext(fixture.text + '\n' + source, sample)
  }
  const initialize = Array.from({ length: 300 }, () => {
    const start = performance.now()
    sample.factory(() => ({}))
    return performance.now() - start
  })
  const { cloneDefaults, compute } = sample.bench
  const cfg = cloneDefaults()
  const dates = [new Date(2027, 1, 20, 14), new Date(2028, 1, 29, 18), new Date(2026, 11, 10, 10)]
  for (let i=0; i<300; i++) compute(cfg, dates[i%dates.length])
  const work = Array.from({ length: 3000 }, (_, i) => {
    const start = performance.now()
    compute(cfg, dates[i%dates.length])
    return performance.now() - start
  })
  return { initialize: statistics(initialize), compute: statistics(work) }
}
for (const path of [baseline, candidate]) {
  const pkg = JSON.parse(execFileSync('tar', ['-xzOf', path, 'package/package.json'], { encoding: 'utf8' }))
  const sourceRoot = path === baseline && process.env.NIUMA_PERF_BASELINE_SRC
    ? pathToFileURL(join(process.env.NIUMA_PERF_BASELINE_SRC, '/'))
    : new URL('../', import.meta.url)
  const results = await core(execFileSync('tar', ['-xzOf', path, 'package/client.js'], { encoding: 'utf8' }), sourceRoot)
  out('core-ms', { version: pkg.version, ...results })
}

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const cli = process.env.DSH_CLI || 'dsh'
const store = mkdtempSync(join(tmpdir(), 'niuma-top1-perf-'))
const env = { ...process.env, DSH_HOME: store, XDG_CACHE_HOME: join(store, 'cache') }
const pause = duration => new Promise(resolve => setTimeout(resolve, duration))
const repeats = 3
const phases = mode === 'full' ? { foreground:600000, background:600000, heap:1800000 }
  : { foreground:3000, background:3000, heap:5000 }

function boot(child) {
  return new Promise((resolve, reject) => {
    let buffer = ''
    const deadline = setTimeout(() => reject(Error('DSH Web did not start')), 15000)
    child.once('error', reject)
    child.once('exit', code => { clearTimeout(deadline); reject(Error('DSH Web exited ' + code)) })
    function read(chunk) {
      buffer = (buffer + chunk).slice(-15000)
      const url=buffer.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[-\w]+/)
      if (url) { clearTimeout(deadline); resolve(url[0]) }
    }
    child.stdout.on('data',read)
    child.stderr.on('data',read)
  })
}
async function stop(child) {
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit')
    child.kill()
    await exited
  }
}
async function attachBrowser(child, directory) {
  let launchError
  child.once('error', error => { launchError = error })
  for (let attempt = 0; attempt < 100 && !launchError && child.exitCode === null; attempt++) {
    const portFile = await readFile(join(directory, 'DevToolsActivePort'), 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    const port = portFile?.split('\n')[0]
    if (port) return chromium.connectOverCDP('http://127.0.0.1:' + port, { noDefaults:true })
    await pause(100)
  }
  throw launchError || Error('Isolated Chromium DevTools port did not start')
}
async function instrument(context) {
  await context.addInitScript(fixture => {
    if (location.protocol !== 'http:') return
    localStorage.setItem('dsh-niuma-timer.v1', JSON.stringify(fixture))
    window.__top1ClockWakes = 0
    window.__top1VisibilityChanges = 0
    document.addEventListener('visibilitychange', () => { window.__top1VisibilityChanges++ })
    const original = window.setTimeout
    window.setTimeout = function (callback, ...args) {
      const wrapped = typeof callback === 'function' && callback.name === 'refreshClock' ? function (...values) {
        window.__top1ClockWakes++
        return Reflect.apply(callback, this, values)
      } : callback
      return original.call(this, wrapped, ...args)
    }
  }, schedule)
}
async function waitVisibility(page, expected) {
  await page.waitForFunction(state => document.visibilityState === state, expected,
    { polling:100, timeout:5000 }).catch(error => {
    if (error.name !== 'TimeoutError') throw error
  })
  return (await page.evaluate(() => document.visibilityState)) === expected
}
async function coverPage(page) {
  const cover = await page.context().newPage()
  await cover.bringToFront()
  return cover
}
async function pageState(page) {
  return page.evaluate(() => ({wakes:window.__top1ClockWakes,
    visibility:document.visibilityState, visibilityChanges:window.__top1VisibilityChanges}))
}
function visibilityFailure(phase, expected, before, after) {
  if (before.visibility === expected && after.visibility === expected && before.visibilityChanges === after.visibilityChanges) return
  return { phase, status:'BLOCKED', reason:'Chromium visibility changed or did not match the measured phase',
    startVisibility:before.visibility, endVisibility:after.visibility,
    transitions:after.visibilityChanges-before.visibilityChanges }
}
async function collect(snapshot, phase, before, duration, page) {
  await pause(duration)
  const after = await snapshot()
  const tasks = await page.evaluate(() => window.__top1LongTasks?.splice(0) || [])
  const failure = visibilityFailure(phase, phase === 'background' ? 'hidden' : 'visible', before, after)
  if (failure) return failure
  return { phase, elapsedMs: after.elapsed-before.elapsed,
    rendererCpuPercent: (after.task-before.task)*100000/(after.elapsed-before.elapsed),
    heapBytes: after.heap, pluginClockWakes: after.wakes-before.wakes, longTasksMs: tasks }
}
async function scenario(browser, defaultContext, label, tarball) {
  if (tarball) execFileSync(cli,['plugin','--profile','web','add','file:'+tarball],{env,stdio:'pipe',timeout:45000})
  const child = spawn(cli,['web','--host','127.0.0.1','--port','0','--no-open'],{env,stdio:['ignore','pipe','pipe']})
  try {
    const url = await boot(child)
    for (let run=1; run<=(mode === 'preflight' ? 1 : repeats); run++) {
      const context = defaultContext || await browser.newContext({viewport:{width:1000,height:720},reducedMotion:'reduce'})
      let page, cover
      try {
        if (!defaultContext) await instrument(context)
        page = await context.newPage()
        const cdp = await context.newCDPSession(page)
        if (defaultContext) await cdp.send('Storage.clearDataForOrigin', {origin:new URL(url).origin, storageTypes:'all'})
        const checkReminder=verifyReminder && label==='candidate'
        if (checkReminder) {
          await page.clock.setFixedTime(new Date(2026,11,11,17,55))
          await page.addInitScript(()=>{
            if (location.protocol!=='http:') return
            localStorage.setItem('dsh-niuma-timer.v1',JSON.stringify({
              salary:12000,start:'09:00',end:'18:00',breakStart:'12:00',breakMin:60,onboard:'done',notify:{atEnd:true}
            }))
          })
        }
        await page.goto(url)
        await page.bringToFront()
        await page.locator('[data-slot="conversation.input.dock"]').waitFor({state:'attached'})
        if (tarball) await page.locator(chip).first().waitFor()
        else assert.equal(await page.locator(chip).count(),0)
        if (headed) {
          const foreground = await waitVisibility(page, 'visible')
          cover = await coverPage(page)
          // Both tabs must really be in the same Chromium window for this check.
          const { windowId } = await cdp.send('Browser.getWindowForTarget')
          const coverCdp = await context.newCDPSession(cover)
          const { windowId:coverWindow } = await coverCdp.send('Browser.getWindowForTarget')
          const background = windowId === coverWindow && await waitVisibility(page, 'hidden')
          if (checkReminder && background) {
            const permission=await page.evaluate(()=>globalThis.Notification?.permission)
            assert.notEqual(permission,'granted','Use a fresh profile without permission for this test')
            await page.clock.setFixedTime(new Date(2026,11,11,18,1))
            // Trigger the ordinary profile recheck while the real tab remains hidden.
            await page.evaluate(()=>dispatchEvent(new StorageEvent('storage',{key:'dsh-niuma-timer.data.revision'})))
            await pause(1200)
            const probe=await page.evaluate(()=>new Promise((resolve,reject)=>{
              const open=indexedDB.open('dsh-niuma-timer.data',2)
              open.onerror=()=>reject(open.error)
              open.onsuccess=()=>{
                const db=open.result
                const read=db.transaction('config').objectStore('config').get('current')
                read.onsuccess=()=>{
                  db.close()
                  const cfg=read.result.payload
                  resolve({enabled:cfg.notify.atEnd,expectedEnd:cfg.schedule.simple.end==='18:00',
                    atEnd:new Date(Date.now()).getHours()===18,hidden:document.hidden})
                }
                read.onerror=()=>reject(read.error)
              }
            }))
            out('reminder-input',probe)
            assert(probe.hidden && probe.enabled && probe.expectedEnd && probe.atEnd)
            assert.equal(await page.locator('.nt-reminder').count(),0)
            out('reminder-background',{permission,banners:0})
          }
          await cover.close()
          cover = null
          await page.bringToFront()
          const restored = await waitVisibility(page, 'visible')
          const valid = foreground && background && restored
          out('visibility-preflight', {label,run,foreground,background,restored,status:valid ? 'PASS' : 'BLOCKED'})
          assert(valid, 'Chromium did not report a visible, hidden, visible transition in one window')
          if (checkReminder) {
            await page.locator('.nt-reminder').waitFor({timeout:4000})
            const entries=await page.evaluate(()=>new Promise((resolve,reject)=>{
              const open=indexedDB.open('dsh-niuma-timer.reminders',1)
              open.onerror=()=>reject(open.error)
              open.onsuccess=()=>{
                const db=open.result
                const items=db.transaction('fired').objectStore('fired').getAll()
                items.onerror=()=>reject(items.error)
                items.onsuccess=()=>{ db.close(); resolve(items.result.map(row=>row.result).sort()) }
              }
            }))
            assert.deepEqual(entries,['notRequested','queued'])
            out('reminder-foreground',{status:'PASS',entries})
          }
          if (mode === 'preflight') continue
        }
        await cdp.send('Performance.enable')
        const snapshot = async () => {
          const { metrics } = await cdp.send('Performance.getMetrics')
          const values = Object.fromEntries(metrics.map(({name,value}) => [name,value]))
          const state = await pageState(page)
          return { elapsed:performance.now(), task:values.TaskDuration, heap:values.JSHeapUsedSize, ...state }
        }
        await page.evaluate(() => {
          window.__top1LongTasks = []
          new PerformanceObserver(entries => {
            window.__top1LongTasks.push(...entries.getEntries().map(item=>item.duration))
          }).observe({type:'longtask'})
        })
        const active = await collect(snapshot,'foreground',await snapshot(),phases.foreground,page)
        recordPhase('host', {label,run,...active})
        cover = await coverPage(page)
        if (headed ? await waitVisibility(page, 'hidden') : await page.evaluate(() => document.hidden)) {
          recordPhase('host', {label,run,...await collect(snapshot,'background',await snapshot(),phases.background,page)})
        } else { recordPhase('host',{label,run,phase:'background',status:'BLOCKED',reason:'Chromium page stayed visible'}) }
        await cover.close()
        cover = null
        await page.bringToFront()
        assert(await waitVisibility(page, 'visible'), 'Chromium did not restore the measured page to the foreground')
        if (tarball) {
          const interactions = await page.evaluate(async () => {
            const durations=[]
            const frame=()=>new Promise(resolve => requestAnimationFrame(resolve))
            for (let i=0;i<50;i++) {
              for (const [selector,visible] of [['.nt-chip:not(.nt-preview-chip)',true],['.nt-panel .nt-head .nt-close',false]]) {
                const element=document.querySelector(selector)
                const start=performance.now()
                element.click()
                for(let retry=0;Boolean(document.querySelector('.nt-panel'))!==visible && retry<15;retry++) await frame()
                if (Boolean(document.querySelector('.nt-panel'))!==visible) throw Error('Detail visibility failed')
                await frame()
                durations.push(performance.now()-start)
              }
            }
            return durations
          })
          out('interactions-ms',{label,run,...statistics(interactions)})
        }
        const heapAfterGc = async () => {
          await cdp.send('HeapProfiler.collectGarbage')
          return (await cdp.send('Runtime.getHeapUsage')).usedSize
        }
        const heapStart = await pageState(page)
        const heap = [await heapAfterGc()]
        for (let interval=0;interval<3;interval++) {
          await pause(phases.heap/3)
          heap.push(await heapAfterGc())
        }
        const heapFailure = visibilityFailure('heap', 'visible', heapStart, await pageState(page))
        if (heapFailure) recordPhase('heap-after-gc', {label,run,...heapFailure})
        else out('heap-after-gc',{label,run,observedMs:phases.heap,samples:heap})
      } finally {
        if (defaultContext) {
          await cover?.close()
          await page?.close()
        }
        else await context.close()
      }
    }
  } finally {
    await stop(child)
  }
}
let browser, chrome
try {
  let defaultContext
  if (headed) {
    const directory = join(store, 'chrome')
    chrome = spawn(browserExecutable, [
      '--user-data-dir=' + directory, '--remote-debugging-port=0',
      '--no-first-run', '--no-default-browser-check', '--window-size=1000,720', 'about:blank'
    ], {stdio:'ignore'})
    browser = await attachBrowser(chrome, directory)
    defaultContext = browser.contexts()[0]
    await instrument(defaultContext)
  } else {
    browser = await chromium.launch({
      executablePath:browserExecutable,
      ignoreDefaultArgs:['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows']
    })
  }
  await scenario(browser, defaultContext, 'plugin-off', null)
  await scenario(browser, defaultContext, 'baseline', baseline)
  await scenario(browser, defaultContext, 'candidate', candidate)
} catch (error) {
  // The bootstrap URL contains a private temporary session token.
  console.error(String(error.message).replace(/token=[^\s&]+/g,'token=[filtered]'))
  process.exitCode=1
} finally {
  try { await browser?.close() } finally {
    await stop(chrome)
    await rm(store, {recursive:true, force:true})
  }
}
