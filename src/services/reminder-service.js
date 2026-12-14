import { reminderCutoff, sameReminder } from '../core/reminder.js'
import { database } from './database.js'
import { readRequest } from './history-db.js'

const presented = value => value === true || value?.state === 'presented'
const legacy = value => presented(value) && value?.channelVersion !== 2
const held = (value,now) => value?.state === 'claimed' && value.leaseUntil > now
const memoryKey = (day,kind) => day + ':' + kind

export function createReminderService(nowAt, environment = globalThis) {
  const db = database('dsh-niuma-timer.reminders', connection=>connection.createObjectStore('fired'),environment)
  const localReminders = new Set(), pendingLedgerSync = new Set(), competing = new Set()
  const receipts = new Map(), ongoing = new Set()
  let lastDay, syncing = false
  function pruneReminderMemory(day) {
    if (day===lastDay) return
    lastDay=day
    const cutoff=reminderCutoff(day)
    for (const ledger of [localReminders,pendingLedgerSync,receipts,competing]) {
      for (const key of ledger.keys()) if (key < cutoff) ledger.delete(key)
    }
  }
  function oldEvent(day,kind) {
    try {
      const saved=JSON.parse(environment.localStorage.getItem('dsh-niuma-timer.fired.v1'))
      return saved?.day===day && saved[kind]===true
    } catch { return false }
  }

  async function write(day,operate) {
    const connection=await db.open()
    return new Promise((resolve,reject)=>{
      const tx=connection.transaction('fired','readwrite')
      const store=tx.objectStore('fired')
      let result, failure
      tx.oncomplete=()=>resolve(result)
      tx.onabort=()=>reject(failure || tx.error || Error('Reminder transaction aborted'))
      store.delete(environment.IDBKeyRange.upperBound([reminderCutoff(day)],true))
      operate(store).then(value=>{ result=value },error=>{
        failure=error
        try { tx.abort() } catch { /* IDB may have aborted first */ }
      })
    })
  }

  function remember(day,kind,result) {
    const key=memoryKey(day,kind)
    const receipt={channelVersion:2,channel:kind.startsWith('system:')?'system':'banner',
      state:'presented',presentedAt:nowAt(),result}
    localReminders.add(key)
    competing.delete(key)
    receipts.set(key,receipt)
    return receipt
  }
  function settled(keys) {
    for (const key of keys) { pendingLedgerSync.delete(key); receipts.delete(key) }
  }

  // Read both channels under the same write lock. Never await a UI render or a permission prompt here.
  function updateLedger(day,kind,token,operation,present,options={}) {
    const system=kind.startsWith('system:')
    const bannerKind=system?kind.slice(7):kind
    const systemKind='system:'+bannerKind
    return write(day,async store=>{
      const [banner,notice]=await Promise.all([bannerKind,systemKind].map(k=>readRequest(store.get([day,k]))))
      const now=nowAt()
      const key=[day,kind]
      const value=system?notice:banner
      const owner=value?.state==='claimed' && value.token===token
      if (operation==='release') {
        if (owner) store.delete(key)
        return false
      }
      if (oldEvent(day,bannerKind) || legacy(banner) || presented(value)) return 'presented'
      if (operation==='claim') {
        if (system && presented(banner)) return 'presented'
        if (held(value,now) || system && held(banner,now) && !banner.channelVersion) return false
        store.put({channelVersion:2,state:'claimed',token,claimedAt:now,leaseUntil:now+15000},key)
        return true
      }
      if (!owner || !held(value,now)) return false
      if (options.live && !options.live() || !present()) { store.delete(key); return false }
      if (!system) store.put(remember(day,bannerKind,'queued'),key)
      if (system || !held(notice,now) && !presented(notice) && !localReminders.has(memoryKey(day,systemKind))) {
        let result='notRequested'
        if (options.granted?.()) {
          try { result=options.notify() ? 'attempted' : 'failed' }
          catch { result='failed' }
        }
        store.put(remember(day,systemKind,result),[day,systemKind])
      }
      return true
    })
  }

  async function syncPendingLedger(day,status) {
    if (syncing || !pendingLedgerSync.size || db.state()==='unsupported') return
    syncing=true
    try {
      const done=await write(day,async store=>{
        const done=[]
        for (const key of [...pendingLedgerSync]) {
          // Preserve the colon inside system:kind.
          const pair=[key.slice(0,10),key.slice(11)]
          const current=await readRequest(store.get(pair))
          if (held(current,nowAt())) continue
          if (!presented(current) && receipts.has(key) && pair[0]>=reminderCutoff(day)) store.put(receipts.get(key),pair)
          done.push(key)
        }
        return done
      })
      settled(done)
      status(true)
    } catch { status(false) }
    finally { syncing=false }
  }

  async function deliverReminder(candidate,readCandidate,present,status,options={}) {
    const { day,kind }=candidate
    const visible=options.visible || (()=>environment.document?.visibilityState!=='hidden')
    const system=!visible()
    const channel=system?'system:'+kind:kind
    const key=memoryKey(day,channel)
    const epoch=db.generation()
    const live=()=>epoch===db.generation() && (!options.live || options.live()) &&
      (system ? options.granted?.() : visible())
    if (!live() || db.state()==='unsupported' || localReminders.has(key)) return
    if (ongoing.has(key)) return 'busy'
    ongoing.add(key)
    const token=environment.crypto?.randomUUID?.() || Math.random().toString(36)
    const keys=system?[key]:[key,memoryKey(day,'system:'+kind)]
    const defer=()=>{ for (const k of keys) if (receipts.has(k)) pendingLedgerSync.add(k) }
    let claim
    try {
      try {
        claim=await updateLedger(day,channel,token,'claim')
        status(true)
      } catch {
        status(false)
        if (db.state()==='unsupported' || system || !live() || oldEvent(day,kind)) return
        const latest=await readCandidate()
        if (live() && sameReminder(candidate,latest) && present(latest)) {
          remember(day,kind,'queued')
          remember(day,'system:'+kind,'notRequested')
          defer()
        }
        return
      }
      if (!claim) { competing.add(key); return }
      competing.delete(key)
      if (claim==='presented') { localReminders.add(key); return }
      const latest=await readCandidate()
      if (!live() || !sameReminder(candidate,latest)) {
        if (epoch===db.generation()) await updateLedger(day,channel,token,'release')
        return
      }
      const accepted=await updateLedger(day,channel,token,'present',()=>{
        if (options.validate && !options.validate(latest)) return false
        return system || present(latest)
      },{live,granted:options.granted,notify:()=>options.notify(latest)})
      if (accepted===true) settled(keys.filter(k=>!pendingLedgerSync.has(k)))
      if (accepted==='presented') localReminders.add(key)
    } catch {
      defer()
      if (claim===true && epoch===db.generation()) await updateLedger(day,channel,token,'release').catch(()=>{})
      status(false)
    } finally { ongoing.delete(key) }
  }

  return { subscribe:db.subscribe,state:db.state,close:db.close,openReminderDB:db.open,
    deliverReminder,updateLedger,pruneReminderMemory,syncPendingLedger,localReminders,pendingLedgerSync,competing }
}
