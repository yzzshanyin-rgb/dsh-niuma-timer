import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { test } from 'node:test'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const marker = '    // ---------- plugin ----------'
const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
assert(source.includes(marker))
const fixture = source.replace(marker, `    window.timer = {
      readLegacyConfig, loadConfig, commitPatch, deliverReminder, updateLedger, clock, subscribeClock, nextClockTime, localReminders, pendingLedgerSync
    };
` + marker)

test('Chromium shares configuration, claims and clock resources across the expected lifecycles', async () => {
  const server = createServer((request, response) => {
    if (request.url === '/fixture.js') {
      response.setHeader('Content-Type', 'application/javascript')
      response.end(fixture)
    } else {
      response.setHeader('Content-Type', 'text/html')
      response.end('<script>window.__ModuleLoader__ = { load(m){m.factory(() => ({}))} }</script><script src="/fixture.js"></script>')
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
      save(first, baseA, { theme: 'dark' }),
      save(second, baseB, { salary: 13000, overrides: { '2026-12-06': 'work' } })
    ])
    assert(merged.every(result => result.status === 'saved'))
    const latest = await load(first)
    assert.equal(latest.revision, 3)
    assert.equal(latest.cfg.theme, 'dark')
    assert.equal(latest.cfg.salary, 13000)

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

    const show = (page, day, kind) => page.evaluate(async ([day, kind]) => {
      const candidate = { day, kind, revision: 1 }
      let presented = false
      await timer.deliverReminder(candidate, () => candidate, () => { presented = true; return true }, () => {})
      return presented
    }, [day, kind])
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
      assert.equal(corrupt.raw, raw)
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
        assert.deepEqual(snapshots.stores, ['config', 'meta'])
      } finally { await context.close() }
    }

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
      for (let i = 0; i < 20; i++) {
        const stopA = timer.subscribeClock({ next, refresh: () => wakeups++ })
        const stopB = timer.subscribeClock({ next, refresh: () => wakeups++ })
        if (timers.size !== 1) { throw new Error('duplicate clocks') }
        window.dispatchEvent(new Event('pageshow'))
        stopA()
        stopB()
      }
      return { listeners: active.size, timers: timers.size, wakeups }
    })
    assert.deepEqual(counts, { listeners: 0, timers: 0, wakeups: 40 })
  } finally {
    if (browser) { await browser.close() }
    await new Promise(resolve => server.close(resolve))
  }
})
