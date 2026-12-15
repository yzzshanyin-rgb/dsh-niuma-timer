import { scheduleDraft } from '../../core/schedule-draft.js'
import { mergeConfigPatch } from '../../services/roster-config-store.js'
import { draftOf } from '../../core/config.js'

export function useScheduleDraft(React,snapshot,today) {
  const cfg = snapshot.cfg
  const draftBase = React.useRef(snapshot)
  // 草稿放在这里而不是 Settings 里面：切分区、关面板都不会丢，
  // 「继续编辑」才能真的回到原处；「放弃修改」只要重设草稿即可。
  var draftState = React.useState(function () { return draftOf(cfg) })
  var draft = draftState[0]
  const [maskResetKey,resetMask] = React.useReducer(key => key + 1, 0)
  var draftRef = React.useRef(draft)
  const setDraft = React.useCallback(function (update) {
    var next = typeof update === 'function' ? update(draftRef.current) : update
    draftRef.current = next
    draftState[1](next)
  }, [draftState[1]])
  var errState = React.useState('')
  var errMsg = errState[0]
  var setErr = errState[1]
  var savedState = React.useState(false)
  var savedFlag = savedState[0]
  var setSavedFlag = savedState[1]
  const [review,setReview] = React.useState(null)
  const request = React.useRef(0)
  React.useEffect(()=>()=>{ request.current++ },[])
  const model = React.useMemo(()=>{
    const base=draftBase.current
    const diff=scheduleDraft(base,draft,today)
    const projected=diff.error && diff.error.issue!=='errSalary' ? {issue:diff.error.issue,error:diff.error} : mergeConfigPatch(base.cfg,diff.patch,today)
    return { ...diff,projected,base:base.cfg }
  },[draft,snapshot,today])
  return { model,review,setReview,request,draftBase, draft, setDraft, draftRef, maskResetKey, resetMask, errMsg, setErr, savedFlag, setSavedFlag }
}
