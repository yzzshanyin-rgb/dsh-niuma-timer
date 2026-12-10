export function database(name, createStores, environment = globalThis) {
  var opening
  return {
    open: function () {
      if (opening) { return opening }
      var requestPromise = new Promise(function (resolve, reject) {
        var request = environment.indexedDB.open(name, 1)
        var blocked = false
        request.onupgradeneeded = function () { createStores(request.result) }
        request.onerror = function () { reject(request.error) }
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
