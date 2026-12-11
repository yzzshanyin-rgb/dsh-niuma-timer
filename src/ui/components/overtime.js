import { overtimeLimit, recordDuration } from '../../core/overtime-history.js'
import { durTxt } from '../format.js'
import { historyZone, wallTime, zonedInput } from '../history-time.js'

export function createOvertimeControls({React,h}) {
  return function OvertimeControls({T,activity,tick,now,canStart,busy,error,mutate}) {
    const [intent,setIntent] = React.useState(null)
    const [inputError,setInputError] = React.useState(false)
    const focus=React.useRef(null)
    const needs=activity?.state==='needsConfirmation'
    React.useLayoutEffect(() => { if (intent) focus.current?.focus() },[Boolean(intent)])
    React.useEffect(() => { if (!activity || (intent && activity.id!==intent.id)) setIntent(null) },[activity?.id])
    if (!activity && !canStart && !error) return null

    async function stop() {
      const end=needs ? wallTime(intent.end,activity.zoneId,intent.initialEnd) : intent.initialEnd
      if (recordDuration(activity.startedAtMs,end,now()) === null) { setInputError(true);return }
      const long=end-activity.startedAtMs>overtimeLimit
      if (long && !window.confirm(T('hisConfirmLong'))) return
      if (await mutate('stop',{ endAtMs:end,allowLong:long })) setIntent(null)
    }
    function ask() {
      const end=Math.max(now(),activity.startedAtMs)
      setInputError(false)
      setIntent({ id:activity.id,initialEnd:end,end:zonedInput(end,activity.zoneId) })
    }

    return h('div',{className:'nt-actions nt-his-activity'},
      activity ? h('p',{className:'nt-note'},needs ? T('hisNeedsConfirmation') :
        T('hisElapsed',{ value:durTxt(Math.max(0,(tick-activity.startedAtMs)/1000),T) })) : null,
      error ? h('p',{className:'nt-err',role:'alert'},T(error)) : null,
      activity ? h('button',{type:'button',className:'nt-btn',disabled:busy,onClick:ask},T(needs ? 'hisCheckStop' : 'otStop')) :
        canStart ? h('button',{type:'button',className:'nt-btn',disabled:busy,onClick:()=>mutate('start',{})},T('otStart')) : null,
      needs ? h('button',{type:'button',className:'nt-btn',disabled:busy,onClick:()=>{
        if (window.confirm(T('hisConfirmDiscard'))) mutate('discard',{})
      }},T('hisDiscard')) : null,
      activity && intent ? h('div',{className:'nt-pv nt-his-fields',role:'group','aria-label':T('hisConfirmEnd')},
        h('p',null,T('hisStartTime'),' ',zonedInput(activity.startedAtMs,activity.zoneId).replace('T',' '),' · ',historyZone(activity.zoneId)),
        needs ? h('label',null,T('hisEndTime'),' ',h('input',{ref:focus,type:'datetime-local',step:1,value:intent.end,
          onChange:e=>{setInputError(false);setIntent({...intent,end:e.target.value})}})) :
          h('p',null,T('hisEndTime'),' ',intent.end.replace('T',' '),' · ',durTxt((intent.initialEnd-activity.startedAtMs)/1000,T)),
        inputError ? h('p',{className:'nt-err',role:'alert'},T('hisInvalidTimes')) : null,
        h('button',{ref:needs ? undefined:focus,type:'button',className:'nt-btn primary',disabled:busy,onClick:stop},T('hisConfirmEnd')),
        h('button',{type:'button',className:'nt-btn',onClick:()=>setIntent(null)},T('calendarAbort'))) : null)
  }
}
