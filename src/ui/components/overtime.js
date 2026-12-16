import { overtimeLimit, recordDuration } from '../../core/overtime-history.js'
import { durTxt } from '../format.js'
import { historyZone, wallTime, zonedInput } from '../history-time.js'

export function createOvertimeControls({React,h}) {
  return function OvertimeControls({T,activity,receipt,stopDraft,tick,now,canStart,busy,error,mutate}) {
    const [intent,updateIntent] = React.useState(()=>stopDraft.current?.id===activity?.id ? stopDraft.current : null)
    function setIntent(value) { stopDraft.current=value; updateIntent(value) }
    const [inputError,setInputError] = React.useState(false)
    const focus=React.useRef(null)
    const needs=activity?.state==='needsConfirmation'
    React.useLayoutEffect(() => { if (intent) focus.current?.focus() },[Boolean(intent)])
    React.useEffect(() => { if (!activity || (intent && activity.id!==intent.id)) setIntent(null) },[activity?.id])
    const stale=intent && receipt && (intent.receipt.generation!==receipt.generation || intent.receipt.revision!==receipt.revision)
    React.useEffect(()=>{ if (stale) focus.current?.focus() },[stale])
    if (!activity && !canStart && !error) return null

    async function stop() {
      const end=needs ? wallTime(intent.end,activity.zoneId,intent.initialEnd) : intent.initialEnd
      if (recordDuration(activity.startedAtMs,end,now()) === null) { setInputError(true);return }
      const long=end-activity.startedAtMs>overtimeLimit
      if (long && !window.confirm(T('hisConfirmLong'))) return
      if (await mutate('stop',{ ...intent.receipt,endAtMs:end,allowLong:long })) setIntent(null)
    }
    function ask() {
      const end=Math.max(now(),activity.startedAtMs)
      setInputError(false)
      setIntent({ receipt,id:activity.id,initialEnd:end,end:zonedInput(end,activity.zoneId) })
    }

    return h('div',{className:'nt-actions nt-his-activity'},
      activity ? h('p',{className:'nt-note'},activity.serviceDate,' · ',zonedInput(activity.startedAtMs,activity.zoneId).replace('T',' '),' · ',historyZone(activity.zoneId)) : null,
      activity ? h('p',{className:'nt-note'},needs ? T('hisNeedsConfirmation') :
        T('hisElapsed',{ value:durTxt(Math.max(0,(tick-activity.startedAtMs)/1000),T) })) : null,
      activity && !intent && receipt?.id===activity.id ? h('p',{className:'nt-note'},
        receipt.expectedOutcome==='recorded' ? T('otRecord',{date:activity.serviceDate}) : T('otNoHistory')) : null,
      error ? h('p',{className:'nt-err',role:'alert'},T(error)) : null,
      activity ? h('button',{type:'button',className:'nt-btn',disabled:busy || receipt?.id!==activity.id || !needs && tick-activity.startedAtMs<1000,onClick:ask},T(needs ? 'hisCheckStop' : 'otStop')) :
        canStart ? h('button',{type:'button',className:'nt-btn',disabled:busy,onClick:()=>mutate('start',{})},T('otStart')) : null,
      needs ? h('button',{type:'button',className:'nt-btn',disabled:busy,onClick:()=>{
        if (window.confirm(T('hisConfirmDiscard'))) mutate('discard',{})
      }},T('hisDiscard')) : null,
      activity && intent ? h('div',{className:'nt-pv nt-his-fields',role:'group','aria-label':T('hisConfirmEnd')},
        stale ? h('p',{className:'nt-err',role:'alert'},T('otChanged')) :
        h('p',null,intent.receipt.expectedOutcome==='recorded' ? T('otRecord',{date:activity.serviceDate}) : T('otOnly')+' · '+T('otNoHistory')),
        h('p',null,T('hisStartTime'),' ',zonedInput(activity.startedAtMs,activity.zoneId).replace('T',' '),' · ',historyZone(activity.zoneId)),
        needs ? h('label',null,T('hisEndTime'),' ',h('input',{ref:focus,type:'datetime-local',step:1,value:intent.end,
          onChange:e=>{setInputError(false);setIntent({...intent,end:e.target.value})}})) :
          h('p',null,T('hisEndTime'),' ',intent.end.replace('T',' '),' · ',durTxt((intent.initialEnd-activity.startedAtMs)/1000,T)),
        inputError ? h('p',{className:'nt-err',role:'alert'},T('hisInvalidTimes')) : null,
        h('button',{ref:needs ? undefined:focus,type:'button',className:'nt-btn primary',disabled:busy,onClick:stale?ask:stop},T(stale?'hisCheckStop':'hisConfirmEnd')),
        h('button',{type:'button',className:'nt-btn',onClick:()=>setIntent(null)},T('calendarAbort'))) : null)
  }
}
