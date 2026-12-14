import { OVERTIME_SIGNAL } from '../../services/overtime-service.js'

export function useOvertime({ React, services, useLatestCallback, overtimeState, overtimePending, overtimeError,
    mounted, mountVersion, access, channel, overtime, overtimeRecord, setTick, showToast, T, announceHistory }) {
  const { clock, overtime:{ changeOvertime } } = services
  const overtimeIntent = React.useRef(null)
  const [overtimeBusy,setOvertimeBusy] = React.useState(false)
  function acceptOvertime(result) {
    if (!result.record) return
    overtimeState[1](previous => !previous || result.record.revision > previous.revision ? result.record : previous)
    if (result.status !== 'saved') return
    try { channel.current?.postMessage(OVERTIME_SIGNAL) } catch {}
    try { localStorage.setItem(OVERTIME_SIGNAL, String(result.record.revision)) } catch {}
  }

  async function refreshOvertime(drift = false) {
    if (!mounted.current || overtimePending.current || !access.business) return
    const version = mountVersion.current
    try {
      const result = await changeOvertime('recover',undefined,undefined,{ clockDrift:drift })
      if (mounted.current && version===mountVersion.current) acceptOvertime(result)
    } catch {
      if (mounted.current && version===mountVersion.current) overtimeError[1]('otSaveFailed')
    }
  }

  const mutateOvertime = useLatestCallback(async function (action, options) {
    if (overtimePending.current) return false
    const version = mountVersion.current
    const live=()=>mounted.current && version===mountVersion.current
    const id = overtime?.id
    const prior = overtimeIntent.current
    const operationId = prior && prior.action===action && prior.id===id ? prior.operationId : services.overtime.operationId()
    if (!operationId) { overtimeError[1]('otSaveFailed'); return false }
    overtimeIntent.current={ action,id,operationId }
    overtimePending.current=true
    setOvertimeBusy(true)
    try {
      const known = overtimeRecord?.revision ? overtimeRecord : (await changeOvertime('recover')).record
      const result = await changeOvertime(action,known.revision,undefined,{ ...options,id,operationId })
      if (!live()) return false
      acceptOvertime(result)
      setTick(clock.now())
      const done = result.status==='saved' && (action==='start' ? Boolean(result.record.entry) : !result.record.entry) ||
        result.status==='unchanged'
      overtimeError[1](done ? '' : result.status==='conflict' ? 'otConflict' :
        result.status==='invalid' ? 'hisInvalidTimes' : 'otSaveFailed')
      if (done) {
        overtimeIntent.current=null
        if (result.status==='saved') showToast(T(action==='start' ? 'otStarted' : 'otStopped'))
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

  return { refreshOvertime, mutateOvertime, overtimeBusy }
}
