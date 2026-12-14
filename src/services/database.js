export function database(name, createStores, environment = globalThis, version = 1) {
  let opening, generation = 0, state = 'loading'
  const listeners = new Set()
  function invalidate(connection, reason) {
    generation++
    opening = null
    state = reason
    connection?.close()
    for (const notify of listeners) notify({ name, generation, reason })
  }

  function open() {
    if (opening) return opening
    const epoch = generation
    let blocked = false
    let versionError = false
    const pending = new Promise((resolve,reject) => {
      let request, upgradeFailure
      try { request = environment.indexedDB.open(name, version) }
      catch (error) { versionError = error.name === 'VersionError'; reject(error); return }
      request.onupgradeneeded = event => {
        if (blocked || epoch !== generation) { request.transaction.abort(); return }
        try { createStores(request.result, event.oldVersion) }
        catch (error) { upgradeFailure = error; request.transaction.abort() }
      }
      request.onerror = () => {
        versionError = !upgradeFailure && request.error?.name === 'VersionError'
        reject(upgradeFailure || request.error)
      }
      request.onblocked = () => { blocked = true; reject(Error('IndexedDB upgrade blocked')) }
      request.onsuccess = () => {
        const db = request.result
        if (blocked || epoch !== generation) { db.close(); reject(Error('Stale connection')); return }
        db.onclose = () => { if (opening === pending) invalidate(null,'unavailable') }
        db.onversionchange = () => { if (opening === pending) invalidate(db,'loading') }
        state = 'ready'
        resolve(db)
      }
    })
    opening = pending
    pending.catch(() => {
      if (opening !== pending) return
      state = versionError ? 'unsupported' : 'unavailable'
      opening = null
    })
    return pending
  }

  return { open, state:()=>state, generation:()=>generation,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    close() {
      generation++
      opening?.then(db=>db.close(),()=>{})
      opening = null
      state = 'loading'
    } }
}
