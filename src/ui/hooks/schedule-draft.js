import { draftOf } from '../../core/config.js'

export function useScheduleDraft(React,snapshot) {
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
  return { draftBase, draft, setDraft, draftRef, maskResetKey, resetMask, errMsg, setErr, savedFlag, setSavedFlag }
}
