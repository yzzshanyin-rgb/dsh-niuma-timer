import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { checkHistory } from './history-browser-check.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
const { outputFiles: [fixture] } = await build({
  entryPoints: [fileURLToPath(new URL('./fixtures/browser-services.js', import.meta.url))],
  bundle: true, format: 'iife', platform: 'browser', write: false,
})

test('Chromium shares configuration, claims and clock resources across the expected lifecycles', async () => {
  const server = createServer((request, response) => {
    if (request.url === '/fixture.js') {
      response.setHeader('Content-Type', 'application/javascript')
      response.end(fixture.contents)
    } else if (request.url === '/client.js') {
      response.setHeader('Content-Type', 'text/javascript')
      response.end(source)
    } else if (request.url === '/release') {
      response.setHeader('Content-Type', 'text/html')
      response.end('<!doctype html><title>DSH release wrapper fixture</title>')
    } else {
      response.setHeader('Content-Type', 'text/html')
      response.end('<script src="/fixture.js"></script>')
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE })
    const context = await browser.newContext()
    const first = await context.newPage()
    const second = await context.newPage()
    await Promise.all([first, second].map(page => page.goto('http://127.0.0.1:' + server.address().port)))
    const release = await context.newPage()
    await release.goto('http://127.0.0.1:' + server.address().port + '/release')
    const wrapper = await release.evaluate(async () => {
      let loaded
      window.__ModuleLoader__ = { load(module) { loaded = module } }
      await import('/client.js')
      const modules = []
      const plugin = loaded.factory(name => {
        modules.push(name)
        if (name === 'react') return { createElement() {} }
        throw Error('Optional host module unavailable')
      })
      const cleanup = []
      const registrations = []
      plugin.apply({
        effect(install) { cleanup.push(install()) },
        slots: {
          inject(name, register) { register() },
          register(meta) { registrations.push(meta) },
        },
      })
      const styles = () => document.querySelectorAll('[data-dsh-niuma-timer]').length
      const mountedStyles = styles()
      cleanup.reverse().forEach(dispose => dispose())
      return { id: loaded.id, modules, slots: registrations.map(meta => meta.name), mountedStyles,
        remainingStyles: styles(), testGlobal: Object.hasOwn(window, 'timer') }
    })
    assert.deepEqual(wrapper, { id: 'dsh-niuma-timer', modules: ['react', 'react-dom'],
      slots: ['conversation.input.dock'], mountedStyles: 1, remainingStyles: 0, testGlobal: false })
    await release.close()
    const legacy = JSON.stringify({
      salary: 12000, start: '09:00', end: '18:00',
      overrides: { '2026-12-05': 'work', '2027-01-01': 'rest' }
    })
    await first.evaluate(raw => localStorage.setItem('dsh-niuma-timer.v1', raw), legacy)
    const load = page => page.evaluate(() => timer.loadConfig(true))
    const save = (page, base, patch) => page.evaluate(([base, patch]) =>
      timer.commitPatch(patch, base.revision, base), [base, patch])
    const [baseA, baseB] = await Promise.all([load(first), load(second)])
    assert.equal(baseA.revision, 1)
    assert.equal(baseB.revision, 1)
    assert.equal(baseA.cfg.onboard, 'done')

    const merged = await Promise.all([
      save(first, baseA, { theme: 'dark', notify: { atEnd: true } }),
      save(second, baseB, { salary: 13000, overrides: { '2026-12-06': 'work' } })
    ])
    assert(merged.every(result => result.status === 'saved'))
    const latest = await load(first)
    assert.equal(latest.revision, 3)
    assert.equal(latest.cfg.theme, 'dark')
    assert.equal(latest.cfg.salary, 13000)
    assert.equal(latest.cfg.notify.atEnd, true)

    await save(first, latest, { salary: 14000 })
    const conflict = await save(second, latest, { salary: 15000, hidden: true })
    assert.equal(conflict.status, 'conflict')
    assert.deepEqual(conflict.fields, ['salary'])
    assert.equal(conflict.current.cfg.hidden, false)
    await save(first, conflict.current, { salary: 14500 })
    const renewed = await save(second, conflict.current, { salary: 15000, hidden: true })
    assert.equal(renewed.status, 'conflict')
    const confirmed = await save(second, renewed.current, { salary: 15000, hidden: true })
    assert.equal(confirmed.current.cfg.salary, 15000)
    const idempotent = await save(first, latest, { salary: 15000 })
    assert.equal(idempotent.current.revision, confirmed.current.revision)
    const cleared = await save(first, confirmed.current, { overrides: { '2026-12-05': null, '2026-12-06': null } })
    assert.deepEqual(cleared.current.cfg.overrides, { '2027-01-01': 'rest' })
    assert.equal(await first.evaluate(() => localStorage.getItem('dsh-niuma-timer.v1')), legacy)

    const rolledBack = await first.evaluate(async base => {
      const transaction = IDBDatabase.prototype.transaction
      IDBDatabase.prototype.transaction = function (...args) {
        const tx = transaction.apply(this, args)
        const objectStore = tx.objectStore.bind(tx)
        tx.objectStore = function (...names) {
          const store = objectStore(...names)
          if (names[0] === 'meta') {
            const put = store.put.bind(store)
            store.put = function (...values) { const request = put(...values); tx.abort(); return request }
          }
          return store
        }
        return tx
      }
      try {
        await timer.commitPatch({ theme: 'light' }, base.revision, base)
        return false
      } catch {
        return true
      } finally {
        IDBDatabase.prototype.transaction = transaction
      }
    }, cleared.current)
    assert.equal(rolledBack, true)
    assert.equal((await load(second)).revision, cleared.current.revision)
    assert.equal((await load(second)).cfg.theme, 'dark')

    // Inject a later writer's authoritative schema and prove neither recovery action can replace it.
    const future = { schemaVersion: 9, revision: 42, payload: { sentinel: 'future fixture' } }
    await first.evaluate(future => new Promise((resolve, reject) => {
      const request = indexedDB.open('dsh-niuma-timer.data')
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction('config', 'readwrite')
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onabort = () => { db.close(); reject(tx.error) }
        tx.objectStore('config').put(future, 'current')
      }
      request.onerror = () => reject(request.error)
    }), future)
    const incompatible = await load(second)
    assert.equal(incompatible.state, 'unsupported')
    for (const recovery of ['reset', 'repair']) {
      const blocked = await second.evaluate(([base, recovery]) => timer.commitPatch({}, base.revision, base, recovery), [incompatible, recovery])
      assert.equal(blocked.status, 'blocked')
      assert(!('raw' in blocked.current))
      const original = await second.evaluate(base=>timer.exportOriginal(base),incompatible)
      assert.deepEqual(JSON.parse(original.raw), future)
    }
    await first.evaluate(record => new Promise((resolve, reject) => {
      const request = indexedDB.open('dsh-niuma-timer.data')
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction('config', 'readwrite')
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onabort = () => { db.close(); reject(tx.error) }
        tx.objectStore('config').put(record, 'current')
      }
      request.onerror = () => reject(request.error)
    }), { schemaVersion: 3, revision: cleared.current.revision, payload: Object.fromEntries(
      Object.entries(cleared.current.cfg).filter(([key]) => !['start','end','breakStart','breakMin','overrides'].includes(key))
    ) })
    const overtimeAt = new Date(2026, 11, 7, 18, 12).getTime()
    const action = (page, kind, revision, at = overtimeAt) => page.evaluate(async ([kind, revision, at]) => {
      timer.clock.now = () => at
      if (kind!=='stop') return timer.changeOvertime(kind,revision,at)
      const {record,generation,expectedOutcome}=await timer.changeOvertime('recover')
      return timer.changeOvertime(kind,revision,at,{endAtMs:at,operationId:timer.operationId(),
        id:record.entry?.id || record.lastEntryId,generation,expectedOutcome})
    }, [kind, revision, at])
    await first.evaluate(async at => {
      const { cfg } = await timer.loadConfig(false)
      const date = new Date(at - 120000)
      localStorage.setItem('dsh-niuma-timer.overtime.v1', JSON.stringify({
        active: true, date: timer.dateKey(date), scheduleSignature: timer.scheduleSignature(cfg, date), confirmedAt: date.toISOString()
      }))
    }, overtimeAt)
    const legacyActive = await action(first, 'recover')
    assert.equal(legacyActive.record.entry?.state, 'needsConfirmation')
    assert.equal((await action(second, 'recover')).record.revision, legacyActive.record.revision)
    const stops = await Promise.all([first, second].map(page => action(page, 'stop', legacyActive.record.revision)))
    assert.equal(stops.filter(result => result.status === 'saved').length, 1)
    assert(stops.every(result => !result.record.entry))
    const stopped = (await action(first, 'recover')).record
    assert.equal(stopped.entry, null)
    const starts = await Promise.all([first, second].map(page => action(page, 'start', stopped.revision)))
    assert.equal(starts.filter(result => result.status === 'saved').length, 1)
    const running = (await action(first, 'recover')).record
    assert(running.entry)
    await second.reload()
    assert.deepEqual((await action(second, 'recover')).record, running)
    const staleStop = await action(second, 'stop', legacyActive.record.revision)
    assert.equal(staleStop.status, 'conflict')
    assert.deepEqual(staleStop.record, running)
    const failedStop = await first.evaluate(async ([revision, at]) => {
      const original = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'meta') { throw new DOMException('fixture', 'QuotaExceededError') }
        return original.apply(this, args)
      }
      try { timer.clock.now = () => at
        const {record,generation,expectedOutcome}=await timer.changeOvertime('recover')
        await timer.changeOvertime('stop',revision,at,{endAtMs:at,id:record.entry.id,operationId:'failed-stop',generation,expectedOutcome}); return false }
      catch { return true }
      finally { IDBObjectStore.prototype.put = original }
    }, [running.revision, overtimeAt + 120000])
    assert.equal(failedStop, true)
    assert.deepEqual((await action(second, 'recover')).record, running)
    assert.equal((await action(first, 'stop', running.revision, overtimeAt + 120000)).status, 'saved')
    assert.equal((await action(second, 'recover')).record.entry, null)
    const fresh = (await action(first, 'recover')).record
    assert.equal((await action(second, 'start', fresh.revision)).status, 'saved')
    const afterMidnight = await action(first, 'recover', undefined, new Date(2026, 11, 8).getTime())
    assert.equal(afterMidnight.record.entry.state, 'active')
    assert.equal(afterMidnight.record.entry.serviceDate, '2026-12-07')
    const nextShift = await action(second, 'recover', undefined, new Date(2026, 11, 8, 9).getTime())
    assert.equal(nextShift.record.entry.state, 'needsConfirmation')
    assert.equal((await action(first, 'discard', nextShift.record.revision)).record.entry, null)

    const show = (page, day, kind) => page.evaluate(async ([day, kind]) => {
      const candidate = { day, kind, revision: 1 }
      let presented = false
      await timer.deliverReminder(candidate, () => candidate, () => { presented = true; return true }, () => {})
      return presented
    }, [day, kind])
    const third = await context.newPage()
    await third.goto('http://127.0.0.1:' + server.address().port)
    assert.equal((await Promise.all([first, second, third].map(page => show(page, '2026-12-09', 'atEnd')))).filter(Boolean).length, 1)
    await third.close()

    const delivery = await first.evaluate(async () => {
      const candidate = { day:'2026-12-10', kind:'atEnd', endAtMs:10000, revision:1 }
      const attempt = async (initial, latest, accept = true) => {
        let called = false
        await timer.deliverReminder(initial, () => latest, () => { called = true; return accept }, () => {})
        return called
      }
      const benign = await attempt(candidate, { ...candidate, revision:2 })
      const adjusted = { ...candidate, day:'2026-12-11' }
      const postponed = { ...adjusted, endAtMs:30000, revision:2 }
      const stale = await attempt(adjusted, postponed)
      const rejected = await attempt(postponed, postponed, false)
      const retried = await attempt(postponed, postponed)
      return { benign, stale, rejected, retried }
    })
    assert.deepEqual(delivery, { benign:true, stale:false, rejected:true, retried:true })
    assert.equal(await show(second, '2026-12-11', 'atEnd'), false)

    const degraded = await browser.newContext()
    try {
      const page = await degraded.newPage()
      await page.goto('http://127.0.0.1:' + server.address().port)
      const state = await page.evaluate(async () => {
        const original = IDBFactory.prototype.open
        IDBFactory.prototype.open = function (name, ...args) {
          if (name === 'dsh-niuma-timer.reminders') { throw new DOMException('synthetic', 'SecurityError') }
          return original.call(this, name, ...args)
        }
        let count = 0
        const signals = []
        const due = { day: '2026-12-09', kind: 'atEnd', revision: 1 }
        try {
          for (let i = 0; i < 2; i++) {
            await timer.deliverReminder(due, () => due, () => { count++; return true }, healthy => signals.push(healthy))
          }
        } finally { IDBFactory.prototype.open = original }
        return { count, signals }
      })
      assert.equal(state.count, 1)
      assert(state.signals.length && state.signals.every(signal => signal === false))
    } finally { await degraded.close() }

    const focusFixture = await first.evaluate(() => {
      const dialog = document.createElement('div')
      const select = document.createElement('select')
      const button = document.createElement('button')
      const textarea = document.createElement('textarea')
      dialog.append(select, button, textarea)
      document.body.append(dialog)
      dialog.addEventListener('keydown',timer.keepDialogFocus)
      const tab = (target, shiftKey) => {
        target.focus()
        const denied = !target.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey,bubbles:true,cancelable:true}))
        return [denied,document.activeElement.tagName]
      }
      const result = [tab(textarea,false),tab(select,true),tab(button,false)]
      dialog.remove()
      return result
    })
    assert.deepEqual(focusFixture, [[true,'SELECT'],[true,'TEXTAREA'],[false,'BUTTON']])

    const observerFailure = await first.evaluate(() => {
      const RealObserver = window.ResizeObserver
      let disconnected = 0
      const codes = []
      window.ResizeObserver = class {
        observe() { throw new Error('sensitive fixture string') }
        disconnect() { disconnected++ }
      }
      try {
        timer.observeLayout([document.body], () => {}, code => codes.push(code))
        document.body.append('composer still available')
        return { disconnected, codes, diagnostic: timer.diagnosticData(codes[0], 'unknown', 1) }
      } finally { window.ResizeObserver = RealObserver }
    })
    assert.equal(observerFailure.disconnected, 1)
    assert.deepEqual(observerFailure.codes, ['LAYOUT_OBSERVER'])
    assert(!JSON.stringify(observerFailure.diagnostic).includes('sensitive fixture string'))

    const day = '2026-12-07'
    const nextWake = (page, hour, minute) => page.evaluate(async ([hour, minute]) => {
      const { cfg } = await timer.loadConfig(false)
      const now = new Date(2026, 11, 7, hour, minute).getTime()
      const notify = { preEnd: true, atEnd: true, lead: 10 }
      return timer.nextClockTime(now, { ...cfg, notify }, false, false, true, timer.localReminders) - now
    }, [hour, minute])
    assert.equal(await nextWake(first, 17, 55), 15000)
    assert.equal((await Promise.all([show(first, day, 'preEnd'), show(second, day, 'preEnd')])).filter(Boolean).length, 1)
    await first.reload()
    assert.equal(await show(first, day, 'preEnd'), false)
    assert.equal(await nextWake(first, 17, 55), 60000)
    assert.equal(await nextWake(first, 18, 30), 15000)
    const interrupted = first.evaluate(async day => {
      const candidate = { day, kind: 'atEnd', revision: 1 }
      await timer.deliverReminder(candidate, async () => {
        window.releaseCheck = true
        await new Promise(resolve => { window.finishCheck = resolve })
        return null
      }, () => { throw new Error('stale reminder presented') }, () => {})
    }, day)
    await first.waitForFunction(() => window.releaseCheck)
    assert.equal(await show(second, day, 'atEnd'), false)
    await first.evaluate(() => window.finishCheck())
    await interrupted
    assert.equal(await show(second, day, 'atEnd'), true)
    assert.equal(await nextWake(second, 18, 30), 60000)

    const claimed = await first.evaluate(() => {
      const fixed = Date.now()
      timer.clock.now = () => fixed
      return timer.updateLedger('2026-12-08', 'atEnd', 'orphan', 'claim', 1)
    })
    assert.equal(claimed, true)
    assert.equal(await show(second, '2026-12-08', 'atEnd'), false)
    await second.evaluate(() => {
      const fixed = Date.now() + 16000
      timer.clock.now = () => fixed
    })
    assert.equal(await show(second, '2026-12-08', 'atEnd'), true)

    const recovery = await browser.newContext()
    try {
      const page = await recovery.newPage()
      await page.goto('http://127.0.0.1:' + server.address().port)
      const raw = '{ broken settings'
      await page.evaluate(value => localStorage.setItem('dsh-niuma-timer.v1', value), raw)
      const corrupt = await load(page)
      assert.equal(corrupt.state, 'corrupt')
      assert(!('raw' in corrupt))
      assert.equal((await page.evaluate(base=>timer.exportOriginal(base),corrupt)).raw, raw)
      assert.equal(corrupt.revision, 1)
      assert.equal(corrupt.authoritative, true)
      const reloaded = await page.evaluate(async () => {
        const getItem = Storage.prototype.getItem
        Storage.prototype.getItem = function () { throw new Error('legacy key must not be read again') }
        try { return await timer.loadConfig(true) }
        finally { Storage.prototype.getItem = getItem }
      })
      assert.deepEqual(reloaded, corrupt)
      assert.equal((await save(page, corrupt, { theme: 'dark' })).status, 'blocked')
      assert.equal(await page.evaluate(() => localStorage.getItem('dsh-niuma-timer.v1')), raw)

      const repaired = await page.evaluate(base => timer.commitPatch({
        salary: 12000, start: '09:00', end: '18:00', breakStart: '12:00', breakMin: 60, onboard: 'done'
      }, base.revision, base, 'repair'), corrupt)
      assert.equal(repaired.current.state, 'valid')
      const reset = await page.evaluate(base => timer.commitPatch({}, base.revision, base, 'reset'), repaired.current)
      assert.equal(reset.current.state, 'empty')
      await page.evaluate(value => localStorage.setItem('dsh-niuma-timer.v1', value), legacy)
      assert.equal((await load(page)).state, 'empty')
      assert.equal((await load(page)).revision, reset.current.revision)
    } finally { await recovery.close() }

    const deniedMigration = await browser.newContext()
    try {
      const page = await deniedMigration.newPage()
      await page.goto('http://127.0.0.1:' + server.address().port)
      const result = await page.evaluate(async legacy => {
        const key = 'dsh-niuma-timer.v1'
        localStorage.setItem(key, legacy)
        const getItem = Storage.prototype.getItem
        Storage.prototype.getItem = function (name) {
          if (name === key) throw new DOMException('synthetic permission failure', 'SecurityError')
          return getItem.call(this, name)
        }
        let denied
        try { denied = await timer.loadConfig(true) }
        finally { Storage.prototype.getItem = getItem }
        const put = IDBObjectStore.prototype.put
        IDBObjectStore.prototype.put = function (...args) {
          if (this.name === 'config') throw new DOMException('synthetic quota error', 'QuotaExceededError')
          return put.apply(this, args)
        }
        let quotaRefused = false
        try { await timer.loadConfig(true) }
        catch (error) { quotaRefused = /QuotaExceededError/.test(String(error)) }
        finally { IDBObjectStore.prototype.put = put }
        return { denied, quotaRefused, recovered: await timer.loadConfig(true), raw: localStorage.getItem(key) }
      }, legacy)
      assert.equal(result.denied.state, 'unavailable')
      assert.equal(result.denied.revision, 0)
      assert.equal(result.quotaRefused, true)
      assert.equal(result.recovered.revision, 1)
      assert.equal(result.recovered.cfg.salary, 12000)
      assert.equal(result.raw, legacy)
    } finally { await deniedMigration.close() }

    const migrationCases = [
      { raw: null, state: 'empty', theme: 'auto' },
      { raw: JSON.stringify({ salary: 12000, onboard: 'skipped', theme: 'dark' }), state: 'empty', theme: 'dark' },
      { raw: JSON.stringify({ salary: -1, start: '09:00', end: '18:00', theme: 'dark' }), state: 'invalid', theme: 'dark' }
    ]
    for (const fixture of migrationCases) {
      const context = await browser.newContext()
      try {
        const page = await context.newPage()
        await page.goto('http://127.0.0.1:' + server.address().port)
        const snapshots = await page.evaluate(async raw => {
          const key = 'dsh-niuma-timer.v1'
          if (raw !== null) { localStorage.setItem(key, raw) }
          const getItem = Storage.prototype.getItem
          let reads = 0
          try {
            Storage.prototype.getItem = function (name) {
              if (name === key) { reads++ }
              return getItem.call(this, name)
            }
            const initial = await timer.loadConfig(true)
            const second = await timer.loadConfig(true)
            const stores = await new Promise((resolve, reject) => {
              const request = indexedDB.open('dsh-niuma-timer.data')
              request.onerror = () => reject(request.error)
              request.onsuccess = () => {
                const db = request.result
                resolve(Array.from(db.objectStoreNames))
                db.close()
              }
            })
            return { initial, second, reads, stores }
          } finally { Storage.prototype.getItem = getItem }
        }, fixture.raw)
        assert.equal(snapshots.initial.state, fixture.state)
        assert.equal(snapshots.initial.revision, 1)
        assert.equal(snapshots.initial.cfg.salary, '')
        assert.equal(snapshots.initial.cfg.theme, fixture.theme)
        assert.deepEqual(snapshots.second, snapshots.initial)
        assert.equal(snapshots.reads, 1)
        assert.deepEqual(snapshots.stores, ['config', 'dailyRecords', 'meta', 'overtimeRecords'])
      } finally { await context.close() }
    }

    const rosterUpgrade = await browser.newContext()
    try {
      const a = await rosterUpgrade.newPage()
      const b = await rosterUpgrade.newPage()
      const origin = 'http://127.0.0.1:' + server.address().port
      await Promise.all([a.goto(origin), b.goto(origin)])
      const oldRecord = { schemaVersion: 2, revision: 8, payload: {
        salary: 12000, onboard: 'done', start: '09:00', end: '18:00', breakStart: '12:00', breakMin: 60,
        hideMoney: true, notify: { preEnd: true }, overrides: { '2027-01-01': 'rest' },
      } }
      const result = await a.evaluate(async old => {
        await timer.loadConfig(true)
        const db = await new Promise((resolve,reject) => {
          const request = indexedDB.open('dsh-niuma-timer.data')
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        try {
          await new Promise((resolve,reject) => {
            const tx = db.transaction('config', 'readwrite')
            tx.objectStore('config').put(old, 'current')
            tx.oncomplete = resolve
            tx.onabort = () => reject(tx.error)
          })
          const read = () => new Promise((resolve,reject) => {
            const tx = db.transaction(['config','meta'])
            const record = tx.objectStore('config').get('current')
            const backup = tx.objectStore('meta').get('backup-schema-2')
            tx.oncomplete = () => resolve({ record:record.result, backup:backup.result ?? null })
            tx.onabort = () => reject(tx.error)
          })
          const put = IDBObjectStore.prototype.put
          IDBObjectStore.prototype.put = function (value, key) {
            if (key === 'backup-schema-2') throw new DOMException('injected quota error', 'QuotaExceededError')
            return put.call(this, value, key)
          }
          let refused = false
          try { await timer.loadConfig(true) } catch (error) { refused = error.name === 'QuotaExceededError' }
          finally { IDBObjectStore.prototype.put = put }
          const afterAbort = await read()
          const upgraded = await timer.loadConfig(true)
          const afterUpgrade = await read()
          return { refused, afterAbort, upgraded, afterUpgrade }
        } finally { db.close() }
      }, oldRecord)
      assert(result.refused)
      assert.deepEqual(result.afterAbort, { record:oldRecord, backup:null })
      assert.equal(result.upgraded.revision, 9)
      assert.equal(result.afterUpgrade.record.schemaVersion, 3)
      assert.deepEqual(result.afterUpgrade.backup.record, oldRecord)
      assert.equal(result.afterUpgrade.record.payload.start, undefined)
      assert.equal(result.upgraded.cfg.hideMoney, true)
      assert.equal(result.upgraded.cfg.notify.preEnd, true)
      assert.equal(result.upgraded.cfg.schedule.holiday.enabled, false)
      assert.deepEqual(result.upgraded.cfg.schedule.dateOverrides, { '2027-01-01': { kind:'rest' } })
      assert.equal((await load(b)).revision, 9)
      const results = await Promise.all([
        save(a, result.upgraded, { overrides: { '2026-12-07': { kind:'custom',
          intervals:[{start:'22:00',end:'06:00',endDayOffset:1}] } } }),
        save(b, result.upgraded, { overrides: { '2026-12-08': { kind:'custom',
          intervals:[{start:'05:00',end:'10:00',endDayOffset:0}] } } }),
      ])
      assert.deepEqual(results.map(item => item.status).sort(), ['invalid','saved'])
      assert.deepEqual(results.find(item => item.status === 'invalid').conflict.days, ['2026-12-07','2026-12-08'])
      const latest = await load(a)
      assert.equal(latest.revision, 10)
      assert.equal(Object.keys(latest.cfg.schedule.dateOverrides).length, 2)
      assert.deepEqual(latest.cfg.schedule.dateOverrides['2027-01-01'], { kind:'rest' })
    } finally { await rosterUpgrade.close() }

    const kept = await first.evaluate(() => {
      const oldKey = '2026-12-08:atEnd'
      const cutoffKey = '2026-12-09:preEnd'
      for (const ledger of [timer.localReminders, timer.pendingLedgerSync]) {
        ledger.clear()
        ledger.add(oldKey)
        ledger.add(cutoffKey)
      }
      let now = new Date(2027, 0, 7, 23, 59).getTime()
      timer.clock.now = () => now
      const stop = timer.subscribeClock({ next: at => at + 60000, refresh() {} })
      const before = timer.localReminders.has(oldKey) && timer.pendingLedgerSync.has(oldKey)
      now = new Date(2027, 0, 8, 0, 0).getTime()
      window.dispatchEvent(new Event('pageshow'))
      stop()
      return { before, presented: [...timer.localReminders], pending: [...timer.pendingLedgerSync] }
    })
    assert.deepEqual(kept, {
      before: true,
      presented: ['2026-12-09:preEnd'],
      pending: ['2026-12-09:preEnd']
    })

    const counts = await first.evaluate(() => {
      const active = new Set()
      const add = window.addEventListener.bind(window)
      const remove = window.removeEventListener.bind(window)
      window.addEventListener = (name, callback) => { active.add(callback); add(name, callback) }
      window.removeEventListener = (name, callback) => { active.delete(callback); remove(name, callback) }
      const timers = new Set()
      const set = window.setTimeout.bind(window)
      const clear = window.clearTimeout.bind(window)
      window.setTimeout = (callback, delay) => {
        const handle = set(callback, delay)
        timers.add(handle)
        return handle
      }
      window.clearTimeout = handle => { clear(handle); timers.delete(handle) }
      let wakeups = 0
      const next = now => now + 60000
      for (let i = 0; i < 30; i++) {
        const stopA = timer.subscribeClock({ next, refresh: () => wakeups++ })
        const stopB = timer.subscribeClock({ next, refresh: () => wakeups++ })
        if (timers.size !== 1) { throw new Error('duplicate clocks') }
        window.dispatchEvent(new Event('pageshow'))
        stopA()
        stopB()
      }
      return { listeners: active.size, timers: timers.size, wakeups }
    })
    assert.deepEqual(counts, { listeners: 0, timers: 0, wakeups: 60 })
    await checkHistory(browser, 'http://127.0.0.1:' + server.address().port)
    // Both old connections must release the upgrade, then refuse to write a newer database.
    const upgradedStores = await thirdPartyUpgrade(first)
    assert.deepEqual(upgradedStores, ['config', 'dailyRecords', 'meta', 'overtimeRecords'])
    await assert.rejects(load(second), /VersionError|requested version/)
    const understood = await first.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('dsh-niuma-timer.data')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const db = open.result
        const read = db.transaction('config').objectStore('config').get('current')
        read.onsuccess = () => { db.close(); resolve(read.result) }
        read.onerror = () => { db.close(); reject(read.error) }
      }
    }))
    assert.equal(understood.payload.salary, cleared.current.cfg.salary)
    assert.equal(understood.revision, cleared.current.revision)
  } finally {
    if (browser) { await browser.close() }
    await new Promise(resolve => server.close(resolve))
  }
})

function thirdPartyUpgrade(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('dsh-niuma-timer.data', 3)
    open.onblocked = () => reject(Error('The previous client did not release its connection'))
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      resolve(Array.from(db.objectStoreNames))
      db.close()
    }
  }))
}
