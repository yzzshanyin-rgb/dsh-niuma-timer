import { durTxt } from '../format.js'
import { zonedInput } from '../history-time.js'

export function createImpactReview({React,h}) {
  return function ImpactReview({T,impact,pending,onSave,onCancel}) {
    const [choices,setChoices]=React.useState({})
    const ref=React.useRef(null)
    React.useLayoutEffect(()=>{ ref.current?.focus() },[impact.items])
    const time=ms=>zonedInput(ms,impact.zoneId).slice(5,16).replace('T',' ')
    const items=impact.items.filter(item=>item.allowedChoices.length)
    const ready=items.every(item=>item.allowedChoices.includes(choices[item.date]))
    return h('section',{className:'nt-pv nt-impact',ref,tabIndex:-1,'aria-label':T('impactReview')},
      h('strong',null,T('impactReview')),
      items.map(item=>h('fieldset',{key:item.date},
        h('legend',null,item.date,' · ',durTxt(item.oldSeconds,T),' → ',durTxt(item.newSeconds,T)),
        h('p',null,item.impactKind==='unavailable' ? T('impactUnavailable') : T(item.impactKind==='late'?'impactLate':item.impactKind==='zoneChanged'?'impactZone':'impactEnded',
          {first:time(item.createdAtMs),end:time(item.newEnd)})),
        h('p',null,T('impactKeep',{end:time(item.oldEnd),duration:durTxt(item.oldSeconds,T)})),
        ...['replanned','manualKeep'].map(key=>h('label',{key,style:{display:'block'}},
          h('input',{type:'radio',name:'decision-'+item.date,checked:choices[item.date]===key,
            disabled:pending || !item.allowedChoices.includes(key),onChange:()=>setChoices({...choices,[item.date]:key})}),T(key))))),
      h('div',{className:'nt-actions'},
        h('button',{type:'button',className:'nt-btn',disabled:pending,onClick:onCancel},T('calendarAbort')),
        h('button',{type:'button',className:'nt-btn primary',disabled:pending || !ready,onClick:()=>onSave({impact,choices})},T('saveAll'))))
  }
}

export function describeOverride(value,T) {
  if (!value) return T('dayDefault')
  if (value.kind!=='custom') return T((value.kind||value)==='work'?'calWork':'calRest')
  const label=(time,next)=>next?T('scheduleNextTime',{time}):time
  return value.intervals.map(x=>label(x.start,x.startDayOffset)+'–'+label(x.end,x.endDayOffset)).join(' / ')
}
