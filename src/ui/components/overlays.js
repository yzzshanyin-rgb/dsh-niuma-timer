import { draftOf, draftErrorField, ERR_KEY, sameDraft, validSalary } from '../../core/config.js'
import { timelineOf } from '../../core/schedule.js'
import { keepDialogFocus, measure, observeLayout, watchAnchor } from '../layout.js'

export function createOverlays({ React, h, ReactDOM }, layoutDiagnostics, Preview, ScheduleFields) {
  // ---------- 轻提示 ----------
  // 成功与即时变更的统一反馈：2.4 秒自动消失，不阻塞、不抢焦点、同文案不堆叠。
  // portal 到 body，所以胶囊被隐藏时也看得见（「胶囊已隐藏」必须说给用户听）。
  function useOverlayHeight(text, onMeasure) {
    var report = layoutDiagnostics()
    var ref = React.useRef(null)
    React.useLayoutEffect(function () {
      var el = ref.current
      function remeasure() { onMeasure(el.offsetHeight) }
      remeasure()
      var observer = observeLayout([el], remeasure, report)
      return function () { observer?.disconnect() }
    }, [text, onMeasure, report])
    return ref
  }

  function Toast(props) {
    var ref = useOverlayHeight(props.text, props.onMeasure)
    var node = h('div', {
      ref: ref,
      className: 'nt-toast' + (props.kind === 'err' ? ' err' : ''),
      'data-nt': props.nt,
      style: {
        '--nt-overlay-bottom': props.bottom + 'px',
        '--nt-toast-extra': props.extraBottom + 'px'
      },
      role: props.kind === 'err' ? 'alert' : 'status',
      'aria-live': props.kind === 'err' ? 'assertive' : 'polite',
      'aria-atomic': 'true'
    },
      h('span', { className: 'nt-toast-dot' }),
      h('span', { className: 'nt-toast-text' }, props.text)
    )
    if (ReactDOM) { return ReactDOM.createPortal(node, document.body) }
    return node
  }

  // ---------- 提醒条 ----------
  // 内嵌提示是主路径：不申请任何权限，也不会因为权限被拒而消失。
  // 若浏览器**已经**授予通知权限，则额外发一条系统通知（本插件从不主动申请）。
  function Reminder(props) {
    var ref = useOverlayHeight(props.text, props.onMeasure)
    var node = h('div', {
      ref: ref, className: 'nt-reminder', 'data-nt': props.nt, role: 'status', 'aria-live': 'polite',
      style: { '--nt-overlay-bottom': props.bottom + 'px' }
    },
      h('span', { className: 'nt-reminder-dot' }),
      h('span', { className: 'nt-reminder-text' }, props.text),
      h('button', {
        className: 'nt-reminder-x',
        type: 'button',
        title: props.T('close'),
        'aria-label': props.T('close'),
        onClick: props.onClose
      }, '×')
    )
    if (ReactDOM) { return ReactDOM.createPortal(node, document.body) }
    return node
  }
  // ---------- 未保存修改确认 ----------
  function LeaveConfirm(props) {
    var T = props.T
    var stayRef = React.useRef(null)
    var maskRef = React.useRef(null)
    React.useLayoutEffect(function () {
      const trigger=document.activeElement
      stayRef.current.focus()
      return ()=>{ if (trigger?.isConnected) trigger.focus({preventScroll:true}) }
    }, [])
    // Esc 用文档级监听：弹层是 portal 到 body 的，事件不一定冒泡到 mask 本身
    // （实测焦点在按钮内时 React 的 mask onKeyDown 收不到），而 Esc 必须等于「继续编辑」。
    React.useEffect(function () {
      function onKey(e) {
        if (e.key !== 'Escape') { return }
        e.preventDefault()
        e.stopPropagation()
        if (!props.pending) props.onStay()
      }
      document.addEventListener('keydown', onKey, true)
      return function () { document.removeEventListener('keydown', onKey, true) }
    }, [props.onStay, props.pending])
    var node = h('div', { className: 'nt-mask', 'data-nt': props.nt, role: 'dialog', 'aria-modal': 'true', ref: maskRef,
      'aria-label': T('leaveTitle'), onKeyDown: function (e) {
        if (e.key !== 'Escape') { keepDialogFocus(e) }
      } },
      h('div', { className: 'nt-modal' },
        h('span', { className: 'nt-modal-title' }, T('leaveTitle')),
        h('p', { className: 'nt-modal-lead' }, T('leaveBody')),
        h('div', { className: 'nt-modal-foot' },
          h('button', { className: 'nt-btn', type: 'button', ref: stayRef, disabled:props.pending, onClick: props.onStay }, T('leaveStay')),
          h('button', { className: 'nt-btn', type: 'button', disabled:props.pending, onClick: props.onDiscard }, T('leaveDiscard')),
          props.onSave ? h('button', { className: 'nt-btn primary', type: 'button', disabled:props.pending, onClick: props.onSave }, T('leaveSave')) : null
        )
      )
    )
    return ReactDOM ? ReactDOM.createPortal(node, document.body) : node
  }

  // ---------- 首次使用引导 ----------
  // 完成设置后才启用正式预估；稍后设置会保留未设置状态。
  function Onboard(props) {
    var T = props.T
    var cfg = props.cfg
    var state = React.useState(function () { return props.draftRef.current || draftOf(cfg) })
    var draft = state[0]
    var setDraft = state[1]
    var failedState = React.useState(false)
    var failed = failedState[0]
    var setFailed = failedState[1]
    var schedule = timelineOf(draft, props.now)
    var code = validSalary(draft.salary) ? schedule.scheduleIssue : 'salary'
    var field = draftErrorField(code, schedule)
    var formRef = React.useRef(null)

    React.useLayoutEffect(function () {
      formRef.current.querySelector('input').focus()
    }, [])

    function patch(key, value) {
      props.draftRef.current = { ...draft, [key]:value }
      setDraft(props.draftRef.current)
      setFailed(false)
    }

    async function save(e) {
      e.preventDefault()
      if (code) {
        document.getElementById('nt-setup-' + field).focus()
        return
      }
      setFailed(!await props.onFinish({
        salary: Number(draft.salary), start: draft.start, end: draft.end,
        breakStart: draft.breakStart, breakMin: Number(draft.breakMin)
      }))
    }

    var node = h('div', { className: 'nt-mask', 'data-nt': props.nt, role: 'dialog', 'aria-modal': 'true', 'aria-label': T('obTitle') },
      h('form', { className: 'nt-modal nt-setup', ref: formRef, onSubmit: save, onKeyDown: keepDialogFocus, noValidate: true },
        h('span', { className: 'nt-modal-title' }, T('obTitle')),
        h('p', { className: 'nt-modal-lead' }, T('obLead')),
        h(ScheduleFields, { T: T, draft: draft, hideMoney: cfg.hideMoney, savedSalary:cfg.salary, prefix: 'nt-setup-',
          onChange: patch, errorField: field, errorText: code ? T(ERR_KEY[code]) : '' }),
        h(Preview, { T: T, cfg: cfg, draft: draft, now: props.now, hideMoney: cfg.hideMoney, isSample: sameDraft(draft, draftOf(cfg)) }),
        h('p', { className: 'nt-note' }, T('obCalHint')),
        failed ? h('p', { className: 'nt-err', role: 'alert' }, T('errSave')) : null,
        h('div', { className: 'nt-modal-foot' },
          h('button', { className: 'nt-btn', type: 'button',
            onClick: async function () { setFailed(!await props.onSkip()) } }, T('obLater')),
          h('button', { className: 'nt-btn primary', type: 'submit' }, T('obFinish')))))
    return ReactDOM ? ReactDOM.createPortal(node, document.body) : node
  }
  function FloatingPanel(props) {
    var report = layoutDiagnostics()
    var anchor = props.anchor
    var onClose = props.onClose
    var card = React.useRef(null)
    var pos = React.useState(function () { return measure(anchor) })
    var setPos = pos[1]

    React.useLayoutEffect(function () {
      // Repeated Enter must not close the panel or change privacy.
      var first = card.current.querySelector('.nt-foot-actions button:enabled') ||
        card.current.querySelector('summary, button:enabled, input:enabled')
      var start = first || card.current
      start.focus({ preventScroll: true })
      return function () { if (anchor && anchor.isConnected) { anchor.focus({ preventScroll: true }) } }
    }, [anchor])

    React.useLayoutEffect(function () {
      function remeasure() {
        var next = measure(anchor)
        setPos(function (previous) {
          return Object.keys(next).every(function (key) { return previous[key] === next[key] }) ? previous : next
        })
      }
      return watchAnchor(anchor, remeasure, report)
    }, [anchor, props.place, report])

    React.useEffect(function () {
      if (props.modalOpen) { return }
      function onKey(e) { if (e.key === 'Escape' && card.current?.contains(e.target)) { onClose() } }
      function onDown(e) {
        var node = card.current
        if (node && e.target instanceof Node && node.contains(e.target)) { return }
        if (anchor && e.target instanceof Node && anchor.contains(e.target)) { return }
        if (e.target instanceof Element && e.target.closest('.nt-reminder')) { return }
        onClose()
      }
      document.addEventListener('keydown', onKey)
      document.addEventListener('mousedown', onDown, true)
      return function () {
        document.removeEventListener('keydown', onKey)
        document.removeEventListener('mousedown', onDown, true)
      }
    }, [anchor, onClose, props.modalOpen])

    var style = {
      '--nt-left': pos[0].left,
      '--nt-width': pos[0].width,
      '--nt-top': pos[0].top,
      '--nt-max-h': pos[0]['max-h'],
      '--nt-pointer': pos[0].pointer
    }

    var layer = h('div', { className: 'nt-layer', 'data-nt': props.nt },
      h('div', {
        className: 'nt-panel',
        'data-nt': props.nt,
        ref: card,
        style: style,
        role: 'dialog',
        tabIndex: -1,
        'aria-modal': 'true',
        'aria-label': props.label,
        onKeyDown: keepDialogFocus
      }, props.children, h('div', { className: 'nt-pointer' }))
    )

    if (ReactDOM) { return ReactDOM.createPortal(layer, document.body) }
    return layer
  }

  return { Toast, Reminder, LeaveConfirm, Onboard, FloatingPanel }
}
