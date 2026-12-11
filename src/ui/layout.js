import { clamp } from '../core/schedule.js'

// The DSH slot may wrap its contents in display:contents elements.
export function layoutContainer(element) {
  var parent = element.parentElement
  while (parent && window.getComputedStyle(parent).display === 'contents') {
    parent = parent.parentElement
  }
  return parent
}

export function layoutItems(element) {
  return Array.from(element.children).flatMap(function (child) {
    var display = window.getComputedStyle(child).display
    if (display === 'contents') { return layoutItems(child) }
    return display === 'none' || child.getClientRects().length === 0 ? [] : [child]
  })
}
export function guardLayout(callback, report) {
  return function () {
    try { return callback.apply(null, arguments) }
    catch (e) { report?.('LAYOUT_OBSERVER') }
  }
}

export function observeLayout(targets, callback, report) {
  if (typeof ResizeObserver !== 'function') { return null }
  var observer
  try {
    observer = new ResizeObserver(guardLayout(callback, report))
    targets.forEach(function (target) { observer.observe(target) })
    return observer
  } catch (e) {
    observer?.disconnect()
    report?.('LAYOUT_OBSERVER')
    return null
  }
}
// ---------- floating panel plumbing ----------
// 浮层的位置全部由「底部胶囊」的实时测量结果推导：
//   --nt-left   卡片左边（等于胶囊左沿，clamp 进视口）
//   --nt-width  卡片宽度（跟随胶囊，上限 560px / 视口宽）
//   --nt-top    胶囊上沿在视口中的 y，卡片 bottom 就贴到这里
//   --nt-max-h  卡片最多能长多高（到视口顶部留 10px 为止）
//   --nt-pointer 小尾巴相对卡片左沿的位置（对准胶囊中线）
// 只写 CSS 变量，不写任何布局属性，所以 dock / 输入框 / 对话列都不会被撑开。
var PANEL_MAX_W = 560
var LAYER_PAD = 12
var TOP_GAP = 10
export function keepDialogFocus(e) {
  if (e.key !== 'Tab') { return }
  var controls = Array.from(e.currentTarget.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex]'))
    .filter(function (el) { return el.tabIndex >= 0 && !el.disabled && el.getClientRects().length > 0 })
  if (!controls.length) { e.preventDefault(); return }
  var first = controls[0]
  var last = controls[controls.length - 1]
  if (e.shiftKey ? e.target === first : e.target === last) {
    e.preventDefault()
    var target = e.shiftKey ? last : first
    target.focus()
  }
}
export function measure(anchor) {
  var out = { left: '0px', width: PANEL_MAX_W + 'px', top: '0px', 'max-h': '72vh', pointer: '50%' }
  if (!anchor || typeof window === 'undefined') { return out }
  var box = anchor.getBoundingClientRect()
  var vw = window.innerWidth || document.documentElement.clientWidth || 0
  if (!vw) { return out }
  var narrow = vw <= 620
  var width = narrow ? (vw - LAYER_PAD * 2) : clamp(Math.min(Math.max(box.width, 400), PANEL_MAX_W, vw - LAYER_PAD * 2), 280, PANEL_MAX_W)
  var left = narrow ? LAYER_PAD : clamp(box.left + (box.width - width) / 2, LAYER_PAD, Math.max(LAYER_PAD, vw - width - LAYER_PAD))
  var height = Math.min(window.innerHeight, window.visualViewport?.height || Infinity)
  var top = clamp(Math.max(box.top - 8, Math.min(220, height - 12)), 12, height - 12)
  out.left = Math.round(left) + 'px'
  out.width = Math.round(width) + 'px'
  out.top = Math.round(top) + 'px'
  out['max-h'] = Math.max(24, Math.round(top - TOP_GAP)) + 'px'
  out.pointer = Math.round(clamp(box.left + box.width / 2 - left, 22, width - 22)) + 'px'
  return out
}

export function watchAnchor(anchor, remeasure, report) {
  remeasure()
  var frame = null
  function enqueue() {
    if (frame !== null) { return }
    frame = window.requestAnimationFrame(guardLayout(function () { frame = null; remeasure() }, report))
  }
  var observer = null
  if (anchor) {
    var composer = anchor.closest('[data-slot="conversation.composer"]')
    var targets = [anchor, layoutContainer(anchor), composer,
      composer?.querySelector('[contenteditable="true"], textarea')]
    observer = observeLayout(targets.filter(Boolean), enqueue, report)
  }
  window.addEventListener('resize', enqueue)
  window.addEventListener('scroll', enqueue, true)
  window.visualViewport?.addEventListener('resize', enqueue)
  return function () {
    if (observer) { observer.disconnect() }
    if (frame !== null) { window.cancelAnimationFrame(frame) }
    window.removeEventListener('resize', enqueue)
    window.removeEventListener('scroll', enqueue, true)
    window.visualViewport?.removeEventListener('resize', enqueue)
  }
}

export function overlayBottom(anchor, viewportHeight, overlayHeight) {
  if (!anchor) { return 12 }
  var preferred = Math.ceil(viewportHeight - anchor.getBoundingClientRect().top + 8)
  var highest = Math.max(12, viewportHeight - overlayHeight - 12)
  return clamp(preferred, 12, highest)
}
