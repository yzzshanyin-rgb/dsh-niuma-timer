import { timelineOf } from './schedule.js'
import { draftOf, validSalary, ERR_KEY, draftErrorField } from './config.js'
import { normalizeIntervals, normalizeOverride, normalizeRoster, rosterFromLegacy } from './roster-config.js'

const same = (a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null)
const rules = schedule => schedule && { ...schedule,dateOverrides:{} }

export function scheduleDraft(base,draft,now=new Date()) {
  const {cfg}=base
  const original = draftOf(cfg)
  const changed = Object.keys(original).some(key=>!same(original[key],draft[key]))
  const dates=draft.dates || {}
  const patch={}
  const invalid=error=>({dirty:changed || Object.keys(dates).length>0,error,patch})
  if (!draft.schedule || draft.schedule.simple) {
    const timeline=timelineOf(draft,now)
    const issue=timeline.scheduleIssue
    if (issue) return invalid({issue:ERR_KEY[issue],field:draftErrorField(issue,timeline)})
  }
  const selected=draft.schedule || rosterFromLegacy(draft)
  const simple=selected?.simple ? {start:draft.start,end:draft.end,breakStart:draft.breakStart,breakMin:draft.breakMin} : null
  const result=normalizeRoster({...selected,simple,dateOverrides:{}})
  if (result.issue) return invalid({issue:result.issue,field:result.field})
  if (!same(result.schedule,rules(cfg.schedule))) patch.schedule=result.schedule
  for(const [date,value] of Object.entries(dates)) {
    const next=normalizeOverride(value)
    if (value!==null && !next) {
      const intervals=value.intervals||[]
      const row=intervals.findIndex((_,i)=>!normalizeIntervals(intervals.slice(0,i+1)))+1
      const overlap=row>1 && normalizeIntervals([intervals[row-1]])
      return invalid({date,row:row||1,issue:overlap?'dateOverlap':'dateInvalid'})
    }
    if (!same(next,cfg.schedule?.dateOverrides[date])) (patch.overrides??={})[date]=next
  }
  if (!validSalary(draft.salary)) return invalid({issue:'errSalary',field:'salary'})
  if (Number(draft.salary)!==cfg.salary) patch.salary=Number(draft.salary)
  if (cfg.onboard!=='done') patch.onboard='done'
  return {patch,dirty:Object.keys(patch).length>0}
}
