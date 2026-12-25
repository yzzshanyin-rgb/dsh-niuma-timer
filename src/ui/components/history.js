import { summarizeMonth } from '../../core/history.js'
import { validDateKey } from '../../core/date.js'
import { overtimeLimit, recordDuration } from '../../core/overtime-history.js'
import { currency, durTxt } from '../format.js'
import { buildHistoryCsv } from '../history-export.js'
import { historyZone, wallTime, zonedInput } from '../history-time.js'

function shiftMonth(month, delta) {
  const [y,m] = month.split('-').map(Number)
  const date = new Date(0)
  date.setUTCFullYear(y,m-1+delta,1)
  return date.toISOString().slice(0,7)
}

export function createHistoryPanel({React,h}, history, overtime) {
  const memo = typeof React.memo === 'function' ? React.memo : component => component

  function Record({T, row, generation, onChange, drafts, now}) {
    const [draft,updateDraft] = React.useState(()=>drafts.get(row.id) || null)
    function setDraft(value) {
      if (value) drafts.set(row.id,value)
      else drafts.delete(row.id)
      updateDraft(value)
    }
    const [error,setError] = React.useState('')
    const [pending,setPending] = React.useState(false)
    const currentStart = zonedInput(row.startedAtMs,row.zoneId)
    const currentEnd = zonedInput(row.endedAtMs,row.zoneId)
    const draftButton = React.useRef(null)
    React.useLayoutEffect(() => { if (draft) draftButton.current?.focus() }, [Boolean(draft)])
    async function submit(action) {
      if (pending) return
      const intent = action === 'update' ? draft : { revision:row.revision, generation }
      const input = { id:row.id, expectedRevision:intent.revision, generation:intent.generation }
      if (action === 'delete' && !window.confirm(T('hisConfirmDeleteOvertime'))) return
      if (action === 'update') {
        input.startedAtMs = wallTime(draft.start,row.zoneId,draft.originalStart)
        input.endedAtMs = wallTime(draft.end,row.zoneId,draft.originalEnd)
        if (recordDuration(input.startedAtMs,input.endedAtMs,now()) === null) { setError('hisInvalidTimes'); return }
        if (input.endedAtMs-input.startedAtMs > overtimeLimit) {
          if (!window.confirm(T('hisConfirmLong'))) return
          input.allowLong = true
        }
      }
      setPending(true)
      try {
        const response = await (action === 'update' ? overtime.updateRecord(input) : overtime.deleteRecord(input))
        if (response.status === 'saved') {
          setDraft(null)
          setError('')
          onChange()
        } else {
          setError(response.status === 'conflict' ? 'hisConflict' : 'hisInvalidTimes')
          if (response.status === 'conflict') onChange()
        }
      } catch { setError('hisStorage') }
      finally { setPending(false) }
    }
    return h('li', { className:'nt-his-record' },
      h('p', null, currentStart.replace('T',' ') + ' – ' + currentEnd.replace('T',' '), ' · ', historyZone(row.zoneId),
        ' · ', durTxt(row.durationSeconds,T)),
      draft ? h('div',{className:'nt-his-fields'},
        h('label',null,T('hisStartTime'),' ',h('input',{ ref:draftButton,type:'datetime-local',step:1,value:draft.start,
          onChange:e=>setDraft({ ...draft,start:e.target.value }) })),
        h('label',null,T('hisEndTime'),' ',h('input',{ type:'datetime-local',step:1,value:draft.end,
          onChange:e=>setDraft({ ...draft,end:e.target.value }) })),
        h('button',{type:'button',className:'nt-btn primary',disabled:pending,onClick:()=>submit('update')},T('save')),
        h('button',{type:'button',className:'nt-btn',onClick:()=>{setDraft(null);setError('')}},T('calendarAbort'))) :
        h('button',{type:'button',className:'nt-btn',onClick:()=>setDraft({
          start:currentStart,end:currentEnd,revision:row.revision,generation,
          originalStart:row.startedAtMs,originalEnd:row.endedAtMs,
        })},T('hisCorrect')),
      h('button',{type:'button',className:'nt-btn',disabled:pending,onClick:()=>submit('delete')},T('hisDeleteOvertime')),
      error ? h('p',{className:'nt-err',role:'alert'},T(error)) : null)
  }

  function MonthSummary({T,data,hideMoney}) {
    const summary=summarizeMonth(data.rows,!hideMoney && data.moneyAllowed)
    return h('div',{className:'nt-pv nt-month-summary'},
      h('strong',null,T('monthArchived',{n:summary.archived,draft:summary.drafts})),
      h('p',null,summary.archived ? T('monthPlanned',{value:durTxt(summary.plannedSeconds,T)}) : T('monthNone'),
        summary.estimatedIncomeMinor===undefined ? null : ' · '+T('monthEstimate',{value:currency(summary.estimatedIncomeMinor/100)})),
      summary.manual ? h('p',null,T('monthManual',{n:summary.manual})) : null,
      h('p',null,summary.overtimeCount ? T('monthOT',{n:summary.overtimeCount,value:durTxt(summary.overtimeSeconds,T)}) : T('monthNoOT')),
      h('p',{className:'nt-note'},T('monthScope')))
  }

  const HistoryPanel = memo(function HistoryPanel({T,today,now,hideMoney,checking,refresh,planKey,notify,onStale,view,configRevision}) {
    const drafts=view.current.drafts??=new Map()
    const [month,setMonth] = React.useState(view.current.month || today.slice(0,7))
    const [monthData,setMonthData] = React.useState(null)
    const [selected,setSelected] = React.useState(view.current.selected || '')
    const [loading,setLoading] = React.useState(false)
    const [failed,setFailed] = React.useState(false)
    const request = React.useRef(0)
    const [detail,setDetail] = React.useState(null)
    const [detailError,setDetailError] = React.useState(false)
    const [detailRetry,retryDetail] = React.useReducer(n=>n+1,0)
    const previousQuery = React.useRef(null)
    const [error,setError] = React.useState('')
    const [pending,setPending] = React.useState(false)
    const [reload,setReload] = React.useState(0)
    const [loadingMore,setLoadingMore] = React.useState(false)
    const pageRequest = React.useRef(null)
    const detailLoad = React.useRef(null)
    const detailId = React.useId()
    const activeDate = React.useRef(null)
    const returnScroll = React.useRef(null)
    const reveal = React.useRef(null)
    // Only a user selection may move this scroller. A late read, refresh or
    // month switch must never scroll the host or take focus from a new target.
    React.useLayoutEffect(()=>{
      const target=reveal.current
      if (!target || target.date!==selected) return
      if (!target.button?.isConnected) { reveal.current=null; return }
      const button=target.button
      const body=button.closest('.nt-body')
      if (!body) { reveal.current=null; return }
      if (!selected) {
        if (target.scroll!==null) body.scrollTop=target.scroll
        button.focus({preventScroll:true})
      }
      const box=body.getBoundingClientRect()
      const rect=button.getBoundingClientRect()
      if (!selected || (document.activeElement===button &&
          (target.position===undefined || Math.abs(body.scrollTop-target.position)<1))) {
        if (selected || rect.top<box.top || rect.bottom>box.bottom) body.scrollTop+=rect.top-box.top-4
        target.position=body.scrollTop
      }
      if (!selected || detail || detailError) reveal.current=null
    },[selected,detail,detailError])
    const safeMoney = (value,state) => !state ? '—' : hideMoney || checking ? T('hisHidden') :
      Number.isSafeInteger(value) ? currency(value/100) : '—'
    const update = notify

    React.useLayoutEffect(()=>{
      const id=++request.current
      const cancel=new AbortController()
      const live=()=>id===request.current && !cancel.signal.aborted
      const clear=()=>{setMonthData(null);setDetail(null);detailLoad.current=null}
      const fail=()=>{clear();setFailed(true)}
      const previous=previousQuery.current
      previousQuery.current={month,refresh,reload,planKey}
      if (!previous || previous.month!==month || previous.refresh!==refresh ||
          previous.reload!==reload || previous.planKey!==planKey) clear()
      else if (hideMoney) {
        // Keep the row anchors but drop even the cached amounts before paint.
        const redact=row=>{ const {estimatedIncomeMinor,...safe}=row; return safe }
        setMonthData(old=>old?.moneyAllowed ? {...old,moneyAllowed:false,rows:old.rows.map(redact)} : old)
        setDetail(old=>old?.daily ? {...old,moneyAllowed:false,daily:redact(old.daily)} : old)
      }
      setFailed(false)
      setLoading(false)
      const delay=setTimeout(()=>{if(live()) setLoading(true)},120)
      history.listMonth(month,cancel.signal).then(data=>{
        if (!live()) return
        if (data.status==='saved' && data.configRevision>configRevision) { clear(); onStale(); return }
        if (data.status!=='saved' || data.month!==month || data.configRevision!==configRevision ||
            data.moneyAllowed===hideMoney) { fail();return }
        setMonthData(data)
      },()=>{ if (live()) fail() }).finally(()=>{
        clearTimeout(delay)
        if (live()) setLoading(false)
      })
      return ()=>{ cancel.abort(); clearTimeout(delay) }
    },[month,refresh,reload,planKey,hideMoney,configRevision])
    React.useEffect(() => {
      if (!selected || !monthData || monthData.configRevision!==configRevision) return
      setDetailError(false)
      let live = true
      const token = { ready:false }
      detailLoad.current = token
      pageRequest.current=null
      setLoadingMore(false)
      history.getDay(selected).then(data => {
        if (live && detailLoad.current === token) {
          if (data.status==='saved' && data.configRevision>configRevision) { setDetail(null); setMonthData(null); onStale(); return }
          if (data.status !== 'saved' || data.generation!==monthData.generation || data.configRevision!==configRevision || data.moneyAllowed===hideMoney) { setDetail(null); setDetailError(true); return }
          token.ready=true
          setDetail(data)
        }
      },() => { if (live && detailLoad.current === token) { setDetail(null); setDetailError(true) } })
      return () => {
        live=false
        if (detailLoad.current === token) detailLoad.current=null
      }
    },[selected,refresh,reload,detailRetry,hideMoney,monthData,configRevision])

    function jumpMonth(value) {
      if (!validDateKey(value+'-01') || value===month) return
      request.current++
      reveal.current=null
      view.current={month:value,drafts}
      setMonth(value)
      setSelected('')
      detailLoad.current=null
      setDetail(null)
      setMonthData(null)
    }
    function changeMonth(delta) {
      jumpMonth(shiftMonth(month,delta))
    }
    function select(date,button) {
      if (date===selected) {
        date=''
        button=activeDate.current || button
      } else if (button) {
        button.focus({preventScroll:true})
        returnScroll.current=button.closest('.nt-body')?.scrollTop ?? null
      }
      reveal.current=button ? {date,button,scroll:returnScroll.current} : null
      setDetailError(false)
      detailLoad.current=null
      view.current={month,selected:date,drafts}
      setSelected(date)
      setDetail(null)
    }
    async function more() {
      const load = detailLoad.current
      if (!load?.ready || !detail?.next || pageRequest.current === load) return
      pageRequest.current=load
      setLoadingMore(true)
      try {
        const result=await history.getDay(selected,detail.next)
        if (result.status==='saved' && result.configRevision>configRevision && detailLoad.current===load) { onStale(); return }
        if (result.status !== 'saved' || result.configRevision!==configRevision || result.moneyAllowed===hideMoney) { if (detailLoad.current===load) setError('hisStorage'); return }
        if (detailLoad.current === load && result.generation === detail.generation) {
          setDetail(current => {
            if (!current || current.generation !== result.generation || current.next !== detail.next) return current
            const rows = new Map(current.overtime.map(row => [row.id,row]))
            for (const row of result.overtime) rows.set(row.id,row)
            return { ...result,overtime:[...rows.values()] }
          })
        }
      } catch {
        if (detailLoad.current === load) setError('hisStorage')
      } finally {
        if (pageRequest.current === load) {
          pageRequest.current=null
          setLoadingMore(false)
        }
      }
    }
    async function write(action) {
      if (pending || !monthData) return
      if (action === 'clear' && !window.confirm(T('hisConfirmClear'))) return
      if (action === 'day' && !window.confirm(T('hisConfirmDeleteDay',{ date:selected }))) return
      setPending(true)
      setError('')
      try {
        const result=action==='clear' ? await history.clear(monthData.generation) : action==='day'
          ? await history.deleteDay(selected,detail.daily.revision,detail.generation)
          : await history.setEnabled(!monthData.enabled,monthData.configRevision,monthData.generation)
        if (result.status==='saved') { if (action==='clear') drafts.clear(); await update() }
        else {
          setError(result.status==='conflict' ? 'hisConflict' : 'hisStorage')
          if (result.status==='conflict') await update()
        }
      } catch { setError('hisStorage') }
      finally { setPending(false) }
    }
    const currentMonth = today.slice(0,7)
    const hasRows = Boolean(monthData && monthData.rows.some(row=>row.state||row.overtimeCount))
    const canExport = Boolean(monthData && monthData.configRevision===configRevision && !pending && !loading && hasRows)
    function exportCsv() {
      if (!canExport) return
      const csv = buildHistoryCsv(monthData, { hideMoney, checking, T })
      const url = URL.createObjectURL(new Blob([csv], { type:'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      try {
        link.href = url
        link.download = 'niuma-history-' + month + '.csv'
        document.body.appendChild(link)
        link.click()
      } finally {
        link.remove()
        setTimeout(() => URL.revokeObjectURL(url), 0)
      }
    }
    const visual = (kind,value,state) => !state ? '—' : kind==='rest' ? T('calRest') : h('span',null,T('calWork'),' ',durTxt(value,T))
    const status = row => row.state==='draft' ? 'rowDraft' : row.state==='finalized' ?
      row.finalizationReason==='manualKeep'?'rowManual':'rowArchived' : row.date>today?'rowFuture':'hisMissing'
    const daily=detail?.daily
    const day = selected && h('div',{id:detailId,className:'nt-pv nt-his-day'},
        h('div',{className:'nt-day-head'},
          h('h3',null,selected),
          h('button',{className:'nt-cal-btn nt-day-collapse',type:'button',onClick:()=>select(selected)},T('dayCollapse'))),
        detailError ? h(React.Fragment,null,
          h('p',{className:'nt-err',role:'alert'},T('hisStorage')),
          h('button',{type:'button',className:'nt-btn',onClick:retryDetail},T('retry'))) :
        !detail ? h('p',{role:'status'},T('monthLoading')) : h(React.Fragment,null,
        h('p',null,daily ? T(daily.state==='draft' ? 'hisDraft' : 'hisFinalized') : T(detail.overtime.length ? 'hisConfirmed' : 'hisMissing')),
        daily?.finalizationReason==='manualKeep' ? h('strong',null,T('rowManual')) : null,
        daily ? h('p',null,visual(daily.dayType,daily.plannedSeconds,daily.state),' · ',safeMoney(daily.estimatedIncomeMinor,daily.state),
          ' · ',historyZone(daily.zoneId)) : null,
        daily?.intervals?.length ? h('ul',null,daily.intervals.map(interval=>h('li',{key:interval.startAtMs},
          zonedInput(interval.startAtMs,daily.zoneId).replace('T',' ')+' – '+zonedInput(interval.endAtMs,daily.zoneId).replace('T',' ')))) : null,
        daily ? h('button',{className:'nt-btn',type:'button',disabled:pending,onClick:()=>write('day')},T('hisDeleteDay')) : null,
        h('ul',null,detail.overtime.map(row=>h(Record,{T,row,drafts,now,generation:detail.generation,onChange:update,key:row.id}))),
        detail.next ? h('button',{className:'nt-btn',type:'button',disabled:loadingMore,onClick:more},T('hisMore')) : null))
    return h('section',{className:'nt-his',tabIndex:-1,'aria-label':T('hisTitle')},
      h('div',{className:'nt-history-controls'},
        h('button',{className:'nt-btn',type:'button',disabled:!monthData||monthData.configRevision!==configRevision||pending,role:'switch',
          'aria-checked':monthData?.enabled===true,onClick:()=>write('toggle')},T('hisCollect')),
        h('div',{className:'nt-cal-bar'},
          h('button',{className:'nt-cal-btn',type:'button','aria-label':T('calendarPrev'),onClick:()=>changeMonth(-1)},'‹'),
          h('strong',{'aria-live':'polite'},month),
          h('button',{className:'nt-cal-btn',type:'button','aria-label':T('calendarNext'),onClick:()=>changeMonth(1)},'›'),
          month !== currentMonth
            ? h('button',{className:'nt-cal-btn nt-his-current',type:'button',onClick:()=>jumpMonth(currentMonth)},T('calendarCurrent'))
            : null)),
      monthData ? h('p',{className:'nt-note','aria-live':'polite'},T(monthData.enabled ? 'hisEnabled' : 'hisDisabled')) : null,
      h('p',{className:'nt-note'},T('hisPrivacy')),
      error ? h('div',null,h('p',{className:'nt-err',role:'alert'},T(error)),
        h('button',{className:'nt-cal-btn',type:'button',onClick:()=>{setError('');setReload(n=>n+1)}},T('cfgRetry'))) : null,
      failed ? h('div',{role:'alert'},T('monthFailed'),' ',
        h('button',{type:'button',className:'nt-btn',onClick:()=>setReload(n=>n+1)},T('retry'))) :
        loading && !monthData ? h('p',{role:'status'},T('monthLoading')) : null,
      monthData ? h(MonthSummary,{ T,data:monthData,hideMoney:hideMoney || checking }) : null,
      monthData && !hasRows ? h('p',{className:'nt-note'},T('hisEmpty')) : null,
      monthData ? h('table',{className:'nt-his-table'},
        h('thead',null,h('tr',null,...['hisDate','hisPlanned','hisEstimate','hisConfirmed'].map(key=>h('th',{scope:'col',key},T(key))))),
        h('tbody',null,monthData.rows.map(row=>h(React.Fragment,{key:row.date},
          h('tr',null,
          h('td',null,h('button',{className:'nt-cal-btn',type:'button','aria-expanded':row.date===selected,
            ref:row.date===selected ? activeDate : null,
            'aria-controls':row.date===selected ? detailId : undefined,
            'aria-label':row.date,onClick:e=>select(row.date,e.currentTarget)},row.date.slice(5)),h('div',null,T(status(row)))),
          h('td',null,visual(row.dayType,row.plannedSeconds,row.state)),
          h('td',null,safeMoney(row.estimatedIncomeMinor,row.state)),
          h('td',null,row.overtimeCount ? durTxt(row.overtimeSeconds,T) : '—')),
          row.date===selected ? h('tr',null,h('td',{colSpan:4},day)) : null)))) : null,
      h('div',{className:'nt-his-actions'},
        h('button',{className:'nt-btn nt-his-export',type:'button',disabled:!canExport,onClick:exportCsv},T('hisExportCsv')),
        h('button',{className:'nt-btn',type:'button',disabled:!monthData||monthData.configRevision!==configRevision||pending,onClick:()=>write('clear')},T('hisClear'))))
  })
  return HistoryPanel
}
