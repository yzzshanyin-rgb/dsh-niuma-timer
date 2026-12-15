import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accessPolicy } from '../src/core/access.js'
import { database } from '../src/services/database.js'

test('NT-01 money requires a recent authoritative opt-in and reminders cannot bypass either gate', () => {
  const ok = { state:'valid', authoritative:true, cfg:{ hideMoney:false } }
  for (const io of ['loading','unsupported','unavailable']) {
    const p = accessPolicy(ok,io,'ready')
    assert(!p.money && !p.business && !p.remind)
  }
  for (const state of ['invalid','corrupt','unsupported','empty']) {
    const p = accessPolicy({ ...ok,state },'ready','ready')
    assert(!p.money && !p.remind)
    assert.equal(p.business,state==='empty')
  }
  assert(!accessPolicy({ ...ok,authoritative:false },'ready','ready').money)
  assert(!accessPolicy({ ...ok,cfg:{} },'ready','ready').money)
  for (const io of ['loading','unsupported','unavailable','ready']) {
    const p = accessPolicy(ok,'ready',io)
    assert(p.money && p.business)
    assert.equal(p.remind,io==='ready'||io==='unavailable')
    assert.equal(p.localOnly,io==='unavailable')
  }
})

test('NT-01 DB lifecycle rejects blocked late opens and never invalidates a replacement connection', async () => {
  let request, closed=0
  const db=database('example',()=>{},{ indexedDB:{open:()=>request={result:{close(){closed++}}}} })
  const failed=db.open()
  request.onblocked()
  await assert.rejects(failed)
  request.onsuccess()
  assert.equal(closed,1)
  const ok=db.open()
  request.onsuccess()
  const old=await ok
  const events=[]
  const off=db.subscribe(e=>events.push(e))
  old.onversionchange()
  assert.equal(events.at(-1).name,'example')
  assert.equal(db.state(),'loading')
  const next=db.open()
  request.onsuccess()
  old.onclose()
  assert.equal(await db.open(),await next)
  assert.equal(db.state(),'ready')
  off()
  db.close()
  for (const name of ['VersionError','SecurityError']) {
    const test=database('test',()=>{},{ indexedDB:{open(){throw new DOMException('fixture',name)}} })
    await assert.rejects(test.open())
    assert.equal(test.state(),name==='VersionError'?'unsupported':'unavailable')
  }
})

test('blocked overtime recovery refreshes access without a write or generic error', async()=>{
  const {useOvertime}=await import('../src/ui/hooks/overtime.js')
  const calls=[]
  const noop=()=>{}
  const React={useState:value=>[value,noop],useRef:current=>({current})}
  const {mutateOvertime}=useOvertime({React,useLatestCallback:fn=>fn,mounted:{current:true},mountVersion:{current:1},
    services:{overtime:{operationId:()=> 'fixture',changeOvertime:async action=>{
      calls.push(action)
      return {status:'blocked',reason:'unsupported'}
    }}},overtimePending:{current:false},overtimeError:['',value=>calls.push(value)],refreshConfig:()=>calls.push('refresh')})
  assert.equal(await mutateOvertime('start',{}),false)
  assert.deepEqual(calls,['recover','refresh'])
})
