export function database(name, createStores, environment = globalThis, version = 1) {
  var opening
  return {
    open: function () {
      if (opening) { return opening }
      var requestPromise = new Promise(function (resolve, reject) {
        var request = environment.indexedDB.open(name, version)
        var blocked = false
            var upgradeFailure
            request.onupgradeneeded = function (event) {
              try { createStores(request.result, event.oldVersion) }
              catch (error) { upgradeFailure = error; request.transaction.abort() }
            }
            request.onerror = function () { reject(upgradeFailure || request.error) }
        request.onblocked = function () { blocked = true; reject(new Error('IndexedDB upgrade blocked')) }
        request.onsuccess = function () {
          var db = request.result
          if (blocked) { db.close(); return }
          function clear() { if (opening === requestPromise) { opening = null } }
          db.onclose = clear
          db.onversionchange = function () { db.close(); clear() }
          resolve(db)
        }
      })
      opening = requestPromise
      requestPromise.catch(function () { if (opening === requestPromise) { opening = null } })
      return requestPromise
    },
    close: function () {
      if (opening) { opening.then(function (db) { db.close() }, function () {}) }
      opening = null
    }
  }
}
