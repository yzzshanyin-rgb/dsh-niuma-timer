import { OVERTIME_SIGNAL } from '../../services/overtime-service.js'

export function useOvertime({ React, services, useLatestCallback, overtimeState, overtimePending, overtimeError,
    mounted, mountVersion, access, channel, overtime, overtimeRecord, setTick, showToast, T, announceHistory, refreshConfig }) {
  const { clock, overtime:{ changeOvertime } } = services
  const overtimeIntent = React.useRef(null)
  const [overtimeBusy,setOvertimeBusy] = React.useState(false)
  const sequence = React.useRef(0)
  const [receipt,setReceipt] = React.useState(null)
  function acceptOvertime(result) {
    if (!result.record) return
    if (result.expectedOutcome) setReceipt({ generation:result.generation,expectedOutcome:result.expectedOutcome,
      revision:result.record.revision,id:result.record.entry?.id })
    overtimeState[1](previous => !previous || result.record.revision > previous.revision ? result.record : previous)
    if (result.status !== 'saved' && !result.activityChanged) return
    try { channel.current?.postMessage(OVERTIME_SIGNAL) } catch {}
    try { localStorage.setItem(OVERTIME_SIGNAL, String(result.record.revision)) } catch {}
  }

  const refreshOvertime = useLatestCallback(async function (drift = false) {
    const id = ++sequence.current
    if (!mounted.current || overtimePending.current || !access.business) return
    const version = mountVersion.current
    try {
      const result = await changeOvertime('recover',undefined,undefined,{ clockDrift:drift })
      if (mounted.current && version===mountVersion.current && id===sequence.current) acceptOvertime(result)
    } catch {
      if (mounted.current && version===mountVersion.current) overtimeError[1]('otSaveFailed')
    }
  })

  const mutateOvertime = useLatestCallback(async function (action, options) {
    if (overtimePending.current) return false
    const version = mountVersion.current
    const live=()=>mounted.current && version===mountVersion.current
    sequence.current++
    const id = options?.id || overtime?.id
    const prior = overtimeIntent.current
    const operationId = prior && prior.action===action && prior.id===id ? prior.operationId : services.overtime.operationId()
    if (!operationId) { overtimeError[1]('otSaveFailed'); return false }
    overtimeIntent.current={ action,id,operationId }
    overtimePending.current=true
    setOvertimeBusy(true)
    try {
      let known = overtimeRecord
      if (!known?.revision) {
        const recovered=await changeOvertime('recover')
        if (!live()) return false
        if (recovered.status==='blocked' || !recovered.record) {
          refreshConfig()
          return false
        }
        known=recovered.record
      }
      const result = await changeOvertime(action,options?.revision ?? known.revision,undefined,{ ...options,id,operationId })
      if (!live()) return false
      if (result.status==='blocked' && result.reason) { refreshConfig(); return false }
      acceptOvertime(result)
      setTick(clock.now())
      const done = result.status==='saved' && (action==='start' ? Boolean(result.record.entry) : !result.record.entry) ||
        result.status==='unchanged'
      overtimeError[1](done ? '' : result.reason==='review' ? 'otRefresh' : result.status==='conflict' ? 'otChanged' :
        result.status==='invalid' ? 'hisInvalidTimes' : 'otSaveFailed')
      if (done) {
        overtimeIntent.current=null
        if (result.status==='saved') showToast(T(action==='start' ? 'otStarted' : result.outcome==='recorded' ? 'otRecorded' : 'otStopped'))
        if (action!=='start') announceHistory()
      }
      return done
    } catch {
      if (live()) overtimeError[1]('otSaveFailed')
      return false
    } finally {
      overtimePending.current=false
      if (live()) setOvertimeBusy(false)
    }
  })

  return { refreshOvertime, mutateOvertime, overtimeBusy, receipt }
}
