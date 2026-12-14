import { DATA_SIGNAL } from '../../services/storage.js'
import { OVERTIME_SIGNAL } from '../../services/overtime-service.js'
import { HISTORY_SIGNAL } from '../../services/history-db.js'

export function useConfigSync({ React, host, store, reminders, clock, configRequest, ledgerRequest, mounted, mountVersion,
    channel, snapshotRef, clockSample, openedRef, setReady, setMainIO, setShowGuide, setBanner,
    setToast, resetMask, acceptConfig, setReminderIO, ledgerHealthy, refreshOvertime, refreshHistory, setHistoryRevision }) {
  const { loadConfig } = store
  function mask(reason) {
    configRequest.current++
    const clear = () => {
      setReady(false)
      setMainIO(reason)
      setShowGuide(false)
      if (reason!=='loading') setBanner(null)
      setToast(null)
      resetMask()
    }
    if (mounted.current && host.ReactDOM?.flushSync && snapshotRef.current.authoritative) host.ReactDOM.flushSync(clear)
    else clear()
  }
  async function refreshConfig() {
    mask('loading')
    const id = configRequest.current
    const live = () => mounted.current && id === configRequest.current
    try {
      const saved = await loadConfig(true)
      if (!live()) return
      if (saved.state === 'unavailable') { mask('unavailable'); return }
      if (saved.state!=='valid' || saved.revision!==snapshotRef.current.revision) setBanner(null)
      acceptConfig(saved,false,true)
      setMainIO('ready')
      setReady(true)
      setShowGuide(saved.authoritative && saved.state === 'empty' && saved.cfg.onboard === 'none' && !openedRef.current)
    } catch {
      if (live()) mask(store.mainIO() === 'unsupported' ? 'unsupported' : 'unavailable')
    }
  }

  async function checkLedger() {
    const id = ++ledgerRequest.current
    setReminderIO('loading')
    try { await reminders.openReminderDB() } catch { /* IO state distinguishes newer data. */ }
    if (mounted.current && ledgerRequest.current === id) {
      setReminderIO(reminders.state())
      ledgerHealthy[1](reminders.state()==='ready')
    }
  }
  React.useEffect(function () {
    mounted.current = true
    mountVersion.current++
    const offMain = store.subscribe(({ reason }) => {
      if (reason === 'unavailable' || reason === 'unsupported' && store.mainIO() !== 'ready') mask(reason)
      else refreshConfig()
    })
    const offLedger = reminders.subscribe(checkLedger)
    checkLedger()
    function onHistorySignal() {
      refreshConfig()
      refreshOvertime()
      setHistoryRevision(value=>value+1)
    }
    try {
      if (typeof BroadcastChannel === 'function') {
        channel.current = new BroadcastChannel(DATA_SIGNAL)
        channel.current.onmessage = function (event) {
          if (event.data === OVERTIME_SIGNAL) { refreshOvertime() }
          else if (event.data === HISTORY_SIGNAL) { onHistorySignal() }
          else { refreshConfig() }
        }
      }
    } catch (e) { /* Focus and storage events also refresh the authoritative record. */ }
    function onStorage(event) {
      if (event.key === HISTORY_SIGNAL || event.key === null) { onHistorySignal() }
      else if (event.key === OVERTIME_SIGNAL) { refreshOvertime() }
      else if (event.key === DATA_SIGNAL) { refreshConfig() }
    }
    function resetClockSample() { clockSample.current = null; if (!document.hidden) onResume() }
    function onResume() {
      clockSample.current = null
      setHistoryRevision(value=>value+1)
      refreshConfig()
      refreshOvertime()
      refreshHistory()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', onResume)
    window.addEventListener('pageshow', onResume)
    document.addEventListener('visibilitychange', resetClockSample)
    refreshConfig()
    return function () {
      mounted.current = false
      configRequest.current++
      ledgerRequest.current++
      offMain()
      offLedger()
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', onResume)
      window.removeEventListener('pageshow', onResume)
      document.removeEventListener('visibilitychange', resetClockSample)
      if (channel.current) { channel.current.close(); channel.current = null }
    }
  }, [])

  function announceRevision(revision) {
    if (channel.current) {
      try { channel.current.postMessage(revision) } catch (e) { /* storage event fallback */ }
    }
    try { localStorage.setItem(DATA_SIGNAL, JSON.stringify([revision, clock.now()])) }
    catch (e) { /* Focus and pageshow still reload the record. */ }
  }

  return { mask, refreshConfig, checkLedger, announceRevision }
}
