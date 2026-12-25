import { CHIP_FIELDS, MONEY_FIELDS } from '../../core/config.js'
import { phaseBadge } from '../chip-phase.js'
import { countdownTxt, currency, money, progressText } from '../format.js'
import { guardLayout, layoutContainer, layoutItems, observeLayout } from '../layout.js'

export function splitAmount(text) {
  const point = text.lastIndexOf('.')
  if (point < 0) return null
  const integer = text.slice(0,point)
  return { integer, decimal:text.slice(point), whole:BigInt(integer.slice(1).replace(/,/g,'')) }
}

// Sample even when rounded text did not change. Never animate a hidden or preview row.
function useAmountFeedback(React, row, whole, { tick, run, epoch, cfg }) {
  const last = React.useRef(null)
  React.useLayoutEffect(() => {
    const prev = last.current
    if (run == null || whole == null || document.hidden) {
      last.current = null
      return
    }
    last.current = { tick, whole, run, epoch, cfg }
    if (!prev || prev.epoch !== epoch || prev.cfg !== cfg || prev.run !== run ||
        tick <= prev.tick || tick - prev.tick > 2000 || whole <= prev.whole) return

    const node = row.current?.querySelector('.nt-chip-int')
    if (!node?.animate || !window.matchMedia) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reduced.matches) return
    let animation
    try {
      animation = node.animate([
        { backgroundColor:'var(--nt-hl-bg)' }, { backgroundColor:'transparent' }
      ], { duration:180, easing:'ease-out' })
    } catch { return } // Optional Web Animations support.
    const stop = () => animation.cancel()
    reduced.addEventListener?.('change',stop)
    document.addEventListener('visibilitychange',stop)
    return () => {
      reduced.removeEventListener?.('change',stop)
      document.removeEventListener('visibilitychange',stop)
      stop()
    }
  }, [tick, whole, run, epoch, cfg, row])
}

export function chipFields(cfg, result, statusKey, isSample, T, h, estimateKey = 'chipLabel', { todayText, phaseKind, phaseMinutes } = {}) {
  var items = []
  function add(id, label, className, content, whole) {
    items.push({ id, label, className, content: content || label, whole })
  }
  const activity = ['otActive','otReview'].includes(statusKey)
  if (activity) add('activity',T(statusKey),'nt-chip-badge nt-activity')
  if (!activity && cfg.mode === 'fun') { add('icon', '', '', '🐮') }
  if (isSample) {
    add('setup', T('cfgSetup'))
    add('placeholder', '—', 'nt-chip-progress')
    return { items: items, fixedCount: items.length }
  }
  if (!activity && result.status === 'off') { add('end', T(statusKey), 'nt-chip-badge grey') }
  var fixedCount = items.length

  var enabled = CHIP_FIELDS[cfg.mode].filter(function (id) {
    return cfg.fields[id] && !(cfg.hideMoney && MONEY_FIELDS.indexOf(id) >= 0)
  })
  // Keep settings order independent from the layout priority.
  var priority = ['amount', 'status', 'progress', 'month', 'remain', 'rate']
  priority.forEach(function (id) {
    if (enabled.indexOf(id) < 0) { return }
    if (id === 'amount') {
      const text = todayText ?? currency(result.todayEarn)
      const parts = splitAmount(text)
      const value = parts ? [
        h('span',{key:'integer',className:'nt-chip-int'},parts.integer),
        h('span',{key:'decimal',className:'nt-chip-dec'},parts.decimal)
      ] : text
      add(id, T(estimateKey) + ' ' + text, '',
        [T(estimateKey) + ' ', h('b', { key:'value', className:'nt-chip-value' }, value)], parts?.whole)
    } else if (!activity && id === 'status' && result.status !== 'off') {
      const badge = phaseKind ? phaseBadge(phaseKind,phaseMinutes,T) : null
      const tone = result.status === 'break' ? ' red' : result.status === 'working' ? '' : ' grey'
      add(id, badge?.label ?? T(statusKey), 'nt-chip-badge' + tone, badge?.content)
    } else if (id === 'progress' && progressText(result) !== null) {
      var pct = progressText(result)
      add(id, T('chipToday', { p: pct }), 'nt-chip-progress',
        [h('span', { key: 'track', className: 'nt-chip-track' },
          h('span', { className: 'nt-chip-fill', style: { width: pct + '%' } })), pct + '%'])
    } else if (id === 'month') {
      add(id, T('chipMonth', { v: currency(result.monthEarn) }))
    } else if (id === 'remain' && result.untilEnd > 0) {
      add(id, T('remainBadge', { t: countdownTxt(result.untilEnd, T) }), 'nt-chip-badge red')
    } else if (id === 'rate' && result.status === 'working' && !result.incomeIssue) {
      add(id, T('perSec', { v: money(result.secPay, 4) }))
    }
  })
  if (!activity && items.length === fixedCount && result.status !== 'off') {
    add('entry', T('chipName'))
  }
  return { items: items, fixedCount: fixedCount }
}

export function createChip({ React, h }, layoutDiagnostics) {
  function Chip(props) {
    var report = layoutDiagnostics()
    var items = props.model.items
    var fixedCount = props.model.fixedCount
    var visibleRef = React.useRef(null)
    var measureRef = React.useRef(null)
    var widthState = React.useState(Infinity)
    var count = widthState[0]
    var setCount = widthState[1]
    var keys = items.map(function (item) { return item.id }).join(',')

    React.useLayoutEffect(function () {
      var row = visibleRef.current
      var chip = row.parentElement
      var wrap = props.preview ? chip : chip.parentElement
      var container = layoutContainer(wrap)
      var children = measureRef.current.children
      if (!container) { return }
      function width(element) { return element.getBoundingClientRect().width }
      function px(value) { return parseFloat(value) || 0 }

      function fit() {
        var css = window.getComputedStyle(chip)
        var host = window.getComputedStyle(container)
        var usable = container.clientWidth - px(host.paddingLeft) - px(host.paddingRight)
        var gap = px(css.columnGap)
        if (!props.preview && host.display.includes('flex') && host.flexDirection.startsWith('row')) {
          var siblings = layoutItems(container).filter(function (item) {
            if (item === wrap || item.contains(wrap)) { return false }
            var style = window.getComputedStyle(item)
            return style.position !== 'absolute' && style.position !== 'fixed'
          })
          var occupied = siblings.reduce(function (total, item) { return total + width(item) + px(host.columnGap) }, 0)
          var minChip = Math.min(160, usable)
          // A wrapping dock can give the chip its own row when there is no usable shared row.
          if (host.flexWrap === 'nowrap' || usable - occupied >= minChip) { usable -= occupied }
        }
        var border = px(css.paddingLeft) + px(css.paddingRight) + px(css.borderLeftWidth) + px(css.borderRightWidth)
        var budget = usable - border - width(children[children.length - 1])
        var shown = 0
        for (var i = 0; i < children.length - 1; i++) {
          budget -= children[i].getBoundingClientRect().width + gap
          // Required status and the first configured field may be shortened.
          if ((i > fixedCount || i===fixedCount && items[0]?.id==='activity') && budget < -0.5) { break }
          shown++
        }
        setCount(shown)
      }

      fit()
      var observer = observeLayout([container].concat(Array.from(children)), fit, report)
      if (observer) {
        function observeItems() {
          layoutItems(container).forEach(function (item) {
            if (item !== wrap && !item.contains(wrap)) { observer.observe(item) }
          })
        }
        var mutations
        var frame = null
        const fitAfterMutation = guardLayout(function () {
          frame = null
          observeItems()
          fit()
        }, report)
        function observeMutations() {
          observeItems()
          if (!props.preview && typeof MutationObserver === 'function') {
            mutations = new MutationObserver(guardLayout(function (records) {
              if (frame === null && records.some(function (record) { return !wrap.contains(record.target) })) {
                frame = window.requestAnimationFrame(fitAfterMutation)
              }
            }, report))
            mutations.observe(container, { childList: true, subtree: true })
          }
        }
        guardLayout(observeMutations, report)()
        return function () {
          if (mutations) { mutations.disconnect() }
          if (frame !== null) { window.cancelAnimationFrame(frame) }
          observer.disconnect()
        }
      }
      var onResize = guardLayout(fit, report)
      window.addEventListener('resize', onResize)
      return function () { window.removeEventListener('resize', onResize) }
    }, [keys, fixedCount, props.preview, report, props.cfg?.theme, props.cfg?.density, props.cfg?.mode])

    var visible = items.slice(0, count)
    useAmountFeedback(React,visibleRef,visible.find(item=>item.id==='amount')?.whole,props)
    var labels = [props.T('chipName')].concat(visible.map(function (item) { return item.label })
      .filter(function (label) { return label && label !== props.T('chipName') }))
    var label = labels.join(' · ')
    function renderRow(list, sizing) {
      return h('span', {
        ref: sizing ? measureRef : visibleRef,
        className: 'nt-chip-row ' + (sizing ? 'nt-chip-measure' : 'nt-chip-visible'),
        'aria-hidden': 'true'
      }, list.map(function (item) {
        return h('span', { key: item.id, className: 'nt-chip-item ' + (item.className || ''),
          'data-field': sizing ? undefined : item.id }, item.content)
      }), h('span', { className: 'nt-caret' }, props.open ? '▲' : '▼'))
    }

    return h('div', {
      className: 'nt-chip nt-chip--' + props.cfg.mode + (props.preview ? ' nt-preview-chip' : ''),
      'data-density': props.cfg.density,
      ref: props.anchorRef,
      role: props.preview ? 'img' : 'button',
      tabIndex: props.preview ? undefined : 0,
      'aria-expanded': props.preview ? undefined : props.open,
      'aria-keyshortcuts': props.preview ? undefined : 'H',
      'aria-label': props.preview ? props.T('chipPreview') + ' · ' + label : label,
      title: props.preview ? undefined : label,
      onClick: props.onClick,
      onKeyDown: props.onKeyDown
    }, renderRow(items, true), renderRow(visible, false))
  }

  return { Chip }
}
