import * as React from 'react'
import * as ReactDOM from 'react-dom'
import { createRoot } from 'react-dom/client'
import './browser-services.js'

// Mirror the host's require and slot registration without including React in client.js.
window.__ModuleLoader__ = { load(module) {
  window.mountTimer = () => {
    const plugin = module.factory(name=>({react:React,'react-dom':ReactDOM})[name])
    const disposers = []
    const root = createRoot(document.getElementById('dock'))
    plugin.apply({
      effect(fn) { disposers.unshift(fn()) },
      slots:{ inject(name, install) { install() }, register(meta, Slot) {
        root.render(React.createElement(React.StrictMode,null,React.createElement(Slot)))
      } },
    })
    window.unmountTimer = () => { root.unmount(); disposers.forEach(fn=>fn()) }
  }
} }

window.transact = async (run, name='dsh-niuma-timer.data', version) => {
  const db = await new Promise((resolve,reject)=>{
    const open = indexedDB.open(name,version)
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
  try {
    return await new Promise((resolve,reject)=>{
      const tx = db.transaction([...db.objectStoreNames],'readwrite')
      const value = run(key=>tx.objectStore(key))
      tx.oncomplete = () => resolve(value?.())
      tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}
